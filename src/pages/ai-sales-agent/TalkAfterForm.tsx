import { useEffect, useState, type CSSProperties } from 'react';
import { CalendarDays, MessageCircle, Mic, X } from 'lucide-react';
import { callBackend } from '../../backend/firebase';
import { sessionStorageFallback as sessionStorage } from '../../utils/browserStorage';
import { bookingPageLink, liveCallLink } from './callLink';
import { brandStyle } from './format';
import type { DeskState, PublicDesk } from './liveApi';
import './talk-after-form.css';

/** Its own few words, because published pages are small sites of their own and do not carry the dashboard's texts. */
const WORDS = {
  ar: { title: 'شكرًا لك. هل تريد التحدث معنا الآن؟', free: 'يوجد شخص متاح الآن، وستصله إجاباتك مع المكالمة.', voice: 'تحدث معنا الآن', chat: 'اكتب لنا', book: 'احجز موعدًا', later: 'شكرًا لك. هل تريد اختيار موعد لمكالمتنا؟', close: 'ليس الآن' },
  nl: { title: 'Bedankt. Wil je ons nu spreken?', free: 'Er is nu iemand vrij. Je antwoorden gaan mee.', voice: 'Spreek ons nu', chat: 'Schrijf ons', book: 'Kies een tijd', later: 'Bedankt. Wil je een tijd kiezen om te bellen?', close: 'Niet nu' },
  de: { title: 'Danke. Möchtest du jetzt mit uns sprechen?', free: 'Gerade ist jemand frei. Deine Antworten gehen mit.', voice: 'Jetzt sprechen', chat: 'Schreib uns', book: 'Termin auswählen', later: 'Danke. Möchtest du einen Termin für ein Gespräch auswählen?', close: 'Nicht jetzt' },
  en: { title: 'Thank you. Would you like to talk to us now?', free: 'Someone is free now. Your answers come along.', voice: 'Talk to us now', chat: 'Write to us', book: 'Pick a time', later: 'Thank you. Would you like to pick a time to talk?', close: 'Not now' },
};

/** The form that was just sent. Many forms go on to another page of the site, so it is kept for a few minutes. */
export type SentForm = { leadId: string; assetId: string; at: number };
const SENT = 'gos.live.form', KEEP_MS = 10 * 60_000;
export function keepSentForm(answer: unknown, assetId: string): SentForm | null {
  const leadId = (answer as { leadId?: unknown } | null)?.leadId;
  if (typeof leadId !== 'string' || !/^[a-f0-9]{32}$/.test(leadId)) return null;
  const sent = { leadId, assetId, at: Date.now() };
  sessionStorage.setItem(SENT, JSON.stringify(sent));
  return sent;
}
export function lastSentForm(assetId: string): SentForm | null {
  try {
    const sent = JSON.parse(sessionStorage.getItem(SENT) ?? 'null') as SentForm | null;
    return sent?.assetId === assetId && Date.now() - sent.at < KEEP_MS ? sent : null;
  } catch { return null; }
}

/** Pages on their own domain reach the server by its full address, the way their forms do. */
async function openDesk(tenantId: string, formAddress: string) {
  const data = { operation: 'open', slug: `~${tenantId}` };
  if (!formAddress) return callBackend<{ desk: PublicDesk; state: DeskState }>('publicSalesCall', data);
  const response = await fetch(new URL('/publicSalesCall', formAddress).href, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data }), signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error('This account takes no calls.');
  return ((await response.json()) as { result: { desk: PublicDesk; state: DeskState } }).result;
}

/**
 * After a form was sent: an offer to talk while the person is still there, never a call that starts by itself.
 * Nothing shows when the account did not switch this on, or when nobody is free and there is no calendar.
 */
export function TalkAfterForm({ sent, tenantId, formAddress = '', title, language, onClose }: { sent: SentForm; tenantId: string; formAddress?: string; title: string; language: string; onClose: () => void }) {
  const [answer, setAnswer] = useState<{ desk: PublicDesk; state: DeskState } | null>(null);
  useEffect(() => {
    let current = true;
    openDesk(tenantId, formAddress).then(next => { if (current && next.desk.afterForm) setAnswer(next); }).catch(() => undefined);
    return () => { current = false; };
  }, [tenantId, formAddress]);
  const calendar = answer?.desk.fallbacks.find(row => row.kind === 'booking')?.slug, free = answer?.state === 'free';
  if (!answer || !free && !calendar) return null;

  const words = WORDS[language.slice(0, 2) as keyof typeof WORDS] ?? WORDS.en;
  const call = (join: 'sound' | 'chat') => liveCallLink(`~${tenantId}`, { assetId: sent.assetId, title, form: sent.leadId, join, lang: language.slice(0, 2) });
  // A form can stand in a frame on another page, where a call could not open the microphone.
  const target = window.self === window.top ? undefined : '_blank';
  // Once they chose, the next pages of the site do not ask again.
  const forget = () => sessionStorage.removeItem(SENT);
  return (
    <aside className="talk-after" role="region" aria-label={free ? words.title : words.later} lang={language} style={brandStyle(answer.desk.color) as CSSProperties}>
      <button type="button" className="talk-after-close" aria-label={words.close} onClick={() => { forget(); onClose(); }}><X size={18} /></button>
      <h2>{free ? words.title : words.later}</h2>
      {free && <p><i aria-hidden="true" />{words.free}</p>}
      <div onClick={forget}>
        {free && <a className="talk-after-main" href={call('sound')} target={target} rel="noopener"><Mic size={18} />{words.voice}</a>}
        {free && <a href={call('chat')} target={target} rel="noopener"><MessageCircle size={17} />{words.chat}</a>}
        {calendar && <a className={free ? undefined : 'talk-after-main'} href={bookingPageLink(calendar)} target={target} rel="noopener"><CalendarDays size={17} />{words.book}</a>}
      </div>
    </aside>
  );
}
