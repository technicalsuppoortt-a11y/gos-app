import { stripCalendarAutomation } from './booking-automation.js';
import { encodeFirestoreValue } from './firestore-codec.js';
import { captureForms } from './lead-capture.js';
import { createHash, randomUUID, randomBytes } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { HttpsError } from 'firebase-functions/v2/https';
import { buildPublicationFiles, domainVerification, domainIssueGuidance, hostingSiteId, publicationResourcePaths } from './hosting-client.js';

const validId = value => typeof value === 'string' && /^[\w-]{1,150}$/.test(value);
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const substantiveDocumentDigest = doc => digest({
  name: doc?.funnel?.name || '',
  slug: doc?.settings?.slug || '',
  pages: Array.isArray(doc?.pages)
    ? doc.pages.map(p => ({ id: p?.id || '', name: p?.name || '', path: p?.path || '', sections: p?.sections || [] }))
    : [],
  steps: Array.isArray(doc?.steps)
    ? doc.steps.map(s => ({ id: s?.id || '', pageId: s?.pageId || '', label: s?.label || '', type: s?.type || '' }))
    : [],
});
// Readable public link (QA P9): "my-funnel-1a2b3c4d" instead of a bare UUID. Keep in sync with src/backend/publicSlug.ts.
const publicSlug = (name, assetId) => {
  const base = String(name || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return `${base || 'page'}-${String(assetId).replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toLowerCase()}`;
};
export async function unpublishAssetRequest(request, { workspace, db, hosting }) {
  const { root } = await workspace(request, 'funnels');
  const { assetId } = request.data ?? {};
  if (!validId(assetId)) throw new HttpsError('invalid-argument', 'Choose an existing asset.');
  const ref = root.collection('assets').doc(assetId), stateRef = root.collection('hosting').doc(assetId), lease = randomUUID();
  await db.runTransaction(async tx => {
    const [asset, state] = await Promise.all([tx.get(ref), tx.get(stateRef)]);
    if (!asset.exists) throw new HttpsError('not-found', 'This form is unavailable.');
    if (state.data()?.lease && Date.now() - state.data().startedAt < 300000) throw new HttpsError('aborted', 'Wait for publishing to finish.');
    tx.set(stateRef, { lease, startedAt: Date.now() }, { merge: true });
  });
  try {
    await hosting.deleteSite(hostingSiteId(root.id, assetId));
    await db.runTransaction(async tx => {
      const [asset, state] = await Promise.all([tx.get(ref), tx.get(stateRef)]);
      if (state.data()?.lease !== lease) throw new HttpsError('aborted', 'The publication changed.');
      if (asset.exists) tx.update(ref, { publishedUrl: '', 'document.funnel.status': 'Draft', 'document.pages': asset.data().document.pages.map(p => ({ ...p, status: 'Draft' })) });
      tx.delete(stateRef);
      tx.delete(db.collection('published_sites').doc(assetId));
    });
    return { unpublished: true };
  } catch (error) {
    await db.runTransaction(async tx => { const state = await tx.get(stateRef); if (state.data()?.lease === lease) tx.set(stateRef, { lease: null }, { merge: true }); });
    throw new HttpsError('failed-precondition', error.message || 'Unable to unpublish.');
  }
}
function decode(value) {
  if (Array.isArray(value)) return value.map(decode);
  if (value && typeof value === 'object') {
    if (Object.keys(value).length === 1 && Array.isArray(value.gosNestedArrayV1)) return value.gosNestedArrayV1.map(decode);
    if (Object.keys(value).length === 1 && typeof value.gosNestedArrayV1 === 'string') {
      try { const items = JSON.parse(value.gosNestedArrayV1); if (Array.isArray(items)) return items; } catch { /* Invalid legacy shapes remain invalid. */ }
    }
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, decode(item)]));
  }
  return value;
}

// Bounded in-memory cache of immutable Vite content-hashed runtime assets (`/assets/...`)
// and short-lived published entry/manifest metadata inside warm Cloud Function instances
// so repeated publishes skip redundant HTTP downloads and synchronous gzip/hash work.
const MAX_CACHED_RUNTIME_RESOURCES = 150;
const PUBLISHED_ENTRY_TTL_MS = 60_000;
const immutableRuntimeResourceCache = new Map();
const publishedEntryCache = new Map();

function getCachedImmutableResource(url) {
  const hit = immutableRuntimeResourceCache.get(url);
  if (!hit) return undefined;
  immutableRuntimeResourceCache.delete(url);
  immutableRuntimeResourceCache.set(url, hit);
  return hit;
}

