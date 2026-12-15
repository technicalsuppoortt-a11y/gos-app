import { useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { deleteObject, getBlob, ref } from 'firebase/storage';
import { auth, backendError, callBackend, db, primaryAuth, primaryDb, storage } from './firebase';
import { isDemoAccount } from './demoContext';
import { decodeFirestoreValue, encodeFirestoreValue } from './firestoreCodec';
import { uploadBrandFile } from './workspacePreferences';
import { store, type RootState } from '../store';
import { showToast } from '../utils/toast';
import { creditRule, type CreditSettings } from '../../functions/credit-actions.js';
import type { BuilderDocument, BuilderPage } from '../pages/BuilderWorkspace';
import type { PageTemplate } from '../pages/page-template-data';
import {
  localizeManagedTemplate,
  templateArabicDesign,
  templateArabicMetadata,
  type ManagedTemplate,
} from '../pages/admin/managed-template';
import { initializeTemplateAsset } from '../pages/system-template-assets';
import { createPageAsset } from '../pages/page-templates';

export type AdminBusinessAssetKind =
  | 'website'
  | 'funnel'
  | 'landing'
  | 'form'
  | 'media'
  | 'knowledge';

export type DigitalAssetStatus = 'Active' | 'Draft' | 'Paused';
export type KnowledgeResourceStatus = 'Published' | 'Draft';

export type BrandMediaSubtype =
  | 'logo'
  | 'cover'
  | 'banner'
  | 'icon'
  | 'guidelines'
  | 'palette'
  | 'marketing';

export type BrandMediaVisibilityScope = 'templates_and_agencies' | 'admin_only';

export type KnowledgeCreationMode = 'upload' | 'scratch' | 'template' | 'ai';

export type KnowledgeResourceType =
  | 'getting_started'
  | 'faq'
  | 'privacy_policy'
  | 'terms_of_use'
  | 'best_practices'
  | 'guide';

export interface KnowledgeSectionItem {
  id: string;
  heading: string;
  body: string;
}

export interface KnowledgeFaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface AdminBusinessAssetRecord {
  id: string;
  adminUid: string;
  kind: AdminBusinessAssetKind;
  name: string;
  title_ar?: string;
  description?: string;
  description_ar?: string;
  workspaceLabel?: string;
  sourceScope?: 'super_admin' | 'admin' | 'step' | 'custom';
  sourceTemplateId?: string;
  domain?: string;
  slug?: string;
  status: DigitalAssetStatus | KnowledgeResourceStatus;
  thumbnail?: string;
  color?: string;
  industry?: string;
  goal?: string;
  pagesCount?: number;
  fieldsCount?: number;
  builderDocument?: BuilderDocument;
  builder_document_ar?: BuilderDocument;
  design_en?: { html: string; css: string } | null;
  design_ar?: { html: string; css: string } | null;
  pageTemplate?: PageTemplate;

  // Brand Identity & Media fields
  mediaSubtype?: BrandMediaSubtype;
  visibilityScope?: BrandMediaVisibilityScope;
  altText?: string;
  categoryLabel?: string;
  url?: string;
  storagePath?: string;
  fileFormat?: string;
  fileSizeBytes?: number;
  fileSizeLabel?: string;
  tags?: string[];
  paletteColors?: string[];
  headingFont?: string;
  bodyFont?: string;

  // Knowledge Resource fields
  resourceType?: KnowledgeResourceType;
  creationMode?: KnowledgeCreationMode;
  sourceFileName?: string;
  sourceFileSizeLabel?: string;
  sections?: KnowledgeSectionItem[];
  faqItems?: KnowledgeFaqItem[];
  externalUrl?: string;

  // Legacy compatibility marker
  isLegacyTenantAsset?: boolean;
  legacyTenantId?: string;

  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy?: string;
}

export function formatBytesLabel(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 102.4) / 10} KB`;
  return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
}

export function detectFileFormat(nameOrUrl: string, mime?: string): string {
  const m = (mime || '').toLowerCase();
  if (m.includes('svg')) return 'SVG';
  if (m.includes('png')) return 'PNG';
  if (m.includes('webp')) return 'WEBP';
  if (m.includes('jpeg') || m.includes('jpg')) return 'JPG';
  if (m.includes('pdf')) return 'PDF';
  if (m.includes('text')) return 'TXT';
  const clean = (nameOrUrl || '').split('?')[0].split('#')[0];
  const ext = clean.includes('.') ? clean.split('.').pop()?.toUpperCase() || '' : '';
  if (['SVG', 'PNG', 'WEBP', 'JPG', 'JPEG', 'GIF', 'PDF', 'TXT'].includes(ext)) {
    return ext === 'JPEG' ? 'JPG' : ext;
  }
  return 'FILE';
}

export function formatBusinessAssetTimestamp(value: unknown, locale: string): string {
  if (!value) return '—';
  let date: Date | null = null;
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  } else if (typeof value === 'object' && value !== null) {
    const maybeToDate = (value as { toDate?: () => Date }).toDate;
    if (typeof maybeToDate === 'function') {
      try {
        date = maybeToDate.call(value);
      } catch {
        date = null;
      }
    }
    if (!date) {
      const secs =
        (value as { seconds?: number; _seconds?: number }).seconds ??
        (value as { _seconds?: number })._seconds;
      if (typeof secs === 'number' && Number.isFinite(secs)) {
        date = new Date(secs * 1000);
      }
    }
  }
  if (!date || Number.isNaN(date.getTime())) return '—';
  const ar = locale.startsWith('ar');
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return ar ? `${hh}:${mm} ،${y}-${m}-${d}` : `${y}-${m}-${d}, ${hh}:${mm}`;
}

export function timestampToMillis(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    return Number.isNaN(ms) ? 0 : ms;
  }
  if (typeof value === 'object' && value !== null) {
    const secs =
      (value as { seconds?: number; _seconds?: number }).seconds ??
      (value as { _seconds?: number })._seconds;
    if (typeof secs === 'number' && Number.isFinite(secs)) return secs * 1000;
  }
  return 0;
}

export interface BusinessAssetsRoleScope {
  /** Strictly true ONLY for Admin and Agency users; false for regular end users & Super Admin. */
  allowed: boolean;
  loading: boolean;
  adminUid: string;
  isOwnerAdmin: boolean;
  isAgencyUser: boolean;
}

/**
 * Resolves whether the current authenticated session is eligible for the Admin / Agency User
 * Business Assets system, and determines the owning `adminUid`.
 *
 * Strictly scoped to:
 * 1. `role === 'ADMIN'` (including when an Admin session is active)
 * 2. `role === 'USER'` where `accountType === 'agency'` (resolving parent `adminUid`)
 *
 * Returns `allowed: false` for regular end users (`accountType !== 'agency'`), `CUSTOMER`,
 * and raw `SUPER_ADMIN` / platform staff roles.
 */
export function useBusinessAssetsRoleScope(): BusinessAssetsRoleScope {
  const authState = useSelector((s: RootState) => s.auth);
  const role = authState.role;
  const user = authState.user;
  const tenantId = authState.tenant?.id || '';
  const impersonatingAdminUid =
    authState.impersonation?.role === 'ADMIN' ? authState.impersonation.user.id : '';

  const [resolvedProfile, setResolvedProfile] = useState<{
    uid: string;
    accountType: string;
    parentAdminUid: string;
    ready: boolean;
  }>({ uid: '', accountType: '', parentAdminUid: '', ready: false });

  useEffect(() => {
    if (role !== 'USER' || !user?.id) {
      setResolvedProfile({ uid: '', accountType: '', parentAdminUid: '', ready: true });
      return;
    }

    const immediateParent =
      user.supportParentId ||
      user.billingOwnerId ||
      user.ownerId ||
      impersonatingAdminUid ||
      '';

    if (user.accountType === 'agency' && immediateParent) {
      setResolvedProfile({
        uid: user.id,
        accountType: 'agency',
        parentAdminUid: immediateParent,
        ready: true,
      });
    }

    const unsubs: Array<() => void> = [];
    let userDocAccountType = user.accountType || '';
    let tenantDocAccountType = '';
    let parentUid = immediateParent;

    const sync = () => {
      const effectiveType =
        userDocAccountType === 'agency' || tenantDocAccountType === 'agency'
          ? 'agency'
          : userDocAccountType;
      setResolvedProfile({
        uid: user.id,
        accountType: effectiveType,
        parentAdminUid: parentUid,
        ready: true,
      });
    };

    unsubs.push(
      onSnapshot(
        doc(db, 'users', user.id),
        snap => {
          const d = snap.data();
          if (d) {
            if (d.accountType) userDocAccountType = String(d.accountType);
            parentUid =
              String(
                d.supportParentId ||
                  d.billingOwnerId ||
                  d.createdBy ||
                  d.ownerId ||
                  impersonatingAdminUid ||
                  parentUid ||
                  '',
              );
          }
          sync();
        },
        () => sync(),
      ),
    );

    if (tenantId) {
      unsubs.push(
        onSnapshot(
          doc(db, 'tenants', tenantId),
          snap => {
            const d = snap.data();
            if (d) {
              if (d.accountType) tenantDocAccountType = String(d.accountType);
              if (!parentUid) {
                parentUid = String(
                  d.supportParentId || d.billingOwnerId || d.createdBy || '',
                );
              }
            }
            sync();
          },
          () => sync(),
        ),
      );
    }

    return () => unsubs.forEach(fn => fn());
  }, [
    role,
    user?.id,
    user?.accountType,
    user?.supportParentId,
    user?.billingOwnerId,
    user?.ownerId,
    tenantId,
    impersonatingAdminUid,
  ]);

  if (role === 'ADMIN' && user?.id) {
    return {
      allowed: true,
      loading: false,
      adminUid: user.id,
      isOwnerAdmin: !authState.impersonation || authState.role === 'ADMIN',
      isAgencyUser: false,
    };
  }

  if (role === 'USER' && user?.id) {
    const isAgency =
      user.accountType === 'agency' ||
      (resolvedProfile.uid === user.id && resolvedProfile.accountType === 'agency');
    const parentAdminUid =
      (resolvedProfile.uid === user.id ? resolvedProfile.parentAdminUid : '') ||
      user.supportParentId ||
      user.billingOwnerId ||
      user.ownerId ||
      impersonatingAdminUid ||
      '';
    if (!isAgency || !parentAdminUid) {
      return {
        allowed: false,
        loading: resolvedProfile.uid !== user.id && !resolvedProfile.ready,
        adminUid: '',
        isOwnerAdmin: false,
        isAgencyUser: false,
      };
    }
    return {
      allowed: true,
      loading: false,
      adminUid: parentAdminUid,
      isOwnerAdmin: false,
      isAgencyUser: true,
    };
  }

  return {
    allowed: false,
    loading: false,
    adminUid: '',
    isOwnerAdmin: false,
    isAgencyUser: false,
  };
}

function decodeBusinessAssetDoc(
  id: string,
  raw: Record<string, unknown>,
  fallbackAdminUid: string,
): AdminBusinessAssetRecord {
  const data = decodeFirestoreValue(raw) as Record<string, any>;
  return {
    ...(data as AdminBusinessAssetRecord),
    id,
    adminUid: String(data.adminUid || fallbackAdminUid),
    kind: (data.kind as AdminBusinessAssetKind) || 'media',
    name: String(data.name || id),
    status: data.status || (data.kind === 'knowledge' ? 'Published' : 'Active'),
  };
}

/**
 * Real-time Firebase hook returning the Admin's `business_assets` for:
 * - Admin Space (`/admin/business-assets` & `AdminTemplateEditor`)
 * - Linked Agency users (when creating/editing Products, Websites, Funnels, Forms, Bookings)
 */
export function useSharedAdminBusinessAssets(explicitAdminTenantId?: string) {
  const scope = useBusinessAssetsRoleScope();
  const authState = useSelector((s: RootState) => s.auth);
  const usePrimary = !authState.impersonation && authState.role === 'ADMIN';
  const firestoreDb = usePrimary ? primaryDb : db;

  const [records, setRecords] = useState<AdminBusinessAssetRecord[]>([]);
  const [legacyRecords, setLegacyRecords] = useState<AdminBusinessAssetRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!scope.allowed || !scope.adminUid) {
      setRecords([]);
      setLegacyRecords([]);
      setLoading(false);
      setError('');
      return;
    }

    setLoading(true);
    setError('');

    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(
        collection(firestoreDb, 'workspaces', scope.adminUid, 'business_assets'),
        snap => {
          const items = snap.docs
            .map(d => decodeBusinessAssetDoc(d.id, d.data(), scope.adminUid))
            .sort(
              (a, b) =>
                timestampToMillis(b.updatedAt || b.createdAt) -
                timestampToMillis(a.updatedAt || a.createdAt),
            );
          setRecords(items);
          setLoading(false);
        },
        err => {
          setError(backendError(err));
          setLoading(false);
        },
      ),
    );

    // Preserve backwards compatibility with any pre-existing Admin `tenants/{tenantId}/businessAssets` records
    const legacyTid = explicitAdminTenantId || (scope.isOwnerAdmin ? authState.tenant?.id || scope.adminUid : '');
    if (scope.isOwnerAdmin && legacyTid) {
      unsubs.push(
        onSnapshot(
          collection(firestoreDb, 'tenants', legacyTid, 'businessAssets'),
          snap => {
            const mapped: AdminBusinessAssetRecord[] = snap.docs.map(d => {
              const raw = d.data();
              const cat = String(raw.category || 'Brand asset');
              const isKnowledge = cat === 'Knowledge resource';
              const url = String(raw.url || '');
              return {
                id: `legacy-${d.id}`,
                adminUid: scope.adminUid,
                kind: isKnowledge ? 'knowledge' : 'media',
                name: String(raw.name || d.id),
                description: url,
                workspaceLabel: 'Admin Main Workspace',
                status: isKnowledge ? 'Published' : 'Active',
                url,
                storagePath: raw.path ? String(raw.path) : undefined,
                mediaSubtype: cat === 'Brand asset' ? 'logo' : 'marketing',
                fileFormat: detectFileFormat(url),
                tags: [cat],
                resourceType: isKnowledge ? 'guide' : undefined,
                sections: isKnowledge
                  ? [{ id: 'sec-1', heading: String(raw.name || 'Resource'), body: url }]
                  : undefined,
                externalUrl: isKnowledge ? url : undefined,
                isLegacyTenantAsset: true,
                legacyTenantId: legacyTid,
                createdAt: raw.createdAt,
                updatedAt: raw.createdAt,
                createdBy: raw.createdBy,
              };
            });
            setLegacyRecords(mapped);
          },
          () => {},
        ),
      );
    } else {
      setLegacyRecords([]);
    }

    return () => unsubs.forEach(fn => fn());
  }, [
    scope.allowed,
    scope.adminUid,
    scope.isOwnerAdmin,
    firestoreDb,
    explicitAdminTenantId,
    authState.tenant?.id,
  ]);

  const allAssets = useMemo(() => {
    if (!legacyRecords.length) return records;
    const existingUrls = new Set(records.map(r => r.url).filter(Boolean));
    const uniqueLegacy = legacyRecords.filter(l => !l.url || !existingUrls.has(l.url));
    return [...records, ...uniqueLegacy];
  }, [records, legacyRecords]);

  const websitesAndFunnels = useMemo(
    () =>
      allAssets.filter(
        item => item.kind === 'website' || item.kind === 'funnel' || item.kind === 'landing',
      ),
    [allAssets],
  );

  const forms = useMemo(() => allAssets.filter(item => item.kind === 'form'), [allAssets]);

  const brandMedia = useMemo(
    () =>
      allAssets.filter(item => {
        if (item.kind !== 'media') return false;
        if (scope.isAgencyUser && item.visibilityScope === 'admin_only') return false;
        return true;
      }),
    [allAssets, scope.isAgencyUser],
  );

  const knowledgeResources = useMemo(
    () => allAssets.filter(item => item.kind === 'knowledge'),
    [allAssets],
  );

  const publishedKnowledgeResources = useMemo(
    () => knowledgeResources.filter(item => item.status === 'Published'),
    [knowledgeResources],
  );

  return {
    ...scope,
    assets: allAssets,
    websitesAndFunnels,
    forms,
    brandMedia,
    knowledgeResources,
    publishedKnowledgeResources,
    loading: scope.loading || loading,
    error,
  };
}

function activeAdminWriteContext(adminUid: string) {
  const currentUid = primaryAuth.currentUser?.uid;
  const writeDb = currentUid === adminUid ? primaryDb : db;
  return { writeDb, actorUid: currentUid || adminUid };
}

function slugifyDomainHandle(text: string, fallback = 'asset'): string {
  const ascii = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  return ascii || `${fallback}-${Math.random().toString(36).slice(2, 6)}`;
}

function countFormFieldsInDocument(docValue?: BuilderDocument): number {
  if (!docValue?.pages?.length) return 4;
  for (const page of docValue.pages) {
    for (const sec of page.sections || []) {
      if (sec.content?.customFields) {
        try {
          const parsed = JSON.parse(sec.content.customFields);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed.length;
        } catch {
          /* ignore */
        }
      }
      if (sec.content?.fields) {
        try {
          const parsed = JSON.parse(sec.content.fields);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed.length;
        } catch {
          /* ignore */
        }
      }
    }
  }
  return 4;
}

/**
 * Exports a clean copy of an Upklick Template (Super Admin `templateCatalog`, Admin `adminTemplates`,
 * or `global_funnel_templates` step) directly into `workspaces/{adminUid}/business_assets/{id}`.
 */
export async function exportTemplateToAdminBusinessAssets(options: {
  adminUid: string;
  template: ManagedTemplate;
  targetKind: 'website' | 'funnel' | 'landing' | 'form';
  sourceScope: 'super_admin' | 'admin' | 'step';
  workspaceLabel?: string;
  customName?: string;
}): Promise<AdminBusinessAssetRecord> {
  const { adminUid, template, targetKind, sourceScope, workspaceLabel, customName } = options;
  if (!adminUid) throw new Error('Admin account is required to export templates.');

  const { writeDb, actorUid } = activeAdminWriteContext(adminUid);
  const initialized = initializeTemplateAsset(structuredClone(template));
  const arabicMeta = templateArabicMetadata(initialized);
  const arabicDoc = templateArabicDesign(initialized);

  const fallbackMode =
    targetKind === 'form' ? 'form' : targetKind === 'funnel' ? 'funnel' : 'website';
  const builderDoc: BuilderDocument =
    initialized.builderDocument ||
    initialized.pageTemplate?.builderDocument ||
    createPageAsset(fallbackMode, initialized.name).document;

  const trimmedCustom = (customName || '').trim().slice(0, 200);
  const id = `ba-${targetKind}-${crypto.randomUUID().slice(0, 12)}`;
  const handle = slugifyDomainHandle(
    trimmedCustom || initialized.title_en || initialized.name,
    targetKind,
  );
  const domain = `${handle}.upklick.app`;

  const cleanName =
    trimmedCustom ||
    (initialized.title_en || initialized.name || 'Exported Template').trim().slice(0, 200);
  const cleanArName =
    trimmedCustom ||
    (arabicMeta.title_ar || initialized.title_ar || cleanName).trim().slice(0, 200);

  const thumbnail =
    initialized.thumbnail ||
    initialized.pageTemplate?.thumbnail ||
    initialized.pageTemplate?.image ||
    builderDoc.pages?.[0]?.featuredImage ||
    '';

  const record: AdminBusinessAssetRecord = {
    id,
    adminUid,
    kind: targetKind,
    name: cleanName,
    title_ar: cleanArName,
    description: (initialized.description_en || initialized.description || '').slice(0, 1200),
    description_ar: (arabicMeta.description_ar || initialized.description_ar || '').slice(0, 1200),
    workspaceLabel:
      workspaceLabel ||
      (sourceScope === 'admin' ? 'Admin Templates' : 'Upklick Official Library'),
    sourceScope,
    sourceTemplateId: template.id,
    domain,
    slug: handle,
    status: 'Active',
    thumbnail,
    color: initialized.color || '#7C3AED',
    industry: initialized.industry || 'Business',
    goal: initialized.goal || 'Lead Generation',
    pagesCount: Array.isArray(builderDoc.pages) ? builderDoc.pages.length : 1,
    ...(targetKind === 'form'
      ? { fieldsCount: countFormFieldsInDocument(builderDoc) }
      : {}),
    builderDocument: builderDoc,
    ...(arabicDoc ? { builder_document_ar: arabicDoc } : {}),
    ...(initialized.design_en ? { design_en: initialized.design_en } : {}),
    ...(initialized.design_ar ? { design_ar: initialized.design_ar } : {}),
    ...(initialized.pageTemplate ? { pageTemplate: initialized.pageTemplate } : {}),
    createdBy: actorUid,
  };

  const payload = {
    ...encodeFirestoreValue(record),
    adminUid,
    kind: targetKind,
    name: cleanName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const writePromise = setDoc(doc(writeDb, 'workspaces', adminUid, 'business_assets', id), payload);
  let rejectedErr: unknown = null;
  const guardedWrite = writePromise.catch(err => {
    rejectedErr = err;
    throw err;
  });
  await Promise.race([
    guardedWrite,
    new Promise<void>(resolve => window.setTimeout(resolve, 3500)),
  ]);
  if (rejectedErr) throw rejectedErr;
  return record;
}

/**
 * Creates or updates a Brand Identity / Media Storage asset in `workspaces/{adminUid}/business_assets`.
 */
export async function saveAdminBrandMediaAsset(options: {
  adminUid: string;
  tenantId: string;
  existingId?: string;
  name: string;
  mediaSubtype: BrandMediaSubtype;
  visibilityScope?: BrandMediaVisibilityScope;
  altText?: string;
  categoryLabel?: string;
  workspaceLabel?: string;
  file?: File | null;
  url?: string;
  tags?: string[];
  paletteColors?: string[];
  headingFont?: string;
  bodyFont?: string;
  description?: string;
}): Promise<AdminBusinessAssetRecord> {
  const {
    adminUid,
    tenantId,
    existingId,
    name,
    mediaSubtype,
    visibilityScope = 'templates_and_agencies',
    altText = '',
    categoryLabel = '',
    workspaceLabel = 'Admin Main Workspace',
    file,
    url,
    tags = [],
    paletteColors = [],
    headingFont = '',
    bodyFont = '',
    description = '',
  } = options;
  if (!adminUid) throw new Error('Admin account is required.');
  const cleanName = name.trim().slice(0, 200);
  if (!cleanName) throw new Error('Asset name is required.');

  const { writeDb, actorUid } = activeAdminWriteContext(adminUid);
  let finalUrl = (url || '').trim();
  let storagePath: string | undefined;
  let fileSizeBytes: number | undefined;
  let fileSizeLabel: string | undefined;
  let fileFormat = mediaSubtype === 'palette' ? 'KIT' : detectFileFormat(finalUrl);

  if (file) {
    const isLogoLike = file.type.startsWith('image/');
    const uploaded = await uploadBrandFile(tenantId || adminUid, file, isLogoLike);
    finalUrl = uploaded.url;
    storagePath = uploaded.url.startsWith('https://') ? uploaded.path : undefined;
    fileSizeBytes = file.size;
    fileSizeLabel = formatBytesLabel(file.size);
    fileFormat = detectFileFormat(file.name, file.type);
  } else if (mediaSubtype === 'palette') {
    fileFormat = 'KIT';
    fileSizeLabel = `${paletteColors.length || 1} HEX`;
  }

  if (mediaSubtype !== 'palette' && !finalUrl) {
    throw new Error('Upload a file or enter a valid HTTPS asset URL.');
  }

  const id = existingId || `ba-media-${crypto.randomUUID().slice(0, 12)}`;
  const record: AdminBusinessAssetRecord = {
    id,
    adminUid,
    kind: 'media',
    name: cleanName,
    description: description.trim().slice(0, 1000),
    mediaSubtype,
    visibilityScope,
    ...(altText.trim() ? { altText: altText.trim().slice(0, 240) } : {}),
    ...(categoryLabel.trim() ? { categoryLabel: categoryLabel.trim().slice(0, 80) } : {}),
    url: finalUrl,
    ...(storagePath ? { storagePath } : {}),
    fileFormat,
    ...(fileSizeBytes ? { fileSizeBytes } : {}),
    ...(fileSizeLabel ? { fileSizeLabel } : {}),
    tags: tags.map(t => t.trim()).filter(Boolean).slice(0, 14),
    paletteColors: paletteColors.filter(Boolean).slice(0, 8),
    ...(headingFont ? { headingFont } : {}),
    ...(bodyFont ? { bodyFont } : {}),
    status: 'Active',
    workspaceLabel: workspaceLabel.trim() || 'Admin Main Workspace',
    createdBy: actorUid,
  };

  await setDoc(
    doc(writeDb, 'workspaces', adminUid, 'business_assets', id),
    {
      ...encodeFirestoreValue(record),
      adminUid,
      kind: 'media',
      name: cleanName,
      ...(existingId ? {} : { createdAt: serverTimestamp() }),
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );

  return record;
}

/**
 * Creates or updates a structured Knowledge Resource in `workspaces/{adminUid}/business_assets`.
 */
export async function saveAdminKnowledgeResource(options: {
  adminUid: string;
  tenantId?: string;
  existingId?: string;
  name: string;
  description: string;
  resourceType: KnowledgeResourceType;
  creationMode?: KnowledgeCreationMode;
  workspaceLabel?: string;
  status: KnowledgeResourceStatus;
  sections: KnowledgeSectionItem[];
  faqItems?: KnowledgeFaqItem[];
  externalUrl?: string;
  file?: File | null;
  sourceFileName?: string;
  sourceFileSizeLabel?: string;
}): Promise<AdminBusinessAssetRecord> {
  const {
    adminUid,
    tenantId,
    existingId,
    name,
    description,
    resourceType,
    creationMode = 'scratch',
    workspaceLabel = 'Admin Main Workspace',
    status,
    sections,
    faqItems = [],
    externalUrl = '',
    file = null,
    sourceFileName = '',
    sourceFileSizeLabel = '',
  } = options;
  if (!adminUid) throw new Error('Admin account is required.');
  const cleanName = name.trim().slice(0, 200);
  if (!cleanName) throw new Error('Resource title is required.');

  const { writeDb, actorUid } = activeAdminWriteContext(adminUid);
  const id = existingId || `ba-know-${crypto.randomUUID().slice(0, 12)}`;
  const slug = slugifyDomainHandle(cleanName, resourceType.replace(/_/g, '-'));

  let resolvedExternalUrl = externalUrl.trim();
  let storagePath: string | undefined;
  let resolvedFileName = sourceFileName.trim();
  let resolvedFileSize = sourceFileSizeLabel.trim();
  let fileFormat: string | undefined;

  if (file) {
    const uploaded = await uploadBrandFile(
      tenantId || adminUid,
      file,
      file.type.startsWith('image/'),
    );
    resolvedExternalUrl = uploaded.url;
    storagePath = uploaded.url.startsWith('https://') ? uploaded.path : undefined;
    resolvedFileName = file.name;
    resolvedFileSize = formatBytesLabel(file.size);
    fileFormat = detectFileFormat(file.name, file.type);
  }

  const cleanSections = sections
    .map((sec, idx) => ({
      id: sec.id || `sec-${idx + 1}`,
      heading: sec.heading.trim() || cleanName,
      body: sec.body.trim(),
    }))
    .filter(sec => sec.heading || sec.body);

  const cleanFaqs = faqItems
    .map((faq, idx) => ({
      id: faq.id || `faq-${idx + 1}`,
      question: faq.question.trim(),
      answer: faq.answer.trim(),
    }))
    .filter(faq => faq.question || faq.answer);

  const record: AdminBusinessAssetRecord = {
    id,
    adminUid,
    kind: 'knowledge',
    name: cleanName,
    description: description.trim().slice(0, 600),
    slug,
    resourceType,
    creationMode,
    workspaceLabel: workspaceLabel.trim() || 'Admin Main Workspace',
    status,
    sections: cleanSections,
    faqItems: cleanFaqs,
    ...(resolvedExternalUrl ? { externalUrl: resolvedExternalUrl, url: resolvedExternalUrl } : {}),
    ...(storagePath ? { storagePath } : {}),
    ...(resolvedFileName ? { sourceFileName: resolvedFileName } : {}),
    ...(resolvedFileSize ? { sourceFileSizeLabel: resolvedFileSize } : {}),
    ...(fileFormat ? { fileFormat } : {}),
    createdBy: actorUid,
  };

  await setDoc(
    doc(writeDb, 'workspaces', adminUid, 'business_assets', id),
    {
      ...encodeFirestoreValue(record),
      adminUid,
      kind: 'knowledge',
      name: cleanName,
      ...(existingId ? {} : { createdAt: serverTimestamp() }),
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );

  return record;
}

export async function updateAdminBusinessAssetStatus(
  adminUid: string,
  assetId: string,
  status: DigitalAssetStatus | KnowledgeResourceStatus,
) {
  const { writeDb } = activeAdminWriteContext(adminUid);
  await updateDoc(doc(writeDb, 'workspaces', adminUid, 'business_assets', assetId), {
    status,
    updatedAt: serverTimestamp(),
  });
}

export async function renameAdminBusinessAsset(
  adminUid: string,
  assetId: string,
  newName: string,
  workspaceLabel?: string,
) {
  const clean = newName.trim().slice(0, 200);
  if (!clean) throw new Error('Asset title is required.');
  const { writeDb } = activeAdminWriteContext(adminUid);
  await updateDoc(doc(writeDb, 'workspaces', adminUid, 'business_assets', assetId), {
    name: clean,
    title_ar: clean,
    ...(workspaceLabel !== undefined ? { workspaceLabel: workspaceLabel.trim() } : {}),
    updatedAt: serverTimestamp(),
  });
}

/**
 * Duplicates any Admin Business Asset (`media`, `knowledge`, `website`, `funnel`, `landing`, `form`)
 * into a brand-new record in `workspaces/{adminUid}/business_assets/{newId}` with a distinct title.
 * Omits `storagePath` on the copy so deleting the duplicate never destroys the original's Storage blob.
 */
export async function duplicateAdminBusinessAsset(options: {
  adminUid: string;
  record: AdminBusinessAssetRecord;
  customName?: string;
  arabic?: boolean;
}): Promise<AdminBusinessAssetRecord> {
  const { adminUid, record, customName, arabic = false } = options;
  const targetAdminUid = adminUid || record.adminUid || primaryAuth.currentUser?.uid || '';
  if (!targetAdminUid) throw new Error('Admin account is required to duplicate assets.');

  const { writeDb, actorUid } = activeAdminWriteContext(targetAdminUid);
  const prefix =
    record.kind === 'knowledge'
      ? 'know'
      : record.kind === 'media'
        ? 'media'
        : record.kind;
  const newId = `ba-${prefix}-${crypto.randomUUID().slice(0, 12)}`;

  const baseDisplay =
    arabic && record.title_ar ? record.title_ar : record.name;
  const defaultCopyTitle = arabic
    ? `${baseDisplay} (نسخة)`
    : `${baseDisplay} (Copy)`;
  const finalTitle = (customName?.trim() || defaultCopyTitle).slice(0, 200);
  const slug = slugifyDomainHandle(finalTitle, prefix);

  const cloned: AdminBusinessAssetRecord = structuredClone(record);
  delete cloned.storagePath;
  delete cloned.isLegacyTenantAsset;
  delete cloned.legacyTenantId;
  delete cloned.createdAt;
  delete cloned.updatedAt;

  const duplicateRecord: AdminBusinessAssetRecord = {
    ...cloned,
    id: newId,
    adminUid: targetAdminUid,
    name: finalTitle,
    ...(cloned.title_ar !== undefined || ['website', 'funnel', 'landing', 'form'].includes(cloned.kind)
      ? { title_ar: finalTitle }
      : {}),
    slug,
    ...(cloned.domain ? { domain: `${slug}.upklick.app` } : {}),
    createdBy: actorUid,
  };

  await setDoc(
    doc(writeDb, 'workspaces', targetAdminUid, 'business_assets', newId),
    {
      ...encodeFirestoreValue(duplicateRecord),
      adminUid: targetAdminUid,
      kind: duplicateRecord.kind,
      name: finalTitle,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
  );

  return duplicateRecord;
}

export async function deleteAdminBusinessAsset(
  record: AdminBusinessAssetRecord,
  fallbackAdminUid?: string,
) {
  const targetAdminUid =
    fallbackAdminUid || record.adminUid || primaryAuth.currentUser?.uid || '';
  if (!targetAdminUid && !record.legacyTenantId) {
    throw new Error('Admin workspace context is required to delete this asset.');
  }

  const { writeDb } = activeAdminWriteContext(targetAdminUid || record.adminUid);

  if (record.storagePath) {
    await deleteObject(ref(storage, record.storagePath)).catch(() => {});
  }

  if (record.isLegacyTenantAsset && record.legacyTenantId) {
    const rawId = record.id.replace(/^legacy-/, '');
    await deleteDoc(doc(writeDb, 'tenants', record.legacyTenantId, 'businessAssets', rawId));
    return;
  }

  await deleteDoc(doc(writeDb, 'workspaces', targetAdminUid, 'business_assets', record.id));
  if (record.adminUid && record.adminUid !== targetAdminUid) {
    await deleteDoc(
      doc(writeDb, 'workspaces', record.adminUid, 'business_assets', record.id),
    ).catch(() => {});
  }
}

/**
 * Converts an exported Admin Business Asset (`website`, `funnel`, `landing`, `form`)
 * into a `ManagedTemplate` so it seamlessly renders in previews and Agency user template galleries.
 */
export function businessAssetToManagedTemplate(
  record: AdminBusinessAssetRecord,
  arabic = false,
): ManagedTemplate {
  const category: ManagedTemplate['category'] =
    record.kind === 'form'
      ? 'Forms'
      : record.kind === 'funnel'
        ? 'Funnels'
        : 'Websites';

  const baseDoc = record.builderDocument;
  const arDoc = record.builder_document_ar;
  const activeDoc = arabic && arDoc ? arDoc : baseDoc;
  const displayName = arabic && record.title_ar ? record.title_ar : record.name;
  const displayDesc =
    (arabic && record.description_ar ? record.description_ar : record.description) || '';

  const base: ManagedTemplate = {
    id: record.id,
    name: displayName,
    title_en: record.name,
    title_ar: record.title_ar || record.name,
    description: displayDesc,
    description_en: record.description || '',
    description_ar: record.description_ar || record.description || '',
    category,
    industry: record.industry || 'Business',
    goal: record.goal || 'Lead Generation',
    source: 'official',
    tags: ['Business Asset'],
    updated: '',
    popularity: 0,
    color: record.color || '#7C3AED',
    active: record.status === 'Active',
    status: record.status === 'Active' ? 'Published' : 'Draft',
    thumbnail: record.thumbnail,
    useThumbnail: Boolean(record.thumbnail && !record.design_en && !record.design_ar),
    content: {
      headline: activeDoc?.pages?.[0]?.headline || displayName,
      steps: (activeDoc?.pages || []).map(p => p.name),
      settings: { enabled: true, language: arabic ? 'ar' : 'en' },
    },
    builderDocument: activeDoc,
    builder_document_ar: arDoc,
    design_en: record.design_en ?? undefined,
    design_ar: record.design_ar ?? undefined,
    design: (arabic ? record.design_ar || record.design_en : record.design_en || record.design_ar) ?? undefined,
    pageTemplate: record.pageTemplate
      ? {
          ...record.pageTemplate,
          id: record.id,
          name: displayName,
          builderDocument: activeDoc,
          thumbnail: record.thumbnail || record.pageTemplate.thumbnail,
        }
      : undefined,
  };

  return localizeManagedTemplate(base, arabic);
}

/**
 * Formats a Knowledge Resource into clean plain/markdown text or a structured `BuilderPage`
 * so it can be inserted into Products, Websites, Funnels, Forms, or Bookings in one click.
 */
export function formatKnowledgeResourcePlainText(
  resource: AdminBusinessAssetRecord,
  overrideTitle?: string,
): string {
  const parts: string[] = [];
  const headingTitle = (overrideTitle || '').trim();
  if (headingTitle) {
    parts.push(headingTitle);
  }
  if (resource.description) {
    parts.push(resource.description.trim());
  }
  for (const sec of resource.sections || []) {
    if (sec.heading || sec.body) {
      parts.push([sec.heading, sec.body].filter(Boolean).join('\n'));
    }
  }
  for (const faq of resource.faqItems || []) {
    if (faq.question || faq.answer) {
      parts.push(`Q: ${faq.question}\nA: ${faq.answer}`);
    }
  }
  return parts.join('\n\n').trim() || headingTitle || resource.name;
}

export function formatKnowledgeResourceMarkdown(
  resource: AdminBusinessAssetRecord,
  overrideTitle?: string,
): string {
  const title = (overrideTitle || resource.name || 'Knowledge Resource').trim();
  const lines: string[] = [`# ${title}`];
  if (resource.description?.trim()) {
    lines.push('', `> ${resource.description.trim()}`);
  }
  for (const sec of resource.sections || []) {
    if (sec.heading || sec.body) {
      lines.push('');
      if (sec.heading?.trim()) lines.push(`## ${sec.heading.trim()}`);
      if (sec.body?.trim()) lines.push('', sec.body.trim());
    }
  }
  if ((resource.faqItems || []).length > 0) {
    lines.push('', '## FAQ');
    for (const faq of resource.faqItems || []) {
      if (faq.question || faq.answer) {
        lines.push('', `### ${faq.question || 'Question'}`, faq.answer || '');
      }
    }
  }
  if (resource.externalUrl?.trim()) {
    lines.push('', `---`, `Reference: ${resource.externalUrl.trim()}`);
  }
  return lines.join('\n').trim() + '\n';
}

