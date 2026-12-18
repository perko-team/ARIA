// Must stay the first import: fills in crypto.randomUUID before any module uses it.
import './lib/polyfills';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { ErrorBoundary } from './components/ErrorBoundary';
import App from './App';
import { UltronPage } from './pages/UltronPage';
import { initApiBase } from './lib/api';
import { onPhone } from './lib/phone';
import { initAnalytics } from './lib/analytics';
import './index.css';

function applyTheme() {
  // ARIA is designed dark-only.
  document.documentElement.classList.add('dark');
  document.documentElement.classList.remove('light');
}

applyTheme();

// Fetch the API base URL from the Tauri backend before rendering.
// This ensures ULTRON_PORT is defined in one place (the Rust backend).
// In non-Tauri environments this is a no-op.
initApiBase().finally(() => {
  // Kick off analytics init in the background — it's never awaited so
  // a slow/failed identity fetch never delays UI render.
  void initAnalytics();

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        <BrowserRouter>
          {/* The Android app is the Ultron HUD only: no desktop setup, dashboard or updater. */}
          {onPhone() ? <UltronPage /> : <App />}
        </BrowserRouter>
      </ErrorBoundary>
    </StrictMode>,
  );
});
