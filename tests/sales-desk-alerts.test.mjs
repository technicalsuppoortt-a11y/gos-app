// The locked message of an alert, against the worked example that the standard itself prints (RFC 8291, appendix A).
import assert from 'node:assert/strict';
import { createDecipheriv, createECDH, hkdfSync } from 'node:crypto';
import test from 'node:test';
import { seal } from '../functions/sales-desk-alerts.js';
const bytes = value => Buffer.from(value, 'base64url');

test('A message is locked exactly as in the example of the standard', () => {
  const sealed = seal('When I grow up, I want to be a watermelon', { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' }, { own: bytes('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'), salt: bytes('DGv6ra1nlYgDCS1FRnbzlw') });
  assert.equal(sealed.toString('base64url'), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});
test('Every message has its own lock, and only the right browser opens it', () => {
  const browser = createECDH('prime256v1'); browser.generateKeys();
  const auth = Buffer.alloc(16, 7), keys = { p256dh: browser.getPublicKey('base64url'), auth: auth.toString('base64url') };
  const open = sealed => {
    const salt = sealed.subarray(0, 16), theirs = sealed.subarray(21, 86), body = sealed.subarray(86);
    const first = hkdfSync('sha256', browser.computeSecret(theirs), auth, Buffer.concat([Buffer.from('WebPush: info\0'), browser.getPublicKey(), theirs]), 32);
    const cipher = createDecipheriv('aes-128-gcm', Buffer.from(hkdfSync('sha256', first, salt, 'Content-Encoding: aes128gcm\0', 16)), Buffer.from(hkdfSync('sha256', first, salt, 'Content-Encoding: nonce\0', 12)));
    cipher.setAuthTag(body.subarray(-16));
    return Buffer.concat([cipher.update(body.subarray(0, -16)), cipher.final()]).subarray(0, -1).toString();
  };
  const first = seal('مكالمة واردة', keys), second = seal('مكالمة واردة', keys);
  assert.notDeepEqual(first, second); assert.equal(open(first), 'مكالمة واردة'); assert.equal(open(second), 'مكالمة واردة');
});
