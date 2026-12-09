import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import type { RootState } from '../store';
import { db, functions, callBackend, backendError } from './firebase';
import i18n from '../i18n/i18n';
import type { PurchasableTemplate, TemplatePricing } from './templatePricing';

export type TemplateOrder = TemplatePricing & { id: string; templateId: string; templateName: string; source: string; buyerId: string; buyerEmail: string; providerId: string; status: 'pending' | 'approved' | 'rejected' | 'refunded'; reference: string; paymentMethod: string; paymentType?: string; paymentProvider?: string; receiptUrl?: string; createdAt: string; note?: string; buyerNote?: string };
export function templateOrderFor(orders: TemplateOrder[], template: PurchasableTemplate) {
  const source = template.previewSource || 'catalog';
  return orders.find(order => order.templateId === template.id && order.source === source &&
    (source !== 'catalog' || order.providerId === (template.pricingProviderId || 'platform')));
}
export type TemplateAccess = TemplatePricing & { providerId: string; orderId: string; unlocked: boolean; status?: string; paymentType?: string; paymentProvider?: string; attempt?: number };
export class TemplateServiceConnectionError extends Error {
  constructor() {
    const language = i18n.resolvedLanguage || i18n.language || 'en';
    super(language.startsWith('ar') ? 'تعذر تأكيد الحفظ. تحقق من الاتصال أو تواصل مع دعم المنصة.' : language.startsWith('nl') ? 'Opslaan kon niet worden bevestigd. Controleer uw verbinding of neem contact op met platformondersteuning.' : language.startsWith('de') ? 'Das Speichern konnte nicht bestätigt werden. Prüfen Sie Ihre Verbindung oder kontaktieren Sie den Plattform-Support.' : 'Could not confirm the save. Check your connection or contact platform support.');
    this.name = 'TemplateServiceConnectionError';
  }
}
const connectionCooldown = new WeakMap<typeof functions, number>();
export async function templateOrders<T = TemplateAccess>(operation: string, data: Record<string, unknown>, transport = functions): Promise<T> {
  if (Date.now() < (connectionCooldown.get(transport) || 0)) throw new TemplateServiceConnectionError();
  try {
    return await callBackend<T>('templateOrders', { ...data, operation }, 30000, transport);
  } catch (cause) {
    const code = String((cause as { code?: string })?.code || '');
    const message = cause instanceof Error ? cause.message : '';
    const endpointMissing = code === 'functions/not-found' && /^(?:not[ _-]?found|404)$/i.test(message.trim());
    const transportInternal = code === 'functions/internal' && /^internal$/i.test(message.trim());
    if (['functions/unavailable', 'functions/deadline-exceeded'].includes(code) || endpointMissing || transportInternal || cause instanceof TypeError) {
      connectionCooldown.set(transport, Date.now() + 15000);
      throw new TemplateServiceConnectionError();
    }
    throw cause;
  }
}
type OrderState = { key: string; orders: TemplateOrder[]; loading: boolean; error: string };
const orderListeners = new Map<string, { listeners: Set<(state: OrderState) => void>; latest?: OrderState; stop: () => void; cleanup?: ReturnType<typeof setTimeout> }>();
function subscribeOrders(key: string, provider: boolean, scope: string, listener: (state: OrderState) => void) {
  let entry = orderListeners.get(key);
  if (!entry) {
    entry = { listeners: new Set(), stop: () => {} };
    orderListeners.set(key, entry);
    const shared = entry;
    const publish = (state: OrderState) => { shared.latest = state; shared.listeners.forEach(notify => notify(state)); };
    shared.stop = onSnapshot(query(collection(db, 'templateOrders'), where(provider ? 'providerId' : 'buyerId', '==', scope)), snapshot => publish({ key, orders: snapshot.docs.map(item => ({ ...item.data(), id: item.id }) as TemplateOrder), loading: false, error: '' }), error => publish({ key, orders: [], loading: false, error: backendError(error) }));
  }
  if (entry.cleanup) clearTimeout(entry.cleanup);
  entry.listeners.add(listener);
  if (entry.latest) listener(entry.latest);
  const shared = entry;
  return () => {
    shared.listeners.delete(listener);
    if (!shared.listeners.size) shared.cleanup = setTimeout(() => { shared.stop(); orderListeners.delete(key); }, 750);
  };
}
export function useTemplateOrders(provider = false) {
  const { uid, role } = useSelector((s: RootState) => ({ uid: s.auth.user?.id || '', role: s.auth.role }), (a, b) => a.uid === b.uid && a.role === b.role);
  const scope = provider ? role === 'ADMIN' ? uid : 'platform' : uid;
  const key = `${uid}:${provider}:${scope}`;
  const [state, setState] = useState({ key: '', orders: [] as TemplateOrder[], loading: true, error: '' });
  useEffect(() => {
    if (!uid) return;
    return subscribeOrders(key, provider, scope, setState);
  }, [uid, scope, key, provider]);
  return state.key === key ? state : { orders: [], loading: !!uid, error: '' };
}

export type TemplateUsageEvent = { templateId: string; source: string; providerId: string; createdAt: string };
export function useTemplateUsageEvents(enabled: boolean) {
  const uid = useSelector((s: RootState) => s.auth.user?.id || ''), role = useSelector((s: RootState) => s.auth.role);
  const providerId = role === 'ADMIN' ? uid : 'platform', key = `${uid}:${providerId}:${enabled}`;
  const [state, setState] = useState({ key: '', events: [] as TemplateUsageEvent[], error: '' });
  useEffect(() => {
    if (!enabled || !uid) return;
    return onSnapshot(query(collection(db, 'templateUsageEvents'), where('providerId', '==', providerId)), snapshot => setState({ key, events: snapshot.docs.map(item => item.data() as TemplateUsageEvent), error: '' }), cause => setState({ key, events: [], error: backendError(cause) }));
  }, [enabled, uid, providerId, key]);
  return state.key === key ? state : { events: [], error: '' };
}
