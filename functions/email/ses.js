/**
 * Amazon SES SMTP + SES v2 HTTP API sender.
 * Credentials come from the platform email-provider document, with process.env as fallback.
 */
import { callAwsSesV2, hasAwsSesApiCredentials, listAwsSesIdentities } from './tenantSes.js';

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

function extractAddressAndName(fromHeader = '') {
  const raw = String(fromHeader || '').trim();
  const angle = raw.match(/^(.*?)<([^>]+)>\s*$/);
  if (angle) {
    return {
      name: angle[1].replace(/^["'\s]+|["'\s]+$/g, '').trim(),
      email: angle[2].trim().toLowerCase(),
    };
  }
  return { name: '', email: raw.toLowerCase() };
}

function isUnverifiedSenderError(errText = '') {
  return /not verified|MessageRejected|Email address is not verified|identities failed the check|554/i.test(String(errText));
}

async function findVerifiedSesFallbackSender(config, currentFromHeader) {
  if (!hasAwsSesApiCredentials(config)) return null;
  const listed = await listAwsSesIdentities(config).catch(() => ({ ok: false, identities: [] }));
  if (!listed.ok || !Array.isArray(listed.identities) || !listed.identities.length) return null;
  const { name, email: currentEmail } = extractAddressAndName(currentFromHeader);
  const currentDomain = currentEmail.includes('@') ? currentEmail.split('@')[1] : '';
  const verifiedList = listed.identities.filter(item => item.verified && item.name);
  if (!verifiedList.length) return null;

  // Check if current email or domain is already verified
  const alreadyVerified = verifiedList.some(item => {
    const idName = String(item.name).toLowerCase();
    return idName === currentEmail || (item.type === 'DOMAIN' && currentDomain && idName === currentDomain);
  });
  if (alreadyVerified) return null;

  const verifiedEmailIdentity = verifiedList.find(item => item.type === 'EMAIL_ADDRESS' || String(item.name).includes('@'));
  const verifiedDomainIdentity = verifiedList.find(item => item.type === 'DOMAIN' && !String(item.name).includes('@'));
  const fallbackEmail = verifiedDomainIdentity
    ? `noreply@${String(verifiedDomainIdentity.name).toLowerCase()}`
    : verifiedEmailIdentity
      ? String(verifiedEmailIdentity.name).toLowerCase()
      : '';
  if (!fallbackEmail) return null;
  return resolveFromHeader({ fromName: name || 'UpKlick', fromEmail: fallbackEmail });
}

async function sendViaSesV2Api(config, message, fromOverride) {
  if (!hasAwsSesApiCredentials(config)) {
    return { success: false, simulated: true, error: 'Amazon SES API credentials are not configured.' };
  }
  const toList = (Array.isArray(message.to) ? message.to : String(message.to || '').split(','))
    .map(item => String(item).trim())
    .filter(Boolean);
  if (!toList.length) {
    return { success: false, error: 'Recipient email address is required.' };
  }
  const fromHeader = fromOverride || resolveFromHeader({ ...message, emailFrom: config.emailFrom });
  const bodyObj = {
    FromEmailAddress: fromHeader,
    Destination: { ToAddresses: toList },
    ...(message.replyTo ? { ReplyToAddresses: [String(message.replyTo).trim()] } : {}),
    Content: {
      Simple: {
        Subject: { Data: String(message.subject || ''), Charset: 'UTF-8' },
        Body: {
          ...(message.html ? { Html: { Data: String(message.html), Charset: 'UTF-8' } } : {}),
          ...(message.text ? { Text: { Data: String(message.text), Charset: 'UTF-8' } } : {}),
        },
      },
    },
    ...(Array.isArray(message.tags) && message.tags.length
      ? {
          EmailTags: message.tags
            .filter(tag => tag?.name && tag?.value)
            .map(tag => ({
              Name: String(tag.name).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64),
              Value: String(tag.value).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64),
            })),
        }
      : {}),
  };
  const res = await callAwsSesV2({
    method: 'POST',
    path: '/v2/email/outbound-emails',
    bodyObj,
    credentials: config,
  });
  if (res.ok) {
    return { success: true, data: { messageId: res.data?.MessageId || '' } };
  }
  return { success: false, error: res.error || 'AWS SES v2 outbound send failed.' };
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
  const primaryFrom = resolveFromHeader({ ...message, emailFrom: config?.emailFrom });

  if (!transport) {
    if (!factory && hasAwsSesApiCredentials(config)) {
      const apiRes = await sendViaSesV2Api(config, message, primaryFrom);
      if (apiRes.success) return apiRes;
      if (isUnverifiedSenderError(apiRes.error)) {
        const verifiedFrom = await findVerifiedSesFallbackSender(config, primaryFrom);
        if (verifiedFrom) {
          const retryRes = await sendViaSesV2Api(config, message, verifiedFrom);
          if (retryRes.success) return retryRes;
        }
      }
      return apiRes;
    }
    return { success: false, simulated: true, error: 'SMTP credentials are not configured.' };
  }

  const recipients = Array.isArray(message.to) ? message.to.join(', ') : message.to;
  const buildMail = fromValue => {
    const mail = {
      from: fromValue,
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
    return mail;
  };

  try {
    const info = await transport.sendMail(buildMail(primaryFrom));
    return { success: true, data: { messageId: info.messageId || '' } };
  } catch (error) {
    const smtpErr = error?.message || String(error);
    if (!factory && hasAwsSesApiCredentials(config)) {
      if (isUnverifiedSenderError(smtpErr)) {
        const verifiedFrom = await findVerifiedSesFallbackSender(config, primaryFrom);
        if (verifiedFrom) {
          try {
            const retryInfo = await transport.sendMail(buildMail(verifiedFrom));
            return { success: true, data: { messageId: retryInfo.messageId || '' } };
          } catch {
            const retryApi = await sendViaSesV2Api(config, message, verifiedFrom);
            if (retryApi.success) return retryApi;
          }
        }
      }
      const apiFallback = await sendViaSesV2Api(config, message, primaryFrom);
      if (apiFallback.success) return apiFallback;
    }
    return { success: false, error: smtpErr };
  }
}
