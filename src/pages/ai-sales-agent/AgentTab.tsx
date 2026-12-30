import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CalendarDays, Check, Loader2, Mic, PhoneOff, Plus, Trash2 } from 'lucide-react';
import { AgentVoice, openSpeaker, type AgentPhase, type TalkLine } from './agentVoice';
import { AgentFace, moves } from './AgentFace';
import { CallChat } from './CallChat';
import type { Shown } from './callStore';
import { useCopy } from './copy';
import { saveDesk, tryLink, type AgentNotes, type AgentSettings, type AgentSpeech, type AgentStyle, type AgentVoiceName, type DeskSettings, type DeskUsage } from './desk';
import { cameraError, deskError } from './deskText';
import { agentStatus, talkAsChat } from './LiveAgent';
import { FacePicker, lookOf } from './FacePicker';
import { KnowsCard } from './KnowledgeCards';
import { openMedia, stopMedia } from './media';
import { NotesList } from './NotesList';
import { ReadyTexts, StillOpen } from './ReadyTexts';
import { Row, Switch } from './SettingsParts';
import { SuggestedAnswers } from './SuggestedAnswers';
import { isShowing, SharedView } from './SharedView';
import type { VoiceName } from './voiceLine';

const SPEECHES: Record<AgentSpeech, string> = { 'ar-EG': 'العربية (مصري)', 'ar-SA': 'العربية (خليجي)', ar: 'العربية (فصحى)', en: 'English', nl: 'Nederlands', de: 'Deutsch' };
const FORM = 'sdk-agent-form', MOST_QUESTIONS = 40;

