import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Check, ExternalLink, KeyRound, Loader2, Search, Sparkles } from 'lucide-react';
import { callBackend } from '../../backend/firebase';
import { useCopy, type Copy } from './copy';
import { controlError } from './deskText';
import { useSince } from './IncomingCall';
import { COMPANY, type VoiceName } from './voiceLine';
import { Row as Setting, Switch } from './SettingsParts';
import './ai-sales-agent.css';
import './live.css';
import './desk.css';

type Row = { id: string; name: string; email: string; on: boolean; /** The AI is open for them. */ ai: boolean; reps: number | null; minutes: number | null; aiMinutes: number | null; /** How long one test of the assistant may last. */ tryMinutes: number | null; /** How many tests each account gets in all. */ tryTimes: number | null; /** Tests this account started. */ tryUsed?: number; accounts: number; used: number; aiUsed: number };
type LiveNow = { account: string; rep: string; since: number; ai?: boolean };
type View = {
  on: boolean; everyone: boolean; rows: Row[]; live: LiveNow[];
  longestCall?: number; price?: number; currency?: string; /** Accounts may record calls with a picture. */ video?: boolean;
  /** `on`: the AI voice can be used. `keyed`: the platform has a key, for the voice or only for reading and writing. `open`: it opened the AI for this admin. Only the platform sees whose voice it is, and the end of each key. */
  ai: { voice?: VoiceName; keys?: Record<VoiceName, string>; on?: boolean; keyed?: boolean; open?: boolean; price?: number; longest?: number; minutes: number; used?: number; /** The platform pays for turning recordings into text. */ transcripts?: boolean; textKey?: boolean; /** And for translating chats. */ translations?: boolean; /** And for reading films of the Sales folder. */ films?: boolean; /** Tests of the assistant on its own page. `ownTests`: this person may change them. */ tryMinutes?: number; tryTimes?: number; ownTests?: boolean };
  allowed?: boolean; caps?: { reps: number | null; minutes: number | null };
};
type Change = {
  on?: boolean; everyone?: boolean; longestCall?: number; price?: number; video?: boolean; ai?: { voice?: VoiceName; key?: string; price?: number; longest?: number; minutes?: number; transcripts?: boolean; translations?: boolean; films?: boolean; tryMinutes?: number; tryTimes?: number };
  row?: { id: string; on?: boolean; ai?: boolean; reps?: number | null; minutes?: number | null; aiMinutes?: number | null; tryMinutes?: number | null; tryTimes?: number | null };
};
const SHOWN = 50;

/**
 * Who gets the AI Sales Agent, and how much of it. The super admin sees every admin; an admin sees their own accounts.
 * The server decides what each of them may see and change.
 */
