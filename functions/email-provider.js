import { HttpsError } from 'firebase-functions/v2/https';
import { isStrictSuperAdmin } from './domain-provider.js';
import { NamecheapService } from './domains/namecheap.js';
import { BillingError } from './billing-engine.js';
import { chargeEmail, refundRejectedEmail } from './email-metering.js';
import { DeliveryError } from './delivery.js';
import { regionFromSmtpHost, sendWithProvider, verifySmtp } from './email/ses.js';
import { contactFirstName, ensureUnsubscribeText, normalizeEmailLocale } from './email/locale-copy.js';
import { FALLBACK_UNSUBSCRIBE_SECRET, newUnsubscribeSecret, readUnsubscribeToken, signUnsubscribeToken } from './email/tokens.js';
import {
  buildRequiredDnsRecords,
  cleanDomain,
  mergeSpf,
  ensureAndVerifyTenantDomain,
  ensureAndVerifyTenantEmailAddress,
  hasAwsSesApiCredentials,
  isValidDomainName,
  isValidEmailAddress,
  listAwsSesIdentities,
  normalizeEmailProviderSettings,
  personalizeRecipientText,
  resolveTenantSenderIdentity,
  sanitizeCampaignHtml,
  stripHtmlTags,
} from './email/tenantSes.js';
import {
  getCampaignEmailTemplate,
  getNotificationEmailTemplate,
  getResetPasswordEmailTemplate,
  getTrial7DaysLeftEmailTemplate,
  getTrialEndedEmailTemplate,
  getTrialWelcomeEmailTemplate,
  getVerificationEmailTemplate,
  getWelcomeEmailTemplate,
} from './email/templates.js';

export const PLATFORM_CONFIG_PATH = 'emailProviderConfigurations/ses';
const MAX_RECIPIENTS = 50;

function tenantIdOf(user) {
  return String(user?.tenantId || user?.uid || '').trim();
}

function settingsRef(db, tenantId) {
  return db.doc(`tenants/${tenantId}/integrations/emailProvider`);
}

function campaignsCol(db, tenantId) {
  return db.collection(`tenants/${tenantId}/emailCampaigns`);
}

export function suppressionRef(db, tenantId, email) {
  return db.doc(`tenants/${tenantId}/emailSuppressions/${email.replace(/[^a-z0-9@._+-]/gi, '_')}`);
}

function maskSecret(value) {
  const text = String(value || '');
  if (!text) return '';
  return `••••••••${text.slice(-4)}`;
}

function incomingSecret(value, current) {
  const text = String(value || '').trim();
  if (!text || text.includes('•')) return current;
  return text;
}

export function summarizePlatformConfig(config) {
  const smtpConfigured = Boolean(config.smtpUser && config.smtpPassword);
  const awsConfigured = hasAwsSesApiCredentials(config);
  return {
    smtpHost: config.smtpHost,
    smtpPort: config.smtpPort,
    smtpSecure: config.smtpSecure,
    smtpUser: config.smtpUser || '',
    hasSmtpPassword: Boolean(config.smtpPassword),
    maskedSmtpPassword: config.smtpPassword ? maskSecret(config.smtpPassword) : '',
    emailFrom: config.emailFrom || '',
    awsAccessKeyId: config.awsAccessKeyId ? maskSecret(config.awsAccessKeyId) : '',
    hasAwsSecret: Boolean(config.awsSecretAccessKey),
    maskedAwsSecret: config.awsSecretAccessKey ? maskSecret(config.awsSecretAccessKey) : '',
    awsRegion: config.awsRegion,
    smtpConfigured,
    awsConfigured,
    configured: smtpConfigured,
    updatedAt: config.updatedAt || '',
  };
}

