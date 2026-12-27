/**
 * The other side's chat messages in the reader's own language, with the original always under them.
 * Chrome on a computer translates on the device itself, free and private. Other browsers can use the platform's AI, when
 * the platform and the account both allow it. A message whose numbers or links would change stays as it was written.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Language } from '../../store/slices/uiSlice';
import { browserStorage } from '../../utils/browserStorage';
import type { ChatMessage } from './callStore';
import { useCopy } from './copy';
import { numbersIn } from './format';
import type { VoiceName } from './voiceLine';

// ── What Chrome brings along ──────────────────────────────────────────
type Ready = 'unavailable' | 'downloadable' | 'downloading' | 'available';
type Monitor = { addEventListener: (type: 'downloadprogress', listen: (event: { loaded: number }) => void) => void };
type Pair = { sourceLanguage: string; targetLanguage: string };
type BrowserTranslator = { availability: (pair: Pair) => Promise<Ready>; create: (options: Pair & { monitor?: (monitor: Monitor) => void }) => Promise<{ translate: (text: string) => Promise<string> }> };
const browserTranslator = () => (window as unknown as { Translator?: BrowserTranslator }).Translator;

// ── Which language a message is in ────────────────────────────────────
const COMMON: [Language, RegExp][] = [
  ['nl', /\b(?:de|het|een|ik|je|jij|jullie|wij|we|niet|geen|wat|hoe|hoeveel|kost|kosten|voor|met|van|zijn|hebben|heb|kan|kun|graag|bedankt|dank|goed|ook|maar|wel|naar|dit|dat|deze|alstublieft|alsjeblieft|waar|wanneer|morgen)\b/gi],
  ['de', /\b(?:der|die|das|ein|eine|einen|ich|du|sie|ihr|wir|nicht|kein|keine|was|wie|viel|kostet|kosten|für|mit|von|sind|haben|habe|kann|können|kannst|bitte|danke|gut|auch|aber|und|oder|zu|ist|wo|wann|morgen|gerne|möchte)\b/gi],
  ['en', /\b(?:the|a|an|i|you|we|they|not|no|what|how|much|cost|costs|for|with|of|are|is|have|has|can|could|please|thanks|thank|good|also|but|and|or|to|this|that|where|when|tomorrow|would|like|my|your|it|do|does)\b/gi],
];
/** Arabic by its letters, the others by their small everyday words. Empty when it can't be told, as with a name or "ok". */
export function languageOf(text: string): Language | '' {
  const plain = text.replace(/https:\/\/\S+/g, ' '), arabic = (plain.match(/[\u0600-\u06FF]/g) ?? []).length, letters = (plain.match(/\p{L}/gu) ?? []).length;
  if (!letters) return '';
  if (arabic / letters > 0.5) return 'ar';
  const [best, second] = COMMON.map(([language, words]) => ({ language, count: (plain.match(words) ?? []).length })).sort((a, b) => b.count - a.count);
  return best.count > second.count ? best.language : '';
}
const isWords = (text: string) => (text.replace(/https:\/\/\S+/g, ' ').match(/\p{L}{2,}/gu) ?? []).length > 2;

// ── Numbers stay as they were typed ───────────────────────────────────
const NUMBER = /[\d٠-٩]+(?:[.,٬٫][\d٠-٩]+)*/g, LINK = /https:\/\/[^\s<>"']+/g;
const latin = (value: string) => value.replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))).replace(/٬/g, ',').replace(/٫/g, '.');
/** The server has the same rule for the AI's translations (keepNumbers in sales-desk-text.js). Empty: show only the original. */
export function keepNumbers(original: string, translated: string, to: Language): string {
  const same = (one: string[], other: string[]) => one.length === other.length && [...one].sort().join(' ') === [...other].sort().join(' ');
  if (!translated || !same(original.match(LINK) ?? [], translated.match(LINK) ?? [])) return '';
  const typed: string[] = original.match(NUMBER) ?? [], value = (number: string) => numbersIn(number).join(' ');
  if (!same(typed.map(value), (translated.match(NUMBER) ?? []).map(value))) return '';
  // "Pounds" would read as British money to a customer in Europe.
  const money = to !== 'ar' && /جنيه|ج\.م/.test(original) && !/سترلين/.test(original) ? translated.replace(/(?:\bEgypti(?:an|sche)\s+|\bägyptische[ns]?\s+)?\b(?:pounds?|ponden|pond|pfund)\b/gi, 'EGP') : translated;
  const left = [...typed];
  return money.replace(NUMBER, number => { const at = left.findIndex(row => value(row) === value(number)); return at < 0 ? number : to === 'ar' ? left.splice(at, 1)[0] : latin(left.splice(at, 1)[0]); });
}

