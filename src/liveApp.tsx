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

// Overlap initial route downloads with Firebase Auth/session startup for target dashboard and standalone landing routes.
if (
  /^\/dashboard(?:\/(?:automation|follow-up|ai-followup|support|media-storage))?\/?$/.test(location.pathname) ||
  /^\/upklick-official(?:\/|$)/i.test(location.pathname) ||
  /^\/(?:register|signup)\//i.test(location.pathname)
) {
  void preloadInitialRoute(location.pathname, location.search);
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
