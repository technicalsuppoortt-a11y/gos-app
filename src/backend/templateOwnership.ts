import { useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, deleteDoc, doc, getDoc, onSnapshot, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import type { QuerySnapshot, DocumentSnapshot } from 'firebase/firestore';
import { primaryAuth, primaryDb, primaryFunctions, backendError } from './firebase';
import { templateOrders, TemplateServiceConnectionError } from './templateOrders';
import { decodeFirestoreValue, encodeFirestoreValue } from './firestoreCodec';
import { store, type RootState } from '../store';
import type { TemplatePricing } from './templatePricing';
import { isPlatformTeamRole } from '../router/platformAccess';
import { MASTER_TEMPLATES } from '../pages/system-template-data';
import { templateArabicDesign, templateArabicMetadata, type ManagedTemplate } from '../pages/admin/managed-template';
import { initializeTemplateAsset } from '../pages/system-template-assets';
import { validateSystemTemplate } from '../pages/system-template-validation';

/**
 * Template ownership:
 * - `templateCatalog`            super admin "My templates" = every admin's read-only "General templates".
 * - `adminTemplates/{id}`        an admin's own "My templates" (ownerUid), shown only to that admin's users;
 *                                the super admin sees all of them read-only as "Client templates".
 * - `adminTemplateSettings/{uid}` the general templates an admin hid from their own users.
 */
export type OwnedTemplate = ManagedTemplate & { ownerUid?: string; ownerName?: string; ownerEmail?: string };
export type TemplateLibraryScope = 'system' | 'general' | 'mine' | 'client';

const decode = (item: { id: string; data: () => Record<string, unknown> }) => ({ ...decodeFirestoreValue(item.data()), id: item.id }) as OwnedTemplate;

// Share identical library listeners during overlapping mounts and short route transitions.
const libraryListeners = new Map<string, { listeners: Set<{ next: (value: unknown) => void; error: (cause: unknown) => void }>; stop: () => void; value?: unknown; cause?: unknown; timer?: ReturnType<typeof setTimeout> }>();
function shareLibraryListener<T>(key: string, start: (next: (value: T) => void, error: (cause: unknown) => void) => () => void, next: (value: T) => void, error: (cause: unknown) => void) {
  let entry = libraryListeners.get(key);
  if (!entry) {
    entry = { listeners: new Set(), stop: () => {} };
    libraryListeners.set(key, entry);
    const current = entry;
    current.stop = start(value => { current.value = value; current.cause = undefined; current.listeners.forEach(listener => listener.next(value)); }, cause => { current.cause = cause; current.listeners.forEach(listener => listener.error(cause)); });
  }
  clearTimeout(entry.timer);
  const listener = { next: (value: unknown) => next(value as T), error };
  entry.listeners.add(listener);
  if (entry.value !== undefined) next(entry.value as T);
  if (entry.cause !== undefined) error(entry.cause);
  const current = entry;
  return () => { current.listeners.delete(listener); if (!current.listeners.size) current.timer = setTimeout(() => { current.stop(); if (libraryListeners.get(key) === current) libraryListeners.delete(key); }, 750); };
}

export function useManagedTemplatePreview(templateId: string, source: string | null) {
  const { user, impersonation } = useSelector((state: RootState) => state.auth);
  const uid = user?.id;
  const collection = source === 'admin' ? 'adminTemplates' : 'templateCatalog';
  const validId = !!templateId && !templateId.includes('/') && (!source || source === 'admin' || source === 'catalog');
  const key = JSON.stringify([uid, !!impersonation, collection, templateId]);
  const [result, setResult] = useState<{ key: string; template?: ManagedTemplate; error: string }>();
  useEffect(() => {
    if (!validId || !uid || impersonation) return;
    let stop: (() => void) | undefined;
    const stopAuth = onAuthStateChanged(primaryAuth, account => {
      stop?.();
      setResult(undefined);
      if (account?.uid !== uid) return;
      stop = onSnapshot(doc(primaryDb, collection, templateId), { includeMetadataChanges: true }, snapshot => {
        if (snapshot.metadata.fromCache) return;
        setResult({ key, template: snapshot.exists() ? decode(snapshot) : undefined, error: '' });
      }, cause => setResult({ key, error: backendError(cause) }));
    });
    return () => { stopAuth(); stop?.(); };
  }, [key, validId, uid, impersonation, collection, templateId]);
  const current = validId && result?.key === key ? result : undefined;
  return { key, template: current?.template, loading: validId && !!uid && !impersonation && !current, error: current?.error };
}

/** Live templates and the admin's hidden list for one admin/super-admin library tab. */
export function useTemplateLibrary(scope: TemplateLibraryScope | null) {
  const [pricingState, setPricingState] = useState<{ key: string; values: Record<string, import('./templatePricing').TemplatePricing> }>({ key: '', values: {} });
  const uid = useSelector((s: RootState) => s.auth.user?.id) || '';
  const role = useSelector((s: RootState) => s.auth.role);
  const [state, setState] = useState<{ key: string; templates: OwnedTemplate[]; hidden: string[]; loading: boolean; error: string }>({ key: '', templates: [], hidden: [], loading: true, error: '' });
  const key = `${scope}:${uid}`;
  useEffect(() => {
    setState({ key, templates: [], hidden: [], loading: true, error: '' });
    if (!uid || !scope) { setState({ key, templates: [], hidden: [], loading: false, error: '' }); return; }
    const fail = (cause: unknown) => {
      if (isPlatformTeamRole(role) && role !== 'SUPER_ADMIN') {
        const fallbackTemplates = scope === 'system' || scope === 'general'
          ? (MASTER_TEMPLATES.map(item => initializeTemplateAsset({ ...item, active: true, status: 'Published' })) as OwnedTemplate[])
          : [];
        setState(s => ({ ...s, templates: s.templates.length ? s.templates : fallbackTemplates, loading: false, error: '' }));
        return;
      }
      setState(s => ({ ...s, loading: false, error: backendError(cause) }));
    };
    const source = scope === 'mine' ? query(collection(primaryDb, 'adminTemplates'), where('ownerUid', '==', uid))
      : scope === 'client' ? collection(primaryDb, 'adminTemplates') : collection(primaryDb, 'templateCatalog');
    const stops = [shareLibraryListener<QuerySnapshot>(`${uid}:${role}:${scope}:catalog`, (next, error) => onSnapshot(source, next, error), snapshot => setState(s => ({ ...s, key, templates: snapshot.docs.map(decode), loading: false, error: '' })), fail)];
    if (scope === 'general') stops.push(shareLibraryListener<DocumentSnapshot>(`${uid}:${role}:settings`, (next, error) => onSnapshot(doc(primaryDb, 'adminTemplateSettings', uid), next, error), snapshot => { setState(s => ({ ...s, hidden: (snapshot.data()?.hiddenGeneral as string[] | undefined) ?? [] })); setPricingState({ key, values: snapshot.data()?.pricing || {} }); }, fail));
    return () => stops.forEach(stop => stop());
  }, [key, role, uid, scope]);
  const pricedTemplates = useMemo(() => state.templates.map(template => ({ ...template, ...(scope === 'general' && pricingState.key === key ? pricingState.values[template.id] : {}) })), [state.templates, scope, pricingState, key]);
  return state.key === key ? { ...state, templates: pricedTemplates } : { templates: [] as OwnedTemplate[], hidden: [] as string[], loading: true, error: '' };
}

function prepare(template: ManagedTemplate) {
  const value = initializeTemplateAsset(template);
  const errors = validateSystemTemplate(value);
  if (errors.length) throw new Error(errors.join(' '));
  if (!value.name.trim() || !value.content || !Array.isArray(value.content.steps)) throw new Error('Template name and valid content are required.');
  const active = value.active !== false && (!value.status || value.status === 'Published');
  return { ...encodeFirestoreValue(value), source: 'official', updated: new Date().toISOString(), active, status: active ? 'Published' : 'Draft', updatedAt: serverTimestamp(), updatedBy: primaryAuth.currentUser!.uid };
}

/** Saves a template into the signed-in admin's own library. */
export async function saveAdminTemplate(template: ManagedTemplate) {
  const account = primaryAuth.currentUser;
  if (!account) throw new Error('Sign in to manage templates.');
  const { ownerUid: _owner, ownerName: _name, ownerEmail: _email, ...rest } = template as OwnedTemplate;
  await setDoc(doc(primaryDb, 'adminTemplates', template.id), { ...prepare(rest), ownerUid: account.uid, ownerName: account.displayName || '', ownerEmail: account.email || '' });
}
export async function deleteAdminTemplate(id: string) { await deleteDoc(doc(primaryDb, 'adminTemplates', id)); }

/** Shared catalog prices are overrides for this admin; never save the catalog document. */
export async function saveGeneralTemplatePricing(templateId: string, value: TemplatePricing) {
  const session = store.getState().auth;
  if (session.role !== 'ADMIN' || session.impersonation || !primaryAuth.currentUser || primaryAuth.currentUser.uid !== session.user?.id) throw new Error('Administrator access is required.');
  if (!/^[\w-]{1,180}$/.test(templateId) || !['free', 'paid'].includes(value.pricingType || '') || !['USD', 'EUR', 'GBP', 'EGP', 'SAR', 'AED'].includes(value.currency || '') || !Number.isFinite(value.price) || value.price! < (value.pricingType === 'paid' ? 0.01 : 0) || value.price! > 1000000) throw new Error('Invalid template price or currency.');
  const pricing = { pricingType: value.pricingType, price: value.pricingType === 'paid' ? Math.round(value.price! * 100) / 100 : 0, currency: value.currency };
  try {
    await setDoc(doc(primaryDb, 'adminTemplateSettings', session.user.id), { pricing: { [templateId]: pricing }, pricingTemplateId: templateId, updatedAt: serverTimestamp() }, { merge: true });
  } catch (cause) {
    if ((cause as { code?: string })?.code !== 'permission-denied') throw cause;
    // Older deployed rules may disallow pricing while allowing the existing server handler.
    // The handler derives the admin UID from authenticated identity, never from this payload.
    const confirmed = await templateOrders<TemplatePricing & { adminId?: string }>('pricing', { templateId, source: 'catalog', ...pricing }, primaryFunctions);
    if (!confirmed || confirmed.pricingType !== pricing.pricingType || confirmed.price !== pricing.price || confirmed.currency !== pricing.currency || confirmed.adminId && confirmed.adminId !== session.user.id) throw new TemplateServiceConnectionError();
  }
  return pricing;
}

/** Shows or hides one general template for the signed-in admin's users only. */
export async function setGeneralTemplateHidden(templateId: string, hidden: boolean) {
  const account = primaryAuth.currentUser;
  if (!account) throw new Error('Sign in to manage templates.');
  // Plain read-modify-write (the demo build's Firestore stand-in has no arrayUnion/arrayRemove).
  const target = doc(primaryDb, 'adminTemplateSettings', account.uid);
  const current = ((await getDoc(target)).data()?.hiddenGeneral as string[] | undefined) ?? [];
  const hiddenGeneral = hidden ? [...new Set([...current, templateId])] : current.filter(id => id !== templateId);
  await setDoc(target, { hiddenGeneral, updatedAt: serverTimestamp() }, { merge: true });
}

/** Copies a general template into the admin's library as an editable draft. */
export async function duplicateToMyTemplates(template: ManagedTemplate) {
  const { id: _id, ...copy } = structuredClone(template) as OwnedTemplate;
  delete copy.ownerUid; delete copy.ownerName; delete copy.ownerEmail;
  const id = crypto.randomUUID();
  const arabic = templateArabicMetadata(template);
  await saveAdminTemplate({ ...copy, ...arabic, id, name: `${template.name} (copy)`.slice(0, 180), title_en: `${template.title_en || template.name} (copy)`.slice(0, 180), title_ar: arabic.title_ar ? `${arabic.title_ar} (نسخة)`.slice(0, 180) : undefined, builder_document_ar: templateArabicDesign(template), active: false, status: 'Draft', popularity: 0, pageTemplate: copy.pageTemplate ? { ...copy.pageTemplate, id } : undefined } as ManagedTemplate);
  return id;
}
