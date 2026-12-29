/**
 * Ready templates for the sales folder, the script and the AI assistant. The texts are in templates/, one file for each language, and only the
 * chosen one is loaded. They promise nothing about the account: what only the account knows is a {blank} that a person fills in.
 */
import type { Language } from '../../store/slices/uiSlice';
import type { SlideLook } from './callStore';
import type { AgentReady, AgentSettings, AgentSpeech, FolderItem, ScriptStep } from './desk';

export type SetKey = 'services' | 'courses' | 'clinic' | 'shop' | 'property' | 'software' | 'restaurant' | 'beauty' | 'gym' | 'travel' | 'cars' | 'events' | 'marketing' | 'home';
/** `example` is only shown grey in the empty field. It never reaches a customer. */
export type Blank = { key: string; label: string; example: string; /** Only where a whole sentence goes, instead of BLANK_LETTERS. */ letters?: number };
export type TemplateItem = { kind: 'slide' | 'offer'; look?: SlideLook; title: string; body?: string; lines?: [string, string][]; price?: string; button?: string; /** When the AI assistant shows it. */ when: string; /** What the person who adds it has to know first. */ note?: string };
export type TemplateSet = {
  key: SetKey; blanks: Blank[]; items: TemplateItem[];
  /** What to ask in the second step of the script. */ ask: string;
  agent: { opening: string; business: string[]; policies: string[]; rules: string[]; questions: [string, string][] };
};
/**
 * Next to the sets stands what every business needs. `blanks` are the details that only the assistant asks for, `extraBlanks` those that only the
 * `extras` ask for: slides that fit any kind of business. `{ask}` in a script is the set's own question.
 */
export type TemplateTexts = { scripts: { name: string; steps: [string, string][] }[]; extras: TemplateItem[]; extraBlanks: Blank[]; blanks: Blank[]; business: string[]; policies: string[]; rules: string[]; questions: [string, string][]; sets: TemplateSet[] };
export type Values = Record<string, string>;
export type AgentStart = Pick<AgentSettings, 'opening' | 'business' | 'policies' | 'rules' | 'questions'>;

const files: Record<Language, () => Promise<{ default: TemplateTexts }>> = { en: () => import('./templates/en'), ar: () => import('./templates/ar'), nl: () => import('./templates/nl'), de: () => import('./templates/de') };
export const loadTemplates = (language: Language) => files[language]().then(file => file.default);

/** What fits in a field, so that no filled-in text grows past what the server accepts. */
export const BLANK_LETTERS = 40;
const given = (values: Values, key: string, letters = BLANK_LETTERS) => (values[key] ?? '').trim().slice(0, letters);
const openPlace = (label: string) => `[✎ ${label}]`;
const fillWith = (blanks: Blank[], values: Values) => (text = '') => text.replace(/\{(\w+)\}/g, (_, key: string) => {
  const blank = blanks.find(row => row.key === key);
  return given(values, key, blank?.letters) || openPlace(blank?.label ?? key);
});

/** What a set can put in the folder: its own slides and offer, then the slides for any business. */
export const itemsOf = (texts: TemplateTexts, set: TemplateSet) => [...set.items, ...texts.extras];
const allBlanks = (texts: TemplateTexts, set: TemplateSet) => [...agentBlanks(texts, set), ...texts.extraBlanks];
/** The details these items ask for, in the order of the fields. */
export function blanksOf(texts: TemplateTexts, set: TemplateSet, items: TemplateItem[]) {
  const asked = new Set([...JSON.stringify(items).matchAll(/\{(\w+)\}/g)].map(([, key]) => key));
  return allBlanks(texts, set).filter(blank => asked.has(blank.key));
}
/** The items as they come into the folder. A place that is still open keeps its name in "[✎ …]" and holds the item back until someone fills it in. */
export function itemsFrom(texts: TemplateTexts, set: TemplateSet, values: Values, link: string): Omit<FolderItem, 'id' | 'ai'>[] {
  const fill = fillWith(allBlanks(texts, set), values);
  return itemsOf(texts, set).map(item => ({
    kind: item.kind, title: fill(item.title), body: fill(item.body), url: item.kind === 'offer' ? link : '', when: item.when,
    ...(item.look ? { look: item.look } : {}),
    ...(item.lines ? { lines: item.lines.map(([label, value]) => ({ label: fill(label), value: fill(value) })) } : {}),
    ...(item.kind === 'offer' ? { price: fill(item.price), button: item.button ?? '', productId: '' } : {}),
  }));
}
export const scriptFrom = (texts: TemplateTexts, set: TemplateSet, which = 0): ScriptStep[] => texts.scripts[which].steps.map(([title, text]) => ({ title, text: text.replace('{ask}', set.ask) }));

