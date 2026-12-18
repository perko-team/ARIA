import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { Bell, BellOff, Check, Flag, Mic, Plus, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { aria, formatDue, type Priority, type Reminder, type Task } from '../../lib/aria-api';
import { useAssistant } from '../../lib/aria-assistant';
import { useVoicePrefs } from '../../lib/aria-voice';
import { useT } from '../../lib/aria-i18n';

type Filter = 'all' | 'today' | 'upcoming' | 'completed';

const PRIO_COLOR: Record<Priority, string> = {
  low: 'var(--color-text-tertiary)',
  normal: 'var(--aria-ice)',
  high: '#f2b3a3',
};

/** datetime-local value <-> unix seconds */
const toLocalInput = (ts: number) => {
  const d = new Date(ts * 1000);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
};
const fromLocalInput = (v: string) => (v ? new Date(v).getTime() / 1000 : null);

export function TasksPage() {
  const t = useT();
  const lang = useVoicePrefs((s) => s.uiLanguage);
  const navigate = useNavigate();
  const phase = useAssistant((s) => s.phase);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const [priority, setPriority] = useState<Priority>('normal');
  const [remind, setRemind] = useState(true);
  const [notes, setNotes] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    aria.tasks().then(setTasks).then(() => setError(null)).catch((e) => setError(String(e.message)));
    aria.reminders().then(setReminders).catch(() => {});
  }, []);
  useEffect(load, [load]);
  // ARIA may have changed the list by voice.
  useEffect(() => {
    if (phase === 'idle') load();
  }, [phase, load]);

  const shown = useMemo(() => {
    const endOfDay = new Date();
    endOfDay.setHours(23, 59, 59, 999);
    const eod = endOfDay.getTime() / 1000;
    return tasks.filter((x) => {
      if (filter === 'completed') return x.done;
      if (x.done) return filter === 'all';
      if (filter === 'today') return x.due !== null && x.due <= eod;
      if (filter === 'upcoming') return x.due !== null && x.due > eod;
      return true;
    });
  }, [tasks, filter]);

  const add = async () => {
    if (!title.trim()) return;
    try {
      const dueTs = fromLocalInput(due);
      const task = await aria.addTask({ title: title.trim(), notes, due: dueTs, priority, remind: remind && !!dueTs });
      setTasks((ts) => [task, ...ts]);
      setTitle('');
      setNotes('');
      setDue('');
      setPriority('normal');
      setExpanded(false);
      if (remind && dueTs) aria.reminders().then(setReminders).catch(() => {});
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const toggle = async (task: Task) => {
    setTasks((ts) => ts.map((x) => (x.id === task.id ? { ...x, done: !x.done } : x)));
    try {
      await aria.updateTask(task.id, { done: !task.done });
    } catch {
      load();
    }
  };

  const remove = async (task: Task) => {
    setTasks((ts) => ts.filter((x) => x.id !== task.id));
    await aria.deleteTask(task.id).catch(load);
  };

  const byVoice = () => {
    navigate('/assistant');
    useAssistant.getState().newSession();
    setTimeout(() => useAssistant.getState().toggleListening(), 150);
  };

  const filters: Filter[] = ['all', 'today', 'upcoming', 'completed'];
  const fLabel = { all: t('all'), today: t('today'), upcoming: t('upcomingF'), completed: t('completed') };
  const counts = {
    all: tasks.filter((x) => !x.done).length,
    completed: tasks.filter((x) => x.done).length,
  } as Record<Filter, number | undefined>;

  return (
    <div className="aria-scroll h-full overflow-y-auto">
      <div className="mx-auto grid max-w-[1240px] grid-cols-1 gap-6 px-10 pb-12 pt-10 xl:grid-cols-[1fr_340px]">
        <div className="min-w-0">
          <div className="aria-rise flex items-end justify-between">
            <div>
              <div className="aria-eyebrow">{t('personal')}</div>
              <h1 className="aria-title mt-2 text-[38px]">{t('tasks')}</h1>
            </div>
            <button className="aria-btn" onClick={byVoice}>
              <Mic size={15} /> {t('byVoice')}
            </button>
          </div>

          {/* Composer */}
          <div className="aria-glass aria-rise aria-rise-1 mt-7 p-3">
            <div className="flex items-center gap-2">
              <Plus size={18} className="ms-2 text-[var(--color-text-tertiary)]" />
              <input
                className="h-11 flex-1 bg-transparent text-[15px] outline-none placeholder:text-[var(--color-text-tertiary)]"
                dir="auto"
                value={title}
                placeholder={t('taskPlaceholder')}
                onChange={(e) => setTitle(e.target.value)}
                onFocus={() => setExpanded(true)}
                onKeyDown={(e) => e.key === 'Enter' && void add()}
              />
              <button className="aria-btn aria-btn-primary" onClick={() => void add()} disabled={!title.trim()}>
                {t('addTask')}
              </button>
            </div>
            <div className="grid transition-all duration-300" style={{ gridTemplateRows: expanded ? '1fr' : '0fr' }}>
              <div className="overflow-hidden">
                <div className="mt-3 grid grid-cols-[1fr_auto_auto] items-center gap-3 border-t border-[var(--color-border-subtle)] px-2 pt-3">
                  <input className="aria-input" dir="auto" placeholder={t('notes')} value={notes} onChange={(e) => setNotes(e.target.value)} />
                  <input className="aria-input !w-[210px]" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} aria-label={t('due')} />
                  <div className="flex items-center gap-1 rounded-full border border-[var(--color-border)] p-1">
                    {(['low', 'normal', 'high'] as Priority[]).map((p) => (
                      <button
                        key={p}
                        onClick={() => setPriority(p)}
                        className="flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-[12.5px] transition-colors"
                        style={{
                          background: priority === p ? 'rgba(143,184,255,0.14)' : undefined,
                          color: priority === p ? 'var(--color-text)' : 'var(--color-text-secondary)',
                        }}
                      >
                        <Flag size={11} style={{ color: PRIO_COLOR[p] }} /> {t(p)}
                      </button>
                    ))}
                  </div>
                </div>
                <label className="mt-3 flex cursor-pointer items-center gap-2 px-2 pb-1 text-[13px] text-[var(--color-text-secondary)]">
                  <input type="checkbox" className="accent-[var(--aria-ice)]" checked={remind} onChange={(e) => setRemind(e.target.checked)} />
                  {t('remindMe')}
                </label>
              </div>
            </div>
          </div>

          {/* Filters */}
          <div className="aria-rise aria-rise-2 mt-6 flex gap-1.5">
            {filters.map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className="aria-chip cursor-pointer !h-8 !px-4 !text-[12.5px] transition-colors"
                style={filter === f ? { color: 'var(--color-text)', background: 'rgba(143,184,255,0.16)', borderColor: 'rgba(143,184,255,0.3)' } : undefined}
              >
                {fLabel[f]}
                {counts[f] !== undefined && <span className="opacity-60">{counts[f]}</span>}
              </button>
            ))}
          </div>

          {error && <p className="mt-6 text-[13px] text-[var(--color-error)]">{t('backendOffline')} ({error})</p>}

          <ul className="mt-4 flex flex-col gap-2">
            {shown.length === 0 && !error && (
              <li className="aria-glass-soft px-6 py-10 text-center text-[13.5px] text-[var(--color-text-tertiary)]">{t('noTasks')}</li>
            )}
            {shown.map((task) => (
              <li
                key={task.id}
                className="aria-glass-soft aria-card-hover group flex items-center gap-4 px-5 py-4"
                style={{ opacity: task.done ? 0.55 : 1 }}
              >
                <button className="aria-check" data-on={task.done} onClick={() => void toggle(task)} aria-label={task.done ? 'Mark not done' : 'Mark done'}>
                  {task.done && <Check size={12} strokeWidth={3} />}
                </button>
                <div className="min-w-0 flex-1">
                  <div className={`truncate text-[14.5px] ${task.done ? 'line-through' : ''}`} dir="auto">{task.title}</div>
                  {(task.notes || task.due) && (
                    <div className="mt-0.5 flex items-center gap-3 text-[12px] text-[var(--color-text-tertiary)]">
                      {task.due && (
                        <span style={{ color: !task.done && task.due < Date.now() / 1000 ? 'var(--color-error)' : undefined }}>
                          {formatDue(task.due, lang)}
                        </span>
                      )}
                      {task.notes && <span className="truncate" dir="auto">{task.notes}</span>}
                    </div>
                  )}
                </div>
                <Flag size={13} style={{ color: PRIO_COLOR[task.priority] }} aria-label={t(task.priority)} />
                {!task.done && (
                  <input
                    type="datetime-local"
                    className="aria-input !h-8 !w-[190px] !text-[12px] opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
                    value={task.due ? toLocalInput(task.due) : ''}
                    onChange={async (e) => {
                      const d = fromLocalInput(e.target.value);
                      setTasks((ts) => ts.map((x) => (x.id === task.id ? { ...x, due: d } : x)));
                      await aria.updateTask(task.id, { due: d }).catch(load);
                    }}
                    aria-label={t('due')}
                  />
                )}
                <button className="aria-icon-btn opacity-0 group-hover:opacity-100" onClick={() => void remove(task)} aria-label={t('delete')}>
                  <Trash2 size={14} />
                </button>
              </li>
            ))}
          </ul>
        </div>

        {/* Reminders */}
        <aside className="aria-glass aria-rise aria-rise-3 h-fit p-6 xl:sticky xl:top-10">
          <div className="flex items-center gap-2.5 text-[14px] font-medium">
            <Bell size={15} strokeWidth={1.6} className="text-[var(--aria-ice)]" /> {t('reminders')}
          </div>
          <p className="mt-2 text-[12.5px] leading-relaxed text-[var(--color-text-tertiary)]">
            {lang === 'he' ? 'אומר לך אותן בקול בזמן שנקבע.' : 'I will say these out loud when they are due.'}
          </p>
          <ul className="mt-4 flex flex-col">
            {reminders.length === 0 && <li className="py-3 text-[13px] text-[var(--color-text-tertiary)]">{t('noReminders')}</li>}
            {reminders.map((r) => (
              <li key={r.id} className="group flex items-center gap-3 border-b border-[var(--color-border-subtle)] py-3 last:border-0">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13.5px]" dir="auto">{r.text}</div>
                  <div className="text-[11.5px] text-[var(--color-text-tertiary)]">{formatDue(r.due, lang)}</div>
                </div>
                <button
                  className="aria-icon-btn !h-7 !w-7 opacity-0 group-hover:opacity-100"
                  onClick={async () => {
                    setReminders((rs) => rs.filter((x) => x.id !== r.id));
                    await aria.cancelReminder(r.id).catch(load);
                  }}
                  aria-label={t('cancel')}
                >
                  <BellOff size={13} />
                </button>
              </li>
            ))}
          </ul>
          <QuickReminder onAdded={load} />
        </aside>
      </div>
    </div>
  );
}

function QuickReminder({ onAdded }: { onAdded: () => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [when, setWhen] = useState(() => toLocalInput(Date.now() / 1000 + 3600));
  if (!open)
    return (
      <button className="aria-btn mt-4 w-full justify-center" onClick={() => setOpen(true)}>
        <Plus size={14} /> {t('reminders')}
      </button>
    );
  return (
    <div className="mt-4 flex flex-col gap-2">
      <input className="aria-input" dir="auto" autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={t('taskPlaceholder')} />
      <input className="aria-input" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
      <div className="flex gap-2">
        <button
          className="aria-btn aria-btn-primary flex-1 justify-center"
          disabled={!text.trim() || !when}
          onClick={async () => {
            try {
              await aria.addReminder(text.trim(), fromLocalInput(when)!);
              setText('');
              setOpen(false);
              onAdded();
            } catch (e) {
              toast.error((e as Error).message);
            }
          }}
        >
          {t('remindMe')}
        </button>
        <button className="aria-icon-btn" onClick={() => setOpen(false)} aria-label={t('cancel')}>
          <X size={15} />
        </button>
      </div>
    </div>
  );
}
