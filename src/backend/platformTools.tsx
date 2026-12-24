import { useEffect, useState, type ReactNode } from 'react';
import { doc, onSnapshot, runTransaction, serverTimestamp } from 'firebase/firestore';
import { useSelector } from 'react-redux';
import type { RootState } from '../store';
import { useLocation } from 'react-router-dom';
import { db, auth, primaryAuth, primaryDb, backendError } from './firebase';
import { initialTools, type ToolItem } from '../pages/admin/tools-data';
import { localizePair, translateText, useUILanguage } from '../i18n/display';
import { isOptInTool, optInTools, optInToolSource, toolPolicyAllows } from './toolPolicy';
import { effectiveStatus, entitledTools, useSubscription } from './billing';
import { isDemoAccount } from './demoContext';
import { isDemoSessionActive } from '../demo/mode';
import { store } from '../store';

type ToolState = Pick<ToolItem, 'enabled' | 'status' | 'settings' | 'accessTier'> & {
  maintenanceNotice: string;
  enforcedBySuperAdmin?: boolean;
};
export type PlatformTools = Record<string, ToolState>;

// Unconfigured workspaces preserve their existing availability. Saving one tool
// must never activate sample maintenance/disabled states on unrelated modules.
// Opt-in tools are the exception: they stay off until someone switches them on.
export const defaultPlatformTools: ToolItem[] = initialTools.map(tool => isOptInTool(tool.id)
  ? { ...tool, enabled: false, status: 'Disabled' }
  : { ...tool, enabled: true, status: 'Active' });

function normalizeToolEntry<T extends { enabled?: boolean; status?: ToolItem['status'] }>(entry: T): T {
  const status: ToolItem['status'] =
    entry.status === 'Maintenance'
      ? 'Maintenance'
      : entry.enabled === false || entry.status === 'Disabled'
        ? 'Disabled'
        : 'Active';
  return {
    ...entry,
    status,
    enabled: status !== 'Disabled',
  };
}

function mergeToolMaps(globalTools: PlatformTools, adminTools: PlatformTools, adminId: string, accountId: string): PlatformTools {
  const merged: PlatformTools = {};
  for (const [id, gEntry] of Object.entries(globalTools)) {
    merged[id] = normalizeToolEntry(gEntry);
  }
  for (const [id, rawAdminEntry] of Object.entries(adminTools)) {
    const adminEntry = normalizeToolEntry(rawAdminEntry);
    const globalEntry = merged[id];
    // Global Super Admin Maintenance/Disabled policy overrides workspace-level enablement ONLY when explicitly enforced by Super Admin,
    // while each Admin's own toggles/settings remain strictly isolated from legacy global defaults and other Admins.
    if (
      globalEntry?.enforcedBySuperAdmin === true &&
      (globalEntry.enabled === false || ['Disabled', 'Maintenance'].includes(globalEntry.status ?? ''))
    ) {
      merged[id] = globalEntry;
    } else {
      merged[id] = normalizeToolEntry({
        ...globalEntry,
        ...adminEntry,
        settings: { ...(globalEntry?.settings ?? {}), ...(adminEntry?.settings ?? {}) },
      });
    }
  }
  for (const id of optInTools) {
    const source = optInToolSource(globalTools[id], adminTools[id], adminId, accountId);
    if (source === 'platform') merged[id] = normalizeToolEntry(globalTools[id]);
    if (source === 'platform-off' || source === 'admin-off') {
      merged[id] = {
        ...(merged[id] ?? { settings: {}, accessTier: 'all', maintenanceNotice: '' }),
        enabled: false,
        status: 'Disabled',
        enforcedBySuperAdmin: source === 'platform-off',
      };
    }
  }
  return merged;
}

export function resolveAdminToolsDocId(role: string | null | undefined, uid: string | null | undefined): string {
  if (role === 'SUPER_ADMIN') return 'platformTools';
  if (uid) return `platformTools_admin_${uid}`;
  return 'platformTools';
}

