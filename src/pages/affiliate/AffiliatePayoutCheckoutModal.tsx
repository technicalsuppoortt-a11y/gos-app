import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Landmark,
  Lock,
  ShieldCheck,
  Smartphone,
  Trash2,
  UploadCloud,
  Wallet,
} from 'lucide-react';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { auth, backendError, storage } from '../../backend/firebase';
import {
  ALL_PAYOUT_METHODS,
  LEGACY_PAYOUT_METHODS,
  getAffiliatePayoutMethodLabel,
  recordManualAffiliatePayout,
  submitAffiliateTransfer,
  type AffiliateCommissionRecord,
  type AffiliatePayoutMethod,
  type AffiliateRecord,
} from '../../backend/affiliates';
import { convertMoney, EXCHANGE_RATES, useBillingIdentity, useCommunicationWallet, WALLET_CURRENCY } from '../../backend/billing';
import { translateText as t, useUILanguage } from '../../i18n/display';
import { showToast } from '../../utils/toast';
import { Modal, Spinner } from '../billing/ui';
import { formatUsd } from './AffiliateCharts';

interface AffiliatePayoutCheckoutModalProps {
  affiliate: AffiliateRecord;
  commissions: AffiliateCommissionRecord[];
  onClose: () => void;
  onSuccess: () => void;
}

const brandAssets: Partial<Record<AffiliatePayoutMethod, string>> = {
  vodafone_cash: 'vodafone.svg',
  instapay: 'instapay.png',
  etisalat_cash: 'etisalat.ico',
  orange_cash: 'orange.svg',
  stc_pay: 'stc.svg',
  paymob: 'paymob.svg',
};

function PayoutMethodBrandIcon({ method }: { method: AffiliatePayoutMethod }) {
  const asset = brandAssets[method];
  if (asset) {
    return (
      <span className="bl-brand-frame" style={{ background: '#ffffff', padding: 2 }}>
        <img className="bl-brand-logo" src={`/payment-brands/${asset}`} alt="" aria-hidden="true" />
      </span>
    );
  }
  if (method === 'bank_transfer') {
    return (
      <span className="bl-brand-frame" style={{ background: 'var(--bl-surface-2)', color: 'var(--bl-accent)' }}>
        <Landmark size={18} />
      </span>
    );
  }
  if (method === 'vodafone_cash' || method === 'instapay') {
    return (
      <span className="bl-brand-frame" style={{ background: 'var(--bl-surface-2)', color: 'var(--bl-accent)' }}>
        <Smartphone size={18} />
      </span>
    );
  }
  if (method === 'paypal' || method === 'wise') {
    return (
      <span className="bl-brand-frame" style={{ background: 'var(--bl-surface-2)', color: 'var(--bl-accent)' }}>
        <Wallet size={18} />
      </span>
    );
  }
  return (
    <span className="bl-brand-frame" style={{ background: 'var(--bl-surface-2)', color: 'var(--bl-accent)' }}>
      <CreditCard size={18} />
    </span>
  );
}

function methodLabel(id: AffiliatePayoutMethod): string {
  return getAffiliatePayoutMethodLabel(id);
}

