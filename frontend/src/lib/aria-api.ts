// ARIA secretary API: tasks, reminders, mail and the overview (src/ultron/server/aria_routes.py).
import { apiFetch } from './api';

export type Priority = 'low' | 'normal' | 'high';
export interface Task {
  id: number;
  title: string;
  notes: string;
  due: number | null; // unix seconds
  priority: Priority;
  done: boolean;
  created: number;
}
export interface Reminder { id: number; due: number; text: string }
export interface MailSummary {
  id: string;
  from: string;
  to: string;
  subject: string;
  date: string;
  preview: string;
  unread: boolean;
}
export interface MailMessage extends MailSummary { body: string }
export interface ActionEntry { ts: number; channel: string; tool: string; args: string; result: string }
export interface Overview {
  open_tasks: number;
  due_today: number;
  done_today: number;
  reminders: Reminder[];
  activity: ActionEntry[];
}

export class AriaError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const json = init.body !== undefined;
  const r = await apiFetch(`/v1/aria${path}`, {
    ...init,
    headers: json ? { 'Content-Type': 'application/json' } : {},
  });
  if (!r.ok) {
    let detail = `${r.status}`;
    try {
      detail = (await r.json()).detail ?? detail;
    } catch { /* not json */ }
    throw new AriaError(r.status, String(detail));
  }
  return r.json() as Promise<T>;
}

const body = (b: unknown) => JSON.stringify(b);

export const aria = {
  overview: () => call<Overview>('/overview'),
  tasks: () => call<{ tasks: Task[] }>('/tasks').then((r) => r.tasks),
  addTask: (t: { title: string; notes?: string; due?: number | null; priority?: Priority; remind?: boolean }) =>
    call<Task>('/tasks', { method: 'POST', body: body(t) }),
  updateTask: (id: number, patch: Partial<Omit<Task, 'id' | 'created'>>) =>
    call<Task>(`/tasks/${id}`, { method: 'PATCH', body: body(patch) }),
  deleteTask: (id: number) => call<{ deleted: boolean }>(`/tasks/${id}`, { method: 'DELETE' }),
  reminders: () => call<{ reminders: Reminder[] }>('/reminders').then((r) => r.reminders),
  addReminder: (text: string, due: number) =>
    call<Reminder>('/reminders', { method: 'POST', body: body({ text, due }) }),
  cancelReminder: (id: number) => call<{ cancelled: boolean }>(`/reminders/${id}`, { method: 'DELETE' }),
  mail: (q = '', unread = false) =>
    call<{ total: number; messages: MailSummary[] }>(
      `/mail?q=${encodeURIComponent(q)}&unread=${unread}`,
    ),
  message: (id: string) => call<MailMessage>(`/mail/${encodeURIComponent(id)}`),
  draft: (d: { to: string; subject: string; body: string }) =>
    call<{ saved: boolean }>('/mail/draft', { method: 'POST', body: body(d) }),
  assist: (mode: 'summarize' | 'reply', text: string, instructions = '') =>
    call<{ text: string }>('/mail/assist', { method: 'POST', body: body({ mode, text, instructions }) }).then(
      (r) => r.text,
    ),
};

/** "in 2h", "tomorrow 09:00", for due dates (unix seconds). */
export function formatDue(due: number | null, lang: 'en' | 'he' = 'en'): string {
  if (!due) return '';
  const d = new Date(due * 1000);
  const now = new Date();
  const locale = lang === 'he' ? 'he-IL' : 'en-US';
  const time = d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const diff = Math.round((day - today) / 86400000);
  const words = lang === 'he' ? ['היום', 'מחר', 'אתמול'] : ['Today', 'Tomorrow', 'Yesterday'];
  if (diff === 0) return `${words[0]} ${time}`;
  if (diff === 1) return `${words[1]} ${time}`;
  if (diff === -1) return `${words[2]} ${time}`;
  return `${d.toLocaleDateString(locale, { month: 'short', day: 'numeric' })} ${time}`;
}

/** The display name from a From header: 'Dana Levi <d@x.com>' -> 'Dana Levi'. */
export function senderName(from: string): string {
  const m = from.match(/^\s*"?([^"<]+?)"?\s*</);
  return (m ? m[1] : from).trim() || from;
}
