import { useEffect, useRef, useState } from 'react';
import { Camera, Download, ExternalLink, Film, Loader2, Trash2, Upload, X } from 'lucide-react';
import { ref, updateMetadata } from 'firebase/storage';
import { storage } from '../../backend/firebase';
import { uploadWorkspaceMediaFile } from '../../backend/mediaStorage';
import { LOCALE_OPTIONS } from '../../i18n/initialLocale';
import type { Language } from '../../store/slices/uiSlice';
import { copyIn, useCopy, type Copy } from './copy';
import { pageLink, type DeskSettings, type FilmSetting } from './desk';
import { deviceWords } from './JoinSwitches';
import { canMakeFilm, filmFrom, filmFromFile, LEAST_SECONDS, MOST_SECONDS, RECORD_SECONDS, saveShortFilm, type FilmProblem, type PreparedFilm } from './filmTools';
import { mediaProblem, openMedia, stopMedia } from './media';
import { Row, Switch } from './SettingsParts';
import { filmColors, filmWords } from './ShortFilm';
import { StreamVideo } from './StreamVideo';

type Look = DeskSettings['page'];
const NO_FILM: FilmSetting = { kind: 'none', url: '', poster: '', wide: false, seconds: 0, name: '' };
const problemText = (error: unknown, t: Copy): string => {
  const problem = (error as { problem?: FilmProblem })?.problem;
  return problem === 'short' ? t('The film is too short. It needs {count} seconds or more.', 'الفيديو قصير جدًا. يجب أن يكون {count} ثوانٍ أو أكثر.', { count: LEAST_SECONDS })
    : problem === 'unreadable' ? t('This browser cannot open that film. Try an MP4 file.', 'لا يستطيع هذا المتصفح فتح الفيديو. جرّب ملف MP4.')
    : problem === 'unsupported' ? t('This browser cannot make films. Use Chrome or Edge on a computer.', 'لا يستطيع هذا المتصفح إنشاء فيديو. استخدم Chrome أو Edge على الكمبيوتر.')
    : problem === 'busy' ? t('Your computer was too busy, so parts of the film are missing. Close other programs and try again.', 'كان جهازك مشغولًا جدًا، لذلك نقصت أجزاء من الفيديو. أغلق البرامج الأخرى وحاول مرة أخرى.')
    : (error as Error)?.message || t('It did not work. Try again.', 'لم تنجح العملية. حاول مرة أخرى.');
};
/** The name of a film never changes, so browsers may keep it. Without this it is fetched again on every visit. */
async function keepable(path?: string) {
  try { if (path) await updateMetadata(ref(storage, path), { cacheControl: 'public, max-age=31536000, immutable' }); } catch { /* It still plays. It is only fetched more often. */ }
}

