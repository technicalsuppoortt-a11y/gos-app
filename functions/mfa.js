import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { onCall, HttpsError } from 'firebase-functions/v2/https';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const BACKUP_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TOTP_ISSUER = 'UpKlick';
const TOTP_PERIOD_SECONDS = 30;
const TOTP_DIGITS = 6;

function encodeBase32(buffer) {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(secret) {
  const clean = String(secret || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (let i = 0; i < clean.length; i += 1) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function computeTotp(secretBase32, counter) {
  const key = decodeBase32(secretBase32);
  if (!key.length) return '';
  const buf = Buffer.alloc(8);
  let value = BigInt(counter);
  for (let i = 7; i >= 0; i -= 1) {
    buf[i] = Number(value & 0xffn);
    value >>= 8n;
  }
  const hmac = createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  const mod = 10 ** TOTP_DIGITS;
  return String(binary % mod).padStart(TOTP_DIGITS, '0');
}

function safeCodeEquals(a, b) {
  const ba = Buffer.from(String(a || ''));
  const bb = Buffer.from(String(b || ''));
  if (ba.length !== bb.length || ba.length === 0) return false;
  return timingSafeEqual(ba, bb);
}

function verifyTotpCode(secretBase32, rawCode) {
  const code = String(rawCode || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(code) || !secretBase32) return false;
  const nowStep = Math.floor(Date.now() / 1000 / TOTP_PERIOD_SECONDS);
  for (const offset of [-1, 0, 1]) {
    if (safeCodeEquals(computeTotp(secretBase32, nowStep + offset), code)) {
      return true;
    }
  }
  return false;
}

function normalizeBackupCode(rawCode) {
  return String(rawCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function hashBackupCode(rawCode) {
  return createHash('sha256').update(`upklick-mfa:${normalizeBackupCode(rawCode)}`).digest('hex');
}

function generateBackupCodes(count = 8) {
  const codes = [];
  for (let i = 0; i < count; i += 1) {
    const bytes = randomBytes(8);
    let chars = '';
    for (let j = 0; j < 8; j += 1) {
      chars += BACKUP_ALPHABET[bytes[j] % BACKUP_ALPHABET.length];
    }
    codes.push(`${chars.slice(0, 4)}-${chars.slice(4, 8)}`);
  }
  return codes;
}

function buildOtpauthUri(secret, accountName) {
  const label = encodeURIComponent(`${TOTP_ISSUER}:${accountName}`);
  const params = new URLSearchParams({
    secret,
    issuer: TOTP_ISSUER,
    algorithm: 'SHA1',
    digits: String(TOTP_DIGITS),
    period: String(TOTP_PERIOD_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

export function createMfaService({ db }) {
  return onCall({ cors: true, invoker: 'public' }, async request => {
    const uid = request.auth?.uid;
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in to manage two-factor authentication.');

    const data = request.data || {};
    const operation = String(data.operation || '').trim();
    const secretRef = db.doc(`userMfaSecrets/${uid}`);
    const userRef = db.doc(`users/${uid}`);
    const now = new Date().toISOString();

    if (operation === 'status') {
      const snap = await secretRef.get();
      const doc = snap.exists ? snap.data() || {} : {};
      const enabled = Boolean(doc.enabled && doc.secret);
      const backupCodesRemaining = Array.isArray(doc.backupCodeHashes) ? doc.backupCodeHashes.length : 0;
      return {
        enabled,
        backupCodesRemaining,
        enrolledAt: enabled ? doc.enrolledAt || null : null,
      };
    }

    if (operation === 'beginEnrollment') {
      const secret = encodeBase32(randomBytes(20));
      const userSnap = await userRef.get().catch(() => null);
      const profile = userSnap?.exists ? userSnap.data() || {} : {};
      const accountName = String(
        request.auth?.token?.email || profile.email || profile.name || uid,
      ).trim();
      await secretRef.set(
        {
          pendingSecret: secret,
          pendingCreatedAt: now,
          updatedAt: now,
        },
        { merge: true },
      );
      return {
        secret,
        otpauthUri: buildOtpauthUri(secret, accountName),
        issuer: TOTP_ISSUER,
        accountName,
      };
    }

    if (operation === 'confirmEnrollment') {
      const code = String(data.code || '').trim();
      const snap = await secretRef.get();
      const doc = snap.exists ? snap.data() || {} : {};
      const pendingSecret = String(doc.pendingSecret || '');
      if (!pendingSecret) {
        throw new HttpsError('failed-precondition', 'Start two-factor setup again before verifying.');
      }
      if (!verifyTotpCode(pendingSecret, code)) {
        throw new HttpsError('invalid-argument', 'The 6-digit verification code is incorrect. Check your authenticator app time and try again.');
      }
      const backupCodes = generateBackupCodes(8);
      const backupCodeHashes = backupCodes.map(hashBackupCode);
      await secretRef.set({
        enabled: true,
        secret: pendingSecret,
        backupCodeHashes,
        enrolledAt: now,
        updatedAt: now,
      });
      await userRef.set({ mfa: true, mfaUpdatedAt: now }, { merge: true });
      return {
        enabled: true,
        backupCodes,
        backupCodesRemaining: backupCodeHashes.length,
        enrolledAt: now,
      };
    }

    if (operation === 'disable') {
      const code = String(data.code || '').trim();
      const snap = await secretRef.get();
      const doc = snap.exists ? snap.data() || {} : {};
      if (!doc.enabled || !doc.secret) {
        await userRef.set({ mfa: false, mfaUpdatedAt: now }, { merge: true });
        return { enabled: false };
      }
      const totpValid = verifyTotpCode(String(doc.secret), code);
      const candidateHash = normalizeBackupCode(code).length >= 6 ? hashBackupCode(code) : '';
      const storedHashes = Array.isArray(doc.backupCodeHashes) ? doc.backupCodeHashes : [];
      const backupMatch = candidateHash
        ? storedHashes.some(h => safeCodeEquals(h, candidateHash))
        : false;
      if (!totpValid && !backupMatch) {
        throw new HttpsError('invalid-argument', 'Enter a valid 6-digit authenticator code or backup code to disable 2FA.');
      }
      await secretRef.delete();
      await userRef.set({ mfa: false, mfaUpdatedAt: now }, { merge: true });
      return { enabled: false };
    }

    if (operation === 'verifyChallenge') {
      const code = String(data.code || '').trim();
      if (!code) throw new HttpsError('invalid-argument', 'Enter your 6-digit authenticator code or backup code.');
      return db.runTransaction(async tx => {
        const snap = await tx.get(secretRef);
        const doc = snap.exists ? snap.data() || {} : {};
        if (!doc.enabled || !doc.secret) {
          return { verified: true, usedBackupCode: false, backupCodesRemaining: 0 };
        }
        if (verifyTotpCode(String(doc.secret), code)) {
          const remaining = Array.isArray(doc.backupCodeHashes) ? doc.backupCodeHashes.length : 0;
          return { verified: true, usedBackupCode: false, backupCodesRemaining: remaining };
        }
        const candidateHash = normalizeBackupCode(code).length >= 6 ? hashBackupCode(code) : '';
        const storedHashes = Array.isArray(doc.backupCodeHashes) ? doc.backupCodeHashes : [];
        const matchIndex = candidateHash
          ? storedHashes.findIndex(h => safeCodeEquals(h, candidateHash))
          : -1;
        if (matchIndex === -1) {
          throw new HttpsError('permission-denied', 'Invalid authenticator or backup code. Please try again.');
        }
        const nextHashes = storedHashes.filter((_, idx) => idx !== matchIndex);
        tx.update(secretRef, { backupCodeHashes: nextHashes, updatedAt: now });
        return { verified: true, usedBackupCode: true, backupCodesRemaining: nextHashes.length };
      });
    }

    throw new HttpsError('invalid-argument', 'Unsupported MFA operation.');
  });
}
