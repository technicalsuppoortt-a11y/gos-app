/** What an account can set for its AI Sales Agent, and the checks on every value before it is saved. */
import { agentDefaults, agentFrom, cleanAgent } from './sales-desk-agent.js';
import { refuse, text } from './sales-desk-text.js';

export { refuse, text };

export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const LANGUAGES = ['ar', 'en', 'nl', 'de'];
export const FALLBACK_KINDS = ['booking', 'video', 'details'];
export const ITEM_KINDS = ['slide', 'image', 'pdf', 'video', 'file', 'offer'];
const MAX_ITEMS = 60, MAX_SCRIPT = 20, MAX_LINES = 8;

export const deskDefaults = Object.freeze({
  live: true,
  name: '', logoUrl: '', color: '#7C3AED', language: 'ar', headline: '', timezone: 'Africa/Cairo', countryCode: '20', currency: 'EGP',
  contact: 'optional',
  mode: 'turns', ringSeconds: 20, waitSeconds: 60, useShifts: true,
  hours: { enabled: false, days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu'], startTime: '10:00', endTime: '18:00' },
  fallbacks: [{ kind: 'details', on: true }, { kind: 'booking', on: false, slug: '' }, { kind: 'video', on: false, url: '' }],
  script: [], items: [], agent: agentDefaults,
});

const invalid = (reason, message) => refuse('invalid-argument', reason, message);

export function webAddress(value, reason) {
  const clean = text(value, 2000, reason);
  if (!clean) return '';
  let url;
  try { url = new URL(clean); } catch { throw invalid(reason, 'Enter a full address that starts with https.'); }
  if (url.protocol !== 'https:' || url.username || url.password) throw invalid(reason, 'Enter a full address that starts with https.');
  return url.href;
}
const flag = (value, reason) => { if (typeof value !== 'boolean') throw invalid(reason, `Choose on or off for ${reason}.`); return value; };
const pick = (value, options, reason) => { if (!options.includes(value)) throw invalid(reason, `Choose a valid ${reason}.`); return value; };
const whole = (value, low, high, reason) => {
  if (!Number.isInteger(value) || value < low || value > high) throw invalid(reason, `Enter a number from ${low} to ${high}.`);
  return value;
};
const clock = value => { if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value ?? '')) throw invalid('hours', 'Enter the hours as 09:00.'); return value; };
export function timezone(value) {
  try { new Intl.DateTimeFormat('en', { timeZone: value }); return value; } catch { throw invalid('timezone', 'Choose a valid time zone.'); }
}
export function cleanSlug(value) {
  const slug = text(value, 60, 'slug').toLowerCase();
  if (!/^[\p{L}\p{N}](?:[\p{L}\p{N}-]{1,58}[\p{L}\p{N}])$/u.test(slug)) throw invalid('slug', 'Use 3 to 60 letters, numbers or dashes.');
  return slug;
}

function fallback(row) {
  const kind = pick(row?.kind, FALLBACK_KINDS, 'fallbacks'), on = flag(row.on, 'fallbacks');
  if (kind === 'booking') {
    const slug = text(row.slug, 150, 'booking');
    if (slug && !/^[\p{L}\p{N}_-]+$/u.test(slug) || on && !slug) throw invalid('booking', 'Choose a booking calendar first.');
    return { kind, on, slug };
  }
  if (kind === 'video') {
    const url = webAddress(row.url, 'video');
    if (on && !url) throw invalid('video', 'Add the video first.');
    return { kind, on, url };
  }
  return { kind, on };
}
export function cleanItem(row) {
  const id = text(row?.id, 60, 'items');
  if (!/^[\w-]{1,60}$/.test(id)) throw invalid('items', 'This item has no valid id.');
  const item = { id, kind: pick(row.kind, ITEM_KINDS, 'items'), title: text(row.title, 120, 'title'), body: text(row.body, 600, 'text'), url: webAddress(row.url, 'link') };
  if (!item.title) throw invalid('title', 'Add a name.');
  if (item.kind === 'offer') {
    if (!Array.isArray(row.lines ?? []) || (row.lines ?? []).length > MAX_LINES) throw invalid('items', `Use up to ${MAX_LINES} lines in an offer.`);
    item.lines = (row.lines ?? []).map(line => ({ label: text(line?.label, 80, 'items'), value: text(line?.value, 60, 'items') })).filter(line => line.label || line.value);
    item.price = text(row.price, 60, 'price');
    item.button = text(row.button, 40, 'items');
    item.productId = text(row.productId, 150, 'items');
    if (item.productId && !/^[\w-]+$/.test(item.productId)) throw invalid('items', 'Choose a valid product.');
  } else if (item.kind !== 'slide' && !item.url) {
    throw invalid('link', 'Add the file first.');
  }
  return item;
}

