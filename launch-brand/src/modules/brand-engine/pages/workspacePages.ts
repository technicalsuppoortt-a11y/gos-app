import { lazy } from 'react';
import type { AppMode } from '../data/types';
import { readWorkspaceView, workspaceViews } from '../data/workspaceNavigation';
import { retryImport } from '../../../lib/chunkRecovery';
import { BuilderPage as EagerBuilderPage } from './BuilderPage';
import { DashboardPage as EagerDashboardPage } from './DashboardPage';

const loaders = {
  wizard: () => retryImport(() => import('./WizardPage').then(module => ({ default: module.WizardPage }))),
  builder: () => Promise.resolve({ default: EagerBuilderPage }),
  dashboard: () => Promise.resolve({ default: EagerDashboardPage }),
};
const loadDiscovery = () => retryImport(() => import('../components/brandengine/BusinessDiscoveryStep').then(module => ({ default: module.BusinessDiscoveryStep })));
const loadBranding = () => retryImport(() => import('../components/brandengine/BrandingStudio').then(module => ({ default: module.BrandingStudio })));
const loadDeployment = () => retryImport(() => import('../components/brandengine/PlatformDeployment').then(module => ({ default: module.PlatformDeployment })));

export const WizardPage = lazy(loaders.wizard);
export const BuilderPage = EagerBuilderPage;
export const DashboardPage = EagerDashboardPage;

// Start code loading alongside the draft request, before the shell mounts.
// A failed preload is retried by React.lazy when the page is rendered.
export function preloadWorkspacePage(mode: AppMode = 'wizard', step = 13) {
  void loaders[mode]().catch(() => undefined);
  if (mode === 'wizard' && step === 13)
    void loadDiscovery().catch(() => undefined);
  if (mode === 'wizard' && (step === 14 || step === 18))
    void loadBranding().catch(() => undefined);
  if (mode === 'wizard' && step === 18)
    void loadDeployment().catch(() => undefined);
}

export function preloadWorkspaceFromSearch(search = typeof window !== 'undefined' ? window.location.search : '') {
  const view = readWorkspaceView(search);
  const target = view ? workspaceViews[view] : workspaceViews.discover;
  preloadWorkspacePage(target.mode, target.step);
}

export function preloadAllWorkspacePages() {
  return Promise.allSettled([
    loaders.wizard(), loadDiscovery(), loadBranding(), loadDeployment(),
  ]);
}
