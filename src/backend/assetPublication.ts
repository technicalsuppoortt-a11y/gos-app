import type { Asset } from '../pages/asset-model';

function canonicalJson(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function applyAssetPublication(asset: Asset, published: Asset, result: { url: string; draftChanged: boolean }): Asset {
  if (asset.id !== published.id) return asset;
  const unchanged =
    !result.draftChanged &&
    canonicalJson(asset.document) === canonicalJson(published.document) &&
    canonicalJson(asset.crmRouting ?? {}) === canonicalJson(published.crmRouting ?? {});
  return {
    ...asset,
    publishedUrl: result.url,
    ...(unchanged
      ? {
          document: {
            ...asset.document,
            funnel: { ...asset.document.funnel, status: 'Published' },
            pages: asset.document.pages.map(page => ({ ...page, status: 'Published' })),
          },
        }
      : {}),
  };
}
