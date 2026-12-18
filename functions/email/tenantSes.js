import { contactFirstName, contactLastName } from './locale-copy.js';
import { createHash, createHmac } from 'node:crypto';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DOMAIN_RE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i;

export function isValidEmailAddress(email) {
  return EMAIL_RE.test(String(email || '').trim());
}

export function cleanDomain(input) {
  return String(input || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .split('/')[0]
    .split(':')[0];
}

export function isValidDomainName(domain) {
  return DOMAIN_RE.test(cleanDomain(domain));
}

export function hasAwsSesApiCredentials(credentials = {}) {
  return Boolean(credentials.awsAccessKeyId && credentials.awsSecretAccessKey);
}

export function mergeSpf(existingSpf, sesSpf = 'v=spf1 include:amazonses.com ~all') {
  const current = String(existingSpf || '').trim();
  if (!current) return sesSpf;
  if (current.toLowerCase().includes('amazonses.com')) return current;
  if (/\s(~all|-all|\?all|\+all)\s*$/i.test(current)) {
    return current.replace(/\s(~all|-all|\?all|\+all)\s*$/i, ' include:amazonses.com $1');
  }
  return `${current} include:amazonses.com`;
}

export function buildRequiredDnsRecords(domain, dkimTokens = []) {
  const clean = cleanDomain(domain);
  const tokens = Array.isArray(dkimTokens) ? dkimTokens.filter(Boolean) : [];
  const records = tokens.map((token, idx) => ({
    id: `dkim_${idx + 1}`,
    type: 'CNAME',
    host: `${token}._domainkey`,
    fullHost: `${token}._domainkey.${clean}`,
    value: `${token}.dkim.amazonses.com`,
    purpose: `AWS SES DKIM Signature #${idx + 1}`,
    ttl: '1799',
  }));
  records.push({
    id: 'spf',
    type: 'TXT',
    host: '@',
    fullHost: clean,
    value: 'v=spf1 include:amazonses.com ~all',
    purpose: 'AWS SES SPF Authorization',
    ttl: '1799',
  });
  return records;
}

async function accurateUtcDate(host, fetchImpl) {
  try {
    const res = await fetchImpl(`https://${host}`, { method: 'HEAD' });
    const serverDate = res.headers?.get?.('date');
    if (serverDate) {
      const parsed = new Date(serverDate);
      if (!Number.isNaN(parsed.getTime())) return parsed;
    }
  } catch {
    /* use the local clock */
  }
  return new Date();
}

export async function callAwsSesV2({ method = 'GET', path, bodyObj = null, credentials, fetchImpl = fetch }) {
  const accessKeyId = String(credentials?.awsAccessKeyId || '').trim();
  const secretAccessKey = String(credentials?.awsSecretAccessKey || '').trim();
  if (!accessKeyId || !secretAccessKey) {
    return { configured: false, ok: false, error: 'Amazon SES API credentials are not configured.' };
  }
  const region = String(credentials.awsRegion || 'eu-north-1').trim();
  const host = `email.${region}.amazonaws.com`;
  const endpoint = `https://${host}${path}`;
  const body = bodyObj ? JSON.stringify(bodyObj) : '';
  const now = await accurateUtcDate(host, fetchImpl);
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = createHash('sha256').update(body, 'utf8').digest('hex');
  const canonicalHeaders = `content-type:application/json\nhost:${host}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = 'content-type;host;x-amz-date';
  const canonicalRequest = [method, path, '', canonicalHeaders, signedHeaders, payloadHash].join('\n');
  const credentialScope = `${dateStamp}/${region}/ses/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    createHash('sha256').update(canonicalRequest, 'utf8').digest('hex'),
  ].join('\n');
  const sign = (key, msg) => createHmac('sha256', key).update(msg, 'utf8').digest();
  const signature = createHmac('sha256', sign(sign(sign(sign(`AWS4${secretAccessKey}`, dateStamp), region), 'ses'), 'aws4_request'))
    .update(stringToSign, 'utf8')
    .digest('hex');
  try {
    const res = await fetchImpl(endpoint, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-Amz-Date': amzDate,
        Authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
      },
      ...(body ? { body } : {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        configured: true,
        ok: false,
        status: res.status,
        data,
        error: data?.message || data?.Message || `AWS SES API error (${res.status})`,
      };
    }
    return { configured: true, ok: true, status: res.status, data };
  } catch (error) {
    return { configured: true, ok: false, error: error.message };
  }
}