/** Everything about the AI assistant: when it answers, who it is, what it knows, what it may do, and a way to try it first. */
export function AgentTab({ desk, usage, reading, onTests }: { desk: DeskSettings; usage: DeskUsage | null; /** A test was counted. */ onTests: (used: number, most: number) => void; /** The file of the sales folder that is being read now. */ reading: string }) {
  const { t } = useCopy();
  const [value, setValue] = useState(desk.agent);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const set = (patch: Partial<AgentSettings>) => { setValue(current => ({ ...current, ...patch })); setSaved(false); };
  const setHandoff = (patch: Partial<AgentSettings['handoff']>) => set({ handoff: { ...value.handoff, ...patch } });
  const setQuestion = (at: number, patch: Partial<{ q: string; a: string }>) => set({ questions: value.questions.map((row, index) => (index === at ? { ...row, ...patch } : row)) });
  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try { await saveDesk({ agent: value }); setSaved(true); } catch (failure) { setError(deskError(failure, t)); } finally { setSaving(false); }
  };
  const voices: [AgentVoiceName, string][] = [
    ['Kore', t('Woman, clear', 'امرأة، صوت واضح')], ['Aoede', t('Woman, light', 'امرأة، صوت خفيف')], ['Leda', t('Woman, young', 'امرأة، صوت شاب')], ['Sulafat', t('Woman, warm', 'امرأة، صوت دافئ')],
    ['Puck', t('Man, lively', 'رجل، صوت حيوي')], ['Charon', t('Man, calm', 'رجل، صوت هادئ')], ['Orus', t('Man, firm', 'رجل، صوت حازم')], ['Achird', t('Man, friendly', 'رجل، صوت ودود')],
  ];
  const styles: [AgentStyle, string][] = [
    ['friendly', t('Warm and calm', 'ودود وهادئ')], ['formal', t('Formal and polite', 'رسمي ومهذب')], ['lively', t('Lively and cheerful', 'حيوي ومرح')], ['brief', t('Short and direct', 'مختصر ومباشر')],
  ];
  const off = usage?.ai.stop === 'off';

  // The form is only the first column: the test beside it has a form of its own, for writing to the assistant.
  return (
    <div className="sdk-settings">
      <FacePicker value={value} onChange={set} />
      <KnowsCard desk={desk} value={value} reading={reading} onPlatform={platform => set({ platform })} />
      <SuggestedAnswers desk={desk} full={value.questions.length >= MOST_QUESTIONS} onUsed={row => setValue(current => ({ ...current, questions: [...current.questions, row] }))} />
      <form id={FORM} onSubmit={event => void save(event)}>
        <section className="sac-card">
          <h2>{t('When the AI answers', 'متى يرد المساعد الذكي')}</h2>
          {off && <p className="sdk-info">{t('The platform has not turned on the AI voice yet. You can prepare everything here, and it starts when they do.', 'لم تفعّل المنصة صوت الذكاء الاصطناعي بعد. يمكنك تجهيز كل شيء هنا، وسيعمل عند التفعيل.')}</p>}
          {usage?.ai.stop === 'minutes' && <p className="sac-error" role="alert">{t('This month\'s AI minutes are used up, so visitors do not see the assistant.', 'انتهت دقائق الذكاء الاصطناعي لهذا الشهر، لذلك لا يرى الزوار المساعد.')}</p>}
          {usage?.ai.stop === 'wallet' && <p className="sac-error" role="alert">{t('The Communication Wallet is empty, so visitors do not see the assistant.', 'محفظة الاتصالات فارغة، لذلك لا يرى الزوار المساعد.')}</p>}
          <Row title={t('AI assistant', 'المساعد الذكي')} text={t('It talks to visitors by voice, day and night, and tells them that it is an AI.', 'يتحدث مع الزوار بالصوت ليلًا ونهارًا، ويخبرهم أنه ذكاء اصطناعي.')}><Switch on={value.on} label={t('AI assistant', 'المساعد الذكي')} onChange={on => set({ on })} /></Row>
          <Row title={t('Who answers first', 'من يرد أولًا')} text={value.first ? t('Every visitor meets the AI first. It calls your team when a person is needed.', 'يقابل كل زائر المساعد الذكي أولًا، ويطلب فريقك عند الحاجة.') : t('Your team answers. The AI is offered when nobody is there or nobody picks up.', 'فريقك يرد. ويُعرض المساعد الذكي عندما لا يوجد أحد أو لا يرد أحد.')}>
            <select aria-label={t('Who answers first', 'من يرد أولًا')} value={value.first ? 'agent' : 'team'} onChange={event => set({ first: event.target.value === 'agent' })}><option value="team">{t('My team', 'فريقي')}</option><option value="agent">{t('The AI', 'المساعد الذكي')}</option></select></Row>
          {usage && !off && <Row title={t('AI minutes this month', 'دقائق الذكاء الاصطناعي هذا الشهر')} text={usage.ai.price > 0 ? t('A minute costs {price} {currency} from the Communication Wallet.', 'سعر الدقيقة {price} {currency} من محفظة الاتصالات.', { price: usage.ai.price, currency: usage.currency }) : undefined}><span className="sdk-number">{t('{used} of {most}', '{used} من {most}', { used: usage.ai.used.toLocaleString('en-US'), most: usage.ai.minutes.toLocaleString('en-US') })}</span></Row>}
        </section>

        <ReadyTexts desk={desk} value={value} onChange={change => { setValue(change); setSaved(false); }} />

        <section className="sac-card">
          <h2>{t('Who it is', 'شخصيته')}</h2>
          <div className="sdk-form">
            <div className="sdk-two">
              <label>{t('Its name', 'اسمه')}<input maxLength={40} dir="auto" required={value.on} placeholder={t('Nour', 'نور')} value={value.name} onChange={event => set({ name: event.target.value })} /></label>
              <label>{t('Voice', 'الصوت')}<select value={value.voice} onChange={event => set({ voice: event.target.value as AgentVoiceName })}>{voices.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
            </div>
            <label>{t('Way of speaking', 'أسلوب الكلام')}<select value={value.style} onChange={event => set({ style: event.target.value as AgentStyle })}>{styles.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
            <label>{t('Language and dialect', 'اللغة واللهجة')}<select value={value.speech} onChange={event => set({ speech: event.target.value as AgentSpeech })}>{Object.entries(SPEECHES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select><small>{t('If a visitor speaks another language, it answers in theirs.', 'إذا تحدث الزائر بلغة أخرى يرد عليه بلغته.')}</small></label>
            <label>{t('First words (optional)', 'أول كلامه (اختياري)')}<input maxLength={300} dir="auto" placeholder={t('Welcome to our academy. What would you like to learn?', 'أهلًا بيك في الأكاديمية، تحب تتعلم إيه؟')} value={value.opening} onChange={event => set({ opening: event.target.value })} /><StillOpen text={value.opening} /></label>
          </div>
        </section>

        <section className="sac-card">
          <h2>{t('What you tell it', 'ما تخبره به أنت')}</h2>
          <p>{t('It also uses the script. From your Sales folder it shows only the items you approved: {count} of {all}. It only says what is written.', 'يستخدم أيضًا النص. ومن مجلد المبيعات لا يعرض إلا ما وافقت عليه: {count} من {all}. ولا يقول إلا ما هو مكتوب.', { count: desk.items.filter(item => item.kind !== 'agreement' && item.ai !== false).length, all: desk.items.filter(item => item.kind !== 'agreement').length })}</p>
          {usage?.ai.voice === 'openai' && <p className="sdk-info">{t('A visitor with technical skills could read what you write on this page. Keep passwords and secret prices out of it.', 'يمكن لزائر لديه خبرة تقنية أن يقرأ ما تكتبه في هذه الصفحة. لا تكتب فيها كلمات مرور أو أسعارًا سرية.')}</p>}
          <div className="sdk-form">
            <label>{t('Your business', 'نشاطك')}<textarea rows={8} maxLength={4000} dir="auto" required={value.on && !value.platform} placeholder={t('What you sell, for whom, how it works, how long it takes, how people pay…', 'ماذا تبيع، ولمن، وكيف يتم، وكم يستغرق، وطرق الدفع…')} value={value.business} onChange={event => set({ business: event.target.value })} /><StillOpen text={value.business} /></label>
            <label>{t('Booking, payment and refunds', 'الحجز والدفع والاسترداد')}<textarea rows={7} maxLength={2000} dir="auto" placeholder={t('Moving a booking is free until the day before. Refunds within 14 days…', 'تغيير الموعد مجاني حتى اليوم السابق. استرداد المبلغ خلال 14 يومًا…')} value={value.policies} onChange={event => set({ policies: event.target.value })} /><StillOpen text={value.policies} /></label>
            <label>{t('What it must never say or promise', 'ما لا يجب أن يقوله أو يعد به')}<textarea rows={5} maxLength={2000} dir="auto" placeholder={t('No discounts. No delivery dates. No talk about other companies.', 'لا خصومات. لا مواعيد تسليم. لا حديث عن شركات أخرى.')} value={value.rules} onChange={event => set({ rules: event.target.value })} /></label>
          </div>
        </section>

        <section className="sac-card">
          <h2>{t('Questions and doubts', 'الأسئلة والاعتراضات')}</h2>
          <p>{t('What people often ask or say before they buy, and your answer.', 'ما يسأله الناس أو يقولونه قبل الشراء، وردك عليه.')}</p>
          {value.questions.map((row, at) => <div key={at} className="sdk-question">
            <label><span className="sdk-hidden">{t('Question {at}', 'سؤال {at}', { at: at + 1 })}</span><input maxLength={300} dir="auto" placeholder={t('It is expensive', 'السعر غالي')} value={row.q} onChange={event => setQuestion(at, { q: event.target.value })} /></label>
            <label><span className="sdk-hidden">{t('Answer {at}', 'رد {at}', { at: at + 1 })}</span><textarea rows={2} maxLength={1000} dir="auto" placeholder={t('You can pay in three parts, without interest.', 'يمكنك الدفع على ثلاثة أقساط بدون فوائد.')} value={row.a} onChange={event => setQuestion(at, { a: event.target.value })} /><StillOpen text={row.a} /></label>
            <button type="button" className="sdk-icon" aria-label={t('Remove question {at}', 'حذف سؤال {at}', { at: at + 1 })} onClick={() => set({ questions: value.questions.filter((_, index) => index !== at) })}><Trash2 size={16} /></button>
          </div>)}
          {value.questions.length < MOST_QUESTIONS && <button type="button" className="sac-secondary" onClick={() => set({ questions: [...value.questions, { q: '', a: '' }] })}><Plus size={16} />{t('Add a question', 'أضف سؤالًا')}</button>}
        </section>
      </form>

      <div>
        <TryIt value={value} off={off} platformVoice={usage?.ai.voice} minutes={usage?.ai.tryMinutes ?? 5} most={usage?.ai.tryTimes ?? 0} used={usage?.ai.tryUsed ?? 0} onTests={onTests} />

        <section className="sac-card">
          <h2>{t('When it calls a person', 'متى يطلب شخصًا')}</h2>
          <p>{t('It rings your team with a summary and stays with the visitor until someone joins.', 'يتصل بفريقك ومعه ملخص، ويبقى مع الزائر حتى ينضم أحد.')}</p>
          <Row title={t('The visitor asks for a person', 'الزائر يطلب شخصًا')}><Switch on={value.handoff.ask} label={t('The visitor asks for a person', 'الزائر يطلب شخصًا')} onChange={ask => setHandoff({ ask })} /></Row>
          <Row title={t('It does not know the answer', 'لا يعرف الإجابة')}><Switch on={value.handoff.unsure} label={t('It does not know the answer', 'لا يعرف الإجابة')} onChange={unsure => setHandoff({ unsure })} /></Row>
          <Row title={t('The deal is worth more than', 'قيمة الصفقة أكبر من')} text={t('0 means never.', 'صفر يعني أبدًا.')}><span className="sdk-number"><input type="number" form={FORM} min={0} max={1e9} required aria-label={t('The deal is worth more than', 'قيمة الصفقة أكبر من')} value={value.handoff.above} onChange={event => setHandoff({ above: Number(event.target.value) })} />{desk.currency}</span></Row>
        </section>

      </div>

      <footer className="sdk-save">
        {error && <p className="sac-error" role="alert">{error}</p>}
        {saved && <p className="sdk-saved" role="status"><Check size={17} />{t('Saved', 'تم الحفظ')}</p>}
        <button type="submit" form={FORM} className="sac-primary" disabled={saving}>{saving && <Loader2 size={17} className="sac-spin" />}{t('Save the AI assistant', 'حفظ المساعد الذكي')}</button>
      </footer>
    </div>
  );
}

/** A real conversation with the assistant as it is written now. It shows what a visitor would see and what your team would get. */
function TryIt({ value, off, platformVoice, minutes, most, used, onTests }: { value: AgentSettings; off: boolean; platformVoice?: VoiceName; /** Set by the platform. 0: no tests. */ minutes: number; /** How many tests this account gets in all. */ most: number; used: number; onTests: (used: number, most: number) => void }) {
  const { t } = useCopy();
  const empty = !value.business.trim() && !value.platform, left = Math.max(0, most - used);
  const [voice, setVoice] = useState<AgentVoice | null>(null);
  const [phase, setPhase] = useState<AgentPhase>('connecting');
  const [talk, setTalk] = useState<TalkLine[]>([]);
  const [show, setShow] = useState<Shown>({});
  const [notes, setNotes] = useState<AgentNotes & { name?: string; phone?: string; email?: string }>({});
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [over, setOver] = useState<'' | 'agent' | 'time-limit'>('');
  const open = useRef<{ voice: AgentVoice; media: MediaStream | null } | null>(null), said = useRef<TalkLine[]>([]);
  const stop = () => { open.current?.voice.stop(); stopMedia(open.current?.media ?? null); open.current = null; setVoice(null); };
  useEffect(() => () => { open.current?.voice.stop(); stopMedia(open.current?.media ?? null); open.current = null; }, []);

  const begin = async () => {
    const speaker = openSpeaker();
    setBusy(true); setError(''); setOver(''); setTalk([]); setShow({}); setNotes({}); setAsked(false); setPhase('connecting');
    said.current = [];
    let media: MediaStream | null = null, refused = '';
    try { media = await openMedia({ camera: false, mic: true }); } catch (failure) { void speaker?.close(); setError(cameraError(failure, t)); setBusy(false); return; }
    const link = tryLink(value, platformVoice, () => said.current, (name, answer) => {
      if (answer.screen) setShow(answer.screen);
      setNotes(current => ({ ...current, ...answer.visitor, ...answer.notes }));
      if (name === 'call_person') setAsked(true);
    }, onTests);
    const next = new AgentVoice({ ...link, join: (again, offer) => link.join(again, offer).catch(failure => { refused = deskError(failure, t); throw failure; }) }, {
      onPhase: now => { setPhase(now); if (now === 'failed') { setError(refused || t('The AI voice did not answer. Try again in a minute.', 'لم يرد صوت الذكاء الاصطناعي. حاول مرة أخرى بعد دقيقة.')); stop(); } },
      onTalk: lines => { said.current = lines; setTalk(lines); },
      // It never just disappears: the page says why it is over.
      onEnd: reason => { if (reason === 'over') setError(t('The AI voice did not answer. Try again in a minute.', 'لم يرد صوت الذكاء الاصطناعي. حاول مرة أخرى بعد دقيقة.')); else setOver(reason); stop(); },
    }, speaker, media);
    open.current = { voice: next, media };
    setVoice(next);
    setBusy(false);
    void next.start();
  };
  return (
    <section className="sac-card sdk-try" data-on={Boolean(voice)}>
      <h2>{t('Try it yourself', 'جرّبه بنفسك')}</h2>
      <p>{t('Talk to it the way a visitor would. It uses what is on this page now, saved or not. Nothing is kept.', 'تحدث معه كأنك زائر. يستخدم ما هو مكتوب في هذه الصفحة الآن، محفوظًا أو لا. ولا يُحفظ منها شيء.')}</p>
      {!off && minutes > 0 && <p className="sdk-info" role="status"><b>{t('Tests left: {left} of {most}.', 'التجارب المتبقية: {left} من {most}.', { left, most })}</b> {t('This is the total for this account, not for one day.', 'هذا هو العدد الكلي لهذا الحساب، وليس لليوم الواحد.')} {t('Longest test, in minutes: {count}.', 'أطول تجربة، بالدقائق: {count}.', { count: minutes })}</p>}
      {voice && <div className="sdk-try-stage" data-face={moves(lookOf(value.face))}><AgentFace look={lookOf(value.face)} voice={voice} phase={phase} name={value.name || 'AI'} /><b role="status">{agentStatus(phase, t)}</b></div>}
      {error && <p className="sac-error" role="alert">{error}</p>}
      {over && <p className="sdk-info" role="status">{over === 'agent' ? t('The assistant said goodbye, so the test is over.', 'ودّعك المساعد، لذلك انتهت التجربة.') : t('The time for this test is over.', 'انتهى وقت هذه التجربة.')}</p>}
      {voice ? <button type="button" className="sdk-end" onClick={stop}><PhoneOff size={17} />{t('End the test', 'إنهاء التجربة')}</button>
        : <button type="button" className="sac-primary" disabled={busy || off || empty || !minutes || !left} onClick={() => void begin()}>{busy ? <Loader2 size={17} className="sac-spin" /> : <Mic size={17} />}{t('Start a test', 'ابدأ تجربة')}</button>}
      {!voice && !off && !minutes && <small>{t('The platform has switched off the test.', 'أوقفت المنصة التجربة.')}</small>}
      {!voice && !off && minutes > 0 && !left && <small>{t('You have used all of your tests. Ask your admin for more.', 'استخدمت كل تجاربك. اطلب المزيد من المسؤول.')}</small>}
      {!voice && !off && minutes > 0 && left > 0 && empty && <small>{t('Describe your business first.', 'اكتب وصفًا لنشاطك أولًا.')}</small>}
      {isShowing(show) && <div className="sdk-try-show"><small>{t('On the visitor\'s screen', 'على شاشة الزائر')}</small><SharedView show={show} hostName={value.name} booking={<p className="sdk-try-calendar"><CalendarDays size={18} />{t('Your booking calendar. The visitor picks a time and books right here, during the call.', 'تقويم الحجز. يختار الزائر الموعد ويحجز هنا مباشرةً أثناء المكالمة.')}</p>} /></div>}
      {(Object.keys(notes).length > 0 || asked) && <div className="sdk-try-notes"><small>{t('What your team would get', 'ما سيصل إلى فريقك')}</small>{asked && <p className="sdk-info">{t('It asked for a person. On a real call your team rings now.', 'طلب شخصًا. في المكالمة الحقيقية يرن الاتصال عند فريقك الآن.')}</p>}<NotesList notes={notes} /></div>}
      {(voice || talk.length > 0) && <div className="sdk-try-talk"><CallChat messages={talkAsChat(talk)} me="guest" otherName={value.name || 'AI'} onSend={async text => voice?.write(text)} /></div>}
    </section>
  );
}
