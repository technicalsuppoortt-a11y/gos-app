import { PlatformToolBoundary } from '../backend/platformTools';
import type { RouteObject } from 'react-router-dom';
import { WorkspaceData } from '../backend/workspace';
import { useUILanguage, localizeNode } from '../i18n/display';
import React from 'react';
import { createBrowserRouter, Navigate, useSearchParams } from 'react-router-dom';
import { DefaultRedirect, ProtectedRoute } from './ProtectedRoute';
import { platformTeamRoles } from './platformAccess';
import { Suspended } from './RouteBoundary';
import { preloadableLazy as lazy } from './preloadableLazy';
import type { Role } from '../types/auth';
import '../route-loading.css';

import {
  LazyAdminAutomationTemplateList as AutomationTemplateList,
  LazyAdminDashboard as AdminDashboard,
  LazyAdminLayout as AdminLayout,
  LazyAdminSupportChat as SupportChat,
  LazyAdminTemplateEditorPage as AdminTemplateEditorPage,
  LazyAdminTools as AdminTools,
  LazySalesControl as SalesControl,
  LazyAdminUsers as AdminUsers,
  LazyAdminWorkspace as AdminWorkspace,
  LazyBusinessAssetsPage as BusinessAssetsPage,
  LazyKnowledgeResourceEditorPage as KnowledgeResourceEditorPage,
  preloadAdminRoute,
  warmAdminRoutes,
} from './adminPreload';
import {
  LazyActivityPage as ActivityPage,
  LazyAdsManager as AdsManager,
  LazyAISalesAgent as AISalesAgentPage,
  LazyAICopilot as AICopilot,
  LazyAppointmentEditorPage as AppointmentEditorPage,
  LazyBookingEditorPage as BookingEditorPage,
  LazyCRMRecord as CRMRecord,
  LazyDashboardPage as DashboardPage,
  LazyFunnelBuilder as FunnelBuilder,
  LazyFinance as Finance,
  LazyMarketingHub as MarketingHub,
  LazyProductWorkspace as ProductWorkspace,
  LazySettingsWorkspace as SettingsWorkspace,
  LazyUserLayout as UserLayout,
  LazyUserSupportPage as UserSupportPage,
  preloadUserRoute,
  warmUserDashboardRoutes,
} from './userPreload';
export { preloadAdminRoute, warmAdminRoutes, preloadUserRoute, warmUserDashboardRoutes };
const CommercePolicyPage = lazy(() => import('../pages/commerce/CommercePolicyPage').then(module => ({ default: module.CommercePolicyPage })));
const StripeConnectReturn = lazy(() => import('../pages/settings/StripeConnectPanel').then(module => ({ default: module.StripeConnectReturn })));
const EmailActionPage = lazy(() => import('../pages/auth/EmailActionPage').then(module => ({ default: module.EmailActionPage })));
const PhoenixSignIn = lazy(() => import('../pages/auth/PhoenixSignIn'));

const ActivationPage = lazy(() => import('../pages/auth/ActivationLinkPage').then(module => ({ default: module.ActivationPage })));
const ActivateAccountPage = lazy(() => import('../pages/onboarding/ActivateAccountPage'));
// OnboardingWizard is temporarily disabled.

