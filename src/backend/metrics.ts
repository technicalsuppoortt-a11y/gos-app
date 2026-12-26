import { useCallback, useMemo } from 'react';
import { useSelector } from 'react-redux';
import { useCurrency } from '../context/CurrencyContext';
import { useEntities } from './workspace';
import { countActiveBookings, mergeUniqueActiveLeads } from './workspaceCounts';
import { safeDate } from '../utils/safeDate';
import type { RootState } from '../store';
import type { CanonicalLead } from '../store/slices/crmSlice';
import type { Appointment, BookingPage } from '../pages/booking/model';
import type { Product } from '../pages/commerce/model';
import type { Conversation } from '../pages/inbox/inboxData';
export type BusinessEvent = { id: string; type: string; createdAt: string; resource?: string; resourceId?: string; amount?: number; currency?: string; source?: string; productId?: string; actorId?: string; leadId?: string; device?: string; step?: string; pageId?: string };
export type VerifiedTransaction = { id: string; status: string; amount: number | string; currency?: string; createdAt?: string; date?: string; productId?: string; productName?: string; customerName?: string; customerEmail?: string; method?: string };
export const eventLabel = (type: string) => ({ 'workspace.updated': 'Changes saved', 'booking.saved': 'Booking saved', 'booking.cancelled': 'Booking cancelled', 'copilot.responded': 'Assistant response received', 'copilot.draft_created': 'Assistant draft created', 'settings.updated': 'Settings updated' }[type] ?? type.replaceAll('.', ' ').replaceAll('_', ' '));
export function resourceLabel(key = '') { return /product|commerce/.test(key) ? 'Products & payments' : /booking|calendar/.test(key) ? 'Booking & calendar' : /followup|workflow/.test(key) ? 'AI Follow-Up' : /inbox|conversation/.test(key) ? 'Inbox' : /crm|lead/.test(key) ? 'CRM & leads' : /asset|domain/.test(key) ? 'Funnels & websites' : /settings/.test(key) ? 'Settings' : 'Workspace'; }
export function parseTimestampMs(val: unknown): number {
  return safeDate(val)?.getTime() ?? 0;
}

export function toIsoDateString(val: unknown): string {
  const ms = parseTimestampMs(val);
  return ms > 0 ? new Date(ms).toISOString() : new Date().toISOString();
}

export interface MetricsFilter {
  days?: number;
  startDate?: string;
  endDate?: string;
  channel?: string;
  /** Leave automatic save records out of event lists and daily counts. */
  excludeSaves?: boolean;
}

function matchesMetricChannel(channelFilter: string, ch?: string): boolean {
  if (!channelFilter) return true;
  const raw = (ch ?? '').toLowerCase();
  if (channelFilter === 'webchat') return raw === 'webchat' || raw === 'website' || raw === 'chat' || raw === 'web';
  return raw.includes(channelFilter);
}

