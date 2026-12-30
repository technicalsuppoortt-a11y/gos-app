import { useCopy, type Copy } from './copy';
import type { RepStatus } from './desk';

const statuses = (t: Copy): [RepStatus, string][] => [['available', t('Available', 'متاح')], ['break', t('Break', 'استراحة')], ['offline', t('Off', 'غير متاح')]];

/** The three big buttons under the dark box: they say whether calls ring for this person. */
export function StatusButtons({ status, busy, onChange }: { status: RepStatus; busy: boolean; onChange: (status: RepStatus) => void }) {
  const { t } = useCopy();
  return <div className="sdk-status" role="radiogroup" aria-label={t('Your status', 'حالتك')}>
    {statuses(t).map(([key, label]) => <button key={key} type="button" role="radio" aria-checked={status === key} data-status={key} disabled={busy} onClick={() => onChange(key)}>{label}</button>)}
  </div>;
}

/** On the other tabs only a small sign, which leads back to the buttons. */
export function StatusSign({ status, onOpen }: { status: RepStatus; onOpen: () => void }) {
  const { t } = useCopy(), label = statuses(t).find(([key]) => key === status)?.[1] ?? '';
  return <button type="button" className="sdk-status-sign" data-status={status} title={t('Change it on the Calls page', 'غيّرها من صفحة المكالمات')} onClick={onOpen}><span className="sdk-hidden">{t('Your status', 'حالتك')}: </span>{label}</button>;
}
