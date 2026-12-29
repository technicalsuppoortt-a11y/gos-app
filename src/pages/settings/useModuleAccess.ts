import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import type { RootState } from '../../store';
import { settingsApiEnabled } from './data';
import {
  normalizeMemberRecord,
  platformModulePermissions,
  readTeam,
  settingsTabPermissions,
  type Member,
} from './localState';
import { settingsAliases, settingsTabs } from './navigation';
import { collection, doc, onSnapshot } from 'firebase/firestore';
import { db } from '../../backend/firebase';
import { registerScopedCacheClearer } from '../../backend/bootCache';

const EDITOR_RESTRICTED_SETTINGS = new Set([
  'settings:payment-methods',
  'settings:billing',
  'settings:team',
  'settings:integrations',
]);

const VIEWER_ALLOWED_MODULES = new Set([
  'home',
  'crm',
  'contacts',
  'booking',
  'analytics',
  'support',
  'settings',
  'settings:profile',
  'settings:security',
]);

interface SharedAccessSnapshot {
  tenantMemberDoc: Record<string, unknown> | null;
  settingsMembers: Member[];
}

interface SharedAccessEntry {
  key: string;
  refCount: number;
  snapshot: SharedAccessSnapshot;
  listeners: Set<(next: SharedAccessSnapshot) => void>;
  cleanup: (() => void) | null;
}

const sharedAccessStores = new Map<string, SharedAccessEntry>();
const warmAccessCache = new Map<string, SharedAccessSnapshot>();

registerScopedCacheClearer(() => {
  warmAccessCache.clear();
  for (const [k, entry] of sharedAccessStores) {
    if (entry.refCount <= 0) {
      entry.cleanup?.();
      sharedAccessStores.delete(k);
    }
  }
});

function acquireSharedAccess(scope: string, uid: string): SharedAccessEntry {
  const key = `${scope}:${uid}`;
  const existing = sharedAccessStores.get(key);
  if (existing) {
    existing.refCount++;
    return existing;
  }
  const warm = warmAccessCache.get(key);
  const entry: SharedAccessEntry = {
    key,
    refCount: 1,
    snapshot: warm ?? {
      tenantMemberDoc: null,
      settingsMembers: settingsApiEnabled ? [] : readTeam().members,
    },
    listeners: new Set(),
    cleanup: null,
  };
  sharedAccessStores.set(key, entry);

  const publish = (patch: Partial<SharedAccessSnapshot>) => {
    const next: SharedAccessSnapshot = { ...entry.snapshot, ...patch };
    entry.snapshot = next;
    warmAccessCache.set(key, next);
    entry.listeners.forEach(fn => fn(next));
  };

  const unsubDirect = onSnapshot(
    doc(db, 'tenants', scope, 'members', uid),
    snapshot => {
      if (snapshot.exists() && !snapshot.data()?.deleted) {
        publish({ tenantMemberDoc: snapshot.data() as Record<string, unknown> });
      } else {
        publish({ tenantMemberDoc: null });
      }
    },
    () => publish({ tenantMemberDoc: null }),
  );

  const unsubSettings = onSnapshot(
    collection(db, 'settings', `team_${scope}`, 'members'),
    snapshot => {
      const list: Member[] = [];
      for (const docSnap of snapshot.docs) {
        const data = docSnap.data();
        if (data?.deleted) continue;
        list.push(
          normalizeMemberRecord({
            ...data,
            id: docSnap.id,
          }),
        );
      }
      publish({ settingsMembers: list });
    },
    () => {},
  );

  entry.cleanup = () => {
    unsubDirect();
    unsubSettings();
  };
  return entry;
}

function releaseSharedAccess(entry: SharedAccessEntry) {
  entry.refCount--;
  if (entry.refCount <= 0) {
    entry.cleanup?.();
    entry.cleanup = null;
    if (sharedAccessStores.get(entry.key) === entry) {
      sharedAccessStores.delete(entry.key);
    }
  }
}