/** How the visitor's page looks: with or without movement, whose picture is on it, and which parts it has. */
export function PageCard({ desk, onChange }: { desk: DeskSettings; onChange: (page: Look) => void }) {
  const { t } = useCopy(), { page } = desk, { film } = page;
  const set = (patch: Partial<Look>) => onChange({ ...page, ...patch });
  // Somebody who looks at another choice and comes back still has their own film.
  const [own, setOwn] = useState<FilmSetting | null>(film.kind === 'own' ? film : null), [adding, setAdding] = useState(film.kind === 'own' && !film.url);
  const pick = (kind: FilmSetting['kind']) => { setAdding(kind === 'own' && !own); if (kind !== 'own') set({ film: { ...NO_FILM, kind } }); else if (own) set({ film: own }); };
  const keep = (next: FilmSetting) => { setOwn(next); setAdding(false); set({ film: next }); };
  return (
    <section className="sac-card">
      <header className="sdk-team-head"><h2>{t('How the page looks', 'شكل الصفحة')}</h2><a className="sac-secondary" href={pageLink(desk.slug)} target="_blank" rel="noreferrer"><ExternalLink size={16} />{t('See the page', 'شاهد الصفحة')}</a></header>
      <Row title={t('Page with movement', 'صفحة متحركة')} text={page.lively ? t('A moving picture, your steps and the parts below. It stays still for people who asked their device for less motion.', 'صورة متحركة وخطوات المكالمة والأجزاء التالية. وتبقى ثابتة لمن طلب من جهازه تقليل الحركة.') : t('Visitors get the quiet page: the button and your text.', 'يرى الزوار الصفحة الهادئة: الزر والنص فقط.')}><Switch on={page.lively} label={t('Page with movement', 'صفحة متحركة')} onChange={lively => set({ lively })} /></Row>
      {page.lively && <>
        <Row title={t('Who is in the picture', 'من يظهر في الصورة')} text={film.kind === 'own' || adding ? t('A short film without sound, of a person who agreed to be on your page. It always says that it is recorded.', 'فيديو قصير بدون صوت لشخص وافق على الظهور في صفحتك. ويظهر دائمًا أنه مسجل.') : film.kind === 'ready' ? t('An actor, not someone from your team. The page says so.', 'ممثل وليس شخصًا من فريقك، والصفحة توضح ذلك.') : film.kind === 'drawing' ? t('A drawn salesperson who moves and talks.', 'رسم لموظف مبيعات يتحرك ويتحدث.') : t('A sales meeting with your team and a customer, side by side. The page calls it an example.', 'اجتماع مبيعات يظهر فيه فريقك والعميل جنبًا إلى جنب. والصفحة توضح أنها صورة توضيحية.')}>
          <select aria-label={t('Who is in the picture', 'من يظهر في الصورة')} value={adding ? 'own' : film.kind} onChange={event => pick(event.target.value as FilmSetting['kind'])}>
            <option value="none">{t('Two people and AI', 'شخصان وذكاء اصطناعي')}</option>
            <option value="ready">{t('Film with an actor', 'فيديو مع ممثل')}</option>
            <option value="drawing">{t('A drawing', 'رسم')}</option>
            <option value="own">{t('Your own film', 'فيديو خاص بك')}</option>
          </select></Row>
        {(adding || film.kind === 'own') && <OwnFilm film={adding ? null : film} onFilm={keep} onRemove={() => { setOwn(null); setAdding(true); set({ film: NO_FILM }); }} />}
        <Row title={t('40-second film', 'فيديو 40 ثانية')} text={t('Shows how a call works, in your colour and in the visitor\'s language.', 'يشرح كيف تتم المكالمة، بلونك وبلغة الزائر.')}><Switch on={page.explainer} label={t('40-second film', 'فيديو 40 ثانية')} onChange={explainer => set({ explainer })} /></Row>
        <SaveShortFilm desk={desk} />
        <Row title={t('3D phone', 'هاتف ثلاثي الأبعاد')} text={t('Turns as people scroll and shows what they see in a call.', 'يدور مع التمرير ويعرض ما يراه الزائر في المكالمة.')}><Switch on={page.phone} label={t('3D phone', 'هاتف ثلاثي الأبعاد')} onChange={phone => set({ phone })} /></Row>
        <Row title={t('Compare it with the quiet page', 'قارنها بالصفحة الهادئة')} text={t('Half of your visitors get the quiet page. Results shows which one brings more calls.', 'يرى نصف زوارك الصفحة الهادئة، وتعرض صفحة النتائج أيهما يجلب مكالمات أكثر.')}><Switch on={page.compare} label={t('Compare it with the quiet page', 'قارنها بالصفحة الهادئة')} onChange={compare => set({ compare })} /></Row>
      </>}
    </section>
  );
}