export const AffiliatePayoutCheckoutModal: React.FC<AffiliatePayoutCheckoutModalProps> = ({
  affiliate,
  commissions,
  onClose,
  onSuccess,
}) => {
  const ar = useUILanguage().startsWith('ar');
  const label = (en: string, arabic: string) => ar ? arabic : t(en);
  const { uid } = useBillingIdentity();
  const { data: wallet, loading, error } = useCommunicationWallet(uid);
  const [pending, setPending] = useState(commissions.find(c => c.pendingTransferId)?.pendingTransferId);
  const [fromWallet, setFromWallet] = useState(Boolean(pending));
  const [confirmed, setConfirmed] = useState(false);
  const [failure, setFailure] = useState('');
  const attempt = useRef('');
  const configuredMethods = useMemo(() => {
    const cfg = affiliate.payoutMethodsConfig || {};
    const allKnown = [
      ...ALL_PAYOUT_METHODS.map(m => ({ id: m.id as AffiliatePayoutMethod, label: m.label })),
      ...LEGACY_PAYOUT_METHODS.map(m => ({ id: m.id as AffiliatePayoutMethod, label: m.label })),
    ];
    const active = allKnown
      .filter(m => cfg[m.id]?.enabled)
      .map(m => {
        const entry = cfg[m.id];
        return {
          id: m.id,
          label: m.label,
          details: entry?.iban || entry?.details || (m.id === affiliate.payoutMethod ? affiliate.payoutDetails : ''),
          bankName: entry?.bankName || '',
          accountHolder: entry?.accountHolder || '',
          instructions: entry?.instructions || '',
          isPrimary: m.id === affiliate.payoutMethod,
        };
      });
    if (active.length > 0) {
      return active.sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
    }
    const fallbackEntry = cfg[affiliate.payoutMethod];
    return [
      {
        id: affiliate.payoutMethod,
        label: methodLabel(affiliate.payoutMethod),
        details: fallbackEntry?.iban || fallbackEntry?.details || affiliate.payoutDetails || '',
        bankName: fallbackEntry?.bankName || '',
        accountHolder: fallbackEntry?.accountHolder || '',
        instructions: fallbackEntry?.instructions || '',
        isPrimary: true,
      },
    ];
  }, [affiliate]);

  const [selectedMethod, setSelectedMethod] = useState<AffiliatePayoutMethod>(
    configuredMethods[0]?.id || affiliate.payoutMethod,
  );
  const [referenceNumber, setReferenceNumber] = useState('');
  const [note, setNote] = useState('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState('');
  const [copiedKey, setCopiedKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [completed, setCompleted] = useState<{ amount: number; method: AffiliatePayoutMethod } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const idempotencyKey = useMemo(
    () => `aff-pay-${affiliate.id}-${commissions.map(c => c.id).sort().join('|').slice(0, 64)}`,
    [affiliate.id, commissions],
  );

  const totalAmount = useMemo(
    () => Math.round(commissions.reduce((sum, c) => sum + c.commissionAmount, 0) * 100) / 100,
    [commissions],
  );

  const selectedEntry = useMemo(
    () => configuredMethods.find(m => m.id === selectedMethod) || configuredMethods[0],
    [configuredMethods, selectedMethod],
  );

  const copyDestination = (value: string, key: string) => {
    if (!value) return;
    void navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
    showToast.success(t('Account details copied!'));
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setReceiptFile(file);
    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = () => setReceiptPreview(String(reader.result || ''));
      reader.readAsDataURL(file);
    } else {
      setReceiptPreview('');
    }
  };

  const removeReceipt = () => {
    setReceiptFile(null);
    setReceiptPreview('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const uploadReceipt = async (): Promise<string> => {
    if (!receiptFile) return '';
    try {
      const uid = auth.currentUser?.uid || 'super_admin';
      const ext = receiptFile.name.split('.').pop() || 'png';
      const fileName = `aff_payout_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
      const storageRef = ref(storage, `affiliatePayoutReceipts/${uid}/${fileName}`);
      const snap = await uploadBytes(storageRef, receiptFile, {
        contentType: receiptFile.type || 'image/png',
      });
      return await getDownloadURL(snap.ref);
    } catch {
      return receiptPreview || '';
    }
  };

  const currency = wallet?.currency || WALLET_CURRENCY;
  const available = Math.max(0, Math.floor(((wallet?.balance ?? 0) - (wallet?.held ?? 0) + 0.000001) * 100) / 100);
  const debit = convertMoney(totalAmount, 'USD', currency);
  const amountEgp = convertMoney(totalAmount, 'USD', 'EGP');
  const money = (value: number) => <bdi dir="ltr">{currency} {value.toFixed(2)}</bdi>;
  const validNumber = /^01[0125]\d{8}$/.test((selectedEntry?.details || '').replace(/[ ()-]/g, '').replace(/^\+?20/, '0'));
  const supported = ['vodafone_cash', 'orange_cash', 'etisalat_cash'].includes(selectedMethod);
  const warning = !supported ? label('Use a supported mobile wallet or pay manually.', 'اختر محفظة فودافون أو أورنج أو اتصالات أو حوّل يدويًا.')
    : !validNumber ? label('The partner must save a valid wallet number.', 'لازم الشريك يحفظ رقم محفظة صحيح أولًا.')
    : loading ? label('Loading balance…', 'جارٍ تحميل الرصيد…')
    : error || !wallet || !Object.hasOwn(EXCHANGE_RATES, currency) ? label('Wallet unavailable', 'المحفظة غير متاحة')
    : available < debit ? label('Insufficient balance', 'الرصيد غير كافٍ') : '';
  const disabled = busy || commissions.length === 0 || (fromWallet && !pending && (!!warning || !confirmed || debit <= 0));

  const handleSubmit = async () => {
    if (disabled || !selectedEntry) return;
    setBusy(true);
    try {
      if (fromWallet) {
        setFailure('');
        attempt.current ||= pending || crypto.randomUUID();
        const result = await submitAffiliateTransfer(pending
          ? { operation: 'checkAffiliatePayout', attemptId: pending }
          : {
              operation: 'payAffiliateWallet', attemptId: attempt.current, affiliateId: affiliate.id,
              commissionIds: commissions.map(c => c.id), payoutMethod: selectedEntry.id,
              payoutDestination: selectedEntry.details, amountUsd: totalAmount, amountEgp,
              currency, debit, note: note.trim(),
            });
        setConfirmed(false);
        if (result.status !== 'success' && result.status !== 'failed') {
          setPending(attempt.current);
        } else if (result.status === 'failed') {
          attempt.current = '';
          setPending(undefined);
          setFailure(label('Transfer failed. Funds released.', 'فشل التحويل وتم فك حجز المبلغ.'));
        } else {
          setCompleted({ amount: result.amountUsd, method: result.payoutMethod });
          showToast.success(label('Paymob confirmed the transfer.', 'أكدت Paymob نجاح التحويل.'));
          onSuccess();
        }
        return;
      }
      const receiptUrl = receiptFile ? await uploadReceipt() : '';
      await recordManualAffiliatePayout({
        affiliateId: affiliate.id,
        commissionIds: commissions.map(c => c.id),
        payoutMethod: selectedEntry.id,
        payoutDestination: selectedEntry.details,
        referenceNumber: referenceNumber.trim(),
        note: note.trim(),
        ...(receiptUrl ? { receiptUrl } : {}),
        ...(receiptFile?.name ? { receiptName: receiptFile.name } : {}),
        idempotencyKey,
      });
      setCompleted({ amount: totalAmount, method: selectedEntry.id });
      showToast.success(t('Affiliate payout recorded successfully.'));
      onSuccess();
    } catch (err) {
      if (fromWallet) {
        setConfirmed(false);
        const code = (err as { code?: string })?.code || '';
        if (attempt.current && !['functions/failed-precondition', 'functions/invalid-argument',
          'functions/permission-denied', 'functions/not-found', 'functions/unauthenticated'].includes(code)) {
          setPending(attempt.current);
        }
      }
      showToast.error(backendError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      wide
      title={label('Partner Payout Checkout', 'صرف عمولة الشريك')}
      icon={<Lock size={18} />}
      onClose={onClose}
      footer={
        completed ? (
          <button type="button" className="bl-btn primary" onClick={onClose}>
            {t('Done')}
          </button>
        ) : (
          <div className="bl-checkout-footer-actions">
            <button type="button" className="bl-btn bl-checkout-cancel-btn" onClick={onClose}>
              {t('Cancel')}
            </button>
            <button
              type="button"
              className="bl-btn primary bl-checkout-submit-btn"
              disabled={disabled}
              onClick={() => void handleSubmit()}
            >
              {busy ? <Spinner /> : <ShieldCheck size={16} />}
              <span>{pending ? label('Check transfer', 'استعلم عن التحويل') : fromWallet ? label('Transfer from wallet', 'حوّل من المحفظة') : label('Record manual payout', 'تسجيل التحويل اليدوي')}</span>
            </button>
          </div>
        )
      }
    >
      {completed ? (
        <div style={{ textAlign: 'center', padding: '36px 16px', display: 'grid', gap: 16, justifyItems: 'center' }}>
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: '50%',
              background: 'var(--bl-success-soft, rgba(16,185,129,0.14))',
              color: 'var(--bl-success, #10b981)',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <CheckCircle2 size={36} />
          </div>
          <h3 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>
            {t('Payout Recorded Successfully')}
          </h3>
          <p style={{ margin: 0, color: 'var(--bl-muted)', fontSize: 14, maxWidth: 460, lineHeight: 1.6 }}>
            {fromWallet ? label('Paymob confirmed the transfer.', 'أكدت Paymob نجاح التحويل.') : t('This manual partner payout has been logged in the auditable payouts ledger without altering platform subscription MRR.')}
          </p>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '8px 16px',
              borderRadius: 999,
              background: 'var(--bl-surface-2)',
              border: '1px solid var(--bl-border)',
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            <span>{affiliate.name}</span>
            <span>·</span>
            <span>{t(methodLabel(completed.method))}</span>
            <span>·</span>
            <span style={{ color: 'var(--bl-accent)' }}>{formatUsd(completed.amount)}</span>
          </div>
        </div>
      ) : (
        <div className="bl-checkout-grid">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,application/pdf"
            style={{ display: 'none' }}
            onChange={handleFileChange}
          />

          {/* Left Column: Payout Summary & Included Commissions */}
          <div className="bl-checkout-col">
            <div
              style={{
                padding: 18,
                borderRadius: 14,
                background: 'var(--bl-surface-2)',
                border: '1px solid var(--bl-border)',
                display: 'grid',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                <div>
                  <small style={{ color: 'var(--bl-muted)', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', display: 'block' }}>
                    {label('Partner payout', 'عمولة الشريك')}
                  </small>
                  <h3 style={{ margin: '4px 0 0', fontSize: 16.5, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Wallet size={17} color="var(--bl-accent)" />
                    <span>{affiliate.name}</span>
                  </h3>
                  <small style={{ color: 'var(--bl-muted)', fontSize: 12 }}>
                    {affiliate.email} {affiliate.refCode ? `· ${affiliate.refCode}` : ''}
                  </small>
                </div>
                <span className="bl-pill violet plain">{label('Matured', 'مستحقة')}</span>
              </div>

              <div style={{ borderBlockStart: '1px solid var(--bl-border)', paddingBlockStart: 12, display: 'grid', gap: 8, fontSize: 13 }}>
                <div className="bl-checkout-breakdown-row" style={{ color: 'var(--bl-muted)' }}>
                  <span>{label('Included Commissions', 'العمولات المشمولة')}</span>
                  <b className="bl-checkout-breakdown-val">{commissions.length}</b>
                </div>
                <div style={{ maxHeight: 160, overflowY: 'auto', display: 'grid', gap: 6 }}>
                  {commissions.map(c => (
                    <div
                      key={c.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '7px 10px',
                        borderRadius: 9,
                        background: 'var(--bl-surface)',
                        border: '1px solid var(--bl-border)',
                        fontSize: 12,
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <strong style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {c.planName}
                        </strong>
                        <small style={{ color: 'var(--bl-muted)' }}>
                          {c.createdAt.slice(0, 10)} · {c.commissionRate}%
                        </small>
                      </div>
                      <strong className="aff-tabular" style={{ color: '#10b981', flexShrink: 0 }}>
                        {formatUsd(c.commissionAmount)}
                      </strong>
                    </div>
                  ))}
                </div>

                <div className="bl-checkout-total-row">
                  <span>{label('Total Payout Due', 'إجمالي المستحق')}</span>
                  <span className="bl-checkout-total-val">{formatUsd(totalAmount)}</span>
                </div>
              </div>
            </div>

            {/* Payout Note */}
            {!pending && (
            <div style={{ padding: 14, borderRadius: 14, background: 'var(--bl-surface-2)', border: '1px solid var(--bl-border)', display: 'grid', gap: 8 }}>
              {!fromWallet && <>
              <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--bl-text)' }}>
                {t('Payout Reference / Transaction ID')}
              </label>
              <input
                type="text"
                className="bl-input"
                maxLength={200}
                placeholder={t('e.g. InstaPay #TX-98412 or Wise Transfer ID')}
                value={referenceNumber}
                onChange={e => setReferenceNumber(e.target.value)}
              />
              </>}
              <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--bl-text)', marginTop: 4 }}>
                {t('Internal Note (Optional)')}
              </label>
              <textarea
                className="bl-input"
                style={{ minHeight: 68, paddingBlock: 10 }}
                maxLength={600}
                placeholder={label('Add settlement details for audit trail…', 'أضف تفاصيل التسوية…')}
                value={note}
                onChange={e => setNote(e.target.value)}
              />
            </div>)}
          </div>

          {/* Right Column: Affiliate's Configured Payment Methods & Receipt */}
          <div className="bl-checkout-col">
            {pending ? (
              <div role="status" style={{ display: 'grid', gap: 10, overflowWrap: 'anywhere' }}>
                <strong>{label('Awaiting Paymob confirmation', 'في انتظار تأكيد Paymob')}</strong>
                <bdi>{pending}</bdi>
                {label('Funds are reserved. Check this transfer before making another payment.', 'المبلغ محجوز. استعلم عن حالة الحوالة قبل أي دفعة أخرى.')}
              </div>
            ) : <>
            <div style={{ display: 'grid', gap: 8 }}>
              <strong>{label('Select Payment Option', 'اختر خيار الدفع')}</strong>
              <div className="bl-checkout-pay-sources">
                {[true, false].map(isWallet => {
                  const active = isWallet === fromWallet;
                  return (
                    <button key={String(isWallet)} type="button" className="bl-checkout-pay-source-btn"
                      disabled={busy} aria-pressed={active}
                      onClick={() => { setFromWallet(isWallet); setConfirmed(false); setFailure(''); }}
                      style={{
                        display: 'grid', gap: 6, padding: 13, borderRadius: 12, textAlign: 'start', cursor: 'pointer',
                        border: '1px solid ' + (active ? 'var(--bl-accent)' : 'var(--bl-border)'),
                        boxShadow: active ? 'inset 0 0 0 1px var(--bl-accent)' : undefined,
                        color: active ? 'var(--bl-accent)' : 'var(--bl-text)',
                        background: active ? 'var(--bl-accent-soft)' : 'var(--bl-surface)',
                      }}>
                      <strong style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        {isWallet ? <Wallet size={16} /> : <CreditCard size={16} />}
                        {isWallet ? label('From Wallet', 'من المحفظة') : label('Pay Now', 'ادفع الآن')}
                      </strong>
                      <small style={{ color: 'var(--bl-muted)' }}>
                        {isWallet ? loading ? '…' : error || !wallet ? label('Unavailable', 'غير متاح') :
                          <>{label('Available', 'المتاح')} · {money(available)}</> : label('Manual transfer / receipt', 'تحويل يدوي / رفع إيصال')}
                      </small>
                    </button>
                  );
                })}
              </div>
              {!fromWallet && <small>{label('Transfer externally first. This only records payment.', 'حوّل المبلغ خارج المنصة أولًا. هذا الخيار يسجّل التحويل فقط.')}</small>}
            </div>
            <div style={{ display: 'grid', gap: 10 }}>
              <div style={{ fontSize: 13, fontWeight: 800 }}>
                {label('Select Partner Payment Method', 'اختر وسيلة استلام الشريك')}
              </div>

              <div style={{ display: 'grid', gap: 8 }}>
                {configuredMethods.map(m => {
                  const isSelected = selectedEntry?.id === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      disabled={busy}
                      onClick={() => { setSelectedMethod(m.id); setConfirmed(false); setFailure(''); }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        width: '100%',
                        padding: '12px 14px',
                        borderRadius: 12,
                        border: isSelected ? '1.5px solid var(--bl-accent, #7c3aed)' : '1px solid var(--bl-border)',
                        background: isSelected ? 'rgba(124, 58, 237, 0.06)' : 'var(--bl-surface)',
                        color: 'inherit',
                        cursor: 'pointer',
                        textAlign: 'start',
                        transition: 'all 0.16s ease',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                        <PayoutMethodBrandIcon method={m.id} />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: 13.5 }}>{t(m.label)}</strong>
                            {m.isPrimary && (
                              <span
                                style={{
                                  fontSize: 10,
                                  fontWeight: 700,
                                  padding: '1px 6px',
                                  borderRadius: 999,
                                  background: 'rgba(124, 58, 237, 0.12)',
                                  color: '#7c3aed',
                                }}
                              >
                                {t('Default')}
                              </span>
                            )}
                          </div>
                          <small
                            style={{
                              display: 'block',
                              fontSize: 12,
                              color: 'var(--bl-muted)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                              maxWidth: 260,
                            }}
                          >
                            {m.details || label('No account details saved', 'لا توجد بيانات حساب محفوظة')}
                          </small>
                        </div>
                      </div>
                      <span
                        style={{
                          fontSize: 11.5,
                          fontWeight: 700,
                          color: isSelected ? 'var(--bl-accent, #7c3aed)' : 'var(--bl-muted)',
                          flexShrink: 0,
                        }}
                      >
                        {fromWallet ? ['vodafone_cash','etisalat_cash','orange_cash'].includes(m.id) ? 'Paymob' : '—' : t('Manual')}
                      </span>
                    </button>
                  );
                })}
              </div>

              {selectedEntry?.details && (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: 'var(--bl-surface-2)',
                    border: '1px solid var(--bl-border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    fontSize: 12.5,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <small style={{ color: 'var(--bl-muted)', display: 'block', fontSize: 11 }}>
                      {label('Transfer Destination', 'وجهة التحويل')}
                    </small>
                    <strong dir="ltr" style={{ wordBreak: 'break-all', display: 'inline-block' }}>
                      {selectedEntry.details}
                    </strong>
                    {(selectedEntry.bankName || selectedEntry.accountHolder) && (
                      <small style={{ color: 'var(--bl-muted)', display: 'block', fontSize: 11, marginTop: 2 }}>
                        {[selectedEntry.bankName, selectedEntry.accountHolder].filter(Boolean).join(' · ')}
                      </small>
                    )}
                    {selectedEntry.instructions && (
                      <small style={{ color: 'var(--bl-muted)', display: 'block', fontSize: 11, marginTop: 2 }}>
                        {selectedEntry.instructions}
                      </small>
                    )}
                  </div>
                  <button
                    type="button"
                    className="aff-secondary-btn"
                    style={{ minHeight: 32, padding: '4px 10px', fontSize: 11.5, flexShrink: 0 }}
                    onClick={() => copyDestination(selectedEntry.details, selectedEntry.id)}
                  >
                    {copiedKey === selectedEntry.id ? <Check size={13} /> : <Copy size={13} />}
                    <span>{t('Copy')}</span>
                  </button>
                </div>
              )}
            </div>

            {fromWallet ? (
              <div style={{ display: 'grid', gap: 10, padding: 14, borderRadius: 14, background: 'var(--bl-surface-2)', fontSize: 13 }}>
                <div className="bl-checkout-breakdown-row"><span>{label('Wallet debit', 'الخصم من المحفظة')}</span>{money(debit)}</div>
                <div className="bl-checkout-breakdown-row"><span>{available < debit ? label('Shortfall', 'المبلغ الناقص') : label('Remaining', 'المتبقي')}</span>{money(Math.abs(available - debit))}</div>
                <div className="bl-checkout-total-row"><strong>{label('Partner receives', 'يستلم الشريك')}</strong><bdi dir="ltr">EGP {amountEgp.toFixed(2)}</bdi></div>
                {failure && <span role="alert">{failure}</span>}
                {warning ? <strong role="status">{warning}</strong> : (
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input type="checkbox" disabled={busy} checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
                    {label('Confirm external transfer via Paymob to', 'أؤكد التحويل الخارجي عبر Paymob إلى')} <bdi>{selectedEntry.details}</bdi>
                  </label>
                )}
              </div>
            ) : (
            <div style={{ display: 'grid', gap: 8, marginTop: 6 }}>
              <div style={{ fontSize: 13, fontWeight: 800 }}>
                {label('Transfer Receipt (Optional)', 'إيصال التحويل (اختياري)')}
              </div>
              {receiptFile ? (
                <div
                  style={{
                    padding: 12,
                    borderRadius: 12,
                    border: '1px solid var(--bl-border)',
                    background: 'var(--bl-surface-2)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                    {receiptPreview && (
                      <img
                        src={receiptPreview}
                        alt=""
                        style={{ width: 44, height: 44, borderRadius: 8, objectFit: 'cover', border: '1px solid var(--bl-border)' }}
                      />
                    )}
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ fontSize: 12.5, display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {receiptFile.name}
                      </strong>
                      <small style={{ color: 'var(--bl-muted)' }}>
                        {(receiptFile.size / 1024).toFixed(1)} KB
                      </small>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="aff-secondary-btn"
                    style={{ minHeight: 32, padding: '0 10px' }}
                    onClick={removeReceipt}
                    aria-label={t('Remove receipt')}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  style={{
                    padding: '18px 14px',
                    borderRadius: 12,
                    border: '1.5px dashed var(--bl-border)',
                    background: 'var(--bl-surface-2)',
                    color: 'var(--bl-muted)',
                    cursor: 'pointer',
                    display: 'grid',
                    justifyItems: 'center',
                    gap: 6,
                    fontSize: 12.5,
                  }}
                >
                  <UploadCloud size={22} color="var(--bl-accent)" />
                  <strong style={{ color: 'var(--bl-text)' }}>{label('Upload Transfer Receipt', 'رفع إيصال التحويل')}</strong>
                  <small>{t('PNG, JPG, WebP, or PDF')}</small>
                </button>
              )}
            </div>)}
            </>}
          </div>
        </div>
      )}
    </Modal>
  );
};