export function useBusinessMetrics(filter: number | MetricsFilter = 30) {
  const { currency: activeCurrency, formatPrice, formatCompactPrice } = useCurrency();
  const rawLeads = useEntities<CanonicalLead>('leads');
  const crmLeads = useSelector((s: RootState) => s.crm.leads);
  const leads = useMemo(
    () => mergeUniqueActiveLeads(rawLeads, crmLeads),
    [rawLeads, crmLeads],
  );
  const bookings = useEntities<Appointment>('bookings');
  const activeBookingsCount = useMemo(() => countActiveBookings(bookings), [bookings]);
  const calendars = useEntities<BookingPage>('calendars');
  const products = useEntities<Product>('products');
  const conversations = useEntities<Conversation>('conversations');
  const events = useEntities<BusinessEvent>('events');
  const transactions = useEntities<VerifiedTransaction>('transactions');

  const opts: MetricsFilter = typeof filter === 'number' ? { days: filter } : filter;
  const daysOpt = opts.days ?? 30;
  const startDateOpt = opts.startDate ?? '';
  const endDateOpt = opts.endDate ?? '';
  const channelFilter = opts.channel && opts.channel !== 'all' ? opts.channel.toLowerCase() : '';
  const excludeSaves = Boolean(opts.excludeSaves);

  const windowBounds = useMemo(() => {
    const now = new Date();
    let startMs: number;
    let endMs: number;
    let totalDays: number;

    if (startDateOpt && endDateOpt) {
      const s = new Date(startDateOpt + 'T00:00:00');
      const e = new Date(endDateOpt + 'T23:59:59.999');
      startMs = Number.isNaN(s.getTime()) ? Date.now() - 30 * 86400000 : s.getTime();
      endMs = Number.isNaN(e.getTime()) ? Date.now() : e.getTime();
      if (startMs > endMs) [startMs, endMs] = [endMs, startMs];
      totalDays = Math.max(1, Math.min(366, Math.round((endMs - startMs) / 86400000)));
    } else {
      totalDays = Math.max(1, daysOpt);
      endMs = now.getTime();
      startMs = endMs - totalDays * 86400000;
    }

    const endDateObj = new Date(endMs);
    const slots = Array.from({ length: totalDays }, (_, index) => {
      const date = new Date(endDateObj);
      date.setDate(endDateObj.getDate() - totalDays + index + 1);
      return {
        date: date.toISOString().slice(0, 10),
        label: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      };
    });

    return { startMs, endMs, totalDays, slots };
  }, [daysOpt, startDateOpt, endDateOpt]);

  const filteredConversations = useMemo(
    () => (channelFilter ? conversations.filter(c => matchesMetricChannel(channelFilter, c.channel || c.source)) : conversations),
    [conversations, channelFilter],
  );

  const eventsResult = useMemo(() => {
    const eventsByDay = new Map<string, number>();
    const recentEvents = events.filter(event => {
      const ms = parseTimestampMs(event.createdAt);
      if (ms < windowBounds.startMs || ms > windowBounds.endMs) return false;
      if (channelFilter && !matchesMetricChannel(channelFilter, event.source || event.resource)) return false;
      if (excludeSaves && event.type === 'workspace.updated') return false;
      const dayKey = new Date(ms).toISOString().slice(0, 10);
      eventsByDay.set(dayKey, (eventsByDay.get(dayKey) ?? 0) + 1);
      return true;
    });
    return { recentEvents, eventsByDay };
  }, [events, windowBounds, channelFilter, excludeSaves]);

  const revenueResult = useMemo(() => {
    const paid = transactions.filter(transaction => {
      const ms = parseTimestampMs(transaction.createdAt ?? transaction.date);
      return ['Paid', 'Completed', 'PAID'].includes(transaction.status) && ms >= windowBounds.startMs && ms <= windowBounds.endMs;
    });
    // Never aggregate different currencies into a single revenue figure.
    const currencies = [...new Set(paid.map(transaction => transaction.currency).filter(Boolean))];
    const currency = currencies[0] || activeCurrency || 'USD';
    const revenueByDay = new Map<string, number>();
    let revenue = 0;
    const fallbackDayKey = new Date(windowBounds.endMs).toISOString().slice(0, 10);
    for (const transaction of paid) {
      if (transaction.currency !== currency) continue;
      const amt = typeof transaction.amount === 'number' ? transaction.amount : 0;
      revenue += amt;
      const ms = parseTimestampMs(transaction.createdAt ?? transaction.date);
      const dayKey = ms > 0 ? new Date(ms).toISOString().slice(0, 10) : fallbackDayKey;
      revenueByDay.set(dayKey, (revenueByDay.get(dayKey) ?? 0) + amt);
    }
    return { paid, currencies, currency, revenue, revenueByDay };
  }, [transactions, windowBounds, activeCurrency]);

  const daily = useMemo(
    () =>
      windowBounds.slots.map(slot => ({
        date: slot.date,
        label: slot.label,
        revenue: revenueResult.revenueByDay.get(slot.date) ?? 0,
        events: eventsResult.eventsByDay.get(slot.date) ?? 0,
      })),
    [windowBounds.slots, revenueResult.revenueByDay, eventsResult.eventsByDay],
  );

  const dailyRevenue = useMemo(
    () =>
      windowBounds.slots.map(slot => ({
        date: slot.date,
        label: slot.label,
        revenue: revenueResult.revenueByDay.get(slot.date) ?? 0,
      })),
    [windowBounds.slots, revenueResult.revenueByDay],
  );

  const customers = useMemo(
    () => leads.filter(lead => ['ACTIVE_CUSTOMER', 'CUSTOMER', 'PAYMENT_COMPLETED'].includes(lead.stage)).length,
    [leads],
  );

  const money = useCallback(
    (amount: number) => formatPrice(amount, revenueResult.currency),
    [formatPrice, revenueResult.currency],
  );

  const compactMoney = useCallback(
    (amount: number) => formatCompactPrice(amount, revenueResult.currency),
    [formatCompactPrice, revenueResult.currency],
  );

  // Stable identity: dashboard cards consume slices independently, so splitting memos avoids
  // recomputing revenue/products/events whenever an unrelated collection updates.
  return useMemo(() => ({
    leads,
    bookings,
    activeBookingsCount,
    calendars,
    products,
    conversations: filteredConversations,
    allConversations: conversations,
    events: eventsResult.recentEvents,
    paid: revenueResult.paid,
    revenue: revenueResult.revenue,
    currency: revenueResult.currency,
    currencies: revenueResult.currencies,
    money,
    compactMoney,
    daily,
    dailyRevenue,
    totalDays: windowBounds.totalDays,
    customers,
  }), [
    leads,
    bookings,
    activeBookingsCount,
    calendars,
    products,
    filteredConversations,
    conversations,
    eventsResult.recentEvents,
    revenueResult.paid,
    revenueResult.revenue,
    revenueResult.currency,
    revenueResult.currencies,
    money,
    compactMoney,
    daily,
    dailyRevenue,
    windowBounds.totalDays,
    customers,
  ]);
}

