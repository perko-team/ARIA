import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { ArrowUp, Mic } from 'lucide-react';
import { aria, formatDue, senderName, type MailSummary, type Overview } from '../../lib/aria-api';
import { useAssistant } from '../../lib/aria-assistant';
import { useVoicePrefs } from '../../lib/aria-voice';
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
  const phase = useAssistant((s) => s.phase);
  const toggle = useAssistant((s) => s.toggleListening);
  const send = useAssistant((s) => s.send);
  const lastReply = useAssistant((s) => {
    const sess = s.sessions.find((x) => x.id === s.activeId);
    const replies = sess?.messages.filter((m) => m.role === 'aria' && m.text) ?? [];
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

  // Refresh after ARIA finishes something (she may have added a task or a reminder).
  useEffect(() => {
    if (phase === 'idle') aria.overview().then(setOv).catch(() => {});
  }, [phase]);

  const locale = lang === 'he' ? 'he-IL' : 'en-US';
  const unread = mail && mail !== 'off' ? mail.total : null;
  const counts = [
    { label: t('openTasks'), value: ov?.open_tasks, to: '/tasks' },
    { label: t('dueToday'), value: ov?.due_today, to: '/tasks' },
    { label: t('unread'), value: mail === 'off' ? undefined : unread, to: '/emails' },
    { label: t('doneToday'), value: ov?.done_today, to: '/tasks' },
  ];
  const suggestions =
    lang === 'he'
      ? ['מה יש לי היום?', 'הזכירי לי להתקשר לדנה בשש', 'סכמי לי את המיילים החדשים']
      : ['What does my day look like?', 'Remind me to call Dana at 6pm', 'Summarize my new emails'];

  return (
    <div className="aria-scroll h-full overflow-y-auto">
      <div className="mx-auto flex max-w-[1100px] flex-col gap-[14px] px-4 pb-12 pt-10 sm:px-6">
        <header className="mb-6">
          <h1 className="text-[24px] font-semibold tracking-[-0.01em]">
            {t(greetingKey(nowTs.getHours()))}
            {name ? `, ${name}` : ''}
          </h1>
          <p className="mt-1 text-[14px] text-[var(--color-text-tertiary)]">
            {nowTs.toLocaleDateString(locale, { weekday: 'long', month: 'long', day: 'numeric' })}
          </p>
        </header>

        {/* Ask: type, or talk with the mic (or Space, or Shift on the desktop app) */}
        <section className="aria-glass p-[22px]">
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!text.trim()) return;
              void send(text.trim());
              setText('');
            }}
          >
            <input className="aria-input !h-11 !rounded-full !border-transparent !bg-[var(--aria-raised)] !px-5" dir="auto" value={text} onChange={(e) => setText(e.target.value)} placeholder={t('askAnything')} />
            <button type="button" className="aria-btn !h-11 !w-11 shrink-0 !justify-center !p-0" onClick={toggle} aria-label={t('tapToTalk')} aria-pressed={phase === 'listening'}>
              <Mic size={17} />
            </button>
            <button type="submit" className="aria-btn aria-btn-primary !h-11 !w-11 shrink-0 !justify-center !p-0" aria-label={t('send')} disabled={!text.trim()}>
              <ArrowUp size={17} />
            </button>
          </form>
          {lastReply?.text ? (
            <button onClick={() => navigate('/assistant')} className="mt-4 block w-full cursor-pointer text-start text-[14px] leading-relaxed text-[var(--color-text-secondary)] hover:text-[var(--color-text)]" dir="auto">
              <span className="line-clamp-2">{lastReply.text}</span>
            </button>
          ) : (
            <div className="mt-4 flex flex-wrap gap-2">
              {suggestions.map((s) => (
                <button key={s} className="aria-chip cursor-pointer hover:text-[var(--color-text)]" onClick={() => void send(s)} dir="auto">
                  {s}
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Counts: one card split by dividers */}
        <section className="aria-glass grid grid-cols-2 overflow-hidden sm:grid-cols-4">
          {counts.map(({ label, value, to }, i) => (
            <button
              key={label}
              onClick={() => navigate(to)}
              className={`aria-card-hover cursor-pointer p-[22px] text-start ${i % 2 ? 'border-s border-[var(--color-border-subtle)]' : ''} ${i >= 2 ? 'max-sm:border-t border-[var(--color-border-subtle)] sm:border-s' : ''}`}
            >
              <div className="text-[13px] text-[var(--color-text-secondary)]">{label}</div>
              <div className="num mt-2 text-[24px]">{value ?? '-'}</div>
            </button>
          ))}
        </section>

        <div className="grid grid-cols-1 gap-[14px] md:grid-cols-2">
          <section className="aria-glass p-[22px]">
            <Header title={t('upcoming')} count={ov?.reminders.length} onMore={() => navigate('/tasks')} more={t('viewAll')} />
            {ov?.reminders.length ? (
              <ul className="mt-3 flex flex-col">
                {ov.reminders.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-4 border-b border-[var(--color-border-subtle)] py-3 last:border-0">
                    <span className="truncate text-[14px]" dir="auto">{r.text}</span>
                    <span className="num shrink-0 text-[12px] text-[var(--color-text-tertiary)]">{formatDue(r.due, lang)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty text={ov ? t('noReminders') : '...'} />
            )}
          </section>

          <section className="aria-glass p-[22px]">
            <Header title={t('inbox')} count={unread ?? undefined} onMore={() => navigate('/emails')} more={t('viewAll')} />
            {mail === 'off' ? (
              <Empty text={t('mailNotSetup')} />
            ) : mail?.messages.length ? (
              <ul className="mt-3 flex flex-col">
                {mail.messages.slice(0, 4).map((m) => (
                  <li key={m.id}>
                    <button onClick={() => navigate(`/emails?id=${m.id}`)} className="w-full cursor-pointer border-b border-[var(--color-border-subtle)] py-3 text-start last:border-0 hover:opacity-80">
                      <div className="truncate text-[14px] font-semibold">{senderName(m.from)}</div>
                      <div className="truncate text-[13px] text-[var(--color-text-secondary)]" dir="auto">{m.subject}</div>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty text={mail ? t('inboxZero') : '...'} />
            )}
          </section>
        </div>

        <section className="aria-glass p-[22px]">
          <Header title={t('recent')} />
          {ov?.activity.length ? (
            <ul className="mt-3 grid grid-cols-1 gap-x-8 sm:grid-cols-2">
              {ov.activity.slice(0, 6).map((a, i) => (
                <li key={i} className="flex items-center justify-between gap-3 border-b border-[var(--color-border-subtle)] py-2.5 text-[14px]">
                  <span className="truncate">{TOOL_LABEL[a.tool] ?? a.tool.replace(/_/g, ' ')}</span>
                  <span className="num shrink-0 text-[12px] text-[var(--color-text-tertiary)]">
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
  );
}

function Header({ title, count, onMore, more }: { title: string; count?: number; onMore?: () => void; more?: string }) {
  return (
    <div className="flex items-center justify-between">
      <h2 className="flex items-center gap-2 text-[16px] font-semibold">
        {title}
        {count ? <span className="aria-chip num !h-5 !px-2 !text-[12px]">{count}</span> : null}
      </h2>
      {onMore && (
        <button onClick={onMore} className="cursor-pointer text-[13px] text-[var(--color-text-tertiary)] hover:text-[var(--color-text)]">
          {more}
        </button>
      )}
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="mt-4 text-[14px] text-[var(--color-text-tertiary)]">{text}</p>;
}
