import { useEffect, useId, useState, type ChangeEvent, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Loader2, Sparkles, X } from 'lucide-react';
import { localeDirection } from '../../i18n/initialLocale';
import type { Language } from '../../store/slices/uiSlice';
import { useAiOpen } from './aiOpen';
import { useCopy } from './copy';
import { blanksIn, shownFrom, type DeskSettings, type FolderItem } from './desk';
import { secureUrl } from './format';
import { KindPicker } from './KindPicker';
import { agentBlanks, agentFrom, BLANK_LETTERS, blanksOf, isBlankAgent, itemsFrom, itemsOf, loadTemplates, scriptFrom, spokenOf, withReady, type Blank, type SetKey, type TemplateTexts, type Values } from './templates';
import { VisitorScreen } from './VisitorScreen';

const MOST_STEPS = 20;
type Patch = Pick<DeskSettings, 'items' | 'script' | 'agent'>;
/** `items`: the places of the chosen slides and offer in the template. `script`: which one of the ready scripts, if any. */
type Chosen = { items: number[]; script: number | null; agent: boolean };
type Place = number | 'agent' | `script-${number}`;
/** A set starts with its own slides and offer. The slides for any business are there for who wants more. */
const OWN_ITEMS = [0, 1, 2, 3];

/** Ready sets for the sales folder: choose a kind of business, fill in what only you know, see it on the customer's screen, and add it. */
export function TemplateGallery({ desk, deskId, busy, error, onAdd, onClose }: { desk: DeskSettings; deskId: string; busy: boolean; error: string; onAdd: (patch: Partial<Patch>, open: number) => void; onClose: () => void }) {
  const { t } = useCopy(), about = useId(), withAi = useAiOpen();
  const [language, setLanguage] = useState<Language>(desk.language);
  const [texts, setTexts] = useState<Partial<Record<Language, TemplateTexts>>>({});
  const [lost, setLost] = useState(false);
  const [key, setKey] = useState<SetKey>(desk.agent.ready?.kind ?? 'services');
  const [values, setValues] = useState<Values>({ business: desk.name, ...desk.agent.ready?.values });
  const [link, setLink] = useState('');
  // A script or an assistant that is already written stays as it is, unless the person asks for more.
  const [chosen, setChosen] = useState<Chosen>({ items: OWN_ITEMS, script: desk.script.length ? null : 0, agent: true });
  const [aiShows, setAiShows] = useState(true);
  const [seen, setSeen] = useState<Place>(0);
  useEffect(() => {
    if (texts[language]) return;
    let here = true;
    setLost(false);
    loadTemplates(language).then(loaded => { if (here) setTexts(all => ({ ...all, [language]: loaded })); }, () => { if (here) setLost(true); });
    return () => { here = false; };
  }, [language, texts]);

  const all = texts[language], set = all?.sets.find(row => row.key === key);
  const address = secureUrl(link.trim()), badLink = Boolean(link.trim()) && !address.startsWith('https://');
  const offered = all && set ? itemsOf(all, set) : [];
  const items: FolderItem[] = all && set ? itemsFrom(all, set, values, badLink ? '' : address).map((item, at) => ({ ...item, id: `ready-${at}`, ai: withAi && aiShows })) : [];
  const start = all && set ? agentFrom(all, set, values) : null, heard = start && spokenOf(start), scripts = all?.scripts ?? [];
  const shownScript = typeof seen === 'string' && seen !== 'agent' ? Number(seen.slice(7)) : null, steps = all && set && shownScript !== null ? scriptFrom(all, set, shownScript) : [];
  const picked = chosen.items.map(at => items[at]).filter(Boolean), open = picked.filter(item => blanksIn(item).length).length;
  const places: Place[] = [...items.keys(), ...scripts.map((_, at): Place => `script-${at}`), ...(withAi ? ['agent' as const] : [])], place = places.indexOf(seen);
  // Next to the set's own details only what the added slides ask for, and the slide that is on the screen now.
  const more = all && set ? blanksOf(all, set, offered.filter((_, at) => at >= set.items.length && (chosen.items.includes(at) || seen === at))).filter(blank => !set.blanks.includes(blank)) : [];
  const withAgent = withAi && chosen.agent, own = Boolean(desk.agent.business || desk.agent.opening || desk.agent.questions.length);

  const add = (event: FormEvent) => {
    event.preventDefault();
    if (!all || !set || !start || badLink) return;
    // The assistant may be answering visitors already, so nothing it says now is replaced here, not even an earlier ready text.
    const ready = !isBlankAgent(desk.agent) && desk.agent.ready || { kind: key, language, values: Object.fromEntries(agentBlanks(all, set).filter(blank => values[blank.key]).map(blank => [blank.key, values[blank.key]])) };
    onAdd({
      ...(picked.length ? { items: [...desk.items, ...picked.map(item => ({ ...item, id: crypto.randomUUID().slice(0, 12) }))] } : {}),
      ...(chosen.script !== null ? { script: [...desk.script, ...scriptFrom(all, set, chosen.script)].slice(0, MOST_STEPS) } : {}),
      ...(withAgent ? { agent: withReady({ ...desk.agent, ready: undefined }, null, start, ready) } : {}),
    }, open);
  };
  const row = (id: Place, on: boolean, name: string, kind: string, turn: () => void) => (
    <li key={id} data-seen={seen === id}>
      <input type="checkbox" checked={on} aria-label={t('Add {name}', 'أضف {name}', { name })} onChange={turn} />
      <button type="button" aria-pressed={seen === id} onClick={() => setSeen(id)}><b><bdi>{name}</bdi></b><small>{kind}</small></button>
    </li>
  );
  // A name that is only an open place shows what goes there. Inside a sentence three dots read better.
  const plain = (text: string) => text.replace(/^\[✎\s?([^\]]+)\]$/, '$1').replace(/\[✎[^\]]*\]/g, '…');
  const itemRows = (from: number, to?: number) => items.slice(from, to).map((item, index) => row(from + index, chosen.items.includes(from + index), plain(item.title), item.kind === 'offer' ? t('Offer', 'عرض') : offered[from + index].note ?? t('Slide', 'شريحة'),
    () => setChosen(now => ({ ...now, items: now.items.includes(from + index) ? now.items.filter(other => other !== from + index) : [...now.items, from + index].sort((one, two) => one - two) }))));
  const field = (blank: Blank) => {
    const about = {
      dir: values[blank.key] ? 'auto' : localeDirection(language), maxLength: blank.letters ?? BLANK_LETTERS, placeholder: blank.example.replace('{currency}', desk.currency), value: values[blank.key] ?? '',
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => { const { value } = event.target; setValues(now => ({ ...now, [blank.key]: value })); },
    };
    return <label key={blank.key} lang={language} data-long={Boolean(blank.letters)}>{blank.label}{blank.letters ? <textarea rows={2} {...about} /> : <input {...about} />}</label>;
  };

  return (
    <div className="sdk-room sdk-room-over" role="dialog" aria-modal="true" aria-label={t('Ready templates', 'قوالب جاهزة')} onKeyDown={event => { if (event.key === 'Escape') onClose(); }}>
      <form className="sdk-result-card sdk-form sdk-gallery" noValidate onSubmit={add}>
        <header>
          <div><h2>{t('Ready templates', 'قوالب جاهزة')}</h2><p>{t('Choose your kind of business, fill in your details and see how it looks. You can change every word later.', 'اختر نوع نشاطك، واكتب بياناتك، وشاهد الشكل قبل الإضافة. يمكنك تغيير كل كلمة لاحقًا.')}</p></div>
          <button type="button" className="slv-close" aria-label={t('Close', 'إغلاق')} onClick={onClose}><X size={18} /></button>
        </header>

        <KindPicker focus kind={key} language={language} onLanguage={setLanguage} onKind={kind => { setKey(kind); setSeen(0); setChosen(now => ({ ...now, items: OWN_ITEMS })); }} />

        {lost ? <p className="sac-error" role="alert">{t('The templates could not load. Check your internet, then open this window again.', 'تعذر تحميل القوالب. تحقق من الإنترنت ثم افتح هذه النافذة مرة أخرى.')}</p> : !set || !heard ? <p className="sdk-loading" role="status"><Loader2 size={22} className="sac-spin" />{t('Loading', 'جارٍ التحميل')}</p> : <>
          <section className="sdk-gallery-seen" aria-label={t('Preview', 'معاينة')}>
            {shownScript !== null ? <div className="sdk-gallery-script"><p className="sdk-info">{t('Only your team sees this, step by step, during the call.', 'يراه فريقك فقط، خطوة بخطوة، أثناء المكالمة.')}</p><ol className="sdk-rows">{steps.map((step, at) => <li key={at}><span className="sdk-avatar" aria-hidden="true">{at + 1}</span><div><b dir="auto">{step.title}</b><p dir="auto">{step.text}</p></div></li>)}</ol></div>
              : seen === 'agent' ? <VisitorScreen desk={desk} language={language} talk={{ name: desk.agent.name, opening: heard.opening, questions: heard.questions.slice(0, 4) }} />
              : typeof seen === 'number' && <VisitorScreen desk={desk} language={language} show={{ ...shownFrom(items[seen], { ...desk, items }, deskId) }} />}
            <div className="sdk-gallery-move">
              <button type="button" className="sac-secondary" disabled={place < 1} onClick={() => setSeen(places[place - 1])}><ArrowLeft size={16} className="slv-flip" />{t('Back', 'السابق')}</button>
              <span>{t('{at} of {count}', '{at} من {count}', { at: place + 1, count: places.length })}</span>
              <button type="button" className="sac-secondary" disabled={place === places.length - 1} onClick={() => setSeen(places[place + 1])}>{t('Next', 'التالي')}<ArrowRight size={16} className="slv-flip" /></button>
            </div>
          </section>

          <div className="sdk-gallery-own">
            <fieldset><legend>{t('Your details', 'بياناتك')}</legend>
              <div className="sdk-two">{set.blanks.map(field)}</div>
              {more.length > 0 && <><p className="sdk-gallery-more">{t('For the slides you chose below', 'للشرائح التي اخترتها بالأسفل')}</p><div className="sdk-two">{more.map(field)}</div></>}
              <label>{t('Payment or booking link (optional)', 'رابط الدفع أو الحجز (اختياري)')}<input type="url" dir="ltr" placeholder="https://" aria-invalid={badLink} aria-describedby={about} value={link} onChange={event => setLink(event.target.value)} />
                <small id={about} data-wrong={badLink}>{badLink ? t('The link must start with https.', 'يجب أن يبدأ الرابط بـ https.') : t('The offer gets its button when you add a link here, or choose a product later.', 'يظهر زر العرض عندما تضيف رابطًا هنا، أو تختار منتجًا لاحقًا.')}</small></label>
            </fieldset>
            <fieldset><legend>{t('What to add', 'ماذا تضيف')}</legend>
              <ul className="sdk-gallery-list">
                <li className="sdk-gallery-group">{t('For your kind of business', 'لنوع نشاطك')}</li>
                {itemRows(0, set.items.length)}
                <li className="sdk-gallery-group">{t('For any business', 'لأي نشاط')}</li>
                {itemRows(set.items.length)}
                <li className="sdk-gallery-group">{t('Sales script, choose one', 'نص المبيعات، اختر واحدًا')}{desk.script.length > 0 && <small>{t('You already have a script. These steps come after it.', 'لديك نص بالفعل. تضاف هذه الخطوات بعده.')}</small>}</li>
                {scripts.map((script, at) => row(`script-${at}`, chosen.script === at, script.name, t('For your team: {count} steps', 'لفريقك: {count} خطوات', { count: script.steps.length }), () => setChosen(now => ({ ...now, script: now.script === at ? null : at }))))}
                {withAi && <li className="sdk-gallery-group">{t('AI assistant', 'المساعد الذكي')}</li>}
                {withAi && row('agent', chosen.agent, t('What the AI starts with', 'ما يبدأ به المساعد الذكي'), own ? t('Your own texts stay. Only what is empty is filled.', 'نصوصك تبقى كما هي. يُملأ الفارغ فقط.') : t('First words, your business, payment, questions and rules', 'أول كلامه ونشاطك والدفع والأسئلة والقواعد'), () => setChosen(now => ({ ...now, agent: !now.agent })))}
              </ul>
              {withAi && <label className="sdk-check"><input type="checkbox" checked={aiShows} onChange={event => setAiShows(event.target.checked)} /><span>{t('The AI assistant may show these slides and this offer by itself', 'يمكن للمساعد الذكي عرض هذه الشرائح وهذا العرض بنفسه')}</span></label>}
            </fieldset>
          </div>
        </>}

        <footer>
          {error && <p className="sac-error" role="alert">{error}</p>}
          {open > 0 && <p className="sdk-gallery-open"><Sparkles size={16} aria-hidden="true" />{t('Dashed words are yours to fill in, now or later. Nobody can show that slide or offer until then.', 'الكلمات المحددة بخط متقطع تكتبها أنت، الآن أو لاحقًا. ولا يمكن لأحد عرض هذه الشريحة أو العرض قبل ذلك.')}</p>}
          <button type="submit" className="sac-primary" disabled={busy || !set || badLink || !picked.length && chosen.script === null && !withAgent}>{busy && <Loader2 size={16} className="sac-spin" />}{t('Add to my sales folder', 'أضف إلى مجلد المبيعات')}</button>
          <button type="button" className="sac-secondary" onClick={onClose}>{t('Cancel', 'إلغاء')}</button>
        </footer>
      </form>
    </div>
  );
}