function OwnFilm({ film, onFilm, onRemove }: { film: FilmSetting | null; onFilm: (film: FilmSetting) => void; onRemove: () => void }) {
  const { t } = useCopy(), input = useRef<HTMLInputElement>(null), stop = useRef<AbortController | null>(null);
  const [camera, setCamera] = useState(false), [work, setWork] = useState<{ name: 'making' | 'saving'; part: number } | null>(null), [error, setError] = useState('');
  useEffect(() => () => stop.current?.abort(), []);
  const save = async ({ film: file, poster, wide, seconds }: PreparedFilm) => {
    setWork({ name: 'saving', part: 0 });
    const name = t('Film on the live page', 'فيديو صفحة المكالمات'), [video, picture] = await Promise.all([
      uploadWorkspaceMediaFile(file, { customName: name, category: 'AI Sales Agent', onProgress: percent => setWork({ name: 'saving', part: percent / 100 }) }),
      uploadWorkspaceMediaFile(poster, { customName: `${name} (${t('picture', 'صورة')})`, category: 'AI Sales Agent' }),
    ]);
    await Promise.all([keepable(video.storagePath), keepable(picture.storagePath)]);
    onFilm({ kind: 'own', url: video.url, poster: picture.url, wide, seconds, name: film?.name ?? '' });
  };
  const add = async (make: (signal: AbortSignal) => Promise<PreparedFilm>) => {
    const control = stop.current = new AbortController();
    setError('');
    try { await save(await make(control.signal)); setCamera(false); } catch (failure) { if (!control.signal.aborted) setError(problemText(failure, t)); } finally { if (!control.signal.aborted) setWork(null); }
  };
  const pick = (file: File | undefined) => { if (file) { setWork({ name: 'making', part: 0 }); void add(signal => filmFromFile(file, { signal, progress: part => setWork({ name: 'making', part }) })); } };
  if (camera) return <FilmCamera busy={work?.name === 'saving'} error={error} onClose={() => { setCamera(false); setError(''); }} onFilm={prepared => add(async () => prepared)} />;
  return (
    <div className="sdk-film">
      {film?.url && <video key={film.url} src={film.url} poster={film.poster} muted loop autoPlay playsInline data-wide={film.wide} aria-label={t('Your film', 'الفيديو الخاص بك')} />}
      <div>
        {film?.url && <label className="sdk-under">{t('Name on the film (optional)', 'الاسم على الفيديو (اختياري)')}<input maxLength={60} dir="auto" value={film.name} onChange={event => onFilm({ ...film, name: event.target.value })} /></label>}
        {work ? <p className="sdk-work" role="status"><Loader2 size={17} className="sac-spin" />{work.name === 'making' ? t('Making the film small. Keep this page open.', 'نصغّر حجم الفيديو. اترك هذه الصفحة مفتوحة.') : t('Saving in your Media Storage', 'جارٍ الحفظ في مكتبة الوسائط')} <span dir="ltr">{Math.round(work.part * 100)}%</span></p> : <div className="sdk-row-actions">
          <button type="button" className="sac-secondary" onClick={() => { setError(''); setCamera(true); }}><Camera size={16} />{t('Record {count} seconds', 'سجّل {count} ثوانٍ', { count: RECORD_SECONDS })}</button>
          <button type="button" className="sac-secondary" onClick={() => input.current?.click()}><Upload size={16} />{t('Choose a file', 'اختر ملفًا')}</button>
          {film?.url && <button type="button" className="sdk-icon" aria-label={t('Remove the film', 'إزالة الفيديو')} onClick={onRemove}><Trash2 size={16} /></button>}
        </div>}
        <input ref={input} type="file" accept="video/*" hidden onChange={event => { pick(event.target.files?.[0]); event.target.value = ''; }} />
        {error && <p className="sac-error" role="alert">{error}</p>}
        <p className="sdk-hint">{film?.url ? t('Save the settings to show it on your page.', 'احفظ الإعدادات ليظهر في صفحتك.') : t('We use the first {count} seconds and remove the sound. Look into the camera and talk as if to a customer.', 'نستخدم أول {count} ثانية ونحذف الصوت. انظر إلى الكاميرا وتحدث كأنك أمام عميل.', { count: MOST_SECONDS })}</p>
      </div>
    </div>
  );
}

