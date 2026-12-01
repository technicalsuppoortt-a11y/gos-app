import type { Asset } from '../pages/asset-model';

export function applyAssetPublication(asset: Asset, published: Asset, result: { url: string; draftChanged: boolean }): Asset {
  if (asset.id !== published.id) return asset;
  const unchanged = !result.draftChanged && JSON.stringify(asset.document) === JSON.stringify(published.document) && JSON.stringify(asset.crmRouting ?? {}) === JSON.stringify(published.crmRouting ?? {});
  return { ...asset, publishedUrl: result.url, ...(unchanged ? { document: { ...asset.document, funnel: { ...asset.document.funnel, status: 'Published' }, pages: asset.document.pages.map(page => ({ ...page, status: 'Published' })) } } : {}) };
}
