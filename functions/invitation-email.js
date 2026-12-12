import { FieldValue } from 'firebase-admin/firestore';
import { readPlatformConfig } from './email-provider.js';
import { sendWithProvider } from './email/ses.js';
import { getAccountActivationEmailTemplate } from './email/templates.js';

/**
 * Sends the real sub-account activation email through the platform Amazon SES (SMTP)
 * provider and records the genuine outcome on `users/{id}.invitationEmail`.
 * Never reports success unless the provider accepted the message.
 */
export async function sendActivationInvitationEmail({ db, userId, to, name, link, inviterName, workspaceName }, deps = {}) {
  let outcome;
  try {
    const config = await readPlatformConfig(db);
    const html = getAccountActivationEmailTemplate({ name, activationLink: link, inviterName, workspaceName });
    const result = deps.deliver
      ? await deps.deliver({ to, subject: 'Activate your UpKlick account | تفعيل حسابك', html }, config)
      : await sendWithProvider(config, { to, subject: 'Activate your UpKlick account | تفعيل حسابك', html, tags: [{ name: 'type', value: 'account_activation' }] }, deps.transportFactory);
    outcome = result?.success
      ? { sent: true, messageId: result.data?.messageId || '' }
      : {
          sent: false,
          error: result?.simulated
            ? 'Platform email (Amazon SES SMTP) is not configured. Ask the Super Admin to configure the email provider.'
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
