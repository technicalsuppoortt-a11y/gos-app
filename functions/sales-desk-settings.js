/** What an account can set for its AI Sales Agent, and the checks on every value before it is saved. */
import { agentDefaults, agentFrom, cleanAgent, shownFace } from './sales-desk-agent.js';
import { cleanAnswers } from './sales-desk-answers.js';
import { refuse, text, webAddress } from './sales-desk-text.js';

export { refuse, text };

export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const LANGUAGES = ['ar', 'en', 'nl', 'de'];
export const FALLBACK_KINDS = ['booking', 'video', 'details'];
/** What a recording holds besides the sound: nothing, what is shown and our own side, or the customer's camera too. */
export const PICTURES = ['none', 'team', 'all'];
/** What is kept of a call with the AI assistant: nothing, the sound, or also a film of what was on the screen. The visitor's camera is never in it. */
const AI_RECORDS = ['none', 'sound', 'film'];
/** From nothing to the most that an account records, over calls with people and calls with the assistant. */
export const recordingLevel = ({ on, picture, ai }) => Math.max(on ? 1 + PICTURES.indexOf(picture) : 0, AI_RECORDS.indexOf(ai));
/** The most that a call which starts with the assistant can hold, because a person may take it over. */
export const agentPicture = ({ on, picture, ai }) => PICTURES[Math.max(on ? PICTURES.indexOf(picture) : 0, ai === 'film' ? 1 : 0)];
/** The film on the visitor's page. */
export const FILMS = ['none', 'drawing', 'ready', 'own'];
export const ITEM_KINDS = ['slide', 'image', 'pdf', 'video', 'file', 'offer', 'agreement'];
/** The ready designs of a slide. Without one it is a name, a text and perhaps a picture. */
export const SLIDE_LOOKS = ['cover', 'steps', 'list', 'compare', 'facts', 'quote', 'numbers', 'prices'];
const MAX_ITEMS = 60, MAX_AGREEMENTS = 10, MAX_SCRIPT = 20, MAX_LINES = 8, MAX_PAGES = 100, MAX_ADDRESSES = 20;

