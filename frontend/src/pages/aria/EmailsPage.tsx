import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { FileText, Loader2, Mail, PenLine, RefreshCw, Reply, Search, Sparkles, Volume2, X } from 'lucide-react';
import { toast } from 'sonner';
import { aria, AriaError, senderName, type MailMessage, type MailSummary } from '../../lib/aria-api';
import { interrupt, speak } from '../../lib/aria-voice';
import { useT } from '../../lib/aria-i18n';

interface Draft { to: string; subject: string; body: string }

export function EmailsPage() {
  const t = useT();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [unread, setUnread] = useState(false);
  const [list, setList] = useState<MailSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [notSetUp, setNotSetUp] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<MailMessage | null>(null);
  const [opening, setOpening] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const [summarizing, setSummarizing] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const selected = params.get('id');

  const load = useCallback(
    (query = q, onlyUnread = unread) => {
      setLoading(true);
      setErr(null);
      aria
        .mail(query, onlyUnread)
        .then((r) => {
          setList(r.messages);
          setTotal(r.total);
          setNotSetUp(false);
        })
        .catch((e: AriaError) => {
          if (e.status === 412) setNotSetUp(true);
          else setErr(e.message);
        })
        .finally(() => setLoading(false));
    },
    [q, unread],
  );
  useEffect(() => load(), []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!selected) {
      setOpen(null);
      return;
    }
    setOpening(true);
    setSummary(null);
    aria
      .message(selected)
      .then(setOpen)
      .catch((e) => toast.error(e.message))
      .finally(() => setOpening(false));
  }, [selected]);

  const summarize = async () => {
    if (!open) return;
    setSummarizing(true);
    try {
      setSummary(await aria.assist('summarize', `From: ${open.from}\nSubject: ${open.subject}\n\n${open.body}`));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSummarizing(false);
    }
  };

  const replyTo = (m: MailMessage) =>
    setDraft({
      to: m.from.match(/<([^>]+)>/)?.[1] ?? m.from,
      subject: m.subject.toLowerCase().startsWith('re:') ? m.subject : `Re: ${m.subject}`,
      body: '',
    });

  return (
    <div className="flex h-full min-h-0">
      {/* List */}
      <section className="flex w-[420px] shrink-0 flex-col border-e border-[var(--color-border-subtle)]">
        <div className="px-6 pb-4 pt-8">
          <div className="flex items-center justify-between">
            <h1 className="text-[24px] font-semibold">{t('emails')}</h1>
            <div className="flex gap-1">
              <button className="aria-icon-btn" onClick={() => load()} aria-label={t('refresh')}>
                <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
              </button>
              <button className="aria-btn !h-9" onClick={() => setDraft({ to: '', subject: '', body: '' })}>
                <PenLine size={14} /> {t('compose')}
              </button>
            </div>
          </div>
          <form
            className="relative mt-5"
            onSubmit={(e) => {
              e.preventDefault();
              load(q, unread);
            }}
          >
            <Search size={15} className="absolute start-3.5 top-1/2 -translate-y-1/2 text-[var(--color-text-tertiary)]" />
            <input className="aria-input !ps-10" dir="auto" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('searchMail')} />
          </form>
          <label className="mt-3 flex cursor-pointer items-center gap-2 text-[12.5px] text-[var(--color-text-secondary)]">
            <input
              type="checkbox"
              className="accent-[var(--aria-ice)]"
              checked={unread}
              onChange={(e) => {
                setUnread(e.target.checked);
                load(q, e.target.checked);
              }}
            />
            {t('unreadOnly')}
            {!notSetUp && !loading && <span className="ms-auto text-[var(--color-text-tertiary)]">{total}</span>}
          </label>
        </div>
        <div className="aria-hairline" />
        <div className="aria-scroll flex-1 overflow-y-auto px-3 py-3">
          {notSetUp ? (
            <div className="aria-glass-soft m-3 p-6 text-center">
              <Mail size={22} className="mx-auto text-[var(--aria-ice)]" />
              <p className="mt-3 text-[14px]">{t('mailNotSetup')}</p>
              <p className="mt-2 text-[12.5px] leading-relaxed text-[var(--color-text-tertiary)]">{t('mailSetupHow')}</p>
              <button className="aria-btn mt-4" onClick={() => navigate('/settings')}>{t('settings')}</button>
            </div>
          ) : err ? (
            <p className="p-4 text-[13px] text-[var(--color-error)]">{err}</p>
          ) : loading && !list.length ? (
            <div className="flex flex-col gap-2 p-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-[74px] animate-pulse rounded-[14px] bg-[rgba(143,184,255,0.05)]" />
              ))}
            </div>
          ) : (
            list.map((m) => (
              <button
                key={m.id}
                onClick={() => setParams({ id: m.id })}
                className="aria-nav-item !mb-1 !h-auto !items-start !py-3"
                data-active={selected === m.id}
              >
                <span
                  className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ background: m.unread ? 'var(--aria-ice)' : 'transparent', boxShadow: m.unread ? '0 0 8px var(--aria-ice)' : undefined }}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className={`truncate text-[13.5px] ${m.unread ? 'font-medium text-[var(--color-text)]' : ''}`}>{senderName(m.from)}</span>
                    <span className="shrink-0 text-[11px] text-[var(--color-text-tertiary)]">{shortDate(m.date)}</span>
                  </div>
                  <div className="truncate text-[13px] text-[var(--color-text)]" dir="auto">{m.subject}</div>
                  <div className="line-clamp-1 text-[12px] text-[var(--color-text-tertiary)]" dir="auto">{m.preview}</div>
                </div>
              </button>
            ))
          )}
        </div>
      </section>

      {/* Reader */}
      <section className="aria-scroll relative min-w-0 flex-1 overflow-y-auto">
        {opening ? (
          <div className="grid h-full place-items-center"><Loader2 className="animate-spin text-[var(--color-text-tertiary)]" /></div>
        ) : open ? (
          <article className="aria-rise mx-auto max-w-[760px] px-10 py-10">
            <h2 className="aria-title text-[28px] leading-tight" dir="auto">{open.subject}</h2>
            <div className="mt-4 flex items-center gap-3">
              <div className="grid h-10 w-10 place-items-center rounded-full bg-[rgba(143,184,255,0.12)] text-[14px] font-medium">
                {senderName(open.from).slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="truncate text-[14px]">{open.from}</div>
                <div className="text-[12px] text-[var(--color-text-tertiary)]">{open.date}</div>
              </div>
            </div>
            <div className="mt-6 flex flex-wrap gap-2">
              <button className="aria-btn" onClick={() => void summarize()} disabled={summarizing}>
                {summarizing ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} {t('summarize')}
              </button>
              <button className="aria-btn" onClick={() => replyTo(open)}>
                <Reply size={14} /> {t('draftReply')}
              </button>
              <button
                className="aria-btn"
                onClick={() => {
                  interrupt();
                  speak(summary ?? `${senderName(open.from)}. ${open.subject}. ${open.body.slice(0, 1200)}`);
                }}
              >
                <Volume2 size={14} />
              </button>
            </div>
            {summary && (
              <div className="aria-glass aria-rise mt-6 p-5">
                <div className="aria-eyebrow flex items-center gap-2"><Sparkles size={11} /> {t('summary')}</div>
                <p className="mt-2 whitespace-pre-wrap text-[14.5px] leading-relaxed" dir="auto">{summary}</p>
              </div>
            )}
            <div className="aria-hairline my-8" />
            <div className="whitespace-pre-wrap break-words text-[14.5px] leading-[1.75] text-[var(--color-text)]/90" dir="auto">
              {open.body || open.preview}
            </div>
          </article>
        ) : (
          <div className="grid h-full place-items-center text-center">
            <div>
              <FileText size={26} className="mx-auto text-[var(--color-text-tertiary)]" strokeWidth={1.3} />
              <p className="mt-3 text-[13.5px] text-[var(--color-text-tertiary)]">{t('selectMail')}</p>
            </div>
          </div>
        )}
        {draft && <Composer draft={draft} source={open} onClose={() => setDraft(null)} />}
      </section>
    </div>
  );
}