export function formatBrandPaletteCss(
  record: AdminBusinessAssetRecord,
  overrideTitle?: string,
): string {
  const title = (overrideTitle || record.name || 'Brand Tokens').trim();
  const colors = record.paletteColors?.length ? record.paletteColors : ['#7C3AED'];
  const lines = [
    `/* ${title} — Upklick Brand Identity Tokens */`,
    ':root {',
    ...colors.map((hex, idx) => `  --brand-color-${idx + 1}: ${hex};`),
    `  --brand-font-heading: '${record.headingFont || 'Cairo'}', sans-serif;`,
    `  --brand-font-body: '${record.bodyFont || 'Inter'}', sans-serif;`,
    '}',
  ];
  return lines.join('\n') + '\n';
}

export function sanitizeExportFilename(raw: string, fallback = 'business-assets'): string {
  const cleaned = (raw || '')
    .trim()
    .replace(/[\\/:*?"<>|\u0000-\u001F]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 96);
  return cleaned || fallback;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  if (typeof document === 'undefined') return;
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    return new Blob([dataUrl], { type: 'application/octet-stream' });
  }
  const header = dataUrl.slice(0, commaIdx);
  const rawBody = dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/^data:([^;,]+)/i);
  const mimeType = mimeMatch?.[1] || 'application/octet-stream';
  const isBase64 = /;base64/i.test(header);

  if (isBase64) {
    const binary = atob(rawBody.replace(/\s+/g, ''));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mimeType });
  }

  return new Blob([decodeURIComponent(rawBody)], { type: mimeType });
}