function setCachedImmutableResource(url, entry) {
  if (immutableRuntimeResourceCache.has(url)) immutableRuntimeResourceCache.delete(url);
  immutableRuntimeResourceCache.set(url, entry);
  while (immutableRuntimeResourceCache.size > MAX_CACHED_RUNTIME_RESOURCES) {
    const oldest = immutableRuntimeResourceCache.keys().next().value;
    if (!oldest) break;
    immutableRuntimeResourceCache.delete(oldest);
  }
}

async function fetchPublishedEntry(cleanAppOrigin, fetcher, allowCache) {
  if (allowCache) {
    const hit = publishedEntryCache.get(cleanAppOrigin);
    if (hit && Date.now() - hit.at < PUBLISHED_ENTRY_TTL_MS) {
      return { template: hit.template, manifest: hit.manifest, fromCache: true };
    }
  }
  const [response, manifestResponse] = await Promise.all([
    fetcher(`${cleanAppOrigin}/published.html`, { signal: AbortSignal.timeout(30000) }),
    fetcher(`${cleanAppOrigin}/hosting-manifest.json`, { signal: AbortSignal.timeout(30000) }),
  ]);
  if (!response.ok) throw new Error('Deploy the published-page frontend entry before publishing assets.');
  if (!manifestResponse.ok) throw new Error('Deploy the Hosting runtime manifest before publishing assets.');
  const [template, manifest] = await Promise.all([response.text(), manifestResponse.json()]);
  if (allowCache) {
    publishedEntryCache.set(cleanAppOrigin, { template, manifest, at: Date.now() });
  }
  return { template, manifest, fromCache: false };
}

