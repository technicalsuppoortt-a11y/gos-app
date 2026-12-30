import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { ensureDefaultAgencySubAccount } from './agency-workspace.js';
import {
  isOfficialAffiliateAdminEmail,
  OFFICIAL_AFFILIATE_ADMIN_EMAIL,
  resolveOfficialAffiliateAdmin,
} from './affiliate-service.js';
import { isLive, offerableTools, RESELLER_ADMIN_TAB_IDS, sanitizeResellerAdminTabs, TOOL_IDS } from './billing-engine.js';

export const OFFICIAL_PLAN_IDS = {
  'direct-sales': 'official_direct_sales',
  'saas-agency': 'official_saas_agency',
  'business-setup': 'official_business_setup',
  'affiliate-partner': 'official_affiliate_partner',
};

export const OFFICIAL_LINK_SLUGS = [
  'direct-sales',
  'saas-agency',
  'business-setup',
  'affiliate-partner',
];

export const AGENCY_SUBACCOUNT_TIERS = [
  { accounts: 50, priceMonthly: 99, strikeMonthly: 300 },
  { accounts: 100, priceMonthly: 179, strikeMonthly: 450 },
  { accounts: 250, priceMonthly: 349, strikeMonthly: 800 },
  { accounts: 500, priceMonthly: 599, strikeMonthly: 1400 },
  { accounts: 1000, priceMonthly: 999, strikeMonthly: 2500 },
];

// Canonical reseller Admin dashboard tabs (excludes platform-owner-only `admin-center` and `affiliates`).
const OFFICIAL_ADMIN_PERMISSION_IDS = [...RESELLER_ADMIN_TAB_IDS];

const OFFICIAL_USER_PERMISSION_IDS = [
  'home',
  'copilot',
  'funnels',
  'inbox',
  'crm',
  'contacts',
  'follow-up',
  'booking',
  'products',
  'media-storage',
  'analytics',
  'ai-sales-agent',
  'settings:profile',
  'settings:business',
  'settings:domains',
  'settings:email',
  'settings:billing',
  'settings:payment-methods',
  'settings:integrations',
  'settings:team',
  'settings:support-team',
  'settings:pixel',
  'settings:security',
  'settings:privacy',
];

