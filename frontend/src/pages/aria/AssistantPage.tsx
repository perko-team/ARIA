import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ArrowUp, Mic, Plus, Square, Trash2, Volume2, VolumeX, Wrench } from 'lucide-react';
import { AriaOrb } from '../../components/aria/AriaOrb';
import { micLevel, useAssistant, useOrbState, type AriaMessage } from '../../lib/aria-assistant';
import { interrupt, speak, speechLevel, useSpeaking, useVoicePrefs } from '../../lib/aria-voice';
import { useT } from '../../lib/aria-i18n';

export function AssistantPage() {
  const t = useT();
  const lang = useVoicePrefs((s) => s.uiLanguage);
  const autoSpeak = useVoicePrefs((s) => s.autoSpeak);
  const setPrefs = useVoicePrefs((s) => s.setPrefs);
  const { sessions, activeId, phase, interim, micError, activeTool } = useAssistant();
  const { send, stop, toggleListening, newSession, selectSession, deleteSession } = useAssistant.getState();
  const speaking = useSpeaking((s) => s.speaking);
  const orb = useOrbState();
  const session = sessions.find((s) => s.id === activeId) ?? null;
  const [text, setText] = useState('');
  const scroller = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  const last = session?.messages[session.messages.length - 1];
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' });
  }, [session?.messages.length, last?.text, interim]);

  const submit = () => {
    const v = text.trim();
    if (!v) return;
    void send(v);
    setText('');
    input.current?.focus();
  };

  const busy = phase === 'thinking' || phase === 'executing' || phase === 'transcribing';
  const level = orb === 'listening' ? micLevel : orb === 'speaking' ? speechLevel : undefined;
  const locale = lang === 'he' ? 'he-IL' : 'en-US';

  return (
    <div className="flex h-full min-h-0">
      {/* History */}
      <aside className="flex w-[264px] shrink-0 flex-col border-e border-[var(--color-border-subtle)] bg-[rgba(5,8,18,0.35)] p-4">
        <button className="aria-btn w-full justify-center" onClick={() => newSession()}>
          <Plus size={15} /> {t('newChat')}
        </button>
        <div className="aria-eyebrow mt-6 px-2">{t('history')}</div>
        <div className="aria-scroll mt-2 flex-1 overflow-y-auto">
          {sessions.filter((s) => s.messages.length).length === 0 && (
            <p className="px-2 py-3 text-[12.5px] text-[var(--color-text-tertiary)]">{t('noHistory')}</p>
          )}
          {sessions
            .filter((s) => s.messages.length)
            .map((s) => (
              <div
                key={s.id}
                className="aria-nav-item group !h-auto !py-2.5"
                data-active={s.id === activeId}
                onClick={() => selectSession(s.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && selectSession(s.id)}
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px]" dir="auto">{s.title}</div>
                  <div className="text-[11px] text-[var(--color-text-tertiary)]">
                    {new Date(s.updated).toLocaleDateString(locale, { month: 'short', day: 'numeric' })}
                  </div>
                </div>
                <button
                  className="aria-icon-btn !h-7 !w-7 opacity-0 group-hover:opacity-100"
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteSession(s.id);
                  }}
                  aria-label={t('delete')}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
        </div>
      </aside>

      {/* Conversation */}
      <section className="relative flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-[var(--color-border-subtle)] py-4 ps-8 pe-16">
          <div className="flex items-center gap-3">
            <AriaOrb state={orb} size={40} level={level} />
            <div>
              <div className="text-[14.5px] font-medium" dir="auto">{session?.title ?? t('assistant')}</div>
              <div className="flex items-center gap-1.5 text-[12px] text-[var(--color-text-tertiary)]">
                {orb !== 'idle' && <span className="aria-live-dot" />}
                {t(orb)}
                {activeTool && <span className="aria-chip ms-1 !h-5"><Wrench size={10} /> {activeTool.replace(/_/g, ' ')}</span>}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {speaking && (
              <button className="aria-btn !h-8" onClick={interrupt}>
                <Square size={12} /> {t('interrupt')}
              </button>
            )}
            <button
              className="aria-icon-btn"
              onClick={() => {
                if (autoSpeak) interrupt();
                setPrefs({ autoSpeak: !autoSpeak });
              }}
              title={t('autoSpeak')}
              aria-pressed={autoSpeak}
            >
              {autoSpeak ? <Volume2 size={16} /> : <VolumeX size={16} />}
            </button>
          </div>
        </header>

        <div ref={scroller} className="aria-scroll flex-1 overflow-y-auto">
          <div className="mx-auto flex max-w-[760px] flex-col gap-6 px-8 py-10">
            {!session?.messages.length && (
              <div className="aria-rise flex flex-col items-center pt-10 text-center">
                <AriaOrb state={orb} size={220} level={level} />
                <h2 className="aria-title mt-4 text-[30px]">{lang === 'he' ? 'במה אוכל לעזור?' : 'How can I help?'}</h2>
                <p className="mt-2 max-w-[420px] text-[14px] text-[var(--color-text-secondary)]">
                  {lang === 'he'
                    ? 'דבר או כתוב. אני יכולה לנהל משימות ותזכורות, לקרוא ולנסח מיילים, לחפש ברשת ולשלוט במחשב.'
                    : 'Speak or type. I can manage tasks and reminders, read and draft email, research the web and control your desktop.'}
                </p>
              </div>
            )}
            {session?.messages.map((m) => <Bubble key={m.id} m={m} pending={busy && m.id === last?.id && !m.text} />)}
          </div>
        </div>

        {/* Live transcription */}
        {(phase === 'listening' || phase === 'transcribing') && (
          <div className="mx-auto mb-3 w-full max-w-[760px] px-8">
            <div className="aria-glass-soft flex items-center gap-3 px-4 py-3 text-[14px]" dir="auto">
              <span className="aria-live-dot" />
              <span className={interim ? '' : 'text-[var(--color-text-tertiary)]'}>
                {interim || (phase === 'transcribing' ? `${t('thinking')}…` : `${t('listening')}…`)}
              </span>
            </div>
          </div>
        )}
        {micError && <p className="mx-auto mb-2 text-[12.5px] text-[var(--color-error)]">{micError}</p>}

        <div className="mx-auto w-full max-w-[760px] px-8 pb-7">
          <div className="aria-glass flex items-end gap-2 !rounded-[22px] p-2 ps-4">
            <textarea
              ref={input}
              rows={1}
              dir="auto"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = `${Math.min(e.target.scrollHeight, 180)}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
              }}
              placeholder={t('askAnything')}
              className="max-h-[180px] flex-1 resize-none bg-transparent py-2.5 text-[14.5px] leading-relaxed outline-none placeholder:text-[var(--color-text-tertiary)]"
            />
            <button
              className="aria-icon-btn !h-10 !w-10"
              data-on={phase === 'listening'}
              onClick={toggleListening}
              aria-label={phase === 'listening' ? t('release') : t('tapToTalk')}
              style={phase === 'listening' ? { color: 'var(--aria-ice)', background: 'rgba(143,184,255,0.16)' } : undefined}
            >
              <Mic size={18} />
            </button>
            {busy ? (
              <button className="aria-btn aria-btn-primary !h-10 !w-10 !justify-center !p-0" onClick={stop} aria-label={t('stop')}>
                <Square size={13} />
              </button>
            ) : (
              <button className="aria-btn aria-btn-primary !h-10 !w-10 !justify-center !p-0" onClick={submit} disabled={!text.trim()} aria-label={t('send')}>
                <ArrowUp size={17} />
              </button>
            )}
          </div>
          <p className="mt-2 text-center text-[11px] text-[var(--color-text-tertiary)]">
            Space · {t('tapToTalk')} &nbsp;·&nbsp; Esc · {t('interrupt')}
          </p>
        </div>
      </section>
    </div>
  );
}

function Bubble({ m, pending }: { m: AriaMessage; pending: boolean }) {
  if (m.role === 'user') {
    return (
      <div className="aria-rise flex justify-end">
        <div
          className="max-w-[78%] rounded-[18px] rounded-ee-md border border-[var(--color-border)] bg-[var(--color-user-bubble)] px-4 py-2.5 text-[14.5px] leading-relaxed"
          dir="auto"
        >
          {m.voice && <Mic size={11} className="me-1.5 inline opacity-60" />}
          {m.text}
        </div>
      </div>
    );
  }
  return (
    <div className="aria-rise group flex gap-3">
      <div className="mt-1 h-6 w-6 shrink-0 rounded-full bg-[radial-gradient(circle_at_35%_30%,#fff,#8fb8ff_45%,#1b2b55_80%)] shadow-[0_0_14px_rgba(143,184,255,0.5)]" />
      <div className="min-w-0 flex-1">
        {m.tools && m.tools.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {m.tools.map((tool, i) => (
              <span key={i} className="aria-chip"><Wrench size={10} /> {tool.replace(/_/g, ' ')}</span>
            ))}
          </div>
        )}
        {pending ? (
          <div className="flex gap-1.5 py-2">
            {[0, 1, 2].map((i) => (
              <span key={i} className="aria-live-dot" style={{ animationDelay: `${i * 0.18}s` }} />
            ))}
          </div>
        ) : (
          <div
            className={`prose-aria text-[14.5px] leading-[1.7] ${m.error ? 'text-[var(--color-error)]' : 'text-[var(--color-text)]'}`}
            dir="auto"
          >
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.text}</ReactMarkdown>
          </div>
        )}
        {!pending && m.text && !m.error && (
          <button
            className="aria-icon-btn !h-7 !w-7 mt-1 opacity-0 transition-opacity group-hover:opacity-100"
            onClick={() => {
              interrupt();
              speak(m.text);
            }}
            aria-label="Read aloud"
          >
            <Volume2 size={13} />
          </button>
        )}
      </div>
    </div>
  );
}
