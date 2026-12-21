import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { hasInitialLocaleReady, i18nReady } from './i18n/i18n';
import { preloadInitialRoute } from './router';
import './index.css';
import './layout-shell.css';
import './global-controls.css';
import './i18n/rtl.css';
import './theme-surfaces.css';
import './theme-controls.css';
import './light-contrast.css';
import './control-polish.css';
import './module-updates.css';
import './branding/upclick.css';
import './context/workspace-customization.css';
import './styles/compact-workspace.css';

// Overlap initial route downloads with session startup on network-loaded entry for target dashboard routes.
// Cache hits and unavailable resource timing keep the normal loading order.
if (import.meta.env.PROD && /^\/dashboard(?:\/(?:support|media-storage))?\/?$/.test(location.pathname)) {
  const entry = performance.getEntriesByName(import.meta.url, 'resource')[0] as PerformanceResourceTiming | undefined;
  if (entry && entry.transferSize > 0) void preloadInitialRoute(location.pathname);
}

const mountApp = () => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
};

if (hasInitialLocaleReady()) {
  mountApp();
} else {
  void i18nReady.then(mountApp);
}
