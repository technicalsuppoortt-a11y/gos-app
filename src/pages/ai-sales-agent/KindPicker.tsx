import { Building2, GraduationCap, HeartPulse, MonitorSmartphone, ShoppingBag, Wrench } from 'lucide-react';
import { LOCALE_OPTIONS } from '../../i18n/initialLocale';
import type { Language } from '../../store/slices/uiSlice';
import { useCopy } from './copy';
import type { SetKey } from './templates';

const ICONS: Record<SetKey, typeof Wrench> = { services: Wrench, courses: GraduationCap, clinic: HeartPulse, shop: ShoppingBag, property: Building2, software: MonitorSmartphone };

/** The two choices every ready text starts from: the kind of business and the language. */
export function KindPicker({ kind, language, focus, onKind, onLanguage }: { kind: SetKey | null; language: Language; focus?: boolean; onKind: (kind: SetKey) => void; onLanguage: (language: Language) => void }) {
  const { t } = useCopy();
  const names: Record<SetKey, string> = {
    services: t('Services or agency', 'خدمات أو وكالة'), courses: t('Courses', 'كورسات'), clinic: t('Clinic or beauty', 'عيادة أو تجميل'),
    shop: t('Online shop', 'متجر إلكتروني'), property: t('Real estate', 'عقارات'), software: t('Software', 'برامج وتطبيقات'),
  };
  return (
    <div className="sdk-kinds">
      <div role="radiogroup" aria-label={t('Kind of business', 'نوع النشاط')}>{(Object.keys(ICONS) as SetKey[]).map((key, at) => { const Icon = ICONS[key]; return <button key={key} type="button" role="radio" autoFocus={focus && !at} aria-checked={kind === key} onClick={() => onKind(key)}><Icon size={20} />{names[key]}</button>; })}</div>
      <label>{t('Language of the texts', 'لغة النصوص')}<select value={language} onChange={event => onLanguage(event.target.value as Language)}>{LOCALE_OPTIONS.map(option => <option key={option.code} value={option.code}>{option.nativeLabel}</option>)}</select></label>
    </div>
  );
}
