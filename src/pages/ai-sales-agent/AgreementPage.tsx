import { useCallback, useState, type CSSProperties } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Globe } from 'lucide-react';
import { isSupportedLocale, LOCALE_OPTIONS, localeDirection } from '../../i18n/initialLocale';
import type { Language } from '../../store/slices/uiSlice';
import type { OwnAgreement } from './agreements';
import { AgreementSign } from './AgreementSign';
import { CopyLanguage, useCopy } from './copy';
import { brandStyle } from './format';
import './ai-sales-agent.css';
import './live.css';

/** The page behind the link in the email. The key in the address is all the customer needs. */
export function AgreementPage() {
  const { key = '' } = useParams();
  const wanted = useSearchParams()[0].get('lang');
  const [chosen, setChosen] = useState<Language | null>(isSupportedLocale(wanted) ? wanted : null);
  const [brand, setBrand] = useState<OwnAgreement['brand'] | null>(null);
  const opened = useCallback((agreement: OwnAgreement) => { setBrand(agreement.brand); document.title = agreement.title; }, []);
  const language = chosen ?? brand?.language ?? 'ar';
  return (
    <CopyLanguage value={language}>
      <main className="sac-full slv agr-page" lang={language} dir={localeDirection(language)} style={(brand ? brandStyle(brand.color) : {}) as CSSProperties}>
        <Header brand={brand} language={language} onLanguage={setChosen} />
        <AgreementSign access={{ key }} onOpen={opened} />
      </main>
    </CopyLanguage>
  );
}

function Header({ brand, language, onLanguage }: { brand: OwnAgreement['brand'] | null; language: Language; onLanguage: (next: Language) => void }) {
  const { t } = useCopy();
  return (
    <header className="slv-top">
      <span className="slv-brand">{brand?.logoUrl && <img src={brand.logoUrl} alt="" />}<b><bdi>{brand?.name}</bdi></b></span>
      <label className="slv-language"><Globe size={16} aria-hidden="true" />
        <select value={language} aria-label={t('Language', 'اللغة')} onChange={event => onLanguage(event.target.value as Language)}>
          {LOCALE_OPTIONS.map(option => <option key={option.code} value={option.code}>{option.nativeLabel}</option>)}
        </select>
      </label>
    </header>
  );
}