const LoginPage = lazy(() => import('../pages/auth/LoginPage').then(module => ({ default: module.LoginPage })));
const PublicRegistrationLinkPage = lazy(() => import('../pages/auth/PublicRegistrationLinkPage').then(module => ({ default: module.PublicRegistrationLinkPage })));
const AffiliateApplyPage = lazy(() => import('../pages/affiliate/AffiliateApplyPage').then(module => ({ default: module.AffiliateApplyPage })));
const AffiliateReferralSignupPage = lazy(() => import('../pages/affiliate/AffiliateReferralSignupPage').then(module => ({ default: module.AffiliateReferralSignupPage })));
const AffiliatePartnerDashboard = lazy(() => import('../pages/affiliate/AffiliatePartnerDashboard').then(module => ({ default: module.AffiliatePartnerDashboard })));
const SuperAdminAffiliatesPage = lazy(() => import('../pages/super-admin/SuperAdminAffiliatesPage').then(module => ({ default: module.SuperAdminAffiliatesPage })));
const ForgotPasswordPage = lazy(() => import('../pages/auth/ForgotPasswordPage').then(module => ({ default: module.ForgotPasswordPage })));
const LandingPage = lazy(() => import('../pages/landing/LandingPage').then(module => ({ default: module.LandingPage })));
const OfficialLandingPage = lazy(() => import('../pages/officialLanding/OfficialLandingPage').then(module => ({ default: module.OfficialLandingPage })));
function controlToolRoute(route: RouteObject): RouteObject {
  return { ...route, ...(route.element ? { element: <PlatformToolBoundary>{route.element}</PlatformToolBoundary> } : {}), ...(route.children ? { children: route.children.map(controlToolRoute) } : {}) } as RouteObject;
}
const AutomationTemplateEditor = lazy(() => import('../pages/flow-builder/admin/AutomationTemplates').then(module => ({ default: module.AutomationTemplateEditor })));
const SuperAdminLayout = lazy(() => import('../components/layout/SuperAdminLayout').then(module => ({ default: module.SuperAdminLayout })));
const TemplatePreviewPage = lazy(() => import('../pages/TemplatePreviewPage').then(module => ({ default: module.TemplatePreviewPage })));
const SuperAdminFunnelTemplates = lazy(() => import('../pages/admin/SuperAdminFunnelTemplates'));
const AdminPreviewPage = lazy(() => import('../pages/admin/AdminPreviewPage').then(module => ({ default: module.AdminPreviewPage })));
const SuperAdminDashboard = lazy(() => import('../pages/super-admin/SuperAdminDashboard').then(module => ({ default: module.SuperAdminDashboard })));
const GuestCallPage = lazy(() => import('../pages/ai-sales-agent/GuestCallPage').then(module => ({ default: module.GuestCallPage })));
const AgreementPage = lazy(() => import('../pages/ai-sales-agent/AgreementPage').then(module => ({ default: module.AgreementPage })));
const LivePage = lazy(() => import('../pages/ai-sales-agent/LivePage').then(module => ({ default: module.LivePage })));
const PublicBookingPage = lazy(() => import('../pages/booking/PublicBookingPage'));
const PublicPublishedAssetPage = lazy(() => import('../pages/PublicPublishedAssetPage').then(module => ({ default: module.PublicPublishedAssetPage })));

const ContentRoute = lazy(() => import('../pages/content/ContentRoute').then(module => ({ default: module.ContentRoute })));
const PagePlaceholder = lazy(() => import('../components/common/PagePlaceholder').then(module => ({ default: module.PagePlaceholder })));
const AiAgentsPage = lazy(() => import('../pages/super-admin/AiAgentsPage').then(m => ({ default: m.AiAgentsPage })));
const MetaAppSettings = lazy(() => import('../pages/super-admin/MetaAppSettings').then(m => ({ default: m.MetaAppSettings })));
const MarketingTracking = lazy(() => import('../pages/MarketingTracking').then(module => ({ default: module.MarketingTracking })));
const PaymentMethodsPanel = lazy(() => import('../pages/settings/PaymentMethodsPanel').then(module => ({ default: module.PaymentMethodsPanel })));
const SuperAdminWorkspace = lazy(() => import('../pages/super-admin/SuperAdminWorkspace').then(module => ({ default: module.SuperAdminWorkspace })));
const SuperAdminPlansPage = lazy(() => import('../pages/billing/PlansPages').then(module => ({ default: module.SuperAdminPlansPage })));
const DomainsPage = lazy(() => import('../app/admin/DomainsPage').then(module => ({ default: module.DomainsPage })));
const EmailProviderPage = lazy(() => import('../pages/settings/EmailProviderPage').then(module => ({ default: module.EmailProviderPage })));
const EmailUnsubscribePage = lazy(() => import('../pages/settings/EmailUnsubscribePage').then(module => ({ default: module.EmailUnsubscribePage })));
const AssetStandalonePreview = lazy(() => import('../pages/AssetStandalonePreview').then(module => ({ default: module.AssetStandalonePreview })));
const DiscountEditorPage = lazy(() => import('../pages/DiscountEditorPage').then(module => ({ default: module.DiscountEditorPage })));
const LegalPage = lazy(() => import('../pages/legal/LegalPage').then(module => ({ default: module.LegalPage })));
const DataDeletionPage = lazy(() => import('../pages/DataDeletionPage').then(module => ({ default: module.DataDeletionPage })));

