import { payoutToken, reservePayout, settleWallet, transferStatus } from './paymob-affiliate-payout.js';
import { createHash, randomUUID } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { convertMoney, executeBilling } from './billing-engine.js';
import { readPlatformConfig } from './email-provider.js';
import { sendWithProvider } from './email/ses.js';
import {
  buildActiveScopedEmailLock,
  claimScopedEmailLock,
  classifyAuthEmailConflictError,
  createScopedEmailError,
  EMAIL_ALREADY_EXISTS_IN_SCOPE,
  releaseScopedEmailLock,
} from './email-uniqueness.js';

export const OFFICIAL_AFFILIATE_ADMIN_EMAIL = 'upklickofficial@gmail.com';

export function isOfficialAffiliateAdminEmail(email) {
  return typeof email === 'string' && email.trim().toLowerCase() === OFFICIAL_AFFILIATE_ADMIN_EMAIL;
}

function isActiveAdminUserData(data) {
  if (!data || typeof data !== 'object') return false;
  const role = String(data.role || '').toUpperCase();
  const status = String(data.status ?? 'Active').toLowerCase();
  return (
    role === 'ADMIN' &&
    ['active', 'activated'].includes(status) &&
    isOfficialAffiliateAdminEmail(data.email)
  );
}

export async function resolveOfficialAffiliateAdmin(db, auth = null) {
  try {
    const progSnap = await db.doc('settings/affiliateProgram').get();
    const pinnedUid = cleanText(progSnap.exists ? progSnap.data()?.ownerAdminId : '', 128);
    if (pinnedUid && !pinnedUid.includes('/')) {
      const pinnedSnap = await db.doc(`users/${pinnedUid}`).get();
      const pinnedData = pinnedSnap.exists ? pinnedSnap.data() : null;
      if (isActiveAdminUserData(pinnedData)) {
        return {
          uid: pinnedUid,
          email: OFFICIAL_AFFILIATE_ADMIN_EMAIL,
          name: cleanText(pinnedData.name || 'UpKlick', 100) || 'UpKlick',
          tenantId: cleanText(pinnedData.tenantId || `workspace-${pinnedUid}`, 128),
        };
      }
    }
  } catch {
    /* fall through to indexed email lookup */
  }

  try {
    if (typeof db.collection === 'function') {
      const snap = await db
        .collection('users')
        .where('email', '==', OFFICIAL_AFFILIATE_ADMIN_EMAIL)
        .limit(5)
        .get();
      const match = snap.docs?.find(d => isActiveAdminUserData(d.data()));
      if (match) {
        const data = match.data() || {};
        return {
          uid: match.id,
          email: OFFICIAL_AFFILIATE_ADMIN_EMAIL,
          name: cleanText(data.name || 'UpKlick', 100) || 'UpKlick',
          tenantId: cleanText(data.tenantId || `workspace-${match.id}`, 128),
        };
      }
    }
  } catch {
    /* fall through to Auth lookup */
  }

  if (auth && typeof auth.getUserByEmail === 'function') {
    try {
      const authUser = await auth.getUserByEmail(OFFICIAL_AFFILIATE_ADMIN_EMAIL);
      if (authUser?.uid && !authUser.disabled) {
        const userSnap = await db.doc(`users/${authUser.uid}`).get();
        const data = userSnap.exists ? userSnap.data() : null;
        if (isActiveAdminUserData(data)) {
          return {
            uid: authUser.uid,
            email: OFFICIAL_AFFILIATE_ADMIN_EMAIL,
            name: cleanText(data.name || authUser.displayName || 'UpKlick', 100) || 'UpKlick',
            tenantId: cleanText(data.tenantId || `workspace-${authUser.uid}`, 128),
          };
        }
      }
    } catch {
      /* not found */
    }
  }

  return null;
}

function belongsToOfficialAffiliateAdmin(record, officialAdminId = '') {
  if (!record || typeof record !== 'object') return false;
  const ownerId = cleanText(record.ownerAdminId, 128);
  if (!ownerId) return true; // Preserves legacy & TEST-UPK-20261221* records
  if (officialAdminId && ownerId === officialAdminId) return true;
  return isOfficialAffiliateAdminEmail(record.ownerAdminEmail);
}