export async function readPlatformConfig(db) {
  const snap = await db.doc(PLATFORM_CONFIG_PATH).get();
  const stored = snap.exists ? snap.data() || {} : {};
  const smtpHost = stored.smtpHost || process.env.SMTP_HOST || 'email-smtp.eu-north-1.amazonaws.com';
  const smtpPort = Number(stored.smtpPort || process.env.SMTP_PORT || 465);
  const region = stored.awsRegion || process.env.AWS_REGION || process.env.SES_REGION || regionFromSmtpHost(smtpHost) || 'eu-north-1';
  return {
    smtpHost,
    smtpPort,
    smtpSecure: stored.smtpSecure != null ? Boolean(stored.smtpSecure) : (process.env.SMTP_SECURE === 'true' || smtpPort === 465),
    smtpUser: stored.smtpUser || process.env.SMTP_USER || '',
    smtpPassword: stored.smtpPassword || process.env.SMTP_PASSWORD || '',
    emailFrom: stored.emailFrom || process.env.EMAIL_FROM || 'UpKlick <noreply@upklick.net>',
    awsAccessKeyId: stored.awsAccessKeyId || process.env.AWS_ACCESS_KEY_ID || process.env.SES_ACCESS_KEY_ID || '',
    awsSecretAccessKey: stored.awsSecretAccessKey || process.env.AWS_SECRET_ACCESS_KEY || process.env.SES_SECRET_ACCESS_KEY || '',
    awsRegion: region,
    unsubscribeSecret: stored.unsubscribeSecret || FALLBACK_UNSUBSCRIBE_SECRET,
    updatedAt: stored.updatedAt || '',
  };
}

function fallbackOf(user) {
  return { businessName: user?.businessName || user?.name || '', displayName: user?.name || '', email: user?.email || '' };
}

async function loadSettings(db, user) {
  const tenantId = tenantIdOf(user);
  const snap = await settingsRef(db, tenantId).get();
  const raw = snap.exists ? snap.data() || {} : {};
  const settings = normalizeEmailProviderSettings(raw, fallbackOf(user));
  if (settings.customDomain && settings.dkimTokens.length && settings.records.length === 0) {
    settings.records = buildRequiredDnsRecords(settings.customDomain, settings.dkimTokens);
  }
  return { tenantId, settings, identity: resolveTenantSenderIdentity(settings) };
}

async function saveSettings(db, tenantId, settings) {
  await settingsRef(db, tenantId).set(settings, { merge: false });
}

function assertWorkspace(user) {
  if (!user?.uid) throw new HttpsError('unauthenticated', 'Sign in to continue.');
  if (!tenantIdOf(user)) throw new HttpsError('failed-precondition', 'This account has no workspace.');
}

function assertSuper(user) {
  if (!isStrictSuperAdmin(user)) throw new HttpsError('permission-denied', 'Only a root super admin can manage the email provider.');
}

function parseRecipients(input) {
  const raw = Array.isArray(input) ? input : String(input || '').split(/[\s,;]+/);
  const seen = new Set();
  const recipients = [];
  for (const item of raw) {
    const email = String(typeof item === 'string' ? item : item?.email || '').trim().toLowerCase();
    if (!isValidEmailAddress(email) || seen.has(email)) continue;
    seen.add(email);
    recipients.push({
      email,
      name: String(item?.name || '').trim(),
      phone: String(item?.phone || '').trim(),
      company: String(item?.company || '').trim(),
    });
  }
  return recipients;
}

async function isSuppressed(db, tenantId, email) {
  const snap = await suppressionRef(db, tenantId, email).get().catch(() => null);
  return Boolean(snap?.exists && snap.data()?.active !== false);
}

async function meterSend(db, tenantId, deliveryId) {
  if (typeof db.runTransaction !== 'function') return { metered: false };
  try {
    const entryId = await db.runTransaction(async tx => chargeEmail(db, tx, db.doc(`tenants/${tenantId}`), deliveryId, [], new Date().toISOString()));
    return { metered: true, entryId };
  } catch (error) {
    if (error instanceof BillingError && (error.code === 'resource-exhausted' || /does not include|not enough|insufficient/i.test(error.message))) {
      throw new HttpsError('resource-exhausted', error.message);
    }
    return { metered: false, reason: error?.message || 'Email credits were not charged.' };
  }
}

