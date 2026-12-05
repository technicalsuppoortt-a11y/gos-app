/**
 * Amazon SES SMTP sender.
 * Credentials come from the platform email-provider document, with process.env as fallback.
 */

export function regionFromSmtpHost(host = '') {
  const match = String(host).match(/email-smtp\.([a-z0-9-]+)\.amazonaws\.com/i);
  return match ? match[1] : '';
}

export function resolveFromHeader({ from, fromName, fromEmail, emailFrom } = {}) {
  if (from) return from;
  const fallback = String(emailFrom || 'UpKlick <noreply@upklick.net>');
  const match = fallback.match(/<([^>]+)>/);
  const defaultEmail = (match ? match[1] : fallback).trim();
  const cleanName = String(fromName || '').replace(/["<>]/g, '').trim();
  const cleanEmail = String(fromEmail || '').replace(/["<>\s]/g, '').trim();
  if (cleanName && cleanEmail) return `"${cleanName}" <${cleanEmail}>`;
  if (cleanName) return `"${cleanName}" <${defaultEmail}>`;
  if (cleanEmail) return cleanEmail;
  return fallback;
}

export async function createSmtpTransport(config, factory) {
  if (!config?.smtpUser || !config?.smtpPassword) return null;
  const nodemailer = factory || (await import('nodemailer')).default;
  const port = Number(config.smtpPort) || 465;
  return nodemailer.createTransport({
    host: config.smtpHost || 'email-smtp.eu-north-1.amazonaws.com',
    port,
    secure: config.smtpSecure != null ? Boolean(config.smtpSecure) : port === 465,
    auth: { user: config.smtpUser, pass: config.smtpPassword },
  });
}

export async function verifySmtp(config, factory) {
  const transport = await createSmtpTransport(config, factory);
  if (!transport) return { ok: false, configured: false, error: 'SMTP credentials are not configured.' };
  await transport.verify();
  return { ok: true, configured: true };
}

export async function sendWithProvider(config, message, factory) {
  const transport = await createSmtpTransport(config, factory);
  if (!transport) {
    return { success: false, simulated: true, error: 'SMTP credentials are not configured.' };
  }
  const recipients = Array.isArray(message.to) ? message.to.join(', ') : message.to;
  const mail = {
    from: resolveFromHeader({ ...message, emailFrom: config.emailFrom }),
    to: recipients,
    subject: message.subject,
    html: message.html,
    ...(message.text ? { text: message.text } : {}),
    ...(message.replyTo ? { replyTo: String(message.replyTo).trim() } : {}),
    headers: { ...(message.headers || {}) },
  };
  if (Array.isArray(message.tags)) {
    for (const tag of message.tags) {
      if (tag?.name && tag?.value) mail.headers[`X-SES-TAG-${tag.name}`] = String(tag.value);
    }
  }
  try {
    const info = await transport.sendMail(mail);
    return { success: true, data: { messageId: info.messageId || '' } };
  } catch (error) {
    return { success: false, error: error?.message || String(error) };
  }
}
