import { useCurrency } from '../../context/CurrencyContext';
import { useMemo, useState } from 'react';
import {
  Wallet,
  TrendingUp,
  DollarSign,
  ArrowUpRight,
  ArrowDownLeft,
  CheckCircle2,
  Clock,
  Tag,
  Plus,
  Search,
  Download,
  ZoomIn,
  Eye,
  Sparkles,
  AlertCircle,
  Check,
  X,
  Layers,
  Percent,
  Gift,
  RefreshCw,
  Users,
  Wand2,
  Ticket,
  Copy,
  RotateCcw,
  Package,
  Zap,
} from 'lucide-react';
import {
  billing,
  isPendingGatewayRequest,
  PLATFORM,
  WALLET_CURRENCY,
  useRequests,
  useProviderCoupons,
  useProviderCommunicationWallets,
  useSubscribers,
  useWalletAnalytics,
  type BillingCoupon,
  type BillingRequest,
  type CouponScope,
  type CouponType,
  type WalletLedgerRow,
} from '../../backend/billing';
import { BookingSelect as DashboardSelect } from '../booking/BookingSelect';
import { Empty, Modal, Spinner, Stat, downloadCsv, useAction, useCopy, initials } from './ui';
import { getRawReceiptUrl, getReceiptFileName } from './ProviderPanels';
import { Pagination } from './Pagination';
import { usePagination } from './usePagination';
import { showToast } from '../../utils/toast';

interface AdminBillingHubProps {
  ownerId: string;
  isPlatform?: boolean;
}

type WalletHubTab = 'analytics' | 'pending' | 'ledger' | 'coupons';
type LedgerCategoryFilter = 'all' | 'topup' | 'plans' | 'addons' | 'automation';

const WALLET_TYPE_META: Record<
  string,
  { en: string; ar: string; tone: 'emerald' | 'indigo' | 'violet' | 'amber' }
> = {
  wallet_topup: { en: 'Wallet Top-Up', ar: 'شحن المحفظة', tone: 'emerald' },
  plan_payment: { en: 'Plan Payment', ar: 'سداد باقة', tone: 'indigo' },
  subscription_renewal: { en: 'Plan Renewal', ar: 'تجديد اشتراك', tone: 'indigo' },
  auto_renewal: { en: 'Auto-Renewal', ar: 'تجديد تلقائي', tone: 'indigo' },
  addon_purchase: { en: 'Add-on Purchase', ar: 'شراء إضافة', tone: 'violet' },
  auto_recharge: { en: 'Auto-Recharge', ar: 'شحن تلقائي', tone: 'amber' },
  manual_adjustment: { en: 'Adjustment', ar: 'تسوية إدارية', tone: 'amber' },
};

function isMessagingCarrierEntry(row: WalletLedgerRow): boolean {
  if (row.channel) return true;
  return row.usage_type === 'outbound_message' || row.usage_type === 'inbound_message';
}

function getWalletRowDelta(row: WalletLedgerRow): number {
  if (typeof row.amount === 'number' && row.amount !== 0) return row.amount;
  if (typeof row.customer_charge === 'number' && row.customer_charge !== 0) {
    return -Math.abs(row.customer_charge);
  }
  return 0;
}