export async function listAwsSesIdentities(credentials, fetchImpl = fetch) {
  const res = await callAwsSesV2({ method: 'GET', path: '/v2/email/identities', credentials, fetchImpl });
  if (!res.configured || !res.ok) return { ok: false, identities: [], error: res.error || null };
  const rawList = Array.isArray(res.data?.EmailIdentities) ? res.data.EmailIdentities : [];
  return {
    ok: true,
    identities: rawList.map(item => ({
      name: item.IdentityName || '',
      type: item.IdentityType || (String(item.IdentityName || '').includes('@') ? 'EMAIL_ADDRESS' : 'DOMAIN'),
      sendingEnabled: Boolean(item.SendingEnabled),
      status: item.VerificationStatus || 'PENDING',
      verified: item.VerificationStatus === 'SUCCESS' || item.SendingEnabled === true,
    })),
  };
}

export async function ensureAndVerifyTenantEmailAddress(rawEmail, credentials, fetchImpl = fetch) {
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!isValidEmailAddress(email)) throw new Error('Enter a valid email address.');
  const getRes = await callAwsSesV2({
    method: 'GET',
    path: `/v2/email/identities/${encodeURIComponent(email)}`,
    credentials,
    fetchImpl,
  });
  if (!getRes.configured) throw new Error('Amazon SES API credentials are required before a sender address can be verified.');
  if (getRes.ok && getRes.data) {
    const verified = getRes.data.VerifiedForSendingStatus === true;
    if (!verified) {
      await callAwsSesV2({ method: 'DELETE', path: `/v2/email/identities/${encodeURIComponent(email)}`, credentials, fetchImpl });
      await callAwsSesV2({ method: 'POST', path: '/v2/email/identities', bodyObj: { EmailIdentity: email }, credentials, fetchImpl });
    }
    return { email, emailVerified: verified, verificationEmailSent: !verified };
  }
  if (getRes.status === 404) {
    const createRes = await callAwsSesV2({
      method: 'POST',
      path: '/v2/email/identities',
      bodyObj: { EmailIdentity: email },
      credentials,
      fetchImpl,
    });
    if (!createRes.ok) throw new Error(createRes.error || 'Failed to register the email identity in Amazon SES.');
    return { email, emailVerified: false, verificationEmailSent: true };
  }
  throw new Error(getRes.error || 'Failed to check the email identity in Amazon SES.');
}

