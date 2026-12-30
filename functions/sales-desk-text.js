/** The checks that every part of the AI Sales Agent uses. */
import { HttpsError } from 'firebase-functions/v2/https';

/** Every refusal carries a short reason, so the page can explain it in the person's own language. */
export const refuse = (code, reason, message) => new HttpsError(code, message, { reason });

export function text(value, max, reason) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string' || value.length > max) throw refuse('invalid-argument', reason, `Check the ${reason} field.`);
  return value.trim();
}

/** A full address that starts with https, or nothing. */
export function webAddress(value, reason) {
  const clean = text(value, 2000, reason);
  if (!clean) return '';
  let url;
  try { url = new URL(clean); } catch { throw refuse('invalid-argument', reason, 'Enter a full address that starts with https.'); }
  if (url.protocol !== 'https:' || url.username || url.password) throw refuse('invalid-argument', reason, 'Enter a full address that starts with https.');
  return url.href;
}

/** A ready template leaves "[✎ price]" where the account's own words belong. Until they are filled in, nobody can show the item. The pages have the same rule (desk.ts). */
const isOpen = value => Boolean(value?.includes('[✎'));
export const isFinished = item => ![item.title, item.body, item.price, item.button, ...(item.lines ?? []).flatMap(line => [line.label, line.value])].some(isOpen);
/** The same for what the account tells its assistant: a line or an answer that is still open is left out, because the assistant would read it aloud. */
export function finishedAgent(agent) {
  const lines = value => value.split('\n').filter(line => !isOpen(line)).join('\n').trim();
  return { ...agent, business: lines(agent.business), policies: lines(agent.policies), rules: lines(agent.rules), opening: isOpen(agent.opening) ? '' : agent.opening, questions: agent.questions.filter(({ q, a }) => !isOpen(q) && !isOpen(a)) };
}

/** Numbers as they are compared: Arabic digits as Latin ones, 1,500 and 1.500 as 1500, and 12,50 as 12.50. The email form has the same rule (format.ts). */
export const numbersIn = value => String(value).replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))).replace(/(\d)[,٬.](?=\d{3}(?!\d))/g, '$1').replace(/(\d)[,٫](?=\d{1,2}(?!\d))/g, '$1.').match(/\d+(?:\.\d+)?/g) ?? [];

const NUMBER = /[\d٠-٩]+(?:[.,٬٫][\d٠-٩]+)*/g, LINK = /https:\/\/[^\s<>"']+/g;
const latin = value => value.replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))).replace(/٬/g, ',').replace(/٫/g, '.');
/**
 * A translated chat message with every number the way it was typed. Empty when a number or a link was lost, changed or
 * added: then the reader only gets the original, because a wrong price is worse than no translation.
 * The page has the same rule for the browser's own translations (chatTranslation.ts).
 */
export function keepNumbers(original, translated, to) {
  if (!translated) return '';
  const same = (one, other) => one.length === other.length && [...one].sort().join(' ') === [...other].sort().join(' ');
  if (!same(original.match(LINK) ?? [], translated.match(LINK) ?? [])) return '';
  const typed = original.match(NUMBER) ?? [], value = number => numbersIn(number).join(' ');
  if (!same(typed.map(value), (translated.match(NUMBER) ?? []).map(value))) return '';
  // "Pounds" would read as British money to a customer in Europe.
  const money = to !== 'ar' && /جنيه|ج\.م/.test(original) && !/سترلين/.test(original) ? translated.replace(/(?:\bEgypti(?:an|sche)\s+|\bägyptische[ns]?\s+)?\b(?:pounds?|ponden|pond|pfund)\b/gi, 'EGP') : translated;
  const left = [...typed];
  return money.replace(NUMBER, number => { const at = left.findIndex(row => value(row) === value(number)); return at < 0 ? number : to === 'ar' ? left.splice(at, 1)[0] : latin(left.splice(at, 1)[0]); });
}