export function ControlPage({ scope }: { scope: 'platform' | 'admin' }) {
  const { t } = useCopy(), platform = scope === 'platform';
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState('');
  const [saved, setSaved] = useState(false);
  const [asking, setAsking] = useState(false);
  const [find, setFind] = useState('');
  const [count, setCount] = useState(SHOWN);
  const busy = useRef(0), savedTimer = useRef(0);

  const load = useCallback(async () => {
    const turn = busy.current;
    const next = await callBackend<View>('salesControl', { operation: 'list', view: scope });
    if (busy.current === turn) setView(next); // A change made meanwhile already brought newer numbers.
  }, [scope]);
  useEffect(() => {
    load().catch(failure => setError(controlError(failure, t)));
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void load().catch(() => undefined); }, 30_000);
    return () => { window.clearInterval(timer); window.clearTimeout(savedTimer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for this page
  }, [load]);

  const save = async (what: string, change: Change) => {
    busy.current += 1;
    setSaving(what); setError(''); setSaved(false);
    try {
      setView(await callBackend<View>('salesControl', { operation: 'save', view: scope, ...change }));
      setSaved(true);
      window.clearTimeout(savedTimer.current);
      savedTimer.current = window.setTimeout(() => setSaved(false), 2500);
      return true;
    } catch (failure) { setError(controlError(failure, t)); return false; } finally { setSaving(''); }
  };

  const words = find.trim().toLowerCase();
  const rowName = useCallback((row: Row) => (row.id === 'none' ? t('Accounts with no admin', 'حسابات بلا مسؤول') : row.name || row.email), [t]);
  const rows = useMemo(() => (view?.rows ?? []).filter(row => !words || `${rowName(row)} ${row.email}`.toLowerCase().includes(words)), [view, words, rowName]);

  const hasKey = Object.values(view?.ai.keys ?? {}).some(Boolean), withAi = platform ? hasKey : Boolean(view?.ai.keyed && view.ai.open), withVoice = withAi && Boolean(view?.ai.on), withTests = withVoice && (platform || Boolean(view?.ai.ownTests)), seesTests = withVoice && !withTests;
  return (
    <div className="sac-page sdk-page sdk-control">
      <header className="sac-head">
        <div>
          <h1>AI Sales Agent</h1>
          <p>{platform ? t('Every account on the platform.', 'كل الحسابات على المنصة.') : t('All of your accounts.', 'كل حساباتك.')}</p>
        </div>
        <p className="sdk-saved" role="status">{saving ? <Loader2 size={17} className="sac-spin" /> : saved && <><Check size={17} />{t('Saved', 'تم الحفظ')}</>}</p>
      </header>
      {error && <p className="sac-error" role="alert">{error}</p>}
      {!view ? !error && <p className="sdk-loading" role="status"><Loader2 size={22} className="sac-spin" />{t('Loading', 'جارٍ التحميل')}</p>
        : view.allowed === false ? <p className="sdk-info">{t('The platform has not turned this tool on for you yet. Ask support to add it.', 'لم تفعّل المنصة هذه الأداة لك بعد. اطلب من الدعم إضافتها.')}</p> : <>
          <div className="sdk-top">
            <section className="sdk-hero" data-on={view.on}>
              <div className="sdk-hero-head">
                <div>
                  <p>{platform ? t('Whole platform', 'المنصة كلها') : t('Your accounts', 'حساباتك')}</p>
                  <h2>{!view.on ? t('Off for everyone', 'متوقفة للجميع') : view.everyone ? t('On for everyone', 'مفعّلة للجميع') : t('On for the accounts you choose', 'مفعّلة للحسابات التي تختارها')}</h2>
                </div>
                <button type="button" role="switch" aria-checked={view.on} aria-label={t('Turn on AI Sales Agent', 'تفعيل AI Sales Agent')} className="sdk-switch" disabled={saving === 'on'} onClick={() => (view.on ? setAsking(true) : void save('on', { on: true }))}><i /></button>
              </div>
              {asking ? <div className="sdk-hero-ask" role="alertdialog" aria-label={t('Turn it off?', 'هل تريد إيقافها؟')}>
                <p>{t('The tab and the call button disappear for every account. Calls already open are left to finish.', 'تختفي الصفحة وزر الاتصال من كل الحسابات. المكالمات المفتوحة تُترك حتى تنتهي.')}</p>
                <div><button type="button" className="sdk-end" onClick={() => { setAsking(false); void save('on', { on: false }); }}>{t('Turn it off', 'إيقاف')}</button><button type="button" className="sdk-pass" onClick={() => setAsking(false)}>{t('Keep it on', 'إبقاؤها مفعّلة')}</button></div>
              </div> : <>
                <div className="sdk-hero-choice" role="radiogroup" aria-label={t('Who gets it', 'من يحصل عليها')}>
                  {([[true, t('Everyone', 'الجميع')], [false, t('Only accounts I choose', 'الحسابات التي أختارها فقط')]] as [boolean, string][]).map(([value, label]) => <button key={label} type="button" role="radio" aria-checked={view.everyone === value} disabled={saving === 'everyone'} onClick={() => { if (view.everyone !== value) void save('everyone', { everyone: value }); }}>{label}</button>)}
                </div>
                <p>{!view.on ? t('Nobody sees the tab or the call button. Choose who gets it, then turn it on.', 'لا أحد يرى الصفحة أو زر الاتصال. اختر من يحصل عليها، ثم فعّلها.') : view.everyone ? t('Turn someone off in the list below to leave them out.', 'أوقف أي حساب من القائمة بالأسفل لاستثنائه.') : t('Turn each one on in the list below.', 'فعّل كل حساب من القائمة بالأسفل.')}{platform && view.on && ` ${t('Each admin then turns it on for their own accounts.', 'ثم يفعّلها كل مسؤول لحساباته.')}`}</p>
              </>}
              {platform && <div className="sdk-hero-fields">
                <NumberField label={t('Longest call, in minutes', 'أطول مكالمة، بالدقائق')} value={view.longestCall ?? 120} min={5} max={120} busy={saving === 'longestCall'} onSave={longestCall => save('longestCall', { longestCall: longestCall! })} />
                <NumberField label={t('Price of a minute, in {currency}', 'سعر الدقيقة، بعملة {currency}', { currency: view.currency ?? 'EUR' })} value={view.price ?? 0} min={0} max={100} step={0.0001} busy={saving === 'price'} onSave={price => save('price', { price: price! })} />
                <small>{t('Everyone in a call gets a reminder 5 minutes and 1 minute before the longest call ends.', 'يصل تنبيه لكل من في المكالمة قبل انتهاء أطول مكالمة بـ 5 دقائق ثم بدقيقة.')} {t('The time starts when the call is answered. A new number counts from the next call.', 'يبدأ الوقت من لحظة الرد على المكالمة، والرقم الجديد يُطبق من المكالمة التالية.')} {view.price ? t('Each started minute is taken from the account\'s Communication Wallet. An account with an empty wallet gets no new calls.', 'تُخصم كل دقيقة تبدأ من محفظة الاتصالات للحساب. الحساب ذو المحفظة الفارغة لا يستقبل مكالمات جديدة.') : t('0 means calls are free.', 'صفر يعني أن المكالمات مجانية.')}</small>
              </div>}
            </section>
            <section className="sac-card sdk-team">
              <header><h2>{t('Calls live now', 'المكالمات الجارية الآن')}</h2><span>{view.live.length}</span></header>
              {view.live.length ? <ul>{view.live.map(call => <LiveRow key={`${call.account}${call.since}${call.rep}`} call={call} t={t} />)}</ul> : <p className="sdk-none">{t('No calls right now.', 'لا توجد مكالمات الآن.')}</p>}
            </section>
          </div>
          {platform && <AiCard ai={view.ai} currency={view.currency ?? 'EUR'} saving={saving} save={save} />}
          {platform && hasKey && <section className="sac-card">
            <h2>{t('Trying the AI assistant', 'تجربة المساعد الذكي')}</h2>
            <p>{t('This is the "Start a test" button on the AI assistant page. A test is paid on your own AI key and is not taken from the account\'s AI minutes. The list below can give one admin other numbers.', 'هذا هو زر «ابدأ تجربة» في صفحة المساعد الذكي. تُدفع التجربة من مفتاح الذكاء الاصطناعي الخاص بك ولا تُخصم من دقائق الحساب. ومن القائمة بالأسفل يمكنك إعطاء أي مسؤول أرقامًا مختلفة.')}</p>
            <div className="sdk-ai-fields sdk-tests">
              <NumberField label={t('Longest test, in minutes', 'أطول تجربة، بالدقائق')} value={view.ai.tryMinutes ?? 5} min={0} max={30} busy={saving === 'tryMinutes'} onSave={tryMinutes => save('tryMinutes', { ai: { tryMinutes: tryMinutes! } })} />
              <NumberField label={t('Tests for each account, in total', 'عدد التجارب الكلي لكل حساب')} value={view.ai.tryTimes ?? 30} min={1} max={1000} busy={saving === 'tryTimes'} onSave={tryTimes => save('tryTimes', { ai: { tryTimes: tryTimes! } })} />
              <small>{t('With 2, an account can start two tests in all, not two a day. A higher number gives it more. The admin and the account both see the number.', 'لو كتبت 2 يستطيع الحساب بدء تجربتين فقط طوال استخدامه للخدمة، وليس تجربتين يوميًا. لو رفعت الرقم يحصل على المزيد. ويرى المسؤول والحساب هذا العدد.')} {t('0 minutes switches the test off. A new number counts from the next test.', 'صفر دقيقة يوقف التجربة. الرقم الجديد يُطبق من التجربة التالية.')}</small>
            </div>
          </section>}
          {platform && <section className="sac-card">
            <h2>{t('Recordings', 'التسجيلات')}</h2>
            <Setting title={t('Accounts may record calls with video', 'يمكن للحسابات تسجيل المكالمات بالفيديو')} text={t('About 70 MB for a 15-minute call, kept in your own Firebase Storage and deleted after the days each account chose. Without it, accounts can still record the sound.', 'حوالي 70 ميجابايت لكل مكالمة مدتها 15 دقيقة، تُحفظ في Firebase Storage الخاص بك وتُحذف بعد الأيام التي اختارها كل حساب. بدون ذلك ما زال بإمكان الحسابات تسجيل الصوت.')}>
              <Switch on={view.video !== false} label={t('Accounts may record calls with video', 'يمكن للحسابات تسجيل المكالمات بالفيديو')} onChange={video => void save('video', { video })} />
            </Setting>
          </section>}
          {platform && <section className="sac-card">
            <h2>{t('Paid AI extras', 'إضافات الذكاء الاصطناعي المدفوعة')}</h2>
            <Setting title={t('Turn recordings into text', 'حوّل التسجيلات إلى نص')} text={view.ai.textKey ? t('Costs about $0.07 for a 15-minute call, paid on your own OpenAI account. It only runs for accounts that switch it on too, and only for recorded calls.', 'يكلّف حوالي 0.07 دولار لكل مكالمة مدتها 15 دقيقة، وتُدفع من حساب OpenAI الخاص بك. يعمل فقط للحسابات التي تفعّله أيضًا، وللمكالمات المسجلة فقط.') : t('Needs an OpenAI key. Choose OpenAI above and add the key first.', 'يحتاج إلى مفتاح OpenAI. اختر OpenAI بالأعلى وأضف المفتاح أولًا.')}>
              {(view.ai.textKey || view.ai.transcripts) && <Switch on={Boolean(view.ai.transcripts)} label={t('Turn recordings into text', 'حوّل التسجيلات إلى نص')} onChange={transcripts => void save('transcripts', { ai: { transcripts } })} />}
            </Setting>
            <Setting title={t('Translate chats on phones and other browsers', 'ترجم المحادثات على الهواتف والمتصفحات الأخرى')} text={hasKey || view.ai.translations ? t('About $0.15 for 1,000 messages with OpenAI and up to $2.50 with Google, paid on your own AI key. It only runs for accounts that switch it on too. Chrome on a computer translates for free without this.', 'حوالي 0.15 دولار لكل 1,000 رسالة مع OpenAI وحتى 2.50 دولار مع Google، وتُدفع من مفتاح الذكاء الاصطناعي الخاص بك. يعمل فقط للحسابات التي تفعّله أيضًا. متصفح Chrome على الكمبيوتر يترجم مجانًا بدون ذلك.') : t('Needs an AI key. Add one above first.', 'يحتاج إلى مفتاح ذكاء اصطناعي. أضف واحدًا بالأعلى أولًا.')}>
              {(hasKey || view.ai.translations) && <Switch on={Boolean(view.ai.translations)} label={t('Translate chats on phones and other browsers', 'ترجم المحادثات على الهواتف والمتصفحات الأخرى')} onChange={translations => void save('translations', { ai: { translations } })} />}
            </Setting>
            <Setting title={t('Let the AI assistant learn from films', 'دع المساعد الذكي يتعلم من الفيديوهات')} text={t('Films in the Sales folder cost about one to two cents a minute, up to 20 minutes each and 15 films a day for one account, paid on your own AI key. With a Google key the AI sees and hears them. With only an OpenAI key it hears them, up to 25 MB.', 'فيديوهات مجلد المبيعات تكلف من سنت إلى سنتين تقريبًا لكل دقيقة، حتى 20 دقيقة للفيديو و15 فيديو يوميًا للحساب، وتُدفع من مفتاح الذكاء الاصطناعي الخاص بك. مع مفتاح Google يراها ويسمعها. ومع مفتاح OpenAI فقط يسمعها، حتى 25 ميجابايت.')}>
              <Switch on={view.ai.films !== false} label={t('Let the AI assistant learn from films', 'دع المساعد الذكي يتعلم من الفيديوهات')} onChange={films => void save('films', { ai: { films } })} />
            </Setting>
          </section>}
          {!platform && view.ai.keyed && !view.ai.open && <p className="sdk-info">{t('The platform has not opened the AI for you yet. Ask support to open it.', 'لم تفتح المنصة الذكاء الاصطناعي لك بعد. اطلب من الدعم فتحه.')}</p>}
          {!platform && withAi && <p className="sdk-info">{t('Choose below which accounts may use the AI. They get the AI assistant page, where they can turn on an assistant that talks to visitors by voice. For the others it stays hidden. The usual limit is {count} minutes a month.', 'اختر بالأسفل الحسابات التي يمكنها استخدام الذكاء الاصطناعي. تظهر لها صفحة المساعد الذكي، ومنها يمكنها تفعيل مساعد يتحدث مع الزوار بالصوت. وتبقى مخفية عن الباقين. الحد المعتاد {count} دقيقة شهريًا.', { count: view.ai.minutes.toLocaleString('en-US') })}</p>}
          {seesTests && <p className="sdk-info" role="status"><b>{t('Trying the AI assistant', 'تجربة المساعد الذكي')}:</b> {view.ai.tryMinutes ? <>{t('The platform gives each of your accounts this many tests in total, not for one day: {count}.', 'تعطي المنصة لكل حساب من حساباتك هذا العدد من التجارب، وهو العدد الكلي وليس اليومي: {count}.', { count: view.ai.tryTimes ?? 0 })} {t('Longest test, in minutes: {count}.', 'أطول تجربة، بالدقائق: {count}.', { count: view.ai.tryMinutes })}</> : t('The platform has switched off the test.', 'أوقفت المنصة التجربة.')}</p>}
          <section className="sac-card">
            <div className="sdk-section-head">
              <div>
                <h2>{platform ? t('Admins', 'المسؤولون') : t('Accounts', 'الحسابات')}</h2>
                <p>{platform ? t('The limits apply to each account under the admin. Leave a box empty for no limit.', 'تُطبّق الحدود على كل حساب تابع للمسؤول. اترك الخانة فارغة لعدم وضع حد.') : t('Leave a box empty for no limit.', 'اترك الخانة فارغة لعدم وضع حد.')}
                  {view.caps && (view.caps.reps !== null || view.caps.minutes !== null) && ` ${t('The platform allows each account up to:', 'تسمح المنصة لكل حساب بحد أقصى:')} ${[view.caps.reps !== null && t('{count} salespeople', '{count} من موظفي المبيعات', { count: view.caps.reps }), view.caps.minutes !== null && t('{count} minutes a month', '{count} دقيقة شهريًا', { count: view.caps.minutes.toLocaleString('en-US') })].filter(Boolean).join(' · ')}.`}</p>
              </div>
              {(view.rows.length > 8 || find) && <label className="sdk-address sdk-find"><Search size={16} /><input type="search" value={find} aria-label={t('Search by name or email', 'ابحث بالاسم أو البريد')} placeholder={t('Search by name or email', 'ابحث بالاسم أو البريد')} onChange={event => { setFind(event.target.value); setCount(SHOWN); }} /></label>}
            </div>
            {!view.rows.length ? <p className="sdk-none">{t('Accounts show here once you add them in Sub Accounts.', 'تظهر الحسابات هنا بعد إضافتها من الحسابات الفرعية.')}</p> : !rows.length ? <p className="sdk-none">{t('No match for this search.', 'لا توجد نتائج لهذا البحث.')}</p> : <div className="sac-table-wrap">
              <table className="sac-table sdk-control-table">
                <thead><tr><th>{platform ? t('Admin', 'المسؤول') : t('Account', 'الحساب')}</th><th>AI Sales Agent</th><th>{t('Salespeople', 'موظفو المبيعات')}</th><th>{t('Minutes a month', 'الدقائق شهريًا')}</th>{withAi && <th>{t('AI', 'الذكاء الاصطناعي')}</th>}{withVoice && <th>{t('AI minutes a month', 'دقائق الذكاء الاصطناعي شهريًا')}</th>}{withTests && <th>{t('Minutes for a test', 'دقائق التجربة')}</th>}{withTests && <th>{t('Tests in total', 'عدد التجارب الكلي')}</th>}{seesTests && <th>{t('Tests used', 'التجارب المستخدمة')}</th>}<th>{t('Used this month', 'المستخدم هذا الشهر')}</th></tr></thead>
                <tbody>{rows.slice(0, count).map(row => <tr key={row.id}>
                  <td><b><bdi>{rowName(row)}</bdi></b>{row.email && row.email !== rowName(row) && <small><bdi dir="ltr">{row.email}</bdi></small>}</td>
                  <td data-label="AI Sales Agent"><button type="button" role="switch" className="sdk-switch" aria-checked={row.on} aria-label={t('AI Sales Agent for {name}', 'AI Sales Agent لـ {name}', { name: rowName(row) })} disabled={saving === `${row.id}on`} onClick={() => void save(`${row.id}on`, { row: { id: row.id, on: !row.on } })}><i /></button></td>
                  <td data-label={t('Salespeople', 'موظفو المبيعات')}><NumberField hidden label={t('Salespeople for {name}', 'موظفو المبيعات لـ {name}', { name: rowName(row) })} value={row.reps} min={1} max={1000} empty={t('No limit', 'بلا حد')} busy={saving === `${row.id}reps`} onSave={reps => save(`${row.id}reps`, { row: { id: row.id, reps } })} /></td>
                  <td data-label={t('Minutes a month', 'الدقائق شهريًا')}><NumberField hidden label={t('Minutes a month for {name}', 'الدقائق شهريًا لـ {name}', { name: rowName(row) })} value={row.minutes} min={1} max={1000000} empty={t('No limit', 'بلا حد')} busy={saving === `${row.id}minutes`} onSave={minutes => save(`${row.id}minutes`, { row: { id: row.id, minutes } })} /></td>
                  {withAi && <td data-label={t('AI', 'الذكاء الاصطناعي')}><button type="button" role="switch" className="sdk-switch" aria-checked={row.ai} aria-label={t('AI for {name}', 'الذكاء الاصطناعي لـ {name}', { name: rowName(row) })} disabled={saving === `${row.id}ai`} onClick={() => void save(`${row.id}ai`, { row: { id: row.id, ai: !row.ai } })}><i /></button></td>}
                  {withVoice && <td data-label={t('AI minutes a month', 'دقائق الذكاء الاصطناعي شهريًا')}>{row.ai ? <NumberField hidden label={t('AI minutes a month for {name}', 'دقائق الذكاء الاصطناعي شهريًا لـ {name}', { name: rowName(row) })} value={row.aiMinutes} min={0} max={1000000} empty={t('Usual: {count}', 'المعتاد: {count}', { count: view.ai.minutes.toLocaleString('en-US') })} busy={saving === `${row.id}aiMinutes`} onSave={aiMinutes => save(`${row.id}aiMinutes`, { row: { id: row.id, aiMinutes } })} /> : <small>{t('Not open', 'غير مفتوح')}</small>}</td>}
                  {withTests && <td data-label={t('Minutes for a test', 'دقائق التجربة')}>{row.ai ? <NumberField hidden label={t('Minutes for a test for {name}', 'دقائق التجربة لـ {name}', { name: rowName(row) })} value={row.tryMinutes} min={0} max={30} empty={t('Usual: {count}', 'المعتاد: {count}', { count: view.ai.tryMinutes! })} busy={saving === `${row.id}tryMinutes`} onSave={tryMinutes => save(`${row.id}tryMinutes`, { row: { id: row.id, tryMinutes } })} /> : <small>{t('Not open', 'غير مفتوح')}</small>}</td>}
                  {withTests && <td data-label={t('Tests in total', 'عدد التجارب الكلي')}>{row.ai ? <><NumberField hidden label={t('Tests in total for {name}', 'عدد التجارب الكلي لـ {name}', { name: rowName(row) })} value={row.tryTimes} min={1} max={1000} empty={t('Usual: {count}', 'المعتاد: {count}', { count: view.ai.tryTimes! })} busy={saving === `${row.id}tryTimes`} onSave={tryTimes => save(`${row.id}tryTimes`, { row: { id: row.id, tryTimes } })} />{row.tryUsed !== undefined && <small>{t('Used: {count}', 'المستخدم: {count}', { count: row.tryUsed })}</small>}</> : <small>{t('Not open', 'غير مفتوح')}</small>}</td>}
                  {seesTests && <td data-label={t('Tests used', 'التجارب المستخدمة')}>{row.ai ? <span>{t('{used} of {most}', '{used} من {most}', { used: row.tryUsed ?? 0, most: view.ai.tryTimes ?? 0 })}</span> : <small>{t('Not open', 'غير مفتوح')}</small>}</td>}
                  <td data-label={t('Used this month', 'المستخدم هذا الشهر')}>{row.accounts ? <span>{t('{count} min', '{count} دقيقة', { count: row.used.toLocaleString('en-US') })}{row.aiUsed > 0 && <small>{t('AI: {count} min', 'المساعد الذكي: {count} دقيقة', { count: row.aiUsed.toLocaleString('en-US') })}</small>}{platform && <small>{t('In {count} accounts', 'عدد الحسابات: {count}', { count: row.accounts })}</small>}</span> : <small>{t('Not used yet', 'لم تُستخدم بعد')}</small>}</td>
                </tr>)}</tbody>
              </table>
            </div>}
            {rows.length > count && <button type="button" className="sac-secondary sdk-more" onClick={() => setCount(value => value + SHOWN)}>{t('Show more', 'عرض المزيد')}</button>}
          </section>
          {!platform && <p className="sdk-info">{t('Working hours, the sales folder, the script and the call page are set inside each account: open it with the account switcher, then AI Sales Agent, Settings.', 'ساعات العمل ومجلد المبيعات والنص وصفحة المكالمات تُضبط داخل كل حساب: افتحه من محوّل الحسابات، ثم AI Sales Agent، ثم الإعدادات.')}</p>}
        </>}
    </div>
  );
}

