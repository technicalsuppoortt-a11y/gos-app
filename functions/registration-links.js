import { createHash, randomUUID } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { agencyLandingWrites, ensureDefaultAgencySubAccount } from './agency-workspace.js';
import {
  maskEmailAddress,
  maskPersonName,
  normalizeRefCode,
  OFFICIAL_AFFILIATE_ADMIN_EMAIL,
  resolveActiveAffiliateForSignup,
  resolveOfficialAffiliateAdmin,
} from './affiliate-service.js';
import { executeBilling, isLive, RESELLER_ADMIN_TAB_IDS, sanitizeResellerAdminTabs } from './billing-engine.js';
import {
  buildActiveScopedEmailLock,
  claimScopedEmailLock,
  classifyAuthEmailConflictError,
  createScopedEmailError,
  EMAIL_ALREADY_EXISTS_IN_SCOPE,
  releaseScopedEmailLock,
} from './email-uniqueness.js';
import {
  ensureOfficialCatalogForAdmin,
  isOfficialLinkSlug,
  OFFICIAL_PLAN_IDS,
  resolveAgencyTier,
} from './official-catalog.js';
import { isSuspended } from './super-admin.js';

export const ALL_ADMIN_PERMISSION_IDS = [
  'dashboard',
  'tools',
  'users',
  'admin-center',
  'business-assets',
  'plans',
  'conversations',
  'analytics',
  'support',
  'settings',
  'admin-settings:workspace',
  'admin-settings:security',
  'admin-settings:integrations',
  'admin-settings:domains',
  'admin-settings:transactions',
  'admin-settings:events',
];

const ADMIN_SETTINGS_IDS = ALL_ADMIN_PERMISSION_IDS.filter(id =>
  id.startsWith('admin-settings:'),
);
const validAdminPermSet = new Set(ALL_ADMIN_PERMISSION_IDS);

export function sanitizeAdminPermissions(raw) {
  if (!Array.isArray(raw)) return [...ALL_ADMIN_PERMISSION_IDS];
  if (raw.includes('*')) return [...ALL_ADMIN_PERMISSION_IDS];
  const set = new Set(
    raw.filter(id => typeof id === 'string' && validAdminPermSet.has(id)),
  );
  const hasGranular = ADMIN_SETTINGS_IDS.some(id => set.has(id));
  if (hasGranular) {
    set.add('settings');
  } else if (set.has('settings')) {
    for (const sid of ADMIN_SETTINGS_IDS) set.add(sid);
  }
  if (set.size === 0) set.add('dashboard');
  return ALL_ADMIN_PERMISSION_IDS.filter(id => set.has(id));
}

export const ALL_USER_PERMISSION_IDS = [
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

const validUserPermSet = new Set(ALL_USER_PERMISSION_IDS);

export function sanitizeUserPermissions(raw) {
  if (!Array.isArray(raw)) return [...ALL_USER_PERMISSION_IDS];
  if (raw.includes('*')) return [...ALL_USER_PERMISSION_IDS];
  const filtered = Array.from(
    new Set(raw.filter(id => typeof id === 'string' && validUserPermSet.has(id))),
  );
  return filtered.length > 0 ? filtered : ['home'];
}

export function buildUserTabPermissionsMap(allowed) {
  const set = new Set(allowed);
  const hasWildcard = set.has('*');
  const out = {};
  for (const id of ALL_USER_PERMISSION_IDS) {
    out[id] = hasWildcard || set.has(id);
  }
  return out;
}

function cleanText(value, max) {
  return typeof value === 'string' && value.trim().length <= max
    ? value.trim()
    : '';
}

function isEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function validId(value) {
  return typeof value === 'string' && /^[\w-]{1,128}$/.test(value);
}

function transactionStore(db, tx) {
  return {
    get: async path => {
      const snap = await tx.get(typeof db.doc === 'function' ? db.doc(path) : path);
      if (typeof snap?.data === 'function') return snap.data();
      return snap?.exists ? snap.data() : undefined;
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
        if (typeof tx.set === 'function') {
          tx.set(typeof db.doc === 'function' ? db.doc(path) : path, data);
        } else if (typeof tx.update === 'function') {
          tx.update(path, data);
        }
      }
    },
  };
}