/** Counts down from three, then films without sound. */
function FilmCamera({ busy, error, onFilm, onClose }: { busy: boolean; error: string; onFilm: (film: PreparedFilm) => Promise<void>; onClose: () => void }) {
  const { t } = useCopy(), box = useRef<HTMLDivElement>(null), stop = useRef<AbortController | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null), [problem, setProblem] = useState(''), [count, setCount] = useState(0), [part, setPart] = useState<number | null>(null);
  useEffect(() => {
    let current = true, opened: MediaStream | null = null;
    openMedia({ camera: true, mic: false }).then(next => { opened = next; if (current) setStream(next); else stopMedia(next); }).catch(failure => { if (current) setProblem(deviceWords(mediaProblem(failure), t)); });
    return () => { current = false; stop.current?.abort(); stopMedia(opened); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the camera opens once
  }, []);
  const start = async () => {
    const video = box.current?.querySelector('video'), control = stop.current = new AbortController();
    if (!video) return;
    setProblem('');
    try {
      for (const left of [3, 2, 1]) { setCount(left); await new Promise(resolve => setTimeout(resolve, 1000)); if (control.signal.aborted) return; }
      setCount(0); setPart(0);
      await onFilm(await filmFrom(video, RECORD_SECONDS, { signal: control.signal, progress: setPart }));
    } catch (failure) { if (!control.signal.aborted) setProblem(problemText(failure, t)); } finally { if (!control.signal.aborted) { setCount(0); setPart(null); } }
  };
  return (
    <div className="sdk-film-camera" ref={box}>
      <div>{stream ? <StreamVideo stream={stream} muted className="sdk-film-self" /> : <span>{problem ? <Film size={28} /> : <Loader2 size={24} className="sac-spin" />}</span>}
        {count > 0 && <b role="status">{count}</b>}{part !== null && !busy && <i style={{ inlineSize: `${part * 100}%` }} />}</div>
      {(problem || error) && <p className="sac-error" role="alert">{problem || error}</p>}
      <div className="sdk-row-actions">
        <button type="button" className="sac-primary" disabled={!stream || count > 0 || part !== null || busy} onClick={() => void start()}>{busy ? <Loader2 size={16} className="sac-spin" /> : <Camera size={16} />}{busy ? t('Saving in your Media Storage', 'جارٍ الحفظ في مكتبة الوسائط') : part !== null ? t('Recording', 'جارٍ التسجيل') : t('Start in 3 seconds', 'ابدأ بعد 3 ثوانٍ')}</button>
        {!busy && <button type="button" className="sac-secondary" onClick={onClose}><X size={16} />{t('Cancel', 'إلغاء')}</button>}
      </div>
    </div>
  );
}

/** The 40-second film as a file of their own, to use anywhere. */
function SaveShortFilm({ desk }: { desk: DeskSettings }) {
  const { t } = useCopy(), stop = useRef<AbortController | null>(null);
  const [language, setLanguage] = useState<Language>(desk.language), [shape, setShape] = useState<'wide' | 'tall'>('wide'), [part, setPart] = useState<number | null>(null), [error, setError] = useState('');
  useEffect(() => () => stop.current?.abort(), []);
  if (!canMakeFilm()) return null;
  const make = async () => {
    const control = stop.current = new AbortController();
    setError(''); setPart(0);
    try {
      const words = filmWords(await copyIn(language), language, desk.name || 'UpKlick', desk.agent.on && desk.agent.first);
      const file = await saveShortFilm(words, filmColors(desk.color), shape, { signal: control.signal, progress: setPart });
      const link = document.createElement('a'), url = URL.createObjectURL(file);
      link.href = url; link.download = `how-a-call-works-${language}-${shape}.${file.type === 'video/mp4' ? 'mp4' : 'webm'}`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (failure) { if (!control.signal.aborted) setError(problemText(failure, t)); } finally { setPart(null); }
  };
  return (
    <details className="sdk-under sdk-save-film"><summary>{t('Save it as a video file', 'احفظه كملف فيديو')}</summary>
      <div className="sdk-row-actions">
        <select aria-label={t('Language', 'اللغة')} value={language} disabled={part !== null} onChange={event => setLanguage(event.target.value as Language)}>{LOCALE_OPTIONS.map(option => <option key={option.code} value={option.code}>{option.nativeLabel}</option>)}</select>
        <select aria-label={t('Shape', 'الشكل')} value={shape} disabled={part !== null} onChange={event => setShape(event.target.value as 'wide' | 'tall')}><option value="wide">{t('Wide, for websites', 'عريض للمواقع')}</option><option value="tall">{t('Tall, for phones', 'طولي للهواتف')}</option></select>
        {part === null ? <button type="button" className="sac-secondary" onClick={() => void make()}><Download size={16} />{t('Make the file', 'أنشئ الملف')}</button>
          : <button type="button" className="sac-secondary" onClick={() => stop.current?.abort()}><X size={16} />{t('Stop', 'إيقاف')} <span dir="ltr">{Math.round(part * 100)}%</span></button>}
      </div>
      <small>{part === null ? t('It takes 40 seconds, has no sound, and is yours to use anywhere.', 'يستغرق 40 ثانية وبدون صوت، ويمكنك استخدامه في أي مكان.') : t('Keep this page open and in front.', 'اترك هذه الصفحة مفتوحة وفي المقدمة.')}</small>
      {error && <p className="sac-error" role="alert">{error}</p>}
    </details>
  );
}
