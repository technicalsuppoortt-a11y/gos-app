import { useEffect, useId, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Loader2, Sparkles, X } from 'lucide-react';
import { localeDirection } from '../../i18n/initialLocale';
import type { Language } from '../../store/slices/uiSlice';
import { useCopy } from './copy';
import { blanksIn, shownFrom, type DeskSettings, type FolderItem } from './desk';
import { secureUrl } from './format';
import { KindPicker } from './KindPicker';
import { agentFrom, BLANK_LETTERS, isBlankAgent, itemsFrom, loadTemplates, scriptFrom, spokenOf, withReady, type SetKey, type TemplateTexts, type Values } from './templates';
import { VisitorScreen } from './VisitorScreen';

const MOST_STEPS = 20;
type Patch = Pick<DeskSettings, 'items' | 'script' | 'agent'>;
/** `items`: the places of the chosen slides and offer in the template. */
type Chosen = { items: number[]; script: boolean; agent: boolean };

/** Ready sets for the sales folder: choose a kind of business, fill in what only you know, see it on the customer's screen, and add it. */
export function TemplateGallery({ desk, deskId, busy, error, onAdd, onClose }: { desk: DeskSettings; deskId: string; busy: boolean; error: string; onAdd: (patch: Partial<Patch>, open: number) => void; onClose: () => void }) {
  const { t } = useCopy(), about = useId();
  const [language, setLanguage] = useState<Language>(desk.language);
  const [texts, setTexts] = useState<Partial<Record<Language, TemplateTexts>>>({});
  const [lost, setLost] = useState(false);
  const [key, setKey] = useState<SetKey>(desk.agent.ready?.kind ?? 'services');
  const [values, setValues] = useState<Values>({ business: desk.name, ...desk.agent.ready?.values });
  const [link, setLink] = useState('');
  // A script or an assistant that is already written stays as it is, unless the person asks for more.
  const [chosen, setChosen] = useState<Chosen>({ items: [0, 1, 2, 3], script: !desk.script.length, agent: true });
  const [aiShows, setAiShows] = useState(true);
  const [seen, setSeen] = useState<number | 'script' | 'agent'>(0);
  useEffect(() => {
    if (texts[language]) return;
    let here = true;
    setLost(false);
    loadTemplates(language).then(loaded => { if (here) setTexts(all => ({ ...all, [language]: loaded })); }, () => { if (here) setLost(true); });
    return () => { here = false; };
  }, [language, texts]);

  const all = texts[language], set = all?.sets.find(row => row.key === key);
  const address = secureUrl(link.trim()), badLink = Boolean(link.trim()) && !address.startsWith('https://');
  const items: FolderItem[] = set ? itemsFrom(set, values, badLink ? '' : address).map((item, at) => ({ ...item, id: `ready-${at}`, ai: aiShows })) : [];
  const start = all && set ? agentFrom(all, set, values) : null, heard = start && spokenOf(start), script = all && set ? scriptFrom(all, set) : [];
  const picked = chosen.items.map(at => items[at]).filter(Boolean), open = picked.filter(item => blanksIn(item).length).length;
  const places: (number | 'script' | 'agent')[] = [...items.keys(), 'script', 'agent'], place = places.indexOf(seen);
  const own = Boolean(desk.agent.business || desk.agent.opening || desk.agent.questions.length);

  const add = (event: FormEvent) => {
    event.preventDefault();
    if (!start || badLink) return;
    // The assistant may be answering visitors already, so nothing it says now is replaced here, not even an earlier ready text.
    const ready = !isBlankAgent(desk.agent) && desk.agent.ready || { kind: key, language, values };
    onAdd({
      ...(picked.length ? { items: [...desk.items, ...picked.map(item => ({ ...item, id: crypto.randomUUID().slice(0, 12) }))] } : {}),
      ...(chosen.script ? { script: [...desk.script, ...script].slice(0, MOST_STEPS) } : {}),
      ...(chosen.agent ? { agent: withReady({ ...desk.agent, ready: undefined }, null, start, ready) } : {}),
    }, open);
  };
  const row = (id: number | 'script' | 'agent', on: boolean, name: string, kind: string, turn: () => void) => (
    <li key={id} data-seen={seen === id}>
      <input type="checkbox" checked={on} aria-label={t('Add {name}', 'أضف {name}', { name })} onChange={turn} />
      <button type="button" aria-pressed={seen === id} onClick={() => setSeen(id)}><b><bdi>{name}</bdi></b><small>{kind}</small></button>
    </li>
  );
  const plain = (text: string) => text.replace(/\[✎\s?([^\]]+)\]/g, '$1');

  return (
    <div className="sdk-room sdk-room-over" role="dialog" aria-modal="true" aria-label={t('Ready templates', 'قوالب جاهزة')} onKeyDown={event => { if (event.key === 'Escape') onClose(); }}>
      <form className="sdk-result-card sdk-form sdk-gallery" noValidate onSubmit={add}>
        <header>
          <div><h2>{t('Ready templates', 'قوالب جاهزة')}</h2><p>{t('Choose your kind of business, fill in your details and see how it looks. You can change every word later.', 'اختر نوع نشاطك، واكتب بياناتك، وشاهد الشكل قبل الإضافة. يمكنك تغيير كل كلمة لاحقًا.')}</p></div>
          <button type="button" className="slv-close" aria-label={t('Close', 'إغلاق')} onClick={onClose}><X size={18} /></button>
        </header>

        <KindPicker focus kind={key} language={language} onLanguage={setLanguage} onKind={kind => { setKey(kind); setSeen(0); setChosen(now => ({ ...now, items: [0, 1, 2, 3] })); }} />

        {lost ? <p className="sac-error" role="alert">{t('The templates could not load. Check your internet, then open this window again.', 'تعذر تحميل القوالب. تحقق من الإنترنت ثم افتح هذه النافذة مرة أخرى.')}</p> : !set || !heard ? <p className="sdk-loading" role="status"><Loader2 size={22} className="sac-spin" />{t('Loading', 'جارٍ التحميل')}</p> : <>
          <section className="sdk-gallery-seen" aria-label={t('Preview', 'معاينة')}>
            {seen === 'script' ? <div className="sdk-gallery-script"><p className="sdk-info">{t('Only your team sees this, step by step, during the call.', 'يراه فريقك فقط، خطوة بخطوة، أثناء المكالمة.')}</p><ol className="sdk-rows">{script.map((step, at) => <li key={at}><span className="sdk-avatar" aria-hidden="true">{at + 1}</span><div><b dir="auto">{step.title}</b><p dir="auto">{step.text}</p></div></li>)}</ol></div>
              : seen === 'agent' ? <VisitorScreen desk={desk} language={language} talk={{ name: desk.agent.name, opening: heard.opening, questions: heard.questions.slice(0, 4) }} />
              : <VisitorScreen desk={desk} language={language} show={{ ...shownFrom(items[seen], { ...desk, items }, deskId) }} />}
            <div className="sdk-gallery-move">
              <button type="button" className="sac-secondary" disabled={place < 1} onClick={() => setSeen(places[place - 1])}><ArrowLeft size={16} className="slv-flip" />{t('Back', 'السابق')}</button>
              <span>{t('{at} of {count}', '{at} من {count}', { at: place + 1, count: places.length })}</span>
              <button type="button" className="sac-secondary" disabled={place === places.length - 1} onClick={() => setSeen(places[place + 1])}>{t('Next', 'التالي')}<ArrowRight size={16} className="slv-flip" /></button>
            </div>
          </section>

          <div className="sdk-gallery-own">
            <fieldset><legend>{t('Your details', 'بياناتك')}</legend>
              <div className="sdk-two">{set.blanks.map(blank => <label key={blank.key} lang={language}>{blank.label}<input dir={values[blank.key] ? 'auto' : localeDirection(language)} maxLength={BLANK_LETTERS} placeholder={blank.example.replace('{currency}', desk.currency)} value={values[blank.key] ?? ''} onChange={event => setValues(now => ({ ...now, [blank.key]: event.target.value }))} /></label>)}</div>
              <label>{t('Payment or booking link (optional)', 'رابط الدفع أو الحجز (اختياري)')}<input type="url" dir="ltr" placeholder="https://" aria-invalid={badLink} aria-describedby={about} value={link} onChange={event => setLink(event.target.value)} />
                <small id={about} data-wrong={badLink}>{badLink ? t('The link must start with https.', 'يجب أن يبدأ الرابط بـ https.') : t('The offer gets its button when you add a link here, or choose a product later.', 'يظهر زر العرض عندما تضيف رابطًا هنا، أو تختار منتجًا لاحقًا.')}</small></label>
            </fieldset>
            <fieldset><legend>{t('What to add', 'ماذا تضيف')}</legend>
              <ul className="sdk-gallery-list">
                {items.map((item, at) => row(at, chosen.items.includes(at), plain(item.title), item.kind === 'offer' ? t('Offer', 'عرض') : t('Slide', 'شريحة'), () => setChosen(now => ({ ...now, items: now.items.includes(at) ? now.items.filter(other => other !== at) : [...now.items, at].sort() }))))}
                {row('script', chosen.script, t('Sales script', 'نص المبيعات'), desk.script.length ? t('You already have a script. These steps come after it.', 'لديك نص بالفعل. تضاف هذه الخطوات بعده.') : t('For your team: 5 steps', 'لفريقك: 5 خطوات'), () => setChosen(now => ({ ...now, script: !now.script })))}
                {row('agent', chosen.agent, t('What the AI starts with', 'ما يبدأ به المساعد الذكي'), own ? t('Your own texts stay. Only what is empty is filled.', 'نصوصك تبقى كما هي. يُملأ الفارغ فقط.') : t('First words, your business, payment, questions and rules', 'أول كلامه ونشاطك والدفع والأسئلة والقواعد'), () => setChosen(now => ({ ...now, agent: !now.agent })))}
              </ul>
              <label className="sdk-check"><input type="checkbox" checked={aiShows} onChange={event => setAiShows(event.target.checked)} /><span>{t('The AI assistant may show these slides and this offer by itself', 'يمكن للمساعد الذكي عرض هذه الشرائح وهذا العرض بنفسه')}</span></label>
            </fieldset>
          </div>
        </>}

        <footer>
          {error && <p className="sac-error" role="alert">{error}</p>}
          {open > 0 && <p className="sdk-gallery-open"><Sparkles size={16} aria-hidden="true" />{t('Dashed words are yours to fill in, now or later. Nobody can show that slide or offer until then.', 'الكلمات المحددة بخط متقطع تكتبها أنت، الآن أو لاحقًا. ولا يمكن لأحد عرض هذه الشريحة أو العرض قبل ذلك.')}</p>}
          <button type="submit" className="sac-primary" disabled={busy || !set || badLink || !picked.length && !chosen.script && !chosen.agent}>{busy && <Loader2 size={16} className="sac-spin" />}{t('Add to my sales folder', 'أضف إلى مجلد المبيعات')}</button>
          <button type="button" className="sac-secondary" onClick={onClose}>{t('Cancel', 'إلغاء')}</button>
        </footer>
      </form>
    </div>
  );
}
