import React, { useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { deleteObject, ref } from 'firebase/storage';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRightLeft,
  BarChart3,
  BookOpen,
  Briefcase,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Copy,
  CopyPlus,
  Download,
  ExternalLink,
  Eye,
  FileCheck2,
  FileText,
  Filter,
  FolderKanban,
  Globe2,
  HelpCircle,
  Image as ImageIcon,
  Layers3,
  LoaderCircle,
  Lock,
  Monitor,
  Palette,
  PanelTop,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  UploadCloud,
  Users,
} from 'lucide-react';
import { backendError, callBackend, db, primaryDb, storage } from '../../backend/firebase';
import { decodeFirestoreValue } from '../../backend/firestoreCodec';
import { switchToUser } from '../../backend/impersonation';
import {
  buildBusinessAssetPreviewUrl,
  buildShareableMediaAssetLink,
  copyTextToClipboardReliable,
  deleteAdminBusinessAsset,
  downloadBusinessAssetFile,
  duplicateAdminBusinessAsset,
  exportTableRowsToJson,
  formatBusinessAssetTimestamp,
  formatKnowledgeResourcePlainText,
  renameAdminBusinessAsset,
  updateAdminBusinessAssetStatus,
  useSharedAdminBusinessAssets,
  type AdminBusinessAssetRecord,
  type BrandMediaSubtype,
  type BrandMediaVisibilityScope,
  type DigitalAssetStatus,
  type KnowledgeResourceType,
} from '../../backend/adminBusinessAssets';
import { EmbeddedAssetFileViewer } from '../../components/business-assets/EmbeddedAssetFileViewer';
import '../template-preview-page.css';
import { AGENCY_LANDING_PREFIX } from '../agency-landing-asset';
import { assetSubtype } from './live-model';
import { LiveDialog } from './AdminLiveUI';
import { AdminTemplateExportModal, type ExportFlowMode } from './AdminTemplateExportModal';
import { BrandMediaUploadModal } from './BrandMediaUploadModal';
import {
  BAActionsMenu,
  BAAssetExportDialog,
  BADeleteConfirmDialog,
  BADuplicateAssetDialog,
  BARenameAssetDialog,
  BATableExportButton,
  type DeleteConfirmTarget,
} from './BAActionDialogs';
import { BACollapsibleFilterBar, BASelect } from './BASelect';
import { formatPaginationRange, useBAText } from './businessAssetsI18n';
import { matchesLocalizedSearch } from '../../utils/arabicSearch';
import { showToast } from '../../utils/toast';
import type { RootState } from '../../store';
import type { Invite } from '../onboarding/onboarding-store';
import './business-assets.css';

export type BrandResourceCategory = 'Brand asset' | 'Media kit' | 'Knowledge resource';

export interface SharedBrandAsset {
  id: string;
  workspaceId: string;
  name: string;
  category: BrandResourceCategory | string;
  url: string;
  path?: string;
  createdAt?: string;
  createdBy?: string;
}

export interface WorkspaceDigitalAsset {
  id: string;
  workspaceId: string;
  name: string;
  subtype: 'Landing Page' | 'Websites' | 'Funnels' | 'Forms';
  isRootLanding: boolean;
  status: string;
  image: string;
  description: string;
  domain: string;
  pagesCount: number;
  updated: string;
  raw: Record<string, any>;
}

interface WorkspaceDirectoryEntry {
  workspaceId: string;
  name: string;
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  accountType: 'agency' | 'team' | 'admin';
  userRecord?: Invite;
}

interface WorkspaceMetadata {
  accountType?: 'agency';
  ownerId?: string;
  ownerUid?: string;
  ownerName?: string;
  name?: string;
  agencyLandingSeeded?: boolean;
}

type PrimaryTab = 'admin' | 'agency';
type AdminSubTab = 'websites_funnels' | 'forms' | 'brand_media' | 'knowledge';