export async function publishAssetRequest(request, { workspace, db, hosting, appOrigin, projectId = 'gos-app-3c7fb', fetcher = fetch }) {
  const { user, root } = await workspace(request, 'funnels');
  const { assetId } = request.data ?? {};
  if (!validId(assetId)) throw new HttpsError('invalid-argument', 'Choose an existing asset.');
  const ref = root.collection('assets').doc(assetId), stateRef = root.collection('hosting').doc(assetId);
  const lease = randomUUID();
  const { saved, previousHosting } = await db.runTransaction(async tx => {
    const [record, state] = await Promise.all([tx.get(ref), tx.get(stateRef)]);
    if (!record.exists || record.data().archived) throw new HttpsError('not-found', 'This asset is unavailable.');
    if (state.data()?.lease && Date.now() - state.data().startedAt < 300000) throw new HttpsError('aborted', 'Publishing is already in progress.');
    tx.set(stateRef, { lease, startedAt: Date.now() }, { merge: true });
    return { saved: record.data(), previousHosting: state.data() || null };
  });
  try {
    const asset = { ...stripCalendarAutomation(decode(saved)), id: assetId };
    const cleanAppOrigin = new URL(appOrigin).origin;
    const captureToken = randomBytes(32).toString('base64url');
    const analyticsToken = randomBytes(32).toString('base64url');
    const capture = { tenantId: root.id, captureToken, endpoint: `https://us-central1-${projectId}.cloudfunctions.net/captureAssetLead` };
    const useRuntimeCache = fetcher === fetch;

    const assembleFiles = async (allowCachedEntry) => {
      const { template, manifest, fromCache } = await fetchPublishedEntry(cleanAppOrigin, fetcher, allowCachedEntry);
      const files = buildPublicationFiles(asset, template, appOrigin, true, capture);
      const resources = publicationResourcePaths(asset, manifest, template);
      let totalBytes = 0;
      const resourceBatchSize = 16;
      try {
        for (let offset = 0; offset < resources.length; offset += resourceBatchSize) {
          await Promise.all(resources.slice(offset, offset + resourceBatchSize).map(async path => {
            const resourceUrl = new URL(path, appOrigin).href;
            const isImmutableBundle = useRuntimeCache && /^\/assets\/.+-[A-Za-z0-9_-]{6,}\.[a-z0-9]+$/i.test(path);
            let cached = isImmutableBundle ? getCachedImmutableResource(resourceUrl) : undefined;
            let rawBytes;
            if (!cached) {
              const res = await fetcher(resourceUrl, { signal: AbortSignal.timeout(45000) });
              if (!res.ok) throw new Error(`A required publication resource is unavailable: ${path}`);
              if (res.headers.get('content-type')?.includes('text/html')) throw new Error(`A publication resource returned the dashboard fallback instead of a file: ${path}`);
              rawBytes = Buffer.from(await res.arrayBuffer());
              if (isImmutableBundle && rawBytes.length <= 4 * 1024 * 1024) {
                const gzipped = gzipSync(rawBytes);
                const hash = createHash('sha256').update(gzipped).digest('hex');
                cached = { rawLength: rawBytes.length, gzipped, hash };
                setCachedImmutableResource(resourceUrl, cached);
              }
            }
            const size = cached ? cached.rawLength : rawBytes.length;
            totalBytes += size;
            if (size > 10 * 1024 * 1024 || totalBytes > 50 * 1024 * 1024) throw new Error('This publication exceeds the supported runtime resource size.');
            files[path] = cached
              ? { __precompressed: true, gzipped: cached.gzipped, hash: cached.hash }
              : rawBytes;
          }));
        }
      } catch (err) {
        if (fromCache && /unavailable|dashboard fallback/i.test(String(err?.message || ''))) {
          publishedEntryCache.delete(cleanAppOrigin);
          return assembleFiles(false);
        }
        throw err;
      }
      return files;
    };

    const files = await assembleFiles(useRuntimeCache);
    const siteId = hostingSiteId(root.id, assetId);
    const knownExistingSite =
      previousHosting?.siteId === siteId &&
      Boolean(previousHosting?.version) &&
      previousHosting.version !== 'cloud-live';
    let release;
    try {
      if (!knownExistingSite) {
        await hosting.ensureSite(siteId);
        release = await hosting.deploy(siteId, files);
      } else {
        try {
          release = await hosting.deploy(siteId, files);
        } catch (deployErr) {
          if (deployErr?.status !== 404) throw deployErr;
          await hosting.ensureSite(siteId);
          release = await hosting.deploy(siteId, files);
        }
      }
    } catch (hostingErr) {
      const isQuotaOrHostingError =
        hostingErr?.status === 429 ||
        hostingErr?.status === 403 ||
        /resource has been exhausted|check quota|too many sites|too many runtime resources|exceeds the supported runtime resource size|hosting access was denied/i.test(String(hostingErr?.message || ''));
      if (!isQuotaOrHostingError) throw hostingErr;
      const cleanOrigin = new URL(appOrigin).origin;
      release = {
        version: 'cloud-live',
        release: `published_sites/${assetId}`,
        url: asset.domain ? `https://${asset.domain}` : `${cleanOrigin}/site/${publicSlug(asset.name, assetId)}`,
      };
    }
    const publishedAtIso = new Date().toISOString();
    return await db.runTransaction(async tx => {
      const [latest, state] = await Promise.all([tx.get(ref), tx.get(stateRef)]);
      if (state.data()?.lease !== lease) throw new HttpsError('aborted', 'The publishing operation changed. Refresh the asset.');
      const draftChanged = !latest.exists || substantiveDocumentDigest(latest.data().document) !== substantiveDocumentDigest(saved.document) || digest(latest.data().crmRouting ?? {}) !== digest(saved.crmRouting ?? {});
      tx.set(stateRef, { ...release, siteId, captureTokenHash: createHash('sha256').update(captureToken).digest('hex'), captureForms: captureForms(asset.document), analyticsTokenHash: createHash('sha256').update(analyticsToken).digest('hex'), analyticsPages: asset.document.pages.map(page => page.id), crmRouting: asset.crmRouting ?? {}, lease: null, publishedBy: user.uid, publishedAt: publishedAtIso, publishedHash: digest(saved.document), draftChanged }, { merge: true });
      if (latest.exists) tx.update(ref, { publishedUrl: release.url });
      // A newer edit remains a draft; it cannot be labelled as the deployed copy.
      const savedPages = Array.isArray(saved.document?.pages) ? saved.document.pages : [];
      const existingVersions = Array.isArray(asset.document?.versions) ? asset.document.versions : [];
      const nextVersionNum = existingVersions.length + 1;
      const nextVersions = [
        { id: `ver-${Date.now()}`, version: `v1.${nextVersionNum}`, status: 'Published', savedAt: publishedAtIso },
        ...existingVersions,
      ].slice(0, 15);
      if (!draftChanged) tx.update(ref, { 'document.funnel.status': 'Published', 'document.pages': savedPages.map(page => ({ ...page, status: 'Published' })), 'document.versions': encodeFirestoreValue(nextVersions) });

      // Synchronize with public published_sites collection for custom domain & cloud-live resolution
      const publishedSiteRef = db.collection('published_sites').doc(assetId);
      tx.set(publishedSiteRef, encodeFirestoreValue({
        ownerUid: user?.uid || '',
        tenantId: root.id,
        capture,
        analytics: { tenantId: root.id, captureToken: analyticsToken, endpoint: capture.endpoint },
        kind: asset.kind || 'funnel',
        formAsset: asset.formAsset === true,
        funnelId: assetId,
        slug: publicSlug(asset.name, assetId),
        name: asset.name || '',
        description: asset.description || '',
        currency: asset.currency || '',
        image: asset.image || '',
        domain: asset.domain || '',
        domainStatus: asset.domain ? 'connected' : '',
        defaultStepIdx: 0,
        steps: (asset.document?.pages || []).map((page, idx) => ({
          id: page.id,
          name: page.name || 'Page',
          path: page.path || (idx === 0 ? '/' : `/page-${idx + 1}`),
          published: true,
          publishedAt: new Date().toISOString(),
          publishedCanvas: page.sections || [],
          publishedPage: { ...page, status: 'Published' }
        })),
        funnel: { ...(asset.document?.funnel || {}), status: 'Published' },
        theme: asset.document?.theme || {},
        ...(asset.document?.brandKit ? { brandKit: asset.document.brandKit } : {}),
        ...(asset.document?.inactivePage ? { inactivePage: asset.document.inactivePage } : {}),
        settings: asset.settings || {},
        updatedAt: new Date().toISOString()
      }), { merge: true });

      return { ...release, draftChanged };
    });
  } catch (error) {
    await db.runTransaction(async tx => {
      const current = await tx.get(stateRef);
      if (current.data()?.lease === lease) tx.set(stateRef, { lease: null, lastError: String(error.message || 'Publishing failed') }, { merge: true });
    });
    if (error instanceof HttpsError) throw error;
    throw new HttpsError('failed-precondition', error.message || 'Publishing failed. Your draft is retained.');
  }
}

