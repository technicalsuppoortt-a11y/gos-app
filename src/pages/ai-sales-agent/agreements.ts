/** Agreements: what the account writes, what the customer signs, and what each side may ask the server. */
import { callBackend } from '../../backend/firebase';
import type { Language } from '../../store/slices/uiSlice';
import { askDesk, type DeskSettings, type FolderItem } from './desk';

export type AgreementStatus = 'sent' | 'signed' | 'withdrawn' | 'canceled' | 'expired';
export type Agreement = {
  id: string; title: string; terms: string; price: string; seller: string; consumer: boolean; withdrawDays: number;
  name: string; status: AgreementStatus; createdAt: number; expiresAt: number;
  signedName?: string; signedAt?: number; withdrawnAt?: number; /** The last day to withdraw, as 2027-01-07. */ lastDay?: string; email?: string;
};
/** The customer's own view. `path` opens it again later, and `mail` says whether it can be sent by email. */
export type OwnAgreement = Agreement & { canWithdraw: boolean; mail: boolean; path: string; copied?: boolean; brand: { name: string; logoUrl: string; color: string; language: Language } };
/** What the customer holds: the key from their link, or the call they are on. */
export type AgreementAccess = { key: string } | { id: string; deskId: string; callId: string; guest: string };

const ask = (access: AgreementAccess, act: string, language: string, data: object = {}) => callBackend<OwnAgreement>('publicSalesCall', { operation: 'agreement', act, language, ...access, ...data });
export const readAgreement = (access: AgreementAccess, language: string) => ask(access, 'read', language);
export const signAgreement = (access: AgreementAccess, language: string, name: string, email: string) => ask(access, 'sign', language, { name, email, agreed: true });
export const mailAgreement = (access: AgreementAccess, language: string, email: string) => ask(access, 'mail', language, { email });
export const withdrawAgreement = (access: AgreementAccess, language: string, email: string) => ask(access, 'withdraw', language, { email });

export const teamAgreement = (id: string) => askDesk<Agreement & { rep: string }>('agreement', { id });
export const sendAgreement = (callId: string, item: FolderItem, name: string, price: string) => askDesk<{ id: string; title: string; price: string }>('sendAgreement', { callId, itemId: item.id, name, price });

/** The parts of the text that are filled in for each customer. */
export const BLANKS = ['name', 'price', 'date', 'company'] as const;
/** The date is written the way the text itself is, whatever language the account's pages are in. */
const languageOf = (terms: string, language: string) => (/[\u0600-\u06ff]/.test(terms) ? 'ar' : language === 'ar' ? 'en' : language);
const locale = (language: string) => (language === 'ar' ? 'ar-EG-u-nu-latn' : language === 'en' ? 'en-GB' : language);
/** How an agreement from the folder will look, with an example customer. The server fills in the real one the same way. */
export function exampleFrom(item: FolderItem, desk: DeskSettings, name: string): Agreement {
  const now = Date.now(), seller = item.seller ?? '';
  const values = { name, price: item.price ?? '', company: seller.split('\n')[0].trim(), date: new Date(now).toLocaleDateString(locale(languageOf(item.terms ?? '', desk.language)), { day: 'numeric', month: 'long', year: 'numeric' }) };
  return {
    id: '', title: item.title, price: item.price ?? '', seller, consumer: Boolean(item.consumer), withdrawDays: item.withdrawDays ?? 14, name, status: 'sent', createdAt: now, expiresAt: now,
    terms: (item.terms ?? '').replace(/\{(name|price|date|company)\}/g, (_, key: keyof typeof values) => values[key]),
  };
}
