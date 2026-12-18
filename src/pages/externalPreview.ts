import type { Asset } from './asset-model';
import type { SitePreview } from './admin/AdminSitePreview';

const DRAFT_ASSET_PREVIEW_PREFIX = 'gos.preview.draft.v1:';
const DRAFT_ADMIN_PREVIEW_PREFIX = 'gos.admin.preview.draft.v1:';
const DRAFT_TTL_MS = 2 * 60 * 60 * 1000;

function pruneStalePreviewDrafts(prefix: string) {
  if (typeof window === 'undefined') return;
  try {
    const now = Date.now();
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key || !key.startsWith(prefix)) continue;
      try {
        const parsed = JSON.parse(window.localStorage.getItem(key) || '{}') as { savedAt?: number };
        if (!parsed.savedAt || now - parsed.savedAt > DRAFT_TTL_MS) {
          keysToRemove.push(key);
        }
      } catch {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
    }
  } catch {
    /* ignore storage access errors */
  }
}

export function buildExternalTemplatePreviewUrl(
  templateId: string,
  options?: { source?: string; lang?: string },
): string {
  const params = new URLSearchParams();
  if (options?.source) params.set('source', options.source);
  if (options?.lang) params.set('lang', options.lang);
  const query = params.toString();
  return `/template-preview/${encodeURIComponent(templateId)}${query ? `?${query}` : ''}`;
}

export function openExternalTemplatePreview(
  templateId: string,
  options?: { source?: string; lang?: string },
): void {
  if (typeof window === 'undefined' || !templateId) return;
  const url = buildExternalTemplatePreviewUrl(templateId, options);
  const opened = window.open(url, '_blank', 'noopener,noreferrer');
  if (!opened) {
    window.location.assign(url);
  }
}

export function saveDraftAssetForExternalPreview(asset: Asset): void {
  if (typeof window === 'undefined' || !asset?.id) return;
  pruneStalePreviewDrafts(DRAFT_ASSET_PREVIEW_PREFIX);
  const key = `${DRAFT_ASSET_PREVIEW_PREFIX}${asset.id}`;
  const payload = JSON.stringify({ asset, savedAt: Date.now() });
  try {
    window.localStorage.setItem(key, payload);
  } catch {
    // Free up older draft preview entries if localStorage quota is tight
    try {
      for (let i = window.localStorage.length - 1; i >= 0; i -= 1) {
        const existingKey = window.localStorage.key(i);
        if (existingKey && existingKey.startsWith(DRAFT_ASSET_PREVIEW_PREFIX)) {
          window.localStorage.removeItem(existingKey);
        }
      }
      window.localStorage.setItem(key, payload);
    } catch {
      /* ignore quota errors; workspace state remains fallback */
    }
  }
}

export function readDraftAssetForExternalPreview(assetId: string): Asset | undefined {
  if (typeof window === 'undefined' || !assetId) return undefined;
  try {
    const raw = window.localStorage.getItem(`${DRAFT_ASSET_PREVIEW_PREFIX}${assetId}`);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as { asset?: Asset; savedAt?: number };
    if (!parsed?.asset || parsed.asset.id !== assetId) return undefined;
    if (parsed.savedAt && Date.now() - parsed.savedAt > DRAFT_TTL_MS) {
      window.localStorage.removeItem(`${DRAFT_ASSET_PREVIEW_PREFIX}${assetId}`);
      return undefined;
    }
    return parsed.asset;
  } catch {
    return undefined;
  }
}

export function buildExternalAssetPreviewUrl(
  assetId: string,
  options?: { pageId?: string; lang?: string },
): string {
  const cleanPageId = options?.pageId ? `/${encodeURIComponent(options.pageId)}` : '';
  const params = new URLSearchParams();
  if (options?.lang) params.set('lang', options.lang);
  const query = params.toString();
  return `/asset-preview/${encodeURIComponent(assetId)}${cleanPageId}${query ? `?${query}` : ''}`;
}

export function openExternalAssetPreview(
  assetId: string,
  options?: { pageId?: string; draftAsset?: Asset; lang?: string },
): void {
  if (typeof window === 'undefined' || !assetId) return;
  if (options?.draftAsset) {
    saveDraftAssetForExternalPreview(options.draftAsset);
  }
  const url = buildExternalAssetPreviewUrl(assetId, {
    pageId: options?.pageId,
    lang: options?.lang,
  });
  const opened = window.open(url, '_blank', 'noopener,noreferrer');
  if (!opened) {
    window.location.assign(url);
  }
}

export function openExternalAdminDraftPreview(value: SitePreview, lang?: string): void {
  if (typeof window === 'undefined') return;
  pruneStalePreviewDrafts(DRAFT_ADMIN_PREVIEW_PREFIX);
  const draftKey = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const storageKey = `${DRAFT_ADMIN_PREVIEW_PREFIX}${draftKey}`;
  try {
    window.localStorage.setItem(
      storageKey,
      JSON.stringify({ value, savedAt: Date.now() }),
    );
  } catch {
    /* noop */
  }
  const params = new URLSearchParams({ draftKey });
  if (lang) params.set('lang', lang);
  const url = `/admin-preview?${params.toString()}`;
  const opened = window.open(url, '_blank', 'noopener,noreferrer');
  if (!opened) {
    window.location.assign(url);
  }
}

export function readExternalAdminDraftPreview(draftKey: string): SitePreview | undefined {
  if (typeof window === 'undefined' || !draftKey) return undefined;
  try {
    const raw = window.localStorage.getItem(`${DRAFT_ADMIN_PREVIEW_PREFIX}${draftKey}`);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as { value?: SitePreview; savedAt?: number };
    if (!parsed?.value) return undefined;
    if (parsed.savedAt && Date.now() - parsed.savedAt > DRAFT_TTL_MS) {
      window.localStorage.removeItem(`${DRAFT_ADMIN_PREVIEW_PREFIX}${draftKey}`);
      return undefined;
    }
    return parsed.value;
  } catch {
    return undefined;
  }
}