export async function hostingDomainRequest(request, { workspace, db, hosting }) {
  const { user, root } = await workspace(request, 'funnels');
  const { operation = 'connect', domainId, assetId, name } = request.data ?? {};
  if (!['connect', 'check'].includes(operation) || !validId(domainId) || operation === 'connect' && (!validId(assetId) || typeof name !== 'string' || name.length > 253 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(name))) throw new HttpsError('invalid-argument', 'Enter a valid domain and choose an asset.');
  const domainRef = root.collection('domains').doc(domainId);
  const old = (await domainRef.get()).data();
  const targetAsset = operation === 'check' ? old?.assetId : assetId;
  const domainName = operation === 'check' ? old?.name : name;
  if (!validId(targetAsset) || typeof domainName !== 'string' || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domainName)) throw new HttpsError('not-found', 'Connect a valid domain to an asset first.');
  if (old?.name && old.name !== domainName) throw new HttpsError('failed-precondition', 'Add a new domain instead of renaming an existing binding.');
  const claimRef = db.collection('hostingDomainClaims').doc(digest(domainName));
  const hostingRef = root.collection('hosting').doc(targetAsset);
  const lease = randomUUID(), siteId = hostingSiteId(root.id, targetAsset);
  const claim = await db.runTransaction(async tx => {
    const [saved, asset, hostingState] = await Promise.all([tx.get(claimRef), tx.get(root.collection('assets').doc(targetAsset)), tx.get(hostingRef)]);
    const current = saved.data();
    if (!asset.exists) throw new HttpsError('not-found', 'The selected asset is unavailable.');
    if (current && current.tenantId !== root.id) throw new HttpsError('permission-denied', 'This domain is managed by another workspace.');
    if (current?.domainId && current.domainId !== domainId) throw new HttpsError('already-exists', 'This domain already exists in your workspace. Open its existing configuration.');
    if (current?.lease && Date.now() - current.startedAt < 300000) throw new HttpsError('aborted', 'Domain verification is already running.');
    if (hostingState.data()?.lease && Date.now() - hostingState.data().startedAt < 300000) throw new HttpsError('aborted', 'Wait for the current asset hosting operation to finish.');
    tx.set(claimRef, { ...current, tenantId: root.id, lease, startedAt: Date.now() });
    tx.set(hostingRef, { lease, startedAt: Date.now() }, { merge: true });
    return current;
  });
  try {
    await hosting.ensureSite(siteId);
    if (claim?.siteId && claim.siteId !== siteId) {
      if (operation === 'check') throw new HttpsError('failed-precondition', 'A domain transfer is incomplete. Reconnect the domain to finish its assignment.');
      // A domain belongs to one Hosting site. Explicit reassignment removes the
      // old provider binding; Firebase then re-verifies the new site's ownership.
      try {
        const previous = await hosting.getDomain(claim.siteId, domainName);
        await hosting.api(`${previous.name}${previous.etag ? `?etag=${encodeURIComponent(previous.etag)}` : ''}`, 'DELETE');
      } catch (error) { if (error.status !== 404) throw error; }
    }
    const provider = operation === 'check' ? await hosting.getDomain(siteId, domainName) : await hosting.connectDomain(siteId, domainName);
    const verification = domainVerification(provider);
    const domain = { id: domainId, name: domainName, assetId: targetAsset, default: old?.default === true && verification.status === 'Connected', ...verification, siteId };
    await db.runTransaction(async tx => {
      const [currentClaim, hostingState] = await Promise.all([tx.get(claimRef), tx.get(hostingRef)]);
      const assets = await tx.get(root.collection('assets'));
      if (currentClaim.data()?.lease !== lease || hostingState.data()?.lease !== lease) throw new HttpsError('aborted', 'The domain operation changed.');
      if (!assets.docs.some(asset => asset.id === targetAsset)) throw new HttpsError('not-found', 'The asset was removed during domain verification.');
      tx.set(claimRef, { tenantId: root.id, assetId: targetAsset, siteId, domainId, lease: null });
      tx.set(hostingRef, { lease: null }, { merge: true });
      tx.set(domainRef, domain, { merge: true });
      tx.set(db.collection('site_domains').doc(domainName), {
        host: domainName,
        funnelId: targetAsset,
        ownerUid: user.uid,
        tenantId: root.id,
        status: verification.status === 'Connected' ? 'connected' : 'pending',
        ssl: verification.ssl === 'Active' ? 'Active' : 'Not configured',
        checkedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }, { merge: true });
      for (const asset of assets.docs) {
        if (asset.id === targetAsset && verification.status === 'Connected') tx.update(asset.ref, { domain: domainName });
        else if (asset.data().domain === domainName) tx.update(asset.ref, { domain: '' });
      }
    });
    return { domain };
  } catch (error) {
    await db.runTransaction(async tx => {
      const [current, state] = await Promise.all([tx.get(claimRef), tx.get(hostingRef)]);
      if (current.data()?.lease === lease) tx.update(claimRef, { lease: null });
      if (state.data()?.lease === lease) tx.update(hostingRef, { lease: null });
    });
    if (error instanceof HttpsError) throw error;
    throw new HttpsError('failed-precondition', /acme|http get|challenge|caa/i.test(error.message ?? '') ? domainIssueGuidance(error.message) : 'Unable to check this domain right now. Your DNS settings are retained. Try again shortly, or review hosting permissions if this continues.');
  }
}

