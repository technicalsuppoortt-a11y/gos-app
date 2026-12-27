import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { BadgeCheck, Copy as CopyIcon, ExternalLink, Loader2, Mail, Undo2 } from 'lucide-react';
import { mailAgreement, readAgreement, signAgreement, withdrawAgreement, type AgreementAccess, type OwnAgreement } from './agreements';
import { AgreementSheet, PrintButton } from './AgreementSheet';
import { useCopy, type Copy } from './copy';
import { dateText } from './format';
import { refusal } from './liveApi';

function problemText(error: unknown, t: Copy): string {
  switch (refusal(error).reason) {
    case 'signature': return t('Type your full name to sign.', 'اكتب اسمك بالكامل للتوقيع.');
    case 'email': return t('Enter your full email address, so we can send you your copy.', 'اكتب بريدك الإلكتروني كاملًا حتى نرسل لك نسختك.');
    case 'agreement-replaced': return t('This agreement was replaced by a newer one.', 'تم استبدال هذا الاتفاق باتفاق أحدث.');
    case 'agreement-expired': return t('The time to sign this agreement is over. Ask for a new one.', 'انتهت مدة توقيع هذا الاتفاق. اطلب اتفاقًا جديدًا.');
    case 'withdraw-late': return t('The time to withdraw from this agreement is over.', 'انتهت مدة الانسحاب من هذا الاتفاق.');
    case 'mails': return t('This agreement was already sent many times. Look in your spam folder too.', 'أُرسل هذا الاتفاق مرات كثيرة بالفعل. راجع أيضًا مجلد الرسائل غير المرغوبة.');
    case 'mail-failed': case 'no-mail': return t('The email could not be sent. Copy the link instead.', 'تعذر إرسال البريد الإلكتروني. انسخ الرابط بدلًا من ذلك.');
    case 'offline': return t('No connection. Check your internet, then try again.', 'لا يوجد اتصال. تحقق من الإنترنت ثم حاول مرة أخرى.');
    default: return t('Something went wrong. Reload the page and try again.', 'حدث خطأ. أعد تحميل الصفحة وحاول مرة أخرى.');
  }
}