function transactionStore(db, tx) {
  return {
    get: async path => {
      const snap = await tx.get(db.doc(path));
      return snap.exists ? snap.data() : undefined;
    },
    query: async (collectionName, field, value) => {
      if (typeof db.collection !== 'function') return [];
      const snap = await tx.get(db.collection(collectionName).where(field, '==', value));
      return snap.docs ? snap.docs.map(d => ({ ...d.data(), id: d.id })) : [];
    },
    id: () =>
      typeof db.collection === 'function'
        ? db.collection('billingLedger').doc().id
        : `bill_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    commit: writes => {
      for (const [path, data] of writes) {
        tx.set(db.doc(path), data);
      }
    },
  };
}

function sanitizePublicPlanDoc(id, data) {
  const name =
    typeof data.name === 'string'
      ? { en: data.name, ar: data.name }
      : data.name && typeof data.name === 'object'
        ? data.name
        : { en: 'Plan', ar: 'باقة' };
  const description =
    typeof data.description === 'string'
      ? { en: data.description, ar: data.description }
      : data.description && typeof data.description === 'object'
        ? data.description
        : { en: '', ar: '' };
  const badge =
    typeof data.badge === 'string'
      ? { en: data.badge, ar: data.badge }
      : data.badge && typeof data.badge === 'object'
        ? data.badge
        : { en: '', ar: '' };
  const features =
    data.features && typeof data.features === 'object'
      ? data.features
      : { en: [], ar: [] };
  const aiCredits = Number(data.aiCredits ?? data.credits ?? 0) || 0;
  const emailCredits = Number(data.emailCredits ?? 0) || 0;
  return {
    id,
    kind: data.kind === 'trial' ? 'trial' : 'plan',
    name,
    description,
    badge,
    price: round2(data.price ?? 0),
    currency: String(data.currency || 'USD').toUpperCase(),
    billingType: String(data.billingType || 'monthly'),
    durationDays: Number(data.durationDays) || 0,
    credits: aiCredits,
    aiCredits,
    emailCredits,
    features,
    toolsCount: Array.isArray(data.tools) ? data.tools.length : 0,
  };
}

const ADMIN_MANUAL_PAYOUT_METHODS = [
  'vodafone_cash',
  'instapay',
  'etisalat_cash',
  'orange_cash',
  'bank_transfer',
  'stc_pay',
];

const LEGACY_PAYOUT_METHODS = ['paymob', 'paypal', 'wise', 'stripe'];

const PAYOUT_METHOD_ALIASES = {
  vodafone: 'vodafone_cash',
  vodafone_cash: 'vodafone_cash',
  instapay: 'instapay',
  etisalat: 'etisalat_cash',
  etisalat_cash: 'etisalat_cash',
  orange: 'orange_cash',
  orange_cash: 'orange_cash',
  bank: 'bank_transfer',
  bank_transfer: 'bank_transfer',
  stc: 'stc_pay',
  stc_pay: 'stc_pay',
  paymob: 'paymob',
  paypal: 'paypal',
  wise: 'wise',
  stripe: 'stripe',
};

function normalizePayoutMethodId(raw) {
  if (typeof raw !== 'string') return '';
  return PAYOUT_METHOD_ALIASES[raw.trim().toLowerCase()] || '';
}

const DEFAULT_PROGRAM_SETTINGS = {
  defaultCommissionRate: 10,
  commissionType: 'recurring',
  attributionWindowDays: 30,
  qualificationDays: 30,
  minPayoutThreshold: 50,
  autoApproveCommissions: false,
  maturityNotificationsEnabled: true,
  payoutMethods: [...ADMIN_MANUAL_PAYOUT_METHODS],
  payoutRailsCatalogVersion: 2,
  programActive: true,
};

const DAY_MS = 86_400_000;

function resolveQualificationDays(aff, prog) {
  if (
    typeof aff?.qualificationDays === 'number' &&
    Number.isFinite(aff.qualificationDays) &&
    aff.qualificationDays >= 0 &&
    aff.qualificationDays <= 365
  ) {
    return Math.round(aff.qualificationDays);
  }
  const progDays = Number(prog?.qualificationDays);
  if (Number.isFinite(progDays) && progDays >= 0 && progDays <= 365) {
    return Math.round(progDays);
  }
  return DEFAULT_PROGRAM_SETTINGS.qualificationDays;
}

function resolveCommissionMaturesAt(comm, fallbackDays = DEFAULT_PROGRAM_SETTINGS.qualificationDays) {
  if (typeof comm?.maturesAt === 'string' && comm.maturesAt) {
    const parsed = Date.parse(comm.maturesAt);
    if (!Number.isNaN(parsed)) return new Date(parsed).toISOString();
  }
  const baseIso = comm?.activatedAt || comm?.createdAt || '';
  const baseMs = Date.parse(baseIso);
  if (Number.isNaN(baseMs)) return '';
  const days =
    typeof comm?.qualificationDays === 'number' &&
    Number.isFinite(comm.qualificationDays) &&
    comm.qualificationDays >= 0
      ? Math.round(comm.qualificationDays)
      : Math.max(0, Math.round(Number(fallbackDays) || 0));
  return new Date(baseMs + days * DAY_MS).toISOString();
}

function isCommissionMatured(comm, nowMs = Date.now(), fallbackDays = DEFAULT_PROGRAM_SETTINGS.qualificationDays) {
  const maturesAt = resolveCommissionMaturesAt(comm, fallbackDays);
  if (!maturesAt) return false;
  return Date.parse(maturesAt) <= nowMs;
}

function sanitizePayoutMethodsConfig(rawConfig, allowedMethods, existingConfig = null) {
  const allowed = new Set(Array.isArray(allowedMethods) ? allowedMethods : ADMIN_MANUAL_PAYOUT_METHODS);
  allowed.add('paymob');
  if (existingConfig && typeof existingConfig === 'object') {
    for (const key of Object.keys(existingConfig)) {
      const normExisting = normalizePayoutMethodId(key);
      if (normExisting && LEGACY_PAYOUT_METHODS.includes(normExisting)) {
        allowed.add(normExisting);
      }
    }
  }
  const result = {};
  if (!rawConfig || typeof rawConfig !== 'object') return result;
  for (const [rawKey, entry] of Object.entries(rawConfig)) {
    const methodId = normalizePayoutMethodId(rawKey);
    if (!methodId || !allowed.has(methodId)) continue;
    if (!entry || typeof entry !== 'object') continue;
    const instructions = cleanText(entry.instructions, 500);
    const bankName = cleanText(entry.bankName, 120);
    const accountHolder = cleanText(entry.accountHolder, 120);
    const iban = cleanText(entry.iban, 50);
    result[methodId] = {
      enabled: Boolean(entry.enabled),
      details: cleanText(entry.details, 500),
      ...(instructions ? { instructions } : {}),
      ...(bankName ? { bankName } : {}),
      ...(accountHolder ? { accountHolder } : {}),
      ...(iban ? { iban } : {}),
      updatedAt: new Date().toISOString(),
    };
  }
  return result;
}

const round2 = value => Math.round((Number(value) || 0) * 100) / 100;

function cleanText(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function isEmail(value) {
  return typeof value === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function normalizeRefCode(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
}

export function maskPersonName(fullName) {
  const clean = cleanText(fullName, 80);
  if (!clean) return 'Partner Client';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    const first = parts[0];
    const lastInitial = Array.from(parts[parts.length - 1])[0] || '';
    return `${first} ${lastInitial.toUpperCase()}.`;
  }
  const chars = Array.from(parts[0]);
  if (chars.length <= 2) return `${chars[0] || 'C'}***`;
  return `${chars.slice(0, 2).join('')}***`;
}

export function maskEmailAddress(rawEmail) {
  const clean = cleanText(rawEmail, 160).toLowerCase();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0) return '***@***.com';
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  const visibleLocal = local.length <= 2 ? local.slice(0, 1) : local.slice(0, 2);
  return `${visibleLocal}***@${domain}`;
}

function normalizeProgramSettings(raw) {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_PROGRAM_SETTINGS };
  const rate = Number(raw.defaultCommissionRate);
  const days = Number(raw.attributionWindowDays);
  const qualDays = Number(raw.qualificationDays);
  const minPayout = Number(raw.minPayoutThreshold);
  const rawArr = Array.isArray(raw.payoutMethods) ? raw.payoutMethods : [];
  const catalogVersion = Number(raw.payoutRailsCatalogVersion) || 0;
  const hasLegacyIds = rawArr.some(
    m => typeof m === 'string' && LEGACY_PAYOUT_METHODS.includes(m.trim().toLowerCase()),
  );

  let methods = [];
  if (catalogVersion < 2 && hasLegacyIds) {
    methods = [...ADMIN_MANUAL_PAYOUT_METHODS];
  } else {
    const seen = new Set();
    for (const item of rawArr) {
      const norm = normalizePayoutMethodId(item);
      if (norm && ADMIN_MANUAL_PAYOUT_METHODS.includes(norm) && !seen.has(norm)) {
        seen.add(norm);
        methods.push(norm);
      }
    }
  }

  return {
    defaultCommissionRate:
      Number.isFinite(rate) && rate >= 0 && rate <= 100
        ? round2(rate)
        : DEFAULT_PROGRAM_SETTINGS.defaultCommissionRate,
    commissionType:
      raw.commissionType === 'first_payment' ? 'first_payment' : 'recurring',
    attributionWindowDays:
      Number.isFinite(days) && days >= 1 && days <= 365
        ? Math.round(days)
        : DEFAULT_PROGRAM_SETTINGS.attributionWindowDays,
    qualificationDays:
      Number.isFinite(qualDays) && qualDays >= 0 && qualDays <= 365
        ? Math.round(qualDays)
        : DEFAULT_PROGRAM_SETTINGS.qualificationDays,
    minPayoutThreshold:
      Number.isFinite(minPayout) && minPayout >= 0 && minPayout <= 100000
        ? round2(minPayout)
        : DEFAULT_PROGRAM_SETTINGS.minPayoutThreshold,
    autoApproveCommissions: Boolean(raw.autoApproveCommissions),
    maturityNotificationsEnabled: raw.maturityNotificationsEnabled !== false,
    payoutMethods: methods.length > 0 ? methods : [...ADMIN_MANUAL_PAYOUT_METHODS],
    payoutRailsCatalogVersion: 2,
    programActive: raw.programActive !== false,
  };
}

async function withAffiliateLock(db, lockKey, action) {
  const ref = db.doc(`platformAccountLocks/aff_${lockKey}`);
  const token = randomUUID();
  await db.runTransaction(async tx => {
    const current = (await tx.get(ref)).data();
    if (current?.expiresAt > Date.now()) {
      throw new HttpsError(
        'aborted',
        'Another request is already in progress. Please try again in a moment.',
      );
    }
    tx.set(ref, { token, expiresAt: Date.now() + 90000 });
  });
  try {
    return await action();
  } finally {
    await db
      .runTransaction(async tx => {
        if ((await tx.get(ref)).data()?.token === token) tx.delete(ref);
      })
      .catch(() => null);
  }
}

async function generateUniqueReferralCode(db, name, preferredCode = '') {
  const explicit = normalizeRefCode(preferredCode);
  if (explicit && explicit.length >= 3) {
    const snap = await db.doc(`affiliateCodes/${explicit}`).get();
    if (!snap.exists) return explicit;
  }

  const baseAlpha = String(name || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
  const prefix = baseAlpha.length >= 3 ? baseAlpha : 'UPK';

  for (let attempt = 0; attempt < 12; attempt++) {
    const suffix = randomUUID().replace(/-/g, '').slice(0, 4).toUpperCase();
    const candidate = `${prefix}${suffix}`.slice(0, 16);
    const exists = (await db.doc(`affiliateCodes/${candidate}`).get()).exists;
    if (!exists) return candidate;
  }
  return `UPK${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

async function sendAffiliateApprovalEmail(db, { email, name, refCode, commissionRate, language, appOrigin }) {
  try {
    const config = await readPlatformConfig(db);
    if (!config?.smtpUser || !config?.smtpPassword) {
      return false;
    }
    const cleanOrigin = String(appOrigin || 'https://app.upklick.net').replace(/\/+$/, '');
    const dashboardUrl = `${cleanOrigin}/affiliate`;
    const referralUrl = `${cleanOrigin}/ref/${encodeURIComponent(refCode)}`;
    const locale = ['ar', 'en', 'nl', 'de'].includes(String(language || '').slice(0, 2).toLowerCase())
      ? String(language).slice(0, 2).toLowerCase()
      : 'en';
    const isAr = locale === 'ar';

    const subject =
      locale === 'ar'
        ? 'تمت الموافقة على انضمامك لبرنامج شركاء UpKlick!'
        : locale === 'nl'
          ? 'Je UpKlick Partner-aanvraag is goedgekeurd!'
          : locale === 'de'
            ? 'Deine UpKlick-Partnerbewerbung wurde genehmigt!'
            : 'Your UpKlick Affiliate Partner Account is Approved!';

    const greeting =
      locale === 'ar'
        ? `مرحباً ${name || 'شريكنا العزيز'}،`
        : locale === 'nl'
          ? `Hallo ${name || 'Partner'},`
          : locale === 'de'
            ? `Hallo ${name || 'Partner'},`
            : `Hi ${name || 'Partner'},`;

    const bodyLine =
      locale === 'ar'
        ? `يسعدنا إبلاغك بالموافقة على حسابك في برنامج شركاء UpKlick بنسبة عمولة ${commissionRate}%. يمكنك الآن مشاركة رابط الإحالة الخاص بك ومتابعة أرباحك مباشرة من لوحة الشركاء.`
        : locale === 'nl'
          ? `Je aanvraag voor het UpKlick Partnerprogramma is goedgekeurd met ${commissionRate}% commissie. Deel je persoonlijke verwijzingslink en volg je inkomsten live in je partnerdashboard.`
          : locale === 'de'
            ? `Dein Konto im UpKlick-Partnerprogramm wurde mit ${commissionRate}% Provision freigeschaltet. Teile jetzt deinen persönlichen Empfehlungslink und verfolge deine Einnahmen im Partner-Dashboard.`
            : `Congratulations! Your UpKlick Affiliate Partner application has been approved at a ${commissionRate}% commission rate. You can now share your unique referral link and track clicks, referrals, and payouts in real time.`;

    const ctaLabel =
      locale === 'ar'
        ? 'فتح لوحة تحكم الشركاء'
        : locale === 'nl'
          ? 'Open Partnerdashboard'
          : locale === 'de'
            ? 'Partner-Dashboard öffnen'
            : 'Open Partner Dashboard';

    const linkLabel =
      locale === 'ar'
        ? 'رابط الإحالة الخاص بك:'
        : locale === 'nl'
          ? 'Jouw unieke verwijzingslink:'
          : locale === 'de'
            ? 'Dein persönlicher Empfehlungslink:'
            : 'Your Unique Referral Link:';

    const html = `<!doctype html>
<html lang="${locale}" dir="${isAr ? 'rtl' : 'ltr'}">
<body style="margin:0;padding:32px 16px;background:#f4f5fa;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#111827;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;border:1px solid #e5e7eb;overflow:hidden;box-shadow:0 12px 32px rgba(15,23,42,0.06);">
    <div style="padding:24px 28px;background:linear-gradient(135deg,#7C3AED,#5B21B6);color:#ffffff;">
      <div style="font-size:12px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;opacity:0.85;">UpKlick Partner Network</div>
      <h1 style="margin:8px 0 0;font-size:22px;line-height:1.3;">${subject}</h1>
    </div>
    <div style="padding:28px;">
      <p style="margin:0 0 14px;font-size:15px;font-weight:600;">${greeting}</p>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.65;color:#4b5563;">${bodyLine}</p>
      <div style="padding:14px 16px;border-radius:12px;background:#f5f3ff;border:1px solid #ddd6fe;margin-bottom:22px;">
        <div style="font-size:11px;font-weight:700;color:#6d28d9;margin-bottom:6px;">${linkLabel}</div>
        <a href="${referralUrl}" style="font-size:13px;font-weight:600;color:#4c1d95;word-break:break-all;text-decoration:none;">${referralUrl}</a>
      </div>
      <a href="${dashboardUrl}" style="display:inline-block;padding:12px 22px;border-radius:10px;background:#7C3AED;color:#ffffff;font-size:14px;font-weight:600;text-decoration:none;">${ctaLabel}</a>
    </div>
  </div>
</body>
</html>`;

    const text = `${greeting}\n\n${bodyLine}\n\n${linkLabel} ${referralUrl}\n\n${ctaLabel}: ${dashboardUrl}`;
    const res = await sendWithProvider(config, {
      to: email,
      subject,
      html,
      text,
      tags: [{ name: 'type', value: 'affiliate_approved' }],
    });
    return Boolean(res?.success);
  } catch (err) {
    console.warn('sendAffiliateApprovalEmail skipped:', err?.message || err);
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* 1. Public Callable: Affiliate Apply & Click Tracking               */
/* ------------------------------------------------------------------ */

export async function affiliatePublicRequest(request, { db, auth }) {
  const input = request?.data ?? {};
  const operation = cleanText(input.operation, 40);

  if (operation === 'getProgramPlans') {
    const officialAdmin = await resolveOfficialAffiliateAdmin(db, auth);
    if (!officialAdmin) {
      return { plans: [], trial: null, programActive: false, partner: null };
    }
    const candidateRef = normalizeRefCode(input.refCode);
    const [progSnap, plansSnap, partnerAttribution] = await Promise.all([
      db.doc('settings/affiliateProgram').get(),
      db.collection('billingPlans').where('ownerId', '==', officialAdmin.uid).get(),
      candidateRef ? resolveActiveAffiliateForSignup(db, candidateRef, officialAdmin.uid) : Promise.resolve(null),
    ]);
    const prog = normalizeProgramSettings(progSnap.exists ? progSnap.data() : null);
    const plans = [];
    let trial = null;
    for (const docSnap of plansSnap.docs || []) {
      const data = docSnap.data() || {};
      if (data.status !== 'active' || data.visible === false) continue;
      if (data.kind === 'trial') {
        if (data.enabled !== false) {
          trial = sanitizePublicPlanDoc(docSnap.id, data);
        }
      } else if (data.kind === 'plan') {
        plans.push(sanitizePublicPlanDoc(docSnap.id, data));
      }
    }
    plans.sort((a, b) => a.price - b.price);
    return {
      plans,
      trial,
      programActive: prog.programActive !== false,
      partner: partnerAttribution
        ? {
            code: partnerAttribution.refCode,
            affiliateName: partnerAttribution.affiliateName || 'UpKlick Partner',
            active: true,
          }
        : null,
    };
  }

  if (operation === 'registerReferredClient') {
    const name = cleanText(input.name, 80);
    const rawWorkspace = cleanText(input.workspaceName, 80);
    const workspaceName =
      rawWorkspace.length >= 2
        ? rawWorkspace
        : name.length >= 2
          ? `${name} Workspace`.slice(0, 80)
          : '';
    const email = cleanText(input.email, 160).toLowerCase();
    const password = typeof input.password === 'string' ? input.password : '';
    const requestId = cleanText(input.requestId, 120);
    const candidateRefCode = normalizeRefCode(input.refCode);
    const requestedPlanId = cleanText(input.planId, 160);
    const rawLang = cleanText(input.language, 10).toLowerCase();
    const language = ['ar', 'en', 'nl', 'de'].includes(rawLang) ? rawLang : 'en';

    if (name.length < 2) {
      throw new HttpsError('invalid-argument', 'Enter your full name (at least 2 characters).');
    }
    if (!isEmail(email)) {
      throw new HttpsError('invalid-argument', 'Enter a valid work email address.');
    }
    if (password.length < 8 || password.length > 128) {
      throw new HttpsError('invalid-argument', 'Enter a password between 8 and 128 characters.');
    }
    if (!requestId || !/^[\w-]{6,120}$/.test(requestId)) {
      throw new HttpsError('invalid-argument', 'A valid signup request token is required.');
    }

    const officialAdmin = await resolveOfficialAffiliateAdmin(db, auth);
    if (!officialAdmin) {
      throw new HttpsError('failed-precondition', 'Affiliate signups are temporarily unavailable.');
    }

    const attribution = await resolveActiveAffiliateForSignup(db, candidateRefCode, officialAdmin.uid);
    let selectedPlan = null;
    if (requestedPlanId && !requestedPlanId.includes('/')) {
      const planSnap = await db.doc(`billingPlans/${requestedPlanId}`).get();
      const planData = planSnap.exists ? planSnap.data() : null;
      if (
        planData &&
        planData.ownerId === officialAdmin.uid &&
        planData.kind === 'plan' &&
        planData.status === 'active' &&
        planData.visible !== false
      ) {
        selectedPlan = { id: requestedPlanId, ...planData };
      } else {
        throw new HttpsError('invalid-argument', 'Selected plan is not available.');
      }
    }

    const uid = createHash('sha256')
      .update(`upklick-aff-client:${requestId}`)
      .digest('hex')
      .slice(0, 28);
    const userRef = db.doc(`users/${uid}`);
    const tenantId = `workspace-${uid}`;

    return withAffiliateLock(db, uid, async () => {
      const existing = (await userRef.get()).data();
      if (existing) {
        if (existing.email !== email || existing.supportParentId !== officialAdmin.uid) {
          throw new HttpsError('already-exists', 'This signup request token was already used.');
        }
        return {
          id: uid,
          tenantId: existing.tenantId || tenantId,
          role: 'USER',
          planAssigned: true,
          checkoutPlanId: selectedPlan?.id || existing.assignedPlanId || null,
          ...(existing.referredByCode ? { referredByCode: existing.referredByCode } : {}),
        };
      }

      const scopeOwnerId = officialAdmin.uid;
      const emailClaim = await claimScopedEmailLock(db, auth, {
        scopeOwnerId,
        email,
        uid,
        role: 'USER',
        excludeUid: uid,
      });

      let authCreated = false;
      let lockFinalized = false;
      try {
        try {
          await auth.createUser({
            uid,
            email,
            password,
            displayName: name,
            disabled: true,
          });
          authCreated = true;
        } catch (err) {
          if (err?.code === 'auth/email-already-exists' || err?.code === 'auth/uid-already-exists') {
            throw await classifyAuthEmailConflictError(db, err, { scopeOwnerId, email, excludeUid: uid });
          }
          throw err;
        }

        const now = new Date().toISOString();
        await auth.setCustomUserClaims(uid, { role: 'USER', tenantId });
        const batch = db.batch();
        const root = db.doc(`tenants/${tenantId}`);

        batch.create(userRef, {
          id: uid,
          name,
          email,
          normalizedEmail: email,
          scopeOwnerId,
          role: 'USER',
          status: 'Active',
          created: now,
          activatedAt: now,
          createdBy: officialAdmin.uid,
          ownerId: officialAdmin.uid,
          supportParentId: officialAdmin.uid,
          tenantId,
          tenantName: workspaceName,
          language,
          applyFreePlan: !selectedPlan,
          signupSource: attribution ? 'affiliate_referral' : 'official_direct_signup',
          ...(selectedPlan ? { assignedPlanId: selectedPlan.id } : {}),
          ...(attribution
            ? {
                referredByAffiliateId: attribution.affiliateId,
                referredByCode: attribution.refCode,
                referredOwnerAdminId: officialAdmin.uid,
                referredAt: now,
              }
            : {}),
        });
        if (emailClaim.lockRef) {
          batch.set(emailClaim.lockRef, buildActiveScopedEmailLock(emailClaim, uid, { role: 'USER' }));
        }

        batch.create(root, {
          name: workspaceName,
          ownerId: uid,
          supportParentId: officialAdmin.uid,
        });

        batch.create(root.collection('members').doc(uid), {
          name,
          email,
          role: 'Owner',
          status: 'Active',
          active: true,
          permissions: ['*'],
          activatedAt: now,
        });

        if (attribution) {
          const initialPlanName = selectedPlan
            ? (typeof selectedPlan.name === 'string'
                ? selectedPlan.name
                : selectedPlan.name?.en || 'Selected Plan')
            : 'Free Trial';
          batch.create(db.doc(`affiliateReferrals/${uid}`), {
            id: uid,
            adminId: uid,
            subscriberId: uid,
            referredRole: 'USER',
            ownerAdminId: officialAdmin.uid,
            ownerAdminEmail: OFFICIAL_AFFILIATE_ADMIN_EMAIL,
            affiliateId: attribution.affiliateId,
            refCode: attribution.refCode,
            maskedName: maskPersonName(name),
            maskedEmail: maskEmailAddress(email),
            workspaceName,
            status: 'pending',
            currentPlanId: selectedPlan?.id || '',
            currentPlanName: initialPlanName,
            totalGrossUsd: 0,
            totalCommissionUsd: 0,
            paymentsCount: 0,
            signupDate: now,
            updatedAt: now,
          });
          batch.update(db.doc(`affiliates/${attribution.affiliateId}`), {
            totalSignups: FieldValue.increment(1),
            updatedAt: now,
          });
        }

        await batch.commit();
        lockFinalized = true;
      } catch (err) {
        if (!lockFinalized) {
          await releaseScopedEmailLock(db, emailClaim);
        }
        if (authCreated) {
          await auth.deleteUser(uid).catch(() => null);
        }
        throw err;
      }

      await auth.updateUser(uid, { disabled: false });

      let planAssigned = false;
      if (!selectedPlan) {
        try {
          const provResult = await db.runTransaction(tx =>
            executeBilling(
              'provisionFreePlan',
              { subscriberId: uid },
              {
                uid: 'affiliate-signup-system',
                role: 'SYSTEM',
                name,
                email,
                supportParentId: officialAdmin.uid,
              },
              transactionStore(db, tx),
              now,
            ),
          );
          planAssigned = Boolean(provResult?.assigned);
          if (planAssigned && attribution) {
            const subPlanName =
              typeof provResult?.subscription?.plan?.name === 'string'
                ? provResult.subscription.plan.name
                : provResult?.subscription?.plan?.name?.en || 'Free Trial';
            await db.doc(`affiliateReferrals/${uid}`).set(
              {
                status: 'trial',
                ...(provResult?.subscription?.planId ? { currentPlanId: provResult.subscription.planId } : {}),
                currentPlanName: subPlanName,
                updatedAt: now,
              },
              { merge: true },
            ).catch(() => null);
          }
        } catch (err) {
          console.warn('Affiliate referred client free plan provisioning skipped:', err?.message || err);
        }
      }

      return {
        id: uid,
        tenantId,
        role: 'USER',
        planAssigned,
        checkoutPlanId: selectedPlan?.id || null,
        ...(attribution ? { referredByCode: attribution.refCode } : {}),
      };
    });
  }

  if (operation === 'trackClick') {
    const refCode = normalizeRefCode(input.refCode);
    if (!refCode || refCode.length < 2) {
      return { tracked: false, reason: 'invalid_code' };
    }
    const visitorToken = cleanText(input.visitorToken, 80) || 'anon';
    const landingPath = cleanText(input.landingPath, 160) || `/ref/${refCode}`;
    const referrer = cleanText(input.referrer, 120);
    const now = new Date().toISOString();
    const day = now.slice(0, 10);
    const visitorHash = createHash('sha256')
      .update(`aff-click:${refCode}:${visitorToken}:${day}`)
      .digest('hex')
      .slice(0, 32);

    const officialAdmin = await resolveOfficialAffiliateAdmin(db, auth);
    const codeSnap = await db.doc(`affiliateCodes/${refCode}`).get();
    if (!codeSnap.exists || codeSnap.data()?.active === false) {
      return { tracked: false, reason: 'inactive_code' };
    }
    const affiliateId = String(codeSnap.data()?.affiliateId || '');
    if (!affiliateId) return { tracked: false, reason: 'missing_affiliate' };

    const clickRef = db.doc(`affiliateClicks/${visitorHash}`);
    const affRef = db.doc(`affiliates/${affiliateId}`);

    const recorded = await db.runTransaction(async tx => {
      const [existingClick, affSnap] = await Promise.all([tx.get(clickRef), tx.get(affRef)]);
      if (existingClick.exists) return false;
      const affData = affSnap.exists ? affSnap.data() : null;
      if (!affData || affData.status !== 'active') return false;
      if (officialAdmin && !belongsToOfficialAffiliateAdmin(affData, officialAdmin.uid)) return false;

      tx.create(clickRef, {
        id: visitorHash,
        affiliateId,
        refCode,
        ownerAdminId: officialAdmin?.uid || cleanText(affData.ownerAdminId, 128),
        ownerAdminEmail: OFFICIAL_AFFILIATE_ADMIN_EMAIL,
        visitorHash,
        landingPath,
        ...(referrer ? { referrer } : {}),
        day,
        createdAt: now,
      });
      tx.update(affRef, {
        totalClicks: FieldValue.increment(1),
        updatedAt: now,
      });
      return true;
    });

    return { tracked: recorded, refCode };
  }

  if (operation === 'apply') {
    const name = cleanText(input.name, 100);
    const email = cleanText(input.email, 160).toLowerCase();
    const password = typeof input.password === 'string' ? input.password : '';
    const phone = cleanText(input.phone, 40);
    const niche = cleanText(input.niche, 80) || 'other';
    const experience = cleanText(input.experience, 500);
    const socialUrl = cleanText(input.socialUrl, 300);
    const heardFrom = cleanText(input.heardFrom, 160);
    const promotionPlan = cleanText(input.promotionPlan, 1200);
    const payoutMethod = normalizePayoutMethodId(input.payoutMethod) || 'bank_transfer';
    const payoutDetails = cleanText(input.payoutDetails, 500);
    const agreedToTerms = input.agreedToTerms === true;
    const rawLang = cleanText(input.language, 10).toLowerCase();
    const language = ['ar', 'en', 'nl', 'de'].includes(rawLang) ? rawLang : 'en';
    const requestId = cleanText(input.requestId, 120);

    if (name.length < 2) {
      throw new HttpsError('invalid-argument', 'Please enter your full name (at least 2 characters).');
    }
    if (!isEmail(email)) {
      throw new HttpsError('invalid-argument', 'Please enter a valid email address.');
    }
    if (password.length < 8 || password.length > 128) {
      throw new HttpsError('invalid-argument', 'Password must be between 8 and 128 characters.');
    }
    if (!experience) {
      throw new HttpsError('invalid-argument', 'Please share your experience and audience reach.');
    }
    if (!promotionPlan) {
      throw new HttpsError('invalid-argument', 'Please describe how you plan to promote UpKlick.');
    }
    if (!agreedToTerms) {
      throw new HttpsError('invalid-argument', 'Please agree to the Affiliate Partner Terms to apply.');
    }
    if (!requestId || !/^[\w-]{6,120}$/.test(requestId)) {
      throw new HttpsError('invalid-argument', 'Invalid application request token.');
    }

    const officialAdmin = await resolveOfficialAffiliateAdmin(db, auth);
    if (!officialAdmin) {
      throw new HttpsError('failed-precondition', 'Affiliate applications are temporarily unavailable.');
    }

    const progSnap = await db.doc('settings/affiliateProgram').get();
    const prog = normalizeProgramSettings(progSnap.exists ? progSnap.data() : null);
    if (prog.programActive === false) {
      throw new HttpsError('failed-precondition', 'Affiliate applications are temporarily paused.');
    }

    const uid = createHash('sha256')
      .update(`upklick-affiliate-apply:${requestId}`)
      .digest('hex')
      .slice(0, 28);

    return withAffiliateLock(db, uid, async () => {
      const affRef = db.doc(`affiliates/${uid}`);
      const userRef = db.doc(`users/${uid}`);
      const existing = await affRef.get();
      if (existing.exists) {
        const existingData = existing.data() || {};
        if (existingData.email !== email) {
          throw new HttpsError('already-exists', 'This application token has already been used.');
        }
        return { id: uid, status: existingData.status || 'pending' };
      }

      const scopeOwnerId = officialAdmin.uid;
      const emailClaim = await claimScopedEmailLock(db, auth, {
        scopeOwnerId,
        email,
        uid,
        role: 'AFFILIATE',
        excludeUid: uid,
      });

      let authCreated = false;
      let lockFinalized = false;
      try {
        const existingAffSnap = await db
          .collection('affiliates')
          .where('email', '==', email)
          .limit(1)
          .get();
        if (!existingAffSnap.empty) {
          throw createScopedEmailError(EMAIL_ALREADY_EXISTS_IN_SCOPE);
        }

        try {
          await auth.createUser({
            uid,
            email,
            password,
            displayName: name,
            disabled: true,
          });
          authCreated = true;
        } catch (err) {
          if (err?.code === 'auth/email-already-exists' || err?.code === 'auth/uid-already-exists') {
            throw await classifyAuthEmailConflictError(db, err, { scopeOwnerId, email, excludeUid: uid });
          }
          throw err;
        }

        await auth.setCustomUserClaims(uid, { role: 'AFFILIATE' });
        const now = new Date().toISOString();
        const batch = db.batch();

        batch.create(userRef, {
          id: uid,
          uid,
          name,
          email,
          normalizedEmail: email,
          scopeOwnerId,
          ...(phone ? { phone } : {}),
          role: 'AFFILIATE',
          status: 'Active',
          affiliateStatus: 'pending',
          ownerAdminId: officialAdmin.uid,
          ownerAdminEmail: OFFICIAL_AFFILIATE_ADMIN_EMAIL,
          supportParentId: officialAdmin.uid,
          language,
          created: now,
          createdAt: now,
          activatedAt: now,
          createdBy: uid,
        });
        if (emailClaim.lockRef) {
          batch.set(emailClaim.lockRef, buildActiveScopedEmailLock(emailClaim, uid, { role: 'AFFILIATE' }));
        }

        batch.create(affRef, {
          id: uid,
          uid,
          name,
          email,
          phone,
          niche,
          experience,
          socialUrl,
          heardFrom,
          promotionPlan,
          bio: '',
          payoutMethod,
          payoutDetails,
          agreedToTerms: true,
          agreedAt: now,
          status: 'pending',
          ownerAdminId: officialAdmin.uid,
          ownerAdminEmail: OFFICIAL_AFFILIATE_ADMIN_EMAIL,
          refCode: '',
          commissionRate: null,
          commissionType: 'inherit',
          totalClicks: 0,
          totalSignups: 0,
          activePaidAdmins: 0,
          paidConversionsCount: 0,
          grossRevenueUsd: 0,
          totalCommissionUsd: 0,
          pendingCommissionUsd: 0,
          paidCommissionUsd: 0,
          netPlatformRevenueUsd: 0,
          language,
          createdAt: now,
          updatedAt: now,
        });

        batch.create(db.collection('userManagementAudit').doc(), {
          actorId: uid,
          userId: uid,
          role: 'AFFILIATE',
          type: 'affiliate.application_submitted',
          email,
          name,
          niche,
          createdAt: FieldValue.serverTimestamp(),
        });

        await batch.commit();
        lockFinalized = true;
      } catch (err) {
        if (!lockFinalized) {
          await releaseScopedEmailLock(db, emailClaim);
        }
        if (authCreated) {
          await auth.deleteUser(uid).catch(() => null);
        }
        throw err;
      }

      await auth.updateUser(uid, { disabled: false });
      return { id: uid, status: 'pending' };
    });
  }

  throw new HttpsError('invalid-argument', 'Unknown public affiliate operation.');
}

/* ------------------------------------------------------------------ */
/* 2. Authenticated Callable: Official Admin & Affiliate Operations    */
/* ------------------------------------------------------------------ */

function assertOfficialAffiliateAdminAccess(user, authToken) {
  if (authToken?.impersonatedBy) {
    throw new HttpsError('permission-denied', 'Affiliate Management access is restricted.');
  }
  const role = String(user?.role || '').toUpperCase();
  const active = ['active', 'activated'].includes(String(user?.status ?? 'Active').toLowerCase());
  const verifiedEmail = authToken?.email || user?.email || '';
  if (!active || role !== 'ADMIN' || !isOfficialAffiliateAdminEmail(verifiedEmail)) {
    throw new HttpsError('permission-denied', 'Affiliate Management access is restricted.');
  }
}

export async function affiliateServiceRequest(
  request,
  { actor, db, auth, appOrigin = 'https://app.upklick.net', getPayoutToken = payoutToken, sendPayout = transferStatus },
) {
  const user = await actor(request);
  const input = request?.data ?? {};
  const operation = cleanText(input.operation, 50);
  const now = new Date().toISOString();

  if (operation === 'updateOwnProfile') {
    const uid = user.uid;
    const affRef = db.doc(`affiliates/${uid}`);
    const snap = await affRef.get();
    if (!snap.exists) {
      throw new HttpsError('not-found', 'Affiliate partner profile not found.');
    }
    const current = snap.data() || {};
    if (current.status !== 'active') {
      throw new HttpsError('failed-precondition', 'Only active partner accounts can update profile settings.');
    }

    const name = cleanText(input.name, 100);
    if (name.length < 2) {
      throw new HttpsError('invalid-argument', 'Full name must be at least 2 characters.');
    }
    const phone = cleanText(input.phone, 40);
    const niche = cleanText(input.niche, 80) || current.niche || 'other';
    const socialUrl = cleanText(input.socialUrl, 300);
    const bio = cleanText(input.bio, 600);
    const payoutMethod =
      normalizePayoutMethodId(input.payoutMethod) ||
      normalizePayoutMethodId(current.payoutMethod) ||
      'bank_transfer';
    const payoutDetails = cleanText(input.payoutDetails, 500);
    const rawLang = cleanText(input.language, 10).toLowerCase();
    const language = ['ar', 'en', 'nl', 'de'].includes(rawLang)
      ? rawLang
      : current.language || 'en';

    const batch = db.batch();
    batch.update(affRef, {
      name,
      phone,
      niche,
      socialUrl,
      bio,
      payoutMethod,
      payoutDetails,
      language,
      updatedAt: now,
    });
    batch.set(
      db.doc(`users/${uid}`),
      { name, ...(phone ? { phone } : {}), language, updatedAt: now },
      { merge: true },
    );
    if (current.refCode) {
      batch.set(
        db.doc(`affiliateCodes/${current.refCode}`),
        { affiliateName: name, updatedAt: now },
        { merge: true },
      );
    }
    await batch.commit();
    if (auth && typeof auth.updateUser === 'function') {
      await auth.updateUser(uid, { displayName: name }).catch(() => null);
    }
    return { success: true };
  }

  if (operation === 'updateOwnPaymentMethods') {
    const uid = user.uid;
    const affRef = db.doc(`affiliates/${uid}`);
    const progRef = db.doc('settings/affiliateProgram');
    const [snap, progSnap] = await Promise.all([affRef.get(), progRef.get()]);
    if (!snap.exists) {
      throw new HttpsError('not-found', 'Affiliate partner profile not found.');
    }
    const current = snap.data() || {};
    if (current.status !== 'active') {
      throw new HttpsError('failed-precondition', 'Only active partner accounts can configure payout methods.');
    }

    const prog = normalizeProgramSettings(progSnap.exists ? progSnap.data() : null);
    const sanitized = sanitizePayoutMethodsConfig(
      input.payoutMethodsConfig,
      prog.payoutMethods,
      current.payoutMethodsConfig,
    );

    const enabledIds = Object.entries(sanitized)
      .filter(([, cfg]) => cfg.enabled)
      .map(([id]) => id);

    const requestedPrimary = normalizePayoutMethodId(input.payoutMethod);
    const currentPrimary = normalizePayoutMethodId(current.payoutMethod);
    let nextPrimary =
      requestedPrimary && (prog.payoutMethods.includes(requestedPrimary) || sanitized[requestedPrimary])
        ? requestedPrimary
        : currentPrimary || enabledIds[0] || prog.payoutMethods[0] || 'bank_transfer';

    if (enabledIds.length > 0 && !enabledIds.includes(nextPrimary)) {
      nextPrimary = enabledIds[0];
    }

    const nextDetails =
      sanitized[nextPrimary]?.details ?? cleanText(input.payoutDetails, 500) ?? current.payoutDetails ?? '';

    await affRef.update({
      payoutMethodsConfig: sanitized,
      payoutMethod: nextPrimary,
      payoutDetails: nextDetails,
      updatedAt: now,
    });

    await db.collection('userManagementAudit').add({
      actorId: uid,
      userId: uid,
      role: 'AFFILIATE',
      type: 'affiliate.payout_methods_updated',
      enabledMethods: enabledIds,
      primaryMethod: nextPrimary,
      createdAt: FieldValue.serverTimestamp(),
    });

    return {
      success: true,
      payoutMethod: nextPrimary,
      payoutDetails: nextDetails,
      payoutMethodsConfig: sanitized,
    };
  }

  // All remaining operations require the exclusive official Affiliate Admin account
  assertOfficialAffiliateAdminAccess(user, request?.auth?.token);

  if (operation === 'getAdminDashboardData') {
    const [affSnap, refSnap, commSnap, payoutSnap, clickSnap, progSnap] = await Promise.all([
      db.collection('affiliates').get(),
      db.collection('affiliateReferrals').get(),
      db.collection('affiliateCommissions').get(),
      db.collection('affiliatePayouts').get(),
      db.collection('affiliateClicks').get(),
      db.doc('settings/affiliateProgram').get(),
    ]);

    const mapOwned = snap =>
      (snap?.docs || [])
        .map(d => ({ id: d.id, ...(d.data() || {}) }))
        .filter(rec => belongsToOfficialAffiliateAdmin(rec, user.uid));

    return {
      affiliates: mapOwned(affSnap),
      referrals: mapOwned(refSnap),
      commissions: mapOwned(commSnap),
      payouts: mapOwned(payoutSnap),
      clicks: mapOwned(clickSnap),
      settings: progSnap?.exists ? progSnap.data() : null,
    };
  }

  if (operation === 'approveAffiliate') {
    const affiliateId = cleanText(input.affiliateId, 128);
    if (!affiliateId) throw new HttpsError('invalid-argument', 'Affiliate ID is required.');

    const affRef = db.doc(`affiliates/${affiliateId}`);
    const affSnap = await affRef.get();
    if (!affSnap.exists) throw new HttpsError('not-found', 'Affiliate application not found.');
    const aff = affSnap.data() || {};
    if (!belongsToOfficialAffiliateAdmin(aff, user.uid)) {
      throw new HttpsError('permission-denied', 'Affiliate Management access is restricted.');
    }

    const progSnap = await db.doc('settings/affiliateProgram').get();
    const prog = normalizeProgramSettings(progSnap.exists ? progSnap.data() : null);

    let customRate = aff.commissionRate ?? null;
    if (input.commissionRate !== undefined) {
      if (input.commissionRate === null || input.commissionRate === '') {
        customRate = null;
      } else {
        const parsed = Number(input.commissionRate);
        if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
          throw new HttpsError('invalid-argument', 'Commission rate must be between 0% and 100%.');
        }
        customRate = round2(parsed);
      }
    }

    const commissionType = ['inherit', 'recurring', 'first_payment'].includes(input.commissionType)
      ? input.commissionType
      : aff.commissionType || 'inherit';

    const refCode =
      aff.refCode && aff.refCode.length >= 3
        ? aff.refCode
        : await generateUniqueReferralCode(db, aff.name, input.customCode);

    let hasWorkspaceRole = Boolean(aff.linkedWorkspaceRole && ['USER', 'ADMIN'].includes(String(aff.linkedWorkspaceRole).toUpperCase()));
    await db.runTransaction(async tx => {
      const codeRef = db.doc(`affiliateCodes/${refCode}`);
      const userRef = db.doc(`users/${affiliateId}`);
      const [codeSnap, userSnap] = await Promise.all([tx.get(codeRef), tx.get(userRef)]);
      if (codeSnap.exists && codeSnap.data()?.affiliateId !== affiliateId) {
        throw new HttpsError('already-exists', 'Referral code is already assigned to another partner.');
      }
      const userData = userSnap.exists ? userSnap.data() || {} : {};
      const existingRole = String(userData.role || '').toUpperCase();
      if (['USER', 'ADMIN'].includes(existingRole)) {
        hasWorkspaceRole = true;
      }
      tx.update(affRef, {
        status: 'active',
        ownerAdminId: user.uid,
        ownerAdminEmail: OFFICIAL_AFFILIATE_ADMIN_EMAIL,
        refCode,
        commissionRate: customRate,
        commissionType,
        rejectionReason: FieldValue.delete(),
        suspensionReason: FieldValue.delete(),
        approvedAt: aff.approvedAt || now,
        approvedBy: user.uid,
        updatedAt: now,
      });
      tx.set(
        codeRef,
        {
          code: refCode,
          affiliateId,
          affiliateName: aff.name || 'UpKlick Partner',
          ownerAdminId: user.uid,
          ownerAdminEmail: OFFICIAL_AFFILIATE_ADMIN_EMAIL,
          active: true,
          createdAt: codeSnap.exists ? codeSnap.data()?.createdAt || now : now,
          updatedAt: now,
        },
        { merge: true },
      );
      tx.set(
        userRef,
        hasWorkspaceRole
          ? {
              affiliateEnrolled: true,
              affiliateStatus: 'active',
              affiliateCode: refCode,
              updatedAt: now,
            }
          : {
              role: 'AFFILIATE',
              status: 'Active',
              affiliateStatus: 'active',
              affiliateCode: refCode,
              updatedAt: now,
            },
        { merge: true },
      );
      tx.create(db.collection('userManagementAudit').doc(), {
        actorId: user.uid,
        userId: affiliateId,
        role: hasWorkspaceRole ? existingRole || aff.linkedWorkspaceRole || 'USER' : 'AFFILIATE',
        type: 'affiliate.approved',
        refCode,
        commissionRate: customRate ?? prog.defaultCommissionRate,
        createdAt: FieldValue.serverTimestamp(),
      });
    });

    if (auth && typeof auth.setCustomUserClaims === 'function') {
      if (hasWorkspaceRole) {
        const authUser = await auth.getUser(affiliateId).catch(() => null);
        const existingClaims = authUser?.customClaims || {};
        await auth
          .setCustomUserClaims(affiliateId, { ...existingClaims, affiliateActive: true })
          .catch(() => null);
      } else {
        await auth.setCustomUserClaims(affiliateId, { role: 'AFFILIATE' }).catch(() => null);
      }
    }

    const effectiveRate = customRate !== null ? customRate : prog.defaultCommissionRate;
    const emailSent = await sendAffiliateApprovalEmail(db, {
      email: aff.email,
      name: aff.name,
      refCode,
      commissionRate: effectiveRate,
      language: aff.language,
      appOrigin,
    });

    return { affiliateId, refCode, status: 'active', emailSent };
  }

  if (operation === 'rejectAffiliate') {
    const affiliateId = cleanText(input.affiliateId, 128);
    const reason = cleanText(input.reason, 400);
    if (!affiliateId) throw new HttpsError('invalid-argument', 'Affiliate ID is required.');

    const affRef = db.doc(`affiliates/${affiliateId}`);
    await db.runTransaction(async tx => {
      const snap = await tx.get(affRef);
      if (!snap.exists) throw new HttpsError('not-found', 'Affiliate record not found.');
      const data = snap.data() || {};
      if (!belongsToOfficialAffiliateAdmin(data, user.uid)) {
        throw new HttpsError('permission-denied', 'Affiliate Management access is restricted.');
      }
      tx.update(affRef, {
        status: 'rejected',
        ownerAdminId: user.uid,
        ownerAdminEmail: OFFICIAL_AFFILIATE_ADMIN_EMAIL,
        ...(reason ? { rejectionReason: reason } : {}),
        updatedAt: now,
      });
      if (data.refCode) {
        tx.set(
          db.doc(`affiliateCodes/${data.refCode}`),
          { active: false, updatedAt: now },
          { merge: true },
        );
      }
      tx.set(
        db.doc(`users/${affiliateId}`),
        { affiliateStatus: 'rejected', updatedAt: now },
        { merge: true },
      );
      tx.create(db.collection('userManagementAudit').doc(), {
        actorId: user.uid,
        userId: affiliateId,
        role: 'AFFILIATE',
        type: 'affiliate.rejected',
        ...(reason ? { reason } : {}),
        createdAt: FieldValue.serverTimestamp(),
      });
    });
    return { affiliateId, status: 'rejected' };
  }

  if (operation === 'setAffiliateStatus') {
    const affiliateId = cleanText(input.affiliateId, 128);
    const targetStatus = input.status === 'active' ? 'active' : input.status === 'suspended' ? 'suspended' : '';
    const reason = cleanText(input.reason, 400);
    if (!affiliateId || !targetStatus) {
      throw new HttpsError('invalid-argument', 'Provide affiliateId and valid status (active or suspended).');
    }

    const affRef = db.doc(`affiliates/${affiliateId}`);
    const currentSnap = await affRef.get();
    if (!currentSnap.exists) throw new HttpsError('not-found', 'Affiliate record not found.');
    const currentData = currentSnap.data() || {};
    if (!belongsToOfficialAffiliateAdmin(currentData, user.uid)) {
      throw new HttpsError('permission-denied', 'Affiliate Management access is restricted.');
    }
    const refCode =
      currentData.refCode && currentData.refCode.length >= 3
        ? currentData.refCode
        : targetStatus === 'active'
          ? await generateUniqueReferralCode(db, currentData.name)
          : '';

    await db.runTransaction(async tx => {
      tx.update(affRef, {
        status: targetStatus,
        ownerAdminId: user.uid,
        ownerAdminEmail: OFFICIAL_AFFILIATE_ADMIN_EMAIL,
        ...(refCode ? { refCode } : {}),
        ...(targetStatus === 'suspended' && reason
          ? { suspensionReason: reason }
          : { suspensionReason: FieldValue.delete() }),
        ...(targetStatus === 'active' && !currentData.approvedAt
          ? { approvedAt: now, approvedBy: user.uid }
          : {}),
        updatedAt: now,
      });
      if (refCode) {
        tx.set(
          db.doc(`affiliateCodes/${refCode}`),
          {
            code: refCode,
            affiliateId,
            affiliateName: currentData.name || 'UpKlick Partner',
            ownerAdminId: user.uid,
            ownerAdminEmail: OFFICIAL_AFFILIATE_ADMIN_EMAIL,
            active: targetStatus === 'active',
            updatedAt: now,
          },
          { merge: true },
        );
      }
      const userRef = db.doc(`users/${affiliateId}`);
      const userSnap = await tx.get(userRef);
      const existingRole = String(userSnap.exists ? userSnap.data()?.role || '' : '').toUpperCase();
      const preservesWorkspace = ['USER', 'ADMIN'].includes(existingRole) || Boolean(currentData.linkedWorkspaceRole);
      tx.set(
        userRef,
        {
          ...(preservesWorkspace ? { affiliateEnrolled: true } : {}),
          affiliateStatus: targetStatus,
          ...(refCode ? { affiliateCode: refCode } : {}),
          updatedAt: now,
        },
        { merge: true },
      );
      tx.create(db.collection('userManagementAudit').doc(), {
        actorId: user.uid,
        userId: affiliateId,
        role: preservesWorkspace ? existingRole || currentData.linkedWorkspaceRole || 'USER' : 'AFFILIATE',
        type: targetStatus === 'active' ? 'affiliate.activated' : 'affiliate.suspended',
        ...(reason ? { reason } : {}),
        createdAt: FieldValue.serverTimestamp(),
      });
    });

    return { affiliateId, status: targetStatus, ...(refCode ? { refCode } : {}) };
  }

  if (operation === 'updateCommissionConfig') {
    const affiliateId = cleanText(input.affiliateId, 128);
    if (!affiliateId) throw new HttpsError('invalid-argument', 'Affiliate ID is required.');

    let commissionRate = null;
    if (input.commissionRate !== null && input.commissionRate !== undefined && input.commissionRate !== '') {
      const parsed = Number(input.commissionRate);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
        throw new HttpsError('invalid-argument', 'Commission percentage must be between 0 and 100.');
      }
      commissionRate = round2(parsed);
    }

    const commissionType = ['inherit', 'recurring', 'first_payment'].includes(input.commissionType)
      ? input.commissionType
      : 'inherit';

    const updatePayload = {
      commissionRate,
      commissionType,
      updatedAt: now,
    };

    if (input.qualificationDays !== undefined) {
      if (input.qualificationDays === null || input.qualificationDays === '') {
        updatePayload.qualificationDays = null;
      } else {
        const parsedDays = Number(input.qualificationDays);
        if (!Number.isFinite(parsedDays) || parsedDays < 0 || parsedDays > 365) {
          throw new HttpsError('invalid-argument', 'Qualification days must be between 0 and 365.');
        }
        updatePayload.qualificationDays = Math.round(parsedDays);
      }
    }

    if (typeof input.notificationsEnabled === 'boolean') {
      updatePayload.notificationsEnabled = input.notificationsEnabled;
    }

    const affRef = db.doc(`affiliates/${affiliateId}`);
    const snap = await affRef.get();
    if (!snap.exists) throw new HttpsError('not-found', 'Affiliate not found.');
    if (!belongsToOfficialAffiliateAdmin(snap.data() || {}, user.uid)) {
      throw new HttpsError('permission-denied', 'Affiliate Management access is restricted.');
    }

    await affRef.update(updatePayload);

    await db.collection('userManagementAudit').add({
      actorId: user.uid,
      userId: affiliateId,
      role: 'AFFILIATE',
      type: 'affiliate.commission_updated',
      commissionRate,
      commissionType,
      ...(updatePayload.qualificationDays !== undefined ? { qualificationDays: updatePayload.qualificationDays } : {}),
      ...(updatePayload.notificationsEnabled !== undefined ? { notificationsEnabled: updatePayload.notificationsEnabled } : {}),
      createdAt: FieldValue.serverTimestamp(),
    });

    return {
      affiliateId,
      commissionRate,
      commissionType,
      ...(updatePayload.qualificationDays !== undefined ? { qualificationDays: updatePayload.qualificationDays } : {}),
      ...(updatePayload.notificationsEnabled !== undefined ? { notificationsEnabled: updatePayload.notificationsEnabled } : {}),
    };
  }

  if (operation === 'setAffiliateNotifications') {
    const affiliateId = cleanText(input.affiliateId, 128);
    if (!affiliateId || typeof input.notificationsEnabled !== 'boolean') {
      throw new HttpsError('invalid-argument', 'Provide affiliateId and notificationsEnabled boolean.');
    }
    const affRef = db.doc(`affiliates/${affiliateId}`);
    const snap = await affRef.get();
    if (!snap.exists) throw new HttpsError('not-found', 'Affiliate not found.');
    if (!belongsToOfficialAffiliateAdmin(snap.data() || {}, user.uid)) {
      throw new HttpsError('permission-denied', 'Affiliate Management access is restricted.');
    }
    await affRef.update({
      notificationsEnabled: input.notificationsEnabled,
      updatedAt: now,
    });
    return { affiliateId, notificationsEnabled: input.notificationsEnabled };
  }

  if (operation === 'syncMaturedCommissions') {
    const progSnap = await db.doc('settings/affiliateProgram').get();
    const prog = normalizeProgramSettings(progSnap.exists ? progSnap.data() : null);
    const nowMs = Date.now();
    const [maturingSnap, pendingSnap] = await Promise.all([
      db.collection('affiliateCommissions').where('status', '==', 'maturing').get(),
      db.collection('affiliateCommissions').where('status', '==', 'pending').get(),
    ]);
    const candidates = [...maturingSnap.docs, ...pendingSnap.docs];
    let transitionedCount = 0;
    let skippedChurnedCount = 0;
    let skippedLockedCount = 0;

    for (const commDoc of candidates) {
      const comm = commDoc.data() || {};
      if (!isCommissionMatured(comm, nowMs, prog.qualificationDays)) {
        skippedLockedCount += 1;
        continue;
      }

      const result = await db.runTransaction(async tx => {
        const freshSnap = await tx.get(commDoc.ref);
        if (!freshSnap.exists) return 'missing';
        const fresh = freshSnap.data() || {};
        const st = String(fresh.status || '').toLowerCase();
        if (st !== 'maturing' && st !== 'pending') return 'already_moved';

        const refDocRef = fresh.adminId ? db.doc(`affiliateReferrals/${fresh.adminId}`) : null;
        const affRef = fresh.affiliateId ? db.doc(`affiliates/${fresh.affiliateId}`) : null;
        const [refSnap, affSnap] = await Promise.all([
          refDocRef ? tx.get(refDocRef) : Promise.resolve(null),
          affRef ? tx.get(affRef) : Promise.resolve(null),
        ]);
        const refData = refSnap?.exists ? refSnap.data() || {} : null;
        if (refData && String(refData.status || '').toLowerCase() === 'churned') {
          return 'churned';
        }

        const affData = affSnap?.exists ? affSnap.data() || {} : {};
        tx.update(commDoc.ref, {
          status: 'approved',
          maturedAt: now,
          approvedAt: now,
          approvedBy: 'system:maturity',
          updatedAt: now,
        });
        if (prog.maturityNotificationsEnabled && affData.notificationsEnabled !== false) {
          tx.create(db.collection('userManagementAudit').doc(), {
            actorId: user.uid,
            userId: fresh.affiliateId,
            role: 'AFFILIATE',
            type: 'affiliate.commission_matured',
            commissionId: commDoc.id,
            commissionAmount: round2(fresh.commissionAmount || 0),
            createdAt: FieldValue.serverTimestamp(),
          });
        }
        return 'transitioned';
      });

      if (result === 'transitioned') transitionedCount += 1;
      else if (result === 'churned') skippedChurnedCount += 1;
    }

    return {
      transitionedCount,
      skippedChurnedCount,
      skippedLockedCount,
      checkedCount: candidates.length,
    };
  }

  const walletPayment = operation === 'payAffiliateWallet' || operation === 'checkAffiliatePayout';
  if (operation === 'recordManualPayout' || walletPayment) {
    const checking = operation === 'checkAffiliatePayout';
    const attemptId = cleanText(input.attemptId, 60);
    if (walletPayment && !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(attemptId)) {
      throw new HttpsError('invalid-argument', 'Invalid payout reference.');
    }
    const attemptRef = walletPayment ? db.doc('affiliateTransfers/' + attemptId) : null;
    const walletRef = walletPayment ? db.doc('communicationWallets/' + user.uid) : null;
    const prior = checking ? (await attemptRef.get()).data() : null;
    if (checking && prior?.ownerAdminId !== user.uid) throw new HttpsError('not-found', 'Transfer not found.');
    const source = prior || input;
    const affiliateId = cleanText(source.affiliateId, 128);
    const rawIds = Array.isArray(source.commissionIds) ? source.commissionIds : [];
    const commissionIds = [...new Set(rawIds.map(id => cleanText(id, 160)).filter(Boolean))];
    const payoutMethod = normalizePayoutMethodId(source.payoutMethod);
    const payoutDestination = walletPayment ? '' : cleanText(input.payoutDestination, 500);
    const manualReference = walletPayment ? '' : cleanText(input.referenceNumber, 200);
    const note = cleanText(source.note, 600);
    const receiptUrl = walletPayment ? '' : cleanText(input.receiptUrl, 200000);
    const receiptName = walletPayment ? '' : cleanText(input.receiptName, 200);
    const idempotencyKey = cleanText(input.idempotencyKey, 120);

    if (!affiliateId || commissionIds.length === 0 || [affiliateId, ...commissionIds].some(id => id.includes('/'))) {
      throw new HttpsError('invalid-argument', 'Select an affiliate and at least one eligible commission.');
    }
    if (!payoutMethod) {
      throw new HttpsError('invalid-argument', 'Select a valid payout method.');
    }

    const payoutId = walletPayment ? 'wallet_' + attemptId : idempotencyKey
      ? `pay_${createHash('sha256').update(`${affiliateId}:${idempotencyKey}`).digest('hex').slice(0, 24)}`
      : `pay_${randomUUID().replace(/-/g, '').slice(0, 20)}`;
    const payoutRef = db.doc(`affiliatePayouts/${payoutId}`);
    const progSnap = await db.doc('settings/affiliateProgram').get();
    const prog = normalizeProgramSettings(progSnap.exists ? progSnap.data() : null);
    const nowMs = Date.now();

    const transact = outcome => db.runTransaction(async tx => {
      const attempt = walletPayment ? (await tx.get(attemptRef)).data() : null;
      if (attempt && (attempt.ownerAdminId !== user.uid || attempt.affiliateId !== affiliateId)) {
        throw new HttpsError('permission-denied', 'Transfer owner mismatch.');
      }
      if (attempt && (attempt.payoutMethod !== payoutMethod || attempt.amountUsd !== source.amountUsd ||
          JSON.stringify(attempt.commissionIds) !== JSON.stringify(commissionIds))) {
        throw new HttpsError('failed-precondition', 'Payout reference already in use.');
      }
      if (attempt && (!outcome || attempt.status !== 'pending')) return { status: attempt.status, attempt };
      if (!attempt && (checking || outcome)) throw new HttpsError('not-found', 'Transfer not found.');
      const referenceNumber = outcome?.transactionId || manualReference;
      const existingPayout = await tx.get(payoutRef);
      if (existingPayout.exists) {
        return { duplicate: true, payout: existingPayout.data() };
      }

      const affRef = db.doc(`affiliates/${affiliateId}`);
      const affSnap = await tx.get(affRef);
      if (!affSnap.exists) throw new HttpsError('not-found', 'Affiliate partner not found.');
      const aff = affSnap.data() || {};
      if (!belongsToOfficialAffiliateAdmin(aff, user.uid)) {
        throw new HttpsError('permission-denied', 'Affiliate Management access is restricted.');
      }

      const commRefs = commissionIds.map(id => db.doc(`affiliateCommissions/${id}`));
      const commSnaps = await Promise.all(commRefs.map(r => tx.get(r)));

      let totalAmount = 0;
      const validRefs = [];

      for (let i = 0; i < commSnaps.length; i++) {
        const snap = commSnaps[i];
        if (!snap.exists) {
          throw new HttpsError('not-found', `Commission ${commissionIds[i]} was not found.`);
        }
        const comm = snap.data() || {};
        if (comm.affiliateId !== affiliateId) {
          throw new HttpsError('permission-denied', 'All commissions in a payout must belong to the same affiliate.');
        }
        if ((comm.pendingTransferId || '') !== (outcome ? attemptId : '')) {
          throw new HttpsError('failed-precondition', 'Check the existing Paymob transfer first.');
        }
        if (walletPayment && !belongsToOfficialAffiliateAdmin(comm, user.uid)) throw new HttpsError('permission-denied', 'Commission owner mismatch.');
        if (walletPayment && !(Number.isFinite(comm.commissionAmount) && comm.commissionAmount > 0)) {
          throw new HttpsError('failed-precondition', 'Invalid commission amount.');
        }
        const st = String(comm.status || 'pending').toLowerCase();
        if (st === 'paid' || st === 'reversed') {
          throw new HttpsError('failed-precondition', `Commission ${snap.id} is already ${st}.`);
        }
        if (!outcome && st !== 'approved' && !isCommissionMatured(comm, nowMs, prog.qualificationDays)) {
          throw new HttpsError(
            'failed-precondition',
            'Cannot pay out a commission before its maturity countdown completes.',
          );
        }
        totalAmount = round2(totalAmount + round2(comm.commissionAmount || 0));
        validRefs.push(snap.ref);
      }

      if (walletPayment) {
        const wallet = await tx.get(walletRef);
        if (!outcome) {
          const reserved = reservePayout(tx, wallet, aff, input, {
            id: attemptId, affiliateId, commissionIds, amountUsd: totalAmount, ownerAdminId: user.uid,
            payoutMethod, note, createdAt: now,
          });
          tx.create(attemptRef, reserved);
          for (const ref of validRefs) tx.update(ref, { pendingTransferId: attemptId });
          return { dispatch: true, attempt: reserved };
        }
        if (totalAmount !== attempt.amountUsd) throw new HttpsError('failed-precondition', 'Commission amount changed.');
        settleWallet(db, tx, wallet, attempt, outcome, now);
        tx.update(attemptRef, { ...outcome, updatedAt: now });
        for (const ref of validRefs) tx.update(ref, { pendingTransferId: FieldValue.delete() });
        if (outcome.status === 'failed') return { status: 'failed' };
      }

      const payoutRecord = {
        id: payoutId,
        affiliateId,
        affiliateName: aff.name || '',
        affiliateEmail: aff.email || '',
        ownerAdminId: user.uid,
        ownerAdminEmail: OFFICIAL_AFFILIATE_ADMIN_EMAIL,
        refCode: normalizeRefCode(aff.refCode || ''),
        commissionIds,
        amountUsd: totalAmount,
        currency: 'USD',
        payoutMethod,
        ...(attempt ? { paymentSource: 'wallet', amountEgp: attempt.amountEgp, provider: 'paymob', attemptId } : {}),
        payoutDestination: attempt?.msisdn || payoutDestination || aff.payoutMethodsConfig?.[payoutMethod]?.details || aff.payoutDetails || '',
        referenceNumber,
        ...(note ? { note } : {}),
        ...(receiptUrl ? { receiptUrl } : {}),
        ...(receiptName ? { receiptName } : {}),
        status: 'completed',
        paidBy: user.uid,
        paidAt: now,
        createdAt: now,
      };

      tx.create(payoutRef, payoutRecord);

      for (const cRef of validRefs) {
        tx.update(cRef, {
          status: 'paid',
          paidAt: now,
          paidBy: user.uid,
          payoutId,
          payoutMethod,
          ...(referenceNumber ? { payoutReference: referenceNumber } : {}),
          ...(receiptUrl ? { payoutReceiptUrl: receiptUrl } : {}),
          ...(note ? { payoutNote: note } : {}),
          updatedAt: now,
        });
      }

      const nextPending = Math.max(0, round2((aff.pendingCommissionUsd || 0) - totalAmount));
      const nextPaid = round2((aff.paidCommissionUsd || 0) + totalAmount);
      tx.update(affRef, {
        pendingCommissionUsd: nextPending,
        paidCommissionUsd: nextPaid,
        updatedAt: now,
      });

      tx.create(db.collection('userManagementAudit').doc(), {
        actorId: user.uid,
        userId: affiliateId,
        role: 'AFFILIATE',
        type: walletPayment ? 'affiliate.wallet_payout_completed' : 'affiliate.manual_payout_completed',
        payoutId,
        payoutMethod,
        amountUsd: totalAmount,
        commissionCount: commissionIds.length,
        ...(referenceNumber ? { payoutReference: referenceNumber } : {}),
        createdAt: FieldValue.serverTimestamp(),
      });

      return walletPayment ? { status: 'success' } : { duplicate: false, payout: payoutRecord };
    });

    if (!walletPayment) return transact();
    const response = status => {
      if (!['success', 'pending', 'failed'].includes(status)) throw new HttpsError('internal', 'Unexpected transfer state.');
      return { status, amountUsd: prior?.amountUsd ?? input.amountUsd, payoutMethod };
    };
    if (prior && prior.status !== 'pending') return response(prior.status);
    const token = await getPayoutToken();
    const result = await transact();
    if (!result.dispatch && result.status !== 'pending') return response(result.status);
    // Provider calls must never be repeated by Firestore transaction retries.
    const outcome = await sendPayout(result.attempt, token, !result.dispatch);
    if (outcome.status === 'pending') return response('pending');
    const settled = await transact(outcome);
    return response(settled.status);
  }

  if (operation === 'decideCommission') {
    const commissionId = cleanText(input.commissionId, 160);
    const decision = cleanText(input.decision, 20).toLowerCase();
    const payoutReference = cleanText(input.payoutReference, 200);
    const reason = cleanText(input.reason, 300);

    if (!commissionId || !['approved', 'paid', 'reversed'].includes(decision)) {
      throw new HttpsError('invalid-argument', 'Provide commissionId and a valid decision (approved, paid, reversed).');
    }

    const progSnap = await db.doc('settings/affiliateProgram').get();
    const prog = normalizeProgramSettings(progSnap.exists ? progSnap.data() : null);
    const nowMs = Date.now();

    const commRef = db.doc(`affiliateCommissions/${commissionId}`);
    await db.runTransaction(async tx => {
      const commSnap = await tx.get(commRef);
      if (!commSnap.exists) throw new HttpsError('not-found', 'Commission entry not found.');
      const comm = commSnap.data() || {};
      if (comm.pendingTransferId) throw new HttpsError('failed-precondition', 'Check the pending Paymob transfer first.');
      const prevStatus = String(comm.status || 'pending').toLowerCase();
      if (prevStatus === decision) return;
      if (prevStatus === 'reversed') {
        throw new HttpsError('failed-precondition', 'Reversed commissions cannot be modified.');
      }

      if (
        (decision === 'approved' || decision === 'paid') &&
        prevStatus !== 'approved' &&
        !isCommissionMatured(comm, nowMs, prog.qualificationDays) &&
        input.forceOverride !== true
      ) {
        throw new HttpsError(
          'failed-precondition',
          'Commission is still in its maturity countdown and cannot be approved or paid out yet.',
        );
      }

      const affRef = db.doc(`affiliates/${comm.affiliateId}`);
      const refDocRef = comm.adminId ? db.doc(`affiliateReferrals/${comm.adminId}`) : null;
      const [affSnap, refDocSnap] = await Promise.all([
        tx.get(affRef),
        refDocRef ? tx.get(refDocRef) : Promise.resolve(null),
      ]);
      const aff = affSnap.exists ? affSnap.data() || {} : null;

      const amount = round2(comm.commissionAmount || 0);
      const gross = round2(comm.grossAmount || 0);
      const net = round2(comm.platformNetAmount || Math.max(0, gross - amount));

      let nextPending = round2(aff?.pendingCommissionUsd || 0);
      let nextPaid = round2(aff?.paidCommissionUsd || 0);
      let nextTotalComm = round2(aff?.totalCommissionUsd || 0);
      let nextGross = round2(aff?.grossRevenueUsd || 0);
      let nextNet = round2(aff?.netPlatformRevenueUsd || 0);

      if (decision === 'approved') {
        if (prevStatus === 'paid') {
          throw new HttpsError('failed-precondition', 'Paid commissions cannot be moved back to approved.');
        }
        // Maturing/Pending -> Approved: stays in pendingCommissionUsd (unpaid balance), status updates to approved
      } else if (decision === 'paid') {
        if (prevStatus === 'maturing' || prevStatus === 'pending' || prevStatus === 'approved') {
          nextPending = Math.max(0, round2(nextPending - amount));
          nextPaid = round2(nextPaid + amount);
        }
      } else if (decision === 'reversed') {
        if (prevStatus === 'maturing' || prevStatus === 'pending' || prevStatus === 'approved') {
          nextPending = Math.max(0, round2(nextPending - amount));
        } else if (prevStatus === 'paid') {
          nextPaid = Math.max(0, round2(nextPaid - amount));
        }
        nextTotalComm = Math.max(0, round2(nextTotalComm - amount));
        nextGross = Math.max(0, round2(nextGross - gross));
        nextNet = Math.max(0, round2(nextNet - net));
      }

      tx.update(commRef, {
        status: decision,
        ...(decision === 'approved' ? { approvedAt: now, approvedBy: user.uid, maturedAt: comm.maturedAt || now } : {}),
        ...(decision === 'paid'
          ? {
              paidAt: now,
              paidBy: user.uid,
              ...(payoutReference ? { payoutReference } : {}),
              ...(aff?.payoutMethod ? { payoutMethod: aff.payoutMethod } : {}),
            }
          : {}),
        ...(decision === 'reversed'
          ? { reversedAt: now, reversedBy: user.uid, ...(reason ? { reversalReason: reason } : {}) }
          : {}),
        updatedAt: now,
      });

      if (aff) {
        tx.update(affRef, {
          pendingCommissionUsd: nextPending,
          paidCommissionUsd: nextPaid,
          totalCommissionUsd: nextTotalComm,
          grossRevenueUsd: nextGross,
          netPlatformRevenueUsd: nextNet,
          updatedAt: now,
        });
      }

      if (decision === 'reversed' && refDocRef && refDocSnap?.exists) {
        const refData = refDocSnap.data() || {};
        tx.update(refDocRef, {
          totalGrossUsd: Math.max(0, round2((refData.totalGrossUsd || 0) - gross)),
          totalCommissionUsd: Math.max(0, round2((refData.totalCommissionUsd || 0) - amount)),
          updatedAt: now,
        });
      }

      tx.create(db.collection('userManagementAudit').doc(), {
        actorId: user.uid,
        userId: comm.affiliateId,
        role: 'AFFILIATE',
        type: `affiliate.commission_${decision}`,
        commissionId,
        commissionAmount: amount,
        ...(payoutReference ? { payoutReference } : {}),
        ...(reason ? { reason } : {}),
        createdAt: FieldValue.serverTimestamp(),
      });
    });

    return { commissionId, status: decision };
  }

  if (operation === 'saveProgramSettings') {
    const rawSettings = input.settings && typeof input.settings === 'object' ? input.settings : input;
    const normalized = normalizeProgramSettings(rawSettings);
    const payload = {
      ...normalized,
      ownerAdminId: user.uid,
      ownerAdminEmail: OFFICIAL_AFFILIATE_ADMIN_EMAIL,
      updatedAt: now,
      updatedBy: user.uid,
    };
    await db.doc('settings/affiliateProgram').set(payload, { merge: true });
    await db.collection('userManagementAudit').add({
      actorId: user.uid,
      type: 'affiliate.program_settings_updated',
      defaultCommissionRate: normalized.defaultCommissionRate,
      commissionType: normalized.commissionType,
      attributionWindowDays: normalized.attributionWindowDays,
      qualificationDays: normalized.qualificationDays,
      minPayoutThreshold: normalized.minPayoutThreshold,
      maturityNotificationsEnabled: normalized.maturityNotificationsEnabled,
      createdAt: FieldValue.serverTimestamp(),
    });
    return { settings: payload };
  }

  throw new HttpsError('invalid-argument', 'Unsupported affiliate operation.');
}

/* ------------------------------------------------------------------ */
/* 3. Attribution Helper for Admin Provisioning                       */
/* ------------------------------------------------------------------ */

/**
 * Resolves an active affiliate from a candidate referral code before creating an attributed account.
 * Returns `null` when no code was supplied, the affiliate/code is inactive, or ownership does not match
 * `expectedOwnerAdminId`.
 */
export async function resolveActiveAffiliateForSignup(db, rawCode, expectedOwnerAdminId = '') {
  const code = normalizeRefCode(rawCode);
  if (!code || code.length < 2) return null;
  try {
    const codeSnap = await db.doc(`affiliateCodes/${code}`).get();
    if (!codeSnap.exists || codeSnap.data()?.active === false) return null;
    const affiliateId = String(codeSnap.data()?.affiliateId || '');
    if (!affiliateId) return null;
    const affSnap = await db.doc(`affiliates/${affiliateId}`).get();
    const affData = affSnap.exists ? affSnap.data() : null;
    if (!affData || affData.status !== 'active') return null;
    if (expectedOwnerAdminId && !belongsToOfficialAffiliateAdmin(affData, expectedOwnerAdminId)) {
      return null;
    }
    return {
      affiliateId,
      refCode: code,
      affiliateName: String(affData.name || ''),
    };
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* 4. Idempotent Commission Calculation on Plan Payment / Approval     */
/* ------------------------------------------------------------------ */

/**
 * Idempotently credits an affiliate commission whenever a referred Admin's platform
 * plan payment (`billingRequests/{requestId}`) reaches `status === 'approved'`.
 * Keyed deterministically at `affiliateCommissions/req_${requestId}` so a single payment
 * can NEVER double-credit a commission across manual approvals, gateway returns, or webhooks.
 */
export async function processAffiliateCommissionForRequest(db, requestId) {
  const cleanId = cleanText(requestId, 160);
  if (!cleanId || cleanId.includes('/')) return { skipped: 'invalid_id' };

  const officialAdmin = await resolveOfficialAffiliateAdmin(db);
  if (!officialAdmin?.uid) {
    return { skipped: 'official_admin_not_found' };
  }

  const reqRef = db.doc(`billingRequests/${cleanId}`);
  const commissionId = `req_${cleanId}`;
  const commRef = db.doc(`affiliateCommissions/${commissionId}`);

  return db.runTransaction(async tx => {
    const [reqSnap, existingCommSnap] = await Promise.all([tx.get(reqRef), tx.get(commRef)]);
    if (existingCommSnap.exists) {
      return { duplicate: true, commissionId };
    }
    if (!reqSnap.exists) {
      return { skipped: 'request_not_found' };
    }

    const req = reqSnap.data() || {};
    if (req.status !== 'approved') {
      return { skipped: 'not_approved' };
    }
    if (req.providerId !== officialAdmin.uid) {
      return { skipped: 'not_official_affiliate_provider' };
    }
    if (String(req.requesterRole || '').toUpperCase() !== 'USER') {
      return { skipped: 'not_referred_client_subscriber' };
    }
    if (!['plan', 'renewal'].includes(String(req.type || ''))) {
      return { skipped: 'not_subscription_plan' };
    }
    if (req.plan?.ownerId && req.plan.ownerId !== officialAdmin.uid) {
      return { skipped: 'not_official_plan_owner' };
    }

    const rawPaid = Number(req.totalAmount ?? req.total ?? 0);
    if (!Number.isFinite(rawPaid) || rawPaid <= 0) {
      return { skipped: 'zero_amount' };
    }

    const currency = String(req.currency || req.plan?.currency || 'USD').toUpperCase();
    const grossAmount =
      currency === 'USD' ? round2(rawPaid) : round2(convertMoney(rawPaid, currency, 'USD'));
    if (grossAmount <= 0) {
      return { skipped: 'zero_usd_amount' };
    }

    const subscriberId = cleanText(req.requesterId, 128);
    if (!subscriberId) return { skipped: 'missing_subscriber_id' };

    const subscriberRef = db.doc(`users/${subscriberId}`);
    const referralRef = db.doc(`affiliateReferrals/${subscriberId}`);
    const progRef = db.doc('settings/affiliateProgram');

    const [subscriberSnap, referralSnap, progSnap] = await Promise.all([
      tx.get(subscriberRef),
      tx.get(referralRef),
      tx.get(progRef),
    ]);

    const adminData = subscriberSnap.exists ? subscriberSnap.data() || {} : {};
    const belongsToOfficialOwner =
      adminData.supportParentId === officialAdmin.uid ||
      adminData.ownerId === officialAdmin.uid ||
      adminData.createdBy === officialAdmin.uid;
    if (!belongsToOfficialOwner) {
      return { skipped: 'subscriber_not_owned_by_official_admin' };
    }
    const referralData = referralSnap.exists ? referralSnap.data() || null : null;
    const affiliateId = cleanText(
      adminData.referredByAffiliateId || referralData?.affiliateId || '',
      128,
    );
    if (!affiliateId) {
      return { skipped: 'not_referred' };
    }

    const affRef = db.doc(`affiliates/${affiliateId}`);
    const affSnap = await tx.get(affRef);
    if (!affSnap.exists) {
      return { skipped: 'affiliate_not_found' };
    }
    const aff = affSnap.data() || {};
    if (aff.status !== 'active') {
      return { skipped: 'affiliate_not_active' };
    }
    if (!belongsToOfficialAffiliateAdmin(aff, officialAdmin.uid)) {
      return { skipped: 'affiliate_owner_mismatch' };
    }

    const adminId = subscriberId;

    const prog = normalizeProgramSettings(progSnap.exists ? progSnap.data() : null);
    const effectiveType = ['recurring', 'first_payment'].includes(aff.commissionType)
      ? aff.commissionType
      : prog.commissionType;
    const effectiveRate =
      typeof aff.commissionRate === 'number' &&
      Number.isFinite(aff.commissionRate) &&
      aff.commissionRate >= 0 &&
      aff.commissionRate <= 100
        ? round2(aff.commissionRate)
        : round2(prog.defaultCommissionRate);

    const now = new Date().toISOString();
    const day = (req.decidedAt || req.createdAt || now).slice(0, 10);
    const planName =
      typeof req.plan?.name === 'string'
        ? req.plan.name
        : req.plan?.name?.en || req.plan?.name?.ar || 'Subscription Plan';
    const maskedName =
      referralData?.maskedName || maskPersonName(req.requesterName || adminData.name || '');
    const maskedEmail =
      referralData?.maskedEmail || maskEmailAddress(req.requesterEmail || adminData.email || '');
    const refCode = normalizeRefCode(
      adminData.referredByCode || referralData?.refCode || aff.refCode || '',
    );

    const prevPaymentsCount = Math.max(0, Math.trunc(Number(referralData?.paymentsCount) || 0));
    const isFirstPaidForAdmin = prevPaymentsCount === 0;

    if (effectiveType === 'first_payment' && prevPaymentsCount >= 1) {
      tx.set(
        referralRef,
        {
          id: adminId,
          adminId,
          affiliateId,
          refCode,
          maskedName,
          maskedEmail,
          status: 'active_paid',
          currentPlanId: req.planId || '',
          currentPlanName: planName,
          paymentsCount: prevPaymentsCount + 1,
          totalGrossUsd: round2((referralData?.totalGrossUsd || 0) + grossAmount),
          lastPaymentAt: now,
          updatedAt: now,
        },
        { merge: true },
      );
      return { skipped: 'first_payment_already_credited' };
    }

    const commissionAmount = round2((grossAmount * effectiveRate) / 100);
    const platformNetAmount = round2(grossAmount - commissionAmount);
    const qualificationDays = resolveQualificationDays(aff, prog);
    const activatedAt = req.decidedAt || now;
    const activatedMs = Date.parse(activatedAt);
    const safeActivatedMs = Number.isNaN(activatedMs) ? Date.now() : activatedMs;
    const maturesAt = new Date(safeActivatedMs + qualificationDays * DAY_MS).toISOString();
    // 100% of plan revenue settles to Super Admin/UpKlick first; no instant transfer/approval before maturity.
    const initialStatus =
      qualificationDays > 0
        ? 'maturing'
        : prog.autoApproveCommissions
          ? 'approved'
          : 'pending';

    tx.create(commRef, {
      id: commissionId,
      paymentId: cleanId,
      invoiceId: req.invoiceId || `inv_${cleanId}`,
      affiliateId,
      affiliateName: aff.name || '',
      affiliateEmail: aff.email || '',
      ownerAdminId: officialAdmin.uid,
      ownerAdminEmail: OFFICIAL_AFFILIATE_ADMIN_EMAIL,
      refCode,
      adminId,
      subscriberId: adminId,
      subscriberRole: 'USER',
      adminMaskedName: maskedName,
      adminMaskedEmail: maskedEmail,
      planId: req.planId || '',
      planName,
      paymentType: req.type || 'plan',
      currency,
      originalGrossAmount: round2(rawPaid),
      grossAmount,
      commissionRate: effectiveRate,
      commissionType: effectiveType,
      commissionAmount,
      platformNetAmount,
      qualificationDays,
      activatedAt,
      maturesAt,
      status: initialStatus,
      ...(initialStatus === 'approved' ? { approvedAt: now, approvedBy: 'system', maturedAt: now } : {}),
      day,
      createdAt: activatedAt,
      updatedAt: now,
    });

    tx.set(
      referralRef,
      {
        id: adminId,
        adminId,
        subscriberId: adminId,
        referredRole: 'USER',
        ownerAdminId: officialAdmin.uid,
        ownerAdminEmail: OFFICIAL_AFFILIATE_ADMIN_EMAIL,
        affiliateId,
        refCode,
        maskedName,
        maskedEmail,
        ...(adminData.tenantName ? { workspaceName: adminData.tenantName } : {}),
        status: 'active_paid',
        currentPlanId: req.planId || '',
        currentPlanName: planName,
        paymentsCount: prevPaymentsCount + 1,
        totalGrossUsd: round2((referralData?.totalGrossUsd || 0) + grossAmount),
        totalCommissionUsd: round2((referralData?.totalCommissionUsd || 0) + commissionAmount),
        qualificationDays: referralData?.qualificationDays ?? qualificationDays,
        activatedAt: referralData?.activatedAt || activatedAt,
        maturesAt: referralData?.maturesAt || maturesAt,
        signupDate: referralData?.signupDate || adminData.created || now,
        lastPaymentAt: now,
        updatedAt: now,
      },
      { merge: true },
    );

    tx.update(affRef, {
      ...(isFirstPaidForAdmin ? { activePaidAdmins: FieldValue.increment(1) } : {}),
      paidConversionsCount: FieldValue.increment(1),
      grossRevenueUsd: round2((aff.grossRevenueUsd || 0) + grossAmount),
      totalCommissionUsd: round2((aff.totalCommissionUsd || 0) + commissionAmount),
      pendingCommissionUsd: round2((aff.pendingCommissionUsd || 0) + commissionAmount),
      netPlatformRevenueUsd: round2((aff.netPlatformRevenueUsd || 0) + platformNetAmount),
      updatedAt: now,
    });

    return {
      credited: true,
      commissionId,
      affiliateId,
      grossAmount,
      commissionRate: effectiveRate,
      commissionAmount,
      platformNetAmount,
    };
  });
}

/**
 * Keeps `affiliateReferrals/{subscriberId}` status (`trial`, `active_paid`, `churned`)
 * and `currentPlanName` in sync when a referred subscriber's subscription document changes.
 * Supports `upklickofficial@gmail.com`'s referred `USER` accounts as well as legacy
 * pre-existing referral docs (`TEST-UPK-20261221*`).
 */
export async function syncAffiliateReferralSubscription(db, subscriberId, subData) {
  if (!subscriberId || !subData) return;
  const referralRef = db.doc(`affiliateReferrals/${subscriberId}`);
  const snap = await referralRef.get();
  if (!snap.exists) return;

  const ref = snap.data() || {};
  const subRole = String(subData.subscriberRole || '').toUpperCase();
  const isLegacyReferral = ref.referredRole !== 'USER' && subRole === 'ADMIN';
  if (!isLegacyReferral) {
    const officialAdmin = await resolveOfficialAffiliateAdmin(db);
    if (!officialAdmin?.uid || subData.providerId !== officialAdmin.uid || subRole !== 'USER') {
      return;
    }
  }
  const subStatus = String(subData.status || '').toLowerCase();
  const planKind = String(subData.plan?.kind || '');
  const planName =
    typeof subData.plan?.name === 'string'
      ? subData.plan.name
      : subData.plan?.name?.en || ref.currentPlanName || 'Free Trial';

  let nextStatus = ref.status || 'trial';
  if (subStatus === 'expired' || subStatus === 'cancelled') {
    nextStatus = 'churned';
  } else if (subStatus === 'active' && planKind === 'plan' && (ref.paymentsCount || 0) > 0) {
    nextStatus = 'active_paid';
  } else if (subStatus === 'trialing') {
    nextStatus = (ref.paymentsCount || 0) > 0 ? 'active_paid' : 'trial';
  }

  if (nextStatus !== ref.status || planName !== ref.currentPlanName) {
    await referralRef.set(
      {
        status: nextStatus,
        ...(subData.planId ? { currentPlanId: subData.planId } : {}),
        currentPlanName: planName,
        updatedAt: new Date().toISOString(),
      },
      { merge: true },
    );
  }
}