function cleanText(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

export function resolveAgencyTier(rawAccounts) {
  const num = Number(rawAccounts);
  return AGENCY_SUBACCOUNT_TIERS.find(t => t.accounts === num) || AGENCY_SUBACCOUNT_TIERS[0];
}

export function isOfficialLinkSlug(slug) {
  return typeof slug === 'string' && OFFICIAL_LINK_SLUGS.includes(slug.trim().toLowerCase());
}

/**
 * Server-verified guard strictly allowing only the active Platform Admin account
 * matching `upklickofficial@gmail.com` (never impersonated, never client-spoofed).
 */
export function assertOfficialAdminCaller(user, authToken) {
  if (authToken?.impersonatedBy) {
    throw new HttpsError('permission-denied', 'Official catalog management is restricted.');
  }
  const role = String(user?.role || '').toUpperCase();
  const status = String(user?.status ?? 'Active').toLowerCase();
  const verifiedEmail = authToken?.email || user?.email || '';
  if (
    !['active', 'activated'].includes(status) ||
    role !== 'ADMIN' ||
    !isOfficialAffiliateAdminEmail(verifiedEmail)
  ) {
    throw new HttpsError('permission-denied', 'Official catalog management is restricted.');
  }
}

function buildDefaultPlans(ownerId, allowedTools, now) {
  const coreTools = Array.isArray(allowedTools) && allowedTools.length ? [...allowedTools] : [...TOOL_IDS];
  return [
    {
      id: OFFICIAL_PLAN_IDS['direct-sales'],
      ownerId,
      audience: 'user',
      kind: 'plan',
      officialPlanKey: 'direct-sales',
      targetAccountType: 'USER',
      isFreeJoin: false,
      businessSetupPackage: false,
      name: { en: 'Direct Sales', ar: 'المبيعات المباشرة' },
      description: {
        en: 'All-in-one workspace for your own business with AI marketing, sales calls, funnels, booking, and payments.',
        ar: 'مساحة عمل متكاملة لمشروعك تشمل التسويق الذكي والمكالمات والمسارات والحجوزات والمدفوعات.',
      },
      badge: { en: '14-Day Trial', ar: 'تجربة 14 يومًا' },
      cta: { en: 'Start 14-Day Free Trial', ar: 'ابدأ تجربة 14 يومًا مجانًا' },
      features: {
        en: [
          '1 business account (your business)',
          'AI Update business assistant & AI Marketing Agent',
          'Live AI sales calls & qualification',
          'Ads, email, SMS & Mini Chat automation',
          'Lead, sales & follow-up workflows',
          'Drag-and-drop funnels & websites',
          'Calendar, bookings & reminders',
          'Sell products & accept payments',
          'Performance reports & ROI analytics',
          'Meta, email & payment integrations',
        ],
        ar: [
          'حساب عمل واحد (لمشروعك)',
          'مساعد الذكاء الاصطناعي ووكيل التسويق الذكي',
          'مكالمات مبيعات مباشرة وتأهيل العملاء بالذكاء الاصطناعي',
          'الإعلانات والبريد والرسائل والرد التلقائي Mini Chat',
          'مسارات المتابعة والمبيعات والأتمتة',
          'بناء المسارات والمواقع بالسحب والإفلات',
          'التقويم والحجوزات والتذكيرات التلقائية',
          'بيع المنتجات وقبول المدفوعات',
          'تقارير الأداء والعائد على الاستثمار ROI',
          'تكاملات Meta والبريد وبوابات الدفع',
        ],
      },
      price: 49,
      compareAtPrice: 149,
      currency: 'USD',
      billingType: 'monthly',
      durationDays: null,
      trialDays: 14,
      credits: 0,
      aiCredits: 0,
      emailCredits: 0,
      tools: coreTools,
      channels: [],
      limits: { seats: 1, clients: 0 },
      addonType: null,
      addonSeats: null,
      addonTool: null,
      visible: true,
      enabled: true,
      sortOrder: 1,
      status: 'active',
      createdAt: now,
      updatedAt: now,
      revision: 1,
    },
    {
      id: OFFICIAL_PLAN_IDS['saas-agency'],
      ownerId,
      audience: 'admin',
      kind: 'plan',
      officialPlanKey: 'saas-agency',
      targetAccountType: 'ADMIN',
      isFreeJoin: false,
      businessSetupPackage: false,
      subAccountTiers: AGENCY_SUBACCOUNT_TIERS,
      name: { en: 'SaaS Mode / Agency', ar: 'وضع SaaS / الوكالات' },
      description: {
        en: 'Run your own white-label SaaS or agency under your brand with tiered client sub-accounts.',
        ar: 'أدر منصتك الخاصة بنظام العلامة البيضاء تحت هويتك مع حسابات عملاء فرعية مرنة.',
      },
      badge: { en: 'Most Popular', ar: 'الأكثر اختياراً' },
      cta: { en: 'Start 14-Day Free Trial', ar: 'ابدأ تجربة 14 يومًا مجانًا' },
      features: {
        en: [
          'Everything in Direct Sales',
          'Your logo, brand name & custom domain (white-label)',
          'Client sub-account creation & management (50–1,000 tiers)',
          'Team members & custom roles',
          'Recurring client billing & subscription plans',
          'Resell SaaS & agency services',
          'Cross-account automation & templates toolbox',
          'Higher limits & priority support',
          'All integrations & future updates',
        ],
        ar: [
          'كل ما في باقة المبيعات المباشرة',
          'شعارك واسمك ونطاقك المخصص (علامة بيضاء)',
          'إنشاء وإدارة حسابات العملاء الفرعية (50 إلى 1,000 حساب)',
          'أعضاء الفريق والأدوار المخصصة',
          'فوترة متكررة وخطط اشتراك للعملاء',
          'إعادة بيع المنصة والخدمات',
          'أتمتة عبر الحسابات وصندوق القوالب والأصول',
          'حدود أعلى ودعم فني ذو أولوية',
          'جميع التكاملات والتحديثات المستقبلية',
        ],
      },
      price: 99,
      compareAtPrice: 300,
      currency: 'USD',
      billingType: 'monthly',
      durationDays: null,
      trialDays: 14,
      credits: 0,
      aiCredits: 0,
      emailCredits: 0,
      tools: coreTools,
      allowedAdminTabs: [...OFFICIAL_ADMIN_PERMISSION_IDS],
      channels: [],
      limits: { seats: 10, clients: 50 },
      addonType: null,
      addonSeats: null,
      addonTool: null,
      visible: true,
      enabled: true,
      sortOrder: 2,
      status: 'active',
      createdAt: now,
      updatedAt: now,
      revision: 1,
    },
    {
      id: OFFICIAL_PLAN_IDS['business-setup'],
      ownerId,
      audience: 'admin',
      kind: 'plan',
      officialPlanKey: 'business-setup',
      targetAccountType: 'ADMIN',
      isFreeJoin: false,
      businessSetupPackage: true,
      name: { en: 'Business Setup', ar: 'تأسيس الأعمال المتكامل' },
      description: {
        en: 'Done-with-you 30-day implementation program with 4 private 1-on-1 coaching calls and full platform setup.',
        ar: 'برنامج تأسيس تنفيذي لمدة 30 يوماً مع 4 جلسات تدريب فردية وإعداد كامل للمنصة.',
      },
      badge: { en: 'Done-With-You', ar: 'تنفيذ معك' },
      cta: { en: 'Book Your Setup Call', ar: 'احجز مكالمة التأسيس' },
      features: {
        en: [
          '30-day done-with-you implementation program',
          '4 private 1-on-1 coaching calls',
          'Market, niche & offer planning',
          'Done-for-you funnel & website setup',
          'Logo, colors & brand assets setup',
          'Ads, email & automation configuration',
          'Booking & calendar configuration',
          'Products, payments & integrations setup',
          'AI agents for sales & marketing setup',
          'Team training, handover & 30 days hands-on support',
        ],
        ar: [
          'برنامج تأسيس وتنفيذ لمدة 30 يوماً',
          '4 جلسات تدريب واستشارة فردية (1-on-1)',
          'تخطيط السوق والجمهور والعرض',
          'بناء المسار والموقع الإلكتروني بالكامل',
          'إعداد الشعار والألوان وأصول العلامة التجارية',
          'إعداد الإعلانات والبريد والأتمتة',
          'تهيئة نظام الحجز والتقويم',
          'إعداد المنتجات والمدفوعات والتكاملات',
          'تجهيز وكلاء الذكاء الاصطناعي للمبيعات والتسويق',
          'تدريب الفريق والتسليم مع دعم عملي لمدة 30 يوماً',
        ],
      },
      price: 500,
      compareAtPrice: 2000,
      currency: 'USD',
      billingType: 'fixed',
      durationDays: 30,
      trialDays: 30,
      credits: 0,
      aiCredits: 0,
      emailCredits: 0,
      tools: coreTools,
      allowedAdminTabs: [...OFFICIAL_ADMIN_PERMISSION_IDS],
      channels: [],
      limits: { seats: 10, clients: 50 },
      addonType: null,
      addonSeats: null,
      addonTool: null,
      visible: true,
      enabled: true,
      sortOrder: 3,
      status: 'active',
      createdAt: now,
      updatedAt: now,
      revision: 1,
    },
    {
      id: OFFICIAL_PLAN_IDS['affiliate-partner'],
      ownerId,
      audience: 'user',
      kind: 'plan',
      officialPlanKey: 'affiliate-partner',
      targetAccountType: 'AFFILIATE',
      isFreeJoin: true,
      businessSetupPackage: false,
      defaultCommissionMode: 'inherit',
      defaultCommissionRate: null,
      defaultCommissionType: 'recurring',
      affiliateCommissionCopy: { maxRatePercent: 25, type: 'recurring' },
      name: { en: 'Affiliate Partner', ar: 'شريك التسويق بالعمولة' },
      description: {
        en: 'Promote UpKlick and earn up to 25% recurring commission (live program default rate is managed in Affiliate Management).',
        ar: 'سوّق لمنصة UpKlick واربح عمولة متكررة تصل إلى 25% (تُدار النسبة الفعلية من قسم إدارة المسوقين بالعمولة).',
      },
      badge: { en: 'Free to Join', ar: 'مجاني للانضمام' },
      cta: { en: 'Join as an Affiliate', ar: 'انضم كشريك مسوّق' },
      features: {
        en: [
          'Free registration — no setup cost',
          'Earn up to 25% recurring commission (ceiling copy; active rate set in Affiliates)',
          'Your unique referral link & code',
          'Real-time click, lead & sale tracking',
          'Ready-to-use marketing materials',
          'Training, resources & ongoing UpKlick support',
        ],
        ar: [
          'انضمام مجاني بدون أي تكلفة تأسيس',
          'عمولة متكررة تصل إلى 25% (النسبة الفعلية تُحدد من إعدادات الشركاء)',
          'رابط وكود إحالة مخصص لك',
          'تتبع النقرات والعملاء والمبيعات لحظياً',
          'مواد تسويقية جاهزة للاستخدام',
          'تدريب وموارد ودعم مستمر من فريق UpKlick',
        ],
      },
      price: 0,
      compareAtPrice: null,
      currency: 'USD',
      billingType: 'lifetime',
      durationDays: null,
      trialDays: 0,
      credits: 0,
      aiCredits: 0,
      emailCredits: 0,
      tools: [],
      channels: [],
      limits: { seats: 1, clients: 0 },
      addonType: null,
      addonSeats: null,
      addonTool: null,
      visible: true,
      enabled: true,
      sortOrder: 4,
      status: 'active',
      createdAt: now,
      updatedAt: now,
      revision: 1,
    },
  ];
}

function buildDefaultLinks(officialAdmin, now) {
  const base = {
    ownerId: officialAdmin.uid,
    ownerName: officialAdmin.name || 'UpKlick',
    brandName: 'UpKlick',
    brandLogoUrl: '/upclick-logo.svg',
    routePrefix: 'register',
    maxAccounts: 0,
    usedCount: 0,
    active: true,
    initialCredits: 0,
    planBillingMode: 'trial_grant_only',
    userPermissions: [...OFFICIAL_USER_PERMISSION_IDS],
    userTemplateId: null,
    adminPermissions: [...OFFICIAL_ADMIN_PERMISSION_IDS],
    createdAt: now,
    updatedAt: now,
    deleted: false,
  };
  return [
    {
      ...base,
      id: 'direct-sales',
      title: 'Direct Sales — 14-Day Trial',
      accountType: 'USER',
      targetRoute: '/dashboard',
      applyFreeTrial: true,
      trialDays: 14,
      assignedPlanId: OFFICIAL_PLAN_IDS['direct-sales'],
      assignedPlanName: 'Direct Sales',
      officialPlanKey: 'direct-sales',
    },
    {
      ...base,
      id: 'saas-agency',
      title: 'SaaS Mode / Agency — 14-Day Trial',
      accountType: 'ADMIN',
      targetRoute: '/admin/dashboard',
      applyFreeTrial: true,
      trialDays: 14,
      assignedPlanId: OFFICIAL_PLAN_IDS['saas-agency'],
      assignedPlanName: 'SaaS Mode / Agency',
      officialPlanKey: 'saas-agency',
    },
    {
      ...base,
      id: 'business-setup',
      title: 'Business Setup — Done-With-You',
      accountType: 'ADMIN',
      targetRoute: '/admin/dashboard',
      applyFreeTrial: true,
      trialDays: 30,
      assignedPlanId: OFFICIAL_PLAN_IDS['business-setup'],
      assignedPlanName: 'Business Setup',
      officialPlanKey: 'business-setup',
    },
    {
      ...base,
      id: 'affiliate-partner',
      title: 'Affiliate Partner — Free Registration',
      accountType: 'AFFILIATE',
      targetRoute: '/affiliate',
      applyFreeTrial: false,
      trialDays: 0,
      assignedPlanId: OFFICIAL_PLAN_IDS['affiliate-partner'],
      assignedPlanName: 'Affiliate Partner',
      officialPlanKey: 'affiliate-partner',
    },
  ];
}

/**
 * Idempotently provisions the 4 official plans and 4 official registration links
 * strictly for `upklickofficial@gmail.com`. Deducts 0 wallet credits and never
 * overwrites edited/archived plans or resurrects deleted links.
 */
export async function ensureOfficialCatalogForAdmin(db, auth = null) {
  const officialAdmin = await resolveOfficialAffiliateAdmin(db, auth);
  if (!officialAdmin?.uid) {
    return { seeded: false, reason: 'official_admin_not_found', plansCreated: [], linksCreated: [] };
  }

  const sentinelRef = db.doc('settings/officialCatalogSeed');
  const now = new Date().toISOString();

  return db.runTransaction(async tx => {
    const sentinelSnap = await tx.get(sentinelRef);
    const sentinel = sentinelSnap.exists ? sentinelSnap.data() || {} : {};
    const seededPlans = sentinel.seededPlans && typeof sentinel.seededPlans === 'object' ? { ...sentinel.seededPlans } : {};
    const seededLinks = sentinel.seededLinks && typeof sentinel.seededLinks === 'object' ? { ...sentinel.seededLinks } : {};

    const planIds = Object.values(OFFICIAL_PLAN_IDS);
    const [planSnaps, linkSnaps, adminSubSnap] = await Promise.all([
      Promise.all(planIds.map(id => tx.get(db.doc(`billingPlans/${id}`)))),
      Promise.all(OFFICIAL_LINK_SLUGS.map(slug => tx.get(db.doc(`settings/adminRegistrationLinks/links/${slug}`)))),
      tx.get(db.doc(`billingSubscriptions/${officialAdmin.uid}`)),
    ]);

    const adminSub = adminSubSnap.exists ? adminSubSnap.data() : null;
    const allowedTools = isLive(adminSub, now) ? offerableTools(adminSub, now) : TOOL_IDS;

    const defaultPlans = buildDefaultPlans(officialAdmin.uid, allowedTools, now);
    const defaultLinks = buildDefaultLinks(officialAdmin, now);

    const plansCreated = [];
    const plansMigrated = [];
    for (let i = 0; i < defaultPlans.length; i += 1) {
      const plan = defaultPlans[i];
      const snap = planSnaps[i];
      if (!snap.exists && !seededPlans[plan.id]) {
        tx.set(db.doc(`billingPlans/${plan.id}`), plan);
        seededPlans[plan.id] = true;
        plansCreated.push(plan.id);
      } else if (snap.exists) {
        if (!seededPlans[plan.id]) seededPlans[plan.id] = true;
        // Safe one-time additive migration: populate `allowedAdminTabs` on already-seeded
        // ADMIN plans only if missing, preserving all admin edits and deducting 0 credits.
        const existingData = snap.data() || {};
        if (
          Array.isArray(plan.allowedAdminTabs) &&
          !Array.isArray(existingData.allowedAdminTabs)
        ) {
          tx.set(
            db.doc(`billingPlans/${plan.id}`),
            {
              allowedAdminTabs: plan.allowedAdminTabs,
              updatedAt: now,
            },
            { merge: true },
          );
          plansMigrated.push(plan.id);
        }
      }
    }

    const linksCreated = [];
    for (let i = 0; i < defaultLinks.length; i += 1) {
      const link = defaultLinks[i];
      const snap = linkSnaps[i];
      if (!snap.exists && !seededLinks[link.id]) {
        tx.set(db.doc(`settings/adminRegistrationLinks/links/${link.id}`), link);
        seededLinks[link.id] = true;
        linksCreated.push(link.id);
      } else if (snap.exists) {
        if (!seededLinks[link.id]) seededLinks[link.id] = true;
        // Strip platform-owner-only `admin-center` from already-seeded reseller ADMIN links if present.
        const existingLink = snap.data() || {};
        if (
          existingLink.accountType === 'ADMIN' &&
          Array.isArray(existingLink.adminPermissions) &&
          existingLink.adminPermissions.includes('admin-center')
        ) {
          tx.set(
            db.doc(`settings/adminRegistrationLinks/links/${link.id}`),
            {
              adminPermissions: sanitizeResellerAdminTabs(existingLink.adminPermissions),
              updatedAt: now,
            },
            { merge: true },
          );
        }
      }
    }

    if (plansCreated.length > 0 || plansMigrated.length > 0 || linksCreated.length > 0 || !sentinelSnap.exists) {
      tx.set(
        sentinelRef,
        {
          ownerId: officialAdmin.uid,
          ownerEmail: OFFICIAL_AFFILIATE_ADMIN_EMAIL,
          seededPlans,
          seededLinks,
          walletCreditsDeducted: 0,
          updatedAt: now,
          ...(sentinelSnap.exists ? {} : { createdAt: now }),
        },
        { merge: true },
      );
    }

    return {
      seeded: plansCreated.length > 0 || linksCreated.length > 0,
      ownerId: officialAdmin.uid,
      plansCreated,
      linksCreated,
    };
  });
}

export async function ensureOfficialCatalogRequest(request, { actor, db, auth }) {
  const user = await actor(request);
  assertOfficialAdminCaller(user, request.auth?.token);
  return ensureOfficialCatalogForAdmin(db, auth);
}

export async function ensureOfficialPublicLinkRequest(request, { db, auth }) {
  const slug = cleanText(request?.data?.slug, 80).toLowerCase();
  if (!isOfficialLinkSlug(slug)) {
    throw new HttpsError('invalid-argument', 'Unknown official registration link.');
  }
  return ensureOfficialCatalogForAdmin(db, auth);
}

function isParentedUnderOfficialAdmin(userData, officialUid) {
  if (!userData || !officialUid) return false;
  return (
    userData.supportParentId === officialUid ||
    userData.ownerId === officialUid ||
    userData.resellerParentId === officialUid ||
    userData.parentAdminId === officialUid
  );
}

export async function officialUpgradeRequest(request, { actor, db, auth }) {
  const user = await actor(request);
  const input = request?.data ?? {};
  const operation = cleanText(input.operation, 40);
  const officialAdmin = await resolveOfficialAffiliateAdmin(db, auth);
  if (!officialAdmin?.uid) {
    return { eligible: false, reason: 'official_admin_unavailable' };
  }

  const userSnap = await db.doc(`users/${user.uid}`).get();
  const uData = userSnap.exists ? userSnap.data() || {} : {};
  const role = String(uData.role || '').toUpperCase();

  // Strictly block global platform roles, customers, standalone affiliates, managed agency sub-users, and team members.
  const disallowedRole = !['USER', 'ADMIN'].includes(role);
  const isOfficialOwnerSelf = user.uid === officialAdmin.uid;
  const isTeamOrViewer = Boolean(uData.isTeamMember || uData.teamOwnerId);
  const isManagedAgency = String(uData.accountType || '').toLowerCase() === 'agency';
  const eligible =
    !request.auth?.token?.impersonatedBy &&
    !isOfficialOwnerSelf &&
    !disallowedRole &&
    !isTeamOrViewer &&
    !isManagedAgency &&
    isParentedUnderOfficialAdmin(uData, officialAdmin.uid);

  if (!eligible) {
    if (operation === 'getStatus') {
      return { eligible: false };
    }
    throw new HttpsError(
      'permission-denied',
      'Self-service upgrades are only available to workspace owners under the official UpKlick account.',
    );
  }

  const now = new Date().toISOString();

  if (operation === 'getStatus') {
    const [affSnap, reqSnap] = await Promise.all([
      db.doc(`affiliates/${user.uid}`).get(),
      db.collection('billingRequests').where('requesterId', '==', user.uid).get(),
    ]);
    const pendingUpgradePlanIds = [];
    for (const docSnap of reqSnap.docs || []) {
      const r = docSnap.data() || {};
      if (r.status === 'pending' && r.providerId === officialAdmin.uid && r.planId) {
        pendingUpgradePlanIds.push(r.planId);
      }
    }
    const aff = affSnap.exists ? affSnap.data() || {} : null;
    return {
      eligible: true,
      officialAdminId: officialAdmin.uid,
      currentRole: role,
      hasBusinessSetup: Boolean(uData.businessSetupPackage),
      selectedSubAccountsTier: Number(uData.selectedSubAccountsTier) || null,
      affiliate: aff
        ? {
            status: aff.status || 'pending',
            refCode: aff.refCode || '',
            totalClicks: Number(aff.totalClicks) || 0,
            totalSignups: Number(aff.totalSignups) || 0,
            totalCommissionUsd: Number(aff.totalCommissionUsd) || 0,
          }
        : null,
      pendingUpgradePlanIds: [...new Set(pendingUpgradePlanIds)],
    };
  }

  if (operation === 'requestPlanUpgrade') {
    const targetPlanKey = cleanText(input.targetPlanKey, 40);
    if (!['saas-agency', 'business-setup'].includes(targetPlanKey)) {
      throw new HttpsError('invalid-argument', 'Choose SaaS Mode / Agency or Business Setup.');
    }
    if (targetPlanKey === 'saas-agency' && role === 'ADMIN') {
      throw new HttpsError('already-exists', 'Your account already has SaaS Mode / Agency access.');
    }
    if (targetPlanKey === 'business-setup' && uData.businessSetupPackage) {
      throw new HttpsError('already-exists', 'Business Setup is already active on your account.');
    }

    const planId = OFFICIAL_PLAN_IDS[targetPlanKey];
    let planSnap = await db.doc(`billingPlans/${planId}`).get();
    if (!planSnap.exists) {
      await ensureOfficialCatalogForAdmin(db, auth);
      planSnap = await db.doc(`billingPlans/${planId}`).get();
    }
    const planData = planSnap.exists ? planSnap.data() || {} : null;
    if (!planData || planData.status !== 'active') {
      throw new HttpsError('failed-precondition', 'The selected upgrade plan is currently unavailable.');
    }

    const existingReqs = await db.collection('billingRequests').where('requesterId', '==', user.uid).get();
    const duplicate = existingReqs.docs.find(d => {
      const r = d.data() || {};
      return r.status === 'pending' && r.planId === planId && r.providerId === officialAdmin.uid;
    });
    if (duplicate) {
      throw new HttpsError('already-exists', 'You already have a pending upgrade request for this plan.');
    }

    const tier = targetPlanKey === 'saas-agency' ? resolveAgencyTier(input.selectedSubAccountsTier) : null;
    const price = targetPlanKey === 'saas-agency' ? tier.priceMonthly : Number(planData.price) || 500;
    const requestedTierAccounts = targetPlanKey === 'saas-agency' ? tier.accounts : 50;
    const phone = cleanText(input.phone, 40);
    const businessNiche = cleanText(input.businessNiche, 180);
    const extraNote = cleanText(input.note, 500);
    const noteParts = [
      targetPlanKey === 'saas-agency'
        ? `Self-service upgrade to SaaS Mode / Agency (${requestedTierAccounts} sub-accounts · $${price}/mo)`
        : 'Self-service upgrade to Business Setup ($500 one-time · 30-day program)',
      phone ? `Phone/WhatsApp: ${phone}` : '',
      businessNiche ? `Niche/Goal: ${businessNiche}` : '',
      extraNote,
    ].filter(Boolean);

    const reqRef = db.collection('billingRequests').doc();
    const reqId = reqRef.id;
    const invoiceId = `inv_${reqId}`;
    const day = now.slice(0, 10).replace(/-/g, '');
    const invoiceNumber = `INV-${day}-${reqId.replace(/[^a-zA-Z0-9]/g, '').slice(-5).toUpperCase().padStart(5, '0')}`;

    const planName =
      targetPlanKey === 'saas-agency'
        ? { en: `SaaS Mode / Agency (${requestedTierAccounts} accounts)`, ar: `وضع SaaS / الوكالات (${requestedTierAccounts} حساب)` }
        : { en: 'Business Setup', ar: 'تأسيس الأعمال المتكامل' };

    const reqDoc = {
      id: reqId,
      invoiceId,
      invoiceNumber,
      requesterId: user.uid,
      requesterRole: role,
      requesterName: cleanText(uData.name || user.name || '', 120),
      requesterEmail: cleanText(uData.email || user.email || '', 160),
      providerId: officialAdmin.uid,
      type: 'plan',
      planId,
      quantity: 1,
      currency: 'USD',
      plan: {
        name: planName,
        kind: 'plan',
        price,
        currency: 'USD',
        credits: Number(planData.credits) || 0,
        emailCredits: Number(planData.emailCredits) || 0,
        billingType: targetPlanKey === 'saas-agency' ? 'monthly' : 'fixed',
        addonType: null,
      },
      mainPlanPrice: price,
      addons: [],
      subtotal: price,
      discount: 0,
      totalAmount: price,
      total: price,
      note: noteParts.join(' · '),
      status: 'pending',
      createdAt: now,
      paymentType: 'manual',
      paymentMethod: 'Self-Service Upgrade Request (No Card Required)',
      receiptUrl: '',
      receiptName: '',
      transactionId: reqId,
      upgradeTargetAccountType: 'ADMIN',
      officialPlanKey: targetPlanKey,
      requestedTierAccounts,
      businessSetupPackage: targetPlanKey === 'business-setup',
    };

    const invDoc = {
      id: invoiceId,
      invoiceNumber,
      requestId: reqId,
      subscriberId: user.uid,
      subscriberRole: role,
      providerId: officialAdmin.uid,
      type: 'plan',
      status: 'pending',
      currency: 'USD',
      subtotal: price,
      discount: 0,
      total: price,
      paymentType: 'manual',
      paymentMethod: 'Self-Service Upgrade Request (No Card Required)',
      transactionId: reqId,
      couponCode: null,
      issuer: {
        id: officialAdmin.uid,
        role: 'ADMIN',
        name: officialAdmin.name || 'UpKlick',
        brandName: 'UpKlick',
        logoUrl: '/upclick-logo.svg',
        email: OFFICIAL_AFFILIATE_ADMIN_EMAIL,
      },
      customer: {
        id: user.uid,
        role,
        name: reqDoc.requesterName,
        email: reqDoc.requesterEmail,
      },
      items: [
        {
          description: planName,
          quantity: 1,
          unitPrice: price,
          total: price,
          credits: 0,
          emailCredits: 0,
        },
      ],
      issuedAt: now,
      paidAt: null,
      updatedAt: now,
      note: reqDoc.note,
    };

    const batch = db.batch();
    batch.set(reqRef, reqDoc);
    batch.set(db.doc(`billingInvoices/${invoiceId}`), invDoc);
    batch.create(db.collection('userManagementAudit').doc(), {
      actorId: user.uid,
      userId: user.uid,
      role,
      type: 'official.upgrade_requested',
      planId,
      officialPlanKey: targetPlanKey,
      requestedTierAccounts,
      createdAt: FieldValue.serverTimestamp(),
    });
    await batch.commit();

    return {
      success: true,
      requestId: reqId,
      planId,
      status: 'pending',
      requestedTierAccounts,
    };
  }

  if (operation === 'enrollAffiliate') {
    const promotionChannel = cleanText(input.promotionChannel, 300);
    const promotionPlan = cleanText(input.promotionPlan, 800);
    if (!promotionChannel || promotionChannel.length < 3) {
      throw new HttpsError(
        'invalid-argument',
        'Please share your website, social profile, or promotion channel.',
      );
    }

    const progSnap = await db.doc('settings/affiliateProgram').get();
    if (progSnap.exists && progSnap.data()?.programActive === false) {
      throw new HttpsError('failed-precondition', 'Affiliate applications are temporarily paused.');
    }

    const affRef = db.doc(`affiliates/${user.uid}`);
    const existingAff = await affRef.get();
    if (existingAff.exists) {
      const existingData = existingAff.data() || {};
      return {
        success: true,
        alreadyEnrolled: true,
        status: existingData.status || 'pending',
        refCode: existingData.refCode || '',
      };
    }

    let affCommissionRate = null;
    let affCommissionType = 'inherit';
    const affPlanSnap = await db.doc(`billingPlans/${OFFICIAL_PLAN_IDS['affiliate-partner']}`).get().catch(() => null);
    const affPlan = affPlanSnap?.exists ? affPlanSnap.data() : null;
    if (
      affPlan &&
      affPlan.defaultCommissionMode === 'custom' &&
      typeof affPlan.defaultCommissionRate === 'number' &&
      Number.isFinite(affPlan.defaultCommissionRate) &&
      affPlan.defaultCommissionRate >= 0 &&
      affPlan.defaultCommissionRate <= 100
    ) {
      affCommissionRate = Math.round(affPlan.defaultCommissionRate * 100) / 100;
      affCommissionType =
        affPlan.defaultCommissionType === 'first_payment' ? 'first_payment' : 'recurring';
    }

    const batch = db.batch();
    batch.create(affRef, {
      id: user.uid,
      uid: user.uid,
      name: cleanText(uData.name || user.name || 'UpKlick Partner', 100),
      email: cleanText(uData.email || user.email || '', 160).toLowerCase(),
      phone: cleanText(uData.phone || '', 40),
      niche: 'other',
      experience: 'Existing UpKlick workspace owner',
      socialUrl: promotionChannel,
      heardFrom: 'in_app_upgrade',
      promotionPlan: promotionPlan || `Promoting UpKlick via ${promotionChannel}`,
      bio: '',
      payoutMethod: 'bank_transfer',
      payoutDetails: '',
      agreedToTerms: true,
      agreedAt: now,
      status: 'pending',
      ownerAdminId: officialAdmin.uid,
      ownerAdminEmail: OFFICIAL_AFFILIATE_ADMIN_EMAIL,
      linkedWorkspaceUid: user.uid,
      linkedWorkspaceRole: role,
      linkedTenantId: cleanText(uData.tenantId || `workspace-${user.uid}`, 128),
      refCode: '',
      commissionRate: affCommissionRate,
      commissionType: affCommissionType,
      totalClicks: 0,
      totalSignups: 0,
      activePaidAdmins: 0,
      paidConversionsCount: 0,
      grossRevenueUsd: 0,
      totalCommissionUsd: 0,
      pendingCommissionUsd: 0,
      paidCommissionUsd: 0,
      netPlatformRevenueUsd: 0,
      language: ['ar', 'en', 'nl', 'de'].includes(String(uData.language || '').toLowerCase())
        ? String(uData.language).toLowerCase()
        : 'en',
      createdAt: now,
      updatedAt: now,
    });

    // Preserve existing workspace role, tenantId, and subscription completely untouched!
    batch.set(
      db.doc(`users/${user.uid}`),
      {
        affiliateEnrolled: true,
        affiliateStatus: 'pending',
        updatedAt: now,
      },
      { merge: true },
    );

    batch.create(db.collection('userManagementAudit').doc(), {
      actorId: user.uid,
      userId: user.uid,
      role,
      type: 'affiliate.workspace_user_enrolled',
      ownerAdminId: officialAdmin.uid,
      createdAt: FieldValue.serverTimestamp(),
    });

    await batch.commit();

    return {
      success: true,
      alreadyEnrolled: false,
      status: 'pending',
      refCode: '',
    };
  }

  throw new HttpsError('invalid-argument', 'Unknown official upgrade operation.');
}

/**
 * Server-side role & entitlement elevation invoked ONLY after `upklickofficial@gmail.com`
 * approves an upgrade request to `SaaS Mode / Agency` or `Business Setup`.
 * Never grants global `SUPER_ADMIN` privileges and preserves the existing tenant workspace.
 */
export async function applyOfficialResellerRoleUpgrade(db, auth, requestDoc) {
  if (!requestDoc || requestDoc.status !== 'approved') return { skipped: 'not_approved' };
  const officialAdmin = await resolveOfficialAffiliateAdmin(db, auth);
  if (!officialAdmin?.uid || requestDoc.providerId !== officialAdmin.uid) {
    return { skipped: 'not_official_provider' };
  }

  const planSnap = requestDoc.planId ? await db.doc(`billingPlans/${requestDoc.planId}`).get() : null;
  const planData = planSnap?.exists ? planSnap.data() || {} : {};
  const isAdminUpgrade =
    requestDoc.upgradeTargetAccountType === 'ADMIN' ||
    planData.targetAccountType === 'ADMIN';
  if (!isAdminUpgrade) return { skipped: 'not_admin_upgrade' };

  const targetUid = cleanText(requestDoc.requesterId, 128);
  if (!targetUid || targetUid === officialAdmin.uid) return { skipped: 'invalid_target' };

  const userRef = db.doc(`users/${targetUid}`);
  const userSnap = await userRef.get();
  if (!userSnap.exists) return { skipped: 'user_not_found' };
  const uData = userSnap.data() || {};
  if (String(uData.role || '').toUpperCase() === 'SUPER_ADMIN') {
    return { skipped: 'already_super_admin' };
  }

  const tenantId = cleanText(uData.tenantId || `workspace-${targetUid}`, 128);
  const now = new Date().toISOString();
  const tierAccounts =
    Number(requestDoc.requestedTierAccounts) ||
    Number(uData.selectedSubAccountsTier) ||
    Number(planData.limits?.clients) ||
    50;
  const grantsBusinessSetup = Boolean(
    requestDoc.businessSetupPackage ||
      planData.businessSetupPackage ||
      uData.businessSetupPackage,
  );
  const resolvedAdminTabs = sanitizeResellerAdminTabs(
    planData.allowedAdminTabs ?? OFFICIAL_ADMIN_PERMISSION_IDS,
  );

  const batch = db.batch();
  batch.set(
    userRef,
    {
      role: 'ADMIN',
      parentAdminId: officialAdmin.uid,
      resellerParentId: officialAdmin.uid,
      supportParentId: officialAdmin.uid,
      ownerId: officialAdmin.uid,
      adminPermissions: resolvedAdminTabs,
      selectedSubAccountsTier: tierAccounts,
      ...(grantsBusinessSetup ? { businessSetupPackage: true } : {}),
      upgradedAt: now,
      updatedAt: now,
    },
    { merge: true },
  );

  batch.set(
    db.doc(`settings/adminUserPermissions/users/${targetUid}`),
    {
      userId: targetUid,
      tenantId,
      name: cleanText(uData.name || requestDoc.requesterName || '', 120),
      email: cleanText(uData.email || requestDoc.requesterEmail || '', 160).toLowerCase(),
      permissions: resolvedAdminTabs,
      isFullAccess: OFFICIAL_ADMIN_PERMISSION_IDS.every(pid => resolvedAdminTabs.includes(pid)),
      ownerId: officialAdmin.uid,
      updatedAt: now,
      updatedBy: officialAdmin.uid,
      deleted: false,
    },
    { merge: true },
  );

  const subRef = db.doc(`billingSubscriptions/${targetUid}`);
  const subSnap = await subRef.get();
  if (subSnap.exists) {
    const subData = subSnap.data() || {};
    batch.set(
      subRef,
      {
        subscriberRole: 'ADMIN',
        ...(grantsBusinessSetup ? { businessSetupPackage: true } : {}),
        plan: {
          ...(subData.plan || {}),
          allowedAdminTabs: resolvedAdminTabs,
          limits: {
            ...(subData.plan?.limits || {}),
            clients: tierAccounts,
          },
          ...(grantsBusinessSetup ? { businessSetupPackage: true } : {}),
        },
        updatedAt: now,
      },
      { merge: true },
    );
  }

  batch.create(db.collection('userManagementAudit').doc(), {
    actorId: officialAdmin.uid,
    userId: targetUid,
    role: 'ADMIN',
    parentAdminId: officialAdmin.uid,
    type: 'official.reseller_upgrade_approved',
    requestId: requestDoc.id || '',
    selectedSubAccountsTier: tierAccounts,
    businessSetupPackage: grantsBusinessSetup,
    createdAt: FieldValue.serverTimestamp(),
  });

  await batch.commit();

  if (auth && typeof auth.setCustomUserClaims === 'function') {
    const currentUser = await auth.getUser(targetUid).catch(() => null);
    const existingClaims = currentUser?.customClaims || {};
    await auth
      .setCustomUserClaims(targetUid, {
        ...existingClaims,
        role: 'ADMIN',
        tenantId,
        parentAdminId: officialAdmin.uid,
        resellerParentId: officialAdmin.uid,
        allowedAdminTabs: resolvedAdminTabs,
      })
      .catch(() => null);
  }

  // Preserve & attach the user's existing workspace (`tenantId`) as their default Agency User sub-account
  // so all existing CRM leads, funnels, bookings, and media remain intact with zero data loss.
  const defaultAgencyResult = await ensureDefaultAgencySubAccount(db, auth, targetUid, {
    attachExistingWorkspaceTenantId: tenantId,
  }).catch(err => {
    console.warn('ensureDefaultAgencySubAccount after reseller upgrade failed:', targetUid, err?.message);
    return null;
  });

  return {
    upgraded: true,
    uid: targetUid,
    tierAccounts,
    businessSetupPackage: grantsBusinessSetup,
    ...(defaultAgencyResult?.agencyId ? { defaultAgencyUserId: defaultAgencyResult.agencyId } : {}),
  };
}