export function resolveAssetDownloadExtension(
  record: Pick<
    AdminBusinessAssetRecord,
    'fileFormat' | 'url' | 'externalUrl' | 'sourceFileName' | 'mediaSubtype'
  >,
): string {
  if (record.mediaSubtype === 'palette') return 'css';

  const normalizeExt = (raw: string): string => {
    const lower = raw.trim().toLowerCase().replace(/^\./, '');
    if (lower === 'jpeg' || lower === 'jfif') return 'jpg';
    if (lower === 'svg+xml') return 'svg';
    if (lower === 'markdown') return 'md';
    if (lower === 'plain') return 'txt';
    if (lower === 'kit') return 'css';
    return lower;
  };

  if (record.sourceFileName) {
    const nameMatch = record.sourceFileName.match(/\.([a-z0-9]{2,8})$/i);
    if (nameMatch?.[1]) return normalizeExt(nameMatch[1]);
  }

  const targetUrl = (record.url || record.externalUrl || '').trim();
  if (targetUrl.startsWith('data:')) {
    const mimeMatch = targetUrl.match(/^data:([a-z0-9.+-]+)\/([a-z0-9.+-]+)/i);
    if (mimeMatch?.[2]) {
      return normalizeExt(mimeMatch[2]);
    }
  }

  if (record.fileFormat && !['FILE', 'LINK'].includes(record.fileFormat.toUpperCase())) {
    return normalizeExt(record.fileFormat);
  }

  if (targetUrl && !targetUrl.startsWith('data:')) {
    const cleanPath = targetUrl.split('?')[0].split('#')[0];
    const urlMatch = cleanPath.match(/\.([a-z0-9]{2,8})$/i);
    if (urlMatch?.[1]) return normalizeExt(urlMatch[1]);
  }

  return record.mediaSubtype === 'guidelines' ? 'pdf' : 'png';
}

