import { useState, type FormEvent } from 'react';
import { Loader2, Mail } from 'lucide-react';
import { lengthOf, saveResult, skipResult, writeMail, type CallRecord, type Outcome } from './desk';
import { deskError, lostReasons, outcomeName, visitorName } from './deskText';
import { useCopy } from './copy';
import { clock } from './format';
import { AgentTalk, NotesList } from './NotesList';

const OUTCOMES: Outcome[] = ['won', 'qualified', 'follow-up', 'lost', 'not-connected'];
/** What the salesperson wrote down during the call. */
export type Notes = { name: string; phone: string; email: string; note: string };

/** How the call went. Saving it, or skipping it, puts the salesperson back in line for the next call. */
export function ResultForm({ call, currency, notes, onDone, canSkip = true }: { call: CallRecord; currency: string; notes?: Notes; onDone: () => void; canSkip?: boolean }) {
  const { t, language } = useCopy();
  const [outcome, setOutcome] = useState<Outcome | ''>(call.result?.outcome ?? (call.payment ? 'won' : call.video === 'blocked' && !call.chat?.length ? 'not-connected' : ''));
  const [visitor, setVisitor] = useState({ name: notes?.name ?? call.visitor.name ?? '', phone: notes?.phone ?? call.visitor.phone ?? '', email: notes?.email ?? call.visitor.email ?? '' });
  const [value, setValue] = useState(String(call.result?.value || call.payment?.amount || ''));
  const [note, setNote] = useState(notes?.note || call.result?.note || '');
  const [lostReason, setLostReason] = useState(call.result?.lostReason ?? '');
  const [nextStep, setNextStep] = useState(call.result?.nextStep ?? call.notes?.nextStep ?? '');
  const [nextAt, setNextAt] = useState(() => { if (!call.result?.nextAt) return ''; const at = new Date(call.result.nextAt); return new Date(at.getTime() - at.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (work: () => Promise<unknown>, next = onDone) => {
    setBusy(true);
    setError('');
    try { await work(); next(); } catch (failure) { setError(deskError(failure, t)); setBusy(false); }
  };
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const thenMail = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('name') === 'mail';
    if (!outcome) return setError(t('Choose how the call went.', 'اختر نتيجة المكالمة.'));
    const sale = outcome === 'won' || outcome === 'qualified';
    const amount = sale ? Number(value.replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))).replaceAll(',', '') || 0) : 0;
    if (Number.isNaN(amount)) return setError(t('Enter the amount as a number.', 'اكتب المبلغ كرقم.'));
    void run(() => saveResult(call.id, {
      outcome, note, lostReason: outcome === 'lost' ? lostReason : '', nextStep, nextAt: nextAt ? new Date(nextAt).toISOString() : '',
      value: amount,
    }, visitor), () => {
      // The email opens in its own window, so the next call can already ring while they write it.
      if (thenMail) writeMail({ ...call, visitor: { ...call.visitor, ...visitor } });
      onDone();
    });
  };
  return (
    <form className="sdk-result" onSubmit={save} lang={language}>
      <header>
        <h2>{t('How did it go?', 'كيف كانت المكالمة؟')}</h2>
        <p><bdi>{visitorName(call, t)}</bdi>{call.seconds !== undefined && <> · <span dir="ltr">{clock(lengthOf(call))}</span></>}</p>
      </header>
      <div className="sdk-choices" role="radiogroup" aria-label={t('Result', 'النتيجة')}>
        {OUTCOMES.map(key => <button key={key} type="button" role="radio" aria-checked={outcome === key} data-tone={key} onClick={() => { setOutcome(key); setError(''); }}>{outcomeName(key, t)}</button>)}
      </div>
      {(outcome === 'won' || outcome === 'qualified') && <label>{t('Amount ({currency})', 'المبلغ ({currency})', { currency })}<input inputMode="decimal" dir="ltr" value={value} onChange={event => setValue(event.target.value)} /></label>}
      {outcome === 'lost' && <label>{t('Why?', 'لماذا؟')}<select value={lostReason} onChange={event => setLostReason(event.target.value)}><option value="">{t('Choose a reason', 'اختر السبب')}</option>{lostReasons(t).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>}
      <div className="sdk-two">
        <label>{t('Name', 'الاسم')}<input value={visitor.name} maxLength={120} onChange={event => setVisitor({ ...visitor, name: event.target.value })} /></label>
        <label>{t('Phone', 'الهاتف')}<input type="tel" dir="ltr" value={visitor.phone} maxLength={40} onChange={event => setVisitor({ ...visitor, phone: event.target.value })} /></label>
      </div>
      <label>{t('Email', 'البريد الإلكتروني')}<input type="email" dir="ltr" value={visitor.email} maxLength={254} onChange={event => setVisitor({ ...visitor, email: event.target.value })} /></label>
      <label>{t('Notes', 'ملاحظات')}<textarea rows={3} dir="auto" value={note} maxLength={2000} onChange={event => setNote(event.target.value)} /></label>
      <div className="sdk-two">
        <label>{t('Next step', 'الخطوة التالية')}<input dir="auto" value={nextStep} maxLength={200} onChange={event => setNextStep(event.target.value)} /></label>
        <label>{t('When', 'الموعد')}<input type="datetime-local" value={nextAt} onChange={event => setNextAt(event.target.value)} /></label>
      </div>
      {error && <p className="sac-error" role="alert">{error}</p>}
      {call.agent && <details className="sdk-from-agent sdk-talk"><summary>{t('What {name} (AI) learned', 'ما عرفه {name} (ذكاء اصطناعي)', { name: call.agentName ?? '' })}</summary><NotesList notes={call.notes} seen={call.seen} /><AgentTalk call={call} /></details>}
      <footer>
        <button type="submit" className="sac-primary" disabled={busy}>{busy && <Loader2 size={17} className="sac-spin" />}{t('Save', 'حفظ')}</button>
        {visitor.email && <button type="submit" name="mail" className="sac-secondary" disabled={busy}><Mail size={16} />{call.mails?.length ? t('Save and write another email', 'احفظ واكتب رسالة أخرى') : t('Save and write an email', 'احفظ واكتب رسالة')}</button>}
        <button type="button" className="sac-secondary" disabled={busy} onClick={() => (canSkip ? void run(() => skipResult(call.id)) : onDone())}>{canSkip ? t('Skip for now', 'تخطَّ الآن') : t('Close', 'إغلاق')}</button>
      </footer>
    </form>
  );
}
