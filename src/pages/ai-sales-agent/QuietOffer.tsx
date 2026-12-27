import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { X } from 'lucide-react';
import type { BuilderPage, BuilderSection } from '../BuilderWorkspace';
import { liveCallLink } from './callLink';
import { brandStyle } from './format';
import { watchHere, type Quiet } from './here';
import './talk-after-form.css';

const WORDS = {
  ar: { free: 'يوجد شخص متاح الآن', talk: 'تحدث معنا', close: 'إغلاق' },
  nl: { free: 'Er is nu iemand vrij', talk: 'Praat met ons', close: 'Sluiten' },
  de: { free: 'Gerade ist jemand frei', talk: 'Sprich mit uns', close: 'Schließen' },
  en: { free: 'Someone is free now', talk: 'Talk to us', close: 'Close' },
};
const PAYING = /checkout|order|payment|upsell|downsell|cart/i;
const pays = (sections: BuilderSection[]): boolean => sections.some(section => ['Checkout', 'Order Form', 'Payment'].includes(section.type) || (section.children ?? []).some(column => pays(column)));
/** A page where people pay. Nobody is disturbed there. */
export const isPaying = (page: BuilderPage, step = '') => PAYING.test(`${step} ${page.stepType ?? ''} ${page.stepCategory ?? ''}`) || pays(page.sections);

/** On a page of the account: says that it is open, and after a while a quiet button when somebody is free. `hold`: not now. */
export function QuietOffer({ tenantId, endpoint, assetId, title, language, hold }: { tenantId: string; endpoint: string; assetId: string; title: string; language: string; hold: boolean }) {
  const [quiet, setQuiet] = useState<Quiet>(null);
  const held = useRef(hold), here = useRef<ReturnType<typeof watchHere> | null>(null);
  useEffect(() => { held.current = hold; }, [hold]);
  useEffect(() => {
    const watch = watchHere({ slug: `~${tenantId}`, endpoint, title, onQuiet: setQuiet, busy: () => held.current });
    here.current = watch;
    return () => { watch.stop(); setQuiet(null); };
  }, [tenantId, endpoint, title]);
  if (!quiet || hold) return null;
  const words = WORDS[language.slice(0, 2) as keyof typeof WORDS] ?? WORDS.en;
  return (
    <aside className="talk-quiet" aria-label={words.free} lang={language} style={brandStyle(quiet.color) as CSSProperties}>
      <i aria-hidden="true" /><span>{words.free}</span>
      <a href={liveCallLink(`~${tenantId}`, { assetId, title, lang: language.slice(0, 2) })} onClick={() => here.current?.did('pressed')}>{words.talk}</a>
      <button type="button" aria-label={words.close} onClick={() => { here.current?.did('closed'); setQuiet(null); }}><X size={16} /></button>
    </aside>
  );
}
