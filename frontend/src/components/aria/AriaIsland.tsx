import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { TextShimmer } from '@/components/ui/text-shimmer';
import { Typing } from '@/components/ui/typing';
import { micLevel, useAssistant, useAriaState } from '@/lib/aria-assistant';
import { interrupt, speechLevel } from '@/lib/aria-voice';
import { useT } from '@/lib/aria-i18n';

export type AriaState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'executing';

const SPRING = { type: 'spring', stiffness: 420, damping: 34, mass: 0.8 } as const;

/**
 * ARIA's status, shaped like a phone's Dynamic Island: a small black pill while she
 * rests, widening to show what she is doing (listening, thinking, working, speaking),
 * your words and a live voice meter. Click to talk; click again to stop her.
 */
export function AriaIsland({ preview }: { preview?: AriaState }) {
  const t = useT();
  const live = useAriaState();
  const state = preview ?? live;
  const phase = useAssistant((s) => s.phase);
  const interim = useAssistant((s) => s.interim);
  const tool = useAssistant((s) => s.activeTool);
  const said = useAssistant((s) => {
    const msgs = s.sessions.find((x) => x.id === s.activeId)?.messages ?? [];
    for (let i = msgs.length - 1; i >= 0; i--) if (msgs[i].role === 'user') return msgs[i].text;
    return '';
  });
  const words = state === 'listening' ? interim : state === 'idle' ? '' : said;
  const open = state !== 'idle';

  const onClick = () => {
    if (state === 'speaking') return interrupt();
    if (phase !== 'idle' && phase !== 'listening') return useAssistant.getState().stop();
    useAssistant.getState().toggleListening();
  };

  return (
    <motion.button
      layout
      transition={SPRING}
      onClick={onClick}
      aria-live="polite"
      aria-label={open ? t(state) : t('tapToTalk')}
      className="flex h-9 max-w-full cursor-pointer items-center gap-3 overflow-hidden rounded-full bg-black px-4 text-[13px] text-white outline-offset-2 hover:bg-[#050505] active:scale-[0.98]"
      style={{ boxShadow: '0 0 0 1px #26282c' }}
    >
      <motion.span layout="position" className="flex shrink-0 items-center gap-2">
        <Lead state={state} />
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={state + (tool ?? '')}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
            className="font-medium"
          >
            {state === 'thinking' ? (
              <TextShimmer as="span" duration={1.6} baseColor="#8a8d93" shimmerColor="#ffffff">{t('thinking')}</TextShimmer>
            ) : state === 'executing' ? (
              <TextShimmer as="span" duration={1.6} baseColor="#8a8d93" shimmerColor="#ffffff">{tool ? tool.replace(/_/g, ' ') : t('executing')}</TextShimmer>
            ) : state === 'idle' ? (
              'ARIA'
            ) : (
              t(state)
            )}
          </motion.span>
        </AnimatePresence>
      </motion.span>
      <AnimatePresence initial={false}>
        {open && words && (
          <motion.span
            key="words"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            dir="auto"
            className="min-w-0 truncate text-[#b4b4b4]"
          >
            {words}
          </motion.span>
        )}
      </AnimatePresence>
      {(state === 'listening' || state === 'speaking') && <Meter source={state === 'listening' ? micLevel : speechLevel} />}
    </motion.button>
  );
}

function Lead({ state }: { state: AriaState }) {
  if (state === 'thinking' || state === 'executing') return <Typing className="w-4 text-[#4cb3f0]" />;
  return (
    <span
      className="h-2 w-2 rounded-full transition-colors duration-300"
      style={{ background: state === 'idle' ? '#5c5f66' : state === 'listening' ? '#e5484d' : '#4cb3f0' }}
    />
  );
}

/** Five bars that follow the voice level (the microphone, or ARIA's own speech). */
function Meter({ source }: { source: () => number }) {
  const bars = useRef<(HTMLSpanElement | null)[]>([]);
  useEffect(() => {
    let raf = 0;
    const shape = [0.55, 0.85, 1, 0.8, 0.6];
    const tick = () => {
      const lvl = Math.min(1, source() * 1.6);
      const now = performance.now() / 140;
      bars.current.forEach((el, i) => {
        if (!el) return;
        const wobble = 0.65 + 0.35 * Math.sin(now + i * 1.7);
        el.style.transform = `scaleY(${Math.max(0.18, lvl * shape[i] * wobble)})`;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [source]);
  return (
    <span className="flex h-4 shrink-0 items-center gap-[3px]" aria-hidden>
      {[0, 1, 2, 3, 4].map((i) => (
        <span
          key={i}
          ref={(el) => {
            bars.current[i] = el;
          }}
          className="h-4 w-[3px] origin-center rounded-full bg-[#4cb3f0] transition-transform duration-75"
        />
      ))}
    </span>
  );
}