async function deliverMessage(config, message, deps) {
  try {
    if (deps.deliver) return await deps.deliver(message, config);
    return await sendWithProvider(config, message, deps.transportFactory);
  } catch (error) {
    return { success: false, error: error?.message || 'Send failed' };
  }
}

function platformTemplates(kind, input, origin) {
  const dashboardUrl = input.dashboardUrl || `${origin}/dashboard`;
  if (kind === 'verification') return { subject: 'Confirm your email', html: getVerificationEmailTemplate(input) };
  if (kind === 'reset') return { subject: 'Reset your password', html: getResetPasswordEmailTemplate(input) };
  if (kind === 'welcome') return { subject: 'Welcome', html: getWelcomeEmailTemplate({ ...input, dashboardUrl }) };
  if (kind === 'trial_welcome') return { subject: 'Your free trial has started', html: getTrialWelcomeEmailTemplate({ ...input, dashboardUrl }) };
  if (kind === 'trial_7') return { subject: '7 days left in your free trial', html: getTrial7DaysLeftEmailTemplate({ ...input, dashboardUrl }) };
  if (kind === 'trial_ended') return { subject: 'Your free trial has ended', html: getTrialEndedEmailTemplate({ ...input, pricingUrl: input.pricingUrl || `${origin}/dashboard/settings/billing` }) };
  return {
    subject: input.title || 'Notification',
    html: getNotificationEmailTemplate(input),
  };
}

async function findOwnedDomain(db, user, domain) {
  try {
    const snap = await db.collection('domains').where('domain', '==', domain).limit(20).get();
    return snap.docs.find(doc => {
      const data = doc.data() || {};
      return data.user_id === user.uid || data.tenant_id === user.tenantId || data.admin_id === user.uid;
    }) || null;
  } catch {
    return null;
  }
}

