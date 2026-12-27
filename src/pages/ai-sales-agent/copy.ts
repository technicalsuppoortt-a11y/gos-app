import { createContext, useContext, useEffect, useMemo, useSyncExternalStore } from 'react';
import i18n from '../../i18n/i18n';
import { uiDirection, useUILanguage } from '../../i18n/display';
import type { Language } from '../../store/slices/uiSlice';

/** The visitor's page follows the visitor's own choice, so it never changes the dashboard's language. */
export const CopyLanguage = createContext<Language | null>(null);

type Values = Record<string, string | number>;
const fill = (text: string, values?: Values) => (values ? text.replace(/\{(\w+)\}/g, (all, key: string) => String(values[key] ?? all)) : text);

/** Dutch and German live in their own files, keyed by the English text, and load only for the people who read them. */
type Words = Readonly<Record<string, string>>;
const files: Partial<Record<Language, () => Promise<{ default: Words }>>> = { nl: () => import('./locales/nl.json'), de: () => import('./locales/de.json') };
const words: Partial<Record<Language, Words>> = {};
const readers = new Set<() => void>();
const subscribe = (read: () => void) => { readers.add(read); return () => { readers.delete(read); }; };

function loadWords(language: Language): void {
  const file = files[language];
  if (!file || words[language]) return;
  words[language] = {}; // English shows until the file arrives.
  file().then(loaded => { words[language] = loaded.default; readers.forEach(read => read()); }, () => { delete words[language]; });
}

// Asks for the reader's file before the first page draws.
loadWords((i18n.language ?? '').slice(0, 2) as Language);

/** English and Arabic side by side. Dutch and German come from their files, and English shows where one has no entry. */
export function useCopy() {
  useUILanguage(); // Draws the page again when the language changes.
  const chosen = useContext(CopyLanguage);
  // The hook's own value can still say English just after an Arabic page is reloaded.
  const language = (chosen ?? (uiDirection() === 'rtl' ? 'ar' : i18n.language.slice(0, 2))) as Language;
  const own = useSyncExternalStore(subscribe, () => words[language]);
  useEffect(() => loadWords(language), [language]);
  return useMemo(() => {
    const ar = language === 'ar';
    return { ar, language, t: (en: string, arabic: string, values?: Values) => fill(ar ? arabic : own?.[en] ?? en, values) };
  }, [language, own]);
}
export type Copy = ReturnType<typeof useCopy>['t'];

/** The same for a language that nobody on this page reads, such as for a film that is saved in Dutch. */
export async function copyIn(language: Language): Promise<Copy> {
  const own = (await files[language]?.())?.default;
  return (en, arabic, values) => fill(language === 'ar' ? arabic : own?.[en] ?? en, values);
}