export function useWorkspaceAccess() {
  const auth = useSelector((state: RootState) => state.auth);
  const scope = auth.tenant?.id ?? '';
  const uid = auth.user?.id ?? '';
  const [sharedSnap, setSharedSnap] = useState<SharedAccessSnapshot>(() => {
    if (scope && uid) {
      const existing = sharedAccessStores.get(`${scope}:${uid}`);
      if (existing) return existing.snapshot;
      const warm = warmAccessCache.get(`${scope}:${uid}`);
      if (warm) return warm;
    }
    return {
      tenantMemberDoc: null,
      settingsMembers: settingsApiEnabled ? [] : readTeam().members,
    };
  });

  useEffect(() => {
    const syncLocal = () => {
      if (!settingsApiEnabled) {
        setSharedSnap(prev => ({ ...prev, settingsMembers: readTeam().members }));
      }
    };
    window.addEventListener('gos-settings-changed', syncLocal);
    return () => window.removeEventListener('gos-settings-changed', syncLocal);
  }, []);

  useEffect(() => {
    if (!uid || !scope) {
      setSharedSnap({
        tenantMemberDoc: null,
        settingsMembers: settingsApiEnabled ? [] : readTeam().members,
      });
      return;
    }

    const entry = acquireSharedAccess(scope, uid);
    setSharedSnap(entry.snapshot);
    const onUpdate = (next: SharedAccessSnapshot) => setSharedSnap(next);
    entry.listeners.add(onUpdate);
    return () => {
      entry.listeners.delete(onUpdate);
      releaseSharedAccess(entry);
    };
  }, [scope, uid]);

  const tenantMember = useMemo(
    () =>
      sharedSnap.tenantMemberDoc && uid
        ? normalizeMemberRecord({
            id: uid,
            name: auth.user?.name ?? '',
            email: auth.user?.email ?? '',
            ...sharedSnap.tenantMemberDoc,
          })
        : null,
    [sharedSnap.tenantMemberDoc, uid, auth.user?.name, auth.user?.email],
  );
  const settingsMembers = sharedSnap.settingsMembers;

  const matchedMember = useMemo(() => {
    if (!auth.user) return null;
    const uid = auth.user.id;
    const emailLower = (auth.user.email || '').trim().toLowerCase();

    const fromSettings = settingsMembers.find(
      m => m.id === uid || (emailLower && m.email?.trim().toLowerCase() === emailLower),
    );
    if (fromSettings) return fromSettings;
    if (tenantMember) return tenantMember;

    // Also check local storage team fallback
    const localList = readTeam().members;
    const fromLocal = localList.find(
      m => m.id === uid || (emailLower && m.email?.trim().toLowerCase() === emailLower),
    );
    if (fromLocal) return fromLocal;

    // Fallback to session allowedTabs when logged in as a team member
    if (auth.user.isTeamMember && Array.isArray(auth.user.allowedTabs)) {
      return normalizeMemberRecord({
        id: uid,
        name: auth.user.name,
        email: auth.user.email,
        role: auth.user.teamRole || 'Member',
        isOwner: false,
        active: true,
        permissions: auth.user.allowedTabs,
        allowedModules: auth.user.allowedTabs,
      });
    }

    return null;
  }, [auth.user, settingsMembers, tenantMember]);

  // Owner Bypass: Workspace owners ALWAYS retain 100% full access to all tabs
  const isOwner = useMemo(() => {
    if (!auth.user) return false;
    if (auth.role === 'ADMIN' || auth.role === 'SUPER_ADMIN') return true;
    if (auth.user.isTeamMember) return false;
    if (matchedMember) {
      if (matchedMember.isOwner || String(matchedMember.role || '').toLowerCase() === 'owner') {
        return true;
      }
      return false;
    }
    const scope = auth.tenant?.id ?? '';
    return !scope || scope === auth.user.id || scope === `workspace-${auth.user.id}`;
  }, [auth.role, auth.tenant?.id, auth.user, matchedMember]);

  const teamRole = useMemo(() => {
    if (isOwner) return 'Owner';
    return String(matchedMember?.role || auth.user?.teamRole || '').trim();
  }, [auth.user?.teamRole, isOwner, matchedMember?.role]);

  const isViewer = !isOwner && /^viewer$/i.test(teamRole);
  const isEditor = !isOwner && /^editor$/i.test(teamRole);

  const canAccess = useCallback(
    (key: string): boolean => {
      // Workspace Owner bypass: 100% full access always
      if (isOwner) return true;
      if (key === 'finance') {
        if (!matchedMember?.active || matchedMember.tabPermissions?.finance === false) return false;
        return /^admin$/i.test(matchedMember.role) || matchedMember.tabPermissions?.finance === true ||
          (matchedMember.allowedModules ?? matchedMember.permissions ?? []).includes(key);
      }
      if (isViewer && matchedMember?.preset !== 'custom' && !VIEWER_ALLOWED_MODULES.has(key)) {
        return false;
      }
      if (!matchedMember) {
        if (auth.user?.isTeamMember) {
          if (isViewer) return VIEWER_ALLOWED_MODULES.has(key);
          const tabs = auth.user.allowedTabs ?? [];
          if (key === 'support' || key === 'home') return true;
          return tabs.includes('*') || tabs.includes(key);
        }
        return true;
      }
      if (matchedMember.active === false) return false;
      if (key === 'support') return true;

      const allowed = matchedMember.allowedModules ?? matchedMember.permissions ?? [];
      const tabMap = matchedMember.tabPermissions ?? {};

      // Editors never see sensitive payment/billing/team/integration settings unless explicitly granted via a custom preset
      if (isEditor && EDITOR_RESTRICTED_SETTINGS.has(key)) {
        if (matchedMember.preset === 'custom' && (tabMap[key] === true || allowed.includes(key))) {
          return true;
        }
        return false;
      }

      if (allowed.includes('*')) return true;

      // Top-level 'settings' sidebar link: accessible if any settings tab is allowed
      if (key === 'settings') {
        return (
          allowed.includes('settings') ||
          allowed.some(k => k.startsWith('settings:') && (!isEditor || !EDITOR_RESTRICTED_SETTINGS.has(k) || matchedMember.preset === 'custom')) ||
          Object.entries(tabMap).some(([k, v]) => k.startsWith('settings:') && Boolean(v) && (!isEditor || !EDITOR_RESTRICTED_SETTINGS.has(k) || matchedMember.preset === 'custom'))
        );
      }

      // Specific settings tab (e.g. 'settings:team', 'settings:billing')
      if (key.startsWith('settings:')) {
        if (tabMap[key] === true || allowed.includes(key)) return true;
        // Legacy compatibility: if 'settings' was granted without granular 'settings:*' keys
        const hasAnyGranularSettings =
          allowed.some(k => k.startsWith('settings:')) ||
          Object.keys(tabMap).some(k => k.startsWith('settings:'));
        if (!hasAnyGranularSettings && allowed.includes('settings')) return true;
        return false;
      }

      // Contacts module (with legacy 'crm' fallback if 'contacts' wasn't explicitly configured)
      if (key === 'contacts') {
        if (tabMap.contacts === true || allowed.includes('contacts')) return true;
        if (!('contacts' in tabMap) && allowed.includes('crm')) return true;
        return false;
      }

      // Media Storage module (with legacy builder fallback if 'media-storage' wasn't explicitly configured)
      if (key === 'media-storage') {
        if (tabMap['media-storage'] === true || allowed.includes('media-storage')) return true;
        if (
          !('media-storage' in tabMap) &&
          (allowed.includes('funnels') || allowed.includes('products') || allowed.includes('booking'))
        ) {
          return true;
        }
        return false;
      }

      if (tabMap[key] === true || allowed.includes(key)) return true;
      return false;
    },
    [auth.user?.allowedTabs, auth.user?.isTeamMember, isEditor, isOwner, isViewer, matchedMember],
  );

  const canWrite = useCallback(
    (key: string): boolean => {
      if (isViewer) return false;
      return canAccess(key);
    },
    [canAccess, isViewer],
  );

  return { canAccess, canWrite, isOwner, isViewer, isEditor, teamRole };
}