export async function emailProviderRequest(request, deps) {
  const data = request.data || {};
  const operation = String(data.operation || '').trim();
  const db = deps.db;
  const fetchImpl = deps.fetchImpl || fetch;
  const origin = String(data.origin || process.env.APP_ORIGIN || 'https://app.upklick.net').replace(/\/$/, '');

  if (operation === 'unsubscribe') {
    const config = await readPlatformConfig(db);
    const payload = readUnsubscribeToken(data.token, config.unsubscribeSecret);
    if (!payload) throw new HttpsError('invalid-argument', 'This unsubscribe link is invalid or expired.');
    await suppressionRef(db, payload.tenantId, payload.email).set({
      email: payload.email,
      active: true,
      unsubscribedAt: new Date().toISOString(),
    });
    return { success: true, email: payload.email };
  }

  const user = await deps.actor(request);
  assertWorkspace(user);

  if (operation === 'getSettings') {
    const loaded = await loadSettings(db, user);
    const config = await readPlatformConfig(db);
    let creditSummary = { emailCredits: 0, workspaceCredits: 0 };
    try {
      const tenantSnap = await db.doc(`tenants/${loaded.tenantId}`).get();
      const tenantData = tenantSnap.exists ? tenantSnap.data() || {} : {};
      const ownerUid = String(tenantData.ownerId || tenantData.ownerUid || user.uid).trim();
      const walletSnap = ownerUid ? await db.doc(`billingWallets/${ownerUid}`).get() : null;
      const walletData = walletSnap?.exists ? walletSnap.data() || {} : {};
      creditSummary = {
        emailCredits: Math.max(0, Number(walletData.emailCredits || 0)),
        workspaceCredits: Math.max(0, Number(walletData.balance ?? walletData.aiCredits ?? 0)),
      };
    } catch {
      /* non-fatal credit summary lookup */
    }
    return {
      success: true,
      settings: loaded.settings,
      identity: loaded.identity,
      sesConfigured: Boolean(config.smtpUser && config.smtpPassword),
      awsIamConfigured: hasAwsSesApiCredentials(config),
      creditSummary,
    };
  }

  if (operation === 'saveSettings') {
    const loaded = await loadSettings(db, user);
    const body = data.settings || data;
    const domainChanged = body.customDomain !== undefined
      && cleanDomain(body.customDomain) !== cleanDomain(loaded.settings.customDomain);
    const emailChanged = body.verifiedSenderEmail !== undefined
      && String(body.verifiedSenderEmail || '').trim().toLowerCase() !== loaded.settings.verifiedSenderEmail;
    const merged = {
      ...loaded.settings,
      enabled: body.enabled !== false,
      mode: body.mode === 'email_identity' ? 'email_identity' : body.mode === 'custom_domain' ? 'custom_domain' : loaded.settings.mode,
      senderName: body.senderName ?? loaded.settings.senderName,
      replyToEmail: body.replyToEmail ?? loaded.settings.replyToEmail,
      verifiedSenderEmail: body.verifiedSenderEmail ?? loaded.settings.verifiedSenderEmail,
      customDomain: body.customDomain ?? loaded.settings.customDomain,
      customFromLocal: body.customFromLocal ?? loaded.settings.customFromLocal,
      brandLogoUrl: body.brandLogoUrl ?? loaded.settings.brandLogoUrl,
      footerText: body.footerText ?? loaded.settings.footerText,
      locale: body.locale ?? loaded.settings.locale,
      emailIdentityVerified: emailChanged ? false : loaded.settings.emailIdentityVerified,
      domainVerified: domainChanged ? false : loaded.settings.domainVerified,
      sesIdentityVerified: domainChanged ? false : loaded.settings.sesIdentityVerified,
      dkimTokens: domainChanged ? [] : loaded.settings.dkimTokens,
      records: domainChanged ? [] : loaded.settings.records,
      updatedAt: new Date().toISOString(),
    };
    const settings = normalizeEmailProviderSettings(merged, fallbackOf(user));
    await saveSettings(db, loaded.tenantId, settings);
    return { success: true, settings, identity: resolveTenantSenderIdentity(settings) };
  }

  if (operation === 'verifyIdentity') {
    const loaded = await loadSettings(db, user);
    const config = await readPlatformConfig(db);
    const type = data.type === 'email' ? 'email' : 'domain';
    if (type === 'email') {
      const email = String(data.email || '').trim().toLowerCase();
      let verification;
      try {
        verification = await ensureAndVerifyTenantEmailAddress(email, config, fetchImpl);
      } catch (error) {
        throw new HttpsError('failed-precondition', error?.message || 'Email verification failed.');
      }
      const settings = normalizeEmailProviderSettings({
        ...loaded.settings,
        mode: 'email_identity',
        verifiedSenderEmail: email,
        replyToEmail: loaded.settings.replyToEmail || email,
        emailIdentityVerified: verification.emailVerified,
        updatedAt: new Date().toISOString(),
      }, fallbackOf(user));
      await saveSettings(db, loaded.tenantId, settings);
      return { success: true, type, ...verification, settings, identity: resolveTenantSenderIdentity(settings) };
    }

    const domain = cleanDomain(data.domain || loaded.settings.customDomain);
    if (!isValidDomainName(domain)) throw new HttpsError('invalid-argument', 'Enter a valid domain name, for example yourbrand.com.');
    let verification;
    try {
      verification = await ensureAndVerifyTenantDomain(domain, config, fetchImpl);
    } catch (error) {
      throw new HttpsError('failed-precondition', error?.message || 'Domain verification failed.');
    }
    let autoConfigured = false;
    let autoConfigureError = null;
    const owned = await findOwnedDomain(db, user, domain);
    if (data.autoConfigureDns) {
      if (!owned) {
        autoConfigureError = 'This domain is not registered in your workspace, so DNS was not changed automatically.';
      } else {
        try {
          const existing = await NamecheapService.getDnsRecords(domain, { db, fetcher: fetchImpl, fallbackRecords: [] });
          let existingSpf = '';
          const kept = (existing || []).filter(record => {
            const host = String(record.name || '').toLowerCase();
            const address = String(record.address || '');
            if (host.includes('_domainkey') || host === '_amazonses') return false;
            if (record.type === 'TXT' && address.toLowerCase().includes('amazonses.com')) return false;
            if (record.type === 'TXT' && (host === '@' || host === '') && address.toLowerCase().startsWith('v=spf1')) {
              existingSpf = address;
              return false;
            }
            return true;
          });
          const sesRecords = verification.records.map(record => ({
            name: record.host,
            type: record.type,
            address: record.id === 'spf' ? mergeSpf(existingSpf, record.value) : record.value,
            mxPref: '10',
            ttl: record.ttl || '1799',
          }));
          await NamecheapService.setDnsRecords(domain, [...kept, ...sesRecords], { db, fetcher: fetchImpl });
          autoConfigured = true;
        } catch (error) {
          autoConfigureError = error?.publicMessage || error?.message || 'Could not write the DNS records at the registrar.';
        }
      }
    }
    const local = String(data.customFromLocal || loaded.settings.customFromLocal || 'hello');
    const settings = normalizeEmailProviderSettings({
      ...loaded.settings,
      mode: 'custom_domain',
      customDomain: domain,
      customFromLocal: local,
      domainVerified: verification.domainVerified,
      sesIdentityVerified: verification.sesIdentityVerified,
      dkimTokens: verification.dkimTokens,
      records: verification.records,
      updatedAt: new Date().toISOString(),
    }, fallbackOf(user));
    await saveSettings(db, loaded.tenantId, settings);
    return {
      success: true,
      type,
      domain,
      dkimStatus: verification.dkimStatus,
      domainVerified: verification.domainVerified,
      records: verification.records,
      ownedInWorkspace: Boolean(owned),
      autoConfigured,
      autoConfigureError,
      settings,
      identity: resolveTenantSenderIdentity(settings),
    };
  }

  if (operation === 'sendCampaign') {
    const loaded = await loadSettings(db, user);
    if (loaded.settings.enabled === false) throw new HttpsError('failed-precondition', 'Email sending is turned off for this workspace.');
    const subject = String(data.subject || '').trim();
    const htmlBody = String(data.htmlBody || '').trim();
    const textBody = String(data.textBody || '').trim();
    if (!subject) throw new HttpsError('invalid-argument', 'An email subject is required.');
    if (!htmlBody && !textBody) throw new HttpsError('invalid-argument', 'Email content is required.');
    const recipients = parseRecipients(data.recipients);
    const limit = data.isTest ? 5 : MAX_RECIPIENTS;
    if (!recipients.length) throw new HttpsError('invalid-argument', 'Add at least one valid recipient email address.');
    if (recipients.length > limit) throw new HttpsError('invalid-argument', `Send at most ${limit} recipients at a time.`);
    const identity = resolveTenantSenderIdentity(loaded.settings, data.senderOverrides || {});
    if (!identity.fromEmail) throw new HttpsError('failed-precondition', 'Save a sender address before sending.');
    const emailLocale = normalizeEmailLocale(data.locale || loaded.settings.locale, 'en');
    const config = await readPlatformConfig(db);
    const campaignId = `cust_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    const results = [];
    let sent = 0;
    let failed = 0;
    let simulated = 0;
    let skipped = 0;
    let metered = false;
    for (const recipient of recipients) {
      if (await isSuppressed(db, loaded.tenantId, recipient.email)) {
        skipped += 1;
        results.push({ email: recipient.email, status: 'skipped', error: 'Unsubscribed' });
        continue;
      }
      const meter = data.isTest ? { metered: false } : await meterSend(db, loaded.tenantId, `${loaded.tenantId}:${campaignId}:${recipient.email}`);
      if (meter.metered) metered = true;
      const unsubscribeUrl = `${origin}/email/unsubscribe?token=${encodeURIComponent(signUnsubscribeToken({ tenantId: loaded.tenantId, email: recipient.email, exp: Date.now() + 180 * 86400000 }, config.unsubscribeSecret))}`;
      const personalizedSubject = personalizeRecipientText(subject, recipient, identity, origin);
      const rawHtml = sanitizeCampaignHtml(htmlBody || `<p>${textBody}</p>`);
      const personalizedHtml = personalizeRecipientText(rawHtml, recipient, identity, origin).replaceAll('{{unsubscribe_url}}', unsubscribeUrl);
      const text = ensureUnsubscribeText(textBody ? personalizeRecipientText(textBody, recipient, identity, origin) : stripHtmlTags(personalizedHtml), unsubscribeUrl, emailLocale);
      const html = getCampaignEmailTemplate({
        name: contactFirstName(recipient),
        locale: emailLocale,
        title: personalizedSubject,
        messageHtml: personalizedHtml,
        unsubscribeUrl,
        actionUrl: data.actionUrl || '',
        actionText: data.actionText || '',
        brandName: identity.brandName,
        brandLogoUrl: identity.brandLogoUrl,
        footerText: identity.footerText,
      });
      const result = await deliverMessage(config, {
        to: recipient.email,
        subject: personalizedSubject,
        html,
        text,
        fromName: identity.fromName,
        fromEmail: identity.fromEmail,
        replyTo: identity.replyTo,
        headers: { 'List-Unsubscribe': `<${unsubscribeUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
        tags: [{ name: 'campaign', value: campaignId.slice(0, 40) }],
      }, deps);
      if (result.success) {
        sent += 1;
        results.push({ email: recipient.email, status: 'sent', messageId: result.data?.messageId || '' });
      } else if (result.simulated) {
        if (meter.metered && meter.entryId && typeof db.runTransaction === 'function') {
          await db.runTransaction(tx => refundRejectedEmail(db, tx, meter.entryId, new DeliveryError(result.error || 'Email delivery simulated', true), new Date().toISOString())).catch(() => {});
        }
        simulated += 1;
        sent += 1;
        results.push({ email: recipient.email, status: 'simulated', error: result.error });
      } else {
        if (meter.metered && meter.entryId && typeof db.runTransaction === 'function') {
          await db.runTransaction(tx => refundRejectedEmail(db, tx, meter.entryId, new DeliveryError(result.error || 'Send failed', true), new Date().toISOString())).catch(() => {});
        }
        failed += 1;
        results.push({ email: recipient.email, status: 'failed', error: result.error || 'Send failed' });
      }
    }
    let campaign = null;
    if (!data.isTest) {
      campaign = {
        id: campaignId,
        name: String(data.campaignName || subject).slice(0, 140),
        subject,
        fromName: identity.fromName,
        fromEmail: identity.fromEmail,
        replyTo: identity.replyTo || '',
        totalRecipients: recipients.length,
        sent,
        failed,
        simulated,
        skipped,
        status: failed && !sent ? 'failed' : 'completed',
        htmlBody: htmlBody.slice(0, 100000),
        createdAt: new Date().toISOString(),
        createdBy: user.uid,
      };
      await campaignsCol(db, loaded.tenantId).doc(campaignId).set(campaign);
    }
    return { success: failed === 0, campaignId, sent, failed, simulated, skipped, metered, results, campaign, identity };
  }

  if (operation === 'listCampaigns') {
    const tenantId = tenantIdOf(user);
    let query = campaignsCol(db, tenantId);
    if (typeof query.orderBy === 'function') query = query.orderBy('createdAt', 'desc');
    if (typeof query.limit === 'function') query = query.limit(50);
    const snap = await query.get();
    const campaigns = snap.docs.map(doc => ({ id: doc.id, ...(doc.data() || {}) }))
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    return { success: true, campaigns };
  }

  if (operation === 'deleteCampaign') {
    const id = String(data.campaignId || data.id || '').trim();
    if (!id || id.includes('/')) throw new HttpsError('invalid-argument', 'A campaign id is required.');
    await campaignsCol(db, tenantIdOf(user)).doc(id).delete();
    return { success: true };
  }

  if (operation === 'getPlatformConfig') {
    assertSuper(user);
    return { success: true, config: summarizePlatformConfig(await readPlatformConfig(db)) };
  }

  if (operation === 'savePlatformConfig') {
    assertSuper(user);
    const current = await readPlatformConfig(db);
    const input = data.config || {};
    const next = {
      smtpHost: String(input.smtpHost || current.smtpHost).trim(),
      smtpPort: Number(input.smtpPort || current.smtpPort) || 465,
      smtpSecure: input.smtpSecure != null ? Boolean(input.smtpSecure) : current.smtpSecure,
      smtpUser: String(input.smtpUser ?? current.smtpUser).trim(),
      smtpPassword: incomingSecret(input.smtpPassword, current.smtpPassword),
      emailFrom: String(input.emailFrom || current.emailFrom).trim(),
      awsAccessKeyId: incomingSecret(input.awsAccessKeyId, current.awsAccessKeyId),
      awsSecretAccessKey: incomingSecret(input.awsSecretAccessKey, current.awsSecretAccessKey),
      awsRegion: String(input.awsRegion || current.awsRegion).trim() || 'eu-north-1',
      unsubscribeSecret: current.unsubscribeSecret && current.unsubscribeSecret !== FALLBACK_UNSUBSCRIBE_SECRET
        ? current.unsubscribeSecret
        : newUnsubscribeSecret(),
      updatedAt: new Date().toISOString(),
      updatedBy: user.uid,
    };
    if (next.smtpPort < 1 || next.smtpPort > 65535) throw new HttpsError('invalid-argument', 'SMTP port is invalid.');
    await db.doc(PLATFORM_CONFIG_PATH).set(next);
    return { success: true, config: summarizePlatformConfig(next) };
  }

  if (operation === 'testPlatformConfig') {
    assertSuper(user);
    const saved = await readPlatformConfig(db);
    const input = data.config || {};
    const config = {
      ...saved,
      ...Object.fromEntries(Object.entries({
        smtpHost: input.smtpHost,
        smtpPort: input.smtpPort ? Number(input.smtpPort) : undefined,
        smtpSecure: input.smtpSecure,
        smtpUser: input.smtpUser,
        smtpPassword: input.smtpPassword,
        emailFrom: input.emailFrom,
        awsAccessKeyId: input.awsAccessKeyId,
        awsSecretAccessKey: input.awsSecretAccessKey,
        awsRegion: input.awsRegion,
      }).filter(([, value]) => value !== undefined && value !== '')),
    };
    const smtp = deps.verifySmtp ? await deps.verifySmtp(config) : await verifySmtp(config, deps.transportFactory).catch(error => ({ ok: false, configured: true, error: error.message }));
    const identities = hasAwsSesApiCredentials(config) ? await listAwsSesIdentities(config, fetchImpl) : { ok: false, identities: [], error: 'Amazon SES API credentials are not configured.' };
    if (!smtp.ok && !identities.ok) {
      throw new HttpsError('failed-precondition', smtp.error || identities.error || 'Could not connect to Amazon SES.');
    }
    return { success: true, smtp, identities: identities.identities || [], awsOk: identities.ok, awsError: identities.ok ? '' : identities.error || '' };
  }

  if (operation === 'listIdentities') {
    assertSuper(user);
    const config = await readPlatformConfig(db);
    const listed = await listAwsSesIdentities(config, fetchImpl);
    if (!listed.ok) throw new HttpsError('failed-precondition', listed.error || 'Could not list Amazon SES identities.');
    return { success: true, identities: listed.identities };
  }

  if (operation === 'sendPlatformEmail') {
    assertSuper(user);
    const to = String(data.to || '').trim().toLowerCase();
    if (!isValidEmailAddress(to)) throw new HttpsError('invalid-argument', 'Enter the recipient email address.');
    const config = await readPlatformConfig(db);
    const kind = ['verification', 'reset', 'welcome', 'trial_welcome', 'trial_7', 'trial_ended', 'notification'].includes(data.kind) ? data.kind : 'notification';
    const template = platformTemplates(kind, data, origin);
    const result = await deliverMessage(config, { to, subject: template.subject, html: template.html }, deps);
    if (!result.success && !result.simulated) throw new HttpsError('failed-precondition', result.error || 'The platform email was not sent.');
    return { success: true, simulated: Boolean(result.simulated), messageId: result.data?.messageId || '', error: result.error || '' };
  }

  throw new HttpsError('invalid-argument', `Unknown emailProvider operation: ${operation || '(empty)'}`);
}