const ProductLivePreview = lazy(() => import('../pages/commerce/ProductLivePreview').then(module => ({ default: module.ProductLivePreview })));
const ProductPublicPreview = lazy(() => import('../pages/commerce/ProductPublicPreview').then(module => ({ default: module.ProductPublicPreview })));
function ProductPreviewRoute() {
  const [params] = useSearchParams();
  return params.has('workspace') ? <Suspended><ProductPublicPreview /></Suspended> : <ProtectedRoute allowedRoles={['USER', 'ADMIN', 'SUPER_ADMIN']}><WorkspaceData><Suspended><ProductLivePreview /></Suspended></WorkspaceData></ProtectedRoute>;
}
const ProductAccess = lazy(() => import('../pages/commerce/ProductAccess').then(module => ({ default: module.ProductAccess })));
const CustomerDeliveryPreview = lazy(() => import('../pages/commerce/CustomerPortal').then(module => ({ default: module.CustomerDeliveryPreview })));
const CustomerChangePassword = lazy(() => import('../pages/auth/CustomerChangePassword').then(module => ({ default: module.CustomerChangePassword })));
const CustomerPortal = lazy(() => import('../pages/commerce/CustomerPortal').then(module => ({ default: module.CustomerPortal })));

const crmChildren = [
  { index: true, element: <Suspended><DashboardPage page="crm" /></Suspended> },
  ...['pipeline', 'activities', 'tasks', 'overview', 'templates'].map(path => ({ path, element: <Suspended><DashboardPage page="crm" /></Suspended> })),
  { path: 'contacts', element: <Navigate to="/dashboard/contacts" replace /> },
  { path: 'contacts/:id', element: <Suspended><CRMRecord /></Suspended> },
  { path: 'opportunities/:id', element: <Suspended><CRMRecord /></Suspended> },
];

function GuardedLayout({ roles, children }: React.PropsWithChildren<{ roles: Role[] }>) {
  useUILanguage();
  return <ProtectedRoute allowedRoles={roles}><Suspended>{localizeNode(children)}</Suspended></ProtectedRoute>;
}

