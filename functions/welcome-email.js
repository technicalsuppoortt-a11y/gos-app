import { createHash } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { readPlatformConfig } from './email-provider.js';
import { sendWithProvider } from './email/ses.js';
import { isValidEmailAddress, normalizeEmailProviderSettings, resolveTenantSenderIdentity } from './email/tenantSes.js';
import { getWelcomeEmailTemplate } from './email/templates.js';

function normalizeLocale(raw) {
  const code = String(raw || '').trim().toLowerCase().slice(0, 2);
  if (code === 'en' || code === 'nl' || code === 'de' || code === 'ar') return code;
  return 'ar';
}

function welcomeSubject(locale, brandName = 'UpKlick') {
  if (locale === 'en') return `Welcome to ${brandName}!`;
  if (locale === 'nl') return `Welkom bij ${brandName}!`;
  if (locale === 'de') return `Willkommen bei ${brandName}!`;
  return `أهلاً بك في ${brandName}!`;
}

function welcomePlainText({ name, dashboardUrl, locale, brandName = 'UpKlick' }) {
  const safeName = name || (locale === 'ar' ? 'عزيزنا المستخدم' : 'there');
  if (locale === 'en') {
    return [
      `Welcome to ${brandName}, ${safeName}!`,
      '',
      'Your workspace is ready. You can now launch funnels, automate follow-ups, and grow your business from one unified platform.',
      '',
      `Open your dashboard: ${dashboardUrl}`,
    ].join('\n');
  }
  if (locale === 'nl') {
    return [
      `Welkom bij ${brandName}, ${safeName}!`,
      '',
      'Je werkruimte staat klaar. Je kunt nu funnels bouwen, opvolging automatiseren en je bedrijf laten groeien.',
      '',
      `Open je dashboard: ${dashboardUrl}`,
    ].join('\n');
  }
  if (locale === 'de') {
    return [
      `Willkommen bei ${brandName}, ${safeName}!`,
      '',
      'Dein Arbeitsbereich ist bereit. Du kannst jetzt Funnels erstellen, Follow-ups automatisieren und dein Unternehmen skalieren.',
      '',
      `Dashboard öffnen: ${dashboardUrl}`,
    ].join('\n');
  }
  return [
    `مرحباً ${safeName}، أهلاً بك في ${brandName}!`,
    '',
    'يسعدنا انضمامك إلينا. مساحتك جاهزة الآن لبناء مسارات المبيعات وأتمتة المتابعة وتنمية أعمالك بذكاء.',
    '',
    `الانتقال إلى لوحة التحكم: ${dashboardUrl}`,
  ].join('\n');
}

async function loadVerifiedParentSender(db, parentTenantId, fallbackName) {
  if (!db || typeof db.doc !== 'function' || !parentTenantId || parentTenantId === 'platform') return null;
  try {
    const snap = await db.doc(`tenants/${parentTenantId}/integrations/emailProvider`).get();
    if (!snap?.exists) return null;
    const raw = snap.data() || {};
    if (raw.enabled === false) return null;
    const isVerified =
      (raw.mode === 'email_identity' && raw.emailIdentityVerified && raw.verifiedSenderEmail) ||
      (raw.mode === 'custom_domain' && raw.domainVerified && raw.sesIdentityVerified && raw.customDomain);
    if (!isVerified) return null;
    const settings = normalizeEmailProviderSettings(raw, {
      businessName: fallbackName || '',
      displayName: fallbackName || '',
      email: '',
    });
    const identity = resolveTenantSenderIdentity(settings);
    if (!identity?.fromEmail) return null;
    return {
      brandName: identity.brandName || identity.fromName || 'UpKlick',
      fromName: identity.fromName || 'UpKlick',
      fromEmail: identity.fromEmail,
      ...(identity.replyTo ? { replyTo: identity.replyTo } : {}),
    };
  } catch {
    return null;
  }
}

function resolveDashboardUrl(origin, role) {
  const cleanOrigin = String(origin || 'https://app.upklick.net').replace(/\/+$/, '');
  const upperRole = String(role || 'USER').toUpperCase();
  if (upperRole === 'SUPER_ADMIN' || upperRole.startsWith('PLATFORM_')) {
    return `${cleanOrigin}/super-admin`;
  }
  if (upperRole === 'ADMIN') {
    return `${cleanOrigin}/admin`;
  }
  return `${cleanOrigin}/dashboard`;
}

/**
 * Records a user's very first real login and dispatches a welcome email
 * strictly once per unique email address (guarded atomically on both
 * `users/{uid}.firstLoginAt` and `welcomeEmailLedger/{sha256(email)}`).
 */
