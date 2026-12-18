import { useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { ApprovalBell } from '../ApprovalBell';
import { checkHealth } from '../../lib/api';
import { useAssistant } from '../../lib/aria-assistant';
import { interrupt } from '../../lib/aria-voice';
import { useDirection, useT } from '../../lib/aria-i18n';
import { AriaIsland, type AriaState } from './AriaIsland';

const MAIN = [
  { path: '/', key: 'home' },
  { path: '/assistant', key: 'assistant' },
  { path: '/tasks', key: 'tasks' },
  { path: '/emails', key: 'emails' },
  { path: '/settings', key: 'settings' },
] as const;


export function AriaShell() {
  const t = useT();
  useDirection();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  // ?island=thinking shows one state (for checking the look)
  const preview = new URLSearchParams(search).get('island') as AriaState | null;
  const [online, setOnline] = useState<boolean | null>(null);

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
    <div className="flex h-full w-full flex-col overflow-hidden bg-[var(--color-bg)] text-[var(--color-text)]">
      <ApprovalBell />
      {/* One bar on the page ground: wordmark and links on the start, ARIA's island in the middle. */}
      <header className="relative z-10 flex h-14 shrink-0 items-center gap-6 px-6">
        <div className="flex items-center gap-4">
        <button onClick={() => navigate('/')} className="cursor-pointer text-[15px] font-semibold tracking-[0.08em]" aria-label="ARIA home">
          ARIA
        </button>
        <nav className="hidden items-center lg:flex">
          {MAIN.map(({ path, key }) => (
            <button key={path} className="aria-nav-item" data-active={isActive(path)} aria-current={isActive(path) ? 'page' : undefined} onClick={() => navigate(path)}>
              {t(key)}
            </button>
          ))}
        </nav>
        </div>
        {/* Centred on the window, like a phone's island; narrower than the gap between the clusters. */}
        <div className="pointer-events-none absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-center">
          <div className="pointer-events-auto flex max-w-[calc(100vw-200px)] justify-center lg:max-w-[max(240px,calc(100vw-1040px))]">
            <AriaIsland preview={preview ?? undefined} />
          </div>
        </div>
        <div className="ms-auto flex items-center gap-2 pe-12 text-[12px] text-[var(--color-text-tertiary)]">
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ background: online === false ? 'var(--color-error)' : online ? 'var(--color-success)' : '#5c5f66' }}
          />
          <span className="hidden sm:inline">{online === false ? t('backendOffline') : t('online')}</span>
        </div>
      </header>
      <nav className="flex shrink-0 gap-1 overflow-x-auto px-4 pb-2 lg:hidden">
        {MAIN.map(({ path, key }) => (
          <button key={path} className="aria-nav-item shrink-0" data-active={isActive(path)} onClick={() => navigate(path)}>
            {t(key)}
          </button>
        ))}
      </nav>
      <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
        <Outlet />
      </main>
    </div>
  );
}