function Composer({ draft, source, onClose }: { draft: Draft; source: MailMessage | null; onClose: () => void }) {
  const t = useT();
  const [d, setD] = useState(draft);
  const [instructions, setInstructions] = useState('');
  const [writing, setWriting] = useState(false);
  const [saving, setSaving] = useState(false);
  const isReply = !!source && draft.subject.startsWith('Re:');

  const write = async () => {
    if (!source) return;
    setWriting(true);
    try {
      const body = await aria.assist('reply', `From: ${source.from}\nSubject: ${source.subject}\n\n${source.body}`, instructions);
      setD((x) => ({ ...x, body }));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setWriting(false);
    }
  };

  return (
    <div className="fixed bottom-6 end-6 z-40 w-[560px] max-w-[calc(100vw-48px)]">
      <div className="aria-glass aria-rise !bg-[rgba(10,16,32,0.92)] p-5">
        <div className="flex items-center justify-between">
          <div className="text-[14px] font-medium">{isReply ? t('draftReply') : t('compose')}</div>
          <button className="aria-icon-btn" onClick={onClose} aria-label={t('cancel')}><X size={15} /></button>
        </div>
        <div className="mt-4 flex flex-col gap-2.5">
          <input className="aria-input" placeholder={t('to')} value={d.to} onChange={(e) => setD({ ...d, to: e.target.value })} />
          <input className="aria-input" dir="auto" placeholder={t('subject')} value={d.subject} onChange={(e) => setD({ ...d, subject: e.target.value })} />
          {isReply && (
            <div className="flex gap-2">
              <input className="aria-input" dir="auto" placeholder={t('replyInstructions')} value={instructions} onChange={(e) => setInstructions(e.target.value)} />
              <button className="aria-btn shrink-0" onClick={() => void write()} disabled={writing}>
                {writing ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} ARIA
              </button>
            </div>
          )}
          <textarea className="aria-input" dir="auto" rows={9} value={d.body} onChange={(e) => setD({ ...d, body: e.target.value })} />
        </div>
        <div className="mt-4 flex items-center justify-between gap-3">
          <p className="text-[11.5px] text-[var(--color-text-tertiary)]">ARIA never sends mail on her own.</p>
          <button
            className="aria-btn aria-btn-primary"
            disabled={!d.to.trim() || saving}
            onClick={async () => {
              setSaving(true);
              try {
                await aria.draft(d);
                toast.success(t('draftSaved'));
                onClose();
              } catch (e) {
                toast.error((e as Error).message);
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving && <Loader2 size={14} className="animate-spin" />} {t('saveDraft')}
          </button>
        </div>
      </div>
    </div>
  );
}

function shortDate(raw: string): string {
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date();
  return d.toDateString() === today.toDateString()
    ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}
