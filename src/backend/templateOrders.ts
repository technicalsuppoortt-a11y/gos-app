import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import type { RootState } from '../store';
import { db, callBackend, backendError } from './firebase';
import type { TemplatePricing } from './templatePricing';

export type TemplateOrder = TemplatePricing & { id: string; templateId: string; templateName: string; source: string; buyerId: string; buyerEmail: string; providerId: string; status: 'pending' | 'approved' | 'rejected' | 'refunded'; reference: string; paymentMethod: string; paymentType?: string; paymentProvider?: string; receiptUrl?: string; createdAt: string; note?: string };
export type TemplateAccess = TemplatePricing & { providerId: string; orderId: string; unlocked: boolean; status?: string; paymentType?: string; paymentProvider?: string; attempt?: number };
export function templateOrders<T = TemplateAccess>(operation: string, data: Record<string, unknown>) { return callBackend<T>('templateOrders', { ...data, operation }); }
export function useTemplateOrders(provider = false) {
  const { uid, role } = useSelector((s: RootState) => ({ uid: s.auth.user?.id || '', role: s.auth.role }), (a, b) => a.uid === b.uid && a.role === b.role);
  const scope = provider ? role === 'ADMIN' ? uid : 'platform' : uid;
  const key = `${uid}:${provider}:${scope}`;
  const [state, setState] = useState({ key: '', orders: [] as TemplateOrder[], loading: true, error: '' });
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(query(collection(db, 'templateOrders'), where(provider ? 'providerId' : 'buyerId', '==', scope)), snapshot => setState({ key, orders: snapshot.docs.map(item => ({ ...item.data(), id: item.id }) as TemplateOrder), loading: false, error: '' }), error => setState({ key, orders: [], loading: false, error: backendError(error) }));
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