export const deskDefaults = Object.freeze({
  live: true,
  name: '', logoUrl: '', color: '#7C3AED', language: 'ar', headline: '', timezone: 'Africa/Cairo', countryCode: '20', currency: 'EGP',
  contact: 'optional',
  mode: 'turns', ringSeconds: 20, waitSeconds: 60, useShifts: true,
  hours: { enabled: false, days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu'], startTime: '10:00', endTime: '18:00' },
  afterForm: false, meetings: { on: false, pages: [], remind: true },
  /** Both are off until a manager confirms that the team and the law allow them. */
  recording: { on: false, ask: true, days: 90, text: false, picture: 'none', ai: 'none' }, listening: { on: false },
  /** The pages people are on now, and the quiet button there. `pages`: parts of the address where it may show; none means every page. */
  translate: { on: false }, visitors: { on: false }, nudge: { on: false, pages: [] },
  /**
   * How the visitor's page looks. `lively`: with movement and its extra parts; without it only the button and the text. `compare`: half of the
   * visitors get the quiet one, and Results shows which of the two brings more calls. `film`: who is in the meeting on the first screen. 'none' is the two people of our
   * own design, 'drawing' a drawn salesperson, 'ready' the film that comes with the app, and 'own' their film, with the name to show on it.
   */
  page: { lively: true, compare: false, explainer: true, phone: true, film: { kind: 'none', url: '', poster: '', wide: false, seconds: 0, name: '' } },
  fallbacks: [{ kind: 'details', on: true }, { kind: 'booking', on: false, slug: '' }, { kind: 'video', on: false, url: '' }],
  script: [], answers: [], items: [], agent: agentDefaults,
});

const invalid = (reason, message) => refuse('invalid-argument', reason, message);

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
  // Whether the assistant may show it, and when. An item from before this choice existed has neither, and it may.
  if (row.kind !== 'agreement') {
    if (row.ai !== undefined) item.ai = flag(row.ai, 'items');
    const when = text(row.when, 200, 'when');
    if (when) item.when = when;
  }
  if (item.kind === 'offer' || item.kind === 'slide' && row.look) {
    if (!Array.isArray(row.lines ?? []) || (row.lines ?? []).length > MAX_LINES) throw invalid('items', `Use up to ${MAX_LINES} lines.`);
    item.lines = (row.lines ?? []).map(line => ({ label: text(line?.label, 80, 'items'), value: text(line?.value, item.kind === 'offer' ? 60 : 140, 'items') })).filter(line => line.label || line.value);
  }
  if (item.kind === 'offer') {
    item.price = text(row.price, 60, 'price');
    item.button = text(row.button, 40, 'items');
    item.productId = text(row.productId, 150, 'items');
    if (item.productId && !/^[\w-]+$/.test(item.productId)) throw invalid('items', 'Choose a valid product.');
  } else if (item.kind === 'agreement') {
    Object.assign(item, { terms: text(row.terms, 10_000, 'terms'), price: text(row.price, 60, 'price'), seller: text(row.seller, 300, 'seller'), consumer: flag(row.consumer, 'consumer'), withdrawDays: whole(row.withdrawDays, 14, 365, 'withdrawDays'), url: '' });
    if (!item.terms) throw invalid('terms', 'Write the text of the agreement.');
    if (!item.seller) throw invalid('seller', 'Enter the name and address of your company.');
  } else if (item.kind === 'slide') {
    if (row.look) item.look = pick(row.look, SLIDE_LOOKS, 'items');
  } else if (!item.url) {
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
    afterForm: value => flag(value, 'afterForm'),
    meetings: value => {
      if (!Array.isArray(value?.pages) || value.pages.length > MAX_PAGES || value.pages.some(id => typeof id !== 'string' || !/^[\w-]{1,150}$/.test(id))) throw invalid('meetings', 'Choose the booking pages.');
      const on = flag(value.on, 'meetings'), pages = [...new Set(value.pages)];
      if (on && !pages.length) throw invalid('meetings', 'Choose the booking pages.');
      return { on, pages, remind: flag(value.remind, 'meetings') };
    },
    // `ask`: the visitor says yes or no. Without it they read it next to the button, and starting the call is their yes.
    recording: value => ({ on: flag(value?.on, 'recording'), ask: value?.ask === undefined ? true : flag(value.ask, 'recording'), days: whole(value?.days, 0, 730, 'recordingDays'), text: flag(value?.text, 'recording'), picture: value?.picture === undefined ? 'none' : pick(value.picture, PICTURES, 'recording'), ai: value?.ai === undefined ? (value?.on ? 'sound' : 'none') : pick(value.ai, AI_RECORDS, 'recording') }),
    listening: value => ({ on: flag(value?.on, 'listening') }),
    translate: value => ({ on: flag(value?.on, 'translate') }),
    visitors: value => ({ on: flag(value?.on, 'visitors') }),
    nudge: value => {
      if (!Array.isArray(value?.pages) || value.pages.length > MAX_ADDRESSES) throw invalid('nudge', `Use up to ${MAX_ADDRESSES} page addresses.`);
      return { on: flag(value.on, 'nudge'), pages: [...new Set(value.pages.map(part => text(part, 200, 'nudge').replace(/^https?:\/\//i, '')).filter(Boolean))] };
    },
    page: value => {
      const film = value?.film ?? {}, kind = pick(film.kind, FILMS, 'film'), own = kind === 'own';
      const clean = { kind, url: own ? webAddress(film.url, 'film') : '', poster: own ? webAddress(film.poster, 'film') : '', wide: own && flag(film.wide, 'film'), seconds: own ? whole(film.seconds, 3, 30, 'filmSeconds') : 0, name: own ? text(film.name, 60, 'film') : '' };
      if (own && (!clean.url || !clean.poster)) throw invalid('film', 'Add your film first.');
      return { lively: flag(value.lively, 'page'), compare: flag(value.compare, 'page'), explainer: flag(value.explainer, 'page'), phone: flag(value.phone, 'page'), film: clean };
    },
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
    answers: cleanAnswers,
    agent: cleanAgent,
    items: value => {
      if (!Array.isArray(value) || value.length > MAX_ITEMS) throw invalid('items', `Keep up to ${MAX_ITEMS} items in the sales folder.`);
      const items = value.map(cleanItem);
      if (items.filter(item => item.kind === 'agreement').length > MAX_AGREEMENTS) throw invalid('agreements', `Keep up to ${MAX_AGREEMENTS} agreements.`);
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
  return { ...desk, agent: agentFrom(data.agent), meetings: { ...deskDefaults.meetings, ...data.meetings }, recording: { ...deskDefaults.recording, ...(data.recording?.on ? { ai: 'sound' } : {}), ...data.recording }, listening: { ...deskDefaults.listening, ...data.listening }, translate: { ...deskDefaults.translate, ...data.translate }, visitors: { ...deskDefaults.visitors, ...data.visitors }, nudge: { ...deskDefaults.nudge, ...data.nudge }, page: { ...deskDefaults.page, ...data.page, film: { ...deskDefaults.page.film, ...data.page?.film } }, hours: { ...deskDefaults.hours, ...data.hours, timezone: desk.timezone } };
}
/** `quiet`: this visitor is in the half that gets the page without movement. */
export const publicDesk = (id, desk, { agent = false, voice = '', translate = '', quiet = false, video = false } = {}) => ({
  id, name: desk.name, logoUrl: desk.logoUrl, color: desk.color, language: desk.language, headline: desk.headline, contact: desk.contact,
  waitSeconds: desk.waitSeconds, ...(desk.afterForm ? { afterForm: true } : {}),
  ...(desk.page.lively && !quiet ? { page: { explainer: desk.page.explainer, phone: desk.page.phone, ...(desk.page.film.kind === 'none' ? {} : { film: desk.page.film }) } } : {}),
  // Said on the page before anyone calls.
  ...(desk.recording.on ? { recording: { days: desk.recording.days, text: desk.recording.text, ...(video && desk.recording.picture !== 'none' ? { picture: desk.recording.picture } : {}), ...(desk.recording.ask ? {} : { told: true }) } } : {}), ...(desk.listening.on ? { listening: true } : {}), ...(translate ? { translate } : {}),
  fallbacks: desk.fallbacks.filter(row => row.on).map(({ on, ...row }) => row),
  // Only when the AI assistant can really take a call now. The page also says whose voice it is, because that company hears the visitor.
  ...(agent ? { agent: { name: desk.agent.name, first: desk.agent.first, voice, ...shownFace(desk.agent.face), ...(recordingLevel(desk.recording) ? { recording: { days: desk.recording.days, text: desk.recording.on && desk.recording.text, ...(video && agentPicture(desk.recording) !== 'none' ? { picture: agentPicture(desk.recording) } : {}), ...(desk.recording.ask ? {} : { told: true }) } } : {}) } } : {}),
});