export function useModuleAccess() {
  return useWorkspaceAccess().canAccess;
}

export function moduleForPath(path: string): string {
  const clean = path.replace(/^\/dashboard\/?/, '').replace(/^\//, '');
  const section = clean.split('/')[0] || '';
  if (section === 'marketing-tracking') return 'settings';
  if (section === 'marketing' || section === 'ads') return 'ads';
  if (section === 'knowledge' || section === 'content') return 'copilot';
  if (section === 'automation' || section === 'ai-followup' || section === 'follow-up') return 'follow-up';
  if (section === 'contacts') return 'contacts';
  if (section === 'websites' || section === 'forms') return 'funnels';
  if (section === 'domains') return 'settings';
  if (section === 'integrations') return 'settings';
  if (section === 'products-payments' || section === 'products') return 'products';
  if (section === 'activity') return 'home';
  if (section === '') return 'home';
  return section;
}

export function settingsTabForPath(path: string): string | null {
  const clean = path.replace(/^\/dashboard\/?/, '').replace(/^\//, '');
  const parts = clean.split('/').filter(Boolean);
  if (parts[0] === 'integrations') return 'settings:integrations';
  if (parts[0] === 'domains') return 'settings:domains';
  if (parts[0] === 'marketing-tracking') return 'settings:pixel';
  if (parts[0] !== 'settings') return null;

  const rawSegment = parts[1] || 'profile';
  const resolvedSlug = settingsAliases[rawSegment] ?? rawSegment;
  const known = settingsTabs.find(t => t.slug === resolvedSlug);
  return `settings:${known ? known.slug : 'profile'}`;
}

export function isTabAllowed(canAccess: (key: string) => boolean, currentPath: string): boolean {
  if (currentPath === '/dashboard/support' || currentPath.startsWith('/dashboard/support/')) {
    return true;
  }
  const settingsKey = settingsTabForPath(currentPath);
  if (settingsKey) {
    return canAccess(settingsKey);
  }
  const mod = moduleForPath(currentPath);
  return canAccess(mod);
}

export function firstAuthorizedPath(canAccess: (key: string) => boolean): string {
  for (const mod of platformModulePermissions) {
    if (canAccess(mod.id)) {
      return mod.path;
    }
  }
  for (const tab of settingsTabPermissions) {
    if (canAccess(tab.id)) {
      return tab.path;
    }
  }
  return '/dashboard/support';
}