/** `active` is false where the switches do not apply, such as the public demo. */
export function usePlatformTools(active = true) {
  const authState = useSelector((s: RootState) => s.auth);
  const effectiveRole = authState.impersonation?.role ?? authState.role;
  const adminOwnerId =
    effectiveRole === 'SUPER_ADMIN'
      ? ''
      : effectiveRole === 'ADMIN'
        ? authState.impersonation?.user.id ?? authState.user?.id ?? ''
        : authState.user?.billingOwnerId || authState.user?.supportParentId || '';
  // An admin's own pages are about all of their accounts. Inside one account, that account's own switch counts too.
  const accountId = authState.role === 'ADMIN' ? '' : authState.tenant?.id ?? '';

  const [state, setState] = useState<{ tools: PlatformTools; loading: boolean; error: string; revision: number }>({
    tools: {},
    loading: true,
    error: '',
    revision: 0,
  });

  useEffect(() => {
    if (!active) return;
    let globalTools: PlatformTools = {};
    let adminTools: PlatformTools = {};
    let globalRev = 0;
    let adminRev = 0;
    let globalReady = false;
    let adminReady = !adminOwnerId;

    const sync = () => {
      const isSuper = effectiveRole === 'SUPER_ADMIN';
      const effectiveTools = isSuper ? globalTools : mergeToolMaps(globalTools, adminTools, adminOwnerId, accountId);
      const effectiveRevision = isSuper ? globalRev : adminOwnerId ? adminRev : globalRev;
      if (globalReady && adminReady) {
        setState({ tools: effectiveTools, loading: false, error: '', revision: effectiveRevision });
      }
    };

    const unsubGlobal = onSnapshot(
      doc(primaryDb, 'settings', 'platformTools'),
      snap => {
        globalTools = (snap.data()?.tools ?? {}) as PlatformTools;
        globalRev = snap.data()?.revision ?? 0;
        globalReady = true;
        sync();
      },
      error => {
        globalReady = true;
        setState(s => ({ ...s, loading: false, error: adminOwnerId ? '' : backendError(error) }));
        sync();
      },
    );

    let unsubAdmin: (() => void) | null = null;
    if (adminOwnerId) {
      unsubAdmin = onSnapshot(
        doc(primaryDb, 'settings', `platformTools_admin_${adminOwnerId}`),
        snap => {
          adminTools = (snap.data()?.tools ?? {}) as PlatformTools;
          adminRev = snap.data()?.revision ?? 0;
          adminReady = true;
          sync();
        },
        error => {
          adminReady = true;
          setState(s => ({ ...s, loading: false, error: backendError(error) }));
          sync();
        },
      );
    }

    return () => {
      unsubGlobal();
      unsubAdmin?.();
    };
  }, [active, effectiveRole, adminOwnerId, accountId]);

  return state;
}

export async function persistPlatformTools(tools: ToolItem[], expectedRevision: number) {
  await auth.authStateReady();
  const authState = store.getState().auth;
  const effectiveRole = authState.impersonation?.role ?? authState.role;
  const uid = primaryAuth.currentUser?.uid || auth.currentUser?.uid || authState.user?.id;
  if (!uid) throw new Error('Sign in to save tool settings.');
  for (const tool of tools) for (const field of tool.settingFields) {
    const value = tool.settings[field.key];
    if (field.type === 'number' && (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100000000)) throw new Error(`${field.label[0]} must be a valid non-negative number.`);
    if (field.type === 'boolean' && typeof value !== 'boolean') throw new Error(`Invalid ${field.label[0]}.`);
    if (field.options && !field.options.includes(String(value))) throw new Error(`Choose a valid ${field.label[0]}.`);
  }
  const isSuper = effectiveRole === 'SUPER_ADMIN';
  const values = Object.fromEntries(
    tools.map(t => {
      const normalized = normalizeToolEntry(t);
      return [
        t.id,
        {
          enabled: normalized.enabled,
          status: normalized.status,
          settings: t.settings,
          accessTier: t.accessTier,
          maintenanceNotice: t.maintenanceNotice ?? '',
          ...(isSuper ? { enforcedBySuperAdmin: !normalized.enabled || normalized.status !== 'Active' } : {}),
        },
      ];
    }),
  );
  const docId = resolveAdminToolsDocId(effectiveRole, uid);
  await runTransaction(primaryDb, async tx => {
    const ref = doc(primaryDb, 'settings', docId);
    const own = isSuper ? doc(primaryDb, 'settings', `platformTools_admin_${uid}`) : null;
    const [old, oldOwn] = await Promise.all([tx.get(ref), own ? tx.get(own) : null]);
    // Who gets an opt-in tool is chosen on its own page, so saving the Tools page never changes it.
    const chosen = (from: typeof old | null, id: string) => from?.data()?.tools?.[id]?.settings ?? {};
    for (const id of optInTools) if (values[id]) values[id] = { ...values[id], settings: chosen(old, id) };
    const currentRev = typeof old.data()?.revision === 'number' ? old.data()!.revision : 0;
    const saved = { tools: values, revision: Math.max(currentRev, expectedRevision) + 1, updatedBy: uid, ownerId: uid, updatedAt: serverTimestamp() };
    tx.set(ref, saved);
    // Accounts that belong to a super admin have no other admin, so their second switch follows the first one.
    if (own) tx.set(own, { ...saved, tools: Object.fromEntries(optInTools.filter(id => values[id]).map(id => [id, { enabled: values[id].enabled, status: values[id].status, settings: chosen(oldOwn, id), accessTier: 'all', maintenanceNotice: values[id].maintenanceNotice }])) });
  });
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('gos:ai-status-changed'));
}