export function buildBusinessAssetPreviewUrl(
  record: Pick<AdminBusinessAssetRecord, 'id' | 'adminUid'>,
  fallbackAdminUid: string,
  language = 'en',
): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const lang = language.toLowerCase().startsWith('ar') ? 'ar' : 'en';
  const owner = record.adminUid || fallbackAdminUid || '';
  return `${origin}/admin-preview?businessAsset=${encodeURIComponent(record.id)}&admin=${encodeURIComponent(owner)}&lang=${lang}`;
}

export function buildShareableMediaAssetLink(
  record: AdminBusinessAssetRecord,
  fallbackAdminUid: string,
  language = 'en',
): string {
  const rawUrl = (record.url || record.externalUrl || '').trim();
  if (rawUrl && /^https?:\/\//i.test(rawUrl)) {
    return rawUrl;
  }
  return buildBusinessAssetPreviewUrl(record, fallbackAdminUid, language);
}

export async function copyTextToClipboardReliable(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fallback below */
  }
  if (typeof document === 'undefined') return false;
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', 'true');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export async function downloadBusinessAssetFile(
  record: AdminBusinessAssetRecord,
  customTitle?: string,
): Promise<string> {
  const rawTitle = (customTitle || record.sourceFileName || record.name || 'business-asset').trim();
  const ext = resolveAssetDownloadExtension(record);
  const strippedBase = rawTitle.replace(new RegExp(`\\.${ext}$`, 'i'), '').replace(/\.(jfif|jpeg)$/i, '');
  const safeBase = sanitizeExportFilename(strippedBase, record.kind || 'asset');
  const finalFilename = `${safeBase}.${ext}`;

  if (record.mediaSubtype === 'palette') {
    const css = formatBrandPaletteCss(record, customTitle || record.name);
    triggerBlobDownload(new Blob([css], { type: 'text/css;charset=utf-8;' }), finalFilename);
    return finalFilename;
  }

  const targetUrl = (record.url || record.externalUrl || '').trim();
  if (!targetUrl && !record.storagePath) {
    if (record.kind === 'knowledge') {
      const md = formatKnowledgeResourceMarkdown(record, customTitle || record.name);
      const mdName = `${safeBase}.md`;
      triggerBlobDownload(new Blob([md], { type: 'text/markdown;charset=utf-8;' }), mdName);
      return mdName;
    }
    throw new Error('No downloadable file URL is attached to this asset.');
  }

  // 1. Data URL -> synchronous Blob decode (instant, 100% reliable, never blocked by browser top-frame security)
  if (targetUrl.startsWith('data:')) {
    const blob = dataUrlToBlob(targetUrl);
    triggerBlobDownload(blob, finalFilename);
    return finalFilename;
  }

  // 2. Cloud Storage ref -> getBlob via SDK when storagePath or firebasestorage URL is available
  const isCloudStorageUrl =
    Boolean(record.storagePath) ||
    targetUrl.includes('firebasestorage.googleapis.com') ||
    targetUrl.startsWith('gs://');
  if (isCloudStorageUrl) {
    try {
      const targetRef = ref(storage, record.storagePath || targetUrl);
      const blob = await getBlob(targetRef);
      if (blob && blob.size > 0) {
        triggerBlobDownload(blob, finalFilename);
        return finalFilename;
      }
    } catch {
      /* fall through to standard fetch */
    }
  }

  // 3. Direct CORS Blob fetch
  try {
    const res = await fetch(targetUrl, { mode: 'cors' });
    if (res.ok) {
      const blob = await res.blob();
      if (blob && blob.size > 0) {
        triggerBlobDownload(blob, finalFilename);
        return finalFilename;
      }
    }
  } catch {
    /* fall through to direct browser download link */
  }

  // 4. Safe fallback for external cross-origin hosts that disallow XHR CORS
  if (typeof document !== 'undefined' && /^https?:\/\//i.test(targetUrl)) {
    const anchor = document.createElement('a');
    anchor.href = targetUrl;
    anchor.download = finalFilename;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    return finalFilename;
  }

  throw new Error('Could not download the requested file.');
}