export const router = createBrowserRouter([
  { path: '/auth/phoenix', element: <Suspended><PhoenixSignIn /></Suspended> },
  { path: '/activate', element: <Suspended><ActivationPage /></Suspended> },
  { path: '/onboarding/activate-account', element: <Suspended><ActivateAccountPage /></Suspended> },
  // Keep activation links usable while the onboarding cycle is disabled.
  { path: '/onboarding', element: <Navigate to="/dashboard" replace /> },
  { path: '/product-preview/:token', element: <ProductPreviewRoute /> },
  { path: '/product-access', element: <Suspended><ProductAccess /></Suspended> },
  { path: '/customer/change-password', element: <ProtectedRoute allowedRoles={['CUSTOMER']} allowPendingPassword><Suspended><CustomerChangePassword /></Suspended></ProtectedRoute> },
  { path: '/portal', element: <GuardedLayout roles={['CUSTOMER', 'USER', 'ADMIN', ...platformTeamRoles]}><WorkspaceData><CustomerPortal /></WorkspaceData></GuardedLayout> },
  { path: '/portal/preview/:productId', element: <ProtectedRoute allowedRoles={['USER']}><WorkspaceData><Suspended><CustomerDeliveryPreview /></Suspended></WorkspaceData></ProtectedRoute> },
  { path: '/portal/:purchaseId', element: <GuardedLayout roles={['CUSTOMER', 'USER', 'ADMIN', ...platformTeamRoles]}><WorkspaceData><CustomerPortal /></WorkspaceData></GuardedLayout> },
  { path: '/template-preview/:templateId', element: <GuardedLayout roles={['USER', 'ADMIN', ...platformTeamRoles]}><TemplatePreviewPage /></GuardedLayout> },
  { path: '/asset-preview/:assetId/:pageId?', element: <ProtectedRoute allowedRoles={['USER', 'ADMIN', ...platformTeamRoles]}><WorkspaceData><Suspended><AssetStandalonePreview /></Suspended></WorkspaceData></ProtectedRoute> },
  { path: '/call/:callId', element: <Suspended><GuestCallPage /></Suspended> },
  { path: '/live/:slug', element: <Suspended><LivePage /></Suspended> },
  { path: '/agreement/:key', element: <Suspended><AgreementPage /></Suspended> },
  { path: '/book/:slug', element: <Suspended><PublicBookingPage /></Suspended> },
  { path: '/s/:assetId/*', element: <Suspended><PublicPublishedAssetPage /></Suspended> },
  { path: '/p/:assetId/*', element: <Suspended><PublicPublishedAssetPage /></Suspended> },
  { path: '/site/:slug/*', element: <Suspended><PublicPublishedAssetPage /></Suspended> },
  { path: '/commerce/policies/:kind', element: <Suspended><CommercePolicyPage /></Suspended> },
  { path: '/stripe/connect/return', element: <Suspended><StripeConnectReturn /></Suspended> },
  { path: '/privacy', element: <Suspended><LegalPage section="privacy" /></Suspended> },
  { path: '/privacy-policy', element: <Suspended><LegalPage section="privacy" /></Suspended> },
  { path: '/terms-of-service', element: <Suspended><LegalPage section="terms" /></Suspended> },
  { path: '/refund-policy', element: <Suspended><LegalPage section="refund" /></Suspended> },
  { path: '/shipping-policy', element: <Suspended><LegalPage section="shipping" /></Suspended> },
  { path: '/contact-us', element: <Suspended><LegalPage section="contact" /></Suspended> },
  { path: '/pricing-and-subscriptions', element: <Suspended><LegalPage section="pricing" /></Suspended> },
  { path: '/Pricing-and-Subscriptions', element: <Navigate to="/pricing-and-subscriptions" replace /> },
  { path: '/pricing', element: <Navigate to="/pricing-and-subscriptions" replace /> },
  { path: '/Terms-of-Service', element: <Navigate to="/terms-of-service" replace /> },
  { path: '/terms', element: <Navigate to="/terms-of-service" replace /> },
  { path: '/email/unsubscribe', element: <Suspended><EmailUnsubscribePage /></Suspended> },
  { path: '/data-deletion', element: <Suspended><DataDeletionPage /></Suspended> },
  { path: '/Data-Deletion', element: <Navigate to="/data-deletion" replace /> },
  { path: '/data-deletion-instructions', element: <Navigate to="/data-deletion" replace /> },
  { path: '/settings/privacy', element: <Navigate to="/dashboard/settings/profile" replace /> },
  { path: '/settings', element: <Navigate to="/dashboard/settings/profile" replace /> },
  { path: '/settings/*', element: <Navigate to="/dashboard/settings" replace /> },
  // Public marketing landing page — intentionally NOT wrapped in ProtectedRoute/GuardedLayout.
  { path: '/', element: new URLSearchParams(window.location.search).has('oobCode') ? <Suspended><EmailActionPage /></Suspended> : <Suspended><LandingPage /></Suspended> },
  { path: '/upklick-official', element: <Suspended><OfficialLandingPage /></Suspended> },
  { path: '/upklick-official/*', element: <Navigate to="/upklick-official" replace /> },
  { path: '/login', element: <Suspended><LoginPage /></Suspended> },
  { path: '/auth/login', element: <Suspended><LoginPage /></Suspended> },
  { path: '/affiliate/apply', element: <Suspended><AffiliateApplyPage /></Suspended> },
  { path: '/partners/apply', element: <Suspended><AffiliateApplyPage /></Suspended> },
  { path: '/affiliate', element: <GuardedLayout roles={['AFFILIATE']}><AffiliatePartnerDashboard /></GuardedLayout> },
  { path: '/partner/dashboard', element: <Navigate to="/affiliate" replace /> },
  { path: '/ref/:code', element: <Suspended><AffiliateReferralSignupPage /></Suspended> },
  { path: '/r/:code', element: <Suspended><AffiliateReferralSignupPage /></Suspended> },
  { path: '/signup', element: <Suspended><AffiliateReferralSignupPage /></Suspended> },
  { path: '/register/:linkId', element: <Suspended><PublicRegistrationLinkPage /></Suspended> },
  { path: '/signup/:linkId', element: <Suspended><PublicRegistrationLinkPage /></Suspended> },
  { path: '/forgot-password', element: <Suspended><ForgotPasswordPage /></Suspended> },
  { path: '/auth/forgot-password', element: <Suspended><ForgotPasswordPage /></Suspended> },
  { path: '/reset-password', element: <Suspended><EmailActionPage /></Suspended> },
  { path: '/auth/reset-password', element: <Suspended><EmailActionPage /></Suspended> },
  { path: '/auth/action', element: <Suspended><EmailActionPage /></Suspended> },
  { path: '/__/auth/action', element: <Suspended><EmailActionPage /></Suspended> },
  { path: '/auth/*', element: <DefaultRedirect /> },
  ...['funnels/*', 'websites/*', 'forms/*'].map(path => ({ path: `/${path}`, element: <GuardedLayout roles={['USER']}><UserLayout /></GuardedLayout>, children: [{ path: '*', element: <PlatformToolBoundary><Suspended><FunnelBuilder /></Suspended></PlatformToolBoundary> }] })),
  { path: '/domains/*', element: <Navigate to="/dashboard/settings/domains" replace /> },
  { path: '/media-storage', element: <Navigate to="/dashboard/media-storage" replace /> },
  { path: '/crm', element: <GuardedLayout roles={['USER']}><UserLayout /></GuardedLayout>, children: crmChildren.map(controlToolRoute) },
  {
    path: '/contacts',
    element: <GuardedLayout roles={['USER']}><UserLayout /></GuardedLayout>,
    children: [
      { index: true, element: <Suspended><DashboardPage page="contacts" /></Suspended> },
      { path: ':id', element: <Suspended><CRMRecord /></Suspended> },
      { path: 'opportunities/:id', element: <Suspended><CRMRecord /></Suspended> },
    ].map(controlToolRoute),
  },
  {
    path: '/dashboard',
    element: <GuardedLayout roles={['USER']}><UserLayout /></GuardedLayout>,
    children: [
      { index: true, element: <Suspended><DashboardPage page="home" /></Suspended> },
      { path: 'support', element: <Suspended><UserSupportPage /></Suspended> },
      { path: 'plans', element: <Navigate to="/dashboard/settings/billing?tab=plans" replace /> },
      { path: 'copilot', element: <Suspended><AICopilot /></Suspended> },
      ...['funnels/*', 'websites/*', 'forms/*'].map(path => ({ path, element: <Suspended><FunnelBuilder /></Suspended> })),
      { path: 'domains/*', element: <Navigate to="/dashboard/settings/domains" replace /> },
      { path: 'templates', element: <Navigate to="/dashboard/funnels?tab=templates" replace /> },
      { path: 'crm', children: crmChildren },
      { path: 'contacts', element: <Suspended><DashboardPage page="contacts" /></Suspended> },
      { path: 'contacts/:id', element: <Suspended><CRMRecord /></Suspended> },
      { path: 'contacts/opportunities/:id', element: <Suspended><CRMRecord /></Suspended> },
      { path: 'crm-leads/contacts', element: <Navigate to="/dashboard/contacts" replace /> },
      { path: 'inbox', element: <Suspended><DashboardPage page="inbox" /></Suspended> },
      { path: 'automation', element: <Suspended><DashboardPage page="automation" /></Suspended> },
      { path: 'follow-up', element: <Suspended><DashboardPage page="follow-up" /></Suspended> },
      { path: 'ai-followup', element: <Suspended><DashboardPage page="follow-up" /></Suspended> },
      { path: 'booking/new', element: <Suspended><BookingEditorPage /></Suspended> },
      { path: 'booking/appointments/new', element: <Suspended><AppointmentEditorPage /></Suspended> },
      { path: 'booking/appointments/:appointmentId/edit', element: <Suspended><AppointmentEditorPage /></Suspended> },
      { path: 'booking/:pageId/edit', element: <Suspended><BookingEditorPage /></Suspended> },
      { path: 'booking', element: <Suspended><DashboardPage page="booking" /></Suspended> },
      { path: 'products', element: <Suspended><DashboardPage page="products" /></Suspended> },
      { path: 'products-payments', element: <Suspended><DashboardPage page="products" /></Suspended> },
      { path: 'products-payments/products/new', element: <Suspended><ProductWorkspace mode="create" /></Suspended> },
      { path: 'products-payments/products/:id/pricing', element: <Suspended><ProductWorkspace mode="edit" defaultTab="pricing" /></Suspended> },
      { path: 'products-payments/products/:id/edit', element: <Suspended><ProductWorkspace mode="edit" /></Suspended> },
      { path: 'products-payments/products/:id', element: <Suspended><ProductWorkspace mode="edit" /></Suspended> },
      { path: 'products-payments/course/:id', element: <Suspended><ProductWorkspace mode="edit" /></Suspended> },
      { path: 'products-payments/course/:id/edit', element: <Suspended><ProductWorkspace mode="edit" /></Suspended> },
      { path: 'products-payments/course/:id/orders', element: <Suspended><ProductWorkspace mode="edit" defaultTab="orders" /></Suspended> },
      { path: 'products-payments/course/:id/students', element: <Suspended><ProductWorkspace mode="edit" defaultTab="access" /></Suspended> },
      { path: 'products-payments/discounts/new', element: <Suspended><DiscountEditorPage /></Suspended> },
      { path: 'products-payments/discounts/:id/edit', element: <Suspended><DiscountEditorPage /></Suspended> },
      { path: 'media-storage', element: <Suspended><DashboardPage page="media-storage" /></Suspended> },
      { path: 'analytics', element: <Suspended><DashboardPage page="analytics" /></Suspended> },
      { path: 'finance', element: <Suspended><Finance /></Suspended> },
      { path: 'marketing', element: <Suspended><MarketingHub /></Suspended> },
      { path: 'ads', element: <Suspended><AdsManager /></Suspended> },
      { path: 'ai-sales-agent', element: <Suspended><AISalesAgentPage /></Suspended> },
      { path: 'marketing-tracking', element: <Navigate to="/dashboard/settings/pixel" replace /> },
      { path: 'knowledge', element: <Suspended><DashboardPage page="knowledge" /></Suspended> },
      { path: 'content', element: <Suspended><ContentRoute /></Suspended> },
      { path: 'academy', element: <Suspended><PagePlaceholder title="Upklick Academy" /></Suspended> },
      { path: 'activity', element: <Suspended><ActivityPage /></Suspended> },
      { path: 'integrations', element: <Suspended><SettingsWorkspace /></Suspended> },
      { path: 'settings', element: <Navigate to="/dashboard/settings/profile" replace /> },
      { path: 'settings/*', element: <Suspended><SettingsWorkspace /></Suspended> },
    ].map(controlToolRoute),
  },
  { path: '/admin-preview', element: <GuardedLayout roles={['ADMIN', ...platformTeamRoles]}><AdminPreviewPage /></GuardedLayout> },
  {
    path: '/admin',
    element: <GuardedLayout roles={['ADMIN', 'SUPER_ADMIN']}><AdminLayout /></GuardedLayout>,
    children: [
      { index: true, element: <Navigate to="/admin/dashboard" replace /> },
      { path: 'support', element: <Suspended><SupportChat /></Suspended> },
      { path: 'tools', element: <Suspended><AdminTools /></Suspended> },
      { path: 'ai-sales-agent', element: <Suspended><SalesControl scope="admin" /></Suspended> },
      { path: 'users', element: <Suspended><AdminUsers /></Suspended> },
      { path: 'affiliates', element: <Suspended><SuperAdminAffiliatesPage /></Suspended> },
      { path: 'dashboard', element: <Suspended><AdminDashboard /></Suspended> },
      { path: 'business-assets', element: <Suspended><BusinessAssetsPage /></Suspended> },
      { path: 'business-assets/knowledge/new', element: <Suspended><KnowledgeResourceEditorPage /></Suspended> },
      { path: 'business-assets/knowledge/:resourceId/edit', element: <Suspended><KnowledgeResourceEditorPage /></Suspended> },
      { path: 'email', element: <Suspended><EmailProviderPage /></Suspended> },
      ...['conversations', 'plans', 'payments-gateways', 'user-billing-settings', 'transactions', 'funnels', 'funnels-websites', 'crm', 'booking', 'products', 'templates', 'analytics', 'landing', 'ai-usage', 'domains', 'integrations', 'settings'].map(path => ({ path, element: <Suspended><AdminWorkspace /></Suspended> })),
      { path: 'templates/new', element: <Suspended><AdminTemplateEditorPage scope="mine" /></Suspended> },
      { path: 'templates/:templateId/edit', element: <Suspended><AdminTemplateEditorPage scope="mine" /></Suspended> },
      { path: 'automation-templates', element: <Suspended><AutomationTemplateList scope="mine" /></Suspended> },
      { path: 'automation-templates/new', element: <Suspended><AutomationTemplateEditor scope="mine" /></Suspended> },
      { path: 'automation-templates/:templateId/edit', element: <Suspended><AutomationTemplateEditor scope="mine" /></Suspended> },
      { path: 'leads', element: <Navigate to="/admin/crm" replace /> },
      { path: 'billing', element: <Navigate to="/admin/transactions" replace /> },
    ],
  },
  {
    path: '/super-admin',
    element: <GuardedLayout roles={platformTeamRoles}><SuperAdminLayout /></GuardedLayout>,
    children: [
      { index: true, element: <Suspended><SuperAdminDashboard /></Suspended> },
      { path: 'support', element: <Suspended><SupportChat /></Suspended> },
      { path: 'ai-sales-agent', element: <Suspended><SalesControl scope="platform" /></Suspended> },
      { path: 'clients', element: <Suspended><SuperAdminWorkspace /></Suspended> },
      { path: 'clients/:adminId/sub-users', element: <Suspended><SuperAdminWorkspace /></Suspended> },
      { path: 'affiliates', element: <Navigate to="/super-admin" replace /> },
      { path: 'subscriptions', element: <Navigate to="/super-admin" replace /> },
      { path: 'plans', element: <Suspended><SuperAdminPlansPage /></Suspended> },
      { path: 'analytics', element: <Suspended><SuperAdminWorkspace /></Suspended> },
      { path: 'wallet', element: <Navigate to="/super-admin" replace /> },
      { path: 'settings', element: <Suspended><SuperAdminWorkspace /></Suspended> },
      { path: 'users', element: <Suspended><SuperAdminWorkspace /></Suspended> },
      { path: 'templates', element: <Navigate to="/super-admin/dashboard-management" replace /> },
      { path: 'funnel-templates', element: <Suspended><div className="adm-shell sa-templates"><div className="adm-workspace adm-live"><SuperAdminFunnelTemplates /></div></div></Suspended> },
      { path: 'dashboard-management', element: <Suspended><div className="adm-shell sa-templates"><AdminWorkspace /></div></Suspended> },
      { path: 'dashboard-management/new', element: <Suspended><AdminTemplateEditorPage scope="system" /></Suspended> },
      { path: 'dashboard-management/:templateId/edit', element: <Suspended><AdminTemplateEditorPage scope="system" /></Suspended> },
      { path: 'automation-templates', element: <Suspended><AutomationTemplateList scope="system" /></Suspended> },
      { path: 'automation-templates/new', element: <Suspended><AutomationTemplateEditor scope="system" /></Suspended> },
      { path: 'automation-templates/:templateId/edit', element: <Suspended><AutomationTemplateEditor scope="system" /></Suspended> },
      { path: 'integrations', element: <Suspended><SuperAdminWorkspace /></Suspended> },
      { path: 'domains', element: <Suspended><DomainsPage scope="super_admin" /></Suspended> },
      { path: 'email', element: <Suspended><EmailProviderPage scope="super_admin" /></Suspended> },
      { path: 'payment-methods', element: <Suspended><PaymentMethodsPanel scope="super_admin" /></Suspended> },
      { path: 'ai-agents', element: <Suspended><AiAgentsPage /></Suspended> },
      { path: 'meta-app', element: <Suspended><MetaAppSettings /></Suspended> },
      { path: 'payments', element: <Suspended><SuperAdminWorkspace /></Suspended> },
      { path: 'marketing-tracking', element: <Suspended><MarketingTracking /></Suspended> },
      { path: 'logs', element: <Suspended><SuperAdminWorkspace /></Suspended> },
    ],
  },
  { path: '*', element: <DefaultRedirect /> },
]);

