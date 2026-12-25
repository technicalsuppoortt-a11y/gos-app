import { preloadableLazy as lazy } from './preloadableLazy';

export const LazyAdminLayout = lazy(() => import('../components/layout/AdminLayout').then(m => ({ default: m.AdminLayout })));
export const LazyAdminDashboard = lazy(() => import('../pages/admin/AdminDashboard').then(m => ({ default: m.AdminDashboard })));
export const LazyAdminWorkspace = lazy(() => import('../pages/admin/AdminWorkspace').then(m => ({ default: m.AdminWorkspace })));
export const LazyAdminTools = lazy(() => import('../pages/admin/AdminTools').then(m => ({ default: m.AdminTools })));
export const LazySalesControl = lazy(() => import('../pages/ai-sales-agent/ControlPage').then(m => ({ default: m.ControlPage })));
export const LazyAdminUsers = lazy(() => import('../pages/onboarding/AdminUsers').then(m => ({ default: m.AdminUsers })));
export const LazyAdminAffiliatesPage = lazy(() => import('../pages/super-admin/SuperAdminAffiliatesPage').then(m => ({ default: m.SuperAdminAffiliatesPage })));
export const LazyBusinessAssetsPage = lazy(() => import('../pages/admin/BusinessAssetsPage').then(m => ({ default: m.BusinessAssetsPage })));
export const LazyKnowledgeResourceEditorPage = lazy(() => import('../pages/admin/KnowledgeResourceEditorPage').then(m => ({ default: m.KnowledgeResourceEditorPage })));
export const LazyAdminSupportChat = lazy(() => import('../pages/support/SupportChat').then(m => ({ default: m.SupportChat })));
export const LazyAdminTemplateEditorPage = lazy(() => import('../pages/admin/AdminTemplateEditorPage'));
export const LazyAdminAutomationTemplateList = lazy(() => import('../pages/flow-builder/admin/AutomationTemplates').then(m => ({ default: m.AutomationTemplateList })));

/** Preloads a specific `/admin` route module on hover/focus so tab transitions never hit a Suspense fallback. */
export function preloadAdminRoute(pathname: string) {
  const clean = pathname.split('?')[0].replace(/\/$/, '') || '/admin/dashboard';
  if (clean === '/admin' || clean === '/admin/dashboard') return LazyAdminDashboard.preload();
  if (clean === '/admin/tools') return LazyAdminTools.preload();
  if (clean === '/admin/ai-sales-agent') return LazySalesControl.preload();
  if (clean === '/admin/users') return LazyAdminUsers.preload();
  if (clean === '/admin/affiliates') return LazyAdminAffiliatesPage.preload();
  if (clean === '/admin/business-assets') return LazyBusinessAssetsPage.preload();
  if (clean.startsWith('/admin/business-assets/knowledge')) return LazyKnowledgeResourceEditorPage.preload();
  if (clean === '/admin/support') return LazyAdminSupportChat.preload();
  if (clean.startsWith('/admin/automation-templates')) return LazyAdminAutomationTemplateList.preload();
  if (clean.startsWith('/admin/templates/')) return LazyAdminTemplateEditorPage.preload();
  if (clean.startsWith('/admin/')) return LazyAdminWorkspace.preload();
  return Promise.resolve();
}

/** Warms all primary Admin sidebar route chunks during browser idle time. */
export function warmAdminRoutes() {
  void Promise.allSettled([
    LazyAdminDashboard.preload(),
    LazyAdminWorkspace.preload(),
    LazyAdminTools.preload(),
    LazyAdminUsers.preload(),
    LazyBusinessAssetsPage.preload(),
    LazyAdminSupportChat.preload(),
  ]);
}
