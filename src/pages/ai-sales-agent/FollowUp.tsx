import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Check, Copy as CopyIcon, Loader2, Send, Sparkles } from 'lucide-react';
import { LOCALE_OPTIONS } from '../../i18n/initialLocale';
import type { Language } from '../../store/slices/uiSlice';
import { useCopy } from './copy';
import { draftFollowUp, sendFollowUp, type CallRecord } from './desk';
import { deskError } from './deskText';
import { numbersIn, when } from './format';
import { refusal } from './liveApi';

const languageOf = (call: CallRecord, own: Language) => LOCALE_OPTIONS.find(option => option.code === call.visitor.language)?.code ?? own;

/** The email after a call. Where the AI is open it fills this in once, the salesperson changes what they like, and only their press sends it. */
export function FollowUp({ call, onDone }: { call: CallRecord; onDone: () => void }) {
  const { t, language: own } = useCopy();
  const [language, setLanguage] = useState<Language>(() => languageOf(call, own));
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [check, setCheck] = useState<string[]>([]);
  const [busy, setBusy] = useState<'' | 'draft' | 'send' | 'sent'>('draft');
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(false);
  /** Without the AI the salesperson writes it, so nothing may replace their words. */
  const [byHand, setByHand] = useState(false);
  const [copied, setCopied] = useState(false);
  const draft = useCallback(async (wanted: Language) => {
    setBusy('draft');
    setError('');
    try { const mail = await draftFollowUp(call.id, wanted); setSubject(mail.subject); setBody(mail.body); setCheck(mail.check); setByHand(mail.ai === false); } catch (failure) { setError(deskError(failure, t)); }
    setBusy('');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new language of the page must not write the email again
  }, [call.id]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the form opens
  useEffect(() => { void draft(language); }, [draft]);
  const send = async (event: FormEvent) => {
    event.preventDefault();
    setBusy('send');
    setError('');
    try { await sendFollowUp(call.id, { subject, body, language }); setBusy('sent'); } catch (failure) { setOffline(['mail-off', 'mail'].includes(refusal(failure).reason)); setError(deskError(failure, t)); setBusy(''); }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(`${subject}\n\n${body}`); setCopied(true); window.setTimeout(() => setCopied(false), 2000); } catch { setCopied(false); } };
  // Only the numbers that are still in the text need another look.
  const written = numbersIn(`${subject}\n${body}`), doubtful = check.filter(number => written.includes(number));
  if (busy === 'sent') return <div className="sdk-result" role="status"><header><h2>{t('Sent', 'تم الإرسال')}</h2><p>{t('The email is on its way to {email}. Their answer comes to your own inbox.', 'الرسالة في طريقها إلى {email}. سيصلك ردهم على بريدك.', { email: call.visitor.email ?? '' })}</p></header><footer><button type="button" className="sac-primary" autoFocus onClick={onDone}><Check size={17} />{t('Done', 'تم')}</button></footer></div>;
  return (
    <form className="sdk-result" onSubmit={event => void send(event)}>
      <header>
        <h2>{t('Email after the call', 'رسالة بعد المكالمة')}</h2>
        <p>{t('To', 'إلى')} <bdi dir="ltr">{call.visitor.email}</bdi></p>
      </header>
      {call.mails?.map(mail => <p key={mail.at} className="sdk-mailed"><Check size={15} />{t('Sent {date}: {subject}', 'أُرسلت {date}: {subject}', { date: when(mail.at, own), subject: mail.subject })}</p>)}
      <label>{t('Language', 'اللغة')}<select value={language} disabled={Boolean(busy)} onChange={event => { const next = event.target.value as Language; setLanguage(next); if (!byHand) void draft(next); }}>{LOCALE_OPTIONS.map(option => <option key={option.code} value={option.code}>{option.nativeLabel}</option>)}</select></label>
      {busy === 'draft' ? <p className="sdk-drafting" role="status"><Loader2 size={18} className="sac-spin" />{t('The AI is writing a first version…', 'الذكاء الاصطناعي يكتب نسخة أولى…')}</p> : <>
        <label>{t('Subject', 'العنوان')}<input required dir="auto" maxLength={150} value={subject} onChange={event => setSubject(event.target.value)} /></label>
        <label>{t('Message', 'الرسالة')}<textarea required rows={11} dir="auto" maxLength={5000} value={body} onChange={event => setBody(event.target.value)} /></label>
        {doubtful.length > 0 && <p className="sdk-warn" role="alert">{t('Check these numbers. They are not in the call or your offers: {numbers}', 'راجع هذه الأرقام. ليست في المكالمة أو عروضك: {numbers}', { numbers: doubtful.join(', ') })}</p>}
        <p className="sdk-hint">{t('Read it before you send it. Nothing leaves by itself.', 'اقرأها قبل الإرسال. لا يُرسل شيء من تلقاء نفسه.')}</p>
      </>}
      {error && <p className="sac-error" role="alert">{error}</p>}
      <footer>
        <button type="submit" className="sac-primary" disabled={Boolean(busy) || !subject.trim() || !body.trim()}>{busy === 'send' ? <Loader2 size={17} className="sac-spin" /> : <Send size={16} className="slv-flip" />}{t('Send', 'إرسال')}</button>
        {offline ? <button type="button" className="sac-secondary" onClick={() => void copy()}>{copied ? <Check size={16} /> : <CopyIcon size={16} />}{copied ? t('Copied', 'تم النسخ') : t('Copy the text', 'انسخ النص')}</button>
          : !byHand && <button type="button" className="sac-secondary" disabled={Boolean(busy)} onClick={() => void draft(language)}><Sparkles size={16} />{t('Write it again', 'اكتبها من جديد')}</button>}
        <button type="button" className="sac-secondary" disabled={busy === 'send'} onClick={onDone}>{t('Not now', 'ليس الآن')}</button>
      </footer>
    </form>
  );
}