/** The details the assistant's texts ask for: those of the set, then those of every business. */
export const agentBlanks = (texts: TemplateTexts, set: TemplateSet) => [...set.blanks, ...texts.blanks.filter(blank => !set.blanks.some(own => own.key === blank.key))];

/** What the assistant starts with, one sentence on each line. The server leaves out every line and answer that still has an open place. */
export function agentFrom(texts: TemplateTexts, set: TemplateSet, values: Values): AgentStart {
  const fill = fillWith(agentBlanks(texts, set), values), page = (...lines: string[]) => lines.map(line => fill(line)).join('\n');
  return {
    opening: fill(set.agent.opening), business: page(...set.agent.business, ...texts.business), policies: page(...set.agent.policies, ...texts.policies), rules: page(...set.agent.rules, ...texts.rules),
    questions: [...set.agent.questions, ...texts.questions].map(([q, a]) => ({ q: fill(q), a: fill(a) })),
  };
}
export function startOf(texts: TemplateTexts, { kind, values }: AgentReady): AgentStart {
  return agentFrom(texts, texts.sets.find(set => set.key === kind) ?? texts.sets[0], values);
}

const SPEECH: Record<Language, AgentSpeech> = { ar: 'ar-EG', en: 'en', nl: 'nl', de: 'de' };
const MOST_QUESTIONS = 40, FIELDS = ['opening', 'business', 'policies', 'rules'] as const;
export const isBlankAgent = (agent: AgentSettings) => FIELDS.every(field => !agent[field].trim()) && !agent.questions.length;

/**
 * Puts the ready texts of `next` in place of those of `before`. What people wrote or changed themselves always stays: a field takes the new text
 * only when it still holds the old one, letter for letter, or when it is empty at the moment somebody chooses a kind of business. A ready text that
 * somebody removed does not come back while they fill in their details.
 */
export function withReady(agent: AgentSettings, before: AgentStart | null, next: AgentStart | null, ready: AgentReady | null): AgentSettings {
  const wasEmpty = isBlankAgent(agent), changed = { ...agent, ready }, same = Boolean(ready && agent.ready?.kind === ready.kind);
  for (const field of FIELDS) if ((!same && !agent[field].trim()) || (before && agent[field] === before[field])) changed[field] = next?.[field] ?? '';
  const old = before?.questions ?? [], fresh = next?.questions ?? [];
  const place = (row: { q: string; a: string }) => old.findIndex(other => other.q === row.q && other.a === row.a);
  if (same) changed.questions = agent.questions.map(row => fresh[place(row)] ?? row);
  else {
    const own = agent.questions.filter(row => place(row) < 0), there = new Set(own.map(row => row.q));
    changed.questions = [...own, ...fresh.filter(row => !there.has(row.q))].slice(0, MOST_QUESTIONS);
  }
  if (ready && (wasEmpty || (agent.ready && agent.speech === SPEECH[agent.ready.language]))) changed.speech = SPEECH[ready.language];
  return changed;
}
/** The part of a start that a visitor would hear now: without anything that is still open, as the server does it. */
export const spokenOf = (start: AgentStart) => ({ opening: openPlaces(start.opening).length ? '' : start.opening, questions: start.questions.filter(({ q, a }) => !openPlaces(q, a).length) });
/** The names of the places that are still open in these texts. */
export const openPlaces = (...texts: string[]) => [...new Set(texts.flatMap(text => [...text.matchAll(/\[✎\s?([^\]]+)\]/g)].map(([, label]) => label)))];
/** Fills an open place in a text that somebody already changed, where the ready text can no longer be put back as a whole. */
export function fillPlace(agent: AgentSettings, label: string, value: string): AgentSettings {
  const word = value.trim().slice(0, BLANK_LETTERS), fill = (text: string) => (word ? text.split(openPlace(label)).join(word) : text);
  return { ...agent, opening: fill(agent.opening), business: fill(agent.business), policies: fill(agent.policies), rules: fill(agent.rules), questions: agent.questions.map(({ q, a }) => ({ q: fill(q), a: fill(a) })) };
}