/** Preloads the initial route's components so the first render never flashes a skeleton. */
export async function preloadInitialRoute(pathname: string, search = '') {
  try {
    if (pathname === '/' && !new URLSearchParams(search).has('oobCode')) {
      await LandingPage.preload();
      return;
    }
    if (/^\/upklick-official(?:\/|$)/i.test(pathname)) {
      await OfficialLandingPage.preload();
      return;
    }
    if (/^\/(?:affiliate\/apply|partners\/apply)(?:\/|$)/i.test(pathname)) {
      await AffiliateApplyPage.preload();
      return;
    }
    if (/^\/(?:ref|r)\//i.test(pathname) || pathname === '/signup') {
      await AffiliateReferralSignupPage.preload();
      return;
    }
    if (/^\/(?:register|signup)\//i.test(pathname)) {
      await PublicRegistrationLinkPage.preload();
      return;
    }
    if (/^\/affiliate(?:\/|$)/i.test(pathname)) {
      await AffiliatePartnerDashboard.preload();
      return;
    }
    if (/^\/book(?:\/|$)/i.test(pathname)) {
      await PublicBookingPage.preload();
      return;
    }
    if (/^\/template-preview(?:\/|$)/i.test(pathname)) {
      await TemplatePreviewPage.preload();
      return;
    }
    if (/^\/asset-preview(?:\/|$)/i.test(pathname)) {
      await AssetStandalonePreview.preload();
      return;
    }
    if (/^\/(?:s|p|site)(?:\/|$)/i.test(pathname)) {
      await PublicPublishedAssetPage.preload();
      return;
    }
    if (/^\/admin(?:\/|$)/i.test(pathname)) {
      await Promise.all([AdminLayout.preload(), preloadAdminRoute(pathname)]);
      return;
    }
    if (/^\/(?:funnels|websites|forms)(?:\/|$)/i.test(pathname) || /^\/dashboard\/(?:funnels|websites|forms)(?:\/|$)/i.test(pathname)) {
      const tasks: Promise<unknown>[] = [UserLayout.preload(), FunnelBuilder.preload()];
      if (/^\/(?:dashboard\/)?funnels\/new\/?$/i.test(pathname)) {
        tasks.push(import('../pages/CreateFunnelPage'));
      }
      await Promise.all(tasks);
      return;
    }
    if (
      /^\/(?:dashboard|crm|contacts|media-storage)(?:\/|$)/i.test(pathname)
    ) {
      await Promise.all([UserLayout.preload(), preloadUserRoute(pathname)]);
    }
  } catch {
    /* Let RouteErrorBoundary / React.lazy handle retries on render if needed. */
  }
}
