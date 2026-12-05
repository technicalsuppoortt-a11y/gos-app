import React, { useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock3,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  FolderDown,
  GraduationCap,
  KeyRound,
  Layers,
  LogOut,
  MapPin,
  PackageCheck,
  PlayCircle,
  Search,
  Send,
  Sparkles,
  Star,
  UserCheck,
  X,
} from 'lucide-react';
import type { RootState } from '../../store';
import { sendEmailVerification } from 'firebase/auth';
import { auth, backendError, db } from '../../backend/firebase';
import { firebaseSettingsRequest } from '../../backend/settings';
import { useProducts } from './repository';
import { logoutFirebase } from '../../backend/session';
import { DEFAULT_BRAND_NAME, isDefaultBrandLogo, useWorkspacePreferences } from '../../backend/workspacePreferences';
import {
  buildCustomerProductSnapshot,
  getPortalFile,
  readPortalReviewSummary,
  recordPortalAssetDownload,
  sha256Hex,
  submitPortalReview,
  togglePortalLessonComplete,
  updatePortalServiceStatus,
  useCustomerPortalLibrary,
  type CustomerPortalAsset,
  type CustomerPortalLesson,
  type CustomerPurchaseRecord,
  type ServiceDeliveryStatus,
} from '../../backend/customerPortal';
import { matchesLocalizedSearch } from '../../utils/arabicSearch';
import { RatingBadge } from './ProductReviews';
import { useLiveReviews } from './reviewRepository';
import { reviewMetrics, type ReviewSummary } from './model';
import { readStoredFile } from './files';
import { videoEmbedUrl } from './mediaMetadata';
import { LanguageSwitcher } from '../../components/ui/LanguageSwitcher';
import { ThemeToggle } from '../../components/ui/ThemeToggle';
import { localizeNode, translateText as t, useUILanguage, translateText } from '../../i18n/display';
import { showToast } from '../../utils/toast';
import './customer-portal.css';

function formatBytes(bytes?: number, ar = false): string {
  if (!bytes || bytes <= 0) return t('Instant access');
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} ${ar ? 'ك.ب' : translateText('KB')}`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} ${ar ? 'م.ب' : translateText('MB')}`;
}

function formatPortalLabel(value: string | undefined, ar: boolean): string {
  if (!value) return '';
  if (!ar) return value;
  const trimmed = value.trim();
  const modMatch = trimmed.match(/^Module\s+(\d+)$/i);
  if (modMatch) return `الوحدة ${modMatch[1]}`;
  const lesMatch = trimmed.match(/^Lesson\s+(\d+)$/i);
  if (lesMatch) return `الدرس ${lesMatch[1]}`;
  const resMatch = trimmed.match(/^Resource\s+(\d+)$/i);
  if (resMatch) return `المورد ${resMatch[1]}`;
  if (trimmed === 'Purchased Product') return 'منتج مشترى';
  return t(value);
}

export function CustomerDeliveryPreview() {
  const { productId } = useParams();
  const tenantId = useSelector((state: RootState) => state.auth.tenant?.id || '');
  const products = useProducts();
  const product = products.find(item => item.id === productId);
  const preview: CustomerPurchaseRecord | undefined = product && {
    id: product.id, purchaseId: product.id, productId: product.id, tenantId, orderId: '', customerUid: '', customerEmail: '', customerName: '',
    amount: product.config?.amount || 0, currency: product.config?.currency || 'USD', status: 'Active',
    loginUrl: '', portalUrl: '', productSnapshot: buildCustomerProductSnapshot(product, product.id, product.name, product.type),
    completedLessonIds: [], progress: 0, downloadedAssetIds: [], downloadCount: 0, serviceStatus: 'Order Confirmed', grantedAt: '', updatedAt: '', preview: true,
  };
  return <CustomerPortal preview={preview} previewRoute previewReviews={product && reviewMetrics(product)}/>;
}