async function withRegistrationLock(db, lockId, action) {
  const ref = db.doc(`platformAccountLocks/${lockId}`);
  const token = randomUUID();
  await db.runTransaction(async tx => {
    const current = (await tx.get(ref)).data();
    if (current?.expiresAt > Date.now()) {
      throw new HttpsError(
        'aborted',
        'A registration request is already in progress. Please wait a moment.',
      );
    }
    tx.set(ref, { token, expiresAt: Date.now() + 120000 });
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

/**
 * Public self-registration callable scoped strictly under the Admin who owns `linkId`.
 * Atomically enforces active status and `maxAccounts` capacity, creates the tenant-scoped
 * account (`USER`, `AGENCY`, or `ADMIN`) with configured trial/permissions, and increments `usedCount`.
 */
export async function registerFromAdminLinkRequest(request, { db, auth }) {
  const input = request?.data ?? {};
  const linkId = cleanText(input.linkId, 80);
  const name = cleanText(input.name, 80);
  const businessName = cleanText(input.businessName, 100);
  const phone = cleanText(input.phone, 40);
  const businessNiche = cleanText(input.businessNiche, 200);
  const setupCallNotes = cleanText(input.setupCallNotes, 600);
  const promotionChannel = cleanText(input.promotionChannel, 300);
  const promotionPlan = cleanText(input.promotionPlan, 800);
  const selectedTierInput = input.selectedSubAccountsTier;
  const email = cleanText(input.email, 160).toLowerCase();
  const password = input.password;
  const requestId = input.requestId;
  const candidateRefCode = normalizeRefCode(input.refCode);
  const rawLang =
    typeof input.language === 'string' ? input.language.toLowerCase() : 'en';
  const normalizedLang = ['ar', 'en', 'nl', 'de'].includes(rawLang.slice(0, 2))
    ? rawLang.slice(0, 2)
    : 'en';
  const brandLang = normalizedLang === 'ar' ? 'ar' : 'en';

  if (!linkId || !/^[a-zA-Z0-9_-]{3,80}$/.test(linkId)) {
    throw new HttpsError('invalid-argument', 'Invalid registration link.');
  }
  if (name.length < 2) {
    throw new HttpsError(
      'invalid-argument',
      'Enter your full name (at least 2 characters).',
    );
  }
  if (!isEmail(email)) {
    throw new HttpsError('invalid-argument', 'Enter a valid email address.');
  }
  if (
    typeof password !== 'string' ||
    password.length < 8 ||
    password.length > 128
  ) {
    throw new HttpsError(
      'invalid-argument',
      'Enter a password between 8 and 128 characters.',
    );
  }
  if (!validId(requestId)) {
    throw new HttpsError(
      'invalid-argument',
      'A valid registration token is required.',
    );
  }

  const uid = createHash('sha256')
    .update(`admin-reg-link:${linkId}:${requestId}`)
    .digest('hex')
    .slice(0, 28);
  const userRef = db.doc(`users/${uid}`);
  const linkRef = db.doc(`settings/adminRegistrationLinks/links/${linkId}`);

  if (isOfficialLinkSlug(linkId)) {
    const preSnap = await linkRef.get();
    if (!preSnap.exists) {
      await ensureOfficialCatalogForAdmin(db, auth).catch(() => null);
    }
  }

  return withRegistrationLock(db, uid, async () => {
    const existing = (await userRef.get()).data();
    if (existing) {
      if (
        existing.email !== email ||
        existing.registrationLinkId !== linkId
      ) {
        throw new HttpsError(
          'already-exists',
          'This registration request token has already been used.',
        );
      }
      return {
        id: uid,
        role: existing.role === 'AFFILIATE' ? 'AFFILIATE' : existing.role === 'ADMIN' ? 'ADMIN' : 'USER',
        ...(existing.accountType === 'agency' ? { accountType: 'agency' } : {}),
        ...(existing.role === 'AFFILIATE' ? { affiliateStatus: existing.affiliateStatus || 'pending', requiresApproval: true } : {}),
        tenantId: existing.tenantId,
        planAssigned: existing.role !== 'AFFILIATE',
      };
    }

    // Pre-read link metadata to resolve the owning Admin scope BEFORE incrementing `usedCount`
    // or creating a Firebase Auth user, so duplicate emails deduct 0 credits and 0 link slots.
    const preLinkSnap = await linkRef.get();
    const preLinkData = preLinkSnap.exists ? preLinkSnap.data() : null;
    if (!preLinkSnap.exists || !preLinkData || preLinkData.deleted) {
      throw new HttpsError(
        'not-found',
        'This registration link is unavailable or has been deleted.',
      );
    }
    if (preLinkData.active === false) {
      throw new HttpsError(
        'failed-precondition',
        'Registrations through this link are currently paused.',
      );
    }
    const preOwnerId = String(preLinkData.ownerId || '').trim();
    if (!preOwnerId || preOwnerId.includes('/')) {
      throw new HttpsError(
        'failed-precondition',
        'This registration link has an invalid workspace owner.',
      );
    }
    const preAccountType = String(preLinkData.accountType || 'USER').toUpperCase();
    const preTargetRole =
      preAccountType === 'AFFILIATE'
        ? 'AFFILIATE'
        : preAccountType === 'ADMIN'
          ? 'ADMIN'
          : 'USER';

    const emailClaim = await claimScopedEmailLock(db, auth, {
      scopeOwnerId: preOwnerId,
      email,
      uid,
      role: preTargetRole,
      excludeUid: uid,
    });
    let lockFinalized = false;

    const now = new Date().toISOString();

    // 1. Atomically validate link state, owner Admin status, and reserve 1 capacity slot
    let reserved;
    try {
      reserved = await db.runTransaction(async tx => {
        const linkSnap = await tx.get(linkRef);
        const linkData = linkSnap.data();
        if (!linkSnap.exists || !linkData || linkData.deleted) {
          throw new HttpsError(
            'not-found',
            'This registration link is unavailable or has been deleted.',
          );
        }
        if (linkData.active === false) {
          throw new HttpsError(
            'failed-precondition',
            'Registrations through this link are currently paused.',
          );
        }
        const ownerId = String(linkData.ownerId || '').trim();
        if (!ownerId || ownerId.includes('/') || ownerId !== preOwnerId) {
          throw new HttpsError(
            'failed-precondition',
            'This registration link has an invalid workspace owner.',
          );
        }

      if (ownerId !== 'platform') {
        const ownerSnap = await tx.get(db.doc(`users/${ownerId}`));
        const ownerData = ownerSnap.data();
        if (
          !ownerSnap.exists ||
          !ownerData ||
          isSuspended(ownerData) ||
          !['ADMIN', 'SUPER_ADMIN', 'admin', 'super_admin'].includes(
            String(ownerData.role || ''),
          )
        ) {
          throw new HttpsError(
            'failed-precondition',
            'The administrator workspace owning this link is not active.',
          );
        }
      }

      const rawMax = Number(linkData.maxAccounts);
      const maxAccounts =
        linkData.maxAccounts === 0 || linkData.maxAccounts === '0'
          ? 0
          : Number.isFinite(rawMax) && rawMax >= 0
            ? Math.trunc(rawMax)
            : 1;
      const usedCount = Math.max(
        0,
        Math.trunc(Number(linkData.usedCount) || 0),
      );
      if (maxAccounts > 0 && usedCount >= maxAccounts) {
        throw new HttpsError(
          'resource-exhausted',
          'This registration link has reached its maximum account limit.',
        );
      }

      const parsedAccountType = String(linkData.accountType || 'USER').toUpperCase();
      const rawBillingMode = String(linkData.planBillingMode || 'trial_grant_only').trim();
      const planBillingMode = ['trial_grant_only', 'payment_required', 'complimentary'].includes(rawBillingMode)
        ? rawBillingMode
        : 'trial_grant_only';
      const assignedPlanId =
        typeof linkData.assignedPlanId === 'string' &&
        linkData.assignedPlanId.trim() &&
        !linkData.assignedPlanId.includes('/')
          ? linkData.assignedPlanId.trim()
          : null;
      const rawTrialDays =
        linkData.trialDays === null || linkData.trialDays === undefined || linkData.trialDays === ''
          ? null
          : Number(linkData.trialDays);
      const trialDays =
        rawTrialDays !== null && Number.isFinite(rawTrialDays)
          ? Math.max(0, Math.min(365, Math.trunc(rawTrialDays)))
          : null;
      const rawInitialCredits =
        linkData.initialCredits === null || linkData.initialCredits === undefined || linkData.initialCredits === ''
          ? null
          : Number(linkData.initialCredits);
      const initialCredits =
        rawInitialCredits !== null && Number.isFinite(rawInitialCredits)
          ? Math.max(0, Math.min(10000000, Math.trunc(rawInitialCredits)))
          : null;
      const rawTargetRoute = typeof linkData.targetRoute === 'string' ? linkData.targetRoute.trim() : '';
      const targetRoute =
        rawTargetRoute.startsWith('/') && !rawTargetRoute.startsWith('//') && rawTargetRoute.length <= 160
          ? rawTargetRoute
          : '';

      // Pre-validate complimentary plan & Admin wallet/subscription guards before creating Firebase Auth user
      if ((parsedAccountType === 'USER' || parsedAccountType === 'ADMIN') && planBillingMode === 'complimentary') {
        if (!assignedPlanId) {
          throw new HttpsError(
            'failed-precondition',
            'This complimentary registration link has no assigned plan configured.',
          );
        }
        const planSnap = await tx.get(db.doc(`billingPlans/${assignedPlanId}`));
        const planDoc = planSnap.data();
        if (!planSnap.exists || !planDoc || planDoc.ownerId !== ownerId || planDoc.kind !== 'plan' || planDoc.status !== 'active') {
          throw new HttpsError(
            'failed-precondition',
            'The plan bound to this registration link is no longer active.',
          );
        }
        if (ownerId !== 'platform') {
          const providerSub = (await tx.get(db.doc(`billingSubscriptions/${ownerId}`))).data();
          if (!isLive(providerSub, now)) {
            throw new HttpsError(
              'failed-precondition',
              'The administrator subscription is currently inactive and cannot issue complimentary plans.',
            );
          }
          const providerWallet = (await tx.get(db.doc(`billingWallets/${ownerId}`))).data();
          const requiredAi = (planDoc.aiCredits ?? planDoc.credits ?? 0) + (initialCredits ?? 0);
          const requiredEmail = planDoc.emailCredits ?? 0;
          const availAi = providerWallet?.balance ?? providerWallet?.aiCredits ?? 0;
          const availEmail = providerWallet?.emailCredits ?? 0;
          if (requiredAi > 0 && availAi < requiredAi) {
            throw new HttpsError(
              'failed-precondition',
              'This registration link cannot issue complimentary plan credits right now because the administrator credit balance is insufficient.',
            );
          }
          if (requiredEmail > 0 && availEmail < requiredEmail) {
            throw new HttpsError(
              'failed-precondition',
              'This registration link cannot issue complimentary email credits right now because the administrator balance is insufficient.',
            );
          }
        }
      } else if (
        (parsedAccountType === 'USER' || parsedAccountType === 'ADMIN') &&
        ownerId !== 'platform' &&
        linkData.applyFreeTrial !== false &&
        (initialCredits ?? 0) > 0
      ) {
        const providerSub = (await tx.get(db.doc(`billingSubscriptions/${ownerId}`))).data();
        if (!isLive(providerSub, now)) {
          throw new HttpsError(
            'failed-precondition',
            'The administrator subscription is currently inactive and cannot grant bonus credits.',
          );
        }
        const providerWallet = (await tx.get(db.doc(`billingWallets/${ownerId}`))).data();
        const availAi = providerWallet?.balance ?? providerWallet?.aiCredits ?? 0;
        if (availAi < initialCredits) {
          throw new HttpsError(
            'failed-precondition',
            `This registration link cannot grant ${initialCredits} bonus credits right now because the administrator wallet balance is insufficient.`,
          );
        }
      }

      const nextUsed = usedCount + 1;
      tx.update(linkRef, {
        usedCount: nextUsed,
        lastRegisteredAt: now,
        ...(maxAccounts > 0 && nextUsed >= maxAccounts
          ? { limitReachedAt: now }
          : {}),
      });

      return {
        ownerId,
        accountType: parsedAccountType,
        applyFreeTrial: linkData.applyFreeTrial !== false,
        trialDays,
        initialCredits,
        assignedPlanId,
        planBillingMode,
        targetRoute,
        officialPlanKey:
          typeof linkData.officialPlanKey === 'string' && linkData.officialPlanKey.trim()
            ? linkData.officialPlanKey.trim()
            : null,
        userPermissions: linkData.userPermissions,
        userTemplateId:
          typeof linkData.userTemplateId === 'string'
            ? linkData.userTemplateId
            : null,
        adminPermissions: linkData.adminPermissions,
      };
      });
    } catch (error) {
      await releaseScopedEmailLock(db, emailClaim);
      throw error;
    }

    const rollbackSlot = async () => {
      await db
        .runTransaction(async tx => {
          const snap = await tx.get(linkRef);
          if (!snap.exists) return;
          const currentUsed = Math.max(
            0,
            Math.trunc(Number(snap.data()?.usedCount) || 0),
          );
          if (currentUsed > 0) {
            tx.update(linkRef, { usedCount: currentUsed - 1 });
          }
        })
        .catch(() => null);
    };

    const ownerId = reserved.ownerId;
    const isAgency = reserved.accountType === 'AGENCY';
    const isAdmin = reserved.accountType === 'ADMIN';
    const isAffiliate = reserved.accountType === 'AFFILIATE';
    const targetRole = isAffiliate ? 'AFFILIATE' : isAdmin ? 'ADMIN' : 'USER';
    const tenantId = `workspace-${uid}`;
    const workspaceName = businessName || `${name}'s workspace`;
    const isOfficialAgencyPlan = reserved.officialPlanKey === 'saas-agency' || linkId === 'saas-agency';
    const isBusinessSetupPlan = reserved.officialPlanKey === 'business-setup' || linkId === 'business-setup';
    const resolvedTier = isOfficialAgencyPlan ? resolveAgencyTier(selectedTierInput) : null;

    if (isAffiliate) {
      const officialAdmin = await resolveOfficialAffiliateAdmin(db, auth);
      if (!officialAdmin?.uid || ownerId !== officialAdmin.uid) {
        await rollbackSlot();
        await releaseScopedEmailLock(db, emailClaim);
        throw new HttpsError(
          'permission-denied',
          'Affiliate registration links are restricted to the official UpKlick account.',
        );
      }
      const progSnap = await db.doc('settings/affiliateProgram').get();
      if (progSnap.exists && progSnap.data()?.programActive === false) {
        await rollbackSlot();
        await releaseScopedEmailLock(db, emailClaim);
        throw new HttpsError(
          'failed-precondition',
          'Affiliate applications are temporarily paused.',
        );
      }
      const existingAffSnap = await db
        .collection('affiliates')
        .where('email', '==', email)
        .limit(1)
        .get();
      if (!existingAffSnap.empty) {
        await rollbackSlot();
        await releaseScopedEmailLock(db, emailClaim);
        throw createScopedEmailError(EMAIL_ALREADY_EXISTS_IN_SCOPE);
      }
    }

    let attribution = null;
    if (!isAgency && !isAdmin && !isAffiliate && candidateRefCode) {
      const officialAdmin = await resolveOfficialAffiliateAdmin(db, auth);
      if (officialAdmin?.uid && ownerId === officialAdmin.uid) {
        attribution = await resolveActiveAffiliateForSignup(db, candidateRefCode, officialAdmin.uid);
      }
    }

    let authCreated = false;
    try {
      await auth.createUser({
        uid,
        email,
        password,
        displayName: name,
        emailVerified: true,
      });
      authCreated = true;
    } catch (err) {
      await rollbackSlot();
      await releaseScopedEmailLock(db, emailClaim);
      if (
        err?.code === 'auth/email-already-exists' ||
        err?.code === 'auth/uid-already-exists'
      ) {
        throw await classifyAuthEmailConflictError(db, err, {
          scopeOwnerId: ownerId,
          email,
          excludeUid: uid,
        });
      }
      throw err;
    }

    const cleanUserPerms = isAgency
      ? sanitizeUserPermissions(reserved.userPermissions)
      : ALL_USER_PERMISSION_IDS;
    const isFullUserAccess = ALL_USER_PERMISSION_IDS.every(id =>
      cleanUserPerms.includes(id),
    );
    let planAllowedAdminTabs = null;
    if (isAdmin && reserved.assignedPlanId) {
      const assignedPlanSnap = await db.doc(`billingPlans/${reserved.assignedPlanId}`).get().catch(() => null);
      const assignedPlanData = assignedPlanSnap?.exists ? assignedPlanSnap.data() : null;
      if (Array.isArray(assignedPlanData?.allowedAdminTabs) && assignedPlanData.allowedAdminTabs.length > 0) {
        planAllowedAdminTabs = sanitizeResellerAdminTabs(assignedPlanData.allowedAdminTabs);
      }
    }
    const rawAdminPerms =
      Array.isArray(reserved.adminPermissions) && reserved.adminPermissions.length > 0
        ? reserved.adminPermissions
        : planAllowedAdminTabs;
    const isResellerAdmin = isAdmin && ownerId !== 'platform';
    const cleanAdminPerms = isAdmin
      ? isResellerAdmin
        ? sanitizeResellerAdminTabs(
            planAllowedAdminTabs && rawAdminPerms && rawAdminPerms.length >= ALL_ADMIN_PERMISSION_IDS.length - 1
              ? planAllowedAdminTabs
              : rawAdminPerms ?? planAllowedAdminTabs,
          )
        : sanitizeAdminPermissions(rawAdminPerms)
      : ALL_ADMIN_PERMISSION_IDS;
    const fullAdminSet = isResellerAdmin ? RESELLER_ADMIN_TAB_IDS : ALL_ADMIN_PERMISSION_IDS;
    const isFullAdmin = fullAdminSet.every(id => cleanAdminPerms.includes(id));

    try {
      await auth.setCustomUserClaims(
        uid,
        isAffiliate
          ? { role: 'AFFILIATE' }
          : {
              role: targetRole,
              tenantId,
              ...(isAgency ? { accountType: 'agency' } : {}),
              ...(isAdmin
                ? {
                    parentAdminId: ownerId,
                    ...(reserved.officialPlanKey ? { resellerParentId: ownerId } : {}),
                    allowedAdminTabs: cleanAdminPerms,
                  }
                : {}),
            },
      );

      const batch = db.batch();
      const root = db.doc(`tenants/${tenantId}`);

      if (isAffiliate) {
        let affCommissionRate = null;
        let affCommissionType = 'inherit';
        const affPlanId = reserved.assignedPlanId || OFFICIAL_PLAN_IDS['affiliate-partner'];
        if (affPlanId && !affPlanId.includes('/')) {
          const affPlanSnap = await db.doc(`billingPlans/${affPlanId}`).get().catch(() => null);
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
        }

        batch.create(userRef, {
          id: uid,
          uid,
          name,
          email,
          normalizedEmail: email,
          scopeOwnerId: ownerId,
          ...(phone ? { phone } : {}),
          role: 'AFFILIATE',
          status: 'Active',
          affiliateStatus: 'pending',
          ownerAdminId: ownerId,
          ownerAdminEmail: OFFICIAL_AFFILIATE_ADMIN_EMAIL,
          supportParentId: ownerId,
          registrationLinkId: linkId,
          signupSource: 'official_affiliate_link',
          language: normalizedLang,
          created: now,
          createdAt: now,
          activatedAt: now,
          createdBy: ownerId,
        });

        batch.create(db.doc(`affiliates/${uid}`), {
          id: uid,
          uid,
          name,
          email,
          phone,
          niche: businessNiche || 'other',
          experience: 'Registered via official Affiliate Partner link',
          socialUrl: promotionChannel,
          heardFrom: 'upklick_official_landing',
          promotionPlan: promotionPlan || (promotionChannel ? `Promoting via ${promotionChannel}` : 'Promoting UpKlick'),
          bio: '',
          payoutMethod: 'bank_transfer',
          payoutDetails: '',
          agreedToTerms: true,
          agreedAt: now,
          status: 'pending',
          ownerAdminId: ownerId,
          ownerAdminEmail: OFFICIAL_AFFILIATE_ADMIN_EMAIL,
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
          language: normalizedLang,
          registrationLinkId: linkId,
          createdAt: now,
          updatedAt: now,
        });
      } else if (isAgency) {
        const hasAnySettings = cleanUserPerms.some(id =>
          id.startsWith('settings:'),
        );
        const expandedModules = isFullUserAccess
          ? ['*', ...ALL_USER_PERMISSION_IDS, 'settings']
          : hasAnySettings
            ? [...cleanUserPerms, 'settings']
            : [...cleanUserPerms];
        const tabPermissionsMap = buildUserTabPermissionsMap(cleanUserPerms);

        batch.create(userRef, {
          id: uid,
          email,
          normalizedEmail: email,
          scopeOwnerId: ownerId,
          name,
          role: 'USER',
          accountType: 'agency',
          tenantId,
          tenantName: workspaceName,
          supportParentId: ownerId,
          billingOwnerId: ownerId,
          createdBy: ownerId,
          ownerId,
          status: 'Active',
          created: now,
          activatedAt: now,
          mfa: false,
          registrationLinkId: linkId,
          signupSource: 'admin_registration_link',
        });

        batch.create(root, {
          name: workspaceName,
          ownerId: uid,
          accountType: 'agency',
          billingOwnerId: ownerId,
          agencyLandingSeeded: true,
        });

        const memberPayload = {
          id: uid,
          name,
          email,
          role: isFullUserAccess ? 'Owner' : 'AgencyUser',
          isOwner: isFullUserAccess,
          active: true,
          status: 'Active',
          preset: isFullUserAccess ? 'full' : 'custom',
          permissions: expandedModules,
          allowedModules: expandedModules,
          tabPermissions: tabPermissionsMap,
          activatedAt: now,
          updatedAt: now,
          updatedBy: ownerId,
          deleted: false,
        };

        batch.create(
          db.doc(`tenants/${tenantId}/members/${uid}`),
          memberPayload,
        );
        batch.set(
          db.doc(`settings/team_${tenantId}/members/${uid}`),
          memberPayload,
          { merge: true },
        );
        batch.set(
          db.doc(`settings/agencyUserPermissions/users/${uid}`),
          {
            userId: uid,
            tenantId,
            name,
            email,
            permissions: cleanUserPerms,
            isFullAccess: isFullUserAccess,
            templateId: reserved.userTemplateId,
            copiedFromUserId: null,
            copiedFromName: null,
            updatedAt: now,
            updatedBy: ownerId,
            deleted: false,
          },
          { merge: true },
        );

        for (const [assetRef, assetValue] of agencyLandingWrites(
          root,
          ownerId,
          now,
          brandLang,
        )) {
          batch.create(assetRef, assetValue);
        }
      } else if (isAdmin) {
        batch.create(userRef, {
          id: uid,
          email,
          normalizedEmail: email,
          scopeOwnerId: ownerId,
          name,
          ...(businessName ? { businessName } : {}),
          ...(phone ? { phone } : {}),
          ...(businessNiche ? { businessNiche } : {}),
          role: 'ADMIN',
          tenantId,
          tenantName: workspaceName,
          parentAdminId: ownerId,
          ...(reserved.officialPlanKey ? { resellerParentId: ownerId, officialPlanKey: reserved.officialPlanKey } : {}),
          ...(resolvedTier ? { selectedSubAccountsTier: resolvedTier.accounts } : {}),
          ...(isBusinessSetupPlan ? { businessSetupPackage: true } : {}),
          ...(reserved.assignedPlanId ? { assignedPlanId: reserved.assignedPlanId } : {}),
          planBillingMode: reserved.planBillingMode,
          supportParentId: ownerId,
          createdBy: ownerId,
          ownerId,
          adminPermissions: cleanAdminPerms,
          status: 'Active',
          created: now,
          activatedAt: now,
          mfa: false,
          language: normalizedLang,
          registrationLinkId: linkId,
          signupSource: 'admin_registration_link',
        });

        batch.create(root, {
          name: workspaceName,
          ownerId: uid,
          supportParentId: ownerId,
          ...(isBusinessSetupPlan ? { businessSetupPackage: true } : {}),
        });

        batch.create(db.doc(`tenants/${tenantId}/members/${uid}`), {
          name,
          email,
          role: 'Owner',
          status: 'Active',
          active: true,
          permissions: ['*'],
          activatedAt: now,
        });

        batch.set(
          db.doc(`settings/adminUserPermissions/users/${uid}`),
          {
            userId: uid,
            tenantId,
            name,
            email,
            permissions: cleanAdminPerms,
            isFullAccess: isFullAdmin,
            ownerId,
            updatedAt: now,
            updatedBy: ownerId,
            deleted: false,
          },
          { merge: true },
        );

        if (isBusinessSetupPlan) {
          const setupReqRef = db.collection('billingRequests').doc();
          const setupReqId = setupReqRef.id;
          const invoiceId = `inv_${setupReqId}`;
          const day = now.slice(0, 10).replace(/-/g, '');
          const invoiceNumber = `INV-${day}-${setupReqId.replace(/[^a-zA-Z0-9]/g, '').slice(-5).toUpperCase().padStart(5, '0')}`;
          const noteSummary = [
            'Business Setup call request ($500 one-time · 30-day program)',
            businessName ? `Business: ${businessName}` : '',
            phone ? `WhatsApp/Phone: ${phone}` : '',
            businessNiche ? `Niche/Goal: ${businessNiche}` : '',
            setupCallNotes ? `Preferred slot/notes: ${setupCallNotes}` : '',
          ].filter(Boolean).join(' · ');

          batch.set(setupReqRef, {
            id: setupReqId,
            invoiceId,
            invoiceNumber,
            requesterId: uid,
            requesterRole: 'ADMIN',
            requesterName: name,
            requesterEmail: email,
            providerId: ownerId,
            type: 'plan',
            planId: reserved.assignedPlanId || OFFICIAL_PLAN_IDS['business-setup'],
            quantity: 1,
            currency: 'USD',
            plan: {
              name: { en: 'Business Setup', ar: 'تأسيس الأعمال المتكامل' },
              kind: 'plan',
              price: 500,
              currency: 'USD',
              credits: 0,
              emailCredits: 0,
              billingType: 'fixed',
              addonType: null,
            },
            mainPlanPrice: 500,
            addons: [],
            subtotal: 500,
            discount: 0,
            totalAmount: 500,
            total: 500,
            note: noteSummary,
            status: 'pending',
            createdAt: now,
            paymentType: 'manual',
            paymentMethod: 'Business Setup Call Request (No Card Required)',
            receiptUrl: '',
            receiptName: '',
            transactionId: setupReqId,
            businessSetupPackage: true,
            officialPlanKey: 'business-setup',
            requestedTierAccounts: 50,
          });
          batch.set(db.doc(`billingInvoices/${invoiceId}`), {
            id: invoiceId,
            invoiceNumber,
            requestId: setupReqId,
            subscriberId: uid,
            subscriberRole: 'ADMIN',
            providerId: ownerId,
            type: 'plan',
            status: 'pending',
            currency: 'USD',
            subtotal: 500,
            discount: 0,
            total: 500,
            paymentType: 'manual',
            paymentMethod: 'Business Setup Call Request (No Card Required)',
            transactionId: setupReqId,
            couponCode: null,
            issuer: {
              id: ownerId,
              role: 'ADMIN',
              name: 'UpKlick',
              brandName: 'UpKlick',
              logoUrl: '/upclick-logo.svg',
              email: OFFICIAL_AFFILIATE_ADMIN_EMAIL,
            },
            customer: { id: uid, role: 'ADMIN', name, email },
            items: [
              {
                description: { en: 'Business Setup', ar: 'تأسيس الأعمال المتكامل' },
                quantity: 1,
                unitPrice: 500,
                total: 500,
                credits: 0,
                emailCredits: 0,
              },
            ],
            issuedAt: now,
            paidAt: null,
            updatedAt: now,
            note: noteSummary,
          });
        }
      } else {
        // Standard USER sub-account strictly under ownerId
        const effectiveApplyFreePlan =
          reserved.planBillingMode === 'complimentary'
            ? false
            : reserved.planBillingMode === 'payment_required'
              ? Boolean(
                  reserved.applyFreeTrial &&
                    ((reserved.trialDays ?? 0) > 0 ||
                      (reserved.initialCredits ?? 0) > 0),
                )
              : Boolean(
                  reserved.applyFreeTrial ||
                    (reserved.trialDays ?? 0) > 0 ||
                    (reserved.initialCredits ?? 0) > 0,
                );

        batch.create(userRef, {
          id: uid,
          email,
          normalizedEmail: email,
          scopeOwnerId: ownerId,
          name,
          ...(businessName ? { businessName } : {}),
          ...(phone ? { phone } : {}),
          role: 'USER',
          tenantId,
          tenantName: workspaceName,
          supportParentId: ownerId,
          createdBy: ownerId,
          ownerId,
          status: 'Active',
          created: now,
          activatedAt: now,
          mfa: false,
          language: normalizedLang,
          applyFreePlan: effectiveApplyFreePlan,
          registrationLinkId: linkId,
          signupSource: attribution ? 'affiliate_referral' : 'admin_registration_link',
          ...(reserved.officialPlanKey ? { officialPlanKey: reserved.officialPlanKey } : {}),
          ...(attribution
            ? {
                referredByAffiliateId: attribution.affiliateId,
                referredByCode: attribution.refCode,
                referredOwnerAdminId: ownerId,
                referredAt: now,
              }
            : {}),
          planBillingMode: reserved.planBillingMode,
          ...(reserved.assignedPlanId
            ? { assignedPlanId: reserved.assignedPlanId }
            : {}),
          ...(reserved.targetRoute ? { targetRoute: reserved.targetRoute } : {}),
        });

        if (attribution) {
          batch.create(db.doc(`affiliateReferrals/${uid}`), {
            id: uid,
            adminId: uid,
            subscriberId: uid,
            referredRole: 'USER',
            ownerAdminId: ownerId,
            ownerAdminEmail: OFFICIAL_AFFILIATE_ADMIN_EMAIL,
            affiliateId: attribution.affiliateId,
            refCode: attribution.refCode,
            maskedName: maskPersonName(name),
            maskedEmail: maskEmailAddress(email),
            workspaceName,
            status: effectiveApplyFreePlan ? 'trial' : 'pending',
            currentPlanId: reserved.assignedPlanId || '',
            currentPlanName: effectiveApplyFreePlan ? 'Free Trial' : 'Pending Plan',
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

        batch.create(root, {
          name: workspaceName,
          ownerId: uid,
          supportParentId: ownerId,
        });

        batch.create(db.doc(`tenants/${tenantId}/members/${uid}`), {
          name,
          email,
          role: 'Owner',
          status: 'Active',
          active: true,
          permissions: ['*'],
          activatedAt: now,
        });
      }

      if (emailClaim.lockRef) {
        batch.set(
          emailClaim.lockRef,
          buildActiveScopedEmailLock(emailClaim, uid, { role: targetRole }),
        );
      }

      batch.create(db.collection('userManagementAudit').doc(), {
        actorId: ownerId,
        userId: uid,
        role: targetRole,
        ...(isAgency ? { accountType: 'agency' } : {}),
        registrationLinkId: linkId,
        ...(!isAgency && !isAdmin
          ? {
              planBillingMode: reserved.planBillingMode,
              assignedPlanId: reserved.assignedPlanId,
              trialDays: reserved.trialDays,
              initialCredits: reserved.initialCredits,
              isComplimentary: reserved.planBillingMode === 'complimentary',
              paidAmount: 0,
            }
          : {}),
        type: 'user.registered_via_link',
        createdAt: FieldValue.serverTimestamp(),
      });

      await batch.commit();
      lockFinalized = true;
    } catch (error) {
      if (!lockFinalized) {
        await releaseScopedEmailLock(db, emailClaim);
      }
      if (authCreated) {
        await auth.deleteUser(uid).catch(() => null);
      }
      await rollbackSlot();
      throw error;
    }

    // Automatically provision the default Agency User sub-account for every ADMIN signup
    // (SaaS Mode / Agency, Business Setup, and any generic ADMIN registration link).
    // Costs 0 wallet credits, $0 MRR, and does not consume a registration-link slot.
    if (isAdmin) {
      await ensureDefaultAgencySubAccount(db, auth, uid).catch(err => {
        console.warn('ensureDefaultAgencySubAccount after admin link signup failed:', uid, err?.message);
      });
    }

    // Provision configured registration-link billing & entitlements for USER and official reseller ADMIN accounts
    let planAssigned = false;
    let requiresCheckout = false;
    let checkoutPlanId = reserved.assignedPlanId || null;
    if (!isAgency && !isAffiliate && (!isAdmin || Boolean(reserved.assignedPlanId || reserved.officialPlanKey))) {
      try {
        await db.runTransaction(async tx => {
          const store = transactionStore(db, tx);
          const billingActor = {
            uid: 'registration-link-system',
            role: 'SYSTEM',
            name,
            email,
            supportParentId: ownerId,
          };
          const provResult = await executeBilling(
            'provisionRegistrationLinkBilling',
            {
              subscriberId: uid,
              providerIdOverride: ownerId,
              registrationLinkId: linkId,
              planBillingMode: reserved.planBillingMode,
              assignedPlanId: reserved.assignedPlanId,
              applyFreeTrial: reserved.applyFreeTrial,
              trialDays: reserved.trialDays,
              initialCredits: reserved.initialCredits,
              ...(resolvedTier ? { selectedSubAccountsTier: resolvedTier.accounts } : {}),
              ...(isBusinessSetupPlan ? { businessSetupPackage: true } : {}),
            },
            billingActor,
            store,
            now,
          );
          planAssigned = Boolean(provResult?.assigned);
          requiresCheckout = Boolean(provResult?.requiresCheckout);
          if (provResult?.checkoutPlanId !== undefined) {
            checkoutPlanId = provResult.checkoutPlanId;
          }
        });
      } catch (err) {
        console.warn(
          'Registration link billing provisioning warning:',
          err?.message,
        );
        if (reserved.planBillingMode === 'payment_required') {
          requiresCheckout = true;
        }
      }
    }

    if (isAffiliate) {
      return {
        id: uid,
        role: 'AFFILIATE',
        affiliateStatus: 'pending',
        refCode: '',
        requiresApproval: true,
        targetRoute: '/affiliate',
        planAssigned: false,
      };
    }

    return {
      id: uid,
      role: targetRole,
      ...(isAgency ? { accountType: 'agency' } : {}),
      tenantId,
      planAssigned,
      planBillingMode: reserved.planBillingMode,
      requiresCheckout,
      checkoutPlanId,
      ...(resolvedTier ? { selectedSubAccountsTier: resolvedTier.accounts } : {}),
      ...(isBusinessSetupPlan ? { businessSetupPackage: true, setupRequestCreated: true } : {}),
      ...(reserved.targetRoute ? { targetRoute: reserved.targetRoute } : {}),
    };
  });
}
