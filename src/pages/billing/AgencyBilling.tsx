import { Coins, Mail, ShieldCheck, Wallet } from 'lucide-react';
import { useAgencyBilling } from '../../backend/billing';
import { Stat, StatusPill, useCopy } from './ui';

export function AgencyBilling({ uid, showWalletBalance = true }: { uid: string; showWalletBalance?: boolean }) {
  const c = useCopy();
  const { data, loading, error } = useAgencyBilling(uid);
  const formattedCredits = data
    ? new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(data.credits ?? 0)
    : '—';
  const formattedEmailCredits = data
    ? new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(data.emailCredits ?? 0)
    : '—';

  return (
    <div className="bl" dir={c.dir}>
      <header className="bl-head">
        <div>
          <span className="bl-eyebrow">{c.t('Agency user', 'مستخدم وكالة')}</span>
          <h2>
            <span className="bl-head-icon">
              <Wallet size={19} />
            </span>
            {c.t('Shared billing', 'الفوترة المشتركة')}
          </h2>
          <p>
            {c.t(
              'This workspace shares your Platform Admin’s live Wallet balance and Available credits in real time.',
              'تستخدم مساحة العمل محفظة مسؤول المنصة ورصيده المتاح بشكل مباشر ولحظي.'
            )}
          </p>
        </div>
        {data && <StatusPill status={data.active ? 'active' : 'expired'} c={c} />}
      </header>

      {loading && !data && (
        <p role="status">{c.t('Loading shared balances…', 'جارٍ تحميل الأرصدة المشتركة…')}</p>
      )}
      {error && !data && (
        <p className="gos-ai-error-alert" role="alert">
          {error}
        </p>
      )}

      {data && (
        <>
          {!data.active && (
            <p className="bl-banner warn">
              {c.t(
                'Ask the Platform Admin to activate billing for paid tools.',
                'اطلب من مسؤول المنصة تفعيل الفوترة لاستخدام الأدوات المدفوعة.'
              )}
            </p>
          )}

          <div className="bl-stats">
            {showWalletBalance && (
              <Stat
                tone="green"
                icon={<Wallet size={18} />}
                label={c.t('Wallet', 'المحفظة')}
                value={<span dir="ltr">{c.money(data.communicationBalance, data.currency)}</span>}
                hint={c.t('Synced with Platform Admin wallet', 'متزامن مع محفظة مسؤول المنصة')}
              />
            )}
            <Stat
              tone="violet"
              icon={<Coins size={18} />}
              label={c.t('Available credits', 'الرصيد المتاح')}
              value={<span dir="ltr">{formattedCredits}</span>}
              hint={c.t('Shared AI & workspace credits', 'رصيد الذكاء الاصطناعي المشترك')}
            />
            <Stat
              icon={<Mail size={18} />}
              label={c.t('Available email credits', 'رصيد البريد الإلكتروني المتاح')}
              value={<span dir="ltr">{formattedEmailCredits}</span>}
              hint={c.t('Shared outbound email quota', 'حصة رسائل البريد المشتركة')}
            />
          </div>

          <div className="bl-banner info">
            <ShieldCheck size={17} />
            <span>
              {c.t(
                'Subscriptions, credit packs, and wallet top-ups are managed directly by your Platform Admin and reflected here automatically.',
                'تُدار الاشتراكات وباقات الرصيد وشحن المحفظة مباشرةً بواسطة مسؤول المنصة وتنعكس هنا تلقائياً.'
              )}
            </span>
          </div>
        </>
      )}
    </div>
  );
}
