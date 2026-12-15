import { useEffect, useState, type ReactNode } from 'react';
import { doc, onSnapshot, runTransaction, serverTimestamp } from 'firebase/firestore';
import { useSelector } from 'react-redux';
import type { RootState } from '../store';
import { useLocation } from 'react-router-dom';
import { db, auth, primaryAuth, primaryDb, backendError } from './firebase';
import { initialTools, type ToolItem } from '../pages/admin/tools-data';
import { localizePair, translateText, useUILanguage } from '../i18n/display';
import { toolPolicyAllows } from './toolPolicy';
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
export const defaultPlatformTools = initialTools.map(tool => ({ ...tool, enabled: true, status: 'Active' as const }));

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

function mergeToolMaps(globalTools: PlatformTools, adminTools: PlatformTools): PlatformTools {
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
  return merged;
}

export function resolveAdminToolsDocId(role: string | null | undefined, uid: string | null | undefined): string {
  if (role === 'SUPER_ADMIN') return 'platformTools';
  if (uid) return `platformTools_admin_${uid}`;
  return 'platformTools';
}

export function usePlatformTools() {
  const authState = useSelector((s: RootState) => s.auth);
  const effectiveRole = authState.impersonation?.role ?? authState.role;
  const adminOwnerId =
    effectiveRole === 'SUPER_ADMIN'
      ? ''
      : effectiveRole === 'ADMIN'
        ? authState.impersonation?.user.id ?? authState.user?.id ?? ''
        : authState.user?.billingOwnerId || authState.user?.supportParentId || '';

  const [state, setState] = useState<{ tools: PlatformTools; loading: boolean; error: string; revision: number }>({
    tools: {},
    loading: true,
    error: '',
    revision: 0,
  });

  useEffect(() => {
    let globalTools: PlatformTools = {};
    let adminTools: PlatformTools = {};
    let globalRev = 0;
    let adminRev = 0;
    let globalReady = false;
    let adminReady = !adminOwnerId;

    const sync = () => {
      const isSuper = effectiveRole === 'SUPER_ADMIN';
      const effectiveTools = isSuper ? globalTools : mergeToolMaps(globalTools, adminTools);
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
  }, [effectiveRole, adminOwnerId]);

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
    const old = await tx.get(ref);
    const currentRev = typeof old.data()?.revision === 'number' ? old.data()!.revision : 0;
    tx.set(ref, { tools: values, revision: Math.max(currentRev, expectedRevision) + 1, updatedBy: uid, ownerId: uid, updatedAt: serverTimestamp() });
  });
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('gos:ai-status-changed'));
}

const routes: Record<string, string> = { copilot: 'ai-copilot', funnels: 'funnel-builder', websites: 'funnel-builder', forms: 'funnel-builder', domains: 'custom-domains', crm: 'crm-pipeline', contacts: 'crm-pipeline', inbox: 'unified-inbox', 'unified-inbox': 'unified-inbox', booking: 'booking-engine', products: 'products-payments', 'products-payments': 'products-payments', 'follow-up': 'ai-followup', 'ai-followup': 'ai-followup', analytics: 'analytics-bi', integrations: 'webhooks-api', templates: 'email-sms', academy: 'client-portal' };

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
  if (!loading && !error && !toolPolicyAllows(tool, plan)) return <section className="module-access-message"><h1>{localizePair(initialTools.find(t => t.id === id)?.name)}</h1><p>{tool?.maintenanceNotice || (ar ? 'هذه الأداة غير متاحة حاليًا. تواصل مع المسؤول.' : translateText('This tool is currently unavailable. Contact your administrator.'))}</p><a href="/dashboard/support">{ar ? 'الدعم' : translateText('Contact support')}</a></section>;
  if (id && sub && !subLoading) {
    const status = effectiveStatus(sub);
    const name = localizePair(initialTools.find(t => t.id === id)?.name);
    const billingLink = <a href="/dashboard/settings/billing?tab=plans">{ar ? 'الاشتراك والباقات' : translateText('View plans')}</a>;
    if (status === 'expired' || status === 'cancelled') return <section className="module-access-message"><h1>{name}</h1><p>{ar ? 'انتهى اشتراكك. جدّد باقتك لمتابعة استخدام هذه الأداة.' : translateText('Your subscription has ended. Renew your plan to keep using this tool.')}</p>{billingLink}</section>;
    if (sub.plan?.tools?.length && !entitledTools(sub).includes(id)) return <section className="module-access-message"><h1>{name}</h1><p>{ar ? 'هذه الأداة غير مشمولة في باقتك الحالية. قم بالترقية أو اطلب إضافة.' : translateText('This tool is not included in your current plan. Upgrade or request an add-on.')}</p>{billingLink}</section>;
  }
  return children;
}
