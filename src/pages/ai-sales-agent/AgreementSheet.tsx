import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { BadgeCheck, FileSignature, Hourglass, Loader2, Printer, Undo2, X } from 'lucide-react';
import { teamAgreement, type Agreement } from './agreements';
import { useCopy } from './copy';
import type { CallRecord } from './desk';
import { agreementsOf, agreementState, deskError } from './deskText';
import { dateText, momentText } from './format';
import './agreement.css';

/** One agreement as both sides read it. What can be done with it goes below, as children. */
export function AgreementSheet({ agreement, children }: { agreement: Agreement; children?: ReactNode }) {
  const { t, language } = useCopy();
  const { title, price, terms, seller, consumer, withdrawDays, signedName, signedAt, lastDay, withdrawnAt, id } = agreement;
  return (
    <article className="agr">
      <header>
        <span className="slv-eyebrow"><bdi>{seller.split('\n')[0]}</bdi></span>
        <h2 dir="auto">{title}</h2>
        {price && <p className="agr-price"><span>{t('Price', 'السعر')}</span><b><bdi>{price}</bdi></b></p>}
      </header>
      <div className="agr-terms">{terms.split('\n').map((line, at) => <p key={at} dir="auto">{line}</p>)}</div>
      <section className="agr-seller"><h3>{t('Seller', 'مقدم الخدمة')}</h3>{seller.split('\n').map((line, at) => <p key={at} dir="auto">{line}</p>)}</section>
      {consumer && !withdrawnAt && <p className="agr-right">{lastDay
        ? t('You can withdraw from this agreement until {date}, without giving a reason.', 'يمكنك الانسحاب من هذا الاتفاق حتى {date} دون ذكر سبب.', { date: dateText(`${lastDay}T12:00:00`, language) })
        : t('After you sign, you have {days} days to withdraw without giving a reason. You can do that on this same page.', 'بعد التوقيع، لديك {days} يومًا للانسحاب دون ذكر سبب. يمكنك ذلك من هذه الصفحة نفسها.', { days: withdrawDays })}</p>}
      {signedAt && <p className="agr-signature"><BadgeCheck size={18} aria-hidden="true" /><span>{t('Signed by {name}', 'وقّعه {name}', { name: signedName ?? '' })}<small>{momentText(signedAt, language)} · {t('Number {number}', 'رقم {number}', { number: id.slice(0, 8).toUpperCase() })}</small></span></p>}
      {withdrawnAt && <p className="agr-signature" data-bad="true"><Undo2 size={18} aria-hidden="true" /><span>{t('Withdrawn', 'تم الانسحاب')}<small>{momentText(withdrawnAt, language)}</small></span></p>}
      {children}
    </article>
  );
}

/** The team's view of an agreement that was sent. `status` comes from the call, so a signature shows at once. */
export function TeamAgreement({ id, status, children }: { id: string; status?: string; children?: ReactNode }) {
  const { t } = useCopy();
  const [agreement, setAgreement] = useState<Agreement | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let open = true;
    teamAgreement(id).then(next => { if (open) { setAgreement(next); setError(''); } }).catch(failure => { if (open) setError(deskError(failure, t)); });
    return () => { open = false; };
  }, [id, status, t]);
  if (error) return <p className="sac-error" role="alert">{error}</p>;
  if (!agreement) return <p className="agr-loading"><Loader2 size={22} className="sac-spin" aria-label={t('Loading', 'جارٍ التحميل')} /></p>;
  return <AgreementSheet agreement={agreement}>
    {agreement.status === 'sent' && <p className="agr-wait" role="status"><Hourglass size={17} aria-hidden="true" />{t('Waiting for their signature', 'في انتظار توقيع العميل')}</p>}
    {children}
  </AgreementSheet>;
}

/** The agreements of one call, in the lists of calls and customers. */
export function AgreementLines({ call }: { call: Pick<CallRecord, 'agreements'> }) {
  const { t, language } = useCopy();
  const [open, setOpen] = useState('');
  const rows = agreementsOf(call);
  if (!rows.length) return null;
  return <>
    {rows.map(row => { const state = agreementState(row, t, language); return <p key={row.id} className="agr-line" data-tone={state.tone}>
      <FileSignature size={14} aria-hidden="true" /><span><bdi>{row.title}</bdi> · {state.text}</span>
      <button type="button" className="sdk-text" onClick={() => setOpen(row.id)}>{t('Read', 'اقرأ')}</button>
    </p>; })}
    {/* On the page itself, so that printing leaves out everything around it. */}
    {open && createPortal(<div className="sac-page sdk-room sdk-room-over agr-dialog" lang={language} role="dialog" aria-modal="true" aria-label={t('Agreement', 'اتفاق')} onKeyDown={event => { if (event.key === 'Escape') setOpen(''); }}>
      <div className="sdk-result-card sdk-preview">
        <button type="button" className="slv-close" autoFocus aria-label={t('Close', 'إغلاق')} onClick={() => setOpen('')}><X size={18} /></button>
        <TeamAgreement id={open} status={call.agreements?.[open]?.status}><PrintButton /></TeamAgreement>
      </div>
    </div>, document.body)}
  </>;
}

export function PrintButton() {
  const { t } = useCopy();
  return <button type="button" className="sac-secondary agr-print" onClick={() => window.print()}><Printer size={16} />{t('Print or save as PDF', 'اطبع أو احفظ PDF')}</button>;
}
