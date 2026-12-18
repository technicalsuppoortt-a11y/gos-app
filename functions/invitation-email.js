import { FieldValue } from 'firebase-admin/firestore';
import { readPlatformConfig } from './email-provider.js';
import { sendWithProvider } from './email/ses.js';
import { normalizeEmailProviderSettings, resolveTenantSenderIdentity } from './email/tenantSes.js';
import { getAccountActivationEmailTemplate } from './email/templates.js';

async function loadVerifiedInviterSender(db, inviterTenantId, inviterName) {
  if (!db || typeof db.doc !== 'function' || !inviterTenantId || inviterTenantId === 'platform') return null;
  try {
    const snap = await db.doc(`tenants/${inviterTenantId}/integrations/emailProvider`).get();
    if (!snap?.exists) return null;
    const raw = snap.data() || {};
    if (raw.enabled === false) return null;
    const isVerified =
      (raw.mode === 'email_identity' && raw.emailIdentityVerified && raw.verifiedSenderEmail) ||
      (raw.mode === 'custom_domain' && raw.domainVerified && raw.sesIdentityVerified && raw.customDomain);
    if (!isVerified) return null;
    const settings = normalizeEmailProviderSettings(raw, { businessName: inviterName || '', displayName: inviterName || '', email: '' });
    const identity = resolveTenantSenderIdentity(settings);
    if (!identity?.fromEmail) return null;
    return {
      fromName: identity.fromName || inviterName || 'UpKlick',
      fromEmail: identity.fromEmail,
      ...(identity.replyTo ? { replyTo: identity.replyTo } : {}),
    };
  } catch {
    return null;
  }
}

/**
 * Sends the real account activation email (for both User and Admin invitations)
 * through the platform Amazon SES (SMTP or SES v2 API) provider and records the
 * genuine outcome on `users/{id}.invitationEmail`.
 * Never reports success unless the provider accepted the message.
 */
export async function sendActivationInvitationEmail(
  { db, userId, to, name, link, inviterName, inviterTenantId, workspaceName },
  deps = {},
) {
  let outcome;
  try {
    const config = await readPlatformConfig(db);
    const html = getAccountActivationEmailTemplate({ name, activationLink: link, inviterName, workspaceName });
    const text = [
      `Hello ${name || to},`,
      '',
      `${inviterName ? `${inviterName} invited you` : 'You have been invited'} to activate your account${workspaceName ? ` (${workspaceName})` : ''}.`,
      '',
      `Activate your account & set your password: ${link}`,
    ].join('\n');
    const subject = 'Activate your UpKlick account | تفعيل حسابك';
    const tags = [{ name: 'type', value: 'account_activation' }];

    let result;
    if (deps.deliver) {
      result = await deps.deliver({ to, subject, html }, config);
    } else {
      const tenantSender = await loadVerifiedInviterSender(db, inviterTenantId, inviterName);
      if (tenantSender) {
        result = await sendWithProvider(
          config,
          { to, subject, html, text, tags, ...tenantSender },
          deps.transportFactory,
        );
        if (!result?.success) {
          result = await sendWithProvider(
            config,
            { to, subject, html, text, tags },
            deps.transportFactory,
          );
        }
      } else {
        result = await sendWithProvider(
          config,
          { to, subject, html, text, tags },
          deps.transportFactory,
        );
      }
    }

    outcome = result?.success
      ? { sent: true, messageId: result.data?.messageId || '' }
      : {
          sent: false,
          error: result?.simulated
            ? 'Platform email (Amazon SES) is not configured. Ask the Super Admin to configure the email provider.'
            : `The email provider rejected the activation email: ${result?.error || 'unknown error'}`,
        };
  } catch (error) {
    outcome = { sent: false, error: `The activation email could not be sent: ${error?.message || 'unknown error'}` };
  }
  if (userId) {
    try {
      await db.doc(`users/${userId}`).update({
        'invitationEmail.status': outcome.sent ? 'sent' : 'failed',
        'invitationEmail.channel': 'platform',
        'invitationEmail.to': to,
        'invitationEmail.lastAttemptAt': new Date().toISOString(),
        'invitationEmail.attempts': FieldValue.increment(1),
        ...(outcome.sent
          ? { 'invitationEmail.sentAt': new Date().toISOString(), 'invitationEmail.messageId': outcome.messageId, 'invitationEmail.error': FieldValue.delete() }
          : { 'invitationEmail.error': outcome.error }),
      });
    } catch {
      // Delivery status is informational; the send outcome above is still returned truthfully.
    }
  }
  return outcome;
}