export function AdminBillingHub({ ownerId, isPlatform = false }: AdminBillingHubProps) {
  const c = useCopy();
  const { formatPrice } = useCurrency();
  const walletAmount = (value: number, precision = 2) => formatPrice(value, WALLET_CURRENCY, precision);
  const { busy, run } = useAction();

  // Strictly wallet-scoped sub-tabs (no Meta/messaging tab)
  const [activeSubTab, setActiveSubTab] = useState<WalletHubTab>('analytics');

  // Analytics & ledger timeframe
  const [days, setDays] = useState<number>(30);
  const [analyticsRevision, setAnalyticsRevision] = useState<number>(0);
  const [referenceNow, setReferenceNow] = useState<number>(() => Date.now());

  // Live wallet data sources
  const { data: analytics, loading: analyticsLoading } = useWalletAnalytics(days, analyticsRevision);
  const { data: providerCommWallets } = useProviderCommunicationWallets(isPlatform ? PLATFORM : ownerId);
  const { data: subscribers } = useSubscribers(ownerId);
  const { data: allRequests } = useRequests('providerId', ownerId);
  const { data: coupons } = useProviderCoupons(ownerId);

  const subscriberDirectory = useMemo(() => {
    const map = new Map<string, { name: string; email: string }>();
    for (const sub of subscribers) {
      const sid = (sub as unknown as { subscriberId?: string }).subscriberId || sub.id;
      if (sid) {
        map.set(sid, {
          name: sub.subscriberName || sub.subscriberEmail || sid,
          email: sub.subscriberEmail || '',
        });
      }
    }
    for (const req of allRequests) {
      if (req.requesterId && !map.has(req.requesterId)) {
        map.set(req.requesterId, {
          name: req.requesterName || req.requesterEmail || req.requesterId,
          email: req.requesterEmail || '',
        });
      }
    }
    return map;
  }, [subscribers, allRequests]);

  const topupRequests = useMemo(
    () => allRequests.filter(r => r.type === 'wallet_topup' && !isPendingGatewayRequest(r)),
    [allRequests],
  );
  const pendingTopups = useMemo(
    () => topupRequests.filter(r => r.status === 'pending'),
    [topupRequests],
  );

  // Filter out messaging/carrier rows so Wallet strictly tracks wallet balances & usage
  const walletOnlyEntries = useMemo(() => {
    const cutoffMs = referenceNow - days * 86400000;
    return (analytics?.entries || []).filter(row => {
      if (isMessagingCarrierEntry(row)) return false;
      const ts = row.created_at ? new Date(row.created_at).getTime() : 0;
      return !ts || ts >= cutoffMs;
    });
  }, [analytics?.entries, days, referenceNow]);

  // Aggregate strictly wallet-scoped KPIs & category breakdown
  const walletOverview = useMemo(() => {
    const liveWallets = providerCommWallets.length
      ? providerCommWallets.map(w => ({
          id: w.id,
          available: Math.max(0, (w.balance ?? 0) - (w.held ?? 0)),
          lifetimeTopup: w.lifetimeTopup ?? 0,
          lifetimeSpent: w.lifetimeSpent ?? 0,
          autoRenew: Boolean(w.autoRenew),
          currency: w.currency || WALLET_CURRENCY,
        }))
      : (analytics?.accounts || []).map(a => {
          const raw = a as typeof a & { lifetimeTopup?: number; lifetimeSpent?: number };
          return {
            id: a.id,
            name: a.name,
            email: a.email,
            available: Math.max(0, (a.balance ?? 0) - (a.held ?? 0)),
            lifetimeTopup: raw.lifetimeTopup ?? 0,
            lifetimeSpent: raw.lifetimeSpent ?? a.total_spend ?? 0,
            autoRenew: false,
            currency: a.currency || WALLET_CURRENCY,
          };
        });

    const totalAvailable = liveWallets.reduce((sum, w) => sum + w.available, 0);
    const activeWalletsCount = liveWallets.filter(
      w => w.available > 0 || w.lifetimeTopup > 0 || w.lifetimeSpent > 0,
    ).length;

    let topupTotal = 0;
    let topupCount = 0;
    let plansTotal = 0;
    let plansCount = 0;
    let addonsTotal = 0;
    let addonsCount = 0;
    let autoTotal = 0;
    let autoCount = 0;

    for (const row of walletOnlyEntries) {
      const delta = getWalletRowDelta(row);
      if (row.usage_type === 'wallet_topup' || delta > 0) {
        topupTotal += Math.abs(delta);
        topupCount += 1;
      } else if (
        row.usage_type === 'plan_payment' ||
        row.usage_type === 'subscription_renewal' ||
        row.usage_type === 'auto_renewal'
      ) {
        plansTotal += Math.abs(delta);
        plansCount += 1;
      } else if (row.usage_type === 'addon_purchase') {
        addonsTotal += Math.abs(delta);
        addonsCount += 1;
      } else {
        autoTotal += Math.abs(delta);
        autoCount += 1;
      }
    }

    const periodTopups = topupTotal > 0 ? topupTotal : (analytics?.summary?.total_topups ?? 0);
    const periodConsumption = plansTotal + addonsTotal + autoTotal;
    const lifetimeSpentFallback = liveWallets.reduce((s, w) => s + w.lifetimeSpent, 0);
    const totalConsumption = periodConsumption > 0 ? periodConsumption : lifetimeSpentFallback;

    const categories = [
      {
        id: 'topup',
        label: c.t('Wallet Top-Ups', 'عمليات شحن المحفظة'),
        hint: c.t('Approved balance deposits & gateway top-ups', 'إيداعات الرصيد المعتمدة والشحن المباشر'),
        count: topupCount,
        amount: periodTopups,
        icon: ArrowDownLeft,
        barCls: 'bg-emerald-500',
        toneCls: 'text-emerald-600 bg-emerald-500/10 border-emerald-500/20 dark:text-emerald-400',
      },
      {
        id: 'plans',
        label: c.t('Plans & Renewals', 'الباقات وتجديد الاشتراكات'),
        hint: c.t('Plan checkouts & automatic cycle renewals', 'سداد الاشتراكات والتجديد الدوري من المحفظة'),
        count: plansCount,
        amount: plansTotal,
        icon: Layers,
        barCls: 'bg-indigo-500',
        toneCls: 'text-indigo-600 bg-indigo-500/10 border-indigo-500/20 dark:text-indigo-400',
      },
      {
        id: 'addons',
        label: c.t('Add-ons & Credit Packs', 'الإضافات وباقات الرصيد'),
        hint: c.t('Custom credits, extra seats, and tool unlocks', 'شراء الرصيد الإضافي والمقاعد والأدوات'),
        count: addonsCount,
        amount: addonsTotal,
        icon: Package,
        barCls: 'bg-violet-500',
        toneCls: 'text-violet-600 bg-violet-500/10 border-violet-500/20 dark:text-violet-400',
      },
      {
        id: 'automation',
        label: c.t('Auto-Recharge & Adjustments', 'الشحن التلقائي والتسويات'),
        hint: c.t('Low-balance recharges & admin adjustments', 'تمويل الرصيد التلقائي والتسويات الإدارية'),
        count: autoCount,
        amount: autoTotal,
        icon: Zap,
        barCls: 'bg-amber-500',
        toneCls: 'text-amber-600 bg-amber-500/10 border-amber-500/20 dark:text-amber-400',
      },
    ];
    const maxCatAmount = Math.max(1, ...categories.map(cat => cat.amount));

    const sortedWallets = [...liveWallets].sort(
      (a, b) => b.available - a.available || b.lifetimeSpent - a.lifetimeSpent,
    );

    return {
      totalAvailable,
      activeWalletsCount,
      totalWalletsCount: liveWallets.length,
      periodTopups,
      totalConsumption,
      categories,
      maxCatAmount,
      sortedWallets,
    };
  }, [providerCommWallets, analytics, walletOnlyEntries, c]);

  // Lightbox Zoom State
  const [zoomReceipt, setZoomReceipt] = useState<{ url: string; name?: string } | null>(null);

  // Reject Request Modal State
  const [rejectingRequest, setRejectingRequest] = useState<BillingRequest | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Create Coupon Modal State
  const [isCreateCouponOpen, setIsCreateCouponOpen] = useState(false);
  const [newCouponCode, setNewCouponCode] = useState('');
  const [newCouponType, setNewCouponType] = useState<CouponType>('percent');
  const [newCouponValue, setNewCouponValue] = useState<string>('15');
  const [newCouponScopes, setNewCouponScopes] = useState<CouponScope[]>(['wallet_topup', 'plan']);
  const [newCouponMaxRedemptions, setNewCouponMaxRedemptions] = useState<string>('50');
  const [newCouponExpiry, setNewCouponExpiry] = useState<string>('');
  const [newCouponDescription, setNewCouponDescription] = useState<string>('');
  const [couponFormError, setCouponFormError] = useState<string | null>(null);

  const generateCouponCode = (type: CouponType = newCouponType, valStr = newCouponValue): string => {
    const num = parseInt(valStr) || (type === 'percent' ? 15 : type === 'fixed' ? 10 : 25);
    const prefixes =
      type === 'credit_bonus'
        ? ['BONUS', 'EXTRA', 'PLUS', 'GIFT']
        : type === 'fixed'
        ? ['OFF', 'SAVE', 'CASH', 'DEAL']
        : ['SAVE', 'PROMO', 'DEAL', 'GOS'];
    const prefix = prefixes[Math.floor(Math.random() * prefixes.length)];
    const randomSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
    return `${prefix}${num}-${randomSuffix}`;
  };

  const openCreateCouponModal = () => {
    const generated = generateCouponCode('percent', '15');
    setNewCouponCode(generated);
    setNewCouponType('percent');
    setNewCouponValue('15');
    setNewCouponScopes(['wallet_topup', 'plan']);
    setNewCouponMaxRedemptions('50');
    setNewCouponExpiry('');
    setNewCouponDescription('');
    setCouponFormError(null);
    setIsCreateCouponOpen(true);
  };

  // View Coupon Details Modal State
  const [viewingCoupon, setViewingCoupon] = useState<BillingCoupon | null>(null);
  const [copiedCouponCode, setCopiedCouponCode] = useState<string | null>(null);

  const viewingCouponRedemptions = useMemo(() => {
    if (!viewingCoupon) return [];
    return allRequests.filter(
      r =>
        r.coupon?.id === viewingCoupon.id ||
        (r.coupon?.code && r.coupon.code.toUpperCase() === viewingCoupon.code.toUpperCase()),
    );
  }, [allRequests, viewingCoupon]);

  const uniqueUsersCount = useMemo(() => {
    if (!viewingCoupon) return 0;
    const users = new Set(
      viewingCouponRedemptions.map(
        r => r.requesterId || (r as any).account_id || (r as any).accountId || r.id,
      ),
    );
    return users.size || viewingCoupon.redemptions || 0;
  }, [viewingCoupon, viewingCouponRedemptions]);

  const totalCouponSavings = useMemo(() => {
    if (!viewingCoupon) return 0;
    return viewingCouponRedemptions.reduce((acc, r) => {
      const discount = r.coupon?.discount || (r as any).discountAmount || 0;
      return acc + (Number.isFinite(discount) ? discount : 0);
    }, 0);
  }, [viewingCoupon, viewingCouponRedemptions]);

  const totalCouponBonus = useMemo(() => {
    if (!viewingCoupon) return 0;
    return viewingCouponRedemptions.reduce((acc, r) => {
      const bonus = r.coupon?.bonus || 0;
      return acc + (Number.isFinite(bonus) ? bonus : 0);
    }, 0);
  }, [viewingCoupon, viewingCouponRedemptions]);

  const handleCopyCode = (code: string) => {
    void navigator.clipboard.writeText(code);
    setCopiedCouponCode(code);
    showToast.success(c.t('Coupon code copied to clipboard!', 'تم نسخ كود الخصم إلى الحافظة!'));
    setTimeout(() => setCopiedCouponCode(null), 2000);
  };

  // Ledger Filter State (Strictly Wallet & Usage — No Channels)
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState<LedgerCategoryFilter>('all');

  const handleApproveTopup = async (req: BillingRequest) => {
    await run(
      `approve_${req.id}`,
      async () => {
        await billing('decideRequest', { requestId: req.id, decision: 'approve' });
        setAnalyticsRevision(r => r + 1);
      },
      c.t('Top-up approved and credited to wallet.', 'تمت الموافقة على الشحن وإضافة الرصيد للمحفظة.'),
    );
  };

  const handleConfirmRejectTopup = async () => {
    if (!rejectingRequest) return;
    await run(
      `reject_${rejectingRequest.id}`,
      async () => {
        await billing('decideRequest', {
          requestId: rejectingRequest.id,
          decision: 'reject',
          reason: rejectReason.trim() || c.t('Payment verification failed', 'تعذر التحقق من الدفع'),
        });
        setRejectingRequest(null);
        setRejectReason('');
        setAnalyticsRevision(r => r + 1);
      },
      c.t('Request rejected.', 'تم رفض الطلب.'),
    );
  };

  const handleToggleCoupon = async (coupon: BillingCoupon) => {
    await run(`coupon_toggle_${coupon.id}`, async () => {
      await billing('setCouponActive', { couponId: coupon.id, active: !coupon.active });
    });
  };

  const handleArchiveCoupon = async (coupon: BillingCoupon) => {
    if (!confirm(c.t('Are you sure you want to archive this coupon?', 'هل أنت متأكد من أرشفة هذا الكوبون؟'))) return;
    await run(
      `coupon_archive_${coupon.id}`,
      async () => {
        await billing('archiveCoupon', { couponId: coupon.id });
      },
      c.t('Coupon archived.', 'تم أرشفة الكوبون بنجاح.'),
    );
  };

  const handleSaveNewCoupon = async () => {
    const code = newCouponCode.trim().toUpperCase();
    const val = parseFloat(newCouponValue);
    if (!code) {
      setCouponFormError(c.t('Please enter or auto-generate a valid coupon code.', 'يرجى إدخال أو توليد كود خصم صالح.'));
      return;
    }
    if (!Number.isFinite(val) || val <= 0) {
      setCouponFormError(c.t('Please enter a positive value for the coupon.', 'يرجى إدخال قيمة موجبة للخصم.'));
      return;
    }
    if (newCouponType === 'percent' && val > 100) {
      setCouponFormError(c.t('Percentage discount cannot exceed 100%.', 'لا يمكن أن تتجاوز نسبة الخصم 100%.'));
      return;
    }
    if (newCouponScopes.length === 0) {
      setCouponFormError(c.t('Please select at least one scope (Wallet, Plan, or Add-on).', 'يرجى اختيار نطاق واحد على الأقل للكوبون.'));
      return;
    }
    setCouponFormError(null);

    await run(
      'save_coupon',
      async () => {
        const couponPayload = {
          code,
          type: newCouponType,
          value: val,
          currency: 'EUR',
          appliesTo: newCouponScopes,
          maxRedemptions: parseInt(newCouponMaxRedemptions) || 100,
          perUserLimit: 1,
          expiresAt: newCouponExpiry ? new Date(newCouponExpiry).toISOString() : null,
          description: newCouponDescription.trim(),
          active: true,
        };

        await billing('saveCoupon', {
          coupon: couponPayload,
          ...couponPayload,
        });
        setIsCreateCouponOpen(false);
        setNewCouponCode('');
        setNewCouponValue('15');
        setNewCouponDescription('');
        setCouponFormError(null);
      },
      c.t('Coupon created successfully.', 'تم إنشاء كود الخصم بنجاح.'),
    );
  };

  const filteredLedgerEntries = useMemo(() => {
    const query = ledgerSearch.trim().toLowerCase();
    return walletOnlyEntries.filter(row => {
      const delta = getWalletRowDelta(row);
      if (ledgerTypeFilter === 'topup' && row.usage_type !== 'wallet_topup' && delta <= 0) return false;
      if (
        ledgerTypeFilter === 'plans' &&
        row.usage_type !== 'plan_payment' &&
        row.usage_type !== 'subscription_renewal' &&
        row.usage_type !== 'auto_renewal'
      ) {
        return false;
      }
      if (ledgerTypeFilter === 'addons' && row.usage_type !== 'addon_purchase') return false;
      if (
        ledgerTypeFilter === 'automation' &&
        row.usage_type !== 'auto_recharge' &&
        row.usage_type !== 'manual_adjustment'
      ) {
        return false;
      }
      if (query) {
        const subInfo = row.subscriber_id ? subscriberDirectory.get(row.subscriber_id) : undefined;
        const haystack = [
          row.id,
          row.description,
          row.usage_type,
          row.subscriber_id,
          subInfo?.name,
          subInfo?.email,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }, [walletOnlyEntries, ledgerTypeFilter, ledgerSearch, subscriberDirectory]);

  const ledgerResetKey = `${days}|${ledgerTypeFilter}|${ledgerSearch.trim()}`;
  const ledgerPagination = usePagination(filteredLedgerEntries, 10, ledgerResetKey);

  const renderLedgerTypePill = (row: WalletLedgerRow, delta: number) => {
    const meta = WALLET_TYPE_META[row.usage_type] || {
      en: delta > 0 ? 'Wallet Credit' : 'Wallet Deduction',
      ar: delta > 0 ? 'إضافة للمحفظة' : 'خصم من المحفظة',
      tone: delta > 0 ? ('emerald' as const) : ('indigo' as const),
    };
    const toneStyles = {
      emerald: 'bg-emerald-500/10 text-emerald-700 border-emerald-500/25 dark:text-emerald-300',
      indigo: 'bg-indigo-500/10 text-indigo-700 border-indigo-500/25 dark:text-indigo-300',
      violet: 'bg-purple-500/10 text-purple-700 border-purple-500/25 dark:text-purple-300',
      amber: 'bg-amber-500/10 text-amber-700 border-amber-500/25 dark:text-amber-300',
    };
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap ${toneStyles[meta.tone]}`}
      >
        {delta > 0 ? <ArrowDownLeft size={12} /> : <ArrowUpRight size={12} />}
        {c.t(meta.en, meta.ar)}
      </span>
    );
  };

  const handleExportCsv = () => {
    if (!filteredLedgerEntries.length) return;
    const headers = ['ID', 'Date', 'Subscriber', 'Type', 'Description', 'Amount', 'Balance After', 'Currency', 'Status'];
    const rows = filteredLedgerEntries.map(e => {
      const sub = e.subscriber_id ? subscriberDirectory.get(e.subscriber_id) : undefined;
      const delta = getWalletRowDelta(e);
      return [
        e.id,
        new Date(e.created_at).toISOString(),
        sub?.email || sub?.name || e.subscriber_id || '—',
        e.usage_type,
        e.description || '—',
        delta.toFixed(2),
        e.balance_after !== null && e.balance_after !== undefined ? Number(e.balance_after).toFixed(2) : '—',
        e.currency || WALLET_CURRENCY,
        e.status,
      ];
    });
    downloadCsv(`wallet_usage_ledger_${Date.now()}.csv`, headers, rows);
  };

  return (
    <div className="bl-wallet-hub space-y-5">
      {/* Sub-Tab Navigation & Period Bar */}
      <div className="bl-card" style={{ padding: '10px 14px' }}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="tablist"
            aria-label={c.t('Wallet sections', 'أقسام المحفظة')}
          >
            {(
              [
                {
                  id: 'analytics' as const,
                  icon: <TrendingUp size={15} />,
                  label: c.t('Overview & Wallet Usage', 'نظرة عامة واستهلاك المحفظة'),
                },
                {
                  id: 'pending' as const,
                  icon: <Clock size={15} />,
                  label: c.t('Pending Top-Ups', 'طلبات الشحن المعلقة'),
                  count: pendingTopups.length,
                },
                {
                  id: 'ledger' as const,
                  icon: <ArrowDownLeft size={15} />,
                  label: c.t('Wallet & Usage Ledger', 'سجل حركات المحفظة والاستهلاك'),
                },
                {
                  id: 'coupons' as const,
                  icon: <Tag size={15} />,
                  label: c.t('Coupons & Promo Codes', 'أكواد الخصم والترويج'),
                  count: coupons.filter(item => item.active).length || undefined,
                },
              ] as const
            ).map(item => {
              const active = activeSubTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveSubTab(item.id)}
                  className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition-all ${
                    active
                      ? 'bl-action-bg text-white shadow-xs'
                      : 'bl-color-muted hover:bg-slate-100 dark:hover:bg-slate-800/70 bl-option-hover'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {'count' in item && item.count !== undefined && item.count > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none ${
                        item.id === 'pending'
                          ? 'bg-amber-500 text-white'
                          : active
                          ? 'bg-white/20 text-white'
                          : 'bl-bg-soft bl-color-text'
                      }`}
                    >
                      {c.num(item.count)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {(activeSubTab === 'analytics' || activeSubTab === 'ledger') && (
            <div className="inline-flex items-center gap-2">
              <span className="text-xs font-semibold bl-color-muted whitespace-nowrap">
                {c.t('Period:', 'الفترة:')}
              </span>
              <DashboardSelect
                className="bl-input"
                style={{ width: 156, minHeight: 36, height: 36 }}
                aria-label={c.t('Time period', 'الفترة الزمنية')}
                value={String(days)}
                onChange={e => {
                  setReferenceNow(Date.now());
                  setDays(Number(e.target.value));
                }}
              >
                <option value="7">{c.t('Last 7 Days', 'آخر 7 أيام')}</option>
                <option value="30">{c.t('Last 30 Days', 'آخر 30 يومًا')}</option>
                <option value="90">{c.t('Last 90 Days', 'آخر 90 يومًا')}</option>
                <option value="365">{c.t('Last 12 Months', 'آخر 12 شهرًا')}</option>
              </DashboardSelect>
            </div>
          )}
        </div>
      </div>

      {/* Sub-Tab 1: Overview & Wallet Usage */}
      {activeSubTab === 'analytics' && (
        <div className="space-y-5">
          <div className="bl-stats" aria-busy={analyticsLoading}>
            <Stat
              icon={<Wallet size={18} />}
              tone="violet"
              label={c.t('Available Wallet Balances', 'إجمالي أرصدة المحافظ المتاحة')}
              value={<bdi dir="ltr">{walletAmount(walletOverview.totalAvailable, 2)}</bdi>}
              hint={c.t(
                `${walletOverview.activeWalletsCount} active wallets`,
                `${c.num(walletOverview.activeWalletsCount)} محفظة نشطة`,
              )}
            />
            <Stat
              icon={<ArrowDownLeft size={18} />}
              tone="green"
              label={c.t('Total Top-Ups', 'إجمالي عمليات الشحن')}
              value={<bdi dir="ltr">{walletAmount(walletOverview.periodTopups, 2)}</bdi>}
              hint={c.t(
                `Approved deposits (${days}d)`,
                `إيداعات المحفظة المعتمدة (${c.num(days)} يوم)`,
              )}
            />
            <Stat
              icon={<TrendingUp size={18} />}
              label={c.t('Wallet Consumption', 'إجمالي استهلاك المحفظة')}
              value={<bdi dir="ltr">{walletAmount(walletOverview.totalConsumption, 2)}</bdi>}
              hint={c.t(
                'Plans, renewals, add-ons & auto-recharge',
                'سداد الباقات والتجديدات والإضافات والشحن التلقائي',
              )}
            />
            <Stat
              icon={<Clock size={18} />}
              tone="amber"
              label={c.t('Pending Top-Ups', 'طلبات الشحن المعلقة')}
              value={c.num(pendingTopups.length)}
              hint={
                pendingTopups.length > 0
                  ? c.t('Receipts awaiting your review', 'إيصالات بانتظار المراجعة والاعتماد')
                  : c.t('All top-up requests reviewed', 'تمت مراجعة كافة طلبات الشحن')
              }
            />
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Wallet Usage Breakdown by Category */}
            <section className="bl-card lg:col-span-5">
              <header className="bl-card-head">
                <div>
                  <h3>
                    <Layers size={16} />
                    {c.t('Usage Breakdown by Category', 'توزيع حركة واستهلاك المحفظة')}
                  </h3>
                  <p>
                    {c.t(
                      'Deposits and wallet deductions across plans, renewals, and add-ons.',
                      'توزيع عمليات الشحن والخصم عبر الباقات والتجديدات والإضافات.',
                    )}
                  </p>
                </div>
              </header>
              <div className="bl-card-body space-y-3.5">
                {walletOverview.categories.map(cat => {
                  const Icon = cat.icon;
                  const pct =
                    cat.amount > 0
                      ? Math.max(6, Math.round((cat.amount / walletOverview.maxCatAmount) * 100))
                      : 0;
                  return (
                    <div
                      key={cat.id}
                      className="rounded-xl border bl-border bl-bg-soft p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${cat.toneCls}`}
                          >
                            <Icon size={15} />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-bold bl-color-text truncate">
                              {cat.label}
                            </div>
                            <div className="text-[11px] bl-color-muted truncate">{cat.hint}</div>
                          </div>
                        </div>
                        <div className="text-end shrink-0">
                          <div className="font-mono text-xs font-extrabold bl-color-text">
                            <bdi dir="ltr">{walletAmount(cat.amount, 2)}</bdi>
                          </div>
                          <div className="text-[10px] font-semibold bl-color-muted">
                            {c.num(cat.count)} {c.t('txns', 'عملية')}
                          </div>
                        </div>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${cat.barCls}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Subscriber Wallets Table */}
            <section className="bl-card lg:col-span-7">
              <header className="bl-card-head">
                <div>
                  <h3>
                    <Users size={16} />
                    {c.t('Subscriber Wallets & Usage', 'أرصدة واستهلاك محافظ المشتركين')}
                    <span className="bl-count">{c.num(walletOverview.sortedWallets.length)}</span>
                  </h3>
                  <p>
                    {c.t(
                      'Live balances, cumulative top-ups, and total consumption per account.',
                      'الأرصدة المتاحة وإجمالي الشحن والاستهلاك لكل حساب مشترك.',
                    )}
                  </p>
                </div>
              </header>

              {walletOverview.sortedWallets.length > 0 ? (
                <div className="bl-table-wrap">
                  <table className="bl-table" style={{ minWidth: 560 }}>
                    <thead>
                      <tr>
                        <th>{c.t('Subscriber', 'المشترك')}</th>
                        <th style={{ textAlign: 'end' }}>{c.t('Available', 'المتاح')}</th>
                        <th style={{ textAlign: 'end' }}>{c.t('Top-Ups', 'إجمالي الشحن')}</th>
                        <th style={{ textAlign: 'end' }}>{c.t('Spent', 'المستهلك')}</th>
                        <th style={{ textAlign: 'center' }}>{c.t('Auto-Renew', 'تجديد تلقائي')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {walletOverview.sortedWallets.slice(0, 8).map(w => {
                        const info = subscriberDirectory.get(w.id);
                        const displayName =
                          info?.name || (w.id.length > 14 ? `${w.id.slice(0, 12)}…` : w.id);
                        return (
                          <tr key={w.id}>
                            <td>
                              <div className="bl-name">
                                <span className="bl-avatar">{initials(displayName)}</span>
                                <div>
                                  <b>{displayName}</b>
                                  {info?.email && <small dir="ltr">{info.email}</small>}
                                </div>
                              </div>
                            </td>
                            <td className="num" style={{ textAlign: 'end' }}>
                              <bdi dir="ltr">{c.money(w.available, w.currency)}</bdi>
                            </td>
                            <td className="num pos" style={{ textAlign: 'end' }}>
                              <bdi dir="ltr">{c.money(w.lifetimeTopup, w.currency)}</bdi>
                            </td>
                            <td className="num" style={{ textAlign: 'end' }}>
                              <bdi dir="ltr">{c.money(w.lifetimeSpent, w.currency)}</bdi>
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              <span className={`bl-pill plain ${w.autoRenew ? 'green' : ''}`}>
                                {w.autoRenew ? c.t('Enabled', 'مفعل') : c.t('Off', 'متوقف')}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <Empty
                  icon={<Wallet size={22} />}
                  title={c.t('No active subscriber wallets yet', 'لا توجد محافظ مشتركين نشطة بعد')}
                  text={c.t(
                    'Subscriber wallets appear here once clients top up or pay via wallet.',
                    'تظهر محافظ المشتركين هنا فور قيام العملاء بشحن الرصيد أو الدفع من المحفظة.',
                  )}
                />
              )}
            </section>
          </div>
        </div>
      )}

      {/* Sub-Tab 2: Pending Top-Up Requests */}
      {activeSubTab === 'pending' && (
        <section className="bl-card">
          <header className="bl-card-head">
            <div>
              <h2>
                <Clock size={17} />
                {c.t('Pending Wallet Top-Up Requests', 'طلبات شحن المحفظة المعلقة')}
                <span className="bl-count">{c.num(pendingTopups.length)}</span>
              </h2>
              <p>
                {c.t(
                  'Verify transfer receipts and approve balance deposits into subscriber wallets.',
                  'راجع إيصالات التحويل واعتمد إضافة الرصيد مباشرة إلى محافظ المشتركين.',
                )}
              </p>
            </div>
          </header>

          {pendingTopups.length > 0 ? (
            <div className="divide-y bl-divide px-5">
              {pendingTopups.map(req => {
                const receiptUrl = getRawReceiptUrl(req);
                const receiptName = getReceiptFileName(req);
                return (
                  <div
                    key={req.id}
                    className="py-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      {receiptUrl ? (
                        <button
                          type="button"
                          onClick={() => setZoomReceipt({ url: receiptUrl, name: receiptName })}
                          className="w-14 h-14 rounded-xl border bl-border overflow-hidden shrink-0 cursor-pointer relative group p-0 bg-transparent"
                          title={c.t('Click to zoom receipt', 'انقر لتكبير الإيصال')}
                        >
                          <img
                            src={receiptUrl}
                            alt="Receipt"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                          />
                          <span className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity text-white">
                            <ZoomIn size={16} />
                          </span>
                        </button>
                      ) : (
                        <div className="w-14 h-14 rounded-xl bl-bg-soft bl-color-muted flex items-center justify-center shrink-0 border bl-border">
                          <Wallet size={20} />
                        </div>
                      )}

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold bl-color-text">
                            {req.requesterName || req.requesterEmail || req.requesterId}
                          </span>
                          <span className="bl-pill violet plain">
                            {req.paymentMethod || c.t('Manual Transfer', 'تحويل يدوي')}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs bl-color-muted mt-1">
                          <span>
                            {c.t('Date:', 'التاريخ:')} {c.date(req.createdAt)}
                          </span>
                          {req.transactionId && (
                            <span className="font-mono">
                              {c.t('Ref:', 'رقم المرجع:')} <bdi dir="ltr">{req.transactionId}</bdi>
                            </span>
                          )}
                          {req.coupon && (
                            <span className="text-emerald-600 dark:text-emerald-400 font-bold inline-flex items-center gap-1">
                              <Tag size={11} />
                              {req.coupon.code}
                            </span>
                          )}
                        </div>

                        {req.note && (
                          <p className="text-xs bl-color-muted mt-1 italic">“{req.note}”</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-4 self-end md:self-center shrink-0">
                      <div className="text-end">
                        <div className="text-sm font-extrabold bl-color-text font-mono">
                          <bdi dir="ltr">
                            {c.money(
                              (req as any).price ?? req.totalAmount ?? req.total ?? 0,
                              req.plan?.currency ?? WALLET_CURRENCY,
                            )}
                          </bdi>
                        </div>
                        <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold font-mono">
                          {c.t('Wallet credit:', 'يُضاف للمحفظة:')}{' '}
                          <bdi dir="ltr">
                            {walletAmount(
                              req.creditAmount ?? (req as any).credits ?? req.totalAmount ?? req.total ?? 0,
                            )}
                          </bdi>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleApproveTopup(req)}
                          disabled={busy === `approve_${req.id}`}
                          className="bl-btn sm primary"
                        >
                          {busy === `approve_${req.id}` ? <Spinner size={13} /> : <CheckCircle2 size={14} />}
                          <span>{c.t('Approve', 'موافقة')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setRejectingRequest(req)}
                          disabled={busy === `approve_${req.id}`}
                          className="bl-btn sm danger"
                        >
                          <X size={14} />
                          <span>{c.t('Reject', 'رفض')}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <Empty
              icon={<CheckCircle2 size={22} />}
              title={c.t('No pending top-up requests', 'لا توجد طلبات شحن معلقة حاليًا')}
              text={c.t(
                'New manual transfer top-ups submitted by subscribers will appear here for verification.',
                'ستظهر طلبات شحن المحفظة عبر التحويل البنكي أو المحافظ الإلكترونية هنا للمراجعة.',
              )}
            />
          )}
        </section>
      )}

      {/* Sub-Tab 3: Wallet & Usage Ledger */}
      {activeSubTab === 'ledger' && (
        <section className="bl-card">
          <header className="bl-card-head">
            <div>
              <h2>
                <ArrowDownLeft size={17} />
                {c.t('Wallet & Usage Ledger', 'سجل حركات المحفظة والاستهلاك')}
                {!analyticsLoading && <span className="bl-count">{c.num(filteredLedgerEntries.length)}</span>}
              </h2>
              <p>
                {c.t(
                  'Complete audit log of wallet top-ups, plan & add-on payments, auto-renewals, and adjustments.',
                  'سجل مالي كامل لعمليات شحن المحفظة وسداد الباقات والإضافات والتجديد التلقائي والتسويات.',
                )}
              </p>
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredLedgerEntries.length === 0}
              className="bl-btn"
            >
              <Download size={14} />
              <span>{c.t('Export CSV', 'تصدير كملف CSV')}</span>
            </button>
          </header>

          {/* Clean Horizontal Filter Bar */}
          <div className="bl-card-body bl-credit-filters">
            <label className="bl-search">
              <Search size={15} />
              <input
                type="search"
                value={ledgerSearch}
                onChange={e => setLedgerSearch(e.target.value)}
                aria-label={c.t('Search wallet transactions', 'بحث في حركات المحفظة')}
                placeholder={c.t(
                  'Search by description, subscriber, or reference…',
                  'ابحث بالوصف أو المشترك أو المرجع…',
                )}
                className="bl-input"
              />
            </label>

            <DashboardSelect
              className="bl-input"
              style={{ width: 220 }}
              aria-label={c.t('Transaction type', 'نوع العملية')}
              value={ledgerTypeFilter}
              onChange={e => setLedgerTypeFilter(e.target.value as LedgerCategoryFilter)}
            >
              <option value="all">{c.t('All Wallet Activity', 'جميع حركات المحفظة')}</option>
              <option value="topup">{c.t('Wallet Top-Ups', 'عمليات الشحن فقط')}</option>
              <option value="plans">{c.t('Plans & Renewals', 'الباقات والتجديدات')}</option>
              <option value="addons">{c.t('Add-ons & Credit Packs', 'الإضافات وشراء الرصيد')}</option>
              <option value="automation">{c.t('Auto-Recharge & Adjustments', 'الشحن التلقائي والتسويات')}</option>
            </DashboardSelect>

            {(ledgerSearch.trim() || ledgerTypeFilter !== 'all') && (
              <button
                type="button"
                className="bl-btn ghost"
                onClick={() => {
                  setLedgerSearch('');
                  setLedgerTypeFilter('all');
                }}
              >
                <RotateCcw size={14} />
                {c.t('Reset', 'إعادة ضبط')}
              </button>
            )}
          </div>

          {analyticsLoading ? (
            <div className="bl-loading" role="status">
              <Spinner />
              <span>{c.t('Loading wallet ledger…', 'جارٍ تحميل سجل المحفظة…')}</span>
            </div>
          ) : filteredLedgerEntries.length > 0 ? (
            <>
              <div className="bl-table-wrap">
                <table className="bl-table">
                  <thead>
                    <tr>
                      <th>{c.t('Date & Time', 'التاريخ والوقت')}</th>
                      <th>{c.t('Subscriber', 'المشترك')}</th>
                      <th>{c.t('Type', 'النوع')}</th>
                      <th>{c.t('Description', 'الوصف')}</th>
                      <th style={{ textAlign: 'end' }}>{c.t('Amount', 'المبلغ')}</th>
                      <th style={{ textAlign: 'end' }}>{c.t('Balance After', 'الرصيد بعد')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ledgerPagination.rows.map(entry => {
                      const delta = getWalletRowDelta(entry);
                      const isCredit = delta > 0;
                      const subInfo = entry.subscriber_id
                        ? subscriberDirectory.get(entry.subscriber_id)
                        : undefined;
                      const cur = entry.currency || WALLET_CURRENCY;
                      return (
                        <tr key={entry.id}>
                          <td style={{ whiteSpace: 'nowrap', color: 'var(--bl-muted)' }}>
                            {c.dateTime(entry.created_at)}
                          </td>
                          <td>
                            {subInfo ? (
                              <div className="bl-name">
                                <div>
                                  <b>{subInfo.name}</b>
                                  {subInfo.email && subInfo.email !== subInfo.name && (
                                    <small dir="ltr">{subInfo.email}</small>
                                  )}
                                </div>
                              </div>
                            ) : (
                              <span className="font-mono text-xs bl-color-muted">
                                {entry.subscriber_id
                                  ? entry.subscriber_id.length > 14
                                    ? `${entry.subscriber_id.slice(0, 12)}…`
                                    : entry.subscriber_id
                                  : '—'}
                              </span>
                            )}
                          </td>
                          <td>{renderLedgerTypePill(entry, delta)}</td>
                          <td style={{ color: 'var(--bl-text)', maxWidth: 320 }}>
                            {entry.description ||
                              WALLET_TYPE_META[entry.usage_type]?.[c.ar ? 'ar' : 'en'] ||
                              entry.usage_type}
                          </td>
                          <td
                            className={`num ${isCredit ? 'pos' : delta < 0 ? 'neg' : ''}`}
                            style={{ textAlign: 'end', whiteSpace: 'nowrap' }}
                          >
                            <bdi dir="ltr">
                              {isCredit ? '+' : ''}
                              {c.money(delta, cur)}
                            </bdi>
                          </td>
                          <td className="num" style={{ textAlign: 'end', whiteSpace: 'nowrap' }}>
                            <bdi dir="ltr">
                              {entry.balance_after !== null && entry.balance_after !== undefined
                                ? c.money(entry.balance_after, cur)
                                : '—'}
                            </bdi>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <Pagination {...ledgerPagination} />
            </>
          ) : (
            <Empty
              icon={<Wallet size={22} />}
              title={c.t('No wallet transactions found', 'لا توجد حركات محفظة مطابقة')}
              text={c.t(
                'Adjust your search or timeframe filters to view wallet deposits and usage.',
                'عدّل خيارات البحث أو الفترة الزمنية لعرض عمليات الشحن والاستهلاك.',
              )}
            />
          )}
        </section>
      )}

      {/* Sub-Tab 4: Coupons & Promo Codes */}
      {activeSubTab === 'coupons' && (
        <section className="bl-card">
          <header className="bl-card-head">
            <div>
              <h2>
                <Tag size={17} />
                {c.t('Coupon & Promo Code Management', 'إدارة كوبونات الخصم والعروض')}
                <span className="bl-count">{c.num(coupons.length)}</span>
              </h2>
              <p>
                {c.t(
                  'Create discounts and bonus wallet balance offers for top-ups, plans, and add-ons.',
                  'أنشئ خصومات أو رصيدًا إضافيًا عند شحن المحفظة أو الاشتراك في الباقات والإضافات.',
                )}
              </p>
            </div>

            <button type="button" onClick={openCreateCouponModal} className="bl-btn primary">
              <Plus size={15} />
              <span>{c.t('Create Coupon Code', 'إنشاء كود خصم جديد')}</span>
            </button>
          </header>

          {coupons.length > 0 ? (
            <div className="divide-y bl-divide px-5">
              {coupons.map(cpn => {
                const uses = cpn.redemptions ?? 0;
                const maxUses = cpn.maxRedemptions || 100;
                const pct = Math.min(100, Math.round((uses / maxUses) * 100));

                return (
                  <div
                    key={cpn.id}
                    className="py-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4"
                  >
                    <div className="space-y-2 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => handleCopyCode(cpn.code)}
                          className="px-2.5 py-1 rounded-lg bl-bg-accent border bl-border-accent font-mono font-bold text-sm bl-color-accent transition-all inline-flex items-center gap-1.5 cursor-pointer"
                          title={c.t('Click to copy coupon code', 'انقر لنسخ كود الخصم')}
                        >
                          <bdi dir="ltr">{cpn.code}</bdi>
                          {copiedCouponCode === cpn.code ? (
                            <Check size={13} className="text-emerald-500" />
                          ) : (
                            <Copy size={13} />
                          )}
                        </button>
                        <span className="bl-pill violet plain">
                          <bdi dir="ltr">
                            {cpn.type === 'percent'
                              ? `${cpn.value}% OFF`
                              : cpn.type === 'fixed'
                              ? `${walletAmount(cpn.value, 0)} OFF`
                              : `+${walletAmount(cpn.value, 0)} BONUS`}
                          </bdi>
                        </span>
                        <span className={`bl-pill ${cpn.active ? 'green' : 'plain'}`}>
                          {cpn.active ? c.t('Active', 'مفعل') : c.t('Paused', 'متوقف')}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs bl-color-muted">
                        <span>
                          {c.t('Scope:', 'النطاق:')}{' '}
                          {(cpn.appliesTo || [])
                            .map(s =>
                              s === 'wallet_topup'
                                ? c.t('Wallet Top-Up', 'شحن المحفظة')
                                : s === 'plan'
                                ? c.t('Plans', 'الباقات')
                                : c.t('Add-ons', 'الإضافات'),
                            )
                            .join(' · ') || c.t('All', 'الكل')}
                        </span>
                        <span>·</span>
                        <span className="font-semibold bl-color-text">
                          {c.t('Uses:', 'الاستخدام:')} <bdi dir="ltr">{uses} / {maxUses}</bdi> ({pct}%)
                        </span>
                        {cpn.expiresAt && (
                          <>
                            <span>·</span>
                            <span>
                              {c.t('Expires:', 'ينتهي:')} {c.date(cpn.expiresAt)}
                            </span>
                          </>
                        )}
                      </div>

                      <div className="w-full max-w-xs h-1.5 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            pct >= 90 ? 'bg-amber-500' : 'bl-action-bg'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>

                      {cpn.description && (
                        <p className="text-xs bl-color-muted line-clamp-1">{cpn.description}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopyCode(cpn.code)}
                        className="bl-btn sm"
                      >
                        {copiedCouponCode === cpn.code ? (
                          <>
                            <Check size={13} className="text-emerald-500" />
                            <span>{c.t('Copied!', 'تم النسخ!')}</span>
                          </>
                        ) : (
                          <>
                            <Copy size={13} />
                            <span>{c.t('Copy', 'نسخ')}</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => setViewingCoupon(cpn)}
                        className="bl-btn sm success"
                      >
                        <Eye size={13} />
                        <span>{c.t('View Details', 'عرض التفاصيل')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleToggleCoupon(cpn)}
                        className="bl-btn sm"
                      >
                        {cpn.active ? c.t('Deactivate', 'تعطيل') : c.t('Activate', 'تفعيل')}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleArchiveCoupon(cpn)}
                        className="bl-btn sm danger"
                      >
                        {c.t('Archive', 'أرشفة')}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <Empty
              icon={<Tag size={22} />}
              title={c.t('No coupon codes created yet', 'لم يتم إنشاء أي أكواد خصم بعد')}
              text={c.t(
                'Launch promotional discounts or wallet top-up bonuses for your subscribers.',
                'أنشئ أكواد خصم أو رصيدًا إضافيًا لتشجيع المشتركين على شحن المحفظة والترقية.',
              )}
              action={
                <button type="button" onClick={openCreateCouponModal} className="bl-btn primary sm">
                  <Plus size={14} />
                  <span>{c.t('Create First Coupon', 'إنشاء أول كود خصم')}</span>
                </button>
              }
            />
          )}
        </section>
      )}

      {/* Lightbox Zoom Receipt Modal */}
      {zoomReceipt && (
        <div
          className="fixed inset-0 z-[100] bg-black/80 flex items-center justify-center p-4"
          onClick={() => setZoomReceipt(null)}
        >
          <div className="relative max-w-3xl max-h-[90vh]">
            <img
              src={zoomReceipt.url}
              alt="Receipt preview zoomed"
              className="max-w-full max-h-[90vh] object-contain rounded-xl"
            />
            <button
              type="button"
              onClick={() => setZoomReceipt(null)}
              className="absolute -top-3 -right-3 w-8 h-8 bg-white dark:bg-slate-800 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 shadow-lg"
            >
              <X size={18} />
            </button>
          </div>
        </div>
      )}

      {/* Reject Request Reason Modal */}
      {rejectingRequest && (
        <Modal
          title={c.t('Reject Top-Up Request', 'رفض طلب شحن الرصيد')}
          onClose={() => setRejectingRequest(null)}
          footer={
            <>
              <button type="button" className="bl-btn" onClick={() => setRejectingRequest(null)}>
                {c.t('Cancel', 'إلغاء')}
              </button>
              <button
                type="button"
                className="bl-btn danger"
                onClick={() => void handleConfirmRejectTopup()}
                disabled={busy === `reject_${rejectingRequest.id}`}
              >
                {busy === `reject_${rejectingRequest.id}` ? (
                  <Spinner size={14} />
                ) : (
                  c.t('Confirm Rejection', 'تأكيد الرفض')
                )}
              </button>
            </>
          }
        >
          <div className="space-y-4">
            <p className="text-xs bl-color-muted">
              {c.t(
                'Rejecting this request will release any associated coupon redemption and notify the subscriber.',
                'سيؤدي رفض هذا الطلب إلى إلغاء حجز كود الخصم وإشعار المشترك بسبب الرفض.',
              )}
            </p>
            <label className="bl-field">
              <span>{c.t('Reason for Rejection (Optional)', 'سبب الرفض (اختياري)')}</span>
              <input
                type="text"
                value={rejectReason}
                onChange={e => setRejectReason(e.target.value)}
                placeholder={c.t(
                  'e.g. Unclear receipt, incorrect amount…',
                  'مثال: الإيصال غير واضح، المبلغ غير مطابق…',
                )}
                className="bl-input"
              />
            </label>
          </div>
        </Modal>
      )}

      {/* Create Coupon Modal */}
      {isCreateCouponOpen && (
        <Modal
          wide={true}
          title={c.t('Create New Promo Coupon', 'إنشاء كود خصم وترويج جديد')}
          subtitle={c.t(
            'Generate custom vouchers and incentives for wallet top-ups, plans, and add-ons.',
            'أنشئ كوبونات ترويجية وحوافز لشحن المحفظة والاشتراك في الباقات والإضافات.',
          )}
          icon={<Tag size={18} />}
          onClose={() => {
            setIsCreateCouponOpen(false);
            setCouponFormError(null);
          }}
          footer={
            <>
              <button
                type="button"
                className="bl-btn"
                onClick={() => {
                  setIsCreateCouponOpen(false);
                  setCouponFormError(null);
                }}
              >
                {c.t('Cancel', 'إلغاء')}
              </button>
              <button
                type="button"
                className="bl-btn primary"
                onClick={() => void handleSaveNewCoupon()}
                disabled={busy === 'save_coupon'}
              >
                {busy === 'save_coupon' ? (
                  <>
                    <Spinner size={14} />
                    <span>{c.t('Publishing...', 'جارٍ النشر...')}</span>
                  </>
                ) : (
                  <>
                    <Sparkles size={14} />
                    <span>{c.t('Save & Publish Coupon', 'حفظ ونشر الكود')}</span>
                  </>
                )}
              </button>
            </>
          }
        >
          <div className="space-y-5">
            {couponFormError && (
              <div className="bl-banner danger" role="alert">
                <AlertCircle size={16} />
                <p>{couponFormError}</p>
                <button
                  type="button"
                  onClick={() => setCouponFormError(null)}
                  className="bl-btn icon ghost sm"
                  aria-label="Dismiss"
                >
                  <X size={14} />
                </button>
              </div>
            )}

            {/* Live Voucher Preview */}
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-purple-900 via-indigo-950 to-slate-900 p-5 text-white shadow-lg border border-purple-500/30">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
                <div className="sm:col-span-2 space-y-2 border-b sm:border-b-0 sm:border-e border-dashed border-white/15 pb-4 sm:pb-0 sm:pe-4">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase bg-purple-500/30 text-purple-200 border border-purple-400/30">
                      <Sparkles size={11} className="text-amber-400" />
                      {c.t('Live Ticket Preview', 'معاينة تذكرة الكوبون')}
                    </span>
                  </div>

                  <div className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white flex items-baseline gap-2">
                    <bdi dir="ltr">
                      {newCouponType === 'percent' && `${newCouponValue || '0'}% OFF`}
                      {newCouponType === 'fixed' && `€${newCouponValue || '0'} OFF`}
                      {newCouponType === 'credit_bonus' && `+€${newCouponValue || '0'} BONUS`}
                    </bdi>
                    <span className="text-xs font-normal text-purple-200/80">
                      {newCouponType === 'credit_bonus'
                        ? c.t('bonus wallet balance on top-up', 'رصيد إضافي يُمنح عند شحن المحفظة')
                        : c.t('applied at checkout', 'تُخصم عند الدفع')}
                    </span>
                  </div>

                  <p className="text-xs text-purple-100/80 line-clamp-1">
                    {newCouponDescription.trim() ||
                      c.t(
                        'Promotional voucher for wallet top-ups & subscriptions',
                        'كوبون ترويجي مخصص لشحن المحفظة والاشتراكات',
                      )}
                  </p>

                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {newCouponScopes.map(scope => (
                      <span
                        key={scope}
                        className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-white/10 text-white/90 border border-white/10"
                      >
                        {scope === 'wallet_topup'
                          ? c.t('Wallet Top-Up', 'شحن المحفظة')
                          : scope === 'plan'
                          ? c.t('Plans', 'الباقات')
                          : c.t('Add-ons', 'الإضافات')}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col items-center justify-center text-center space-y-2">
                  <span className="text-[10px] uppercase font-bold tracking-widest text-purple-200/60">
                    {c.t('Code Voucher', 'كوبون الخصم')}
                  </span>
                  <div className="w-full py-2 px-3 rounded-xl bg-white/10 border border-white/20 font-mono font-extrabold text-sm sm:text-base tracking-widest text-amber-300 select-all">
                    <bdi dir="ltr">{newCouponCode || 'COUPON-CODE'}</bdi>
                  </div>
                  <div className="text-[10px] text-purple-200/70 space-y-0.5">
                    <div>
                      {c.t('Limit:', 'الحد:')} {newCouponMaxRedemptions || '∞'}{' '}
                      {c.t('redemptions', 'استخدام')}
                    </div>
                    <div>
                      {newCouponExpiry
                        ? `${c.t('Expires:', 'ينتهي:')} ${c.date(newCouponExpiry)}`
                        : c.t('No Expiration Date', 'بدون تاريخ انتهاء')}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Coupon Code Generator Bar */}
            <div className="bl-section">
              <div className="bl-section-head">
                <b>
                  <Ticket size={14} />
                  {c.t('Coupon Code', 'رمز الكود')} *
                </b>
                <button
                  type="button"
                  onClick={() => {
                    const generated = generateCouponCode(newCouponType, newCouponValue);
                    setNewCouponCode(generated);
                    setCouponFormError(null);
                  }}
                  className="bl-btn sm primary"
                >
                  <Wand2 size={13} />
                  <span>{c.t('Auto-Generate Code', 'توليد كود تلقائي')}</span>
                </button>
              </div>
              <input
                type="text"
                value={newCouponCode}
                onChange={e => {
                  setNewCouponCode(e.target.value.toUpperCase().replace(/\s+/g, ''));
                  setCouponFormError(null);
                }}
                placeholder="e.g. SAVE20-8K2A"
                className="bl-input font-mono font-bold uppercase tracking-wider"
              />
            </div>

            {/* Discount Mechanic Cards */}
            <div className="space-y-2">
              <span className="bl-label">{c.t('Discount Mechanic & Type', 'نوع ونظام الخصم')}</span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  {
                    type: 'percent' as CouponType,
                    icon: Percent,
                    title: c.t('Percentage Discount', 'نسبة مئوية (%)'),
                    desc: c.t('e.g. 15% off order total', 'مثال: خصم 15% من الإجمالي'),
                  },
                  {
                    type: 'fixed' as CouponType,
                    icon: DollarSign,
                    title: c.t('Fixed Cash Discount', 'مبلغ مالي ثابت (€)'),
                    desc: c.t('e.g. €20 off order amount', 'مثال: خصم €20 مباشرة'),
                  },
                  {
                    type: 'credit_bonus' as CouponType,
                    icon: Gift,
                    title: c.t('Wallet Bonus', 'رصيد إضافي للمحفظة'),
                    desc: c.t('e.g. +€15 extra on wallet top-up', 'مثال: إضافة €15 هدية عند الشحن'),
                  },
                ].map(item => {
                  const active = newCouponType === item.type;
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.type}
                      type="button"
                      onClick={() => {
                        setNewCouponType(item.type);
                        setCouponFormError(null);
                      }}
                      className={`p-3.5 rounded-xl border text-start transition-all flex flex-col justify-between gap-2 ${
                        active
                          ? 'bl-border-accent bl-bg-accent bl-color-text shadow-xs'
                          : 'bl-border bl-bg-surface bl-color-text bl-option-hover'
                      }`}
                    >
                      <div className="flex items-center justify-between w-full">
                        <span
                          className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                            active ? 'bl-action-bg text-white' : 'bl-bg-soft bl-color-muted'
                          }`}
                        >
                          <Icon size={16} />
                        </span>
                        {active && <Check size={14} className="bl-color-accent" />}
                      </div>
                      <div>
                        <div className="text-xs font-bold">{item.title}</div>
                        <div className="text-[11px] bl-color-muted mt-0.5">{item.desc}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Discount Value */}
            <div className="space-y-2">
              <label className="bl-field">
                <span>
                  {newCouponType === 'percent'
                    ? c.t('Discount Percentage (%)', 'نسبة الخصم (%)')
                    : newCouponType === 'fixed'
                    ? c.t('Deduction Amount (€)', 'مبلغ الخصم النقدي (€)')
                    : c.t('Bonus Wallet Balance (€)', 'قيمة الرصيد الإضافي للمحفظة (€)')}{' '}
                  *
                </span>
                <input
                  type="number"
                  value={newCouponValue}
                  onChange={e => {
                    setNewCouponValue(e.target.value);
                    setCouponFormError(null);
                  }}
                  min="1"
                  max={newCouponType === 'percent' ? '100' : undefined}
                  className="bl-input font-bold"
                />
              </label>

              <div className="bl-presets">
                {(newCouponType === 'percent' ? [5, 10, 15, 20, 25, 50] : [5, 10, 20, 25, 50, 100]).map(
                  val => (
                    <button
                      key={val}
                      type="button"
                      aria-pressed={newCouponValue === String(val)}
                      onClick={() => {
                        setNewCouponValue(String(val));
                        setCouponFormError(null);
                      }}
                      className="bl-chip"
                    >
                      {newCouponType === 'percent' ? `${val}%` : `€${val}`}
                    </button>
                  ),
                )}
              </div>
            </div>

            {/* Target Scopes */}
            <div className="space-y-2">
              <span className="bl-label">
                {c.t('Applies To (Target Scopes)', 'ينطبق على (النطاقات المستهدفة)')} *
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  {
                    id: 'wallet_topup' as CouponScope,
                    icon: Wallet,
                    label: c.t('Wallet Top-Up', 'شحن المحفظة'),
                    hint: c.t('Direct wallet balance deposits', 'عمليات إيداع وشحن رصيد المحفظة'),
                  },
                  {
                    id: 'plan' as CouponScope,
                    icon: Layers,
                    label: c.t('Subscription Plans', 'باقات الاشتراك'),
                    hint: c.t('Monthly, annual & fixed plans', 'الاشتراك في الباقات الدورية'),
                  },
                  {
                    id: 'addon' as CouponScope,
                    icon: Gift,
                    label: c.t('Add-on Packs', 'الباقات الإضافية'),
                    hint: c.t('Credit packs, seats & tools', 'باقات الرصيد والمقاعد والأدوات'),
                  },
                ].map(scope => {
                  const checked = newCouponScopes.includes(scope.id);
                  const Icon = scope.icon;
                  return (
                    <button
                      key={scope.id}
                      type="button"
                      onClick={() => {
                        setNewCouponScopes(prev =>
                          checked ? prev.filter(s => s !== scope.id) : [...prev, scope.id],
                        );
                        setCouponFormError(null);
                      }}
                      className={`p-3 rounded-xl border text-start flex items-start gap-2.5 transition-all ${
                        checked
                          ? 'bl-border-accent bl-bg-accent bl-color-text'
                          : 'bl-border bl-bg-surface bl-color-text bl-option-hover'
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded mt-0.5 flex items-center justify-center shrink-0 border ${
                          checked ? 'bl-action-bg border-transparent text-white' : 'bl-border'
                        }`}
                      >
                        {checked && <Check size={11} strokeWidth={3} />}
                      </span>
                      <div>
                        <div className="text-xs font-bold flex items-center gap-1.5">
                          <Icon size={13} className={checked ? 'bl-color-accent' : 'bl-color-muted'} />
                          <span>{scope.label}</span>
                        </div>
                        <div className="text-[11px] bl-color-muted mt-0.5">{scope.hint}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="bl-grid-2">
              <label className="bl-field">
                <span>{c.t('Max Redemptions Allowed', 'الحد الأقصى لعدد مرات الاستخدام')}</span>
                <input
                  type="number"
                  value={newCouponMaxRedemptions}
                  onChange={e => setNewCouponMaxRedemptions(e.target.value)}
                  min="1"
                  className="bl-input"
                />
              </label>

              <label className="bl-field">
                <span>{c.t('Expiration Date (Optional)', 'تاريخ انتهاء الصلاحية (اختياري)')}</span>
                <input
                  type="date"
                  value={newCouponExpiry}
                  onChange={e => setNewCouponExpiry(e.target.value)}
                  className="bl-input"
                />
              </label>
            </div>

            <label className="bl-field">
              <span>{c.t('Internal Note / Description (Optional)', 'ملاحظة أو وصف العرض (اختياري)')}</span>
              <input
                type="text"
                value={newCouponDescription}
                onChange={e => setNewCouponDescription(e.target.value)}
                placeholder={c.t(
                  'e.g. Seasonal promo — 15% off wallet top-ups and plans',
                  'مثال: عرض موسمي — خصم 15% على شحن المحفظة والباقات',
                )}
                className="bl-input"
              />
            </label>
          </div>
        </Modal>
      )}

      {/* View Coupon Details Modal */}
      {viewingCoupon && (
        <Modal
          wide={true}
          title={c.t('Coupon Code Details & Usage', 'تفاصيل وإحصائيات كود الخصم')}
          subtitle={c.t(
            'Live breakdown of coupon redemptions and subscriber savings.',
            'تقرير مباشر عن استخدامات الكوبون والخصومات المطبقة.',
          )}
          icon={<Ticket size={18} />}
          onClose={() => setViewingCoupon(null)}
          footer={
            <>
              <button
                type="button"
                onClick={async () => {
                  await handleToggleCoupon(viewingCoupon);
                  setViewingCoupon(prev => (prev ? { ...prev, active: !prev.active } : null));
                }}
                className="bl-btn"
              >
                <RefreshCw size={14} />
                {viewingCoupon.active
                  ? c.t('Pause Coupon', 'إيقاف مؤقت')
                  : c.t('Activate Coupon', 'تفعيل الكود')}
              </button>
              <button
                type="button"
                onClick={() => handleCopyCode(viewingCoupon.code)}
                className="bl-btn"
              >
                {copiedCouponCode === viewingCoupon.code ? <Check size={14} /> : <Copy size={14} />}
                <span>
                  {copiedCouponCode === viewingCoupon.code
                    ? c.t('Copied!', 'تم النسخ!')
                    : c.t('Copy Code', 'نسخ الكود')}
                </span>
              </button>
              <button type="button" className="bl-btn primary" onClick={() => setViewingCoupon(null)}>
                {c.t('Done', 'تم')}
              </button>
            </>
          }
        >
          <div className="space-y-5">
            <div className="p-4 rounded-2xl bl-bg-soft border bl-border flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="px-3.5 py-1.5 rounded-xl bl-action-bg text-white font-mono font-extrabold text-base tracking-wider inline-flex items-center gap-2">
                  <Ticket size={16} />
                  <bdi dir="ltr">{viewingCoupon.code}</bdi>
                </span>
                <span className={`bl-pill ${viewingCoupon.active ? 'green' : 'plain'}`}>
                  {viewingCoupon.active ? c.t('Active', 'مفعل') : c.t('Paused', 'متوقف')}
                </span>
                <span className="bl-pill violet plain">
                  <bdi dir="ltr">
                    {viewingCoupon.type === 'percent'
                      ? `${viewingCoupon.value}% DISCOUNT`
                      : viewingCoupon.type === 'fixed'
                      ? `${walletAmount(viewingCoupon.value, 0)} OFF`
                      : `+${walletAmount(viewingCoupon.value, 0)} BONUS`}
                  </bdi>
                </span>
              </div>
              <div className="text-xs font-bold font-mono bl-color-accent">
                <bdi dir="ltr">
                  {viewingCoupon.redemptions ?? 0} / {viewingCoupon.maxRedemptions || '∞'}
                </bdi>{' '}
                {c.t('used', 'مستخدم')}
              </div>
            </div>

            <div className="bl-grid-3">
              <Stat
                icon={<Users size={16} />}
                tone="green"
                label={c.t('Active Users', 'المستخدمون')}
                value={c.num(uniqueUsersCount)}
              />
              <Stat
                icon={<DollarSign size={16} />}
                tone="amber"
                label={c.t('Savings Granted', 'إجمالي الخصم')}
                value={
                  <bdi dir="ltr">
                    {walletAmount(totalCouponSavings > 0 ? totalCouponSavings : totalCouponBonus, 2)}
                  </bdi>
                }
              />
              <Stat
                icon={<Sparkles size={16} />}
                tone="violet"
                label={c.t('Remaining Quota', 'المتبقي')}
                value={c.num(
                  Math.max(0, (viewingCoupon.maxRedemptions || 100) - (viewingCoupon.redemptions ?? 0)),
                )}
              />
            </div>

            {viewingCouponRedemptions.length > 0 ? (
              <div className="bl-table-wrap">
                <table className="bl-table" style={{ minWidth: 520 }}>
                  <thead>
                    <tr>
                      <th>{c.t('Customer', 'العميل')}</th>
                      <th>{c.t('Scope', 'النطاق')}</th>
                      <th>{c.t('Date', 'التاريخ')}</th>
                      <th style={{ textAlign: 'end' }}>{c.t('Benefit', 'القيمة')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {viewingCouponRedemptions.map(r => {
                      const userLabel =
                        (r as any).requesterName || r.requesterEmail || r.requesterId;
                      const discount = r.coupon?.discount || (r as any).discountAmount || 0;
                      const bonus = r.coupon?.bonus || 0;
                      return (
                        <tr key={r.id}>
                          <td>
                            <div className="bl-name">
                              <span className="bl-avatar">{initials(userLabel)}</span>
                              <b>{userLabel}</b>
                            </div>
                          </td>
                          <td>
                            <span className="bl-pill plain">
                              {r.type === 'wallet_topup'
                                ? c.t('Wallet Top-Up', 'شحن المحفظة')
                                : r.type === 'plan'
                                ? c.t('Plan', 'باقة')
                                : c.t('Add-on', 'إضافة')}
                            </span>
                          </td>
                          <td style={{ color: 'var(--bl-muted)', whiteSpace: 'nowrap' }}>
                            {c.dateTime(r.createdAt)}
                          </td>
                          <td className="num" style={{ textAlign: 'end' }}>
                            <bdi dir="ltr">
                              {discount > 0
                                ? `-${walletAmount(discount)}`
                                : bonus > 0
                                ? `+${walletAmount(bonus)}`
                                : '—'}
                            </bdi>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty
                icon={<Users size={20} />}
                title={c.t('No redemptions recorded yet', 'لم يتم استخدام هذا الكود بعد')}
                text={c.t(
                  `Share "${viewingCoupon.code}" with your subscribers to track redemptions here.`,
                  `شارك الكود "${viewingCoupon.code}" مع المشتركين لمتابعة استخداماته هنا.`,
                )}
              />
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