/** The customer's side of an agreement: read, sign now or later, keep a copy, and withdraw. `inCall`: it is on the screen of a call. */
export function AgreementSign({ access, inCall = false, onOpen }: { access: AgreementAccess; inCall?: boolean; onOpen?: (agreement: OwnAgreement) => void }) {
  const { t, language } = useCopy();
  const [agreement, setAgreement] = useState<OwnAgreement | null | undefined>(undefined);
  const [offline, setOffline] = useState(false);
  const [mode, setMode] = useState<'' | 'later' | 'withdraw'>('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState('');
  const [copied, setCopied] = useState(false);
  const show = useCallback((next: OwnAgreement) => { setAgreement(next); setEmail(now => now || next.email || ''); onOpen?.(next); }, [onOpen]);
  const key = JSON.stringify(access);
  const load = useCallback(() => {
    setOffline(false);
    readAgreement(JSON.parse(key) as AgreementAccess, language).then(show).catch(failure => { if (refusal(failure).reason === 'agreement-gone') setAgreement(null); else setOffline(true); });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a change of language must not load it again
  }, [key, show]);
  useEffect(load, [load]);

  if (offline && !agreement) return <div className="agr-note"><p>{t('No connection. Check your internet, then try again.', 'لا يوجد اتصال. تحقق من الإنترنت ثم حاول مرة أخرى.')}</p><button type="button" className="sac-secondary" onClick={load}>{t('Try again', 'حاول مرة أخرى')}</button></div>;
  if (agreement === null) return <div className="agr-note"><h2>{t('This agreement is not available', 'هذا الاتفاق غير متاح')}</h2><p>{t('Check the link, or ask the person who sent it to you.', 'تأكد من الرابط أو اسأل من أرسله إليك.')}</p></div>;
  if (!agreement) return <p className="agr-loading"><Loader2 size={24} className="sac-spin" aria-label={t('Loading', 'جارٍ التحميل')} /></p>;

  const run = async (action: () => Promise<OwnAgreement>, after?: (next: OwnAgreement) => void) => {
    setBusy(true);
    setError('');
    try { const next = await action(); show(next); after?.(next); } catch (failure) {
      setError(problemText(failure, t));
      // Somebody else changed it in between, so what stands here is out of date.
      if (['agreement-replaced', 'agreement-expired', 'withdraw-late'].includes(refusal(failure).reason)) load();
    } finally { setBusy(false); }
  };
  const sign = (event: FormEvent) => { event.preventDefault(); void run(() => signAgreement(access, language, name.trim(), email.trim()), next => setSent(next.copied ? next.email ?? '' : '')); };
  const send = (event: FormEvent) => { event.preventDefault(); void run(() => mailAgreement(access, language, email.trim()), next => setSent(next.email ?? '')); };
  const withdraw = (event: FormEvent) => { event.preventDefault(); void run(() => withdrawAgreement(access, language, email.trim()), next => { setSent(next.copied ? next.email ?? '' : ''); setMode(''); }); };
  const link = window.location.origin + agreement.path;
  const copy = () => void navigator.clipboard.writeText(link).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2500); }).catch(() => undefined);
  const wait = busy && <Loader2 size={17} className="sac-spin" />;
  const emailField = (required: boolean) => <label>{required ? t('Your email', 'بريدك الإلكتروني') : t('Your email, for your copy (optional)', 'بريدك الإلكتروني لنسختك (اختياري)')}<input type="email" dir="ltr" autoComplete="email" maxLength={254} required={required} value={email} onChange={event => setEmail(event.target.value)} /></label>;
  const linkBox = <div className="agr-link"><input readOnly dir="ltr" value={link} aria-label={t('Link to your agreement', 'رابط الاتفاق')} onFocus={event => event.target.select()} /><button type="button" className="sac-secondary" onClick={copy}><CopyIcon size={16} />{copied ? t('Copied', 'تم النسخ') : t('Copy the link', 'انسخ الرابط')}</button></div>;
  const problem = error && <p className="sac-error" role="alert">{error}</p>;
  const { status, consumer, price, mail } = agreement;
  // With a price to pay, the button itself has to say that signing means paying.
  const signLabel = consumer && price ? t('Order with obligation to pay', 'أوافق وألتزم بالدفع') : t('Sign', 'وقّع');

  return (
    <AgreementSheet agreement={agreement}>
      {status === 'canceled' && <p className="agr-over" role="status">{t('This agreement was replaced by a newer one.', 'تم استبدال هذا الاتفاق باتفاق أحدث.')}</p>}
      {status === 'expired' && <p className="agr-over" role="status">{t('The time to sign this agreement is over. Ask for a new one.', 'انتهت مدة توقيع هذا الاتفاق. اطلب اتفاقًا جديدًا.')}</p>}

      {status === 'sent' && mode === '' && <form className="agr-form" onSubmit={sign}>
        <label>{t('Your full name', 'اسمك بالكامل')}<input required minLength={2} maxLength={120} dir="auto" autoComplete="name" value={name} onChange={event => setName(event.target.value)} /><small>{t('Typing your name here is your signature.', 'كتابة اسمك هنا هي توقيعك.')}</small></label>
        {mail && emailField(consumer)}
        <label className="agr-tick"><input type="checkbox" required checked={agreed} onChange={event => setAgreed(event.target.checked)} /><span>{t('I have read this agreement and I agree to it.', 'قرأت هذا الاتفاق وأوافق عليه.')}</span></label>
        {problem}
        <button type="submit" className="sac-primary" disabled={busy}>{wait}{signLabel}</button>
        <button type="button" className="sdk-text" onClick={() => { setMode('later'); setError(''); setSent(''); }}>{t('Send it to me, I will sign later', 'أرسله لي وسأوقّع لاحقًا')}</button>
      </form>}
      {status === 'sent' && mode === 'later' && <div className="agr-form">
        {sent ? <p className="slv-saved" role="status"><Mail size={17} />{t('We sent it to {email}. You can sign from there until {date}.', 'أرسلناه إلى {email}. يمكنك التوقيع من هناك حتى {date}.', { email: sent, date: dateText(agreement.expiresAt, language) })}</p>
          : mail ? <form className="agr-form" onSubmit={send}>{emailField(true)}{problem}<button type="submit" className="sac-primary" disabled={busy}>{wait}{t('Send it to me', 'أرسله لي')}</button></form>
          : <p>{t('Keep this link. You can sign from it until {date}.', 'احتفظ بهذا الرابط. يمكنك التوقيع منه حتى {date}.', { date: dateText(agreement.expiresAt, language) })}</p>}
        {(!mail || error) && linkBox}
        <button type="button" className="sdk-text" onClick={() => { setMode(''); setError(''); }}>{t('Sign it now instead', 'أوقّعه الآن')}</button>
      </div>}

      {(status === 'signed' || status === 'withdrawn') && mode === '' && <div className="agr-form">
        <p className="slv-saved" role="status"><BadgeCheck size={18} />{status === 'signed' ? t('Thank you. This agreement is signed.', 'شكرًا لك. تم توقيع هذا الاتفاق.') : t('We received your withdrawal. This agreement no longer applies.', 'استلمنا انسحابك. لم يعد هذا الاتفاق ساريًا.')}</p>
        {sent ? <p role="status">{t('We sent a copy to {email}.', 'أرسلنا نسخة إلى {email}.', { email: sent })}</p>
          : mail && <form className="agr-again" onSubmit={send}>{emailField(true)}<button type="submit" className="sac-secondary" disabled={busy}>{wait || <Mail size={16} />}{t('Send me a copy', 'أرسل لي نسخة')}</button></form>}
        {problem}
        {inCall ? <a className="sac-secondary" href={agreement.path} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} />{t('Open my copy', 'افتح نسختي')}</a> : <PrintButton />}
        {agreement.canWithdraw && <button type="button" className="sac-secondary agr-withdraw" onClick={() => { setMode('withdraw'); setError(''); }}><Undo2 size={16} />{t('Withdraw from contract here', 'الانسحاب من الاتفاق')}</button>}
      </div>}
      {status === 'signed' && mode === 'withdraw' && <form className="agr-form agr-leave" onSubmit={withdraw}>
        <h3>{t('Withdraw from this agreement?', 'هل تريد الانسحاب من هذا الاتفاق؟')}</h3>
        <p>{t('{name} withdraws from “{title}”. You do not have to give a reason.', '{name} ينسحب من «{title}». لست مطالبًا بذكر سبب.', { name: agreement.signedName ?? '', title: agreement.title })}</p>
        {mail && emailField(true)}
        {problem}
        <button type="submit" className="sac-primary agr-confirm" disabled={busy}>{wait}{t('Confirm withdrawal', 'تأكيد الانسحاب')}</button>
        <button type="button" className="sac-secondary" onClick={() => setMode('')}>{t('Keep the agreement', 'الاحتفاظ بالاتفاق')}</button>
      </form>}
    </AgreementSheet>
  );
}