// ── The chat ──────────────────────────────────────────────────────────
/** `offer`: one press is needed first. `loading`: Chrome fetches the language once. */
export type TranslationState = { state: 'none' | 'offer' | 'loading' | 'on' | 'hidden'; by: 'device' | VoiceName; percent: number };
export type ChatTranslation = TranslationState & {
  /** The message in the reader's language. Empty: it stays as it is, because a number could change. */
  of: (message: ChatMessage) => string | undefined;
  start: () => void; hide: () => void;
};
const HIDDEN = 'gos.live.chat.original';

/** `ask` and `by`: the platform's AI, only when it is allowed on this call. */
export function useChatTranslation(messages: ChatMessage[], me: ChatMessage['from'], by: VoiceName | undefined, ask: (id: string, to: Language) => Promise<{ text: string }>): ChatTranslation {
  const { language } = useCopy();
  const [status, setStatus] = useState<TranslationState>(() => ({ state: 'none', by: 'device', percent: 0 }));
  const [done, setDone] = useState<Record<string, string>>({});
  const engines = useRef(new Map<string, Promise<{ translate: (text: string) => Promise<string> } | null>>()), working = useRef(false), askAi = useRef(ask);
  useEffect(() => { askAi.current = ask; }, [ask]);
  const key = (message: ChatMessage) => `${message.id}.${language}`;
  const foreign = messages.filter(message => { const from = message.from === me ? language : languageOf(message.text); return from ? from !== language : isWords(message.text); });
  const known = foreign.map(message => languageOf(message.text)).find(Boolean) || '', needed = foreign.length > 0;

  /** Chrome's own translator for one language, or null when it has none ready. `press`: it may download one now. */
  const engine = useCallback((from: string, press: boolean) => {
    const name = `${from}>${language}`, translator = browserTranslator();
    if (!translator || !from) return Promise.resolve(null);
    const saved = engines.current.get(name);
    if (saved && !press) return saved;
    const pair = { sourceLanguage: from, targetLanguage: language };
    const made = (async () => {
      const ready = await translator.availability(pair);
      if (ready === 'unavailable' || ready !== 'available' && !press) return null;
      return translator.create({ ...pair, monitor: monitor => monitor.addEventListener('downloadprogress', event => setStatus(now => (now.state === 'loading' ? { ...now, percent: Math.round(event.loaded * 100) } : now))) });
    })().catch(() => null);
    engines.current.set(name, made);
    return made;
  }, [language]);

  // The first message in another language decides what this browser can do about it.
  useEffect(() => {
    if (!needed || status.state !== 'none') return;
    let current = true;
    void (async () => {
      const hidden = browserStorage.getItem(HIDDEN) === '1', ready = known ? await engine(known, false) : null;
      const later = !ready && known ? await browserTranslator()?.availability({ sourceLanguage: known, targetLanguage: language }).catch(() => 'unavailable' as const) : undefined;
      if (!current) return;
      if (ready) setStatus({ state: hidden ? 'hidden' : 'on', by: 'device', percent: 0 });
      else if (later === 'downloadable' || later === 'downloading') setStatus({ state: 'offer', by: 'device', percent: 0 });
      else if (by) setStatus({ state: 'offer', by, percent: 0 });
    })();
    return () => { current = false; };
  }, [needed, known, status.state, by, engine, language]);

  const next = status.state === 'on' ? foreign.find(message => done[key(message)] === undefined) : undefined;
  useEffect(() => {
    if (!next || working.current) return;
    working.current = true;
    const from = languageOf(next.text), id = `${next.id}.${language}`;
    void (async () => {
      let text = next.text;
      try {
        if (status.by !== 'device') text = (await askAi.current(next.id, language)).text;
        else { const made = await engine(from, false); if (made) text = keepNumbers(next.text, (await made.translate(next.text)).trim(), language); }
      } catch { /* The original is there. */ }
      working.current = false;
      setDone(rows => ({ ...rows, [id]: text }));
    })();
  }, [next, status.by, engine, language]);

  const start = () => {
    browserStorage.removeItem(HIDDEN);
    if (status.state === 'hidden' || status.by !== 'device') { setStatus({ ...status, state: 'on' }); return; }
    setStatus({ ...status, state: 'loading', percent: 0 });
    void engine(known, true).then(made => setStatus(made ? { state: 'on', by: 'device', percent: 0 } : by ? { state: 'offer', by, percent: 0 } : { state: 'none', by: 'device', percent: 0 }));
  };
  const hide = () => { browserStorage.setItem(HIDDEN, '1'); setStatus({ ...status, state: 'hidden' }); };
  return { ...status, start, hide, of: message => (status.state === 'on' && message.from !== me ? done[key(message)] : undefined) };
}
