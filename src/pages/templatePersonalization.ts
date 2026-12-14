import { store } from '../store';
import type { Asset } from './asset-model';

// Template pages ship with a sample company's identity ("Framing Construction", framingpro.com,
// (512) 555-0194 ...). When a client installs a template, swap that identity for the client's own
// workspace name and drop the sample contact line, so it never reaches the published site (QA P21/P32).
const PLACEHOLDER_NAMES = /^(logo name|your workspace|framing construction)$/i;

function personalizeContent(content: Record<string, unknown>, businessName: string) {
  if (typeof content.brandName === 'string') content.brandName = businessName;
  if (typeof content.phoneLabel === 'string') content.phoneLabel = '';
  if (typeof content.brandSlogan === 'string' && /^slogan here$/i.test(content.brandSlogan.trim())) content.brandSlogan = '';
}

function walk(value: unknown, businessName: string, depth = 0): void {
  if (!value || typeof value !== 'object' || depth > 12) return;
  if (Array.isArray(value)) { value.forEach(item => walk(item, businessName, depth + 1)); return; }
  const record = value as Record<string, unknown>;
  if (record.content && typeof record.content === 'object' && !Array.isArray(record.content)) personalizeContent(record.content as Record<string, unknown>, businessName);
  for (const key of ['sections', 'children', 'pages']) if (key in record) walk(record[key], businessName, depth + 1);
}

export function personalizeTemplateAsset(asset: Asset): Asset {
  const tenantName = String(store.getState().auth.tenant?.name || '').trim();
  const businessName = tenantName && !PLACEHOLDER_NAMES.test(tenantName) ? tenantName : '';
  walk(asset.document, businessName);
  return asset;
}
