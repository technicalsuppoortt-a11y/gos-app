import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
  type Firestore,
} from 'firebase/firestore';
import {
  getDownloadURL,
  ref as storageRef,
  uploadBytes,
  type FirebaseStorage,
} from 'firebase/storage';
import * as firebaseBackend from '../../backend/firebase';
import { gosApi, type CopilotResponse } from '../../backend/gosApi';
import { useCredits } from '../../backend/credits';
import { creditRule, type CreditSettings } from '../../../functions/credit-actions.js';
import {
  buildTabPermissionsMap,
  modulePermissions,
  platformModulePermissions,
  settingsTabPermissions,
  type PermissionItem,
} from '../settings/localState';

function getFirestoreInstance(): Firestore | null {
  const mod = firebaseBackend as unknown as {
    primaryDb?: Firestore;
    db?: Firestore;
  };
  return mod.primaryDb ?? mod.db ?? null;
}

function getStorageInstance(): FirebaseStorage | null {
  const mod = firebaseBackend as unknown as {
    storage?: FirebaseStorage;
  };
  return mod.storage ?? null;
}

function getCallBackend():
  | (<T>(name: string, data?: unknown, timeoutMs?: number) => Promise<T>)
  | null {
  const mod = firebaseBackend as unknown as {
    callBackend?: <T>(name: string, data?: unknown, timeoutMs?: number) => Promise<T>;
  };
  return typeof mod.callBackend === 'function' ? mod.callBackend : null;
}

function formatError(err: unknown): string {
  const mod = firebaseBackend as unknown as {
    backendError?: (e: unknown) => string;
  };
  if (typeof mod.backendError === 'function') return mod.backendError(err);
  return err instanceof Error ? err.message : String(err || 'Operation failed');
}

const AVATAR_GRADIENTS = [
  'linear-gradient(135deg, #7C3AED, #6D28D9)',
  'linear-gradient(135deg, #3b82f6, #60a5fa)',
  'linear-gradient(135deg, #10b981, #34d399)',
  'linear-gradient(135deg, #f59e0b, #fbbf24)',
  'linear-gradient(135deg, #ec4899, #f472b6)',
  'linear-gradient(135deg, #7C3AED, #A78BFA)',
  'linear-gradient(135deg, #06b6d4, #22d3ee)',
];

export function getAccountAvatarStyle(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = seed.charCodeAt(i) + ((hash << 5) - hash);
  }
  const bg = AVATAR_GRADIENTS[Math.abs(hash) % AVATAR_GRADIENTS.length];
  return { background: bg, color: '#ffffff' };
}

