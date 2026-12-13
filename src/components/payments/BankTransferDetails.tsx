import { translateText as t } from '../../i18n/display';

/** Bank identity accompanies the separately displayed, copyable transfer reference. */
export function BankTransferDetails({ method }: { method: { provider?: string; bankName?: string; accountHolder?: string } }) {
  if (method.provider !== 'bank' || (!method.bankName && !method.accountHolder)) return null;
  return <dl style={{ display: 'grid', gap: 8, margin: '10px 0', fontSize: 13, overflowWrap: 'anywhere' }}>
    {method.bankName && <div><dt style={{ opacity: 0.7, fontSize: 12 }}>{t('Bank name')}</dt><dd style={{ margin: 0 }} dir="auto">{method.bankName}</dd></div>}
    {method.accountHolder && <div><dt style={{ opacity: 0.7, fontSize: 12 }}>{t('Account holder name')}</dt><dd style={{ margin: 0 }} dir="auto">{method.accountHolder}</dd></div>}
  </dl>;
}