export function CustomerPortal({ preview, previewRoute = false, previewReviews }: { preview?: CustomerPurchaseRecord; previewRoute?: boolean; previewReviews?: ReviewSummary }) {
  const language = useUILanguage();
  const navigate = useNavigate();
  const { purchaseId } = useParams<{ purchaseId?: string }>();
  const { user, tenant, role } = useSelector((state: RootState) => state.auth);
  const { effective: portalBrand } = useWorkspacePreferences();
  const products = useProducts();
  const { items, loading, email, error, needsVerification } = useCustomerPortalLibrary();
  const [params] = useSearchParams();
  const [profileOpen, setProfileOpen] = useState(false);

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'course' | 'digital' | 'service'>('all');

  const ownedPurchase = useMemo(() => {
    if (!purchaseId) return null;
    const decoded = purchaseId;
    return (
      items.find(
        item =>
          item.purchaseId === decoded ||
          item.legacyId === decoded ||
          item.id === decoded ||
          item.productId === decoded ||
          item.productSnapshot?.id === decoded ||
          (decoded.includes(item.productId) && item.productId.length > 5) ||
          (item.purchaseId && decoded.includes(item.purchaseId))
      ) || null
    );
  }, [items, purchaseId]);

  // Fallback async purchase resolver when navigating directly to a purchase ID
  const [resolvedPurchase, setResolvedPurchase] = useState<CustomerPurchaseRecord | null>(null);
  const [resolving, setResolving] = useState(false);

  useEffect(() => {
    if (ownedPurchase || previewRoute || !purchaseId) {
      setResolvedPurchase(null);
      return;
    }

    let active = true;
    setResolving(true);

    let targetTenant = tenant?.id || '';
    let targetProduct = purchaseId;
    if (purchaseId.includes('_')) {
      const splitIdx = purchaseId.indexOf('_');
      targetTenant = purchaseId.slice(0, splitIdx);
      targetProduct = purchaseId.slice(splitIdx + 1);
    }
    if (!targetTenant && user?.id) {
      targetTenant = `workspace-${user.id}`;
    }

    async function resolve() {
      try {
        const decodedId = purchaseId || '';
        // 0. Customer session direct lookup in verified workspace portalDeliveries
        if (role === 'CUSTOMER' && targetTenant && email) {
          const emailHash = await sha256Hex(email);
          const delivId = `${decodedId}_${emailHash.slice(0, 24)}`;
          let delivSnap = await getDoc(doc(db, 'settings', `portalDelivery_${delivId}`)).catch(() => null);
          if (!delivSnap?.exists()) {
            delivSnap = await getDoc(doc(db, 'workspaces', targetTenant, 'portalDeliveries', delivId)).catch(() => null);
          }
          if (delivSnap?.exists() && active) {
            const raw = delivSnap.data() as Record<string, any>;
            if ((!raw.customerEmailHash || raw.customerEmailHash === emailHash) && raw.status !== 'Revoked') {
              const origin = typeof window !== 'undefined' ? window.location.origin : '';
              setResolvedPurchase({
                id: raw.purchaseId || decodedId,
                purchaseId: raw.purchaseId || decodedId,
                tenantId: raw.tenantId || targetTenant,
                orderId: raw.orderId || `ord_${targetProduct}`,
                productId: raw.productId || targetProduct,
                customerUid: user?.id || '',
                customerEmail: email,
                customerName: raw.customerDisplayName || user?.name || email.split('@')[0] || 'Customer',
                paymentMethod: raw.paymentMethod || '',
                amount: Number(raw.amount || 0),
                currency: String(raw.currency || 'USD'),
                status: 'Active',
                loginUrl: `${origin}/auth/login?portal=1&email=${encodeURIComponent(email)}&redirect=${encodeURIComponent(`/portal/${decodedId}`)}`,
                portalUrl: raw.portalUrl || `${origin}/portal/${encodeURIComponent(decodedId)}`,
                productSnapshot: raw.productSnapshot,
                completedLessonIds: Array.isArray(raw.completedLessonIds) ? raw.completedLessonIds : [],
                progress: Number(raw.progress || 0),
                downloadedAssetIds: Array.isArray(raw.downloadedAssetIds) ? raw.downloadedAssetIds : [],
                downloadCount: Number(raw.downloadCount || 0),
                serviceStatus: (raw.serviceStatus as ServiceDeliveryStatus) || 'Order Confirmed',
                scheduledAt: raw.scheduledAt || '',
                grantedAt: raw.grantedAt || new Date().toISOString(),
                updatedAt: raw.updatedAt || new Date().toISOString(),
              });
              setResolving(false);
              return;
            }
          }
          if (active) setResolving(false);
          return;
        }

        // 1. Try reading customerPurchases mirror in tenant
        if (targetTenant) {
          const snap = await getDocs(
            query(collection(db, 'tenants', targetTenant, 'customerPurchases'), where('productId', '==', targetProduct))
          ).catch(() => null);
          if (snap && !snap.empty && active) {
            const docData = snap.docs[0].data() as CustomerPurchaseRecord;
            setResolvedPurchase(docData);
            setResolving(false);
            return;
          }
        }

        // 2. Try fetching the product directly from Firestore
        let rawProd: any = null;
        if (targetTenant) {
          const prodSnap = await getDoc(doc(db, 'tenants', targetTenant, 'products', targetProduct)).catch(() => null);
          if (prodSnap?.exists()) {
            rawProd = { ...prodSnap.data(), id: prodSnap.id };
          }
        }

        // 3. Fallback to local / repository products
        if (!rawProd) {
          rawProd = products.find(p => p.id === targetProduct);
        }

        if (rawProd && active) {
          // Look for customer in approved checkout requests
          let buyerName = '';
          let buyerEmail = '';
          let reqAmount = Number(rawProd.config?.amount || 0);
          let reqCurrency = String(rawProd.config?.currency || 'USD');

          if (targetTenant) {
            const reqSnap = await getDocs(
              query(collection(db, 'tenants', targetTenant, 'checkoutRequests'), where('productId', '==', targetProduct))
            ).catch(() => null);
            if (reqSnap) {
              const approved = reqSnap.docs.find(d => {
                const st = d.data().status;
                return st === 'Approved' || st === 'Paid';
              });
              if (approved) {
                const data = approved.data();
                buyerName = data.customerName || data.customer?.name || buyerName;
                buyerEmail = data.customerEmail || data.customer?.email || buyerEmail;
                reqAmount = Number(data.totals?.dueToday || data.amount || reqAmount);
                reqCurrency = String(data.currency || reqCurrency);
              }
            }
          }

          if (!buyerName && Array.isArray(rawProd.config?.students) && rawProd.config.students.length > 0) {
            buyerName = rawProd.config.students[0].name || buyerName;
            buyerEmail = rawProd.config.students[0].email || buyerEmail;
          }
          if (!buyerName) buyerName = user?.name || 'Customer';
          if (!buyerEmail) buyerEmail = user?.email || '';

          const snapshot = buildCustomerProductSnapshot(rawProd, targetProduct, rawProd.name, rawProd.type);
          const nowIso = rawProd.createdAt || new Date().toISOString();
          const origin = typeof window !== 'undefined' ? window.location.origin : '';
          const safePurchaseId = purchaseId || `${targetTenant || 'workspace'}_${targetProduct}`;
          const synthetic: CustomerPurchaseRecord = {
            id: safePurchaseId,
            purchaseId: safePurchaseId,
            tenantId: targetTenant || 'workspace',
            orderId: `ord_${targetProduct}`,
            productId: targetProduct,
            customerUid: '',
            customerEmail: buyerEmail,
            customerName: buyerName,
            amount: reqAmount,
            currency: reqCurrency,
            status: 'Active',
            preview: true,
            loginUrl: `${origin}/auth/login?portal=1&email=${encodeURIComponent(buyerEmail)}`,
            portalUrl: `${origin}/portal/${encodeURIComponent(safePurchaseId)}`,
            productSnapshot: snapshot,
            completedLessonIds: [],
            progress: 0,
            downloadedAssetIds: [],
            downloadCount: 0,
            serviceStatus: 'Order Confirmed',
            grantedAt: nowIso,
            updatedAt: nowIso,
          };
          setResolvedPurchase(synthetic);
          setResolving(false);
          return;
        }
      } catch {
        /* ignore fallback resolution errors */
      } finally {
        if (active) setResolving(false);
      }
    }

    void resolve();
    return () => {
      active = false;
    };
  }, [purchaseId, ownedPurchase, previewRoute, tenant?.id, user?.id, user?.name, role, email, products]);

  const activePurchase = previewRoute
    ? preview
    : ownedPurchase && params.get('preview') === '1'
      ? { ...ownedPurchase, preview: true }
      : (ownedPurchase || resolvedPurchase);

  const filteredItems = useMemo(() => {
    return items.filter(item => {
      if (filter !== 'all' && item.productSnapshot.kind !== filter) return false;
      return matchesLocalizedSearch(search, [
        item.productSnapshot.name,
        item.productSnapshot.type,
        t(item.productSnapshot.type),
        item.productSnapshot.description,
        item.productSnapshot.instructor?.name,
        item.serviceStatus ? t(item.serviceStatus) : '',
      ]);
    });
  }, [items, filter, search]);

  const counts = useMemo(
    () => ({
      total: items.length,
      courses: items.filter(i => i.productSnapshot.kind === 'course').length,
      digital: items.filter(i => i.productSnapshot.kind === 'digital').length,
      services: items.filter(i => i.productSnapshot.kind === 'service').length,
    }),
    [items]
  );

  // Decouple customer identity from merchant/admin profile. The header always
  // reflects the authenticated session; never fall back to sample buyer data.
  const isCustomerAccount = role === 'CUSTOMER';
  const sessionName = (user?.name || '').trim();
  const sessionEmail = (user?.email || email || '').trim();
  const effectiveCustomerName = sessionName
    || (isCustomerAccount ? '' : (activePurchase?.customerName || '').trim())
    || sessionEmail.split('@')[0]
    || t('Customer');
  const effectiveCustomerEmail = sessionEmail || (isCustomerAccount ? '' : activePurchase?.customerEmail || '');
  const portalBrandName = portalBrand.name && portalBrand.name !== DEFAULT_BRAND_NAME ? portalBrand.name : (tenant?.name || '');
  const portalLogo = !isDefaultBrandLogo(portalBrand.logoUrl) ? portalBrand.logoUrl : '';

  const initials = (effectiveCustomerName || effectiveCustomerEmail || 'C')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() || '')
    .join('') || 'C';

  const verifyEmail = async () => {
    const account = auth.currentUser;
    if (!account || account.uid !== user?.id) return;
    try {
      await sendEmailVerification(account, { url: window.location.origin + '/auth/login?portal=1' });
      showToast.success(t('Check your email for a verification link.'));
    } catch (cause) {
      showToast.error(backendError(cause));
    }
  };

  const handleSignOut = () => {
    showToast.success(t('Signed out successfully.'));
    void logoutFirebase();
    navigate('/auth/login', { replace: true });
  };

  if (
    isCustomerAccount &&
    !previewRoute &&
    !purchaseId &&
    params.get('view') !== 'library' &&
    !loading &&
    items.length > 0 &&
    items[0]?.purchaseId
  ) {
    return <Navigate to={`/portal/${encodeURIComponent(items[0].purchaseId)}`} replace />;
  }

  const libraryHomePath = isCustomerAccount ? '/portal?view=library' : '/portal';

  return (
    <div className="cportal-shell" lang={language} dir={language.startsWith('ar') ? 'rtl' : 'ltr'}>
      <header className="cportal-topbar">
        <div className="cportal-brand-group">
          <button
            type="button"
            className="cportal-brand"
            onClick={() => navigate(libraryHomePath)}
            title={t('Customer Portal')}
          >
            <span className="cportal-brand-mark">
              <img
                src={portalLogo || '/upclick-mark.svg'}
                width="32"
                height="32"
                alt={portalBrandName || 'Upklick'}
                className="cportal-brand-mark-img"
                style={portalLogo ? { objectFit: 'contain' } : undefined}
              />
            </span>
            <span className="cportal-brand-copy">
              <b dir="auto">{portalBrandName || t('Customer Portal')}</b>
              <small>{portalBrandName ? t('Customer Portal') : t('Purchased Library & Learning Hub')}</small>
            </span>
          </button>

          {purchaseId && (
            <button
              type="button"
              className="cportal-back-pill"
              onClick={() => navigate(libraryHomePath)}
            >
              <ArrowLeft size={14} className="cportal-rtl-flip" />
              <span>{t('All My Purchases')}</span>
            </button>
          )}

          {role && role !== 'CUSTOMER' && (
            <button
              type="button"
              className="cportal-back-pill"
              onClick={() =>
                navigate(
                  role === 'USER'
                    ? '/dashboard/products?tab=products&sub=purchases'
                    : role === 'ADMIN'
                      ? '/admin/dashboard'
                      : '/super-admin'
                )
              }
            >
              <ArrowLeft size={14} className="cportal-rtl-flip" />
              <span>{t('Back to Dashboard')}</span>
            </button>
          )}
        </div>

        <div className="cportal-actions">
          <LanguageSwitcher />
          <ThemeToggle />
          <div className="cportal-user-pill" title={effectiveCustomerEmail}>
            <span className="cportal-avatar">{initials || 'C'}</span>
            <span>{effectiveCustomerName}</span>
          </div>
          {isCustomerAccount && (
            <button type="button" className="cportal-back-pill" onClick={() => setProfileOpen(true)}>
              <KeyRound size={14}/>
              {t("Change password")}
            </button>
          )}
          <button
            type="button"
            className="cportal-logout-btn"
            onClick={
              isCustomerAccount
                ? handleSignOut
                : () =>
                    navigate(
                      role === 'USER'
                        ? '/dashboard/products?tab=products&sub=purchases'
                        : '/admin/dashboard'
                    )
            }
          >
            <LogOut size={14} />
            <span>{isCustomerAccount ? t('Sign out') : t('Back to Dashboard')}</span>
          </button>
        </div>
      </header>

      {profileOpen && <PortalPasswordDialog close={() => setProfileOpen(false)}/>}
      <main className="cportal-main">
        {!previewRoute && needsVerification ? <div className="cportal-empty">
          <p role="alert">{t('Verify your email to access purchases.')}</p>
          <button type="button" className="cportal-btn-primary" onClick={() => void verifyEmail()}>{t('Send verification email')}</button>
        </div> : error && !previewRoute && <p role="alert">{t(error)}</p>}
        {(loading || resolving) && !previewRoute ? (
          <div className="cportal-empty" role="status">
            <div className="cportal-empty-icon">
              <Sparkles size={24} />
            </div>
            <h2>{t('Loading your library…')}</h2>
            <p>{t('Syncing your purchased courses, downloads, and service bookings.')}</p>
          </div>
        ) : activePurchase ? (
          <React.Fragment key={activePurchase.purchaseId}>{activePurchase.preview && <p className="cportal-preview-notice">{t("Customer page preview")}</p>}<PurchaseDeliveryView purchase={activePurchase}/><PortalReview purchase={activePurchase} owned={Boolean(ownedPurchase && !ownedPurchase.preview && !previewRoute)} fallback={previewReviews}/></React.Fragment>
        ) : (purchaseId || previewRoute) ? <p role="status">{t("This purchase is unavailable.")}</p> : (
          <>
            <section className="cportal-hero">
              <div className="cportal-hero-copy">
                <span className="cportal-eyebrow">
                  <Sparkles size={12} />
                  {t('Verified Customer Access')}
                </span>
                <h1>
                  {t('Welcome back,')} {effectiveCustomerName ? effectiveCustomerName.split(' ')[0] : t('Customer')}
                </h1>
                <p>
                  {t(
                    'Access all your enrolled courses, instant digital downloads, and scheduled services in one unified space.'
                  )}
                </p>
              </div>

              <div className="cportal-kpis">
                <div className="cportal-kpi">
                  <b>{counts.total}</b>
                  <span>{t('Active Items')}</span>
                </div>
                <div className="cportal-kpi">
                  <b>{counts.courses}</b>
                  <span>{t('Courses')}</span>
                </div>
                <div className="cportal-kpi">
                  <b>{counts.digital + counts.services}</b>
                  <span>{t('Downloads & Services')}</span>
                </div>
              </div>
            </section>

            <div className="cportal-toolbar">
              <label className="cportal-search">
                <Search size={15} />
                <input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder={t('Search your purchased courses, files, or services…')}
                />
              </label>

              <div className="cportal-filter-pills" role="tablist" aria-label={t('Product categories')}>
                {(
                  [
                    ['all', 'All Purchases'],
                    ['course', 'Courses'],
                    ['digital', 'Digital Products'],
                    ['service', 'Services'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={filter === key}
                    className={`cportal-filter-pill ${filter === key ? 'active' : ''}`}
                    onClick={() => setFilter(key)}
                  >
                    {t(label)}
                  </button>
                ))}
              </div>
            </div>

            {filteredItems.length === 0 ? (
              <div className="cportal-empty">
                <div className="cportal-empty-icon">
                  <PackageCheck size={26} />
                </div>
                <h2>
                  {items.length === 0
                    ? t('No purchased products yet')
                    : t('No items match your filter')}
                </h2>
                <p>
                  {items.length === 0
                    ? t(
                        'Once you complete a purchase or your payment receipt is approved, your courses, digital downloads, and services appear here automatically.'
                      )
                    : t('Try clearing your search query or switching category tabs.')}
                </p>
              </div>
            ) : (
              <div className="cportal-grid">
                {filteredItems.map(item => {
                  const snap = item.productSnapshot;
                  const totalLessons = snap.modules.reduce((s, m) => s + m.lessons.length, 0);
                  const ctaLabel =
                    snap.kind === 'course'
                      ? item.progress > 0
                        ? 'Continue Learning'
                        : 'Start Course'
                      : snap.kind === 'service'
                        ? 'Manage & Schedule'
                        : 'Access Downloads';

                  return (
                    <article
                      key={item.purchaseId}
                      className="cportal-card"
                      onClick={() => navigate(`/portal/${encodeURIComponent(item.purchaseId)}`)}
                    >
                      <div className="cportal-card-cover">
                        {snap.image ? (
                          <img src={snap.image} alt={snap.name} loading="lazy" />
                        ) : (
                          <div className="cportal-card-fallback">
                            {snap.kind === 'course' ? (
                              <GraduationCap size={42} />
                            ) : snap.kind === 'service' ? (
                              <CalendarDays size={42} />
                            ) : (
                              <FolderDown size={42} />
                            )}
                          </div>
                        )}
                        <div className="cportal-card-badges">
                          <span className="cportal-type-pill">{localizeNode(snap.type)}</span>
                          <span className="cportal-active-pill">
                            <Check size={11} strokeWidth={3} />
                            {t('Active')}
                          </span>
                        </div>
                      </div>

                      <div className="cportal-card-body">
                        <h3>{snap.name}</h3>
                        <p>
                          {snap.description ||
                            (snap.kind === 'course'
                              ? t('Structured self-paced video curriculum and downloadable resources.')
                              : snap.kind === 'service'
                                ? t('Dedicated session delivery, scheduling link, and status tracking.')
                                : t('Instant digital files, templates, and lifetime access updates.'))}
                        </p>

                        <div className="cportal-progress-wrap">
                          {snap.kind === 'course' ? (
                            <>
                              <div className="cportal-progress-meta">
                                <span>
                                  {totalLessons > 0
                                    ? `${item.completedLessonIds.length} / ${totalLessons} ${t('lessons')}`
                                    : t('Self-paced modules')}
                                </span>
                                <b>{item.progress}%</b>
                              </div>
                              <div className="cportal-progress-track">
                                <div
                                  className="cportal-progress-fill"
                                  style={{ width: `${item.progress}%` }}
                                />
                              </div>
                            </>
                          ) : snap.kind === 'digital' ? (
                            <div className="cportal-progress-meta">
                              <span>
                                {snap.assets.length || 1} {t('deliverable files')}
                              </span>
                              <b>{localizeNode(snap.access || 'Lifetime access')}</b>
                            </div>
                          ) : (
                            <div className="cportal-progress-meta">
                              <span>
                                {snap.duration} {t('min')} · {localizeNode(snap.serviceMode)}
                              </span>
                              <b>{localizeNode(item.serviceStatus)}</b>
                            </div>
                          )}
                        </div>

                        <button type="button" className="cportal-card-cta">
                          <span>{t(ctaLabel)}</span>
                          <ArrowRight size={14} className="cportal-rtl-flip" />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
};

function PurchaseDeliveryView({
  purchase,
}: {
  purchase: CustomerPurchaseRecord;
}) {
  useUILanguage();
  const snap = purchase.productSnapshot;
  if (snap.kind === 'course') {
    return <CourseDeliveryWorkspace purchase={purchase} />;
  }
  if (snap.kind === 'service') {
    return <ServiceDeliveryWorkspace purchase={purchase} />;
  }
  return <DigitalDeliveryWorkspace purchase={purchase} />;
}

function CourseDeliveryWorkspace({
  purchase,
}: {
  purchase: CustomerPurchaseRecord;
}) {
  useUILanguage();
  const snap = purchase.productSnapshot;
  const ar = useUILanguage().startsWith('ar');
  const modules = snap.modules;

  const allLessons = useMemo(
    () =>
      modules.flatMap(mod =>
        mod.lessons.map(lesson => ({ ...lesson, moduleId: mod.id, moduleTitle: mod.title }))
      ),
    [modules]
  );

  const [selectedLessonId, setSelectedLessonId] = useState<string>(
    () =>
      allLessons.find(l => !purchase.completedLessonIds.includes(l.id))?.id ||
      allLessons[0]?.id ||
      ''
  );
  const [openModules, setOpenModules] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(modules.map(m => [m.id, true]))
  );
  const [resolvedUrl, setResolvedUrl] = useState('');
  const [saving, setSaving] = useState(false);

  const currentIdx = Math.max(
    0,
    allLessons.findIndex(l => l.id === selectedLessonId)
  );
  const activeLesson: (CustomerPortalLesson & { moduleTitle?: string }) | undefined =
    allLessons[currentIdx] || allLessons[0];

  useEffect(() => {
    if (!activeLesson) {
      setResolvedUrl('');
      return;
    }
    let mounted = true;
    let blobUrl = '';
    setResolvedUrl(activeLesson.url || '');
    if (activeLesson.storageId && !purchase.preview) {
      setResolvedUrl('');
      void getPortalFile(purchase, activeLesson.id).then(({ url }) => { if (mounted) setResolvedUrl(url); }).catch(() => {});
    } else if (activeLesson.storageId && (!activeLesson.url || activeLesson.storageId.startsWith('local-'))) {
      void readStoredFile(activeLesson.storageId)
        .then(blob => {
          if (mounted) {
            blobUrl = URL.createObjectURL(blob);
            setResolvedUrl(blobUrl);
          }
        })
        .catch(() => null);
    }
    return () => {
      mounted = false;
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [activeLesson?.id, activeLesson?.storageId, activeLesson?.url, purchase.purchaseId, purchase.preview]);

  const isCompleted = Boolean(
    activeLesson && purchase.completedLessonIds.includes(activeLesson.id)
  );
  const safeMediaUrl = /^(https?:|blob:)/i.test(resolvedUrl) ? resolvedUrl : '';
  const embedUrl = safeMediaUrl ? videoEmbedUrl(safeMediaUrl) : '';

  const handleToggleComplete = async () => {
    if (!activeLesson || purchase.preview || saving) return;
    setSaving(true);
    try {
      await togglePortalLessonComplete(purchase, activeLesson.id);
      showToast.success(
        t(isCompleted ? 'Lesson marked as incomplete.' : 'Lesson completed! Progress saved.')
      );
    } catch (error) {
      showToast.error(backendError(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="cportal-delivery-head">
        <div className="cportal-delivery-title">
          <span className="cportal-type-pill">{t('Enrolled Course')}</span>
          <h1>{snap.name}</h1>
          {snap.description && <p>{snap.description}</p>}
        </div>
        {snap.communityUrl && (
          <a
            href={snap.communityUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="cportal-btn-secondary"
          >
            <span>{t('Join Student Community')}</span>
            <ExternalLink size={14} />
          </a>
        )}
      </div>

      <div className="cportal-course-layout">
        <section className="cportal-stage-card">
          <div className="cportal-player-frame">
            {activeLesson?.kind === 'Video' && safeMediaUrl ? (
              embedUrl ? (
                <iframe
                  title={activeLesson.title}
                  src={embedUrl}
                  allow="fullscreen; picture-in-picture"
                  allowFullScreen
                />
              ) : (
                <video
                  controls
                  src={safeMediaUrl}
                  preload="metadata"
                  onEnded={() => {
                    if (!isCompleted) void handleToggleComplete();
                  }}
                />
              )
            ) : activeLesson?.kind === 'PDF' && safeMediaUrl ? (
              <iframe title={activeLesson.title} src={safeMediaUrl} />
            ) : (
              <div className="cportal-lesson-placeholder">
                <div className="cportal-lesson-placeholder-icon">
                  {activeLesson?.kind === 'Video' ? (
                    <PlayCircle size={30} />
                  ) : (
                    <BookOpen size={28} />
                  )}
                </div>
                <h3>{activeLesson?.title || snap.name}</h3>
                <p>
                  {safeMediaUrl
                    ? t('Open the attached lesson material below to study and complete this unit.')
                    : snap.fulfillment ||
                      t(
                        'Review the key concepts for this lesson below, then mark it complete to track your course progress.'
                      )}
                </p>
                {safeMediaUrl && (
                  <div style={{ marginTop: 16 }}>
                    <a
                      href={safeMediaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="cportal-btn-primary"
                    >
                      <Download size={15} />
                      <span>{t('Open Lesson Resource')}</span>
                    </a>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="cportal-stage-body">
            <div className="cportal-stage-bar">
              <div>
                <small style={{ color: 'var(--cp-muted)', fontWeight: 600 }}>
                  {formatPortalLabel(activeLesson?.moduleTitle, ar)} · {t(activeLesson?.kind || 'Lesson')} ·{' '}
                  {t(activeLesson?.duration || 'Self-paced')}
                </small>
                <h2>{formatPortalLabel(activeLesson?.title, ar)}</h2>
              </div>

              <div className="cportal-stage-controls">
                <button
                  type="button"
                  className="cportal-btn-secondary"
                  disabled={currentIdx <= 0}
                  onClick={() => setSelectedLessonId(allLessons[currentIdx - 1].id)}
                >
                  <ArrowLeft size={14} className="cportal-rtl-flip" />
                  <span>{t('Previous')}</span>
                </button>
                <button
                  type="button"
                  className={isCompleted ? 'cportal-btn-emerald' : 'cportal-btn-primary'}
                  disabled={saving || purchase.preview}
                  onClick={() => void handleToggleComplete()}
                >
                  <CheckCircle2 size={15} />
                  <span>{t(isCompleted ? 'Completed' : 'Mark Complete')}</span>
                </button>
                <button
                  type="button"
                  className="cportal-btn-secondary"
                  disabled={currentIdx >= allLessons.length - 1}
                  onClick={() => setSelectedLessonId(allLessons[currentIdx + 1].id)}
                >
                  <span>{t('Next')}</span>
                  <ArrowRight size={14} className="cportal-rtl-flip" />
                </button>
              </div>
            </div>

            {purchase.progress >= 100 && snap.certificateEnabled && (
              <div className="cportal-certificate">
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <Award size={28} className="text-emerald-500" />
                  <div>
                    <b style={{ display: 'block', fontSize: 14 }}>
                      {t('Certificate of Completion Unlocked!')}
                    </b>
                    <small style={{ color: 'var(--cp-muted)' }}>
                      {t('Issued by')} {t(snap.certificateIssuer || 'Upklick Academy')} ·{' '}
                      {purchase.customerName}
                    </small>
                  </div>
                </div>
                <button
                  type="button"
                  className="cportal-btn-primary"
                  onClick={() => window.print()}
                >
                  <Award size={14} />
                  <span>{t('Print Certificate')}</span>
                </button>
              </div>
            )}
          </div>
        </section>

        <aside className="cportal-panel-card">
          <div className="cportal-curriculum-head">
            <div className="cportal-progress-meta">
              <span>{t('Course Progress')}</span>
              <b>{purchase.progress}%</b>
            </div>
            <div className="cportal-progress-track">
              <div
                className="cportal-progress-fill"
                style={{ width: `${purchase.progress}%` }}
              />
            </div>
            <small style={{ display: 'block', marginTop: 8, color: 'var(--cp-muted)' }}>
              {purchase.completedLessonIds.length} / {allLessons.length}{' '}
              {t('lessons completed')}
            </small>
          </div>

          {modules.map(mod => {
            const isOpen = openModules[mod.id] !== false;
            return (
              <div key={mod.id} className="cportal-module">
                <button
                  type="button"
                  className="cportal-module-btn"
                  onClick={() =>
                    setOpenModules(prev => ({ ...prev, [mod.id]: !isOpen }))
                  }
                >
                  <span>{formatPortalLabel(mod.title, ar)}</span>
                  {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} className="cportal-rtl-flip" />}
                </button>
                {isOpen && (
                  <div className="cportal-lesson-list">
                    {mod.lessons.map(lesson => {
                      const done = purchase.completedLessonIds.includes(lesson.id);
                      const active = activeLesson?.id === lesson.id;
                      return (
                        <button
                          key={lesson.id}
                          type="button"
                          className={`cportal-lesson-item ${active ? 'active' : ''}`}
                          onClick={() => setSelectedLessonId(lesson.id)}
                        >
                          <span className={`cportal-lesson-check ${done ? 'done' : ''}`}>
                            <Check size={12} strokeWidth={3} />
                          </span>
                          <span className="cportal-lesson-copy">
                            <b>{formatPortalLabel(lesson.title, ar)}</b>
                            <small>
                              {t(lesson.kind)} · {t(lesson.duration || 'Self-paced')}
                            </small>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          {snap.instructor?.name && (
            <div style={{ padding: 18 }}>
              <small style={{ color: 'var(--cp-muted)', fontWeight: 700 }}>
                {t('INSTRUCTOR')}
              </small>
              <b style={{ display: 'block', marginTop: 4, fontSize: 14 }}>
                {snap.instructor.name}
              </b>
              {snap.instructor.bio && (
                <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--cp-muted)' }}>
                  {snap.instructor.bio}
                </p>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

function DigitalDeliveryWorkspace({
  purchase,
}: {
  purchase: CustomerPurchaseRecord;
}) {
  useUILanguage();
  const snap = purchase.productSnapshot;
  const ar = useUILanguage().startsWith('ar');
  const [busyAsset, setBusyAsset] = useState('');

  const handleDownload = async (asset: CustomerPortalAsset) => {
    if (purchase.preview || busyAsset) return;
    setBusyAsset(asset.id);
    try {
      const targetUrl = asset.storageId
        ? (await getPortalFile(purchase, asset.id)).url
        : asset.url;
      if (!/^https?:/i.test(targetUrl)) throw new Error('File is unavailable.');
      const link = document.createElement('a');
      link.href = targetUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.download = asset.name || 'download';
      link.click();
      await recordPortalAssetDownload(purchase, asset.id);
      showToast.success(t('Download recorded.'));
    } catch {
      showToast.error(t('Could not open file. Contact support if the issue persists.'));
    } finally {
      setBusyAsset('');
    }
  };

  return (
    <div>
      <div className="cportal-delivery-head">
        <div className="cportal-delivery-title">
          <span className="cportal-type-pill">{t('Digital Product')}</span>
          <h1>{snap.name}</h1>
          {snap.description && <p>{snap.description}</p>}
        </div>
      </div>

      <div className="cportal-two-col">
        <section className="cportal-panel-card">
          <div className="cportal-curriculum-head">
            <b style={{ fontSize: 15 }}>{t('Your Downloadable Files & Assets')}</b>
            <small style={{ display: 'block', marginTop: 4, color: 'var(--cp-muted)' }}>
              {t('Instant verified access · Downloads synced to your account')}
            </small>
          </div>

          <div className="cportal-vault-list">
            {snap.assets.length > 0 ? (
              snap.assets.map(asset => {
                const downloaded = purchase.downloadedAssetIds?.includes(asset.id);
                return (
                  <div key={asset.id} className="cportal-asset-row">
                    <div className="cportal-asset-info">
                      <span className="cportal-asset-icon">
                        <FileText size={19} />
                      </span>
                      <div>
                        <b>{formatPortalLabel(asset.name, ar)}</b>
                        <small>
                          {t(asset.resourceType || asset.mime || 'Digital File')} ·{' '}
                          {formatBytes(asset.size, ar)}
                          {downloaded ? ` · ${t('Downloaded')}` : ''}
                        </small>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="cportal-btn-primary"
                      disabled={!!busyAsset || purchase.preview}
                      onClick={() => void handleDownload(asset)}
                    >
                      <Download size={14} />
                      <span>{t(asset.resourceType ? 'Open Resource' : 'Download')}</span>
                    </button>
                  </div>
                );
              })
            ) : (
              <div className="cportal-asset-row">
                <div className="cportal-asset-info">
                  <span className="cportal-asset-icon">
                    <Layers size={19} />
                  </span>
                  <div>
                    <b>{snap.name} — {t('Complete Package')}</b>
                    <small>
                      {snap.fulfillment || t('Ready in your verified customer account')}
                    </small>
                  </div>
                </div>
                <span className="cportal-active-pill">
                  <Check size={11} strokeWidth={3} />
                  {t('Unlocked')}
                </span>
              </div>
            )}
          </div>
        </section>

        <aside className="cportal-panel-card">
          <div className="cportal-curriculum-head">
            <b style={{ fontSize: 15 }}>{t('License & Fulfillment Details')}</b>
          </div>
          <div className="cportal-info-list">
            <div className="cportal-info-row">
              <span>{t('Access Tier')}</span>
              <b>{localizeNode(snap.access || 'Lifetime access')}</b>
            </div>
            <div className="cportal-info-row">
              <span>{t('Total Downloads')}</span>
              <b>{purchase.downloadCount || 0}</b>
            </div>
            <div className="cportal-info-row">
              <span>{t('Order Reference')}</span>
              <b>{purchase.orderId.slice(0, 12).toUpperCase()}</b>
            </div>
            {snap.fulfillment && (
              <div style={{ paddingTop: 4 }}>
                <small style={{ color: 'var(--cp-muted)', fontWeight: 700 }}>
                  {t('DELIVERY NOTES')}
                </small>
                <p style={{ margin: '6px 0 0', fontSize: 13, lineHeight: 1.6 }}>
                  {snap.fulfillment}
                </p>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

function ServiceDeliveryWorkspace({
  purchase,
}: {
  purchase: CustomerPurchaseRecord;
}) {
  useUILanguage();
  const snap = purchase.productSnapshot;
  const steps = ['Order Confirmed', 'Session Scheduled', 'Completed'] as const;
  const currentStepIdx =
    purchase.serviceStatus === 'Completed'
      ? 2
      : purchase.serviceStatus === 'Session Scheduled' ||
          purchase.serviceStatus === 'In Progress'
        ? 1
        : 0;

  const handleMarkScheduled = async () => {
    if (purchase.preview) return;
    try {
      await updatePortalServiceStatus(purchase, new Date().toISOString());
      showToast.success(t('Session status updated to Scheduled.'));
    } catch (error) {
      showToast.error(backendError(error));
    }
  };

  return (
    <div>
      <div className="cportal-delivery-head">
        <div className="cportal-delivery-title">
          <span className="cportal-type-pill">{t('Booked Service')}</span>
          <h1>{snap.name}</h1>
          {snap.description && <p>{snap.description}</p>}
        </div>

        {snap.bookingUrl && !purchase.preview && (
          <a
            href={snap.bookingUrl}
            target={snap.bookingUrl.startsWith('http') ? '_blank' : undefined}
            rel="noopener noreferrer"
            className="cportal-btn-primary"
            onClick={() => {
              if (currentStepIdx === 0) void handleMarkScheduled();
            }}
          >
            <CalendarDays size={15} />
            <span>{t('Schedule Your Session')}</span>
          </a>
        )}
      </div>

      <div className="cportal-two-col">
        <section className="cportal-panel-card">
          <div className="cportal-curriculum-head">
            <b style={{ fontSize: 15 }}>{t('Service Fulfillment Tracker')}</b>
            <small style={{ display: 'block', marginTop: 4, color: 'var(--cp-muted)' }}>
              {t('Live status synced with your provider')}
            </small>
          </div>

          <div className="cportal-stepper">
            {steps.map((label, idx) => (
              <div
                key={label}
                className={`cportal-step ${
                  idx < currentStepIdx ? 'done' : idx === currentStepIdx ? 'current' : ''
                }`}
              >
                <span className="cportal-step-num">
                  {idx < currentStepIdx ? <Check size={12} strokeWidth={3} /> : idx + 1}
                </span>
                <b style={{ fontSize: 13 }}>{t(label)}</b>
                <small style={{ color: 'var(--cp-muted)', fontSize: 11.5 }}>
                  {idx === 0
                    ? t('Payment verified & service unlocked')
                    : idx === 1
                      ? t('Choose your preferred date & time')
                      : t('Session delivered & notes shared')}
                </small>
              </div>
            ))}
          </div>

          {!purchase.preview && <div style={{ padding: '0 20px 20px', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {snap.bookingUrl ? (
              <a
                href={snap.bookingUrl}
                target={snap.bookingUrl.startsWith('http') ? '_blank' : undefined}
                rel="noopener noreferrer"
                className="cportal-btn-primary"
              >
                <CalendarDays size={15} />
                <span>{t('Open Booking Calendar')}</span>
              </a>
            ) : (
              currentStepIdx === 0 && (
                <button
                  type="button"
                  className="cportal-btn-secondary"
                  disabled={purchase.preview} onClick={() => void handleMarkScheduled()}
                >
                  <CheckCircle2 size={15} />
                  <span>{t('Confirm Session Requested')}</span>
                </button>
              )
            )}
          </div>}
        </section>

        <aside className="cportal-panel-card">
          <div className="cportal-curriculum-head">
            <b style={{ fontSize: 15 }}>{t('Session Specifications')}</b>
          </div>
          <div className="cportal-info-list">
            <div className="cportal-info-row">
              <span>
                <Clock3 size={13} style={{ display: 'inline', marginInlineEnd: 6 }} />
                {t('Duration')}
              </span>
              <b>
                {snap.duration} {t('minutes')}
              </b>
            </div>
            <div className="cportal-info-row">
              <span>
                <MapPin size={13} style={{ display: 'inline', marginInlineEnd: 6 }} />
                {t('Delivery Mode')}
              </span>
              <b>{localizeNode(snap.serviceMode || 'Online')}</b>
            </div>
            {snap.provider && (
              <div className="cportal-info-row">
                <span>
                  <UserCheck size={13} style={{ display: 'inline', marginInlineEnd: 6 }} />
                  {t('Specialist')}
                </span>
                <b>{snap.provider}</b>
              </div>
            )}
            {snap.location && (
              <div className="cportal-info-row">
                <span>{t('Location')}</span>
                <b>{snap.location}</b>
              </div>
            )}
            {snap.fulfillment && (
              <div style={{ paddingTop: 4 }}>
                <small style={{ color: 'var(--cp-muted)', fontWeight: 700 }}>
                  {t('PREPARATION & INSTRUCTIONS')}
                </small>
                <p style={{ margin: '6px 0 0', fontSize: 13, lineHeight: 1.6 }}>
                  {snap.fulfillment}
                </p>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

function PortalPasswordDialog({ close }: { close: () => void }) {
  const language = useUILanguage();
  const ar = language.startsWith('ar');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') close();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [close]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError('');

    if (!currentPassword) {
      setError(ar ? 'يرجى إدخال كلمة المرور الحالية.' : translateText('Please enter your current password.'));
      return;
    }
    if (newPassword.length < 8) {
      setError(
        ar
          ? 'يجب أن تتكون كلمة المرور الجديدة من 8 أحرف على الأقل.'
          : translateText('New password must be at least 8 characters long.')
      );
      return;
    }
    if (currentPassword === newPassword) {
      setError(
        ar
          ? 'يرجى اختيار كلمة مرور جديدة مختلفة عن كلمة المرور الحالية.'
          : translateText('Choose a new password different from your current password.')
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(
        ar
          ? 'كلمتا المرور غير متطابقتين.'
          : translateText('The new passwords do not match.')
      );
      return;
    }

    setBusy(true);
    try {
      await firebaseSettingsRequest('/security/password', {
        currentPassword,
        newPassword,
      });
      showToast.success(
        ar
          ? 'تم تحديث كلمة المرور بنجاح.'
          : translateText('Your password was updated successfully.')
      );
      close();
    } catch (cause) {
      setError(backendError(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="cportal-modal-backdrop"
      role="presentation"
      onClick={e => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        className="cportal-modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cportal-password-title"
      >
        <div className="cportal-modal-header">
          <div className="cportal-modal-header-left">
            <div className="cportal-modal-icon-badge">
              <KeyRound size={20} className="stroke-[2.2]" />
            </div>
            <div>
              <h2 id="cportal-password-title" className="cportal-modal-title">
                {t('Change password')}
              </h2>
              <p className="cportal-modal-subtitle">
                {ar
                  ? 'أدخل كلمة المرور الحالية واختر كلمة مرور جديدة لحسابك.'
                  : translateText('Enter your current password and choose a new secure password.')}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="cportal-modal-close-btn"
            onClick={close}
            aria-label={t('Close')}
          >
            <X size={18} />
          </button>
        </div>

        {error && (
          <div className="cportal-password-error mt-4" role="alert">
            <span>{ar ? t(error) : error}</span>
          </div>
        )}

        <form className="cportal-modal-form" onSubmit={submit}>
          <div className="cportal-field-group">
            <label htmlFor="portal-current-pw" className="cportal-field-label">
              {t('Current password')} <span className="text-rose-500">*</span>
            </label>
            <div className="cportal-password-input-wrap">
              <input
                id="portal-current-pw"
                name="currentPassword"
                type={showCurrent ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={e => {
                  setCurrentPassword(e.target.value);
                  if (error) setError('');
                }}
                placeholder={ar ? 'أدخل كلمة المرور الحالية' : translateText('Enter your current password')}
                className="cportal-password-input"
              />
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setShowCurrent(v => !v)}
                aria-label={showCurrent ? t('Hide password') : t('Show password')}
                className="cportal-password-toggle"
              >
                {showCurrent ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <div className="cportal-field-group">
            <label htmlFor="portal-new-pw" className="cportal-field-label">
              {t('New password')} <span className="text-rose-500">*</span>
            </label>
            <div className="cportal-password-input-wrap">
              <input
                id="portal-new-pw"
                name="newPassword"
                type={showNew ? 'text' : 'password'}
                required
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
                value={newPassword}
                onChange={e => {
                  setNewPassword(e.target.value);
                  if (error) setError('');
                }}
                placeholder={ar ? '8 أحرف على الأقل' : translateText('At least 8 characters')}
                className="cportal-password-input"
              />
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setShowNew(v => !v)}
                aria-label={showNew ? t('Hide password') : t('Show password')}
                className="cportal-password-toggle"
              >
                {showNew ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <div className="cportal-field-group">
            <label htmlFor="portal-confirm-pw" className="cportal-field-label">
              {ar ? 'تأكيد كلمة المرور الجديدة' : translateText('Confirm new password')} <span className="text-rose-500">*</span>
            </label>
            <div className="cportal-password-input-wrap">
              <input
                id="portal-confirm-pw"
                name="confirmPassword"
                type={showConfirm ? 'text' : 'password'}
                required
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={e => {
                  setConfirmPassword(e.target.value);
                  if (error) setError('');
                }}
                placeholder={ar ? 'أعد كتابة كلمة المرور الجديدة' : translateText('Re-enter your new password')}
                className="cportal-password-input"
              />
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setShowConfirm(v => !v)}
                aria-label={showConfirm ? t('Hide password') : t('Show password')}
                className="cportal-password-toggle"
              >
                {showConfirm ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <p className="cportal-password-hint">
            {ar
              ? 'استخدم 8 أحرف على الأقل وتأكد من اختلافها عن كلمة المرور الحالية.'
              : translateText('Use at least 8 characters and make sure it differs from your current password.')}
          </p>

          <div className="cportal-modal-actions">
            <button
              type="button"
              className="cportal-btn-secondary"
              onClick={close}
              disabled={busy}
            >
              {ar ? 'إلغاء' : translateText('Cancel')}
            </button>
            <button
              type="submit"
              className="cportal-btn-primary cportal-submit-btn"
              disabled={busy}
            >
              {busy ? (ar ? 'جاري التحديث…' : translateText('Updating…')) : t('Change password')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function PortalReview({ purchase, owned, fallback }: { purchase: CustomerPurchaseRecord; owned: boolean; fallback?: ReviewSummary }) {
  const language = useUILanguage();
  const ar = language.startsWith('ar');
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [readError, setReadError] = useState('');
  const [summary, setSummary] = useState<ReviewSummary>();
  const live = useLiveReviews(purchase.tenantId, purchase.productId);
  const purchaseId = purchase.purchaseId;

  useEffect(() => {
    if (!owned) return;
    let active = true;
    void readPortalReviewSummary(purchaseId, purchase.tenantId, purchase.productId).then(
      result => {
        if (active && result && Array.isArray(result.reviews)) {
          setSummary(result);
        }
      },
      () => {
        if (active) setReadError('');
      }
    );
    return () => { active = false; };
  }, [owned, purchaseId]);

  const reviews =
    live && live.reviewsCount >= (summary?.reviewsCount || 0)
      ? live
      : (summary && Array.isArray(summary.reviews) ? summary : undefined) || fallback || reviewMetrics({});

  const ratingDescriptors: Record<number, { en: string; ar: string }> = {
    1: { en: 'Poor', ar: 'ضعيف' },
    2: { en: 'Fair', ar: 'مقبول' },
    3: { en: 'Good', ar: 'جيد' },
    4: { en: 'Very Good', ar: 'جيد جداً' },
    5: { en: 'Excellent', ar: 'ممتاز' },
  };

  const currentDisplayRating = hoverRating || rating;
  const ratingLabel = ratingDescriptors[currentDisplayRating]
    ? ar
      ? ratingDescriptors[currentDisplayRating].ar
      : ratingDescriptors[currentDisplayRating].en
    : '';

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!owned || purchase.preview || busy || sent) return;
    if (!rating || !comment.trim()) {
      setError(ar ? 'يرجى اختيار التقييم وكتابة رأيك.' : translateText('Please select a rating and write your review.'));
      return;
    }
    setError('');
    setBusy(true);
    try {
      setSummary(await submitPortalReview(purchase, rating, comment.trim()));
      setSent(true);
      showToast.success(ar ? 'شكراً لك! تم إرسال تقييمك بنجاح.' : translateText('Thank you! Your review has been submitted.'));
    } catch (cause) {
      setError(backendError(cause));
    } finally {
      setBusy(false);
    }
  }

  const reviewList = reviews.reviews || [];

  return (
    <section className="cportal-panel-card cportal-review" aria-label={t('Ratings & reviews')}>
      <header className="cportal-review-header">
        <div>
          <h2>{t('Ratings & reviews')}</h2>
          <p className="cportal-review-subtitle">
            {ar ? 'آراء العملاء وتقييمات التجربة التعليمية' : translateText('Student reviews and product experience feedback')}
          </p>
        </div>
        <RatingBadge product={reviews} />
      </header>

      <div className="cportal-review-grid">
        <div className="cportal-review-list-col">
          {readError && !live ? (
            <p className="cportal-password-error" role="alert">{readError}</p>
          ) : reviewList.length > 0 ? (
            <div className="cportal-review-cards">
              {reviewList.slice().reverse().map((review, idx) => (
                <article key={review.id || idx} className="cportal-review-card">
                  <div className="cportal-review-card-header">
                    <div className="cportal-review-author">
                      <div className="cportal-review-avatar">
                        {(review.author || 'U').charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <b>{review.author || (ar ? 'عميل موثق' : translateText('Verified Student'))}</b>
                        {review.createdAt && (
                          <time dateTime={review.createdAt}>
                            {Number.isFinite(Date.parse(review.createdAt))
                              ? new Date(review.createdAt).toLocaleDateString(language, { numberingSystem: 'latn' })
                              : ''}
                          </time>
                        )}
                      </div>
                    </div>
                    <div className="cportal-review-card-stars">
                      {[1, 2, 3, 4, 5].map(star => (
                        <Star
                          key={star}
                          size={13}
                          className={star <= review.rating ? 'cportal-star-filled' : 'cportal-star-empty'}
                        />
                      ))}
                    </div>
                  </div>
                  <p className="cportal-review-card-comment" dir="auto">{review.comment}</p>
                </article>
              ))}
            </div>
          ) : (
            <div className="cportal-review-empty">
              <div className="cportal-review-empty-icon">
                <Star size={24} className="stroke-[1.8]" />
              </div>
              <h3>{ar ? 'لا توجد تقييمات بعد' : translateText('No reviews yet')}</h3>
              <p>
                {ar
                  ? 'كن أول من يشارك رأيه حول هذا المنتج وساعد الآخرين في التعلم.'
                  : translateText('Be the first to share your experience and help fellow students.')}
              </p>
            </div>
          )}
        </div>

        <div className="cportal-review-form-col">
          {purchase.preview ? (
            <div className="cportal-review-notice-card">
              <p>{t('Customers can leave a rating and review after signing in.')}</p>
            </div>
          ) : sent || purchase.reviewedAt ? (
            <div className="cportal-review-success-card">
              <CheckCircle2 size={32} className="text-emerald-500 mb-2 shrink-0" />
              <h3>{ar ? 'شكراً لك على تقييمك!' : translateText('Thank you for your review!')}</h3>
              <p>
                {ar
                  ? 'تم تسجيل رأيك ومشاركته بنجاح.'
                  : translateText('Your review has been published and helps improve the course experience.')}
              </p>
            </div>
          ) : (
            <form className="cportal-review-form" onSubmit={submit}>
              <h3 className="cportal-review-form-title">
                {ar ? 'شارك تجربتك وتقييمك' : translateText('Share your rating & review')}
              </h3>

              <div className="cportal-star-picker">
                <label className="cportal-field-label">
                  {t('Your rating')} <span className="text-rose-500">*</span>
                </label>
                <div className="cportal-star-row" onMouseLeave={() => setHoverRating(0)}>
                  {[1, 2, 3, 4, 5].map(val => (
                    <button
                      key={val}
                      type="button"
                      disabled={busy}
                      onMouseEnter={() => setHoverRating(val)}
                      onClick={() => setRating(val)}
                      className="cportal-star-btn"
                      aria-label={`${val} ${t('out of 5 stars')}`}
                    >
                      <Star
                        size={24}
                        className={val <= currentDisplayRating ? 'cportal-star-filled' : 'cportal-star-empty'}
                      />
                    </button>
                  ))}
                  {ratingLabel && (
                    <span className="cportal-rating-tag">
                      {currentDisplayRating} / 5 · {ratingLabel}
                    </span>
                  )}
                </div>
              </div>

              <div className="cportal-field-group">
                <label htmlFor="portal-review-comment" className="cportal-field-label">
                  {t('Your review')} <span className="text-rose-500">*</span>
                </label>
                <div className="cportal-review-textarea-wrap">
                  <textarea
                    id="portal-review-comment"
                    required
                    name="comment"
                    maxLength={1000}
                    rows={4}
                    value={comment}
                    disabled={busy}
                    onChange={e => {
                      setComment(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder={
                      ar
                        ? 'ما الذي أعجبك في هذا المنتج؟ وما الذي يمكن تحسينه؟'
                        : translateText('What did you like most about this product? Share actionable feedback…')
                    }
                    className="cportal-review-textarea"
                  />
                  <div className="cportal-review-char-count">
                    {comment.length} / 1000
                  </div>
                </div>
              </div>

              {error && (
                <div className="cportal-password-error" role="alert">
                  <span>{ar ? t(error) : error}</span>
                </div>
              )}

              <button
                type="submit"
                className="cportal-btn-primary cportal-review-submit-btn"
                disabled={busy || !rating || !comment.trim()}
              >
                <Send size={15} className="shrink-0" />
                <span>{busy ? (ar ? 'جاري الإرسال…' : translateText('Submitting…')) : t('Submit review')}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
