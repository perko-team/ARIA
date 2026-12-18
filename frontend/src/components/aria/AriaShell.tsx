import { useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';
import {
  Home, MessageCircle, ListChecks, Mail, Settings2, ChevronDown, Bot, Database,
  BarChart3, ScrollText, AudioLines, MessagesSquare,
} from 'lucide-react';
import { ApprovalBell } from '../ApprovalBell';
import { checkHealth } from '../../lib/api';
import { useAssistant, useOrbState } from '../../lib/aria-assistant';
import { interrupt } from '../../lib/aria-voice';
import { useDirection, useT } from '../../lib/aria-i18n';
import { AriaOrb } from './AriaOrb';

const MAIN = [
  { path: '/', icon: Home, key: 'home' },
  { path: '/assistant', icon: MessageCircle, key: 'assistant' },
  { path: '/tasks', icon: ListChecks, key: 'tasks' },
  { path: '/emails', icon: Mail, key: 'emails' },
  { path: '/settings', icon: Settings2, key: 'settings' },
] as const;

const ADVANCED = [
  { path: '/chat', icon: MessagesSquare, key: 'modelChat' },
  { path: '/ultron', icon: AudioLines, key: 'voiceHud' },
  { path: '/agents', icon: Bot, key: 'agents' },
  { path: '/data-sources', icon: Database, key: 'dataSources' },
  { path: '/dashboard', icon: BarChart3, key: 'dashboard' },
  { path: '/logs', icon: ScrollText, key: 'logs' },
] as const;

export function AriaShell() {
  const t = useT();
  useDirection();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const orb = useOrbState();
  const [online, setOnline] = useState<boolean | null>(null);
  const [advOpen, setAdvOpen] = useState(() => ADVANCED.some((a) => a.path === pathname));

  useEffect(() => {
    const check = () => checkHealth().then(setOnline);
    check();
    const id = setInterval(check, 30000);
    window.addEventListener('focus', check);
    return () => {
      clearInterval(id);
      window.removeEventListener('focus', check);
    };
  }, []);

  // Space talks (outside text fields), Escape interrupts ARIA.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el.closest('input, textarea, select, [contenteditable="true"]');
      if (e.key === 'Escape') {
        interrupt();
        if (useAssistant.getState().phase !== 'idle') useAssistant.getState().stop();
      }
      if (e.code === 'Space' && !typing && !e.repeat && (pathname === '/' || pathname === '/assistant')) {
        e.preventDefault();
        useAssistant.getState().toggleListening();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pathname]);

  const isActive = (p: string) => (p === '/' ? pathname === '/' : pathname.startsWith(p));

  return (
    <div className="relative flex h-full w-full overflow-hidden text-[var(--color-text)]">
      <div className="aria-backdrop" aria-hidden />
      <ApprovalBell />

      <aside className="relative z-10 flex w-[248px] shrink-0 flex-col border-e border-[var(--color-border-subtle)] bg-[var(--color-sidebar)] px-4 pb-4 pt-6 backdrop-blur-2xl">
        <button onClick={() => navigate('/')} className="mb-8 flex items-center gap-3 px-2 cursor-pointer" aria-label="ARIA home">
          <div className="relative -m-2"><AriaOrb state={orb} size={44} /></div>
          <div className="text-start">
            <div className="aria-silver-text text-[19px] font-medium tracking-[0.32em]">ARIA</div>
            <div className="text-[10.5px] tracking-[0.12em] text-[var(--color-text-tertiary)] uppercase">{t(orb)}</div>
          </div>
        </button>

        <nav className="flex flex-col gap-1 px-1">
          {MAIN.map(({ path, icon: Icon, key }) => (
            <button key={path} className="aria-nav-item" data-active={isActive(path)} onClick={() => navigate(path)}>
              <Icon size={17} strokeWidth={1.6} />
              <span>{t(key)}</span>
            </button>
          ))}
        </nav>

        <div className="mt-6 px-1">
          <button
            className="aria-eyebrow flex w-full items-center justify-between px-3 py-2 cursor-pointer hover:text-[var(--color-text-secondary)]"
            onClick={() => setAdvOpen((v) => !v)}
            aria-expanded={advOpen}
          >
            {t('advanced')}
            <ChevronDown size={13} className="transition-transform" style={{ transform: advOpen ? 'rotate(180deg)' : undefined }} />
          </button>
          <div
            className="grid transition-all duration-300"
            style={{ gridTemplateRows: advOpen ? '1fr' : '0fr', opacity: advOpen ? 1 : 0 }}
          >
            <div className="flex flex-col gap-0.5 overflow-hidden">
              {ADVANCED.map(({ path, icon: Icon, key }) => (
                <button
                  key={path}
                  className="aria-nav-item !h-9 !text-[13px]"
                  data-active={isActive(path)}
                  onClick={() => navigate(path)}
                  tabIndex={advOpen ? 0 : -1}
                >
                  <Icon size={15} strokeWidth={1.6} />
                  <span>{t(key)}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-auto px-2">
          <div className="aria-hairline mb-4" />
          <div className="flex items-center gap-2 text-[12px] text-[var(--color-text-tertiary)]">
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{
                background: online === false ? 'var(--color-error)' : online ? 'var(--color-success)' : 'var(--color-text-tertiary)',
                boxShadow: online ? '0 0 8px var(--color-success)' : undefined,
              }}
            />
            {online === false ? t('backendOffline') : 'Local · private'}
          </div>
        </div>
      </aside>

      <main className="relative z-10 flex min-w-0 flex-1 flex-col overflow-hidden">
        <Outlet />
      </main>
    </div>
  );
}