async function checkDnsRecord(record, fetchImpl) {
  try {
    const url = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(record.fullHost)}&type=${encodeURIComponent(record.type)}`;
    const res = await fetchImpl(url, { headers: { Accept: 'application/dns-json' } });
    const data = await res.json().catch(() => ({}));
    const answers = Array.isArray(data?.Answer) ? data.Answer : [];
    const verified = answers.some(answer => {
      const value = String(answer.data || '').replace(/^"|"$/g, '').replace(/\.$/, '').trim().toLowerCase();
      const expected = record.value.replace(/\.$/, '').trim().toLowerCase();
      if (record.id === 'spf') return value.includes('amazonses.com');
      return value === expected || value.includes(expected);
    });
    return { ...record, verified };
  } catch {
    return { ...record, verified: false };
  }
}

export async function ensureAndVerifyTenantDomain(rawDomain, credentials, fetchImpl = fetch) {
  const domain = cleanDomain(rawDomain);
  if (!isValidDomainName(domain)) throw new Error('Enter a valid domain name.');
  const getRes = await callAwsSesV2({
    method: 'GET',
    path: `/v2/email/identities/${encodeURIComponent(domain)}`,
    credentials,
    fetchImpl,
  });
  if (!getRes.configured) throw new Error('Amazon SES API credentials are required before a domain can be verified.');

  let dkimTokens = [];
  let sesVerified = false;
  let dkimStatus = 'PENDING';
  if (getRes.ok && getRes.data) {
    const tokens = getRes.data?.DkimAttributes?.Tokens;
    if (Array.isArray(tokens)) dkimTokens = tokens.filter(Boolean);
    dkimStatus = getRes.data?.DkimAttributes?.Status || 'PENDING';
    sesVerified = getRes.data?.VerifiedForSendingStatus === true || dkimStatus === 'SUCCESS';
  } else if (getRes.status === 404) {
    const createRes = await callAwsSesV2({
      method: 'POST',
      path: '/v2/email/identities',
      bodyObj: { EmailIdentity: domain },
      credentials,
      fetchImpl,
    });
    if (!createRes.ok) throw new Error(createRes.error || 'Failed to create the domain identity in Amazon SES.');
    if (Array.isArray(createRes.data?.DkimAttributes?.Tokens)) dkimTokens = createRes.data.DkimAttributes.Tokens.filter(Boolean);
    dkimStatus = createRes.data?.DkimAttributes?.Status || 'PENDING';
  } else {
    throw new Error(getRes.error || 'Failed to query the Amazon SES domain identity.');
  }

  const records = await Promise.all(buildRequiredDnsRecords(domain, dkimTokens).map(record => checkDnsRecord(record, fetchImpl)));
  return { domain, dkimTokens, dkimStatus, domainVerified: sesVerified, sesIdentityVerified: sesVerified, records };
}

export function normalizeEmailProviderSettings(raw = {}, userFallback = {}) {
  const senderName = String(
    raw.senderName || userFallback.businessName || userFallback.displayName || userFallback.name || 'My Brand'
  ).trim().slice(0, 80);
  const replyCandidate = raw.replyToEmail || userFallback.email || '';
  const mode = raw.mode === 'email_identity' ? 'email_identity' : 'custom_domain';
  const customDomain = cleanDomain(raw.customDomain || '');
  const customFromLocal = String(raw.customFromLocal || 'hello').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '') || 'hello';
  const verifiedSenderEmail = String(raw.verifiedSenderEmail || replyCandidate || '').trim().toLowerCase();
  const customFromEmail = mode === 'email_identity'
    ? verifiedSenderEmail
    : customDomain
      ? `${customFromLocal}@${customDomain}`
      : verifiedSenderEmail;
  return {
    enabled: raw.enabled !== false,
    mode,
    senderName: senderName || 'My Brand',
    replyToEmail: isValidEmailAddress(replyCandidate) ? String(replyCandidate).trim() : '',
    verifiedSenderEmail: isValidEmailAddress(verifiedSenderEmail) ? verifiedSenderEmail : '',
    emailIdentityVerified: Boolean(raw.emailIdentityVerified),
    customDomain,
    customFromLocal,
    customFromEmail: isValidEmailAddress(customFromEmail) ? customFromEmail : '',
    brandLogoUrl: String(raw.brandLogoUrl || '').trim().slice(0, 500),
    footerText: String(raw.footerText || '').trim().slice(0, 240),
    locale: ['nl', 'en', 'ar', 'de'].includes(raw.locale) ? raw.locale : '',
    domainVerified: Boolean(raw.domainVerified),
    sesIdentityVerified: Boolean(raw.sesIdentityVerified),
    dkimTokens: Array.isArray(raw.dkimTokens) ? raw.dkimTokens.map(token => String(token)).slice(0, 6) : [],
    records: Array.isArray(raw.records) ? raw.records.slice(0, 12) : [],
    updatedAt: raw.updatedAt || new Date().toISOString(),
  };
}

export function resolveTenantSenderIdentity(settings = {}, overrides = {}) {
  const fromName = String(overrides.fromName || settings.senderName || 'My Brand').trim();
  const fromEmail = String(
    overrides.fromEmail || settings.customFromEmail || settings.verifiedSenderEmail || settings.replyToEmail || ''
  ).trim().toLowerCase();
  const replyTo = String(overrides.replyTo || settings.replyToEmail || fromEmail).trim();
  return {
    fromName,
    fromEmail,
    replyTo: isValidEmailAddress(replyTo) ? replyTo : undefined,
    brandName: fromName,
    brandLogoUrl: settings.brandLogoUrl || undefined,
    // Empty means the email template adds a footer in the recipient's language.
    footerText: settings.footerText || '',
    mode: settings.mode || 'custom_domain',
    displayFrom: fromEmail ? `"${fromName}" <${fromEmail}>` : fromName,
    verified: settings.mode === 'email_identity' ? Boolean(settings.emailIdentityVerified) : Boolean(settings.domainVerified || settings.sesIdentityVerified),
  };
}

export function sanitizeCampaignHtml(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/\son\w+\s*=\s*(['"]).*?\1/gi, '')
    .replace(/javascript:/gi, '');
}

export function personalizeRecipientText(template, recipient = {}, senderIdentity = {}, appUrl = 'https://app.upklick.net') {
  // Never fall back to the email prefix ("qa@..." became "Beste QA"). Unknown names become empty
  // and the "Beste ," / "Hi ," leftovers are cleaned below.
  const name = String(recipient.name || '').includes('@') ? '' : String(recipient.name || '').trim();
  const firstName = contactFirstName(recipient);
  const lastName = contactLastName(recipient);
  return String(template || '')
    .replaceAll('{{name}}', name)
    .replaceAll('{{first_name}}', firstName)
    .replaceAll('{{firstName}}', firstName)
    .replaceAll('{{last_name}}', lastName)
    .replace(/\b(Beste|Hallo|Hoi)\s+([,!])/g, 'Hallo$2')
    .replace(/\b(Hi|Hello|Dear|Hey)\s+([,!])/g, 'Hello$2')
    .replaceAll('{{email}}', recipient.email || '')
    .replaceAll('{{phone}}', recipient.phone || '')
    .replaceAll('{{company}}', recipient.company || senderIdentity.brandName || '')
    .replaceAll('{{dashboard_url}}', appUrl);
}

export function stripHtmlTags(html) {
  return String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}
