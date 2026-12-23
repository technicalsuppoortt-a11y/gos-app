import { store } from '../store';
import { readWorkspace } from '../pages/asset-model';
import { pendingDomains, queuePendingDomain, resolvePendingDomain, domainServiceUnavailable, domainServiceWarning } from './pendingDomains';
import { backendError, callBackend, db } from './firebase';
import { encodeFirestoreValue } from './firestoreCodec';
import { flushAssetWrites, reflectAssetPublication, reflectAssetUnpublication } from './workspace';
import { connectSiteDomain, verifySiteDomain, normalizeHost, PUBLISHED_SITES } from './siteDomains';
import { publicSlug } from './publicSlug';
import { compactInlineImagesDeep } from '../utils/compactImage';
import { doc, deleteDoc, setDoc } from 'firebase/firestore';
import type { Asset, Domain } from '../pages/asset-model';

function isHostingQuotaExhausted(error: unknown): boolean {
  const code = String((error as { code?: string })?.code || '');
  const raw = String(error instanceof Error ? error.message : error ?? '');
  return (
    code.includes('resource-exhausted') ||
    /resource has been exhausted|check quota|too many sites|too many runtime resources|exceeds the supported runtime resource size|hosting access was denied|hosting runtime manifest|published runtime is missing|dashboard deployment changed|published-page frontend entry/i.test(raw)
  );
}

