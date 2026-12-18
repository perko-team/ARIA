import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { ArrowUpRight, Bell, CheckCircle2, Clock, Inbox, ListTodo, Mic, Sparkles, Square, Zap } from 'lucide-react';
import { AriaOrb, type AriaOrbState } from '../../components/aria/AriaOrb';
import { aria, formatDue, senderName, type MailSummary, type Overview } from '../../lib/aria-api';
import { micLevel, useAssistant, useOrbState } from '../../lib/aria-assistant';
import { speechLevel, useVoicePrefs } from '../../lib/aria-voice';
import { useT, type I18nKey } from '../../lib/aria-i18n';

function greetingKey(h: number): I18nKey {
  if (h < 5) return 'goodNight';
  if (h < 12) return 'goodMorning';
  if (h < 18) return 'goodAfternoon';
  return 'goodEvening';
}

const TOOL_LABEL: Record<string, string> = {
  set_reminder: 'Set a reminder', draft_email: 'Drafted an email', open_app: 'Opened an app',
  open_website: 'Opened a website', web_search: 'Searched the web', remember: 'Saved to memory',
  check_email: 'Checked mail', get_weather: 'Checked the weather', cancel_reminder: 'Cancelled a reminder',
};

export function HomePage() {
  const t = useT();
  const navigate = useNavigate();
  const lang = useVoicePrefs((s) => s.uiLanguage);
  const name = useVoicePrefs((s) => s.userName);
  const liveOrb = useOrbState();
  // ?orb=thinking previews one look; ?orb=tour cycles through all five.
  const [params] = useSearchParams();
  const preview = useOrbPreview(params.get('orb'));
  const orb = preview ?? liveOrb;
  const phase = useAssistant((s) => s.phase);
  const interim = useAssistant((s) => s.interim);
  const toggle = useAssistant((s) => s.toggleListening);
  const send = useAssistant((s) => s.send);
  const stop = useAssistant((s) => s.stop);
  const lastReply = useAssistant((s) => {
    const sess = s.sessions.find((x) => x.id === s.activeId);
    const replies = sess?.messages.filter((m) => m.role === 'aria') ?? [];
    return replies[replies.length - 1];
  });
  const [ov, setOv] = useState<Overview | null>(null);
  const [mail, setMail] = useState<{ total: number; messages: MailSummary[] } | null | 'off'>(null);
  const [text, setText] = useState('');
  const [nowTs, setNowTs] = useState(new Date());

  useEffect(() => {
    const load = () => {
      aria.overview().then(setOv).catch(() => {});
      aria.mail('', true).then(setMail).catch(() => setMail('off'));
    };
    load();
    const id = setInterval(load, 60000);
    const clock = setInterval(() => setNowTs(new Date()), 30000);
    return () => {
      clearInterval(id);
      clearInterval(clock);
    };
  }, []);

  // Refresh the overview after ARIA finishes something (she may have added a reminder).
  useEffect(() => {
    if (phase === 'idle') aria.overview().then(setOv).catch(() => {});
  }, [phase]);

  const locale = lang === 'he' ? 'he-IL' : 'en-US';
  const fake = () => 0.35 + 0.35 * Math.abs(Math.sin(performance.now() / 180)) * Math.abs(Math.sin(performance.now() / 530));
  const level = preview ? fake : orb === 'listening' ? micLevel : orb === 'speaking' ? speechLevel : undefined;
  const busy = phase !== 'idle' || orb === 'speaking';
  const unread = mail && mail !== 'off' ? mail.total : null;

  const stats = [
    { icon: ListTodo, label: t('openTasks'), value: ov?.open_tasks ?? '–', to: '/tasks' },
    { icon: Clock, label: t('dueToday'), value: ov?.due_today ?? '–', to: '/tasks' },
    { icon: Inbox, label: t('unread'), value: unread ?? '–', to: '/emails' },
    { icon: CheckCircle2, label: t('doneToday'), value: ov?.done_today ?? '–', to: '/tasks' },
  ];
  const suggestions =
    lang === 'he'
      ? ['מה יש לי היום?', 'הזכירי לי להתקשר לדנה בשש', 'סכמי לי את המיילים החדשים']
      : ['What does my day look like?', 'Remind me to call Dana at 6pm', 'Summarize my new emails'];

  return (
    <div className="aria-scroll h-full overflow-y-auto">
      <div className="mx-auto grid max-w-[1240px] grid-cols-1 gap-6 px-10 pb-12 pt-10 xl:grid-cols-[1.25fr_1fr]">
        {/* Greeting + orb */}
        <section className="aria-glass aria-rise relative flex min-h-[520px] flex-col overflow-hidden p-9">
          <div className="aria-eyebrow">
            {nowTs.toLocaleDateString(locale, { weekday: 'long', month: 'long', day: 'numeric' })}
            {' · '}
            {nowTs.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}
          </div>
          <h1 className="aria-title mt-3 text-[44px] leading-[1.05]">
            {t(greetingKey(nowTs.getHours()))}
            {name ? <span className="aria-silver-text">, {name}</span> : null}
          </h1>
          <p className="mt-3 max-w-[460px] text-[14.5px] leading-relaxed text-[var(--color-text-secondary)]">{t('homeLead')}</p>

          <div className="relative mt-2 flex flex-1 flex-col items-center justify-center">
            <button
              onClick={toggle}
              className="group relative cursor-pointer rounded-full transition-transform duration-500 hover:scale-[1.02] active:scale-[0.98]"
              aria-label={phase === 'listening' ? t('release') : t('tapToTalk')}
            >
              <AriaOrb state={orb} size={300} level={level} />
            </button>
            <div className="mt-1 flex h-6 items-center gap-2 text-[13px] text-[var(--color-text-secondary)]">
              {busy && <span className="aria-live-dot" />}
              <span>{phase === 'listening' ? t('listening') : busy ? t(orb) : t('tapToTalk')}</span>
              {busy && (
                <button onClick={stop} className="aria-chip ms-2 cursor-pointer hover:text-[var(--color-text)]">
                  <Square size={10} /> {t('stop')}
                </button>
              )}
            </div>
            <div className="mt-3 min-h-[44px] max-w-[520px] text-center text-[15px] leading-relaxed text-[var(--color-text)]" dir="auto">
              {phase === 'listening' || phase === 'transcribing'
                ? interim && <span className="text-[var(--color-text-secondary)]">“{interim}”</span>
                : lastReply?.text && <span className="line-clamp-3 opacity-90">{lastReply.text}</span>}
            </div>
          </div>

          <form
            className="mt-4 flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!text.trim()) return;
              void send(text.trim());
              setText('');
            }}
          >
            <input className="aria-input !h-12 !rounded-full !px-5" dir="auto" value={text} onChange={(e) => setText(e.target.value)} placeholder={t('askAnything')} />
            <button type="button" className="aria-btn !h-12 !w-12 !justify-center !p-0" onClick={toggle} aria-label={t('tapToTalk')}>
              <Mic size={17} />
            </button>
          </form>
          <div className="mt-3 flex flex-wrap gap-2">
            {suggestions.map((s) => (
              <button key={s} className="aria-chip cursor-pointer hover:text-[var(--color-text)]" onClick={() => void send(s)}>
                <Sparkles size={11} /> {s}
              </button>
            ))}
          </div>
        </section>

        {/* Overview column */}
        <div className="flex flex-col gap-6">
          <section className="grid grid-cols-2 gap-4">
            {stats.map(({ icon: Icon, label, value, to }, i) => (
              <button key={label} onClick={() => navigate(to)} className={`aria-glass aria-card-hover aria-rise aria-rise-${i + 1} p-5 text-start cursor-pointer`}>
                <Icon size={16} strokeWidth={1.6} className="text-[var(--aria-ice)]" />
                <div className="aria-title mt-4 text-[34px] leading-none">{value}</div>
                <div className="mt-2 text-[12.5px] text-[var(--color-text-secondary)]">{label}</div>
              </button>
            ))}
          </section>

          <section className="aria-glass aria-rise aria-rise-2 p-6">
            <Header icon={Bell} title={t('upcoming')} onMore={() => navigate('/tasks')} more={t('viewAll')} />
            {ov?.reminders.length ? (
              <ul className="mt-3 flex flex-col">
                {ov.reminders.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-4 border-b border-[var(--color-border-subtle)] py-3 last:border-0">
                    <span className="truncate text-[14px]" dir="auto">{r.text}</span>
                    <span className="shrink-0 text-[12px] text-[var(--color-text-tertiary)]">{formatDue(r.due, lang)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty text={t('noReminders')} />
            )}
          </section>

          <section className="aria-glass aria-rise aria-rise-3 p-6">
            <Header icon={Inbox} title={t('inbox')} onMore={() => navigate('/emails')} more={t('viewAll')} />
            {mail === 'off' ? (
              <Empty text={t('mailNotSetup')} />
            ) : mail?.messages.length ? (
              <ul className="mt-3 flex flex-col">
                {mail.messages.slice(0, 4).map((m) => (
                  <li key={m.id}>
                    <button onClick={() => navigate(`/emails?id=${m.id}`)} className="w-full cursor-pointer border-b border-[var(--color-border-subtle)] py-3 text-start last:border-0">
                      <div className="flex justify-between gap-3 text-[13.5px]">
                        <span className="truncate font-medium">{senderName(m.from)}</span>
                        <ArrowUpRight size={14} className="shrink-0 text-[var(--color-text-tertiary)]" />
                      </div>
                      <div className="truncate text-[12.5px] text-[var(--color-text-secondary)]" dir="auto">{m.subject}</div>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty text={mail ? '—' : '…'} />
            )}
          </section>

          <section className="aria-glass aria-rise aria-rise-4 p-6">
            <Header icon={Zap} title={t('recent')} />
            {ov?.activity.length ? (
              <ul className="mt-3 flex flex-col gap-2.5">
                {ov.activity.slice(0, 6).map((a, i) => (
                  <li key={i} className="flex items-center justify-between gap-3 text-[13px]">
                    <span className="truncate text-[var(--color-text-secondary)]">
                      <span className="text-[var(--color-text)]">{TOOL_LABEL[a.tool] ?? a.tool.replace(/_/g, ' ')}</span>
                    </span>
                    <span className="shrink-0 text-[11.5px] text-[var(--color-text-tertiary)]">
                      {new Date(a.ts * 1000).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty text={t('noActivity')} />
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

const TOUR: AriaOrbState[] = ['idle', 'listening', 'thinking', 'executing', 'speaking'];

function useOrbPreview(param: string | null): AriaOrbState | null {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (param !== 'tour') return;
    const id = setInterval(() => setI((x) => (x + 1) % TOUR.length), 3200);
    return () => clearInterval(id);
  }, [param]);
  if (param === 'tour') return TOUR[i];
  return TOUR.includes(param as AriaOrbState) ? (param as AriaOrbState) : null;
}

function Header({ icon: Icon, title, onMore, more }: { icon: typeof Bell; title: string; onMore?: () => void; more?: string }) {
  return (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2.5 text-[14px] font-medium">
        <Icon size={15} strokeWidth={1.6} className="text-[var(--aria-ice)]" /> {title}
      </div>
      {onMore && (
        <button onClick={onMore} className="cursor-pointer text-[12px] text-[var(--color-text-tertiary)] hover:text-[var(--color-text)]">
          {more}
        </button>
      )}
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="mt-4 text-[13px] leading-relaxed text-[var(--color-text-tertiary)]">{text}</p>;
}
