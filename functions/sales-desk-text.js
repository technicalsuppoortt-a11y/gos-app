/** The two checks that every part of the AI Sales Agent uses. */
import { HttpsError } from 'firebase-functions/v2/https';

/** Every refusal carries a short reason, so the page can explain it in the person's own language. */
export const refuse = (code, reason, message) => new HttpsError(code, message, { reason });

export function text(value, max, reason) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string' || value.length > max) throw refuse('invalid-argument', reason, `Check the ${reason} field.`);
  return value.trim();
}