function LiveRow({ call, t }: { call: LiveNow; t: Copy }) {
  const since = useSince(call.since);
  return <li><span className="sdk-state" data-state="free" aria-hidden="true" /><div><b><bdi>{call.account || t('An account', 'حساب')}</bdi></b><small>{call.ai ? t('{name} (AI) with a visitor', '{name} (ذكاء اصطناعي) مع زائر', { name: call.rep }) : t('{name} with a visitor', '{name} مع زائر', { name: call.rep })}</small></div><span dir="ltr" className="sdk-clock">{since}</span></li>;
}

/** Where each company gives out its keys. */
const KEY_PAGES: Record<VoiceName, string> = { google: 'https://aistudio.google.com/apikey', openai: 'https://platform.openai.com/api-keys' };

/** The AI voice for the whole platform: whose voice it is, the key that turns it on, what a minute costs an account, and the usual limits. */
function AiCard({ ai, currency, saving, save }: { ai: View['ai']; currency: string; saving: string; save: (what: string, change: Change) => Promise<boolean> }) {
  const { t } = useCopy();
  const chosen = ai.voice ?? 'google';
  const [picked, setPicked] = useState<VoiceName>(chosen);
  const [key, setKey] = useState(''), [open, setOpen] = useState(false), [removing, setRemoving] = useState(false);
  useEffect(() => setPicked(chosen), [chosen]);
  const busy = saving === 'key', ending = ai.keys?.[picked] ?? '', typing = open || !ending, company = COMPANY[picked];
  const saveKey = async (event: FormEvent) => { event.preventDefault(); if (await save('key', { ai: { voice: picked, key: key.trim() } })) { setKey(''); setOpen(false); } };
  // A voice that already has its key takes over at once. The other one asks for a key first, and nothing changes until it is saved.
  const pick = async (voice: VoiceName) => {
    setKey(''); setOpen(false); setRemoving(false); setPicked(voice);
    if (voice !== chosen && ai.keys?.[voice] && !await save('key', { ai: { voice } })) setPicked(chosen);
  };
  return (
    <section className="sac-card sdk-ai">
      <div className="sdk-section-head">
        <div><h2><Sparkles size={18} />{t('AI assistant', 'المساعد الذكي')}</h2><p>{t('It talks to visitors by voice when the account turns it on. The company you choose charges your key for every minute.', 'يتحدث مع الزوار بالصوت عندما يفعّله الحساب. تحاسب الشركة التي تختارها مفتاحك على كل دقيقة.')}</p></div>
        <span className="sdk-pill" data-tone={ai.on ? 'good' : 'plain'}>{ai.on ? t('Ready with {company}', 'جاهز مع {company}', { company: COMPANY[chosen] }) : t('Needs a key', 'يحتاج مفتاحًا')}</span>
      </div>
      {Object.values(ai.keys ?? {}).some(Boolean) && <p className="sdk-info">{t('Nobody has the AI until you open it. Turn on "AI" next to an admin in the list below. That admin then opens it for the accounts they choose.', 'لا أحد لديه الذكاء الاصطناعي حتى تفتحه أنت. فعّل «الذكاء الاصطناعي» بجانب المسؤول في القائمة بالأسفل، ثم يفتحه هذا المسؤول للحسابات التي يختارها.')}</p>}
      <div className="sdk-choices" role="radiogroup" aria-label={t('Whose voice', 'صوت أي شركة')}>
        {(Object.keys(COMPANY) as VoiceName[]).map(voice => <button key={voice} type="button" role="radio" aria-checked={picked === voice} disabled={busy} onClick={() => void pick(voice)}>{COMPANY[voice]}</button>)}
      </div>
      {typing ? <form className="sdk-key" onSubmit={event => void saveKey(event)}>
        <label>{t('{company} key', 'مفتاح {company}', { company })}<input type="password" dir="ltr" autoComplete="off" spellCheck={false} required maxLength={300} value={key} onChange={event => setKey(event.target.value)} /></label>
        <button type="submit" className="sac-primary" disabled={busy || !key.trim()}>{busy ? <Loader2 size={16} className="sac-spin" /> : <KeyRound size={16} />}{t('Check and save', 'تحقق واحفظ')}</button>
        {(ending || picked !== chosen && ai.on) && <button type="button" className="sac-secondary" onClick={() => { setOpen(false); setKey(''); if (!ending) setPicked(chosen); }}>{t('Cancel', 'إلغاء')}</button>}
        <a className="sdk-text" href={KEY_PAGES[picked]} target="_blank" rel="noreferrer"><ExternalLink size={15} />{t('Get a key from {company}', 'احصل على مفتاح من {company}', { company })}</a>
        <small>{t('It is kept on the server. Nobody can read it again, only replace it.', 'يُحفظ على الخادم. لا يمكن لأحد قراءته مرة أخرى، بل استبداله فقط.')}</small>
      </form> : removing ? <div className="sdk-key" role="alertdialog" aria-label={t('Remove the key?', 'هل تريد حذف المفتاح؟')}>
        <p>{t('The AI assistant stops for every account. Your team keeps taking calls.', 'يتوقف المساعد الذكي لكل الحسابات، ويستمر فريقك في استقبال المكالمات.')}</p>
        <button type="button" className="sdk-danger" onClick={() => { setRemoving(false); void save('key', { ai: { voice: picked, key: '' } }); }}>{t('Remove the key', 'حذف المفتاح')}</button><button type="button" className="sac-secondary" onClick={() => setRemoving(false)}>{t('Keep it', 'إبقاؤه')}</button>
      </div> : <div className="sdk-key">
        <p><KeyRound size={16} />{t('{company} key ending in {end}', 'مفتاح {company} ينتهي بـ {end}', { company, end: ending })}</p>
        <button type="button" className="sac-secondary" disabled={busy} onClick={() => setOpen(true)}>{t('Replace', 'استبدال')}</button><button type="button" className="sdk-text" disabled={busy} onClick={() => setRemoving(true)}>{t('Remove', 'حذف')}</button>
      </div>}
      {picked === 'openai' && <p className="sdk-info">{t('With OpenAI, a visitor with technical skills could read what an account wrote for its assistant. Keep passwords and secret prices out of it.', 'مع OpenAI يمكن لزائر لديه خبرة تقنية أن يقرأ ما كتبه الحساب للمساعد. لا تكتب فيه كلمات مرور أو أسعارًا سرية.')}</p>}
      <div className="sdk-ai-fields">
        <NumberField label={t('Price of an AI minute, in {currency}', 'سعر دقيقة الذكاء الاصطناعي، بعملة {currency}', { currency })} value={ai.price ?? 0} min={0} max={100} step={0.0001} busy={saving === 'aiPrice'} onSave={price => save('aiPrice', { ai: { price: price! } })} />
        <NumberField label={t('AI minutes a month for each account', 'دقائق الذكاء الاصطناعي شهريًا لكل حساب')} value={ai.minutes} min={0} max={1000000} busy={saving === 'aiMinutes'} onSave={minutes => save('aiMinutes', { ai: { minutes: minutes! } })} />
        <NumberField label={t('Longest AI call, in minutes', 'أطول مكالمة مع المساعد، بالدقائق')} value={ai.longest ?? 10} min={2} max={30} busy={saving === 'longestAi'} onSave={longest => save('longestAi', { ai: { longest: longest! } })} />
        <p><b>{t('{count} min', '{count} دقيقة', { count: (ai.used ?? 0).toLocaleString('en-US') })}</b><small>{t('Used by all accounts this month', 'استخدمته كل الحسابات هذا الشهر')}</small></p>
      </div>
    </section>
  );
}

