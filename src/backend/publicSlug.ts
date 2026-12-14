// Readable public link for published funnels/websites (QA P9): "my-funnel-1a2b3c4d".
// Keep in sync with publicSlug() in functions/hosting-service.js.
export function publicSlug(name: string | undefined, assetId: string) {
  const base = String(name || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return `${base || 'page'}-${String(assetId).replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toLowerCase()}`;
}