export function exportTableRowsToCsv(
  filenameBase: string,
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>,
): void {
  const escapeCell = (cell: string | number | boolean | null | undefined): string => {
    const str = cell === null || cell === undefined ? '' : String(cell);
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvBody = [
    headers.map(escapeCell).join(','),
    ...rows.map(r => r.map(escapeCell).join(',')),
  ].join('\r\n');
  // Prepend UTF-8 BOM (\uFEFF) so Arabic & European characters open cleanly in Excel
  const blob = new Blob([`\uFEFF${csvBody}`], { type: 'text/csv;charset=utf-8;' });
  triggerBlobDownload(blob, `${sanitizeExportFilename(filenameBase)}.csv`);
}

export function exportTableRowsToJson(filenameBase: string, data: unknown): void {
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
  triggerBlobDownload(blob, `${sanitizeExportFilename(filenameBase)}.json`);
}

export function knowledgeResourceToBuilderPage(
  resource: AdminBusinessAssetRecord,
  accentColor = '#7C3AED',
): BuilderPage {
  const pageId = `knowledge-${resource.id}-${Math.random().toString(36).slice(2, 6)}`;
  const sections: BuilderPage['sections'] = [
    {
      id: `sec-hero-${Math.random().toString(36).slice(2, 7)}`,
      type: 'Heading',
      content: {
        title: resource.name,
        body: resource.description || '',
        headingTag: 'H1',
      },
      styles: {
        backgroundColor: '#ffffff',
        padding: '32',
        textAlign: 'Left',
        typography: 'Default',
        customCss: '',
        visibility: 'All devices',
        animation: 'None',
      },
    },
  ];

  for (const sec of resource.sections || []) {
    sections.push({
      id: `sec-body-${Math.random().toString(36).slice(2, 7)}`,
      type: 'Paragraph',
      content: {
        title: sec.heading,
        body: `${sec.heading ? `${sec.heading}\n\n` : ''}${sec.body}`,
        headingTag: 'Paragraph',
      },
      styles: {
        backgroundColor: '#ffffff',
        padding: '20',
        textAlign: 'Left',
        typography: 'Default',
        customCss: '',
        visibility: 'All devices',
        animation: 'None',
      },
    });
  }

  if (resource.faqItems && resource.faqItems.length > 0) {
    sections.push({
      id: `sec-faq-${Math.random().toString(36).slice(2, 7)}`,
      type: 'FAQ',
      content: {
        title: resource.name,
        body: resource.description || '',
        questions: JSON.stringify(
          resource.faqItems.map((f, idx) => ({
            id: f.id || `faq-${idx + 1}`,
            question: f.question,
            answer: f.answer,
          })),
        ),
      },
      styles: {
        backgroundColor: '#f8fafc',
        padding: '28',
        textAlign: 'Left',
        typography: 'Default',
        customCss: '',
        visibility: 'All devices',
        animation: 'None',
      },
    });
  }

  return {
    id: pageId,
    name: resource.name,
    status: 'Draft',
    path: `/${resource.slug || 'resource'}`,
    seoTitle: resource.name,
    seoDescription: resource.description || resource.name,
    headline: resource.name,
    subheadline: resource.description || '',
    cta: '',
    showHeader: true,
    header: 'Header 1',
    showFooter: true,
    footer: 'Footer 1',
    featuredImage: '',
    backgroundColor: '#ffffff',
    sections,
    ...(accentColor ? {} : {}),
  };
}

export interface GeneratedKnowledgeDraft {
  name: string;
  description: string;
  sections: KnowledgeSectionItem[];
  faqItems: KnowledgeFaqItem[];
  creditsDeducted: number;
  remainingCredits: number | null;
}

function localizedInsufficientCopilotCredits(
  required: number,
  available: number,
  language: string,
  shared: boolean,
): string {
  const availText = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(
    Math.max(0, available),
  );
  const l = language.toLowerCase();
  if (l.startsWith('ar')) {
    return shared
      ? `رصيد الذكاء الاصطناعي المشترك غير كافٍ (المتاح: ${availText} · المطلوب: ${required}). يرجى الطلب من مسؤول المنصة شحن الرصيد.`
      : `رصيد الذكاء الاصطناعي غير كافٍ (المتاح: ${availText} · المطلوب: ${required}). يرجى شحن الرصيد أو ترقية باقتك للتوليد عبر Copilot AI.`;
  }
  if (l.startsWith('nl')) {
    return `Onvoldoende AI-tegoed (${availText} beschikbaar · ${required} vereist). Vul uw tegoed aan om met Copilot AI te genereren.`;
  }
  if (l.startsWith('de')) {
    return `Nicht genügend KI-Guthaben (${availText} verfügbar · ${required} erforderlich). Bitte laden Sie Ihr Guthaben auf.`;
  }
  return shared
    ? `Insufficient shared AI credits (${availText} available · ${required} required). Please ask your Platform Admin to top up credits.`
    : `Insufficient AI credits (${availText} available · ${required} required). Please top up your credits or upgrade your plan to generate with Copilot AI.`;
}

async function precheckCopilotKnowledgeCredits(
  language: string,
): Promise<{ required: number; available: number | null }> {
  const settingsSnap = await getDoc(doc(primaryDb, 'billingSettings', 'creditWeights')).catch(
    () => null,
  );
  const rules = (settingsSnap?.data() as CreditSettings | undefined)?.rules;
  const required = Math.max(1, creditRule('copilot_chat', rules).weight || 2);

  if (isDemoAccount) {
    return { required, available: null };
  }

  const state = store.getState().auth;
  const role = state.role;
  const user = state.user;
  const uid = user?.id || auth.currentUser?.uid || '';
  if (!uid || role === 'SUPER_ADMIN') {
    return { required, available: null };
  }

  const isAgency = user?.accountType === 'agency';
  if (isAgency) {
    const impAdminUid = state.impersonation?.user?.id;
    if (impAdminUid) {
      const adminWalletSnap = await getDoc(doc(primaryDb, 'billingWallets', impAdminUid)).catch(
        () => null,
      );
      if (adminWalletSnap?.exists()) {
        const balance = Number(adminWalletSnap.data()?.balance ?? 0);
        if (balance < required) {
          throw new Error(localizedInsufficientCopilotCredits(required, balance, language, true));
        }
        return { required, available: balance };
      }
    }
    const shared = await callBackend<{ active: boolean; credits: number }>('billingService', {
      operation: 'sharedBilling',
    }).catch(() => null);
    if (shared) {
      const avail = Number(shared.credits ?? 0);
      if (!shared.active || avail < required) {
        throw new Error(localizedInsufficientCopilotCredits(required, avail, language, true));
      }
      return { required, available: avail };
    }
    return { required, available: null };
  }

  const walletSnap = await getDoc(doc(db, 'billingWallets', uid)).catch(() => null);
  if (walletSnap?.exists()) {
    const balance = Number(walletSnap.data()?.balance ?? 0);
    if (Number.isFinite(balance) && balance < required) {
      const upgradeUrl = role === 'ADMIN' ? '/admin/plans?area=mine' : '/dashboard/settings/billing';
      const msg = localizedInsufficientCopilotCredits(required, balance, language, false);
      showToast.creditLimit(msg, upgradeUrl, 'ai');
      throw new Error(msg);
    }
    return { required, available: balance };
  }

  return { required, available: null };
}

function buildFallbackKnowledgeDraft(options: {
  topic: string;
  resourceType: KnowledgeResourceType;
  audience: string;
  tone: string;
  language: string;
}): Omit<GeneratedKnowledgeDraft, 'creditsDeducted' | 'remainingCredits'> {
  const { topic, resourceType, audience, language } = options;
  const ar = language.toLowerCase().startsWith('ar');
  const cleanTopic = topic.trim() || (ar ? 'دليل الأعمال والخدمات' : 'Business Knowledge Guide');
  const targetAudience = audience.trim() || (ar ? 'العملاء ومستخدمي الوكالة' : 'clients and agency teams');

  if (ar) {
    return {
      name: cleanTopic,
      description: `مورد معرفي منظم حول "${cleanTopic}" مُعدّ خصيصاً لـ ${targetAudience} وجاهز للإدراج في القوالب والمواقع والمنتجات.`,
      sections: [
        {
          id: `sec-${crypto.randomUUID().slice(0, 6)}`,
          heading: '1. نظرة عامة والهدف الأساسي',
          body: `يوضح هذا الدليل الإطار العام والسياسات المعتمدة بخصوص ${cleanTopic}، بما يضمن تجربة واضحة ومتسقة لـ ${targetAudience} عبر جميع نقاط التواصل.`,
        },
        {
          id: `sec-${crypto.randomUUID().slice(0, 6)}`,
          heading:
            resourceType === 'privacy_policy' || resourceType === 'terms_of_use'
              ? '2. الالتزامات والضوابط المعتمدة'
              : '2. الخطوات العملية وأفضل الممارسات',
          body: `اتبع الإرشادات المحددة خطوة بخطوة لضمان أعلى جودة تنفيذ بخصوص ${cleanTopic}. يتم تحديث هذه البنود دورياً لتعكس أحدث معايير العمل والخدمة.`,
        },
        {
          id: `sec-${crypto.randomUUID().slice(0, 6)}`,
          heading: '3. الدعم والتواصل المباشر',
          body: 'في حال وجود أي استفسارات إضافية أو طلبات خاصة، يمكنكم التواصل مباشرة عبر نموذج الدعم أو قنوات خدمة العملاء الرسمية الموضحة في الصفحة.',
        },
      ],
      faqItems: [
        {
          id: `faq-${crypto.randomUUID().slice(0, 6)}`,
          question: `ما أهم ما يجب معرفته حول ${cleanTopic}؟`,
          answer: `تم إعداد كافة التفاصيل في الأقسام أعلاه لتوضيح الآلية المعتمدة وحقوق والتزامات ${targetAudience} بشفافية كاملة.`,
        },
        {
          id: `faq-${crypto.randomUUID().slice(0, 6)}`,
          question: 'كيف يمكنني الحصول على مساعدة إضافية؟',
          answer: 'فريقنا متاح عبر صفحة التواصل أو نظام الحجز للإجابة عن أي استفسار ومرافقتكم خطوة بخطوة.',
        },
      ],
    };
  }

  return {
    name: cleanTopic,
    description: `Structured reference covering "${cleanTopic}" tailored for ${targetAudience} and ready for reuse across templates, websites, funnels, and products.`,
    sections: [
      {
        id: `sec-${crypto.randomUUID().slice(0, 6)}`,
        heading: '1. Overview & Purpose',
        body: `This resource outlines our official standards and workflow for ${cleanTopic}, ensuring clarity and consistency for ${targetAudience}.`,
      },
      {
        id: `sec-${crypto.randomUUID().slice(0, 6)}`,
        heading:
          resourceType === 'privacy_policy' || resourceType === 'terms_of_use'
            ? '2. Key Terms, Compliance & Responsibilities'
            : '2. Core Steps & Operational Guidelines',
        body: `Follow these structured guidelines when applying ${cleanTopic}. Each stage is designed to deliver a seamless, transparent experience across every channel.`,
      },
      {
        id: `sec-${crypto.randomUUID().slice(0, 6)}`,
        heading: '3. Support & Escalation',
        body: 'If you need additional clarification or tailored assistance, reach out through our official support form or booking page at any time.',
      },
    ],
    faqItems: [
      {
        id: `faq-${crypto.randomUUID().slice(0, 6)}`,
        question: `How does ${cleanTopic} apply to ${targetAudience}?`,
        answer: 'All guidelines in this document apply automatically across our services, products, and client workflows.',
      },
      {
        id: `faq-${crypto.randomUUID().slice(0, 6)}`,
        question: 'Who should I contact for further questions?',
        answer: 'You can submit an inquiry directly through our contact form or schedule a quick session with our support team.',
      },
    ],
  };
}

/**
 * Generates a structured Knowledge Resource draft (Title, Summary, Sections, and FAQ items)
 * using the platform's metered Upklick Copilot AI (`agencyGosUsage` -> `copilot`) with atomic credit deduction.
 */
export async function generateKnowledgeResourceDraft(options: {
  topic: string;
  resourceType: KnowledgeResourceType;
  audience?: string;
  tone?: string;
  language: string;
}): Promise<GeneratedKnowledgeDraft> {
  const {
    topic,
    resourceType,
    audience = '',
    tone = 'Professional & Clear',
    language,
  } = options;
  const cleanTopic = topic.trim();
  if (!cleanTopic) {
    throw new Error(
      language.startsWith('ar')
        ? 'يرجى كتابة موضوع أو وصف المورد المعرفي أولاً.'
        : 'Please describe the knowledge resource topic first.',
    );
  }

  // 1. Pre-flight Copilot AI credit balance verification (zero double-deduction; server charges atomically)
  const { required: expectedCost, available: preBalance } =
    await precheckCopilotKnowledgeCredits(language);

  if (isDemoAccount) {
    return {
      ...buildFallbackKnowledgeDraft({
        topic: cleanTopic,
        resourceType,
        audience,
        tone,
        language,
      }),
      creditsDeducted: 0,
      remainingCredits: preBalance,
    };
  }

  const normalizedUiLang = language.toLowerCase().startsWith('ar')
    ? 'ar'
    : language.toLowerCase().startsWith('nl')
      ? 'nl'
      : language.toLowerCase().startsWith('de')
        ? 'de'
        : 'en';

  const langLabel =
    normalizedUiLang === 'ar'
      ? 'Arabic'
      : normalizedUiLang === 'nl'
        ? 'Dutch'
        : normalizedUiLang === 'de'
          ? 'German'
          : 'English';

  const systemPrompt = [
    `You are Upklick Copilot AI authoring a structured Business Knowledge Resource in ${langLabel}.`,
    `Resource category: ${resourceType}.`,
    `Topic / Brief: ${cleanTopic}.`,
    audience.trim() ? `Target audience: ${audience.trim()}.` : '',
    `Tone: ${tone}.`,
    `Return ONLY a single valid JSON object (no markdown fences, no extra prose) matching this exact schema:`,
    `{"name":"Clear Resource Title","description":"Concise 1-2 sentence executive summary","sections":[{"heading":"Section title","body":"Detailed, actionable multi-sentence content"}],"faqItems":[{"question":"Common question","answer":"Helpful answer"}]}`,
    `Include 3 to 4 comprehensive sections and 2 to 3 relevant FAQ items written naturally in ${langLabel}.`,
  ]
    .filter(Boolean)
    .join('\n');

  const response = await callBackend<{
    text?: string;
    creditsDeducted?: number;
    remainingCredits?: number | null;
  }>(
    'agencyGosUsage',
    {
      action: 'copilot',
      payload: {
        text: systemPrompt,
        conversationId: `kr_${crypto.randomUUID().slice(0, 12)}`,
        thinkingLevel: 'medium',
        uiLanguage: normalizedUiLang,
        includeCreditSummary: true,
      },
    },
    90000,
  );

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('gos:credits-changed'));
  }

  const deducted =
    typeof response?.creditsDeducted === 'number'
      ? response.creditsDeducted
      : expectedCost;
  const remaining =
    typeof response?.remainingCredits === 'number'
      ? response.remainingCredits
      : preBalance !== null
        ? Math.max(0, preBalance - deducted)
        : null;

  const rawText = String(response?.text || '').trim();
  if (rawText) {
    const cleaned = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        const parsed = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as {
          name?: string;
          title?: string;
          description?: string;
          summary?: string;
          sections?: Array<{ heading?: string; title?: string; body?: string; content?: string }>;
          faqItems?: Array<{ question?: string; q?: string; answer?: string; a?: string }>;
        };
        const sections: KnowledgeSectionItem[] = (parsed.sections || [])
          .map((s, idx) => ({
            id: `sec-${idx + 1}-${crypto.randomUUID().slice(0, 4)}`,
            heading: String(s.heading || s.title || '').trim(),
            body: String(s.body || s.content || '').trim(),
          }))
          .filter(s => s.heading || s.body);
        const faqItems: KnowledgeFaqItem[] = (parsed.faqItems || [])
          .map((f, idx) => ({
            id: `faq-${idx + 1}-${crypto.randomUUID().slice(0, 4)}`,
            question: String(f.question || f.q || '').trim(),
            answer: String(f.answer || f.a || '').trim(),
          }))
          .filter(f => f.question || f.answer);

        if (sections.length > 0 || faqItems.length > 0) {
          return {
            name: String(parsed.name || parsed.title || cleanTopic).trim().slice(0, 180),
            description: String(parsed.description || parsed.summary || '').trim().slice(0, 500),
            sections:
              sections.length > 0
                ? sections
                : [{ id: 'sec-1', heading: cleanTopic, body: cleaned.slice(0, 1200) }],
            faqItems,
            creditsDeducted: deducted,
            remainingCredits: remaining,
          };
        }
      } catch {
        /* fall through to structured prose extraction if Copilot returned non-JSON text */
      }
    }

    // If Copilot AI returned plain prose instead of JSON, structure paragraphs cleanly into sections
    const paragraphs = rawText
      .split(/\n{2,}/)
      .map(p => p.trim())
      .filter(Boolean);
    if (paragraphs.length > 0) {
      return {
        name: cleanTopic.slice(0, 180),
        description: paragraphs[0].slice(0, 320),
        sections: paragraphs.slice(0, 6).map((p, idx) => {
          const lines = p.split('\n');
          const firstLine = lines[0].replace(/^#+\s*/, '').trim();
          const hasHeadingLine = lines.length > 1 && firstLine.length <= 110;
          return {
            id: `sec-${idx + 1}-${crypto.randomUUID().slice(0, 4)}`,
            heading: hasHeadingLine
              ? firstLine
              : normalizedUiLang === 'ar'
                ? `القسم ${idx + 1}`
                : `Section ${idx + 1}`,
            body: hasHeadingLine ? lines.slice(1).join('\n').trim() : p,
          };
        }),
        faqItems: [],
        creditsDeducted: deducted,
        remainingCredits: remaining,
      };
    }
  }

  return {
    ...buildFallbackKnowledgeDraft({
      topic: cleanTopic,
      resourceType,
      audience,
      tone,
      language,
    }),
    creditsDeducted: deducted,
    remainingCredits: remaining,
  };
}