const routes: Record<string, string> = { copilot: 'ai-copilot', funnels: 'funnel-builder', websites: 'funnel-builder', forms: 'funnel-builder', domains: 'custom-domains', crm: 'crm-pipeline', contacts: 'crm-pipeline', inbox: 'unified-inbox', 'unified-inbox': 'unified-inbox', booking: 'booking-engine', products: 'products-payments', 'products-payments': 'products-payments', 'follow-up': 'ai-followup', 'ai-followup': 'ai-followup', analytics: 'analytics-bi', integrations: 'webhooks-api', templates: 'email-sms', academy: 'client-portal', 'ai-sales-agent': 'ai-sales-agent' };

/** Wrap only authenticated user layouts; existing pages and permissions remain in place. */
export function PlatformToolBoundary({ children }: { children: ReactNode }) {
  if (isDemoAccount || isDemoSessionActive()) return children;
  return <AuthenticatedPlatformToolBoundary>{children}</AuthenticatedPlatformToolBoundary>;
}

function AuthenticatedPlatformToolBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const ar = useUILanguage().startsWith('ar');
  const { tools, loading, error } = usePlatformTools();
  const id = pathname.startsWith('/dashboard/settings/integrations') ? 'webhooks-api' : routes[pathname.replace(/^\/dashboard\/?/, '').replace(/^\//, '').split('/')[0]];
  const tool = tools[id];
  const tenantId = useSelector((s: RootState) => s.auth.tenant?.id);
  const uid = useSelector((s: RootState) => s.auth.user?.accountType === 'agency' ? null : s.auth.user?.id ?? null);
  const { data: sub, loading: subLoading } = useSubscription(uid);
  const [plan, setPlan] = useState('');
  useEffect(() => {
    setPlan('');
    if (!tenantId) return;
    return onSnapshot(doc(db, 'tenants', tenantId), snap => {
      const tenant = snap.data();
      setPlan(String(typeof tenant?.plan === 'string' ? tenant.plan : tenant?.planId ?? tenant?.subscription?.plan ?? '').toLowerCase());
    }, () => setPlan(''));
  }, [tenantId]);
  const optIn = Boolean(id) && isOptInTool(id);
  if (optIn && loading) return null;
  if (!loading && (!error || optIn) && !toolPolicyAllows(tool, plan, id)) return <section className="module-access-message"><h1>{localizePair(initialTools.find(t => t.id === id)?.name)}</h1><p>{tool?.maintenanceNotice || (ar ? 'هذه الأداة غير متاحة حاليًا. تواصل مع المسؤول.' : translateText('This tool is currently unavailable. Contact your administrator.'))}</p><a href="/dashboard/support">{ar ? 'الدعم' : translateText('Contact support')}</a></section>;
  if (id && sub && !subLoading) {
    const status = effectiveStatus(sub);
    const name = localizePair(initialTools.find(t => t.id === id)?.name);
    const billingLink = <a href="/dashboard/settings/billing?tab=plans">{ar ? 'الاشتراك والباقات' : translateText('View plans')}</a>;
    if (status === 'expired' || status === 'cancelled') return <section className="module-access-message"><h1>{name}</h1><p>{ar ? 'انتهى اشتراكك. جدّد باقتك لمتابعة استخدام هذه الأداة.' : translateText('Your subscription has ended. Renew your plan to keep using this tool.')}</p>{billingLink}</section>;
    if (sub.plan?.tools?.length && !entitledTools(sub).includes(id)) return <section className="module-access-message"><h1>{name}</h1><p>{ar ? 'هذه الأداة غير مشمولة في باقتك الحالية. قم بالترقية أو اطلب إضافة.' : translateText('This tool is not included in your current plan. Upgrade or request an add-on.')}</p>{billingLink}</section>;
  }
  return children;
}