/** Turns what the settings page sends into the values to save. Unknown names are refused. */
export function cleanSettings(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw invalid('settings', 'Nothing to save.');
  const checks = {
    live: value => flag(value, 'live'),
    name: value => text(value, 80, 'name'),
    logoUrl: value => typeof value === 'string' && /^\/[^/]/.test(value) ? text(value, 200, 'logo') : webAddress(value, 'logo'),
    color: value => { if (!/^#[0-9a-f]{6}$/i.test(value ?? '')) throw invalid('color', 'Choose a colour.'); return value.toUpperCase(); },
    language: value => pick(value, LANGUAGES, 'language'),
    headline: value => text(value, 140, 'headline'),
    timezone,
    countryCode: value => { if (!/^\d{1,3}$/.test(value ?? '')) throw invalid('countryCode', 'Enter a country code, such as 20.'); return value; },
    currency: value => { if (!/^[A-Z]{3}$/.test(value ?? '')) throw invalid('currency', 'Choose a currency.'); return value; },
    contact: value => pick(value, ['none', 'optional', 'required'], 'contact'),
    mode: value => pick(value, ['turns', 'queue'], 'mode'),
    ringSeconds: value => whole(value, 10, 60, 'ringSeconds'),
    waitSeconds: value => whole(value, 20, 600, 'waitSeconds'),
    useShifts: value => flag(value, 'useShifts'),
    hours: value => {
      const days = value?.days;
      if (!Array.isArray(days) || days.some(day => !DAYS.includes(day)) || value.enabled && !days.length) throw invalid('hours', 'Choose the working days.');
      return { enabled: flag(value.enabled, 'hours'), days: DAYS.filter(day => days.includes(day)), startTime: clock(value.startTime), endTime: clock(value.endTime) };
    },
    fallbacks: value => {
      if (!Array.isArray(value) || value.length !== FALLBACK_KINDS.length || new Set(value.map(row => row?.kind)).size !== value.length) throw invalid('fallbacks', 'Choose what visitors see when nobody is free.');
      return value.map(fallback);
    },
    script: value => {
      if (!Array.isArray(value) || value.length > MAX_SCRIPT) throw invalid('script', `Use up to ${MAX_SCRIPT} steps.`);
      return value.map(step => ({ title: text(step?.title, 80, 'script'), text: text(step?.text, 1200, 'script') })).filter(step => step.title || step.text);
    },
    agent: cleanAgent,
    items: value => {
      if (!Array.isArray(value) || value.length > MAX_ITEMS) throw invalid('items', `Keep up to ${MAX_ITEMS} items in the sales folder.`);
      const items = value.map(cleanItem);
      if (new Set(items.map(item => item.id)).size !== items.length) throw invalid('items', 'Two items have the same id.');
      return items;
    },
  };
  const saved = {};
  for (const [key, value] of Object.entries(input)) {
    if (!Object.hasOwn(checks, key)) throw invalid('settings', `Unknown setting: ${String(key).slice(0, 40)}.`);
    saved[key] = checks[key](value);
  }
  if (!Object.keys(saved).length) throw invalid('settings', 'Nothing to save.');
  return saved;
}

/** The desk as the router and the pages need it, with every missing value filled in. */
export function deskFrom(data = {}) {
  const desk = { ...deskDefaults, ...data };
  return { ...desk, agent: agentFrom(data.agent), hours: { ...deskDefaults.hours, ...data.hours, timezone: desk.timezone } };
}
export const publicDesk = (id, desk, { agent = false, voice = '' } = {}) => ({
  id, name: desk.name, logoUrl: desk.logoUrl, color: desk.color, language: desk.language, headline: desk.headline, contact: desk.contact,
  waitSeconds: desk.waitSeconds,
  fallbacks: desk.fallbacks.filter(row => row.on).map(({ on, ...row }) => row),
  // Only when the AI assistant can really take a call now. The page also says whose voice it is, because that company hears the visitor.
  ...(agent ? { agent: { name: desk.agent.name, first: desk.agent.first, voice } } : {}),
});
