import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './launch-brand-tokens.css'
import './index.css'
import './launch-brand-identity.css'
import './i18n';
import LaunchBrandHost from './host/LaunchBrandHost'
import { startLaunchBrandSession } from './host/session'
import { preloadBrandWorkspace } from './services/preloadBrandWorkspace'
import { installLaunchBrandChunkRecovery, LaunchBrandErrorBoundary } from './lib/chunkRecovery'

installLaunchBrandChunkRecovery();
document.documentElement.style.visibility = '';

// gos-app host for Launch Brand. Joe Academy's own App shell is not copied:
// this file only signs the user in from their Joe Academy ticket and renders
// the original /launch-brand page.
if (!window.location.pathname.startsWith('/launch-brand/admin-settings')) {
  startLaunchBrandSession();
  // Download BrandEngineModule + active step chunks in parallel with ticket/auth handshake.
  preloadBrandWorkspace();
}
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LaunchBrandErrorBoundary>
      <LaunchBrandHost />
    </LaunchBrandErrorBoundary>
  </StrictMode>,
)