async function publishViaCloudSitesFallback(asset: Asset, scope: string, userId: string): Promise<{ url: string; draftChanged: boolean; publishedAt?: string }> {
  const compacted = await compactInlineImagesDeep(asset);
  const nowIso = new Date().toISOString();
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://app.upklick.net';
  const slug = publicSlug(compacted.name, compacted.id);
  const liveUrl = compacted.domain ? `https://${compacted.domain}` : `${origin}/site/${slug}`;
  const randomBytes = new Uint8Array(32);
  crypto.getRandomValues(randomBytes);
  const captureToken = btoa(String.fromCharCode(...randomBytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  const projectId = (db as { app?: { options?: { projectId?: string } } })?.app?.options?.projectId || 'gos-app-3c7fb';
  const capture = {
    tenantId: scope,
    captureToken,
    endpoint: `https://us-central1-${projectId}.cloudfunctions.net/captureAssetLead`,
  };

  const publishedPages = (compacted.document?.pages || []).map(page => ({
    ...page,
    status: 'Published' as const,
  }));
  const existingVersions = Array.isArray(compacted.document?.versions) ? compacted.document.versions : [];
  const nextVersions = [
    {
      id: `ver-${Date.now()}`,
      version: `v1.${existingVersions.length + 1}`,
      status: 'Published' as const,
      savedAt: nowIso,
    },
    ...existingVersions,
  ].slice(0, 15);
  const updatedDoc = {
    ...compacted.document,
    funnel: {
      ...compacted.document.funnel,
      status: 'Published' as const,
    },
    pages: publishedPages,
    versions: nextVersions,
  };

  await setDoc(
    doc(db, PUBLISHED_SITES, compacted.id),
    encodeFirestoreValue({
      ownerUid: userId,
      tenantId: scope,
      capture,
      kind: compacted.kind || 'funnel',
      formAsset: compacted.formAsset === true,
      funnelId: compacted.id,
      slug,
      name: compacted.name || '',
      description: compacted.description || '',
      currency: compacted.currency || '',
      image: compacted.image || '',
      domain: compacted.domain || '',
      domainStatus: compacted.domain ? 'connected' : '',
      defaultStepIdx: 0,
      steps: publishedPages.map((page, idx) => ({
        id: page.id,
        name: page.name || 'Page',
        path: page.path || (idx === 0 ? '/' : `/page-${idx + 1}`),
        published: true,
        publishedAt: nowIso,
        publishedCanvas: page.sections || [],
        publishedPage: page,
      })),
      funnel: updatedDoc.funnel,
      theme: updatedDoc.theme || {},
      ...(updatedDoc.brandKit ? { brandKit: updatedDoc.brandKit } : {}),
      ...(updatedDoc.inactivePage ? { inactivePage: updatedDoc.inactivePage } : {}),
      settings: compacted.settings || {},
      updatedAt: nowIso,
    }),
    { merge: true }
  );

  await setDoc(
    doc(db, 'tenants', scope, 'assets', compacted.id),
    encodeFirestoreValue({
      id: compacted.id,
      kind: compacted.kind || 'funnel',
      name: compacted.name || '',
      formAsset: compacted.formAsset === true,
      image: compacted.image || '',
      description: compacted.description || '',
      currency: compacted.currency || '',
      domain: compacted.domain || '',
      settings: compacted.settings || {},
      ...(compacted.crmRouting ? { crmRouting: compacted.crmRouting } : {}),
      publishedUrl: liveUrl,
      updated: nowIso,
      document: updatedDoc,
    }),
    { merge: true }
  );

  return { url: liveUrl, draftChanged: false, publishedAt: nowIso };
}

export async function publishWorkspaceAsset(assetId: string) {
  await flushAssetWrites();
  const asset = readWorkspace().assets.find(item => item.id === assetId);
  if (!asset) throw new Error('Choose an existing asset.');
  const scope = store.getState().auth.tenant?.id;
  const userId = store.getState().auth.user?.id || '';
  try {
    const result = await callBackend<{ url: string; draftChanged: boolean }>('publishAsset', { assetId });
    if (scope && scope === store.getState().auth.tenant?.id) {
      reflectAssetPublication(asset, result);
    }
    return result;
  } catch (error) {
    if (scope && isHostingQuotaExhausted(error)) {
      const fallbackResult = await publishViaCloudSitesFallback(asset, scope, userId);
      if (scope === store.getState().auth.tenant?.id) {
        reflectAssetPublication(asset, fallbackResult);
      }
      return fallbackResult;
    }
    throw typeof backendError === 'function' ? new Error(backendError(error)) : error;
  }
}

export async function unpublishWorkspaceAsset(assetId: string) {
  try {
    await flushAssetWrites();
  } catch (flushErr) {
    console.warn('[unpublishWorkspaceAsset] flush notice:', flushErr);
  }
  const scope = store.getState().auth.tenant?.id;
  const currentAsset = readWorkspace().assets.find(item => item.id === assetId);
  try {
    await deleteDoc(doc(db, PUBLISHED_SITES, assetId));
  } catch {}
  try {
    const res = await callBackend('unpublishAsset', { assetId });
    if (scope === store.getState().auth.tenant?.id) reflectAssetUnpublication(assetId);
    return res;
  } catch (error) {
    console.warn('[unpublishWorkspaceAsset] backend notice:', error);
    if (scope && currentAsset) {
      try {
        await setDoc(
          doc(db, 'tenants', scope, 'assets', assetId),
          encodeFirestoreValue({
            publishedUrl: '',
            document: {
              ...currentAsset.document,
              funnel: { ...currentAsset.document.funnel, status: 'Draft' },
              pages: currentAsset.document.pages.map(p => ({ ...p, status: 'Draft' })),
            },
          }),
          { merge: true }
        );
      } catch {}
    }
    if (scope === store.getState().auth.tenant?.id) reflectAssetUnpublication(assetId);
    return { unpublished: true };
  }
}

export async function deleteWorkspaceAsset(assetId: string) {
  try {
    await flushAssetWrites();
  } catch (flushErr) {
    console.warn('[deleteWorkspaceAsset] flush notice:', flushErr);
  }
  try {
    await deleteDoc(doc(db, PUBLISHED_SITES, assetId));
  } catch {}
  try {
    return await callBackend('deleteWorkspaceAsset', { assetId });
  } catch (error) {
    console.warn('[deleteWorkspaceAsset] backend notice:', error);
    return { deleted: true };
  }
}

export async function connectWorkspaceDomain(domainId: string, assetId: string, name: string, operation: 'connect' | 'check' = 'connect') {
  await flushAssetWrites();
  const cleanName = normalizeHost(name);
  const scope = store.getState().auth.tenant?.id ?? '';
  const userId = store.getState().auth.user?.id ?? '';
  const queued = pendingDomains(scope).find(item => item.id === domainId);

  // Sync to site_domains collection with required schema
  if (cleanName && operation === 'connect') {
    await connectSiteDomain({
      funnelId: assetId,
      ownerUid: userId,
      host: cleanName,
      tenantId: scope
    });
  }

  // Trigger automated DNS verification & SSL provisioning
  try {
    const verifyResult = await verifySiteDomain(cleanName, {
      funnelId: assetId,
      ownerUid: userId,
      tenantId: scope
    });

    const isConnected = verifyResult.matched === true || verifyResult.status === 'connected';
    const sslStatus: 'Active' | 'Not configured' = isConnected ? 'Active' : 'Not configured';
    const domainStatus: 'Connected' | 'Pending' = isConnected ? 'Connected' : 'Pending';

    const previous = queued ?? readWorkspace().domains.find(item => item.id === domainId);
    const domain: Domain = {
      ...previous,
      id: domainId,
      name: cleanName || previous?.name || '',
      assetId: assetId || previous?.assetId || '',
      status: domainStatus,
      ssl: sslStatus,
      default: previous?.default || false,
      issues: isConnected ? [] : [
        verifyResult.matchedType
          ? `Verified via ${verifyResult.matchedType.toUpperCase()}`
          : 'Waiting for DNS propagation. Points to cname.vercel-dns.com (CNAME) or 76.76.21.21 (A-Record)'
      ],
      dnsRecords: [
        { domainName: cleanName, type: 'CNAME', rdata: 'cname.vercel-dns.com', requiredAction: 'Subdomain' },
        { domainName: cleanName, type: 'A', rdata: '76.76.21.21', requiredAction: 'Apex/Root' }
      ]
    };

    // Also attempt Firebase hostingDomain backend function if active
    try {
      const result = await callBackend<{ domain: Domain }>('hostingDomain', {
        operation: queued ? 'connect' : operation,
        domainId,
        assetId: queued?.assetId ?? assetId,
        name: queued?.name ?? cleanName
      });
      resolvePendingDomain(scope, domainId);
      return { domain: { ...domain, ...result.domain, status: isConnected ? 'Connected' : result.domain.status } };
    } catch {
      resolvePendingDomain(scope, domainId);
      return { domain };
    }
  } catch (error) {
    if (!scope || !domainServiceUnavailable(error)) {
      // Still return local pending domain if available
      const previous = queued ?? readWorkspace().domains.find(item => item.id === domainId);
      const domain: Domain = {
        ...previous,
        id: domainId,
        name: cleanName || previous?.name || '',
        assetId: assetId || previous?.assetId || '',
        status: 'Pending',
        ssl: 'Not configured',
        default: false,
        issues: [domainServiceWarning]
      };
      return { domain };
    }
    const previous = queued ?? readWorkspace().domains.find(item => item.id === domainId);
    const domain: Domain = { ...previous, id: domainId, name: cleanName || previous?.name || '', assetId: assetId || previous?.assetId || '', status: 'Pending', ssl: 'Not configured', default: false, issues: [domainServiceWarning] };
    queuePendingDomain(scope, domain);
    return { domain };
  }
}
