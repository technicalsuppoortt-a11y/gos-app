import { useEffect, useState } from 'react';
import { Loader2, RotateCcw } from 'lucide-react';
import { localeDirection } from '../../i18n/initialLocale';
import type { Language } from '../../store/slices/uiSlice';
import { useCopy } from './copy';
import type { AgentReady, AgentSettings, DeskSettings } from './desk';
import { KindPicker } from './KindPicker';
import { agentBlanks, BLANK_LETTERS, fillPlace, isBlankAgent, loadTemplates, openPlaces, startOf, withReady, type TemplateTexts } from './templates';

/** Gives the assistant's page its first texts, and puts the account's own details into all of them at once. What people wrote themselves stays as it is. */
export function ReadyTexts({ desk, value, onChange }: { desk: DeskSettings; value: AgentSettings; onChange: (change: (agent: AgentSettings) => AgentSettings) => void }) {
  const { t } = useCopy();
  const { ready } = value, language = ready?.language ?? desk.language;
  const [files, setFiles] = useState<Partial<Record<Language, TemplateTexts>>>({});
  const [lost, setLost] = useState(false);
  const texts = files[language], set = ready && texts?.sets.find(row => row.key === ready.kind);

  const apply = async (next: AgentReady) => {
    try {
      const file = files[next.language] ?? await loadTemplates(next.language);
      setFiles(all => ({ ...all, [next.language]: file }));
      setLost(false);
      onChange(agent => withReady(agent, agent.ready && texts ? startOf(texts, agent.ready) : null, startOf(file, next), next));
    } catch { setLost(true); }
  };
  useEffect(() => {
    let here = true;
    loadTemplates(language).then(file => {
      if (!here) return;
      setFiles(all => ({ ...all, [language]: file }));
      // The first visit: nothing is written yet, so the page opens with ready texts instead of empty fields. Nothing is saved until somebody saves it.
      const first: AgentReady = { kind: 'services', language, values: { business: desk.name } };
      onChange(agent => (agent.ready === undefined && isBlankAgent(agent) ? withReady(agent, null, startOf(file, first), first) : agent));
    }, () => { if (here) setLost(true); });
    return () => { here = false; };
    // Only the language decides which file is needed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language]);

  const values = ready?.values ?? { business: desk.name }, all = [value.opening, value.business, value.policies, value.rules, ...value.questions.flatMap(({ q, a }) => [q, a])];
  const left = openPlaces(...all).length, gaps = [value.opening, value.business, value.policies, value.rules].some(text => !text.trim()) || !value.questions.length;

  return (
    <section className="sac-card">
      <h2>{t('Ready texts for your business', 'نصوص جاهزة لنشاطك')}</h2>
      <p>{ready ? t('The fields below are already filled in. Choose your kind of business, add your details, then read the texts and change what you like.', 'الحقول بالأسفل مكتوبة وجاهزة. اختر نوع نشاطك، واكتب بياناتك، ثم اقرأ النصوص وغيّر ما تريد.')
        : t('Choose your kind of business to fill the empty fields below. What you wrote yourself stays as it is.', 'اختر نوع نشاطك لملء الحقول الفارغة بالأسفل. ما كتبته بنفسك يبقى كما هو.')}</p>
      <div className="sdk-form">
        <KindPicker kind={ready?.kind ?? null} language={language} onKind={kind => void apply({ kind, language, values })} onLanguage={next => void apply({ kind: ready?.kind ?? 'services', language: next, values })} />
        {lost ? <p className="sac-error" role="alert">{t('The ready texts could not load. Check your internet and open this page again.', 'تعذر تحميل النصوص الجاهزة. تحقق من الإنترنت ثم افتح هذه الصفحة مرة أخرى.')}</p>
          : ready && !set ? <p className="sdk-loading" role="status"><Loader2 size={22} className="sac-spin" />{t('Loading', 'جارٍ التحميل')}</p> : ready && texts && set && <>
            <fieldset className="sdk-details"><legend>{t('Your details', 'بياناتك')}</legend>
              <div className="sdk-two">{agentBlanks(texts, set).map(blank => <label key={blank.key} lang={language}>{blank.label}<input dir={values[blank.key] ? 'auto' : localeDirection(language)} maxLength={BLANK_LETTERS} placeholder={blank.example.replace('{currency}', desk.currency)} value={values[blank.key] ?? ''}
                onChange={event => void apply({ ...ready, values: { ...values, [blank.key]: event.target.value } })} onBlur={event => { const word = event.target.value; onChange(agent => fillPlace(agent, blank.label, word)); }} /></label>)}</div>
            </fieldset>
            {left > 0 && <p className="sdk-info">{t('Details still missing: {count}. They look like [✎ …] in the texts. The assistant leaves those sentences out until you fill them in.', 'بيانات ناقصة: {count}. تظهر في النصوص بالشكل [✎ …]. لا يقول المساعد هذه الجمل حتى تكملها.', { count: left })}</p>}
            {isBlankAgent(desk.agent) && <p className="sdk-info">{t('Nothing is saved yet. Press "Save the AI assistant" when you have read the texts.', 'لم يُحفظ شيء بعد. اضغط «حفظ المساعد الذكي» بعد قراءة النصوص.')}</p>}
            <div className="sdk-details-end">
              {gaps && <button type="button" className="sac-secondary" onClick={() => onChange(agent => withReady({ ...agent, ready: undefined }, startOf(texts, ready), startOf(texts, ready), ready))}><RotateCcw size={16} />{t('Fill the empty fields again', 'املأ الحقول الفارغة مرة أخرى')}</button>}
              <button type="button" className="sac-secondary" onClick={() => onChange(agent => withReady(agent, startOf(texts, ready), null, null))}>{t('Remove the ready texts', 'احذف النصوص الجاهزة')}</button>
            </div>
          </>}
      </div>
    </section>
  );
}

/** Under a field: what is still missing in it. It stands inside the field's label and must not become part of its name; the text itself says the same. */
export function StillOpen({ text }: { text: string }) {
  const { t } = useCopy(), open = openPlaces(text);
  return open.length ? <small className="sdk-unfinished" aria-hidden="true">{t('Still missing: {blanks}', 'ما زال ناقصًا: {blanks}', { blanks: open.join(', ') })}</small> : null;
}