export async function recordFirstLoginWelcomeRequest(request, { db, auth, appOrigin, deliver, transportFactory } = {}) {
  const uid = request.auth?.uid;
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Sign in to continue.');
  }
  // Never trigger welcome emails while an Admin / Super Admin is impersonating another account.
  if (request.auth?.token?.impersonatedBy) {
    return { sent: false, skipped: 'impersonation' };
  }

  let authUser = null;
  if (auth && typeof auth.getUser === 'function') {
    authUser = await auth.getUser(uid).catch(() => null);
  }

  const userRef = db.doc(`users/${uid}`);
  const preSnap = await userRef.get();
  const preProfile = preSnap.exists ? preSnap.data() || {} : {};

  // Linked default agency workspaces (`agency-<adminId>`) have no direct login email.
  if (preProfile.defaultAgencyFor) {
    return { sent: false, skipped: 'linked_agency_workspace' };
  }

  const cleanEmail = String(authUser?.email || request.auth?.token?.email || preProfile.email || '')
    .trim()
    .toLowerCase();
  if (!cleanEmail || !isValidEmailAddress(cleanEmail)) {
    return { sent: false, skipped: 'missing_email' };
  }

  const emailHash = createHash('sha256').update(cleanEmail).digest('hex');
  const ledgerRef = db.doc(`welcomeEmailLedger/${emailHash}`);
  const now = new Date().toISOString();

  const claimResult = await db.runTransaction(async tx => {
    const [uSnap, lSnap] = await Promise.all([tx.get(userRef), tx.get(ledgerRef)]);
    const uData = uSnap.exists ? uSnap.data() || {} : {};
    const lData = lSnap.exists ? lSnap.data() || {} : null;

    if (
      uData.firstLoginAt ||
      uData.welcomeEmailSentAt ||
      uData.welcomeEmailClaimedAt ||
      lData?.claimedAt ||
      lData?.sentAt
    ) {
      if (uSnap.exists && !uData.firstLoginAt) {
        tx.set(userRef, { firstLoginAt: uData.welcomeEmailSentAt || lData?.sentAt || now }, { merge: true });
      }
      return {
        claimed: false,
        profile: uData,
      };
    }

    tx.set(
      ledgerRef,
      {
        email: cleanEmail,
        uid,
        claimedAt: now,
        status: 'claimed',
      },
      { merge: true },
    );
    if (uSnap.exists) {
      tx.set(
        userRef,
        {
          firstLoginAt: now,
          welcomeEmailClaimedAt: now,
        },
        { merge: true },
      );
    }
    return {
      claimed: true,
      profile: uData,
    };
  });

  if (!claimResult.claimed) {
    return { sent: false, alreadyWelcomed: true };
  }

  const profile = claimResult.profile || preProfile;
  const locale = normalizeLocale(request.data?.locale || profile.language || profile.locale);
  const recipientName = String(
    profile.name || authUser?.displayName || cleanEmail.split('@')[0] || '',
  ).trim();
  const role = String(profile.role || request.auth?.token?.role || 'USER').toUpperCase();
  const dashboardUrl = resolveDashboardUrl(appOrigin, role);

  const parentOwnerId = String(profile.ownerId || profile.billingOwnerId || profile.supportParentId || '').trim();
  let parentTenantId = '';
  let parentName = '';
  if (parentOwnerId && parentOwnerId !== 'platform' && parentOwnerId !== uid) {
    const parentSnap = await db.doc(`users/${parentOwnerId}`).get().catch(() => null);
    if (parentSnap?.exists) {
      const parentData = parentSnap.data() || {};
      parentTenantId = String(parentData.tenantId || `workspace-${parentOwnerId}`);
      parentName = String(parentData.tenantName || parentData.name || '');
    }
  }

  let outcome;
  try {
    const config = await readPlatformConfig(db);
    const parentSender = await loadVerifiedParentSender(db, parentTenantId, parentName);
    const brandName = parentSender?.brandName || 'UpKlick';
    const subject = welcomeSubject(locale, brandName);
    const html = getWelcomeEmailTemplate({
      name: recipientName,
      dashboardUrl,
      locale,
      brandName,
    });
    const text = welcomePlainText({
      name: recipientName,
      dashboardUrl,
      locale,
      brandName,
    });
    const tags = [{ name: 'type', value: 'first_login_welcome' }];

    let result;
    if (typeof deliver === 'function') {
      result = await deliver({ to: cleanEmail, subject, html, text }, config);
    } else if (parentSender) {
      result = await sendWithProvider(
        config,
        {
          to: cleanEmail,
          subject,
          html,
          text,
          tags,
          fromName: parentSender.fromName,
          fromEmail: parentSender.fromEmail,
          ...(parentSender.replyTo ? { replyTo: parentSender.replyTo } : {}),
        },
        transportFactory,
      );
      if (!result?.success) {
        result = await sendWithProvider(config, { to: cleanEmail, subject, html, text, tags }, transportFactory);
      }
    } else {
      result = await sendWithProvider(config, { to: cleanEmail, subject, html, text, tags }, transportFactory);
    }

    outcome = result?.success
      ? { sent: true, messageId: result.data?.messageId || '' }
      : {
          sent: false,
          simulated: Boolean(result?.simulated),
          error: result?.error || 'Welcome email delivery did not complete.',
        };
  } catch (error) {
    outcome = { sent: false, error: error?.message || 'Welcome email could not be sent.' };
  }

  const completedAt = new Date().toISOString();
  await Promise.all([
    ledgerRef
      .set(
        {
          status: outcome.sent ? 'sent' : outcome.simulated ? 'simulated' : 'failed',
          updatedAt: completedAt,
          ...(outcome.sent
            ? { sentAt: completedAt, messageId: outcome.messageId || '' }
            : { error: outcome.error || '' }),
        },
        { merge: true },
      )
      .catch(() => null),
    userRef
      .set(
        {
          ...(outcome.sent ? { welcomeEmailSentAt: completedAt } : {}),
          welcomeEmail: {
            status: outcome.sent ? 'sent' : outcome.simulated ? 'simulated' : 'failed',
            to: cleanEmail,
            attemptedAt: completedAt,
            ...(outcome.sent
              ? { sentAt: completedAt, messageId: outcome.messageId || '' }
              : { error: outcome.error || '' }),
          },
          ...(outcome.sent ? { welcomeEmailError: FieldValue.delete() } : {}),
        },
        { merge: true },
      )
      .catch(() => null),
  ]);

  return {
    sent: outcome.sent,
    ...(outcome.messageId ? { messageId: outcome.messageId } : {}),
  };
}