function isImageUrl(url?: string, path?: string, format?: string): boolean {
  if (!url) return false;
  if (format && ['SVG', 'PNG', 'WEBP', 'JPG', 'GIF'].includes(format.toUpperCase())) return true;
  const target = `${url} ${path ?? ''}`.toLowerCase();
  return (
    /\.(png|jpe?g|webp|svg|gif|avif)(\?|#|$)/i.test(target) ||
    target.startsWith('data:image/') ||
    (target.includes('firebasestorage.googleapis.com') &&
      !/\.(pdf|txt)(\?|#|$)/i.test(target) &&
      format !== 'PDF')
  );
}

function getInitials(label: string): string {
  const clean = (label || 'WS').trim();
  const parts = clean.split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

function useDebouncedValue<T>(value: T, delayMs = 180): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

/** Universal Pagination Footer with custom BASelect n-rows selector and natural RTL/LTR reading order & arrows */
function BAPaginationBar({
  page,
  totalItems,
  pageSize,
  pageSizeOptions = [5, 10, 20, 50],
  onPageChange,
  onPageSizeChange,
}: {
  page: number;
  totalItems: number;
  pageSize: number;
  pageSizeOptions?: number[];
  onPageChange: (next: number) => void;
  onPageSizeChange: (size: number) => void;
}) {
  const { ar, dir, uiLang, t, tr } = useBAText();
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const end = Math.min(totalItems, safePage * pageSize);

  const FirstIcon = ar ? ChevronsRight : ChevronsLeft;
  const PrevIcon = ar ? ChevronRight : ChevronLeft;
  const NextIcon = ar ? ChevronLeft : ChevronRight;
  const LastIcon = ar ? ChevronsLeft : ChevronsRight;

  const pageNumbers = useMemo(() => {
    const pages: number[] = [];
    const windowStart = Math.max(1, safePage - 2);
    const windowEnd = Math.min(totalPages, windowStart + 4);
    for (let i = Math.max(1, windowEnd - 4); i <= windowEnd; i++) {
      pages.push(i);
    }
    return pages;
  }, [safePage, totalPages]);

  const rowOptions = useMemo(
    () => pageSizeOptions.map(opt => ({ value: String(opt), label: String(opt) })),
    [pageSizeOptions],
  );

  return (
    <footer className="ba-pagination-bar" dir={dir}>
      <span className="ba-pagination-summary">
        {formatPaginationRange(start, end, totalItems, uiLang)}
      </span>

      <div className="ba-pagination-pages" role="navigation" aria-label="Pagination">
        <button
          type="button"
          className="ba-page-arrow"
          disabled={safePage <= 1}
          onClick={() => onPageChange(1)}
          aria-label={tr('First page', 'الصفحة الأولى')}
          title={tr('First page', 'الصفحة الأولى')}
        >
          <FirstIcon size={14} className="ba-no-rtl-flip" />
        </button>

        <button
          type="button"
          className="ba-page-arrow"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          aria-label={tr('Previous page', 'الصفحة السابقة')}
          title={tr('Previous page', 'الصفحة السابقة')}
        >
          <PrevIcon size={15} className="ba-no-rtl-flip" />
        </button>

        {pageNumbers.map(num => (
          <button
            key={num}
            type="button"
            className={`ba-page-num ${num === safePage ? 'is-active' : ''}`}
            aria-current={num === safePage ? 'page' : undefined}
            onClick={() => onPageChange(num)}
          >
            {num}
          </button>
        ))}

        <button
          type="button"
          className="ba-page-arrow"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
          aria-label={tr('Next page', 'الصفحة التالية')}
          title={tr('Next page', 'الصفحة التالية')}
        >
          <NextIcon size={15} className="ba-no-rtl-flip" />
        </button>

        <button
          type="button"
          className="ba-page-arrow"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(totalPages)}
          aria-label={tr('Last page', 'الصفحة الأخيرة')}
          title={tr('Last page', 'الصفحة الأخيرة')}
        >
          <LastIcon size={14} className="ba-no-rtl-flip" />
        </button>
      </div>

      <div className="ba-rows-selector">
        <span>{t('rowsPerPage')}</span>
        <BASelect
          size="sm"
          value={String(pageSize)}
          ariaLabel={t('rowsPerPage')}
          options={rowOptions}
          onChange={val => {
            onPageSizeChange(Number(val));
            onPageChange(1);
          }}
        />
      </div>
    </footer>
  );
}

export function BusinessAssets({ tenantId }: { tenantId: string }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { ar, dir, uiLang, t, tr } = useBAText();

  const authState = useSelector((s: RootState) => s.auth);
  const isAdminView =
    !authState.impersonation && authState.role === 'ADMIN';
  const activeFirestore = isAdminView ? primaryDb : db;
  const adminUid = authState.user?.id || tenantId;

  // Shared Admin Business Assets from Firebase (`workspaces/{adminUid}/business_assets`)
  const adminAssetsHub = useSharedAdminBusinessAssets(tenantId);

  const requestedTab = searchParams.get('tab');
  const initialPrimary: PrimaryTab = requestedTab === 'agency' ? 'agency' : 'admin';
  const initialSubTab: AdminSubTab =
    requestedTab === 'forms' ||
    requestedTab === 'brand_media' ||
    requestedTab === 'knowledge' ||
    requestedTab === 'websites_funnels'
      ? requestedTab
      : 'websites_funnels';

  // Primary Tab & Sub-Tab State (synced with `?tab=` query param)
  const [primaryTab, setPrimaryTab] = useState<PrimaryTab>(initialPrimary);
  const [adminSubTab, setAdminSubTab] = useState<AdminSubTab>(initialSubTab);

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam === 'agency') {
      setPrimaryTab('agency');
    } else if (
      tabParam === 'websites_funnels' ||
      tabParam === 'forms' ||
      tabParam === 'brand_media' ||
      tabParam === 'knowledge'
    ) {
      setPrimaryTab('admin');
      setAdminSubTab(tabParam);
    }
  }, [searchParams]);

  const selectPrimaryTab = (next: PrimaryTab) => {
    setPrimaryTab(next);
    setSearchParams(
      prev => {
        const copy = new URLSearchParams(prev);
        copy.set('tab', next === 'agency' ? 'agency' : adminSubTab);
        return copy;
      },
      { replace: true },
    );
  };

  const selectAdminSubTab = (next: AdminSubTab) => {
    setPrimaryTab('admin');
    setAdminSubTab(next);
    setSearchParams(
      prev => {
        const copy = new URLSearchParams(prev);
        copy.set('tab', next);
        return copy;
      },
      { replace: true },
    );
  };

  // Modals, Action Dialogs & Lightboxes
  const [exportModalMode, setExportModalMode] = useState<ExportFlowMode | null>(null);
  const [mediaModalOpen, setMediaModalOpen] = useState(false);
  const [editingMedia, setEditingMedia] = useState<AdminBusinessAssetRecord | null>(null);
  const [mediaLightbox, setMediaLightbox] = useState<AdminBusinessAssetRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteConfirmTarget | null>(null);
  const [duplicateTarget, setDuplicateTarget] = useState<AdminBusinessAssetRecord | null>(null);
  const [exportAssetTarget, setExportAssetTarget] = useState<AdminBusinessAssetRecord | null>(null);
  const [renameTarget, setRenameTarget] = useState<AdminBusinessAssetRecord | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const handleShareMediaAsset = async (item: AdminBusinessAssetRecord) => {
    const shareUrl = buildShareableMediaAssetLink(item, adminUid, uiLang);
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      window.matchMedia?.('(pointer: coarse)').matches
    ) {
      try {
        await navigator.share({
          title: item.name,
          url: shareUrl,
        });
        return;
      } catch {
        /* fall back to clipboard copy */
      }
    }
    const ok = await copyTextToClipboardReliable(shareUrl);
    if (ok) {
      showToast.success(
        tr(
          'Shareable asset link copied to clipboard!',
          'تم نسخ رابط مشاركة الملف بنجاح!',
          'Deelbare link gekopieerd!',
          'Freigabelink in die Zwischenablage kopiert!',
        ),
      );
    } else {
      showToast.error(
        tr('Could not copy link automatically.', 'تعذّر نسخ الرابط تلقائياً.'),
      );
    }
  };

  const handleDownloadMediaAsset = async (item: AdminBusinessAssetRecord) => {
    if (downloadingId === item.id) return;
    setDownloadingId(item.id);
    try {
      const savedName = await downloadBusinessAssetFile(item);
      showToast.success(
        tr(
          `Downloaded "${savedName}"`,
          `تم تحميل "${savedName}" بنجاح!`,
          `"${savedName}" gedownload`,
          `"${savedName}" heruntergeladen`,
        ),
      );
    } catch (err) {
      showToast.error(backendError(err));
    } finally {
      setDownloadingId(null);
    }
  };

  // =========================================================================
  // SUB-TAB 1: Websites & Funnels Controls + Pagination
  // =========================================================================
  const [wfSearch, setWfSearch] = useState('');
  const debouncedWfSearch = useDebouncedValue(wfSearch);
  const [wfSource, setWfSource] = useState('all');
  const [wfType, setWfType] = useState<'all' | 'website' | 'funnel' | 'landing'>('all');
  const [wfStatus, setWfStatus] = useState<'all' | DigitalAssetStatus>('all');
  const [wfPage, setWfPage] = useState(1);
  const [wfRows, setWfRows] = useState(10);

  // =========================================================================
  // SUB-TAB 2: Forms Controls + Pagination + Real Leads Count
  // =========================================================================
  const [fmSearch, setFmSearch] = useState('');
  const debouncedFmSearch = useDebouncedValue(fmSearch);
  const [fmSource, setFmSource] = useState('all');
  const [fmStatus, setFmStatus] = useState<'all' | DigitalAssetStatus>('all');
  const [fmPage, setFmPage] = useState(1);
  const [fmRows, setFmRows] = useState(10);
  const [realLeadsCount, setRealLeadsCount] = useState(0);

  // =========================================================================
  // SUB-TAB 3: Brand Identity & Media Controls + Pagination
  // =========================================================================
  const [mdSearch, setMdSearch] = useState('');
  const debouncedMdSearch = useDebouncedValue(mdSearch);
  const [mdType, setMdType] = useState<'all' | BrandMediaSubtype>('all');
  const [mdScope, setMdScope] = useState<'all' | BrandMediaVisibilityScope>('all');
  const [mdTag, setMdTag] = useState('all');
  const [mdPage, setMdPage] = useState(1);
  const [mdRows, setMdRows] = useState(9);

  // =========================================================================
  // SUB-TAB 4: Knowledge Resources Controls + Pagination
  // =========================================================================
  const [knSearch, setKnSearch] = useState('');
  const debouncedKnSearch = useDebouncedValue(knSearch);
  const [knType, setKnType] = useState<'all' | KnowledgeResourceType>('all');
  const [knStatus, setKnStatus] = useState<'all' | 'Published' | 'Draft'>('all');
  const [knPage, setKnPage] = useState(1);
  const [knRows, setKnRows] = useState(10);

  // =========================================================================
  // PRIMARY TAB 2: Agency User Directory & Assets State + Controls + Pagination
  // =========================================================================
  const [tenantsMap, setTenantsMap] = useState<Record<string, WorkspaceMetadata>>({});
  const [usersMap, setUsersMap] = useState<Record<string, Invite>>({});
  const [agencySharedMap, setAgencySharedMap] = useState<Record<string, SharedBrandAsset[]>>({});
  const [agencyDigitalMap, setAgencyDigitalMap] = useState<Record<string, WorkspaceDigitalAsset[]>>({});
  const [agencyLoading, setAgencyLoading] = useState(true);
  const [switchingWorkspaceId, setSwitchingWorkspaceId] = useState<string | null>(null);
  const [agSearch, setAgSearch] = useState('');
  const debouncedAgSearch = useDebouncedValue(agSearch);
  const [agWorkspaceId, setAgWorkspaceId] = useState('');
  const [agType, setAgType] = useState<'all' | 'Landing Page' | 'Websites' | 'Funnels' | 'Forms' | 'Files'>('all');
  const [agStatus, setAgStatus] = useState<'all' | 'published' | 'draft'>('all');
  const [agPage, setAgPage] = useState(1);
  const [agRows, setAgRows] = useState(10);
  const [agencyResourcePreview, setAgencyResourcePreview] = useState<SharedBrandAsset | null>(null);

  // Real-time listeners for Admin's owned Agency User workspaces & real leads count
  useEffect(() => {
    setAgencyLoading(true);
    setTenantsMap({});
    setUsersMap({});
    setAgencySharedMap({});
    setAgencyDigitalMap({});

    if (!adminUid) {
      setAgencyLoading(false);
      return;
    }

    // Listen to real leads count in Admin workspace for Forms KPI card
    const unsubAdminLeads = onSnapshot(
      collection(activeFirestore, 'tenants', tenantId, 'leads'),
      snap => setRealLeadsCount(snap.size),
      () => {},
    );

    const perTenantUnsubs = new Map<string, () => void>();
    const preparing = new Set<string>();

    const attachWorkspaceListeners = (wid: string) => {
      if (!wid || perTenantUnsubs.has(wid)) return;
      const unsubBiz = onSnapshot(
        collection(activeFirestore, 'tenants', wid, 'businessAssets'),
        snap => {
          setAgencySharedMap(prev => ({
            ...prev,
            [wid]: snap.docs.map(d => ({
              id: d.id,
              workspaceId: wid,
              name: String(d.data().name ?? d.id),
              category: String(d.data().category ?? 'Brand asset'),
              url: String(d.data().url ?? ''),
              path: d.data().path,
              createdAt: formatBusinessAssetTimestamp(d.data().createdAt, uiLang),
              createdBy: d.data().createdBy,
            })),
          }));
        },
        () => {},
      );

      const unsubDig = onSnapshot(
        collection(activeFirestore, 'tenants', wid, 'assets'),
        snap => {
          setAgencyDigitalMap(prev => ({
            ...prev,
            [wid]: snap.docs.map(d => {
              const data = decodeFirestoreValue(d.data()) as Record<string, any>;
              const isRootLanding = d.id.startsWith(AGENCY_LANDING_PREFIX);
              const baseSubtype = assetSubtype(data);
              return {
                id: d.id,
                workspaceId: wid,
                name: String(data.name || d.id),
                subtype: isRootLanding ? 'Landing Page' : baseSubtype,
                isRootLanding,
                status: String(data.document?.funnel?.status ?? data.status ?? 'Draft'),
                image: String(data.image || '/dashboard/hero-landscape.png'),
                description: String(data.description || ''),
                domain: String(data.publishedUrl || data.domain || ''),
                pagesCount: Array.isArray(data.document?.pages) ? data.document.pages.length : 1,
                updated: formatBusinessAssetTimestamp(data.updated || data.createdAt, uiLang),
                raw: data,
              };
            }),
          }));
        },
        () => {},
      );

      perTenantUnsubs.set(wid, () => {
        unsubBiz();
        unsubDig();
      });
    };

    const isOwnedRecord = (data: Record<string, any> | undefined) => {
      if (!data) return false;
      const owner =
        data.supportParentId ||
        data.billingOwnerId ||
        data.createdBy ||
        data.ownerId ||
        data.ownerUid ||
        '';
      return owner === adminUid;
    };

    const userFields = ['supportParentId', 'billingOwnerId', 'createdBy', 'ownerId'] as const;
    const userBuckets = new Map<string, Map<string, Record<string, any>>>();
    const tenantFields = ['ownerId', 'ownerUid', 'billingOwnerId', 'supportParentId'] as const;
    const tenantBuckets = new Map<string, Map<string, WorkspaceMetadata>>();
    const directTenantDocs = new Map<string, WorkspaceMetadata>();
    const directTenantUnsubs = new Map<string, () => void>();
    let pendingCount = userFields.length + tenantFields.length;

    const syncScopedDirectory = () => {
      const mergedUsers: Record<string, Invite> = {};
      const ownedWorkspaceIds = new Set<string>();

      for (const bucket of userBuckets.values()) {
        for (const [uidKey, data] of bucket.entries()) {
          if (uidKey === adminUid || data.activatedUid || data.deletedAt) continue;
          if (data.role && data.role !== 'USER') continue;
          if (!isOwnedRecord(data)) continue;
          const invite = { ...data, id: uidKey } as Invite;
          mergedUsers[uidKey] = invite;
          const subTid = invite.tenantId || `workspace-${uidKey}`;
          ownedWorkspaceIds.add(subTid);
        }
      }
      setUsersMap(mergedUsers);

      for (const wid of ownedWorkspaceIds) {
        if (directTenantUnsubs.has(wid)) continue;
        directTenantUnsubs.set(
          wid,
          onSnapshot(
            doc(activeFirestore, 'tenants', wid),
            snap => {
              if (snap.exists()) {
                directTenantDocs.set(wid, snap.data() as WorkspaceMetadata);
                syncScopedDirectory();
              }
            },
            () => {},
          ),
        );
      }

      const mergedTenants: Record<string, WorkspaceMetadata> = {};
      for (const [wid, tData] of directTenantDocs.entries()) {
        if (ownedWorkspaceIds.has(wid) || isOwnedRecord(tData as Record<string, any>)) {
          mergedTenants[wid] = tData;
        }
      }
      for (const bucket of tenantBuckets.values()) {
        for (const [wid, tData] of bucket.entries()) {
          if (wid === 'platform' || wid === tenantId) continue;
          if (ownedWorkspaceIds.has(wid) || isOwnedRecord(tData as Record<string, any>)) {
            mergedTenants[wid] = tData;
            ownedWorkspaceIds.add(wid);
          }
        }
      }

      for (const wid of ownedWorkspaceIds) {
        attachWorkspaceListeners(wid);
        const data = mergedTenants[wid];
        if (
          data?.accountType === 'agency' &&
          !data.agencyLandingSeeded &&
          data.ownerId &&
          !preparing.has(wid)
        ) {
          preparing.add(wid);
          void callBackend('prepareAgencyWorkspace', {
            id: data.ownerId,
            language: ar ? 'ar' : 'en',
          }).catch(() => {});
        }
      }

      for (const [wid, unsub] of perTenantUnsubs.entries()) {
        if (!ownedWorkspaceIds.has(wid)) {
          unsub();
          perTenantUnsubs.delete(wid);
        }
      }

      setTenantsMap(mergedTenants);
      if (pendingCount <= 0) setAgencyLoading(false);
    };

    const unsubs: Array<() => void> = [];
    for (const field of userFields) {
      unsubs.push(
        onSnapshot(
          query(collection(activeFirestore, 'users'), where(field, '==', adminUid)),
          snap => {
            const map = new Map<string, Record<string, any>>();
            snap.docs.forEach(d => map.set(d.id, d.data()));
            userBuckets.set(field, map);
            pendingCount = Math.max(0, pendingCount - 1);
            syncScopedDirectory();
          },
          () => {
            pendingCount = Math.max(0, pendingCount - 1);
            syncScopedDirectory();
          },
        ),
      );
    }

    for (const field of tenantFields) {
      unsubs.push(
        onSnapshot(
          query(collection(activeFirestore, 'tenants'), where(field, '==', adminUid)),
          snap => {
            const map = new Map<string, WorkspaceMetadata>();
            snap.docs.forEach(d => map.set(d.id, d.data() as WorkspaceMetadata));
            tenantBuckets.set(field, map);
            pendingCount = Math.max(0, pendingCount - 1);
            syncScopedDirectory();
          },
          () => {
            pendingCount = Math.max(0, pendingCount - 1);
            syncScopedDirectory();
          },
        ),
      );
    }

    syncScopedDirectory();

    return () => {
      unsubAdminLeads();
      unsubs.forEach(fn => fn());
      directTenantUnsubs.forEach(fn => fn());
      directTenantUnsubs.clear();
      perTenantUnsubs.forEach(fn => fn());
      perTenantUnsubs.clear();
    };
  }, [adminUid, tenantId, activeFirestore, ar, uiLang]);

  const agencyWorkspaces = useMemo<WorkspaceDirectoryEntry[]>(() => {
    const entries = new Map<string, WorkspaceDirectoryEntry>();

    Object.entries(tenantsMap).forEach(([wid, tData]) => {
      const ownerId = String(tData.ownerId || tData.ownerUid || '');
      const ownerUser = usersMap[ownerId];
      const isAgency = tData.accountType === 'agency' || ownerUser?.accountType === 'agency';
      if (!isAgency) return;
      entries.set(wid, {
        workspaceId: wid,
        name: String(
          tData.name || (ownerUser?.name ? `${ownerUser.name}'s workspace` : wid),
        ),
        ownerId,
        ownerName: String(ownerUser?.name || tData.ownerName || wid),
        ownerEmail: String(ownerUser?.email || ''),
        accountType: 'agency',
        userRecord: ownerUser,
      });
    });

    Object.values(usersMap).forEach(u => {
      if (u.accountType !== 'agency') return;
      const wid = u.tenantId || `workspace-${u.id}`;
      const existing = entries.get(wid);
      entries.set(wid, {
        workspaceId: wid,
        name: existing?.name || `${u.name || u.email.split('@')[0]}'s workspace`,
        ownerId: u.id,
        ownerName: u.name || u.email.split('@')[0],
        ownerEmail: u.email,
        accountType: 'agency',
        userRecord: u,
      });
    });

    return [...entries.values()].sort((a, b) => a.ownerName.localeCompare(b.ownerName));
  }, [tenantsMap, usersMap]);

  // =========================================================================
  // MEMOIZED FILTERED + PAGINATED DATA FOR ALL 4 SUB-TABS & AGENCY TAB
  // =========================================================================

  // 1) Websites & Funnels
  const wfWorkspaces = useMemo(
    () =>
      Array.from(
        new Set(
          adminAssetsHub.websitesAndFunnels
            .map(i => i.workspaceLabel)
            .filter((v): v is string => Boolean(v)),
        ),
      ),
    [adminAssetsHub.websitesAndFunnels],
  );

  const filteredWf = useMemo(() => {
    return adminAssetsHub.websitesAndFunnels.filter(item => {
      if (wfSource !== 'all' && item.workspaceLabel !== wfSource) return false;
      if (wfType !== 'all' && item.kind !== wfType) return false;
      if (wfStatus !== 'all' && item.status !== wfStatus) return false;
      if (debouncedWfSearch) {
        return matchesLocalizedSearch(debouncedWfSearch, [
          item.name,
          item.title_ar || '',
          item.domain || '',
          item.workspaceLabel || '',
          item.industry || '',
        ]);
      }
      return true;
    });
  }, [adminAssetsHub.websitesAndFunnels, wfSource, wfType, wfStatus, debouncedWfSearch]);

  const pagedWf = useMemo(() => {
    const safePage = Math.min(Math.max(1, wfPage), Math.max(1, Math.ceil(filteredWf.length / wfRows)));
    return filteredWf.slice((safePage - 1) * wfRows, safePage * wfRows);
  }, [filteredWf, wfPage, wfRows]);

  const wfHasFilters =
    Boolean(wfSearch.trim()) || wfSource !== 'all' || wfType !== 'all' || wfStatus !== 'all';

  // 2) Forms
  const fmWorkspaces = useMemo(
    () =>
      Array.from(
        new Set(
          adminAssetsHub.forms
            .map(i => i.workspaceLabel)
            .filter((v): v is string => Boolean(v)),
        ),
      ),
    [adminAssetsHub.forms],
  );

  const filteredFm = useMemo(() => {
    return adminAssetsHub.forms.filter(item => {
      if (fmSource !== 'all' && item.workspaceLabel !== fmSource) return false;
      if (fmStatus !== 'all' && item.status !== fmStatus) return false;
      if (debouncedFmSearch) {
        return matchesLocalizedSearch(debouncedFmSearch, [
          item.name,
          item.title_ar || '',
          item.workspaceLabel || '',
          item.description || '',
        ]);
      }
      return true;
    });
  }, [adminAssetsHub.forms, fmSource, fmStatus, debouncedFmSearch]);

  const pagedFm = useMemo(() => {
    const safePage = Math.min(Math.max(1, fmPage), Math.max(1, Math.ceil(filteredFm.length / fmRows)));
    return filteredFm.slice((safePage - 1) * fmRows, safePage * fmRows);
  }, [filteredFm, fmPage, fmRows]);

  const fmHasFilters =
    Boolean(fmSearch.trim()) || fmSource !== 'all' || fmStatus !== 'all';

  const activeFormsCount = useMemo(
    () => adminAssetsHub.forms.filter(f => f.status === 'Active').length,
    [adminAssetsHub.forms],
  );
  const formsReadinessPct = useMemo(() => {
    if (!adminAssetsHub.forms.length) return '0%';
    return `${Math.round((activeFormsCount / adminAssetsHub.forms.length) * 1000) / 10}%`;
  }, [adminAssetsHub.forms.length, activeFormsCount]);

  // 3) Brand Identity & Media Storage
  const mdTags = useMemo(
    () =>
      Array.from(
        new Set(adminAssetsHub.brandMedia.flatMap(i => i.tags || []).filter(Boolean)),
      ),
    [adminAssetsHub.brandMedia],
  );

  const filteredMd = useMemo(() => {
    return adminAssetsHub.brandMedia.filter(item => {
      if (mdType !== 'all' && (item.mediaSubtype || 'logo') !== mdType) return false;
      if (
        mdScope !== 'all' &&
        (item.visibilityScope || 'templates_and_agencies') !== mdScope
      ) {
        return false;
      }
      if (mdTag !== 'all' && !(item.tags || []).includes(mdTag)) return false;
      if (debouncedMdSearch) {
        return matchesLocalizedSearch(debouncedMdSearch, [
          item.name,
          item.altText || '',
          item.categoryLabel || '',
          item.description || '',
          item.fileFormat || '',
          ...(item.tags || []),
          ...(item.paletteColors || []),
        ]);
      }
      return true;
    });
  }, [adminAssetsHub.brandMedia, mdType, mdScope, mdTag, debouncedMdSearch]);

  const pagedMd = useMemo(() => {
    const safePage = Math.min(Math.max(1, mdPage), Math.max(1, Math.ceil(filteredMd.length / mdRows)));
    return filteredMd.slice((safePage - 1) * mdRows, safePage * mdRows);
  }, [filteredMd, mdPage, mdRows]);

  const mdHasFilters =
    Boolean(mdSearch.trim()) || mdType !== 'all' || mdScope !== 'all' || mdTag !== 'all';

  // 4) Knowledge Resources
  const filteredKn = useMemo(() => {
    return adminAssetsHub.knowledgeResources.filter(item => {
      if (knType !== 'all' && (item.resourceType || 'guide') !== knType) return false;
      if (knStatus !== 'all' && item.status !== knStatus) return false;
      if (debouncedKnSearch) {
        return matchesLocalizedSearch(debouncedKnSearch, [
          item.name,
          item.description || '',
          item.workspaceLabel || '',
          ...(item.sections || []).map(s => `${s.heading} ${s.body}`),
        ]);
      }
      return true;
    });
  }, [adminAssetsHub.knowledgeResources, knType, knStatus, debouncedKnSearch]);

  const pagedKn = useMemo(() => {
    const safePage = Math.min(Math.max(1, knPage), Math.max(1, Math.ceil(filteredKn.length / knRows)));
    return filteredKn.slice((safePage - 1) * knRows, safePage * knRows);
  }, [filteredKn, knPage, knRows]);

  const knHasFilters =
    Boolean(knSearch.trim()) || knType !== 'all' || knStatus !== 'all';

  // 5) Agency User Unified Explorer Rows
  type UnifiedAgencyAssetItem =
    | { kind: 'digital'; digital: WorkspaceDigitalAsset; ws: WorkspaceDirectoryEntry }
    | { kind: 'shared'; shared: SharedBrandAsset; ws: WorkspaceDirectoryEntry };

  const allAgencyItems = useMemo<UnifiedAgencyAssetItem[]>(() => {
    const rows: UnifiedAgencyAssetItem[] = [];
    for (const ws of agencyWorkspaces) {
      if (agWorkspaceId && ws.workspaceId !== agWorkspaceId) continue;
      const digs = agencyDigitalMap[ws.workspaceId] || [];
      for (const dig of digs) {
        rows.push({ kind: 'digital', digital: dig, ws });
      }
      const shrs = agencySharedMap[ws.workspaceId] || [];
      for (const shr of shrs) {
        rows.push({ kind: 'shared', shared: shr, ws });
      }
    }
    return rows;
  }, [agencyWorkspaces, agWorkspaceId, agencyDigitalMap, agencySharedMap]);

  const filteredAgencyItems = useMemo(() => {
    return allAgencyItems.filter(entry => {
      if (agType !== 'all') {
        if (agType === 'Files' && entry.kind !== 'shared') return false;
        if (agType !== 'Files' && (entry.kind !== 'digital' || entry.digital.subtype !== agType)) {
          return false;
        }
      }
      if (agStatus !== 'all') {
        const isPub =
          entry.kind === 'shared'
            ? true
            : /^(published|active|live)$/i.test(entry.digital.status);
        if (agStatus === 'published' && !isPub) return false;
        if (agStatus === 'draft' && isPub) return false;
      }
      if (debouncedAgSearch) {
        const name = entry.kind === 'digital' ? entry.digital.name : entry.shared.name;
        const desc =
          entry.kind === 'digital' ? entry.digital.description : entry.shared.category;
        return matchesLocalizedSearch(debouncedAgSearch, [
          name,
          desc,
          entry.ws.ownerName,
          entry.ws.ownerEmail,
          entry.ws.name,
        ]);
      }
      return true;
    });
  }, [allAgencyItems, agType, agStatus, debouncedAgSearch]);

  const pagedAgencyItems = useMemo(() => {
    const safePage = Math.min(
      Math.max(1, agPage),
      Math.max(1, Math.ceil(filteredAgencyItems.length / agRows)),
    );
    return filteredAgencyItems.slice((safePage - 1) * agRows, safePage * agRows);
  }, [filteredAgencyItems, agPage, agRows]);

  const agHasFilters =
    Boolean(agSearch.trim()) ||
    Boolean(agWorkspaceId) ||
    agType !== 'all' ||
    agStatus !== 'all';

  // =========================================================================
  // ACTIONS & HANDLERS
  // =========================================================================
  const handleStatusChange = async (
    record: AdminBusinessAssetRecord,
    nextStatus: DigitalAssetStatus | 'Published' | 'Draft',
  ) => {
    setBusyId(record.id);
    try {
      await updateAdminBusinessAssetStatus(record.adminUid, record.id, nextStatus);
      showToast.success(
        tr('Status updated.', 'تم تحديث الحالة بنجاح.', 'Status bijgewerkt.', 'Status aktualisiert.'),
      );
    } catch (err) {
      showToast.error(backendError(err));
    } finally {
      setBusyId(null);
    }
  };

  const assetKindLabel = (kind: AdminBusinessAssetRecord['kind']) => {
    switch (kind) {
      case 'website':
        return t('typeWebsite');
      case 'funnel':
        return t('typeFunnel');
      case 'landing':
        return t('typeLanding');
      case 'form':
        return t('typeForm');
      case 'media':
        return t('subTabBrandMedia');
      case 'knowledge':
        return t('subTabKnowledge');
      default:
        return t('colAsset');
    }
  };

  const requestDeleteAdminAsset = (record: AdminBusinessAssetRecord) => {
    const displayTitle = ar && record.title_ar ? record.title_ar : record.name;
    setDeleteTarget({
      id: record.id,
      title: displayTitle,
      typeLabel: assetKindLabel(record.kind),
      subtitle:
        record.domain ||
        record.fileFormat ||
        record.workspaceLabel ||
        undefined,
      onConfirm: async () => {
        setBusyId(record.id);
        try {
          await deleteAdminBusinessAsset(record, adminUid);
          showToast.success(
            tr(
              `"${displayTitle}" deleted permanently.`,
              `تم حذف "${displayTitle}" نهائياً بنجاح.`,
              `"${displayTitle}" verwijderd.`,
              `"${displayTitle}" dauerhaft gelöscht.`,
            ),
          );
        } finally {
          setBusyId(null);
        }
      },
    });
  };

  const handleConfirmDuplicate = async (
    record: AdminBusinessAssetRecord,
    customTitle: string,
  ) => {
    setBusyId(record.id);
    try {
      await duplicateAdminBusinessAsset({
        adminUid,
        record,
        customName: customTitle,
        arabic: ar,
      });
      showToast.success(
        tr(
          `Created duplicate "${customTitle}"!`,
          `تم إنشاء نسخة "${customTitle}" في أصول الأعمال بنجاح!`,
        ),
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmRename = async (
    record: AdminBusinessAssetRecord,
    newTitle: string,
    wsLabel: string,
  ) => {
    setBusyId(record.id);
    try {
      await renameAdminBusinessAsset(
        record.adminUid || adminUid,
        record.id,
        newTitle,
        wsLabel,
      );
      showToast.success(
        tr('Asset updated.', 'تم تحديث بيانات الأصل بنجاح.'),
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleSwitchToAgencyWorkspace = async (
    ws: WorkspaceDirectoryEntry,
    targetPath = '/dashboard/websites',
  ) => {
    if (!ws.userRecord) return;
    setSwitchingWorkspaceId(ws.workspaceId);
    try {
      await switchToUser(ws.userRecord.id, ws.userRecord.tenantId, ws.userRecord);
      showToast.success(
        tr(`Switched to ${ws.ownerName}`, `تم التبديل إلى ${ws.ownerName}`),
      );
      navigate(targetPath);
    } catch (err) {
      showToast.error(backendError(err));
    } finally {
      setSwitchingWorkspaceId(null);
    }
  };

  const requestRemoveAgencyDigital = (
    item: WorkspaceDigitalAsset,
    ownerName: string,
  ) => {
    setDeleteTarget({
      id: item.id,
      title: item.name,
      typeLabel: item.subtype,
      subtitle: ownerName,
      onConfirm: async () => {
        setBusyId(item.id);
        try {
          await deleteDoc(
            doc(activeFirestore, 'tenants', item.workspaceId, 'assets', item.id),
          );
          showToast.success(
            tr('Removed from Agency workspace.', 'تم حذف الأصل من مساحة الوكالة.'),
          );
        } finally {
          setBusyId(null);
        }
      },
    });
  };

  const requestRemoveAgencyShared = (
    item: SharedBrandAsset,
    ownerName: string,
  ) => {
    setDeleteTarget({
      id: item.id,
      title: item.name,
      typeLabel: item.category,
      subtitle: ownerName,
      onConfirm: async () => {
        setBusyId(item.id);
        try {
          if (item.path) {
            await deleteObject(ref(storage, item.path)).catch(() => {});
          }
          await deleteDoc(
            doc(
              activeFirestore,
              'tenants',
              item.workspaceId,
              'businessAssets',
              item.id,
            ),
          );
          showToast.success(tr('File removed.', 'تم حذف الملف بنجاح.'));
        } finally {
          setBusyId(null);
        }
      },
    });
  };

  const getAdminAssetPreviewHref = (record: AdminBusinessAssetRecord) =>
    `/admin-preview?businessAsset=${encodeURIComponent(record.id)}&admin=${encodeURIComponent(record.adminUid || adminUid)}&lang=${ar ? 'ar' : 'en'}`;

  const getAgencyAssetPreviewHref = (item: WorkspaceDigitalAsset) =>
    `/admin-preview?tenant=${encodeURIComponent(item.workspaceId)}&asset=${encodeURIComponent(item.id)}&lang=${ar ? 'ar' : 'en'}`;

  // Dynamic Header Copy & Badge Count matching assets1-4.jpeg
  const activeHeaderCount =
    primaryTab === 'agency'
      ? agencyWorkspaces.length
      : adminAssetsHub.assets.length;

  const activeSubtitle =
    primaryTab === 'agency'
      ? t('pageSubtitleAgency')
      : adminSubTab === 'websites_funnels'
        ? t('pageSubtitleWebsites')
        : adminSubTab === 'forms'
          ? t('pageSubtitleForms')
          : adminSubTab === 'brand_media'
            ? t('pageSubtitleMedia')
            : t('pageSubtitleKnowledge');

  const renderDigitalStatusPill = (status: string) => {
    const norm = status.toLowerCase();
    if (norm === 'active' || norm === 'published' || norm === 'live') {
      return (
        <span className="ba-status-pill active">
          <i />
          {status === 'Published' ? t('statusPublished') : t('statusActive')}
        </span>
      );
    }
    if (norm === 'paused' || norm === 'stopped') {
      return (
        <span className="ba-status-pill paused">
          <i />
          {t('statusPaused')}
        </span>
      );
    }
    return (
      <span className="ba-status-pill draft">
        <i />
        {t('statusDraft')}
      </span>
    );
  };

  const renderDigitalTypePill = (kind: string) => {
    if (kind === 'funnel' || kind === 'Funnels') {
      return (
        <span className="ba-type-pill funnel">
          <Filter size={13} />
          {t('typeFunnel')}
        </span>
      );
    }
    if (kind === 'landing' || kind === 'Landing Page') {
      return (
        <span className="ba-type-pill landing">
          <PanelTop size={13} />
          {t('typeLanding')}
        </span>
      );
    }
    if (kind === 'form' || kind === 'Forms') {
      return (
        <span className="ba-type-pill form">
          <FileText size={13} />
          {t('typeForm')}
        </span>
      );
    }
    return (
      <span className="ba-type-pill website">
        <Monitor size={13} />
        {t('typeWebsite')}
      </span>
    );
  };

  const renderKnowledgeTypePill = (type?: KnowledgeResourceType) => {
    switch (type) {
      case 'faq':
        return (
          <span className="ba-type-pill knowledge">
            <HelpCircle size={13} />
            {tr('FAQ', 'الأسئلة الشائعة', 'FAQ', 'FAQ')}
          </span>
        );
      case 'getting_started':
        return (
          <span className="ba-type-pill knowledge">
            <BookOpen size={13} />
            {tr('Guide', 'دليل', 'Gids', 'Leitfaden')}
          </span>
        );
      case 'privacy_policy':
        return (
          <span className="ba-type-pill knowledge">
            <ShieldCheck size={13} />
            {tr('Privacy Policy', 'سياسة الخصوصية', 'Privacybeleid', 'Datenschutz')}
          </span>
        );
      case 'terms_of_use':
        return (
          <span className="ba-type-pill knowledge">
            <FileCheck2 size={13} />
            {tr('Terms', 'شروط الاستخدام', 'Voorwaarden', 'AGB')}
          </span>
        );
      case 'best_practices':
        return (
          <span className="ba-type-pill knowledge">
            <Sparkles size={13} />
            {tr('Best Practices', 'أفضل الممارسات', 'Best practices', 'Best Practices')}
          </span>
        );
      default:
        return (
          <span className="ba-type-pill knowledge">
            <FileText size={13} />
            {tr('Article', 'مقالة', 'Artikel', 'Artikel')}
          </span>
        );
    }
  };

  return (
    <div className="ba-hub" dir={dir}>
      {/* Clean Executive Top Header + 2 Well-Proportioned Primary Tabs */}
      <header className="ba-top-header">
        <div className="ba-top-title-block">
          <div className="ba-top-title-row">
            <span className="ba-title-glyph">
              <Layers3 size={22} />
            </span>
            <h1>{t('pageTitle')}</h1>
            <span className="ba-title-count">{activeHeaderCount}</span>
          </div>
          <p>{activeSubtitle}</p>
        </div>

        {/* 2 Primary Views Switcher: مساحة الأدمين | مستخدم وكالة (Agency user) */}
        <div
          className="ba-primary-tabs"
          role="tablist"
          aria-label={tr('Business Assets Views', 'أقسام أصول الأعمال')}
        >
          {(
            [
              {
                id: 'admin' as const,
                label: t('tabAdminSpace'),
                count: adminAssetsHub.assets.length,
                Icon: FolderKanban,
              },
              {
                id: 'agency' as const,
                label: t('tabAgencyUsers'),
                count: agencyWorkspaces.length,
                Icon: Building2,
              },
            ]
          ).map(({ id, label, count, Icon }) => {
            const active = primaryTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`ba-primary-tab ${active ? 'is-active' : ''}`}
                onClick={() => selectPrimaryTab(id)}
              >
                {active && (
                  <motion.span
                    layoutId="baPrimaryTabPill"
                    className="ba-primary-tab-bg"
                    transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                  />
                )}
                <span className="ba-primary-tab-content">
                  <Icon size={16} />
                  <span>{label}</span>
                  <b className="ba-primary-tab-badge">{count}</b>
                </span>
              </button>
            );
          })}
        </div>
      </header>

      {adminAssetsHub.error && (
        <div className="ba-inline-error" role="alert">
          {adminAssetsHub.error}
        </div>
      )}

      {/* =====================================================================
          PRIMARY VIEW 1: مساحة الأدمين (Admin Space) — 4 Sub-Tabs
         ===================================================================== */}
      {primaryTab === 'admin' && (
        <div className="ba-admin-space">
          {/* Sub-Tabs Navigation + Primary CTA Row matching assets1-4.jpeg */}
          <div className="ba-subtabs-header">
            <nav
              className="ba-subtabs-nav"
              role="tablist"
              aria-label={t('tabAdminSpace')}
            >
              {(
                [
                  {
                    id: 'websites_funnels' as const,
                    label: t('subTabWebsitesFunnels'),
                    count: adminAssetsHub.websitesAndFunnels.length,
                  },
                  {
                    id: 'forms' as const,
                    label: t('subTabForms'),
                    count: adminAssetsHub.forms.length,
                  },
                  {
                    id: 'brand_media' as const,
                    label: t('subTabBrandMedia'),
                    count: adminAssetsHub.brandMedia.length,
                  },
                  {
                    id: 'knowledge' as const,
                    label: t('subTabKnowledge'),
                    count: adminAssetsHub.knowledgeResources.length,
                  },
                ]
              ).map((tab, idx) => {
                const active = adminSubTab === tab.id;
                return (
                  <React.Fragment key={tab.id}>
                    {idx > 0 && <span className="ba-subtab-sep" aria-hidden="true" />}
                    <button
                      type="button"
                      role="tab"
                      aria-selected={active}
                      className={`ba-subtab-btn ${active ? 'is-active' : ''}`}
                      onClick={() => selectAdminSubTab(tab.id)}
                    >
                      <span>{tab.label}</span>
                      <small>{tab.count}</small>
                      {active && (
                        <motion.span
                          layoutId="baAdminSubTabUnderline"
                          className="ba-subtab-underline"
                          transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                        />
                      )}
                    </button>
                  </React.Fragment>
                );
              })}
            </nav>

            <div className="ba-subtab-cta">
              {adminSubTab === 'websites_funnels' && (
                <button
                  type="button"
                  className="ba-btn primary"
                  onClick={() => setExportModalMode('website_funnel')}
                >
                  <Plus size={16} />
                  <span>{t('addAsset')}</span>
                </button>
              )}
              {adminSubTab === 'forms' && (
                <button
                  type="button"
                  className="ba-btn primary"
                  onClick={() => setExportModalMode('form')}
                >
                  <Plus size={16} />
                  <span>{t('addForm')}</span>
                </button>
              )}
              {adminSubTab === 'brand_media' && (
                <button
                  type="button"
                  className="ba-btn primary"
                  onClick={() => {
                    setEditingMedia(null);
                    setMediaModalOpen(true);
                  }}
                >
                  <UploadCloud size={16} />
                  <span>{t('uploadFile')}</span>
                </button>
              )}
              {adminSubTab === 'knowledge' && (
                <button
                  type="button"
                  className="ba-btn primary"
                  onClick={() => navigate('/admin/business-assets/knowledge/new')}
                >
                  <Plus size={16} />
                  <span>{t('addResource')}</span>
                </button>
              )}
            </div>
          </div>

          <AnimatePresence mode="wait">
            {/* ---------------------------------------------------------------
                SUB-TAB 1: المواقع والفانل (Websites & Funnels — Ref: assets1.jpeg)
               --------------------------------------------------------------- */}
            {adminSubTab === 'websites_funnels' && (
              <motion.section
                key="sub-websites-funnels"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
                className="ba-panel-stack"
              >
                {/* Collapsible Filter Card with Custom BASelect Dropdowns */}
                <BACollapsibleFilterBar
                  variant="card"
                  defaultExpanded
                  searchValue={wfSearch}
                  onSearchChange={val => {
                    setWfSearch(val);
                    setWfPage(1);
                  }}
                  searchPlaceholder={t('searchAssets')}
                  activeFilterCount={
                    (wfSource !== 'all' ? 1 : 0) +
                    (wfType !== 'all' ? 1 : 0) +
                    (wfStatus !== 'all' ? 1 : 0)
                  }
                  hasAnyFilter={wfHasFilters}
                  onClearAll={() => {
                    setWfSearch('');
                    setWfSource('all');
                    setWfType('all');
                    setWfStatus('all');
                    setWfPage(1);
                  }}
                  trailingActions={
                    <BATableExportButton
                      defaultTitle={tr('websites-and-funnels', 'المواقع-والفانل')}
                      rowCount={filteredWf.length}
                      headers={[
                        t('colAsset'),
                        'Domain',
                        t('colWorkspace'),
                        t('colType'),
                        t('colStatus'),
                        t('colUpdated'),
                      ]}
                      getCsvRows={() =>
                        filteredWf.map(i => [
                          ar && i.title_ar ? i.title_ar : i.name,
                          i.domain || `${i.slug || 'site'}.upklick.app`,
                          i.workspaceLabel || t('sourceSuperAdmin'),
                          assetKindLabel(i.kind),
                          i.status,
                          formatBusinessAssetTimestamp(i.updatedAt || i.createdAt, uiLang),
                        ])
                      }
                      getJsonData={customTitle => ({
                        title: customTitle,
                        exportedAt: new Date().toISOString(),
                        count: filteredWf.length,
                        records: filteredWf,
                      })}
                    />
                  }
                >
                  <BASelect
                    label={t('colWorkspace')}
                    value={wfSource}
                    isFiltered={wfSource !== 'all'}
                    onChange={val => {
                      setWfSource(val);
                      setWfPage(1);
                    }}
                    options={[
                      { value: 'all', label: t('filterAllWorkspaces') },
                      ...wfWorkspaces.map(ws => ({ value: ws, label: ws })),
                    ]}
                  />

                  <BASelect
                    label={t('filterType')}
                    value={wfType}
                    isFiltered={wfType !== 'all'}
                    onChange={val => {
                      setWfType(val as 'all' | 'website' | 'funnel' | 'landing');
                      setWfPage(1);
                    }}
                    options={[
                      { value: 'all', label: t('filterAllTypes') },
                      { value: 'website', label: t('typeWebsite') },
                      { value: 'funnel', label: t('typeFunnel') },
                      { value: 'landing', label: t('typeLanding') },
                    ]}
                  />

                  <BASelect
                    label={t('filterStatus')}
                    value={wfStatus}
                    isFiltered={wfStatus !== 'all'}
                    onChange={val => {
                      setWfStatus(val as 'all' | DigitalAssetStatus);
                      setWfPage(1);
                    }}
                    options={[
                      { value: 'all', label: t('filterAllStatuses') },
                      { value: 'Active', label: t('statusActive') },
                      { value: 'Draft', label: t('statusDraft') },
                      { value: 'Paused', label: t('statusPaused') },
                    ]}
                  />
                </BACollapsibleFilterBar>

                {/* Websites & Funnels Table Card matching assets1.jpeg */}
                <div className="ba-surface-card">
                  {adminAssetsHub.loading ? (
                    <div className="ba-empty-state" role="status">
                      <Layers3 size={26} />
                      <h3>{tr('Loading Websites & Funnels...', 'جارٍ تحميل المواقع والفانل...')}</h3>
                    </div>
                  ) : filteredWf.length === 0 ? (
                    <div className="ba-empty-state">
                      <Globe2 size={28} />
                      <h3>
                        {wfHasFilters
                          ? tr(
                              'No matching websites or funnels',
                              'لا توجد مواقع أو مسارات مطابقة',
                              'Geen overeenkomende websites of funnels',
                              'Keine passenden Websites oder Funnels',
                            )
                          : tr(
                              'No exported Websites or Funnels yet',
                              'لم يتم تصدير مواقع أو مسارات فانل بعد',
                              'Nog geen geëxporteerde websites of funnels.',
                              'Noch keine exportierten Websites oder Funnels.',
                            )}
                      </h3>
                      <p>
                        {wfHasFilters
                          ? tr(
                              'Reset your search or dropdown filters to view all exported assets.',
                              'امسح البحث أو الفلاتر لعرض جميع الأصول المُصدَّرة.',
                              'Wis je zoekopdracht of filters om alle geëxporteerde middelen te bekijken.',
                              'Setzen Sie Ihre Suche oder Filter zurück, um alle exportierten Ressourcen anzuzeigen.',
                            )
                          : tr(
                              'Click "+ Add Asset" to browse Upklick Official & Admin templates, preview them in a full external page, and export clean copies here.',
                              'اضغط على "+ إضافة أصل" لاستعراض قوالب Upklick الرسمية وقوالب الأدمين ومعاينتها وتصدير نسخة نظيفة لمشاركتها مع مستخدمي الوكالات.',
                              'Bekijk een sjabloon op een volledige externe pagina en exporteer hier een schone kopie. Klik op "+ Asset toevoegen" om de officiële Upklick-sjablonen en Admin-sjablonen te bekijken.',
                              'Sehen Sie sich eine Vorlage auf einer vollständigen externen Seite an und exportieren Sie hier eine saubere Kopie. Klicken Sie auf "+ Asset hinzufügen", um offizielle Upklick- und Admin-Vorlagen zu durchsuchen.',
                            )}
                      </p>
                      {wfHasFilters ? (
                        <button
                          type="button"
                          className="ba-btn sm"
                          onClick={() => {
                            setWfSearch('');
                            setWfSource('all');
                            setWfType('all');
                            setWfStatus('all');
                            setWfPage(1);
                          }}
                        >
                          {t('clearFilters')}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="ba-btn primary"
                          onClick={() => setExportModalMode('website_funnel')}
                        >
                          <Plus size={15} />
                          <span>{t('addAsset')}</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className="ba-table-scroll">
                        <table className="ba-clean-table">
                          <thead>
                            <tr>
                              <th>{t('colAsset')}</th>
                              <th>{t('colWorkspace')}</th>
                              <th>{t('colType')}</th>
                              <th>{t('colStatus')}</th>
                              <th className="is-actions">{t('colActions')}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {pagedWf.map(item => {
                              const displayTitle =
                                ar && item.title_ar ? item.title_ar : item.name;
                              const previewHref = getAdminAssetPreviewHref(item);
                              return (
                                <tr key={item.id}>
                                  <td>
                                    <div className="ba-row-asset-cell">
                                      <a
                                        href={previewHref}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="ba-row-thumb"
                                        title={t('externalPreview')}
                                      >
                                        {item.thumbnail ? (
                                          <img
                                            src={item.thumbnail}
                                            alt={displayTitle}
                                            loading="lazy"
                                          />
                                        ) : (
                                          <span
                                            className="ba-row-thumb-fallback"
                                            style={{
                                              background: `linear-gradient(135deg, ${item.color || '#7c3aed'}26, ${item.color || '#7c3aed'}0d)`,
                                              color: item.color || '#7c3aed',
                                            }}
                                          >
                                            {item.kind === 'funnel' ? (
                                              <Filter size={18} />
                                            ) : (
                                              <Globe2 size={18} />
                                            )}
                                          </span>
                                        )}
                                      </a>
                                      <div className="ba-row-asset-copy">
                                        <strong>{displayTitle}</strong>
                                        <a
                                          href={previewHref}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="ba-domain-link"
                                          dir="ltr"
                                        >
                                          <span>{item.domain || `${item.slug || 'site'}.upklick.app`}</span>
                                          <ExternalLink size={12} />
                                        </a>
                                      </div>
                                    </div>
                                  </td>
                                  <td>
                                    <span className="ba-ws-cell">
                                      <Briefcase size={14} />
                                      <span>{item.workspaceLabel || t('sourceSuperAdmin')}</span>
                                    </span>
                                  </td>
                                  <td>{renderDigitalTypePill(item.kind)}</td>
                                  <td>{renderDigitalStatusPill(item.status)}</td>
                                  <td className="is-actions">
                                    <BAActionsMenu label={displayTitle}>
                                      {close => (
                                        <>
                                          <a
                                            role="menuitem"
                                            href={previewHref}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            onClick={close}
                                          >
                                            <ExternalLink size={14} />
                                            <span>{t('externalPreview')}</span>
                                          </a>
                                          {item.status !== 'Active' && (
                                            <button
                                              type="button"
                                              role="menuitem"
                                              disabled={busyId === item.id}
                                              onClick={() => {
                                                close();
                                                void handleStatusChange(item, 'Active');
                                              }}
                                            >
                                              <PlayCircle size={14} />
                                              <span>
                                                {tr('Set Active (Share with Agencies)', 'تفعيل ومشاركة مع الوكالات')}
                                              </span>
                                            </button>
                                          )}
                                          {item.status !== 'Draft' && (
                                            <button
                                              type="button"
                                              role="menuitem"
                                              disabled={busyId === item.id}
                                              onClick={() => {
                                                close();
                                                void handleStatusChange(item, 'Draft');
                                              }}
                                            >
                                              <FileText size={14} />
                                              <span>{tr('Move to Draft', 'تحويل إلى مسودة')}</span>
                                            </button>
                                          )}
                                          {item.status !== 'Paused' && (
                                            <button
                                              type="button"
                                              role="menuitem"
                                              disabled={busyId === item.id}
                                              onClick={() => {
                                                close();
                                                void handleStatusChange(item, 'Paused');
                                              }}
                                            >
                                              <PauseCircle size={14} />
                                              <span>{tr('Pause Asset', 'إيقاف مؤقت')}</span>
                                            </button>
                                          )}
                                          <button
                                            type="button"
                                            role="menuitem"
                                            onClick={() => {
                                              close();
                                              setRenameTarget(item);
                                            }}
                                          >
                                            <Pencil size={14} />
                                            <span>{t('edit')}</span>
                                          </button>
                                          <button
                                            type="button"
                                            role="menuitem"
                                            onClick={() => {
                                              close();
                                              setDuplicateTarget(item);
                                            }}
                                          >
                                            <CopyPlus size={14} />
                                            <span>
                                              {tr('Duplicate', 'نسخ / تكرار', 'Dupliceren', 'Duplizieren')}
                                            </span>
                                          </button>
                                          <button
                                            type="button"
                                            role="menuitem"
                                            onClick={() => {
                                              close();
                                              setExportAssetTarget(item);
                                            }}
                                          >
                                            <Download size={14} />
                                            <span>
                                              {tr('Export', 'تصدير', 'Exporteren', 'Exportieren')}
                                            </span>
                                          </button>
                                          <button
                                            type="button"
                                            role="menuitem"
                                            onClick={() => {
                                              close();
                                              const fullUrl = `${window.location.origin}${previewHref}`;
                                              void navigator.clipboard?.writeText(fullUrl);
                                              showToast.success(
                                                tr('Preview URL copied!', 'تم نسخ رابط المعاينة!'),
                                              );
                                            }}
                                          >
                                            <Copy size={14} />
                                            <span>{t('copyLink')}</span>
                                          </button>
                                          <button
                                            type="button"
                                            role="menuitem"
                                            className="is-danger"
                                            disabled={busyId === item.id}
                                            onClick={() => {
                                              close();
                                              requestDeleteAdminAsset(item);
                                            }}
                                          >
                                            <Trash2 size={14} />
                                            <span>{t('remove')}</span>
                                          </button>
                                        </>
                                      )}
                                    </BAActionsMenu>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      <BAPaginationBar
                        page={wfPage}
                        totalItems={filteredWf.length}
                        pageSize={wfRows}
                        onPageChange={setWfPage}
                        onPageSizeChange={setWfRows}
                      />
                    </>
                  )}
                </div>
              </motion.section>
            )}

            {/* ---------------------------------------------------------------
                SUB-TAB 2: النماذج (Forms — Ref: assets4.jpeg)
               --------------------------------------------------------------- */}
            {adminSubTab === 'forms' && (
              <motion.section
                key="sub-forms"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
                className="ba-panel-stack"
              >
                {/* 4 KPI Summary Cards matching assets4.jpeg */}
                <div className="ba-forms-kpi-grid">
                  <div className="ba-stat-card">
                    <div className="ba-stat-card-copy">
                      <span>{t('kpiTotalForms')}</span>
                      <strong>{adminAssetsHub.forms.length}</strong>
                    </div>
                    <span className="ba-stat-icon">
                      <Layers3 size={20} />
                    </span>
                  </div>

                  <div className="ba-stat-card">
                    <div className="ba-stat-card-copy">
                      <span>{t('kpiActiveForms')}</span>
                      <strong>{activeFormsCount}</strong>
                    </div>
                    <span className="ba-stat-icon">
                      <FileText size={20} />
                    </span>
                  </div>

                  <div className="ba-stat-card">
                    <div className="ba-stat-card-copy">
                      <span>{t('kpiTotalLeads')}</span>
                      <strong>{realLeadsCount.toLocaleString('en-US')}</strong>
                    </div>
                    <span className="ba-stat-icon">
                      <Users size={20} />
                    </span>
                  </div>

                  <div className="ba-stat-card">
                    <div className="ba-stat-card-copy">
                      <span>{t('kpiReadyRatio')}</span>
                      <strong>{formsReadinessPct}</strong>
                    </div>
                    <span className="ba-stat-icon">
                      <BarChart3 size={20} />
                    </span>
                  </div>
                </div>

                {/* Surface Card with Collapsible Filter Bar + Table + Pagination */}
                <div className="ba-surface-card">
                  <BACollapsibleFilterBar
                    variant="toolbar"
                    defaultExpanded={false}
                    searchValue={fmSearch}
                    onSearchChange={val => {
                      setFmSearch(val);
                      setFmPage(1);
                    }}
                    searchPlaceholder={t('searchForms')}
                    activeFilterCount={
                      (fmSource !== 'all' ? 1 : 0) + (fmStatus !== 'all' ? 1 : 0)
                    }
                    hasAnyFilter={fmHasFilters}
                    onClearAll={() => {
                      setFmSearch('');
                      setFmSource('all');
                      setFmStatus('all');
                      setFmPage(1);
                    }}
                    trailingActions={
                      <BATableExportButton
                        defaultTitle={tr('forms-assets', 'النماذج')}
                        rowCount={filteredFm.length}
                        headers={[
                          t('colFormName'),
                          'Fields',
                          t('colWorkspace'),
                          t('colStatus'),
                          t('colUpdated'),
                        ]}
                        getCsvRows={() =>
                          filteredFm.map(f => [
                            ar && f.title_ar ? f.title_ar : f.name,
                            f.fieldsCount ?? 0,
                            f.workspaceLabel || t('sourceSuperAdmin'),
                            f.status,
                            formatBusinessAssetTimestamp(f.updatedAt || f.createdAt, uiLang),
                          ])
                        }
                        getJsonData={customTitle => ({
                          title: customTitle,
                          exportedAt: new Date().toISOString(),
                          count: filteredFm.length,
                          records: filteredFm,
                        })}
                      />
                    }
                  >
                    <BASelect
                      label={t('colWorkspace')}
                      value={fmSource}
                      isFiltered={fmSource !== 'all'}
                      onChange={val => {
                        setFmSource(val);
                        setFmPage(1);
                      }}
                      options={[
                        { value: 'all', label: t('filterAllWorkspaces') },
                        ...fmWorkspaces.map(ws => ({ value: ws, label: ws })),
                      ]}
                    />

                    <BASelect
                      label={t('filterStatus')}
                      value={fmStatus}
                      isFiltered={fmStatus !== 'all'}
                      onChange={val => {
                        setFmStatus(val as 'all' | DigitalAssetStatus);
                        setFmPage(1);
                      }}
                      options={[
                        { value: 'all', label: t('filterAllStatuses') },
                        { value: 'Active', label: t('statusActive') },
                        { value: 'Draft', label: t('statusDraft') },
                        { value: 'Paused', label: t('statusPaused') },
                      ]}
                    />
                  </BACollapsibleFilterBar>

                  {adminAssetsHub.loading ? (
                    <div className="ba-empty-state" role="status">
                      <FileText size={26} />
                      <h3>{tr('Loading forms...', 'جارٍ تحميل النماذج...')}</h3>
                    </div>
                  ) : filteredFm.length === 0 ? (
                    <div className="ba-empty-state">
                      <FileText size={28} />
                      <h3>
                        {fmHasFilters
                          ? tr('No matching forms found', 'لا توجد نماذج مطابقة')
                          : tr('No exported forms yet', 'لم يتم تصدير أي نماذج بعد')}
                      </h3>
                      <p>
                        {fmHasFilters
                          ? tr('Clear your search or filters to view all forms.', 'امسح البحث أو الفلاتر لعرض كل النماذج.')
                          : tr(
                              'Click "+ Add Form" to browse Upklick Form Templates, preview them in a new page, and export copies into Business Assets.',
                              'اضغط على "+ إضافة نموذج" لاستعراض قوالب النماذج الجاهزة ومعاينتها في صفحة خارجية وتصديرها لأصول الأعمال.',
                            )}
                      </p>
                      {fmHasFilters ? (
                        <button
                          type="button"
                          className="ba-btn sm"
                          onClick={() => {
                            setFmSearch('');
                            setFmSource('all');
                            setFmStatus('all');
                            setFmPage(1);
                          }}
                        >
                          {t('clearFilters')}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="ba-btn primary"
                          onClick={() => setExportModalMode('form')}
                        >
                          <Plus size={15} />
                          <span>{t('addForm')}</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className="ba-table-scroll">
                        <table className="ba-clean-table">
                          <thead>
                            <tr>
                              <th>{t('colFormName')}</th>
                              <th>{t('colWorkspace')}</th>
                              <th>{t('colStatus')}</th>
                              <th>{t('colUpdated')}</th>
                              <th className="is-actions">{t('colActions')}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {pagedFm.map(form => {
                              const displayTitle =
                                ar && form.title_ar ? form.title_ar : form.name;
                              const previewHref = getAdminAssetPreviewHref(form);
                              return (
                                <tr key={form.id}>
                                  <td>
                                    <div className="ba-form-name-cell">
                                      <strong>{displayTitle}</strong>
                                      {form.fieldsCount ? (
                                        <small>
                                          {form.fieldsCount}{' '}
                                          {tr('fields', 'حقول', 'velden', 'Felder')}
                                        </small>
                                      ) : null}
                                    </div>
                                  </td>
                                  <td>
                                    <span className="ba-ws-cell">
                                      <Briefcase size={14} />
                                      <span>{form.workspaceLabel || t('sourceSuperAdmin')}</span>
                                    </span>
                                  </td>
                                  <td>{renderDigitalStatusPill(form.status)}</td>
                                  <td>
                                    <span className="ba-date-cell" dir="ltr">
                                      {formatBusinessAssetTimestamp(
                                        form.updatedAt || form.createdAt,
                                        uiLang,
                                      )}
                                    </span>
                                  </td>
                                  <td className="is-actions">
                                    <BAActionsMenu label={displayTitle}>
                                      {close => (
                                        <>
                                          <a
                                            role="menuitem"
                                            href={previewHref}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            onClick={close}
                                          >
                                            <ExternalLink size={14} />
                                            <span>{t('externalPreview')}</span>
                                          </a>
                                          {form.status !== 'Active' && (
                                            <button
                                              type="button"
                                              role="menuitem"
                                              disabled={busyId === form.id}
                                              onClick={() => {
                                                close();
                                                void handleStatusChange(form, 'Active');
                                              }}
                                            >
                                              <PlayCircle size={14} />
                                              <span>{tr('Set Active', 'تفعيل (نشط)')}</span>
                                            </button>
                                          )}
                                          {form.status !== 'Paused' && (
                                            <button
                                              type="button"
                                              role="menuitem"
                                              disabled={busyId === form.id}
                                              onClick={() => {
                                                close();
                                                void handleStatusChange(form, 'Paused');
                                              }}
                                            >
                                              <PauseCircle size={14} />
                                              <span>{tr('Pause Form', 'إيقاف مؤقت')}</span>
                                            </button>
                                          )}
                                          {form.status !== 'Draft' && (
                                            <button
                                              type="button"
                                              role="menuitem"
                                              disabled={busyId === form.id}
                                              onClick={() => {
                                                close();
                                                void handleStatusChange(form, 'Draft');
                                              }}
                                            >
                                              <FileText size={14} />
                                              <span>{tr('Move to Draft', 'تحويل إلى مسودة')}</span>
                                            </button>
                                          )}
                                          <button
                                            type="button"
                                            role="menuitem"
                                            onClick={() => {
                                              close();
                                              setRenameTarget(form);
                                            }}
                                          >
                                            <Pencil size={14} />
                                            <span>{t('edit')}</span>
                                          </button>
                                          <button
                                            type="button"
                                            role="menuitem"
                                            onClick={() => {
                                              close();
                                              setDuplicateTarget(form);
                                            }}
                                          >
                                            <CopyPlus size={14} />
                                            <span>
                                              {tr('Duplicate', 'نسخ / تكرار', 'Dupliceren', 'Duplizieren')}
                                            </span>
                                          </button>
                                          <button
                                            type="button"
                                            role="menuitem"
                                            onClick={() => {
                                              close();
                                              setExportAssetTarget(form);
                                            }}
                                          >
                                            <Download size={14} />
                                            <span>
                                              {tr('Export', 'تصدير', 'Exporteren', 'Exportieren')}
                                            </span>
                                          </button>
                                          <button
                                            type="button"
                                            role="menuitem"
                                            className="is-danger"
                                            disabled={busyId === form.id}
                                            onClick={() => {
                                              close();
                                              requestDeleteAdminAsset(form);
                                            }}
                                          >
                                            <Trash2 size={14} />
                                            <span>{t('remove')}</span>
                                          </button>
                                        </>
                                      )}
                                    </BAActionsMenu>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      <BAPaginationBar
                        page={fmPage}
                        totalItems={filteredFm.length}
                        pageSize={fmRows}
                        onPageChange={setFmPage}
                        onPageSizeChange={setFmRows}
                      />
                    </>
                  )}
                </div>
              </motion.section>
            )}

            {/* ---------------------------------------------------------------
                SUB-TAB 3: الهوية والملفات (Brand Identity & Media — Ref: assets3.jpeg)
               --------------------------------------------------------------- */}
            {adminSubTab === 'brand_media' && (
              <motion.section
                key="sub-brand-media"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
                className="ba-panel-stack"
              >
                <BACollapsibleFilterBar
                  variant="card"
                  defaultExpanded
                  searchValue={mdSearch}
                  onSearchChange={val => {
                    setMdSearch(val);
                    setMdPage(1);
                  }}
                  searchPlaceholder={t('searchMedia')}
                  activeFilterCount={
                    (mdType !== 'all' ? 1 : 0) +
                    (mdScope !== 'all' ? 1 : 0) +
                    (mdTag !== 'all' ? 1 : 0)
                  }
                  hasAnyFilter={mdHasFilters}
                  onClearAll={() => {
                    setMdSearch('');
                    setMdType('all');
                    setMdScope('all');
                    setMdTag('all');
                    setMdPage(1);
                  }}
                  trailingActions={
                    <BATableExportButton
                      defaultTitle={tr('brand-identity-media', 'الهوية-والملفات')}
                      rowCount={filteredMd.length}
                      headers={[
                        t('colName'),
                        t('colType'),
                        'Format',
                        'Size',
                        'Scope',
                        'Tags',
                        'URL / Tokens',
                        t('colUpdated'),
                      ]}
                      getCsvRows={() =>
                        filteredMd.map(m => [
                          m.name,
                          m.mediaSubtype || 'logo',
                          m.fileFormat || 'FILE',
                          m.fileSizeLabel || '',
                          m.visibilityScope || 'templates_and_agencies',
                          (m.tags || []).join(', '),
                          m.mediaSubtype === 'palette'
                            ? (m.paletteColors || []).join(' ')
                            : m.url || '',
                          formatBusinessAssetTimestamp(m.updatedAt || m.createdAt, uiLang),
                        ])
                      }
                      getJsonData={customTitle => ({
                        title: customTitle,
                        exportedAt: new Date().toISOString(),
                        count: filteredMd.length,
                        records: filteredMd,
                      })}
                    />
                  }
                >
                  <BASelect
                    label={t('filterType')}
                    value={mdType}
                    isFiltered={mdType !== 'all'}
                    onChange={val => {
                      setMdType(val as 'all' | BrandMediaSubtype);
                      setMdPage(1);
                    }}
                    options={[
                      { value: 'all', label: tr('All Roles & Types', 'كل الأدوار والأنواع', 'Alle typen', 'Alle Typen') },
                      { value: 'logo', label: tr('Brand Logos', 'شعارات الهوية', 'Merklogo’s', 'Markenlogos') },
                      { value: 'cover', label: tr('Cover / Hero Images', 'أغلفة وصور رئيسية', 'Covers / Hero', 'Cover / Hero') },
                      { value: 'banner', label: tr('Promo Banners', 'بانرات تسويقية', 'Promobanners', 'Promo-Banner') },
                      { value: 'icon', label: tr('App Icons / Favicon', 'أيقونات / Favicon', 'Iconen / Favicon', 'Icons / Favicon') },
                      { value: 'guidelines', label: tr('Brand Guidelines (PDF)', 'أدلة الهوية (PDF)', 'Richtlijnen (PDF)', 'Richtlinien (PDF)') },
                      { value: 'palette', label: tr('Color & Font Tokens', 'لوحات الألوان والخطوط', 'Kleuren & Fonts', 'Farben & Schriften') },
                      { value: 'marketing', label: tr('General Marketing Media', 'وسائط تسويقية عامة', 'Marketingmedia', 'Marketing-Medien') },
                    ]}
                  />

                  <BASelect
                    label={tr('Sharing Scope', 'نطاق المشاركة', 'Zichtbaarheid', 'Freigabe')}
                    value={mdScope}
                    isFiltered={mdScope !== 'all'}
                    onChange={val => {
                      setMdScope(val as 'all' | BrandMediaVisibilityScope);
                      setMdPage(1);
                    }}
                    options={[
                      { value: 'all', label: tr('All Scopes', 'كل النطاقات', 'Alle bereiken', 'Alle Bereiche') },
                      {
                        value: 'templates_and_agencies',
                        label: tr('Shared w/ Agencies', 'مشترك مع الوكالات', 'Gedeeld met Agencies', 'Mit Agencies geteilt'),
                      },
                      {
                        value: 'admin_only',
                        label: tr('Admin Templates Only', 'قوالب الأدمين فقط', 'Alleen Admin', 'Nur Admin'),
                      },
                    ]}
                  />

                  {mdTags.length > 0 && (
                    <BASelect
                      label={tr('Tag', 'الوسم', 'Tag', 'Tag')}
                      value={mdTag}
                      isFiltered={mdTag !== 'all'}
                      onChange={val => {
                        setMdTag(val);
                        setMdPage(1);
                      }}
                      options={[
                        { value: 'all', label: tr('All Tags', 'كل الوسوم', 'Alle tags', 'Alle Tags') },
                        ...mdTags.map(tag => ({ value: tag, label: tag })),
                      ]}
                    />
                  )}
                </BACollapsibleFilterBar>

                {adminAssetsHub.loading ? (
                  <div className="ba-surface-card">
                    <div className="ba-empty-state" role="status">
                      <Palette size={26} />
                      <h3>{tr('Loading Brand & Media...', 'جارٍ تحميل الهوية والملفات...')}</h3>
                    </div>
                  </div>
                ) : filteredMd.length === 0 ? (
                  <div className="ba-surface-card">
                    <div className="ba-empty-state">
                      <Palette size={28} />
                      <h3>
                        {mdHasFilters
                          ? tr('No matching brand or media files', 'لا توجد ملفات هوية أو وسائط مطابقة')
                          : tr('Your Brand Identity & Media Hub is empty', 'لا توجد ملفات هوية أو وسائط مرفوعة بعد')}
                      </h3>
                      <p>
                        {mdHasFilters
                          ? tr('Clear your search or type filter to see all files.', 'امسح الفلاتر الحالية لعرض جميع الملفات.')
                          : tr(
                              'Upload SVG/PNG logos, PDF brand guidelines, marketing banners, or color palettes — instantly available inside Template Builder and Agency user builders.',
                              'ارفع شعارات SVG/PNG أو دليل الهوية البصرية PDF أو لوحات الألوان والخطوط لتكون متاحة مباشرة في القوالب ولدى مستخدمي الوكالات.',
                            )}
                      </p>
                      {mdHasFilters ? (
                        <button
                          type="button"
                          className="ba-btn sm"
                          onClick={() => {
                            setMdSearch('');
                            setMdType('all');
                            setMdScope('all');
                            setMdTag('all');
                            setMdPage(1);
                          }}
                        >
                          {t('clearFilters')}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="ba-btn primary"
                          onClick={() => {
                            setEditingMedia(null);
                            setMediaModalOpen(true);
                          }}
                        >
                          <UploadCloud size={15} />
                          <span>{t('uploadFile')}</span>
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="ba-media-section-wrap">
                    <div className="ba-media-cards-grid">
                      {pagedMd.map(item => {
                        const isPalette = item.mediaSubtype === 'palette';
                        const isPdf =
                          item.fileFormat === 'PDF' ||
                          /\.pdf(\?|#|$)/i.test(item.url || '');
                        const showImg =
                          !isPalette &&
                          !isPdf &&
                          isImageUrl(item.url, item.storagePath, item.fileFormat);

                        return (
                          <article key={item.id} className="ba-media-card">
                            <div
                              className={`ba-media-stage ${item.mediaSubtype === 'logo' || item.mediaSubtype === 'icon' ? 'is-logo' : ''}`}
                              onClick={() => setMediaLightbox(item)}
                            >
                              {item.visibilityScope === 'admin_only' && (
                                <span
                                  className="ba-card-corner-scope"
                                  title={tr(
                                    'Admin Templates Only',
                                    'خاص بمساحة الأدمين والقوالب فقط',
                                  )}
                                >
                                  <Lock size={11} />
                                  <span>{tr('Admin Only', 'للأدمين فقط')}</span>
                                </span>
                              )}
                              {isPalette ? (
                                <div className="ba-palette-preview-box">
                                  <div className="ba-palette-bars">
                                    {(item.paletteColors || ['#7C3AED', '#4F46E5']).map(
                                      (hex, i) => (
                                        <span
                                          key={i}
                                          style={{ background: hex }}
                                          title={hex}
                                        />
                                      ),
                                    )}
                                  </div>
                                  <div className="ba-palette-fonts">
                                    <strong>{item.headingFont || 'Cairo'}</strong>
                                    <small>{item.bodyFont || 'Inter'}</small>
                                  </div>
                                </div>
                              ) : showImg && item.url ? (
                                <img
                                  src={item.url}
                                  alt={item.altText || item.name}
                                  loading="lazy"
                                />
                              ) : (
                                <div className="ba-pdf-cover">
                                  <span className="ba-pdf-cover-badge">
                                    {item.fileFormat || 'PDF'}
                                  </span>
                                  <strong>{item.name}</strong>
                                  <small>
                                    {tr(
                                      'Logo · Colors · Typography · Usage',
                                      'الشعار · الألوان · الخطوط · الاستخدامات',
                                    )}
                                  </small>
                                </div>
                              )}
                            </div>

                            <div className="ba-media-info">
                              <div className="ba-media-title-row">
                                <span
                                  className={`ba-format-icon ${isPdf ? 'is-pdf' : isPalette ? 'is-kit' : ''}`}
                                >
                                  {isPalette ? (
                                    <Palette size={16} />
                                  ) : isPdf ? (
                                    <FileText size={16} />
                                  ) : (
                                    <ImageIcon size={16} />
                                  )}
                                </span>
                                <div className="ba-media-title-copy">
                                  <h3>{item.name}</h3>
                                  <small dir="ltr">
                                    {[item.fileFormat || 'FILE', item.fileSizeLabel]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </small>
                                </div>
                              </div>

                              {(item.tags || []).length > 0 && (
                                <div className="ba-media-tags">
                                  {(item.tags || []).slice(0, 4).map(tag => (
                                    <span key={tag} className="ba-media-tag">
                                      {tag}
                                    </span>
                                  ))}
                                </div>
                              )}

                              <span className="ba-media-uploaded">
                                {tr('Uploaded:', 'تم الرفع:', 'Geüpload:', 'Hochgeladen:')}{' '}
                                {formatBusinessAssetTimestamp(
                                  item.updatedAt || item.createdAt,
                                  uiLang,
                                )}
                              </span>
                            </div>

                            <div className="ba-media-footer">
                              <button
                                type="button"
                                className="ba-btn sm ba-media-preview-btn"
                                onClick={() => setMediaLightbox(item)}
                              >
                                <Eye size={14} />
                                <span>{t('previewShort')}</span>
                              </button>

                              <div className="ba-media-icon-actions">
                                <button
                                  type="button"
                                  className="ba-square-icon-btn"
                                  aria-label={tr('Share', 'مشاركة', 'Delen', 'Teilen')}
                                  title={tr('Share asset link', 'مشاركة رابط الملف', 'Link delen', 'Link teilen')}
                                  onClick={() => void handleShareMediaAsset(item)}
                                >
                                  <Share2 size={14} />
                                </button>

                                {(item.url || item.storagePath || isPalette) && (
                                  <button
                                    type="button"
                                    className="ba-square-icon-btn"
                                    disabled={downloadingId === item.id}
                                    aria-label={t('download')}
                                    title={t('download')}
                                    onClick={() => void handleDownloadMediaAsset(item)}
                                  >
                                    {downloadingId === item.id ? (
                                      <LoaderCircle size={14} className="animate-spin" />
                                    ) : (
                                      <Download size={14} />
                                    )}
                                  </button>
                                )}

                                <BAActionsMenu label={item.name}>
                                  {close => (
                                    <>
                                      <a
                                        role="menuitem"
                                        href={buildBusinessAssetPreviewUrl(item, adminUid, uiLang)}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={close}
                                      >
                                        <ExternalLink size={14} />
                                        <span>{t('externalPreview')}</span>
                                      </a>
                                      <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                          close();
                                          setEditingMedia(item);
                                          setMediaModalOpen(true);
                                        }}
                                      >
                                        <Pencil size={14} />
                                        <span>{t('edit')}</span>
                                      </button>
                                      <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                          close();
                                          setDuplicateTarget(item);
                                        }}
                                      >
                                        <CopyPlus size={14} />
                                        <span>
                                          {tr('Duplicate', 'نسخ / تكرار', 'Dupliceren', 'Duplizieren')}
                                        </span>
                                      </button>
                                      <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                          close();
                                          setExportAssetTarget(item);
                                        }}
                                      >
                                        <Download size={14} />
                                        <span>
                                          {tr('Export', 'تصدير', 'Exporteren', 'Exportieren')}
                                        </span>
                                      </button>
                                      <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                          close();
                                          void handleShareMediaAsset(item);
                                        }}
                                      >
                                        <Share2 size={14} />
                                        <span>
                                          {tr('Share Link', 'مشاركة الرابط', 'Link delen', 'Link teilen')}
                                        </span>
                                      </button>
                                      <button
                                        type="button"
                                        role="menuitem"
                                        className="is-danger"
                                        disabled={busyId === item.id}
                                        onClick={() => {
                                          close();
                                          requestDeleteAdminAsset(item);
                                        }}
                                      >
                                        <Trash2 size={14} />
                                        <span>{t('remove')}</span>
                                      </button>
                                    </>
                                  )}
                                </BAActionsMenu>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>

                    <div className="ba-surface-card ba-media-pagination-card">
                      <BAPaginationBar
                        page={mdPage}
                        totalItems={filteredMd.length}
                        pageSize={mdRows}
                        pageSizeOptions={[6, 9, 12, 24]}
                        onPageChange={setMdPage}
                        onPageSizeChange={setMdRows}
                      />
                    </div>
                  </div>
                )}
              </motion.section>
            )}

            {/* ---------------------------------------------------------------
                SUB-TAB 4: الموارد المعرفية (Knowledge Resources — Ref: assets2.jpeg)
               --------------------------------------------------------------- */}
            {adminSubTab === 'knowledge' && (
              <motion.section
                key="sub-knowledge"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
                className="ba-panel-stack"
              >
                <div className="ba-surface-card">
                  <BACollapsibleFilterBar
                    variant="toolbar"
                    defaultExpanded={false}
                    searchValue={knSearch}
                    onSearchChange={val => {
                      setKnSearch(val);
                      setKnPage(1);
                    }}
                    searchPlaceholder={t('searchKnowledge')}
                    activeFilterCount={
                      (knType !== 'all' ? 1 : 0) + (knStatus !== 'all' ? 1 : 0)
                    }
                    hasAnyFilter={knHasFilters}
                    onClearAll={() => {
                      setKnSearch('');
                      setKnType('all');
                      setKnStatus('all');
                      setKnPage(1);
                    }}
                    trailingActions={
                      <BATableExportButton
                        defaultTitle={tr('knowledge-resources', 'الموارد-المعرفية')}
                        rowCount={filteredKn.length}
                        headers={[
                          t('colName'),
                          t('colType'),
                          t('colWorkspace'),
                          t('colStatus'),
                          'Sections',
                          'FAQs',
                          t('colUpdated'),
                        ]}
                        getCsvRows={() =>
                          filteredKn.map(k => [
                            k.name,
                            k.resourceType || 'guide',
                            k.workspaceLabel || 'Main Workspace',
                            k.status,
                            (k.sections || []).length,
                            (k.faqItems || []).length,
                            formatBusinessAssetTimestamp(k.updatedAt || k.createdAt, uiLang),
                          ])
                        }
                        getJsonData={customTitle => ({
                          title: customTitle,
                          exportedAt: new Date().toISOString(),
                          count: filteredKn.length,
                          records: filteredKn,
                        })}
                      />
                    }
                  >
                    <BASelect
                      label={t('filterType')}
                      value={knType}
                      isFiltered={knType !== 'all'}
                      onChange={val => {
                        setKnType(val as 'all' | KnowledgeResourceType);
                        setKnPage(1);
                      }}
                      options={[
                        { value: 'all', label: t('filterAllTypes') },
                        { value: 'getting_started', label: tr('Getting Started', 'دليل البدء') },
                        { value: 'faq', label: tr('FAQ', 'الأسئلة الشائعة') },
                        { value: 'privacy_policy', label: tr('Privacy Policy', 'سياسة الخصوصية') },
                        { value: 'terms_of_use', label: tr('Terms of Use', 'شروط الاستخدام') },
                        { value: 'best_practices', label: tr('Best Practices', 'أفضل الممارسات') },
                        { value: 'guide', label: tr('Article / Doc', 'مقالة / وثيقة') },
                      ]}
                    />

                    <BASelect
                      label={t('filterStatus')}
                      value={knStatus}
                      isFiltered={knStatus !== 'all'}
                      onChange={val => {
                        setKnStatus(val as 'all' | 'Published' | 'Draft');
                        setKnPage(1);
                      }}
                      options={[
                        { value: 'all', label: t('filterAllStatuses') },
                        { value: 'Published', label: t('statusPublished') },
                        { value: 'Draft', label: t('statusDraft') },
                      ]}
                    />
                  </BACollapsibleFilterBar>

                  {adminAssetsHub.loading ? (
                    <div className="ba-empty-state" role="status">
                      <BookOpen size={26} />
                      <h3>{tr('Loading knowledge resources...', 'جارٍ تحميل الموارد المعرفية...')}</h3>
                    </div>
                  ) : filteredKn.length === 0 ? (
                    <div className="ba-empty-state">
                      <BookOpen size={28} />
                      <h3>
                        {knHasFilters
                          ? tr('No matching knowledge resources', 'لا توجد موارد معرفية مطابقة')
                          : tr('No knowledge resources created yet', 'لا توجد موارد معرفية مضافة بعد')}
                      </h3>
                      <p>
                        {knHasFilters
                          ? tr('Clear your search or filters to view all resources.', 'امسح البحث أو الفلاتر لعرض كل الموارد.')
                          : tr(
                              'Create reusable Onboarding Guides, FAQs, Privacy Policies, Terms of Use, and Best Practices — directly insertable across Templates, Products, Websites, Funnels, Forms & Bookings.',
                              'أنشئ أدلة البدء والأسئلة الشائعة وسياسة الخصوصية وشروط الاستخدام ليتمكن الأدمين ومستخدمو الوكالات من إدراجها مباشرة داخل القوالب والمنتجات والمواقع والحجوزات.',
                            )}
                      </p>
                      {knHasFilters ? (
                        <button
                          type="button"
                          className="ba-btn sm"
                          onClick={() => {
                            setKnSearch('');
                            setKnType('all');
                            setKnStatus('all');
                            setKnPage(1);
                          }}
                        >
                          {t('clearFilters')}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="ba-btn primary"
                          onClick={() => navigate('/admin/business-assets/knowledge/new')}
                        >
                          <Plus size={15} />
                          <span>{t('addResource')}</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className="ba-table-scroll">
                        <table className="ba-clean-table">
                          <thead>
                            <tr>
                              <th>{t('colName')}</th>
                              <th>{t('colType')}</th>
                              <th>{t('colWorkspace')}</th>
                              <th>{t('colStatus')}</th>
                              <th className="is-actions">{t('colActions')}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {pagedKn.map(res => {
                              const previewHref = getAdminAssetPreviewHref(res);
                              return (
                                <tr key={res.id}>
                                  <td>
                                    <div className="ba-knowledge-name-cell">
                                      <span className="ba-knowledge-doc-icon">
                                        {res.resourceType === 'faq' ? (
                                          <HelpCircle size={18} />
                                        ) : (
                                          <FileText size={18} />
                                        )}
                                      </span>
                                      <div>
                                        <strong>{res.name}</strong>
                                        {res.description && <p>{res.description}</p>}
                                      </div>
                                    </div>
                                  </td>
                                  <td>{renderKnowledgeTypePill(res.resourceType)}</td>
                                  <td>
                                    <span className="ba-ws-cell">
                                      <span>
                                        {res.workspaceLabel ||
                                          tr('Main Workspace', 'مساحة العمل الرئيسية')}
                                      </span>
                                    </span>
                                  </td>
                                  <td>{renderDigitalStatusPill(res.status)}</td>
                                  <td className="is-actions">
                                    <BAActionsMenu label={res.name}>
                                      {close => (
                                        <>
                                          <a
                                            role="menuitem"
                                            href={previewHref}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            onClick={close}
                                          >
                                            <ExternalLink size={14} />
                                            <span>{t('externalPreview')}</span>
                                          </a>
                                          <button
                                            type="button"
                                            role="menuitem"
                                            onClick={() => {
                                              close();
                                              navigate(
                                                `/admin/business-assets/knowledge/${encodeURIComponent(res.id)}/edit`,
                                              );
                                            }}
                                          >
                                            <Pencil size={14} />
                                            <span>{t('edit')}</span>
                                          </button>
                                          <button
                                            type="button"
                                            role="menuitem"
                                            onClick={() => {
                                              close();
                                              setDuplicateTarget(res);
                                            }}
                                          >
                                            <CopyPlus size={14} />
                                            <span>
                                              {tr('Duplicate', 'نسخ / تكرار', 'Dupliceren', 'Duplizieren')}
                                            </span>
                                          </button>
                                          <button
                                            type="button"
                                            role="menuitem"
                                            onClick={() => {
                                              close();
                                              setExportAssetTarget(res);
                                            }}
                                          >
                                            <Download size={14} />
                                            <span>
                                              {tr('Export', 'تصدير', 'Exporteren', 'Exportieren')}
                                            </span>
                                          </button>
                                          <button
                                            type="button"
                                            role="menuitem"
                                            disabled={busyId === res.id}
                                            onClick={() => {
                                              close();
                                              void handleStatusChange(
                                                res,
                                                res.status === 'Published' ? 'Draft' : 'Published',
                                              );
                                            }}
                                          >
                                            <FileCheck2 size={14} />
                                            <span>
                                              {res.status === 'Published'
                                                ? tr('Unpublish (Draft)', 'تحويل إلى مسودة')
                                                : tr('Publish Resource', 'نشر المورد (منشور)')}
                                            </span>
                                          </button>
                                          <button
                                            type="button"
                                            role="menuitem"
                                            onClick={() => {
                                              close();
                                              void navigator.clipboard?.writeText(
                                                formatKnowledgeResourcePlainText(res),
                                              );
                                              showToast.success(
                                                tr('Resource text copied!', 'تم نسخ محتوى المورد!'),
                                              );
                                            }}
                                          >
                                            <Copy size={14} />
                                            <span>{tr('Copy Content', 'نسخ المحتوى')}</span>
                                          </button>
                                          <button
                                            type="button"
                                            role="menuitem"
                                            className="is-danger"
                                            disabled={busyId === res.id}
                                            onClick={() => {
                                              close();
                                              requestDeleteAdminAsset(res);
                                            }}
                                          >
                                            <Trash2 size={14} />
                                            <span>{t('remove')}</span>
                                          </button>
                                        </>
                                      )}
                                    </BAActionsMenu>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      <BAPaginationBar
                        page={knPage}
                        totalItems={filteredKn.length}
                        pageSize={knRows}
                        onPageChange={setKnPage}
                        onPageSizeChange={setKnRows}
                      />
                    </>
                  )}
                </div>
              </motion.section>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* =====================================================================
          PRIMARY VIEW 2: مستخدم وكالة (Agency user)
         ===================================================================== */}
      {primaryTab === 'agency' && (
        <motion.section
          key="primary-agency-view"
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16 }}
          className="ba-panel-stack"
        >
          {/* Agency User Directory Cards */}
          <div className="ba-agency-bar">
            <div className="ba-agency-bar-top">
              <div>
                <h2 className="ba-section-heading">
                  {tr(
                    'Isolated Agency user Workspaces',
                    'مساحات حسابات مستخدمي الوكالات (Agency user)',
                    'Geïsoleerde Agency user-werkruimten',
                    'Isolierte Agency-User-Arbeitsbereiche',
                  )}
                </h2>
                <p className="ba-section-sub">
                  {tr(
                    'Click any Agency user card to filter their isolated websites, funnels, forms, and root landing page (/).',
                    'انقر على بطاقة أي مستخدم وكالة لتصفية مواقعه ومساراته وصفحة الهبوط المستقلة (/) أو افتح مساحة عمله مباشرة.',
                  )}
                </p>
              </div>
              <Link to="/admin/users" className="ba-btn">
                <Users size={15} />
                <span>{t('manageAgencyAccounts')}</span>
              </Link>
            </div>

            {agencyWorkspaces.length > 0 ? (
              <div className="ba-agency-strip">
                {agencyWorkspaces.map(ws => {
                  const wsDigital = agencyDigitalMap[ws.workspaceId] ?? [];
                  const wsShared = agencySharedMap[ws.workspaceId] ?? [];
                  const hasRootLanding = wsDigital.some(a => a.isRootLanding);
                  const sites = wsDigital.filter(a => a.subtype !== 'Forms').length;
                  const formsCount = wsDigital.length - sites;
                  const isSelected = agWorkspaceId === ws.workspaceId;
                  return (
                    <div
                      key={ws.workspaceId}
                      className={`ba-agency-card ${isSelected ? 'is-selected' : ''}`}
                    >
                      <button
                        type="button"
                        className="ba-agency-card-head"
                        aria-pressed={isSelected}
                        onClick={() => {
                          setAgWorkspaceId(isSelected ? '' : ws.workspaceId);
                          setAgPage(1);
                        }}
                      >
                        <span className="ba-avatar">{getInitials(ws.ownerName)}</span>
                        <span className="ba-agency-card-info">
                          <span className="ba-agency-card-title">
                            <strong>{ws.ownerName}</strong>
                            <span className="ba-role-badge agency">
                              <Sparkles size={10} />
                              {tr('Agency user', 'مستخدم وكالة')}
                            </span>
                          </span>
                          <small dir="ltr">{ws.ownerEmail || ws.workspaceId}</small>
                        </span>
                      </button>

                      <div className="ba-agency-card-foot">
                        <div className="ba-agency-stats">
                          <span>
                            <Globe2 size={12} />
                            {sites} {tr('Sites/Funnels', 'مواقع ومسارات')}
                          </span>
                          {formsCount > 0 && (
                            <span>
                              <FileText size={12} />
                              {formsCount} {tr('Forms', 'نماذج')}
                            </span>
                          )}
                          <span>
                            <Palette size={12} />
                            {wsShared.length} {tr('Files', 'ملفات')}
                          </span>
                          {hasRootLanding && (
                            <span style={{ color: '#6d28d9' }}>
                              <Check size={12} />
                              {tr('Landing (/)', 'صفحة (/)')}
                            </span>
                          )}
                        </div>

                        {ws.userRecord && (
                          <button
                            type="button"
                            className="ba-btn sm"
                            disabled={switchingWorkspaceId === ws.workspaceId}
                            onClick={e => {
                              e.stopPropagation();
                              void handleSwitchToAgencyWorkspace(ws, '/dashboard/websites');
                            }}
                          >
                            <ArrowRightLeft size={12} />
                            {switchingWorkspaceId === ws.workspaceId
                              ? tr('Switching…', 'جارٍ التبديل…')
                              : tr('Open workspace', 'فتح مساحة العمل')}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="ba-agency-empty-banner">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Sparkles size={16} style={{ color: '#6d28d9', flexShrink: 0 }} />
                  <span>
                    {tr(
                      'No Agency user accounts yet. Create an isolated Agency user in Sub Accounts to provision an independent Root Landing Page (/) and share your Business Assets.',
                      'لا توجد حسابات Agency user حالياً. أنشئ حساب مستخدم وكالة مستقل من قسم الحسابات الفرعية لتجهيز صفحة الهبوط (/) ومشاركة أصول الأعمال معه.',
                    )}
                  </span>
                </div>
                <Link to="/admin/users" className="ba-btn sm primary">
                  <Plus size={13} />
                  {tr('Create Agency user', 'إنشاء Agency user')}
                </Link>
              </div>
            )}
          </div>

          {/* Agency User Assets Table + Sleek Collapsible Filter Bar, Custom BASelects & RTL Pagination */}
          <div className="ba-surface-card">
            <BACollapsibleFilterBar
              variant="toolbar"
              defaultExpanded={false}
              searchValue={agSearch}
              onSearchChange={val => {
                setAgSearch(val);
                setAgPage(1);
              }}
              searchPlaceholder={t('searchAgency')}
              activeFilterCount={
                (agWorkspaceId ? 1 : 0) +
                (agType !== 'all' ? 1 : 0) +
                (agStatus !== 'all' ? 1 : 0)
              }
              hasAnyFilter={agHasFilters}
              onClearAll={() => {
                setAgSearch('');
                setAgWorkspaceId('');
                setAgType('all');
                setAgStatus('all');
                setAgPage(1);
              }}
              trailingActions={
                <BATableExportButton
                  defaultTitle={tr('agency-user-assets', 'أصول-مستخدمي-الوكالات')}
                  rowCount={filteredAgencyItems.length}
                  headers={[
                    t('colAsset'),
                    tr('Agency User', 'مستخدم الوكالة'),
                    'Email',
                    t('colType'),
                    t('colStatus'),
                    'Domain / URL',
                  ]}
                  getCsvRows={() =>
                    filteredAgencyItems.map(entry =>
                      entry.kind === 'digital'
                        ? [
                            entry.digital.name,
                            entry.ws.ownerName,
                            entry.ws.ownerEmail,
                            entry.digital.isRootLanding
                              ? 'Landing Page (/)'
                              : entry.digital.subtype,
                            entry.digital.status,
                            entry.digital.domain || `${entry.digital.pagesCount} pages`,
                          ]
                        : [
                            entry.shared.name,
                            entry.ws.ownerName,
                            entry.ws.ownerEmail,
                            entry.shared.category,
                            'Active',
                            entry.shared.url,
                          ],
                    )
                  }
                  getJsonData={customTitle => ({
                    title: customTitle,
                    exportedAt: new Date().toISOString(),
                    count: filteredAgencyItems.length,
                    records: filteredAgencyItems.map(entry =>
                      entry.kind === 'digital'
                        ? {
                            kind: 'digital',
                            workspaceId: entry.ws.workspaceId,
                            agencyOwner: entry.ws.ownerName,
                            agencyEmail: entry.ws.ownerEmail,
                            asset: entry.digital,
                          }
                        : {
                            kind: 'shared',
                            workspaceId: entry.ws.workspaceId,
                            agencyOwner: entry.ws.ownerName,
                            agencyEmail: entry.ws.ownerEmail,
                            file: entry.shared,
                          },
                    ),
                  })}
                />
              }
            >
              <BASelect
                label={t('colWorkspace')}
                value={agWorkspaceId}
                isFiltered={Boolean(agWorkspaceId)}
                onChange={val => {
                  setAgWorkspaceId(val);
                  setAgPage(1);
                }}
                options={[
                  {
                    value: '',
                    label: tr('All Agency Workspaces', 'كل مساحات مستخدمي الوكالات'),
                  },
                  ...agencyWorkspaces.map(ws => ({
                    value: ws.workspaceId,
                    label: `${ws.ownerName} (${ws.ownerEmail || ws.workspaceId})`,
                  })),
                ]}
              />

              <BASelect
                label={t('filterType')}
                value={agType}
                isFiltered={agType !== 'all'}
                onChange={val => {
                  setAgType(val as typeof agType);
                  setAgPage(1);
                }}
                options={[
                  { value: 'all', label: t('filterAllTypes') },
                  {
                    value: 'Landing Page',
                    label: tr('Root Landing (/)', 'صفحة الهبوط (/)'),
                  },
                  { value: 'Websites', label: t('typeWebsite') },
                  { value: 'Funnels', label: t('typeFunnel') },
                  { value: 'Forms', label: t('typeForm') },
                  {
                    value: 'Files',
                    label: tr('Workspace Files', 'ملفات المساحة'),
                  },
                ]}
              />

              <BASelect
                label={t('filterStatus')}
                value={agStatus}
                isFiltered={agStatus !== 'all'}
                onChange={val => {
                  setAgStatus(val as typeof agStatus);
                  setAgPage(1);
                }}
                options={[
                  { value: 'all', label: t('filterAllStatuses') },
                  { value: 'published', label: t('statusActive') },
                  { value: 'draft', label: t('statusDraft') },
                ]}
              />
            </BACollapsibleFilterBar>

            {agencyLoading ? (
              <div className="ba-empty-state" role="status">
                <Building2 size={26} />
                <h3>{tr('Syncing Agency user workspaces...', 'جارٍ مزامنة مساحات مستخدمي الوكالات...')}</h3>
              </div>
            ) : filteredAgencyItems.length === 0 ? (
              <div className="ba-empty-state">
                <Building2 size={28} />
                <h3>
                  {agHasFilters
                    ? tr('No matching Agency user assets', 'لا توجد أصول مطابقة في مساحات الوكالات')
                    : tr('No Agency user assets yet', 'لا توجد أصول مسجلة لمستخدمي الوكالات حالياً')}
                </h3>
                {agHasFilters && (
                  <button
                    type="button"
                    className="ba-btn sm"
                    onClick={() => {
                      setAgSearch('');
                      setAgWorkspaceId('');
                      setAgType('all');
                      setAgStatus('all');
                      setAgPage(1);
                    }}
                  >
                    {t('clearFilters')}
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="ba-table-scroll">
                  <table className="ba-clean-table">
                    <thead>
                      <tr>
                        <th>{t('colAsset')}</th>
                        <th>{tr('Agency User', 'مستخدم الوكالة')}</th>
                        <th>{t('colType')}</th>
                        <th>{t('colStatus')}</th>
                        <th className="is-actions">{t('colActions')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pagedAgencyItems.map(entry => {
                        if (entry.kind === 'digital') {
                          const asset = entry.digital;
                          const ws = entry.ws;
                          const previewHref = getAgencyAssetPreviewHref(asset);
                          return (
                            <tr key={`ag-dig-${ws.workspaceId}-${asset.id}`}>
                              <td>
                                <div className="ba-row-asset-cell">
                                  <a
                                    href={previewHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="ba-row-thumb"
                                    title={t('externalPreview')}
                                  >
                                    {asset.image ? (
                                      <img src={asset.image} alt={asset.name} loading="lazy" />
                                    ) : (
                                      <span className="ba-row-thumb-fallback">
                                        <Globe2 size={18} />
                                      </span>
                                    )}
                                  </a>
                                  <div className="ba-row-asset-copy">
                                    <strong>{asset.name}</strong>
                                    <a
                                      href={previewHref}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="ba-domain-link"
                                    >
                                      <span>
                                        {asset.isRootLanding
                                          ? tr('Root Landing Page (/)', 'صفحة الهبوط الرئيسية (/)')
                                          : asset.domain ||
                                            `${asset.pagesCount} ${tr('pages', 'صفحات')}`}
                                      </span>
                                      <ExternalLink size={12} />
                                    </a>
                                  </div>
                                </div>
                              </td>
                              <td>
                                <div className="ba-agency-owner-cell">
                                  <span className="ba-avatar sm">{getInitials(ws.ownerName)}</span>
                                  <div>
                                    <strong>{ws.ownerName}</strong>
                                    <small dir="ltr">{ws.ownerEmail || ws.name}</small>
                                  </div>
                                </div>
                              </td>
                              <td>
                                {renderDigitalTypePill(
                                  asset.isRootLanding ? 'Landing Page' : asset.subtype,
                                )}
                              </td>
                              <td>{renderDigitalStatusPill(asset.status)}</td>
                              <td className="is-actions">
                                <div className="ba-inline-row-actions">
                                  <a
                                    href={previewHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="ba-btn sm"
                                    title={t('externalPreview')}
                                  >
                                    <ExternalLink size={13} />
                                    <span>{t('previewShort')}</span>
                                  </a>
                                  <BAActionsMenu label={asset.name}>
                                    {close => (
                                      <>
                                        <a
                                          role="menuitem"
                                          href={previewHref}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          onClick={close}
                                        >
                                          <ExternalLink size={14} />
                                          <span>{t('externalPreview')}</span>
                                        </a>
                                        {ws.userRecord && (
                                          <button
                                            type="button"
                                            role="menuitem"
                                            disabled={switchingWorkspaceId === ws.workspaceId}
                                            onClick={() => {
                                              close();
                                              void handleSwitchToAgencyWorkspace(
                                                ws,
                                                asset.subtype === 'Funnels'
                                                  ? '/dashboard/funnels'
                                                  : asset.subtype === 'Forms'
                                                    ? '/dashboard/forms'
                                                    : '/dashboard/websites',
                                              );
                                            }}
                                          >
                                            <ArrowRightLeft size={14} />
                                            <span>
                                              {tr('Open in Agency Builder', 'تعديل داخل مساحة الوكالة')}
                                            </span>
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          role="menuitem"
                                          onClick={() => {
                                            close();
                                            exportTableRowsToJson(asset.name, {
                                              exportedAt: new Date().toISOString(),
                                              agencyOwner: ws.ownerName,
                                              workspaceId: ws.workspaceId,
                                              asset,
                                            });
                                            showToast.success(
                                              tr(
                                                `Exported "${asset.name}".`,
                                                `تم تصدير "${asset.name}" بنجاح.`,
                                              ),
                                            );
                                          }}
                                        >
                                          <Download size={14} />
                                          <span>
                                            {tr('Export', 'تصدير', 'Exporteren', 'Exportieren')}
                                          </span>
                                        </button>
                                        <button
                                          type="button"
                                          role="menuitem"
                                          className="is-danger"
                                          disabled={busyId === asset.id}
                                          onClick={() => {
                                            close();
                                            requestRemoveAgencyDigital(asset, ws.ownerName);
                                          }}
                                        >
                                          <Trash2 size={14} />
                                          <span>{t('remove')}</span>
                                        </button>
                                      </>
                                    )}
                                  </BAActionsMenu>
                                </div>
                              </td>
                            </tr>
                          );
                        }

                        const shared = entry.shared;
                        const ws = entry.ws;
                        return (
                          <tr key={`ag-shr-${ws.workspaceId}-${shared.id}`}>
                            <td>
                              <div className="ba-knowledge-name-cell">
                                <span className="ba-knowledge-doc-icon">
                                  <Palette size={17} />
                                </span>
                                <div>
                                  <strong>{shared.name}</strong>
                                  <p dir="ltr">{shared.url}</p>
                                </div>
                              </div>
                            </td>
                            <td>
                              <div className="ba-agency-owner-cell">
                                <span className="ba-avatar sm">{getInitials(ws.ownerName)}</span>
                                <div>
                                  <strong>{ws.ownerName}</strong>
                                  <small dir="ltr">{ws.ownerEmail || ws.name}</small>
                                </div>
                              </div>
                            </td>
                            <td>
                              <span className="ba-type-pill knowledge">{shared.category}</span>
                            </td>
                            <td>{renderDigitalStatusPill('Active')}</td>
                            <td className="is-actions">
                              <div className="ba-inline-row-actions">
                                {/^https?:\/\//i.test(shared.url) ? (
                                  <a
                                    href={shared.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="ba-btn sm"
                                    title={t('externalPreview')}
                                  >
                                    <ExternalLink size={13} />
                                    <span>{t('previewShort')}</span>
                                  </a>
                                ) : (
                                  <button
                                    type="button"
                                    className="ba-btn sm"
                                    onClick={() => setAgencyResourcePreview(shared)}
                                  >
                                    <Eye size={13} />
                                    <span>{t('previewShort')}</span>
                                  </button>
                                )}
                                <BAActionsMenu label={shared.name}>
                                  {close => (
                                    <>
                                      {/^https?:\/\//i.test(shared.url) && (
                                        <a
                                          role="menuitem"
                                          href={shared.url}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          onClick={close}
                                        >
                                          <ExternalLink size={14} />
                                          <span>{t('externalPreview')}</span>
                                        </a>
                                      )}
                                      <button
                                        type="button"
                                        role="menuitem"
                                        onClick={() => {
                                          close();
                                          exportTableRowsToJson(shared.name, {
                                            exportedAt: new Date().toISOString(),
                                            agencyOwner: ws.ownerName,
                                            workspaceId: ws.workspaceId,
                                            file: shared,
                                          });
                                          showToast.success(
                                            tr(
                                              `Exported "${shared.name}".`,
                                              `تم تصدير "${shared.name}" بنجاح.`,
                                            ),
                                          );
                                        }}
                                      >
                                        <Download size={14} />
                                        <span>
                                          {tr('Export', 'تصدير', 'Exporteren', 'Exportieren')}
                                        </span>
                                      </button>
                                      <button
                                        type="button"
                                        role="menuitem"
                                        className="is-danger"
                                        disabled={busyId === shared.id}
                                        onClick={() => {
                                          close();
                                          requestRemoveAgencyShared(shared, ws.ownerName);
                                        }}
                                      >
                                        <Trash2 size={14} />
                                        <span>{t('remove')}</span>
                                      </button>
                                    </>
                                  )}
                                </BAActionsMenu>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <BAPaginationBar
                  page={agPage}
                  totalItems={filteredAgencyItems.length}
                  pageSize={agRows}
                  onPageChange={setAgPage}
                  onPageSizeChange={setAgRows}
                />
              </>
            )}
          </div>
        </motion.section>
      )}

      {/* =====================================================================
          MODALS, DRAWERS & LIGHTBOXES
         ===================================================================== */}
      <AdminTemplateExportModal
        open={exportModalMode !== null}
        mode={exportModalMode || 'website_funnel'}
        adminUid={adminUid}
        onClose={() => setExportModalMode(null)}
      />

      <BrandMediaUploadModal
        open={mediaModalOpen}
        adminUid={adminUid}
        tenantId={tenantId}
        initialRecord={editingMedia}
        onClose={() => {
          setMediaModalOpen(false);
          setEditingMedia(null);
        }}
      />

      <BADeleteConfirmDialog
        target={deleteTarget}
        onClose={() => setDeleteTarget(null)}
      />

      <BADuplicateAssetDialog
        record={duplicateTarget}
        onConfirmDuplicate={handleConfirmDuplicate}
        onClose={() => setDuplicateTarget(null)}
      />

      <BAAssetExportDialog
        record={exportAssetTarget}
        onClose={() => setExportAssetTarget(null)}
      />

      <BARenameAssetDialog
        record={renameTarget}
        onSave={handleConfirmRename}
        onClose={() => setRenameTarget(null)}
      />

      {/* Brand Identity & Media Lightbox Preview Modal */}
      {mediaLightbox && (
        <LiveDialog
          title={mediaLightbox.name}
          subtitle={
            [mediaLightbox.fileFormat, mediaLightbox.fileSizeLabel]
              .filter(Boolean)
              .join(' · ') || t('subTabBrandMedia')
          }
          close={() => setMediaLightbox(null)}
          footer={
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="ba-btn sm"
                onClick={() => void handleShareMediaAsset(mediaLightbox)}
              >
                <Share2 size={13} />
                <span>{tr('Share Link', 'مشاركة الرابط', 'Link delen', 'Link teilen')}</span>
              </button>
              <button
                type="button"
                className="ba-btn sm"
                disabled={downloadingId === mediaLightbox.id}
                onClick={() => void handleDownloadMediaAsset(mediaLightbox)}
              >
                {downloadingId === mediaLightbox.id ? (
                  <LoaderCircle size={13} className="animate-spin" />
                ) : (
                  <Download size={13} />
                )}
                <span>{t('download')}</span>
              </button>
              <a
                href={buildBusinessAssetPreviewUrl(mediaLightbox, adminUid, uiLang)}
                target="_blank"
                rel="noopener noreferrer"
                className="ba-btn sm primary"
              >
                <ExternalLink size={13} />
                <span>{t('externalPreview')}</span>
              </a>
            </div>
          }
        >
          <div className="ba-lightbox-content" style={{ width: '100%' }}>
            <EmbeddedAssetFileViewer
              title={mediaLightbox.name}
              url={mediaLightbox.url}
              storagePath={mediaLightbox.storagePath}
              fileFormat={mediaLightbox.fileFormat}
              fileSizeLabel={mediaLightbox.fileSizeLabel}
              mediaSubtype={mediaLightbox.mediaSubtype}
              paletteColors={mediaLightbox.paletteColors}
              headingFont={mediaLightbox.headingFont}
              bodyFont={mediaLightbox.bodyFont}
              altText={mediaLightbox.altText}
              description={mediaLightbox.description}
              language={uiLang}
              mode="dialog"
              downloading={downloadingId === mediaLightbox.id}
              onDownload={() => void handleDownloadMediaAsset(mediaLightbox)}
              onShare={() => void handleShareMediaAsset(mediaLightbox)}
            />
          </div>
        </LiveDialog>
      )}

      {/* Agency Shared File Lightbox */}
      {agencyResourcePreview && (
        <LiveDialog
          title={agencyResourcePreview.name}
          subtitle={agencyResourcePreview.category}
          close={() => setAgencyResourcePreview(null)}
        >
          <div className="ba-lightbox-content" style={{ width: '100%' }}>
            <EmbeddedAssetFileViewer
              title={agencyResourcePreview.name}
              url={agencyResourcePreview.url}
              storagePath={agencyResourcePreview.path}
              language={uiLang}
              mode="dialog"
            />
          </div>
        </LiveDialog>
      )}
    </div>
  );
}
