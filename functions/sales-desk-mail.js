/** The emails of the AI Sales Agent: how they look, and how they leave. */
import { createHash } from 'node:crypto';
import { logger } from 'firebase-functions';
import { deliverMessage } from './delivery.js';

const MAIL_WAIT_MS = 10_000;
const hash = value => createHash('sha256').update(value).digest('hex');
const escape = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Web addresses inside a text can be pressed. Everything else in it stays plain text. */
const withLinks = value => escape(value).replace(/https:\/\/[^\s<]+[^\s<.,;:!?)]/g, address => `<a href="${address}" style="color:#6D28D9">${address}</a>`);

/** The same email as plain text and as a page. A part is a text, a link, a button, a title or a line. */
export function letter(language, parts) {
  const html = parts.map(part => (part.line ? '<hr style="border:0;border-top:1px solid #EBE9F5;margin:24px 0">'
    : part.button ? `<p style="margin:0 0 18px"><a href="${escape(part.link)}" style="display:inline-block;padding:13px 22px;border-radius:12px;background:${part.quiet ? '#F1EDFE' : '#6D28D9'};color:${part.quiet ? '#4C1D95' : '#FFFFFF'};font-weight:700;text-decoration:none">${escape(part.button)}</a></p>`
    : part.link ? `<p style="margin:0 0 14px"><a href="${escape(part.link)}" style="color:#6D28D9;font-weight:700;word-break:break-all">${escape(part.link)}</a></p>`
    : part.title ? `<h2 style="margin:0 0 14px;font-size:20px">${escape(part.title)}</h2>`
    : `<p style="margin:0 0 14px${part.small ? ';font-size:13px;color:#55536F' : ''}">${withLinks(part.text).replace(/\n/g, '<br>')}</p>`)).join('');
  return {
    text: parts.map(part => (part.line ? '--------' : part.button ? `${part.button}: ${part.link}` : part.link ?? part.title ?? part.text)).join('\n\n'),
    html: `<div lang="${language}" dir="${language === 'ar' ? 'rtl' : 'ltr'}" style="max-width:640px;margin:0 auto;padding:24px;font:15px/1.6 Arial,sans-serif;color:#0E1033;text-align:${language === 'ar' ? 'right' : 'left'}">${html}</div>`,
  };
}

/** Sends through the platform's own mail service. Undefined when the platform or the account has no sender yet. */
export async function mailerFor(db, tenantId, mail) {
  if (!mail?.key) return undefined;
  const own = (await db.doc(`tenants/${tenantId}/integrations/email`).get()).data() ?? {};
  const from = [own.from, own.verifiedSender, own.fromEmail, mail.sender].find(value => typeof value === 'string' && value.trim());
  if (!from) return undefined;
  const send = (url, options) => fetch(url, { ...options, signal: AbortSignal.timeout(MAIL_WAIT_MS) });
  /** `id` names this one email, so a second try can never arrive twice. */
  return async (to, message, id) => {
    try { await deliverMessage({ channel: 'email', deliveryId: hash(id), ...message }, { email: to }, { from }, { resendApiKey: mail.key }, send); return true; }
    catch (error) { logger.error('AI Sales Agent could not send an email.', { tenantId, problem: error.message }); return false; }
  };
}
