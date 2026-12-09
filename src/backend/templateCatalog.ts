import { useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { db, backendError } from './firebase';
import type { ManagedTemplate } from '../pages/admin/managed-template';
import type { RootState } from '../store';
import { showToast } from '../utils/toast';
import { useUILanguage } from '../i18n/display';
import { localizeManagedTemplate, templateIsActive } from '../pages/admin/managed-template';
import { decodeFirestoreValue } from './firestoreCodec';
import {
  businessAssetToManagedTemplate,
  type AdminBusinessAssetRecord,
} from './adminBusinessAssets';
export type TemplateSource = 'catalog' | 'admin' | 'business_asset';
/**
 * Templates a workspace can use: the super admin's general library (minus the ones the user's admin hid)
 * plus the published templates the user's own admin created, plus (for Admin & Agency users only)
 * active exported templates from the admin's `business_assets`.
 */
export function useTemplateCatalogState(language?: string, selection?: { id: string; source: string | null }) {
  const { user, role } = useSelector((s: RootState) => s.auth);
  const uiLanguage = useUILanguage();
  const arabic = (language || uiLanguage).startsWith('ar');
  const uid = user?.id || '';
  const [general, setGeneral] = useState<ManagedTemplate[]>([]);
  const [pricing, setPricing] = useState<Record<string, import('./templatePricing').TemplatePricing>>({});
  const [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [parent, setParent] = useState<string>();
  const [isAgencyAccount, setIsAgencyAccount] = useState(false);
  const [hidden, setHidden] = useState<string[]>([]), [own, setOwn] = useState<ManagedTemplate[]>([]);
  const [exportedBiz, setExportedBiz] = useState<ManagedTemplate[]>([]);
  const [hiddenFor, setHiddenFor] = useState<string>();
  const [ownedFor, setOwnedFor] = useState<string>();
  const [bizFor, setBizFor] = useState<string>();
  const id = selection?.id;
  const source = selection?.source;
  const validSelection = id === undefined || (!!id && !id.includes('/') && (!source || source === 'admin' || source === 'catalog' || source === 'business_asset'));
  useEffect(() => {
    setGeneral([]); setError('');
    const readGeneral = validSelection && source !== 'admin' && source !== 'business_asset';
    setLoading(readGeneral);
    if (!readGeneral) return;
    const fail = (cause: unknown) => { const message = backendError(cause); setGeneral([]); setLoading(false); setError(message); if (!id) showToast.error(message); };
    if (id) return onSnapshot(doc(db, 'templateCatalog', id), { includeMetadataChanges: true }, snapshot => {
      if (snapshot.metadata.fromCache) return;
      const data = snapshot.data();
      setGeneral(data && templateIsActive(data) ? [{ ...decodeFirestoreValue(data), id: snapshot.id }] : []);
      setLoading(false); setError('');
    }, fail);
    return onSnapshot(collection(db, 'templateCatalog'), snapshot => {
      setGeneral(snapshot.docs.filter(item => templateIsActive(item.data())).map(item => ({ ...decodeFirestoreValue(item.data()), id: item.id }) as ManagedTemplate));
      setLoading(false); setError('');
    }, fail);
  }, [id, source, validSelection]);
  useEffect(() => {
    setParent(undefined);
    setIsAgencyAccount(false);
    if (!uid || (role !== 'ADMIN' && role !== 'USER')) { setParent(''); return; }
    if (role === 'ADMIN') { setParent(uid); setIsAgencyAccount(true); return; }
    return onSnapshot(doc(db, 'users', uid), { includeMetadataChanges: !!id }, snapshot => {
      if (id && snapshot.metadata.fromCache) return;
      const d = snapshot.data();
      const agency = d?.accountType === 'agency' || user?.accountType === 'agency';
      setIsAgencyAccount(agency);
      const resolvedParent = String(
        d?.supportParentId ||
          (agency ? d?.billingOwnerId || d?.createdBy || d?.ownerId : '') ||
          '',
      );
      setParent(resolvedParent);
    }, () => setParent(''));
  }, [uid, role, id, user?.accountType]);
  useEffect(() => {
    setHidden([]); setPricing({}); setOwn([]); setExportedBiz([]); setHiddenFor(undefined); setOwnedFor(undefined); setBizFor(undefined);
    if (!parent) return;
    const stops: (() => void)[] = [];
    if (source !== 'admin' && source !== 'business_asset') stops.push(onSnapshot(doc(db, 'adminTemplateSettings', parent), { includeMetadataChanges: !!id }, snapshot => {
      if (id && snapshot.metadata.fromCache) return;
      setHidden((snapshot.data()?.hiddenGeneral as string[] | undefined) ?? []);
      setPricing(snapshot.data()?.pricing || {});
      setHiddenFor(parent);
    }, cause => { setError(backendError(cause)); }));
    if (validSelection && source !== 'catalog' && source !== 'business_asset') {
      stops.push(id ? onSnapshot(doc(db, 'adminTemplates', id), { includeMetadataChanges: true }, snapshot => {
        if (snapshot.metadata.fromCache) return;
        const data = snapshot.data();
        setOwn(data?.ownerUid === parent && templateIsActive(data) ? [{ ...decodeFirestoreValue(data), id: snapshot.id }] : []);
        setOwnedFor(parent);
      }, () => { setOwn([]); setOwnedFor(parent); }) : onSnapshot(query(collection(db, 'adminTemplates'), where('ownerUid', '==', parent)), snapshot => {
        setOwn(snapshot.docs.filter(item => templateIsActive(item.data())).map(item => ({ ...decodeFirestoreValue(item.data()), id: item.id }) as ManagedTemplate));
      }, () => setOwn([])));
    }
    if (validSelection && isAgencyAccount && source !== 'catalog' && source !== 'admin') {
      stops.push(
        id
          ? onSnapshot(
              doc(db, 'workspaces', parent, 'business_assets', id),
              { includeMetadataChanges: true },
              snapshot => {
                if (snapshot.metadata.fromCache) return;
                const data = snapshot.data();
                if (
                  data &&
                  ['website', 'funnel', 'landing', 'form'].includes(String(data.kind)) &&
                  data.status === 'Active'
                ) {
                  const decoded = {
                    ...(decodeFirestoreValue(data) as AdminBusinessAssetRecord),
                    id: snapshot.id,
                  };
                  setExportedBiz([businessAssetToManagedTemplate(decoded, arabic)]);
                } else {
                  setExportedBiz([]);
                }
                setBizFor(parent);
              },
              () => {
                setExportedBiz([]);
                setBizFor(parent);
              },
            )
          : onSnapshot(
              collection(db, 'workspaces', parent, 'business_assets'),
              snapshot => {
                const items = snapshot.docs
                  .map(
                    item =>
                      ({
                        ...(decodeFirestoreValue(item.data()) as AdminBusinessAssetRecord),
                        id: item.id,
                      }) as AdminBusinessAssetRecord,
                  )
                  .filter(
                    rec =>
                      ['website', 'funnel', 'landing', 'form'].includes(rec.kind) &&
                      rec.status === 'Active',
                  )
                  .map(rec => businessAssetToManagedTemplate(rec, arabic));
                setExportedBiz(items);
                setBizFor(parent);
              },
              () => {
                setExportedBiz([]);
                setBizFor(parent);
              },
            ),
      );
    } else {
      setBizFor(parent);
    }
    return () => stops.forEach(stop => stop());
  }, [parent, id, source, validSelection, isAgencyAccount, arabic]);
  const templates = useMemo(() => [
    ...(id && (!parent || bizFor !== parent) ? [] : exportedBiz).map(template => ({ ...localizeManagedTemplate(template, arabic), previewSource: 'business_asset' as const })),
    ...(id && (!parent || ownedFor !== parent) ? [] : own).map(template => ({ ...localizeManagedTemplate(template, arabic), previewSource: 'admin' as const })),
    ...general.filter(template => (id && !parent) || !hidden.includes(template.id)).map(template => ({ ...localizeManagedTemplate(template, arabic), ...pricing[template.id], pricingProviderId: pricing[template.id] ? parent : 'platform', previewSource: 'catalog' as const })),
  ], [exportedBiz, own, general, hidden, pricing, arabic, id, parent, ownedFor, bizFor]);
  const waiting = !!id && validSelection && (parent === undefined || (!!parent &&
    ((source !== 'admin' && source !== 'business_asset' && hiddenFor !== parent) ||
      (source !== 'catalog' && source !== 'business_asset' && ownedFor !== parent) ||
      (isAgencyAccount && source === 'business_asset' && bizFor !== parent))));
  // Do not briefly advertise the base catalog as free while the admin's prices are loading.
  const pricingPending = source !== 'admin' && source !== 'business_asset' &&
    (parent === undefined || !!parent && hiddenFor !== parent);
  return { templates: waiting || pricingPending ? [] : templates, loading: !error && (waiting || pricingPending || loading), error };
}
export function useTemplateCatalog() { return useTemplateCatalogState().templates; }
