import { LOCALE_OPTIONS } from '../../i18n/initialLocale';
import type { Language } from '../../store/slices/uiSlice';
import { useCopy } from './copy';
import { Icon3D } from './Icon3D';
import type { SetKey } from './templates';

/** In the order in which people see them. */
const KINDS: SetKey[] = ['services', 'marketing', 'courses', 'software', 'shop', 'restaurant', 'clinic', 'beauty', 'gym', 'property', 'home', 'cars', 'travel', 'events'];

/** The two choices every ready text starts from: the kind of business and the language. */
export function KindPicker({ kind, language, focus, onKind, onLanguage }: { kind: SetKey | null; language: Language; focus?: boolean; onKind: (kind: SetKey) => void; onLanguage: (language: Language) => void }) {
  const { t } = useCopy();
  const names: Record<SetKey, string> = {
    services: t('Services', 'خدمات'), courses: t('Courses', 'كورسات'), clinic: t('Clinic', 'عيادة'), shop: t('Online shop', 'متجر إلكتروني'),
    property: t('Real estate', 'عقارات'), software: t('Software', 'برامج وتطبيقات'), restaurant: t('Restaurant', 'مطعم'), beauty: t('Beauty salon', 'صالون تجميل'), gym: t('Gym', 'جيم'),
    travel: t('Travel', 'سياحة وسفر'), cars: t('Cars', 'سيارات'), events: t('Events', 'حفلات ومناسبات'), marketing: t('Marketing agency', 'وكالة تسويق'), home: t('Home services', 'خدمات منزلية'),
  };
  return (
    <div className="sdk-kinds">
      <div role="radiogroup" aria-label={t('Kind of business', 'نوع النشاط')}>{KINDS.map((key, at) => <button key={key} type="button" role="radio" autoFocus={focus && !at} aria-checked={kind === key} onClick={() => onKind(key)}><Icon3D name={key} size={36} />{names[key]}</button>)}</div>
      <label>{t('Language of the texts', 'لغة النصوص')}<select value={language} onChange={event => onLanguage(event.target.value as Language)}>{LOCALE_OPTIONS.map(option => <option key={option.code} value={option.code}>{option.nativeLabel}</option>)}</select></label>
    </div>
  );
}
