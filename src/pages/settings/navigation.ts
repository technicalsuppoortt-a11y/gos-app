import { Globe, Headset, Landmark, Mail, Radio, Building2, Link2, ShieldCheck, UserRound, Users, Wallet } from 'lucide-react';

export const settingsTabs = [
  { slug: 'profile', name: 'Profile', icon: UserRound },
  { slug: 'business', name: 'Business', icon: Building2 },
  { slug: 'domains', name: 'Domains', icon: Globe },
  { slug: 'email', name: 'Email', icon: Mail },
  { slug: 'billing', name: 'Plans & Billing', icon: Wallet },
  { slug: 'payment-methods', name: 'Payment Methods', icon: Landmark },
  { slug: 'integrations', name: 'Integrations', icon: Link2 },
  { slug: 'team', name: 'Team & roles', icon: Users },
  { slug: 'support-team', name: 'Sales Team', icon: Headset },
  { slug: 'pixel', name: 'Pixel', icon: Radio },
  { slug: 'security', name: 'Security', icon: ShieldCheck },
];

/** Retired settings slugs; SettingsWorkspace redirects them to Profile (public policy stays at /privacy). */
export const RETIRED_SETTINGS_SLUGS = new Set<string>(['privacy', 'privacy-policy']);

export const settingsAliases: Record<string, string> = { 
  payments: 'payment-methods', 
  'payment-gateways': 'payment-methods',
  wallet: 'billing',
  'billing-payments': 'billing', 
  'billing-wallet': 'billing', 
  'billing-and-wallet': 'billing', 
  'team-roles': 'team', 
  'team-and-roles': 'team',
  'support-routing': 'support-team',
  'support-agents': 'support-team',
  'privacy-policy': 'privacy',
  plans: 'billing',
  'plans-pricing': 'billing',
  'plans-and-pricing': 'billing',
  pricing: 'billing',
  domain: 'domains',
  'custom-domains': 'domains',
  'email-provider': 'email',
  'email-sending': 'email',
};

/** Settings tabs accessible when a USER account has no active subscription (`isLocked`). */
export const SUBSCRIPTION_EXEMPT_SETTINGS_SLUGS = new Set<string>([
  'profile',
  'billing',
  'security',
  'privacy',
]);

export function resolveSettingsSlugFromPath(pathname: string): string | null {
  const clean = (pathname || '').replace(/\/+$/, '');
  if (clean === '/dashboard/integrations') return 'integrations';
  if (clean === '/dashboard/plans') return 'billing';
  if (clean === '/dashboard/settings' || clean === '/settings') return 'profile';
  const match = clean.match(/^\/(?:dashboard\/)?settings\/([^/]+)/);
  if (!match) return null;
  const raw = match[1];
  return settingsAliases[raw] ?? raw;
}

export function isUserPathAllowedWithoutSubscription(pathname: string): boolean {
  const clean = (pathname || '').replace(/\/+$/, '');
  if (clean === '/dashboard/support') return true;
  const slug = resolveSettingsSlugFromPath(clean);
  if (!slug) return false;
  return SUBSCRIPTION_EXEMPT_SETTINGS_SLUGS.has(slug);
}


