import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const FALLBACK_UNSUBSCRIBE_SECRET = 'gos-email-unsubscribe';

export function signUnsubscribeToken(payload, secret = FALLBACK_UNSUBSCRIBE_SECRET) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function readUnsubscribeToken(token, secret = FALLBACK_UNSUBSCRIBE_SECRET) {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig) return null;
  const expected = createHmac('sha256', secret).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload?.tenantId || !payload?.email) return null;
    if (payload.exp && Date.now() > Number(payload.exp)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function newUnsubscribeSecret() {
  return randomBytes(24).toString('hex');
}