export function getAccountInitials(name: string) {
  const clean = (name || '').trim();
  if (!clean) return 'AC';
  const parts = clean.split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

export const AGENCY_MAIN_TABS: PermissionItem[] = platformModulePermissions;
export const AGENCY_SETTINGS_TABS: PermissionItem[] = settingsTabPermissions;
export const ALL_AGENCY_TABS: PermissionItem[] = modulePermissions;
export const ALL_AGENCY_TAB_IDS: string[] = modulePermissions.map((item) => item.id);

export type BuiltInIllustrationKind = 'store' | 'booking' | 'blank' | 'custom';
export type TemplateCreationMode = 'scratch' | 'template' | 'ai' | 'builtin';

export interface AgencyAccountTemplate {
  id: string;
  builtIn?: boolean;
  baseBuiltInId?: string;
  ownerId?: string;
  active: boolean;
  imageUrl?: string;
  creationMode?: TemplateCreationMode;
  illustration: BuiltInIllustrationKind;
  nameEn: string;
  nameAr: string;
  descriptionEn: string;
  descriptionAr: string;
  featuresEn: string[];
  featuresAr: string[];
  permissions: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface AgencyUserPermissionRecord {
  userId: string;
  tenantId: string;
  name: string;
  email: string;
  permissions: string[];
  isFullAccess: boolean;
  templateId?: string | null;
  copiedFromUserId?: string | null;
  copiedFromName?: string | null;
  updatedAt: string;
  updatedBy?: string;
}

export interface SavedAccountFilterView {
  id: string;
  name: string;
  statusFilter: string;
  roleFilter: string;
  sortBy?: string;
  query: string;
  createdAt: string;
}

export const BUILT_IN_AGENCY_TEMPLATES: AgencyAccountTemplate[] = [
  {
    id: 'tpl-launch-store',
    builtIn: true,
    active: true,
    creationMode: 'builtin',
    illustration: 'store',
    nameEn: 'Launch Store',
    nameAr: 'إطلاق متجر',
    descriptionEn:
      'Complete agency account for launching an online store and selling products or services online.',
    descriptionAr:
      'حساب متكامل لإطلاق متجر إلكتروني وبدء بيع منتجاتك أو خدماتك عبر الإنترنت.',
    featuresEn: [
      'Online store & product catalog ready',
      'Core payment & domain settings',
      'Order workflow & notifications',
    ],
    featuresAr: [
      'متجر إلكتروني جاهز',
      'إعدادات الدفع الأساسية',
      'سير عمل للطلبات وإشعاراتها',
    ],
    permissions: [
      'home',
      'funnels',
      'inbox',
      'contacts',
      'products',
      'media-storage',
      'analytics',
      'settings:profile',
      'settings:business',
      'settings:domains',
      'settings:payment-methods',
      'settings:pixel',
    ],
  },
  {
    id: 'tpl-appointment-booking',
    builtIn: true,
    active: true,
    creationMode: 'builtin',
    illustration: 'booking',
    nameEn: 'Appointment Booking',
    nameAr: 'حجز مواعيد',
    descriptionEn:
      'Equipped agency account for managing bookings and appointments with booking pages and automated reminders.',
    descriptionAr:
      'حساب مجهز لإدارة الحجوزات والمواعيد مع صفحات الحجز والتذكيرات التلقائية.',
    featuresEn: [
      'Ready-to-use appointment booking tool',
      'Shareable booking pages',
      'Automated client reminders',
    ],
    featuresAr: [
      'أداة حجز مواعيد جاهزة',
      'صفحات حجز قابلة للمشاركة',
      'تذكيرات تلقائية للعملاء',
    ],
    permissions: [
      'home',
      'copilot',
      'funnels',
      'inbox',
      'crm',
      'contacts',
      'follow-up',
      'booking',
      'media-storage',
      'analytics',
      'settings:profile',
      'settings:business',
      'settings:integrations',
      'settings:security',
    ],
  },
  {
    id: 'tpl-blank-account',
    builtIn: true,
    active: true,
    creationMode: 'builtin',
    illustration: 'blank',
    nameEn: 'Blank Account',
    nameAr: 'حساب فارغ',
    descriptionEn:
      'Baseline agency account without preset restrictions, ready to customize tools and settings to your needs.',
    descriptionAr:
      'حساب أساسي بدون إعدادات مسبقة، لتخصيص الأدوات والإعدادات حسب احتياجك.',
    featuresEn: [
      'Clean workspace foundation',
      'Add the tools you need',
      'Full configuration flexibility',
    ],
    featuresAr: [
      'مساحة عمل نظيفة',
      'إضافة الأدوات التي تحتاجها',
      'مرونة كاملة في الإعداد',
    ],
    permissions: [...ALL_AGENCY_TAB_IDS],
  },
];

const validIdSet = new Set(ALL_AGENCY_TAB_IDS);

export function normalizeAgencyPermissions(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [...ALL_AGENCY_TAB_IDS];
  if (raw.includes('*')) return [...ALL_AGENCY_TAB_IDS];
  const filtered = Array.from(
    new Set(
      raw.filter((id): id is string => typeof id === 'string' && validIdSet.has(id)),
    ),
  );
  return filtered.length > 0 ? filtered : ['home'];
}

export function isFullAgencyAccess(permissions: string[]): boolean {
  const set = new Set(permissions);
  return ALL_AGENCY_TAB_IDS.every((id) => set.has(id));
}

export function resolveAgencyPermissionsForUser(
  userId: string,
  map: Record<string, AgencyUserPermissionRecord>,
): string[] {
  const existing = map[userId];
  if (!existing) return [...ALL_AGENCY_TAB_IDS];
  return normalizeAgencyPermissions(existing.permissions);
}

export function useAgencyPermissionsMap() {
  const hasDb = Boolean(getFirestoreInstance());
  const [state, setState] = useState<{
    records: Record<string, AgencyUserPermissionRecord>;
    ready: boolean;
  }>({ records: {}, ready: !hasDb });

  useEffect(() => {
    const firestore = getFirestoreInstance();
    if (!firestore) return;
    const unsub = onSnapshot(
      collection(firestore, 'settings', 'agencyUserPermissions', 'users'),
      (snap) => {
        const next: Record<string, AgencyUserPermissionRecord> = {};
        for (const docSnap of snap.docs) {
          const data = docSnap.data();
          if (!data || data.deleted) continue;
          const perms = normalizeAgencyPermissions(data.permissions);
          next[docSnap.id] = {
            userId: docSnap.id,
            tenantId: String(data.tenantId || `workspace-${docSnap.id}`),
            name: String(data.name || ''),
            email: String(data.email || ''),
            permissions: perms,
            isFullAccess: isFullAgencyAccess(perms),
            templateId: typeof data.templateId === 'string' ? data.templateId : null,
            copiedFromUserId:
              typeof data.copiedFromUserId === 'string' ? data.copiedFromUserId : null,
            copiedFromName:
              typeof data.copiedFromName === 'string' ? data.copiedFromName : null,
            updatedAt: String(data.updatedAt || ''),
            updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : undefined,
          };
        }
        setState({ records: next, ready: true });
      },
      () => {
        setState((prev) => ({ ...prev, ready: true }));
      },
    );
    return () => unsub();
  }, []);

  return { records: state.records, loading: !state.ready };
}

export async function saveAgencyUserPermissions(params: {
  userId: string;
  tenantId?: string;
  name: string;
  email: string;
  permissions: string[];
  templateId?: string | null;
  copiedFromUserId?: string | null;
  copiedFromName?: string | null;
  actorId?: string | null;
}): Promise<void> {
  const firestore = getFirestoreInstance();
  const cleanPerms = normalizeAgencyPermissions(params.permissions);
  const fullAccess = isFullAgencyAccess(cleanPerms);
  const resolvedTenantId = params.tenantId?.trim() || `workspace-${params.userId}`;
  const hasAnySettings = cleanPerms.some((id) => id.startsWith('settings:'));
  const expandedModules = fullAccess
    ? ['*', ...ALL_AGENCY_TAB_IDS, 'settings']
    : hasAnySettings
      ? [...cleanPerms, 'settings']
      : [...cleanPerms];
  const now = new Date().toISOString();

  if (!firestore) return;

  const memberPayload = {
    id: params.userId,
    name: params.name,
    email: params.email.trim().toLowerCase(),
    role: fullAccess ? 'Owner' : 'AgencyUser',
    isOwner: fullAccess,
    active: true,
    status: 'Active',
    preset: fullAccess ? 'full' : 'custom',
    permissions: expandedModules,
    allowedModules: expandedModules,
    tabPermissions: buildTabPermissionsMap(cleanPerms),
    updatedAt: now,
    updatedBy: params.actorId || '',
    deleted: false,
  };

  const summaryPayload = {
    userId: params.userId,
    tenantId: resolvedTenantId,
    name: params.name,
    email: params.email.trim().toLowerCase(),
    permissions: cleanPerms,
    isFullAccess: fullAccess,
    templateId: params.templateId ?? null,
    copiedFromUserId: params.copiedFromUserId ?? null,
    copiedFromName: params.copiedFromName ?? null,
    updatedAt: now,
    updatedBy: params.actorId || '',
    deleted: false,
  };

  await Promise.all([
    setDoc(
      doc(firestore, 'settings', `team_${resolvedTenantId}`, 'members', params.userId),
      memberPayload,
      { merge: true },
    ),
    setDoc(
      doc(firestore, 'settings', 'agencyUserPermissions', 'users', params.userId),
      summaryPayload,
      { merge: true },
    ),
  ]);
}

function builtInOverrideDocId(ownerId: string, builtInId: string): string {
  return `override__${ownerId}__${builtInId}`;
}

export function useAgencyTemplates(ownerId: string | null) {
  const hasDb = Boolean(getFirestoreInstance());
  const scopeKey = hasDb && ownerId ? ownerId : null;
  const [state, setState] = useState<{
    scope: string | null;
    customItems: AgencyAccountTemplate[];
    builtInOverrides: Record<string, Record<string, unknown>>;
    error: string;
  }>({ scope: null, customItems: [], builtInOverrides: {}, error: '' });

  useEffect(() => {
    const firestore = getFirestoreInstance();
    if (!firestore || !ownerId) return;
    const unsub = onSnapshot(
      collection(firestore, 'settings', 'agencyAccountTemplates', 'items'),
      (snap) => {
        const list: AgencyAccountTemplate[] = [];
        const overrides: Record<string, Record<string, unknown>> = {};
        for (const docSnap of snap.docs) {
          const data = docSnap.data();
          if (!data) continue;
          if (ownerId !== 'platform' && data.ownerId !== ownerId) {
            continue;
          }
          if (typeof data.baseBuiltInId === 'string' && data.baseBuiltInId) {
            overrides[data.baseBuiltInId] = data;
            continue;
          }
          if (data.deleted) continue;
          const perms = normalizeAgencyPermissions(data.permissions);
          list.push({
            id: docSnap.id,
            builtIn: false,
            ownerId: String(data.ownerId || ownerId),
            active: data.active !== false,
            imageUrl: typeof data.imageUrl === 'string' && data.imageUrl ? data.imageUrl : undefined,
            creationMode:
              data.creationMode === 'ai' ||
              data.creationMode === 'template' ||
              data.creationMode === 'scratch'
                ? data.creationMode
                : 'scratch',
            illustration:
              data.illustration === 'store' ||
              data.illustration === 'booking' ||
              data.illustration === 'blank'
                ? data.illustration
                : 'custom',
            nameEn: String(data.nameEn || data.name || 'Custom Template'),
            nameAr: String(data.nameAr || data.name || 'قالب مخصص'),
            descriptionEn: String(
              data.descriptionEn ||
                data.description ||
                'Custom agency dashboard permissions template.',
            ),
            descriptionAr: String(
              data.descriptionAr ||
                data.description ||
                'قالب صلاحيات مخصص لحسابات مستخدمي الوكالة.',
            ),
            featuresEn: Array.isArray(data.featuresEn)
              ? data.featuresEn.map(String).filter(Boolean)
              : [],
            featuresAr: Array.isArray(data.featuresAr)
              ? data.featuresAr.map(String).filter(Boolean)
              : [],
            permissions: perms,
            createdAt: String(data.createdAt || ''),
            updatedAt: String(data.updatedAt || ''),
          });
        }
        list.sort((a, b) =>
          (b.updatedAt || b.createdAt || '').localeCompare(
            a.updatedAt || a.createdAt || '',
          ),
        );
        setState({
          scope: ownerId,
          customItems: list,
          builtInOverrides: overrides,
          error: '',
        });
      },
      (err) => {
        setState((prev) => ({
          scope: ownerId,
          customItems: prev.scope === ownerId ? prev.customItems : [],
          builtInOverrides: prev.scope === ownerId ? prev.builtInOverrides : {},
          error: formatError(err),
        }));
      },
    );
    return () => unsub();
  }, [ownerId]);

  const customTemplates = useMemo(
    () => (scopeKey && state.scope === scopeKey ? state.customItems : []),
    [scopeKey, state.scope, state.customItems],
  );
  const overrides = useMemo(
    () => (scopeKey && state.scope === scopeKey ? state.builtInOverrides : {}),
    [scopeKey, state.scope, state.builtInOverrides],
  );

  const mergedBuiltIns = useMemo(() => {
    const out: AgencyAccountTemplate[] = [];
    for (const base of BUILT_IN_AGENCY_TEMPLATES) {
      const ov = overrides[base.id];
      if (!ov) {
        out.push(base);
        continue;
      }
      if (ov.deleted === true) continue;
      const perms = Array.isArray(ov.permissions)
        ? normalizeAgencyPermissions(ov.permissions)
        : base.permissions;
      out.push({
        ...base,
        active: ov.active !== false,
        imageUrl: typeof ov.imageUrl === 'string' && ov.imageUrl ? ov.imageUrl : base.imageUrl,
        nameEn: typeof ov.nameEn === 'string' && ov.nameEn ? ov.nameEn : base.nameEn,
        nameAr: typeof ov.nameAr === 'string' && ov.nameAr ? ov.nameAr : base.nameAr,
        descriptionEn:
          typeof ov.descriptionEn === 'string' && ov.descriptionEn
            ? ov.descriptionEn
            : base.descriptionEn,
        descriptionAr:
          typeof ov.descriptionAr === 'string' && ov.descriptionAr
            ? ov.descriptionAr
            : base.descriptionAr,
        featuresEn:
          Array.isArray(ov.featuresEn) && ov.featuresEn.length > 0
            ? ov.featuresEn.map(String)
            : base.featuresEn,
        featuresAr:
          Array.isArray(ov.featuresAr) && ov.featuresAr.length > 0
            ? ov.featuresAr.map(String)
            : base.featuresAr,
        permissions: perms,
        updatedAt: typeof ov.updatedAt === 'string' ? ov.updatedAt : base.updatedAt,
      });
    }
    return out;
  }, [overrides]);

  const loading = Boolean(scopeKey && state.scope !== scopeKey);
  const error = scopeKey && state.scope === scopeKey ? state.error : '';

  const templates = useMemo(
    () => [...mergedBuiltIns, ...customTemplates],
    [mergedBuiltIns, customTemplates],
  );

  return { templates, customTemplates, loading, error };
}

function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image format.'));
      img.onload = () => {
        const maxW = 680;
        const maxH = 420;
        let { width, height } = img;
        if (width > maxW || height > maxH) {
          const ratio = Math.min(maxW / width, maxH / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/webp', 0.84));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export async function uploadAgencyTemplateImage(params: {
  file: File;
  adminUid: string;
  templateId?: string;
}): Promise<string> {
  const { file, adminUid } = params;
  const allowedTypes = ['image/png', 'image/jpeg', 'image/webp'];
  if (!allowedTypes.includes(file.type)) {
    throw new Error('Please upload a PNG, JPG, or WEBP image.');
  }
  if (file.size <= 0 || file.size > 5 * 1024 * 1024) {
    throw new Error('Image size must be 5 MB or smaller.');
  }

  const storage = getStorageInstance();
  const tplSlot = params.templateId || `tpl-${Date.now()}`;
  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  const safeName = `cover-${Date.now()}.${ext}`;

  if (storage && adminUid && adminUid !== 'platform') {
    try {
      const target = storageRef(
        storage,
        `templateThumbnails/admins/${adminUid}/${tplSlot}/${safeName}`,
      );
      await uploadBytes(target, file, { contentType: file.type });
      return await getDownloadURL(target);
    } catch {
      return compressImageToDataUrl(file);
    }
  }
  return compressImageToDataUrl(file);
}

export async function saveCustomAgencyTemplate(params: {
  id?: string;
  builtIn?: boolean;
  ownerId: string;
  name: string;
  description?: string;
  features?: string[];
  imageUrl?: string;
  active?: boolean;
  creationMode?: TemplateCreationMode;
  illustration?: BuiltInIllustrationKind;
  permissions: string[];
}): Promise<AgencyAccountTemplate> {
  const firestore = getFirestoreInstance();
  const cleanPerms = normalizeAgencyPermissions(params.permissions);
  const now = new Date().toISOString();
  const trimmedName = params.name.trim();
  const trimmedDesc =
    params.description?.trim() ||
    `${cleanPerms.length} enabled dashboard & settings tabs for Agency accounts.`;

  const customFeatures = (params.features || [])
    .map((f) => f.trim())
    .filter(Boolean)
    .slice(0, 4);
  const mainLabels = AGENCY_MAIN_TABS.filter((t) => cleanPerms.includes(t.id))
    .slice(0, 3)
    .map((t) => t.label);
  const finalFeatures =
    customFeatures.length > 0
      ? customFeatures
      : mainLabels.length > 0
        ? mainLabels
        : ['Custom dashboard tab permissions'];

  const isBuiltInTarget = Boolean(
    params.builtIn ||
      (params.id && BUILT_IN_AGENCY_TEMPLATES.some((b) => b.id === params.id)),
  );

  if (isBuiltInTarget && params.id) {
    const base = BUILT_IN_AGENCY_TEMPLATES.find((b) => b.id === params.id);
    const docId = builtInOverrideDocId(params.ownerId, params.id);
    const updatedBuiltIn: AgencyAccountTemplate = {
      id: params.id,
      builtIn: true,
      baseBuiltInId: params.id,
      ownerId: params.ownerId,
      active: params.active ?? true,
      imageUrl: params.imageUrl ?? '',
      creationMode: 'builtin',
      illustration: params.illustration || base?.illustration || 'custom',
      nameEn: trimmedName,
      nameAr: trimmedName,
      descriptionEn: trimmedDesc,
      descriptionAr: trimmedDesc,
      featuresEn: finalFeatures,
      featuresAr: finalFeatures,
      permissions: cleanPerms,
      updatedAt: now,
    };
    if (firestore) {
      await setDoc(
        doc(firestore, 'settings', 'agencyAccountTemplates', 'items', docId),
        {
          ...updatedBuiltIn,
          deleted: false,
        },
        { merge: true },
      );
    }
    return updatedBuiltIn;
  }

  const id = params.id || `tpl-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const template: AgencyAccountTemplate = {
    id,
    builtIn: false,
    ownerId: params.ownerId,
    active: params.active ?? true,
    imageUrl: params.imageUrl ?? '',
    creationMode: params.creationMode || 'scratch',
    illustration: params.illustration || 'custom',
    nameEn: trimmedName,
    nameAr: trimmedName,
    descriptionEn: trimmedDesc,
    descriptionAr: trimmedDesc,
    featuresEn: finalFeatures,
    featuresAr: finalFeatures,
    permissions: cleanPerms,
    createdAt: now,
    updatedAt: now,
  };

  if (firestore) {
    await setDoc(
      doc(firestore, 'settings', 'agencyAccountTemplates', 'items', id),
      {
        ...template,
        deleted: false,
      },
      { merge: true },
    );
  }

  return template;
}

export async function toggleAgencyTemplateStatus(params: {
  template: AgencyAccountTemplate;
  ownerId: string;
  active: boolean;
}): Promise<void> {
  const firestore = getFirestoreInstance();
  if (!firestore) return;
  const now = new Date().toISOString();
  if (params.template.builtIn) {
    const docId = builtInOverrideDocId(params.ownerId, params.template.id);
    await setDoc(
      doc(firestore, 'settings', 'agencyAccountTemplates', 'items', docId),
      {
        baseBuiltInId: params.template.id,
        ownerId: params.ownerId,
        active: params.active,
        deleted: false,
        updatedAt: now,
      },
      { merge: true },
    );
    return;
  }
  await setDoc(
    doc(firestore, 'settings', 'agencyAccountTemplates', 'items', params.template.id),
    { active: params.active, updatedAt: now },
    { merge: true },
  );
}

export async function deleteCustomAgencyTemplate(
  template: AgencyAccountTemplate | string,
  ownerId = 'admin',
): Promise<void> {
  const firestore = getFirestoreInstance();
  if (!firestore) return;
  const tplObj = typeof template === 'string' ? null : template;
  const tplId = typeof template === 'string' ? template : template.id;
  const isBuiltIn =
    tplObj?.builtIn || BUILT_IN_AGENCY_TEMPLATES.some((b) => b.id === tplId);

  if (isBuiltIn) {
    const docId = builtInOverrideDocId(ownerId, tplId);
    await setDoc(
      doc(firestore, 'settings', 'agencyAccountTemplates', 'items', docId),
      {
        baseBuiltInId: tplId,
        ownerId,
        deleted: true,
        updatedAt: new Date().toISOString(),
      },
      { merge: true },
    );
    return;
  }

  await deleteDoc(doc(firestore, 'settings', 'agencyAccountTemplates', 'items', tplId)).catch(
    () =>
      setDoc(
        doc(firestore, 'settings', 'agencyAccountTemplates', 'items', tplId),
        { deleted: true, updatedAt: new Date().toISOString() },
        { merge: true },
      ),
  );
}

/* ==========================================================================
   AI Credit Cost Hook & Metered AI Template Generation
   ========================================================================== */
export function useAiTemplateCreditInfo(isSuperAdmin: boolean) {
  const creditsBalance = useCredits();
  const [creditSettings, setCreditSettings] = useState<CreditSettings | null>(null);

  useEffect(() => {
    const firestore = getFirestoreInstance();
    if (!firestore) return;
    const unsub = onSnapshot(
      doc(firestore, 'billingSettings', 'creditWeights'),
      (snap) => {
        setCreditSettings(snap.exists() ? (snap.data() as CreditSettings) : null);
      },
      () => setCreditSettings(null),
    );
    return () => unsub();
  }, []);

  const creditCost = isSuperAdmin
    ? 0
    : creditRule('copilot_chat', creditSettings?.rules).weight;

  return { creditsBalance, creditCost };
}

export interface GeneratedAiTemplateDraft {
  name: string;
  description: string;
  features: string[];
  permissions: string[];
  illustration: BuiltInIllustrationKind;
  creditsDeducted: number;
  remainingCredits: number | null;
}

function inferFallbackTemplateFromPrompt(
  prompt: string,
  ar: boolean,
): Omit<GeneratedAiTemplateDraft, 'creditsDeducted' | 'remainingCredits'> {
  const lower = prompt.toLowerCase();
  const isStore = /store|shop|ecommerce|e-commerce|product|متجر|بيع|منتج|تجارة/.test(lower);
  const isBooking =
    /clinic|doctor|dental|salon|booking|appointment|عياد|طبي|حجز|مواعيد|صالون|استشار/.test(
      lower,
    );

  if (isStore) {
    return {
      name: ar ? 'قالب متجر ومبيعات ذكي' : 'Smart Store & Commerce',
      description: ar
        ? `قالب مخصص تم توليده بالذكاء الاصطناعي بناءً على: ${prompt.slice(0, 90)}`
        : `AI-tailored agency workspace template for: ${prompt.slice(0, 90)}`,
      features: ar
        ? ['المنتجات والمدفوعات وصفحات البيع', 'صندوق الوارد وجهات الاتصال', 'تتبع التحليلات وPixel']
        : ['Products, payments & sales funnels', 'Unified inbox & customer contacts', 'Analytics & Pixel tracking'],
      permissions: [
        'home',
        'copilot',
        'funnels',
        'inbox',
        'contacts',
        'products',
        'analytics',
        'settings:profile',
        'settings:business',
        'settings:domains',
        'settings:payment-methods',
        'settings:pixel',
      ],
      illustration: 'store',
    };
  }

  if (isBooking) {
    return {
      name: ar ? 'قالب حجوزات وإدارة عملاء' : 'Bookings & Client Care',
      description: ar
        ? `قالب مخصص تم توليده بالذكاء الاصطناعي بناءً على: ${prompt.slice(0, 90)}`
        : `AI-tailored agency workspace template for: ${prompt.slice(0, 90)}`,
      features: ar
        ? ['إدارة المواعيد والتقويم الذكي', 'CRM وصندوق المحادثات الموحد', 'أتمتة التذكيرات والمتابعة']
        : ['Smart booking & calendar scheduling', 'CRM pipelines & unified inbox', 'Automated follow-up & reminders'],
      permissions: [
        'home',
        'copilot',
        'funnels',
        'inbox',
        'crm',
        'contacts',
        'follow-up',
        'booking',
        'analytics',
        'settings:profile',
        'settings:business',
        'settings:integrations',
      ],
      illustration: 'booking',
    };
  }

  return {
    name: ar ? 'قالب وكالة مخصص بالذكاء الاصطناعي' : 'AI Agency Growth Workspace',
    description: ar
      ? `قالب صلاحيات متكامل تم توليده لنشاط: ${prompt.slice(0, 90)}`
      : `Tailored agency dashboard permissions generated for: ${prompt.slice(0, 90)}`,
    features: ar
      ? ['لوحة التحكم ومساعد الذكاء الاصطناعي', 'إدارة القمع والعملاء والمحادثات', 'التحليلات وإعدادات النشاط']
      : ['Dashboard & AI Copilot enabled', 'Funnels, CRM & unified inbox', 'Analytics & core business settings'],
    permissions: [
      'home',
      'copilot',
      'funnels',
      'inbox',
      'crm',
      'contacts',
      'follow-up',
      'analytics',
      'settings:profile',
      'settings:business',
      'settings:domains',
      'settings:pixel',
    ],
    illustration: 'custom',
  };
}

export async function generateAgencyTemplateWithAI(params: {
  prompt: string;
  uiLanguage: string;
  isSuperAdmin: boolean;
  expectedCost: number;
  currentBalance: number | null;
}): Promise<GeneratedAiTemplateDraft> {
  const { prompt, uiLanguage, isSuperAdmin, expectedCost, currentBalance } = params;
  const ar = uiLanguage.startsWith('ar');
  const trimmed = prompt.trim();
  if (!trimmed) {
    throw new Error(
      ar
        ? 'يرجى كتابة وصف مختصر لنوع النشاط أو القالب المطلوب.'
        : 'Please describe the business type or template you want to generate.',
    );
  }

  if (!isSuperAdmin && currentBalance !== null && currentBalance < expectedCost) {
    throw new Error(
      ar
        ? `رصيد الذكاء الاصطناعي غير كافٍ (المطلوب ${expectedCost} كريديت، المتاح ${currentBalance}).`
        : `Insufficient AI credits (${expectedCost} required, ${currentBalance} available).`,
    );
  }

  const systemInstruction = [
    'You are configuring an Upklick Agency Sub-Account permission template.',
    `Language for name, description, and features: ${ar ? 'Arabic' : uiLanguage}.`,
    `Valid permission IDs ONLY: ${ALL_AGENCY_TAB_IDS.join(', ')}.`,
    'Return ONLY valid JSON (no markdown fences) with shape:',
    '{"name":"...","description":"...","features":["...","...","..."],"illustration":"store|booking|blank|custom","permissions":["home",...]}',
    `User business description: ${trimmed}`,
  ].join('\n');

  const callBackendFn = getCallBackend();
  let answer: (CopilotResponse & { creditsDeducted?: number; remainingCredits?: number | null }) | null =
    null;

  if (isSuperAdmin) {
    answer = await gosApi.copilot({
      text: systemInstruction,
      deepResearch: false,
      thinkingLevel: 'medium',
      uiLanguage,
      isNewConversation: true,
    });
  } else if (callBackendFn) {
    answer = await callBackendFn<
      CopilotResponse & { creditsDeducted?: number; remainingCredits?: number | null }
    >(
      'agencyGosUsage',
      {
        action: 'copilot',
        payload: {
          text: systemInstruction,
          deepResearch: false,
          thinkingLevel: 'medium',
          uiLanguage,
          includeCreditSummary: true,
        },
      },
      90000,
    );
  } else {
    throw new Error('Backend connection unavailable.');
  }

  const deducted = isSuperAdmin
    ? 0
    : typeof answer?.creditsDeducted === 'number'
      ? answer.creditsDeducted
      : expectedCost;
  const remaining = isSuperAdmin
    ? null
    : typeof answer?.remainingCredits === 'number'
      ? answer.remainingCredits
      : currentBalance !== null
        ? Math.max(0, currentBalance - deducted)
        : null;

  const fallback = inferFallbackTemplateFromPrompt(trimmed, ar);
  const rawText = String(answer?.text || '').trim();
  const jsonMatch = rawText.match(/\{[\s\S]*\}/);

  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
      const parsedPerms = normalizeAgencyPermissions(parsed.permissions);
      const parsedFeatures = Array.isArray(parsed.features)
        ? parsed.features.map(String).filter(Boolean).slice(0, 3)
        : fallback.features;
      const ill =
        parsed.illustration === 'store' ||
        parsed.illustration === 'booking' ||
        parsed.illustration === 'blank'
          ? parsed.illustration
          : fallback.illustration;
      return {
        name:
          typeof parsed.name === 'string' && parsed.name.trim()
            ? parsed.name.trim().slice(0, 80)
            : fallback.name,
        description:
          typeof parsed.description === 'string' && parsed.description.trim()
            ? parsed.description.trim().slice(0, 220)
            : fallback.description,
        features: parsedFeatures.length > 0 ? parsedFeatures : fallback.features,
        permissions: parsedPerms.length > 0 ? parsedPerms : fallback.permissions,
        illustration: ill,
        creditsDeducted: deducted,
        remainingCredits: remaining,
      };
    } catch {
      /* fall through to smart structured fallback */
    }
  }

  return {
    ...fallback,
    creditsDeducted: deducted,
    remainingCredits: remaining,
  };
}

export function useSavedAccountViews(ownerId: string | null) {
  const [state, setState] = useState<{
    scope: string | null;
    views: SavedAccountFilterView[];
  }>({ scope: null, views: [] });

  useEffect(() => {
    const firestore = getFirestoreInstance();
    if (!firestore || !ownerId) return;
    const unsub = onSnapshot(
      doc(firestore, 'settings', `accountFilterViews_${ownerId}`),
      (snap) => {
        const data = snap.data();
        if (data && Array.isArray(data.views)) {
          setState({
            scope: ownerId,
            views: data.views.filter(
              (v: unknown): v is SavedAccountFilterView =>
                Boolean(v && typeof v === 'object' && 'id' in v && 'name' in v),
            ),
          });
        } else {
          setState({ scope: ownerId, views: [] });
        }
      },
      () => setState({ scope: ownerId, views: [] }),
    );
    return () => unsub();
  }, [ownerId]);

  const views = ownerId && state.scope === ownerId ? state.views : [];

  const saveView = async (view: Omit<SavedAccountFilterView, 'id' | 'createdAt'>) => {
    const next: SavedAccountFilterView = {
      ...view,
      id: `view-${Date.now()}`,
      createdAt: new Date().toISOString(),
    };
    const updated = [...views, next];
    setState({ scope: ownerId, views: updated });
    const firestore = getFirestoreInstance();
    if (firestore && ownerId) {
      await setDoc(
        doc(firestore, 'settings', `accountFilterViews_${ownerId}`),
        { views: updated, updatedAt: next.createdAt },
        { merge: true },
      ).catch(() => null);
    }
    return next;
  };

  const removeView = async (id: string) => {
    const updated = views.filter((v) => v.id !== id);
    setState({ scope: ownerId, views: updated });
    const firestore = getFirestoreInstance();
    if (firestore && ownerId) {
      await setDoc(
        doc(firestore, 'settings', `accountFilterViews_${ownerId}`),
        { views: updated, updatedAt: new Date().toISOString() },
        { merge: true },
      ).catch(() => null);
    }
  };

  return { views, saveView, removeView };
}
