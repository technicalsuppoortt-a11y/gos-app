import { useEffect, useRef, useState } from 'react';
import type { Visitor } from './liveApi';

/**
 * The booking page also stands inside a call page, in a frame of the same site. The two pages tell each other a few
 * things here: who the visitor is, so nobody types their name twice, and how far they are.
 */
export type BookingStep = 'choosing' | 'form' | 'booked' | 'cancelled';
export type BookingNews = { step: BookingStep; /** When the booked time starts. */ start?: string };
const VISITOR = 'gos.live.booking.visitor', SOURCE = 'gos-booking';

export const bookingFrameUrl = (slug: string, bookingId?: string) => `/book/${encodeURIComponent(slug)}?${new URLSearchParams({ in: 'call', ...(bookingId ? { bookingId } : {}) })}`;

// ── The call page ─────────────────────────────────────────────────────

const heldVisitor = (): Visitor => { try { return JSON.parse(sessionStorage.getItem(VISITOR) ?? '{}') as Visitor; } catch { return {}; } };
/** What the visitor told us stays in the memory of this tab, and never stands in an address. The frame reads it there. */
export function handVisitor({ name, phone, email }: Visitor) {
  const told = Object.fromEntries(Object.entries({ name, phone, email }).filter(([, value]) => value?.trim()));
  if (Object.keys(told).length) try { sessionStorage.setItem(VISITOR, JSON.stringify({ ...heldVisitor(), ...told })); } catch { /* Then they type it themselves. */ }
}
export function useBookingNews(frame: React.RefObject<HTMLIFrameElement | null>, onNews: (news: BookingNews) => void) {
  const told = useRef(onNews);
  useEffect(() => { told.current = onNews; });
  useEffect(() => {
    const hear = (event: MessageEvent) => {
      const news = event.data as BookingNews & { source?: string };
      if (event.origin === window.location.origin && event.source === frame.current?.contentWindow && news?.source === SOURCE) told.current({ step: news.step, start: news.start });
    };
    window.addEventListener('message', hear);
    return () => window.removeEventListener('message', hear);
  }, [frame]);
}

// ── The booking page ──────────────────────────────────────────────────

/** Whether this booking page stands inside a call page of this site. */
export function standsInCall() {
  try { return window.parent !== window && window.parent.location.origin === window.location.origin && new URLSearchParams(window.location.search).get('in') === 'call'; } catch { return false; }
}
/** What the visitor already told on the call, for the questions this booking page asks. */
export function answersFromCall(questions: { id: string }[]): Record<string, string> {
  if (!standsInCall()) return {};
  const { name = '', email = '', phone = '' } = heldVisitor(), [first, ...rest] = name.trim().split(/\s+/);
  const known: Record<string, string> = { name: name.trim(), firstName: first ?? '', lastName: rest.join(' '), email, whatsapp: phone };
  return Object.fromEntries(Object.entries(known).filter(([id, value]) => value && (id === 'email' || questions.some(question => question.id === id))));
}
/** Tells the call page how far they are. Returns whether there is a call page around this one. */
export function useTellCall({ step, start }: BookingNews): boolean {
  const [inside] = useState(standsInCall);
  useEffect(() => { if (inside) window.parent.postMessage({ source: SOURCE, step, start }, window.location.origin); }, [inside, step, start]);
  return inside;
}