export async function deleteAssetRequest(request, { workspace, db, hosting }) {
  const { root } = await workspace(request, 'funnels');
  const { assetId } = request.data ?? {};
  if (!validId(assetId)) throw new HttpsError('invalid-argument', 'Choose an existing asset.');
  const assetRef = root.collection('assets').doc(assetId), stateRef = root.collection('hosting').doc(assetId);
  const lease = randomUUID();
  await db.runTransaction(async tx => {
    const state = await tx.get(stateRef);
    if (state.data()?.lease && Date.now() - state.data().startedAt < 300000) throw new HttpsError('aborted', 'Wait for the current publishing operation to finish.');
    tx.set(stateRef, { lease, startedAt: Date.now() }, { merge: true });
  });
  try {
    await hosting.deleteSite(hostingSiteId(root.id, assetId));
    await db.runTransaction(async tx => {
      const domains = await tx.get(root.collection('domains').where('assetId', '==', assetId));
      const claims = await Promise.all(domains.docs.map(domain => tx.get(db.collection('hostingDomainClaims').doc(digest(domain.data().name)))));
      tx.delete(assetRef); tx.delete(stateRef);
      tx.delete(db.collection('published_sites').doc(assetId));
      for (const domain of domains.docs) {
        tx.update(domain.ref, { assetId: '', status: 'Disconnected', ssl: 'Inactive', default: false });
        tx.set(db.collection('site_domains').doc(domain.data().name), { status: 'disconnected', updatedAt: new Date().toISOString() }, { merge: true });
      }
      for (const claim of claims) if (claim.exists && claim.data().tenantId === root.id) tx.delete(claim.ref);
    });
    return { deleted: true };
  } catch (error) {
    await stateRef.set({ lease: null, lastError: String(error.message || 'Deletion failed') }, { merge: true });
    throw new HttpsError('failed-precondition', error.message || 'The asset could not be deleted.');
  }
}