/** Saves when the person leaves the box or presses Enter, and goes back to the saved number if it is refused. */
function NumberField({ label, value, min, max, step = 1, empty, hidden, busy, onSave }: { label: string; value: number | null; min: number; max: number; step?: number; empty?: string; hidden?: boolean; busy: boolean; onSave: (value: number | null) => Promise<boolean> }) {
  const [text, setText] = useState(value === null ? '' : String(value));
  useEffect(() => setText(value === null ? '' : String(value)), [value]);
  const back = () => setText(value === null ? '' : String(value));
  const done = async (input: HTMLInputElement) => {
    const next = input.value === '' ? null : Number(input.value);
    if (input.validity.badInput || next === null && !empty) { back(); return; }
    if (next === value) return;
    if (!input.reportValidity()) return;
    if (!await onSave(next)) back();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => { if (event.key === 'Enter') event.currentTarget.blur(); if (event.key === 'Escape') back(); };
  const field = <input type="number" dir="ltr" inputMode="decimal" min={min} max={max} step={step} value={text} placeholder={empty} aria-label={hidden ? label : undefined} disabled={busy} onChange={(event: FormEvent<HTMLInputElement>) => setText(event.currentTarget.value)} onBlur={event => void done(event.currentTarget)} onKeyDown={onKeyDown} />;
  return hidden ? field : <label>{label}{field}</label>;
}
