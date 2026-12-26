import { useUILanguage } from '../../i18n/display';

export type LivePulseLocale = 'en' | 'ar' | 'nl' | 'de';

export function resolveLivePulseLocale(lang?: string): LivePulseLocale {
  const normalized = (lang || 'en').toLowerCase();
  if (normalized.startsWith('ar')) return 'ar';
  if (normalized.startsWith('nl')) return 'nl';
  if (normalized.startsWith('de')) return 'de';
  return 'en';
}

export function intlLocaleFor(locale: LivePulseLocale): string {
  switch (locale) {
    case 'ar':
      return 'ar-EG-u-nu-latn';
    case 'nl':
      return 'nl-NL';
    case 'de':
      return 'de-DE';
    default:
      return 'en-US';
  }
}

type LocalizedEntry = Record<LivePulseLocale, string>;

export const LIVE_PULSE_COPY = {
  tabTitle: {
    en: 'Live Pulse',
    ar: 'النبض المباشر',
    nl: 'Live-activiteit',
    de: 'Live-Aktivität',
  },
  liveBadge: {
    en: 'Live',
    ar: 'مباشر',
    nl: 'Live',
    de: 'Live',
  },
  dashboardBadge: {
    en: 'REAL-TIME SALES & ACTIVITY PULSE',
    ar: 'نبض المبيعات والنشاط الفوري',
    nl: 'REALTIME VERKOOP- & ACTIVITEITSPULS',
    de: 'ECHTZEIT-UMSATZ- & AKTIVITÄTSPULS',
  },
  totalSales: {
    en: 'Total sales',
    ar: 'إجمالي المبيعات',
    nl: 'Totale omzet',
    de: 'Gesamtumsatz',
  },
  orders: {
    en: 'Orders',
    ar: 'الطلبات',
    nl: 'Bestellingen',
    de: 'Bestellungen',
  },
  countries: {
    en: 'Countries',
    ar: 'الدول',
    nl: 'Landen',
    de: 'Länder',
  },
  salesOnDay: {
    en: 'Sales',
    ar: 'مبيعات',
    nl: 'Omzet',
    de: 'Umsatz',
  },
  avgOrder: {
    en: 'avg. order',
    ar: 'متوسط الطلب',
    nl: 'gem. bestelling',
    de: 'Ø Bestellung',
  },
  salesByDay: {
    en: 'Sales by day',
    ar: 'المبيعات اليومية',
    nl: 'Omzet per dag',
    de: 'Umsatz pro Tag',
  },
  activityByDay: {
    en: 'Activity by day',
    ar: 'النشاط اليومي',
    nl: 'Activiteit per dag',
    de: 'Aktivität pro Tag',
  },
  liveOrdersHeading: {
    en: 'Live orders',
    ar: 'الطلبات المباشرة',
    nl: 'Live bestellingen',
    de: 'Live-Bestellungen',
  },
  liveActivityHeading: {
    en: 'Live feed',
    ar: 'البث المباشر',
    nl: 'Live-feed',
    de: 'Live-Feed',
  },
  filterAll: {
    en: 'All',
    ar: 'الكل',
    nl: 'Alles',
    de: 'Alle',
  },
  filterOrders: {
    en: 'Orders',
    ar: 'الطلبات',
    nl: 'Bestellingen',
    de: 'Bestellungen',
  },
  filterLeads: {
    en: 'Leads',
    ar: 'العملاء',
    nl: 'Leads',
    de: 'Leads',
  },
  activeProducts: {
    en: 'Products',
    ar: 'المنتجات',
    nl: 'Producten',
    de: 'Produkte',
  },
  activeFunnels: {
    en: 'Funnels',
    ar: 'الفانلز',
    nl: 'Funnels',
    de: 'Funnels',
  },
  capturedLeads: {
    en: 'Leads',
    ar: 'العملاء المحتملون',
    nl: 'Leads',
    de: 'Leads',
  },
  confirmedBookings: {
    en: 'Bookings',
    ar: 'الحجوزات',
    nl: 'Boekingen',
    de: 'Buchungen',
  },
  globeAriaLabel: {
    en: 'Interactive 3D globe showing active order and lead locations',
    ar: 'كرة أرضية ثلاثية الأبعاد تفاعلية تعرض مواقع الطلبات والعملاء النشطة',
    nl: 'Interactieve 3D-wereldbol met actieve bestel- en leadlocaties',
    de: 'Interaktiver 3D-Globus mit aktiven Bestell- und Lead-Standorten',
  },
  pauseRotation: {
    en: 'Pause globe rotation',
    ar: 'إيقاف دوران الكرة الأرضية',
    nl: 'Rotatie pauzeren',
    de: 'Globusrotation pausieren',
  },
  resumeRotation: {
    en: 'Resume globe rotation',
    ar: 'استئناف دوران الكرة الأرضية',
    nl: 'Rotatie hervatten',
    de: 'Globusrotation fortsetzen',
  },
  resetGlobeView: {
    en: 'Reset view',
    ar: 'إعادة ضبط العرض',
    nl: 'Weergave herstellen',
    de: 'Ansicht zurücksetzen',
  },
  dragToRotateHint: {
    en: 'Drag to rotate',
    ar: 'اسحب للتدوير',
    nl: 'Sleep om te draaien',
    de: 'Ziehen zum Drehen',
  },
  awaitingGeoSignals: {
    en: 'Ready for geo-tagged activity',
    ar: 'جاهز للنشاط المرتبط بالمواقع',
    nl: 'Gereed voor locatie-activiteit',
    de: 'Bereit für Standortaktivitäten',
  },
  onlineGlobal: {
    en: 'Online',
    ar: 'عبر الإنترنت',
    nl: 'Online',
    de: 'Online',
  },
  eventPaidOrder: {
    en: 'Paid order',
    ar: 'طلب مدفوع',
    nl: 'Betaalde bestelling',
    de: 'Bezahlte Bestellung',
  },
  eventPendingCheckout: {
    en: 'Checkout request',
    ar: 'طلب دفع',
    nl: 'Betaalverzoek',
    de: 'Zahlungsanfrage',
  },
  eventNewLead: {
    en: 'Lead captured',
    ar: 'عميل محتمل جديد',
    nl: 'Nieuwe lead',
    de: 'Neuer Lead',
  },
  eventWonLead: {
    en: 'Won customer',
    ar: 'عميل مكتسب',
    nl: 'Gewonnen klant',
    de: 'Gewonnener Kunde',
  },
  eventBooking: {
    en: 'Confirmed booking',
    ar: 'حجز مؤكد',
    nl: 'Bevestigde boeking',
    de: 'Bestätigte Buchung',
  },
  emptyFeedTitle: {
    en: 'No live events in this period yet',
    ar: 'لا توجد أحداث مباشرة في هذه الفترة بعد',
    nl: 'Nog geen live-activiteit in deze periode',
    de: 'Noch keine Live-Ereignisse in diesem Zeitraum',
  },
  emptyFeedSubtitle: {
    en: 'New orders, funnel leads, and bookings from Firebase will stream here automatically.',
    ar: 'ستظهر الطلبات الجديدة وعملاء الفانل والحجوزات من Firebase هنا تلقائياً فور حدوثها.',
    nl: 'Nieuwe bestellingen, funnelleads en boekingen uit Firebase verschijnen hier automatisch.',
    de: 'Neue Bestellungen, Funnel-Leads und Buchungen aus Firebase erscheinen hier automatisch.',
  },
  emptyOrdersFilter: {
    en: 'No orders recorded in this date range',
    ar: 'لا توجد طلبات مسجلة في هذا النطاق الزمني',
    nl: 'Geen bestellingen geregistreerd in deze periode',
    de: 'Keine Bestellungen in diesem Zeitraum erfasst',
  },
  emptyLeadsFilter: {
    en: 'No leads or bookings recorded in this date range',
    ar: 'لا يوجد عملاء محتملون أو حجوزات في هذا النطاق الزمني',
    nl: 'Geen leads of boekingen geregistreerd in deze periode',
    de: 'Keine Leads oder Buchungen in diesem Zeitraum erfasst',
  },
  emptyChartHint: {
    en: 'No daily activity recorded in selected period',
    ar: 'لم يُسجّل نشاط يومي في الفترة المحددة',
    nl: 'Geen dagelijkse activiteit in geselecteerde periode',
    de: 'Keine tägliche Aktivität im gewählten Zeitraum',
  },
  dateToConnector: {
    en: 'to',
    ar: 'إلى',
    nl: 't/m',
    de: 'bis',
  },
  previousPeriod: {
    en: 'Previous period',
    ar: 'الفترة السابقة',
    nl: 'Vorige periode',
    de: 'Vorheriger Zeitraum',
  },
  eventsLabel: {
    en: 'events',
    ar: 'حدث',
    nl: 'acties',
    de: 'Ereignisse',
  },
  activeRegionsTitle: {
    en: 'Active regions',
    ar: 'المناطق النشطة',
    nl: 'Actieve regio’s',
    de: 'Aktive Regionen',
  },
  funnelPrefix: {
    en: 'Funnel',
    ar: 'فانل',
    nl: 'Funnel',
    de: 'Funnel',
  },
  justNow: {
    en: 'Just now',
    ar: 'الآن',
    nl: 'Zojuist',
    de: 'Gerade eben',
  },
} as const satisfies Record<string, LocalizedEntry>;

export type LivePulseCopyKey = keyof typeof LIVE_PULSE_COPY;

const FALLBACK_COUNTRY_NAMES: Record<string, LocalizedEntry> = {
  EG: { en: 'Egypt', ar: 'مصر', nl: 'Egypte', de: 'Ägypten' },
  SA: { en: 'Saudi Arabia', ar: 'السعودية', nl: 'Saoedi-Arabië', de: 'Saudi-Arabien' },
  AE: { en: 'UAE', ar: 'الإمارات', nl: 'VAE', de: 'VAE' },
  KW: { en: 'Kuwait', ar: 'الكويت', nl: 'Koeweit', de: 'Kuwait' },
  QA: { en: 'Qatar', ar: 'قطر', nl: 'Qatar', de: 'Katar' },
  BH: { en: 'Bahrain', ar: 'البحرين', nl: 'Bahrein', de: 'Bahrain' },
  OM: { en: 'Oman', ar: 'عُمان', nl: 'Oman', de: 'Oman' },
  JO: { en: 'Jordan', ar: 'الأردن', nl: 'Jordanië', de: 'Jordanien' },
  LB: { en: 'Lebanon', ar: 'لبنان', nl: 'Libanon', de: 'Libanon' },
  MA: { en: 'Morocco', ar: 'المغرب', nl: 'Marokko', de: 'Marokko' },
  TN: { en: 'Tunisia', ar: 'تونس', nl: 'Tunesië', de: 'Tunesien' },
  DZ: { en: 'Algeria', ar: 'الجزائر', nl: 'Algerije', de: 'Algerien' },
  IQ: { en: 'Iraq', ar: 'العراق', nl: 'Irak', de: 'Irak' },
  NL: { en: 'Netherlands', ar: 'هولندا', nl: 'Nederland', de: 'Niederlande' },
  BE: { en: 'Belgium', ar: 'بلجيكا', nl: 'België', de: 'Belgien' },
  DE: { en: 'Germany', ar: 'ألمانيا', nl: 'Duitsland', de: 'Deutschland' },
  AT: { en: 'Austria', ar: 'النمسا', nl: 'Oostenrijk', de: 'Österreich' },
  CH: { en: 'Switzerland', ar: 'سويسرا', nl: 'Zwitserland', de: 'Schweiz' },
  GB: { en: 'United Kingdom', ar: 'المملكة المتحدة', nl: 'Verenigd Koninkrijk', de: 'Vereinigtes Königreich' },
  IE: { en: 'Ireland', ar: 'أيرلندا', nl: 'Ierland', de: 'Irland' },
  FR: { en: 'France', ar: 'فرنسا', nl: 'Frankrijk', de: 'Frankreich' },
  ES: { en: 'Spain', ar: 'إسبانيا', nl: 'Spanje', de: 'Spanien' },
  IT: { en: 'Italy', ar: 'إيطاليا', nl: 'Italië', de: 'Italien' },
  TR: { en: 'Turkey', ar: 'تركيا', nl: 'Turkije', de: 'Türkei' },
  US: { en: 'United States', ar: 'الولايات المتحدة', nl: 'Verenigde Staten', de: 'Vereinigte Staaten' },
  CA: { en: 'Canada', ar: 'كندا', nl: 'Canada', de: 'Kanada' },
  BR: { en: 'Brazil', ar: 'البرازيل', nl: 'Brazilië', de: 'Brasilien' },
  MX: { en: 'Mexico', ar: 'المكسيك', nl: 'Mexico', de: 'Mexiko' },
  AU: { en: 'Australia', ar: 'أستراليا', nl: 'Australië', de: 'Australien' },
  IN: { en: 'India', ar: 'الهند', nl: 'India', de: 'Indien' },
  SG: { en: 'Singapore', ar: 'سنغافورة', nl: 'Singapore', de: 'Singapur' },
  JP: { en: 'Japan', ar: 'اليابان', nl: 'Japan', de: 'Japan' },
  ZA: { en: 'South Africa', ar: 'جنوب أفريقيا', nl: 'Zuid-Afrika', de: 'Südafrika' },
  NG: { en: 'Nigeria', ar: 'نيجيريا', nl: 'Nigeria', de: 'Nigeria' },
};

const CITY_TRANSLATIONS: Record<string, Partial<LocalizedEntry>> = {
  Cairo: { ar: 'القاهرة', nl: 'Caïro', de: 'Kairo' },
  Alexandria: { ar: 'الإسكندرية', nl: 'Alexandrië', de: 'Alexandria' },
  Giza: { ar: 'الجيزة', nl: 'Gizeh', de: 'Gizeh' },
  Riyadh: { ar: 'الرياض', nl: 'Riyad', de: 'Riad' },
  Jeddah: { ar: 'جدة', nl: 'Djedda', de: 'Dschidda' },
  Dubai: { ar: 'دبي', nl: 'Dubai', de: 'Dubai' },
  'Abu Dhabi': { ar: 'أبوظبي', nl: 'Abu Dhabi', de: 'Abu Dhabi' },
  'Kuwait City': { ar: 'مدينة الكويت', nl: 'Koeweit-Stad', de: 'Kuwait-Stadt' },
  Doha: { ar: 'الدوحة', nl: 'Doha', de: 'Doha' },
  Manama: { ar: 'المنامة', nl: 'Manama', de: 'Manama' },
  Muscat: { ar: 'مسقط', nl: 'Muscat', de: 'Maskat' },
  Amman: { ar: 'عمّان', nl: 'Amman', de: 'Amman' },
  Beirut: { ar: 'بيروت', nl: 'Beiroet', de: 'Beirut' },
  Casablanca: { ar: 'الدار البيضاء', nl: 'Casablanca', de: 'Casablanca' },
  Tunis: { ar: 'تونس', nl: 'Tunis', de: 'Tunis' },
  Algiers: { ar: 'الجزائر', nl: 'Algiers', de: 'Algier' },
  Baghdad: { ar: 'بغداد', nl: 'Bagdad', de: 'Bagdad' },
  Amsterdam: { ar: 'أمستردام', nl: 'Amsterdam', de: 'Amsterdam' },
  Rotterdam: { ar: 'روتردام', nl: 'Rotterdam', de: 'Rotterdam' },
  Brussels: { ar: 'بروكسل', nl: 'Brussel', de: 'Brüssel' },
  Berlin: { ar: 'برلين', nl: 'Berlijn', de: 'Berlin' },
  Munich: { ar: 'ميونخ', nl: 'München', de: 'München' },
  Vienna: { ar: 'فيينا', nl: 'Wenen', de: 'Wien' },
  Zurich: { ar: 'زيورخ', nl: 'Zürich', de: 'Zürich' },
  London: { ar: 'لندن', nl: 'Londen', de: 'London' },
  Dublin: { ar: 'دبلن', nl: 'Dublin', de: 'Dublin' },
  Paris: { ar: 'باريس', nl: 'Parijs', de: 'Paris' },
  Madrid: { ar: 'مدريد', nl: 'Madrid', de: 'Madrid' },
  Rome: { ar: 'روما', nl: 'Rome', de: 'Rom' },
  Istanbul: { ar: 'إسطنبول', nl: 'Istanboel', de: 'Istanbul' },
  'New York': { ar: 'نيويورك', nl: 'New York', de: 'New York' },
  'Los Angeles': { ar: 'لوس أنجلوس', nl: 'Los Angeles', de: 'Los Angeles' },
  Toronto: { ar: 'تورونتو', nl: 'Toronto', de: 'Toronto' },
  'São Paulo': { ar: 'ساو باولو', nl: 'São Paulo', de: 'São Paulo' },
  'Mexico City': { ar: 'مكسيكو سيتي', nl: 'Mexico-Stad', de: 'Mexiko-Stadt' },
  Sydney: { ar: 'سيدني', nl: 'Sydney', de: 'Sydney' },
  Mumbai: { ar: 'مومباي', nl: 'Mumbai', de: 'Mumbai' },
  Singapore: { ar: 'سنغافورة', nl: 'Singapore', de: 'Singapur' },
  Tokyo: { ar: 'طوكيو', nl: 'Tokio', de: 'Tokio' },
  Johannesburg: { ar: 'جوهانسبرغ', nl: 'Johannesburg', de: 'Johannesburg' },
  Lagos: { ar: 'لاغوس', nl: 'Lagos', de: 'Lagos' },
};

export function localizeCountryName(code: string, locale: LivePulseLocale): string {
  const upper = code.trim().toUpperCase();
  if (!upper) return '';
  if (FALLBACK_COUNTRY_NAMES[upper]) {
    return FALLBACK_COUNTRY_NAMES[upper][locale];
  }
  try {
    if (typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function') {
      const display = new Intl.DisplayNames([intlLocaleFor(locale)], { type: 'region' });
      return display.of(upper) || upper;
    }
  } catch {
    // Fallback to code
  }
  return upper;
}

export function localizeCityName(city: string, locale: LivePulseLocale): string {
  const clean = city.trim();
  if (!clean) return '';
  const entry = CITY_TRANSLATIONS[clean];
  return entry?.[locale] ?? clean;
}

export function formatLocationBadge(
  city: string | undefined,
  countryCode: string | undefined,
  fallbackChannel: string,
  locale: LivePulseLocale
): string {
  if (city && countryCode) {
    const locCity = localizeCityName(city, locale);
    if (locale === 'ar') {
      return `${locCity}، ${localizeCountryName(countryCode, locale)}`;
    }
    return `${locCity}, ${countryCode.toUpperCase()}`;
  }
  if (countryCode) {
    return localizeCountryName(countryCode, locale);
  }
  if (city) {
    return localizeCityName(city, locale);
  }
  return fallbackChannel || LIVE_PULSE_COPY.onlineGlobal[locale];
}

export function localizeChannelOrMethod(raw: string, locale: LivePulseLocale): string {
  const map: Record<string, LocalizedEntry> = {
    WhatsApp: { en: 'WhatsApp', ar: 'واتساب', nl: 'WhatsApp', de: 'WhatsApp' },
    Instagram: { en: 'Instagram', ar: 'إنستجرام', nl: 'Instagram', de: 'Instagram' },
    Facebook: { en: 'Facebook', ar: 'فيسبوك', nl: 'Facebook', de: 'Facebook' },
    Messenger: { en: 'Messenger', ar: 'مسنجر', nl: 'Messenger', de: 'Messenger' },
    'Website Chat': { en: 'Website Chat', ar: 'دردشة الموقع', nl: 'Websitechat', de: 'Website-Chat' },
    Website: { en: 'Website', ar: 'الموقع', nl: 'Website', de: 'Website' },
    Forms: { en: 'Forms', ar: 'النماذج', nl: 'Formulieren', de: 'Formulare' },
    'Booking Appointments': { en: 'Bookings', ar: 'حجز المواعيد', nl: 'Boekingen', de: 'Terminbuchung' },
    'AI Agent': { en: 'AI Agent', ar: 'وكيل الـ AI', nl: 'AI-agent', de: 'KI-Agent' },
    'Services & Checkout': { en: 'Checkout', ar: 'صفحة الشراء', nl: 'Checkout', de: 'Checkout' },
    Direct: { en: 'Direct', ar: 'مباشر', nl: 'Direct', de: 'Direkt' },
    Email: { en: 'Email', ar: 'البريد الإلكتروني', nl: 'E-mail', de: 'E-Mail' },
    'Bank Transfer': { en: 'Bank Transfer', ar: 'تحويل بنكي', nl: 'Bankoverschrijving', de: 'Banküberweisung' },
    Cash: { en: 'Cash', ar: 'نقدي', nl: 'Contant', de: 'Barzahlung' },
    Wallets: { en: 'Wallets', ar: 'محفظة إلكترونية', nl: 'Wallets', de: 'Wallets' },
    Card: { en: 'Card', ar: 'بطاقة بنكية', nl: 'Kaart', de: 'Karte' },
    Product: { en: 'Product', ar: 'منتج', nl: 'Product', de: 'Produkt' },
  };
  return map[raw]?.[locale] ?? raw;
}

export function localizeCustomerLabel(raw: string, locale: LivePulseLocale): string {
  const clean = raw.trim();
  if (!clean) return '';
  const map: Record<string, LocalizedEntry> = {
    'Website Visitor': {
      en: 'Website Visitor',
      ar: 'زائر الموقع',
      nl: 'Websitebezoeker',
      de: 'Website-Besucher',
    },
    'Website V.': {
      en: 'Website Visitor',
      ar: 'زائر الموقع',
      nl: 'Websitebezoeker',
      de: 'Website-Besucher',
    },
    'Anonymous Visitor': {
      en: 'Anonymous Visitor',
      ar: 'زائر مجهول',
      nl: 'Anonieme bezoeker',
      de: 'Anonymer Besucher',
    },
    Guest: {
      en: 'Guest',
      ar: 'ضيف',
      nl: 'Gast',
      de: 'Gast',
    },
  };
  return map[clean]?.[locale] ?? raw;
}

export function formatRelativeTimestamp(timestampMs: number, nowMs: number, locale: LivePulseLocale): string {
  if (!timestampMs || timestampMs <= 0) return '';
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 55) return LIVE_PULSE_COPY.justNow[locale];

  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    if (locale === 'ar') return `منذ ${diffMin} د`;
    if (locale === 'nl') return `${diffMin}m geleden`;
    if (locale === 'de') return `vor ${diffMin} Min.`;
    return `${diffMin}m ago`;
  }

  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) {
    if (locale === 'ar') return `منذ ${diffHr} س`;
    if (locale === 'nl') return `${diffHr}u geleden`;
    if (locale === 'de') return `vor ${diffHr} Std.`;
    return `${diffHr}h ago`;
  }

  const diffDays = Math.floor(diffHr / 24);
  if (diffDays <= 7) {
    if (locale === 'ar') return `منذ ${diffDays} ي`;
    if (locale === 'nl') return `${diffDays}d geleden`;
    if (locale === 'de') return `vor ${diffDays} T.`;
    return `${diffDays}d ago`;
  }

  try {
    return new Intl.DateTimeFormat(intlLocaleFor(locale), {
      month: 'short',
      day: 'numeric',
    }).format(new Date(timestampMs));
  } catch {
    return new Date(timestampMs).toISOString().slice(5, 10);
  }
}

export function formatRangeCaption(startIso: string, endIso: string, locale: LivePulseLocale): string {
  try {
    const fmt = new Intl.DateTimeFormat(intlLocaleFor(locale), { month: 'short', day: 'numeric' });
    const start = fmt.format(new Date(startIso + 'T12:00:00'));
    const end = fmt.format(new Date(endIso + 'T12:00:00'));
    return `${start} ${LIVE_PULSE_COPY.dateToConnector[locale]} ${end}`;
  } catch {
    return `${startIso} – ${endIso}`;
  }
}

export function formatShortDayBadge(dayIso: string, locale: LivePulseLocale): string {
  try {
    return new Intl.DateTimeFormat(intlLocaleFor(locale), {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    }).format(new Date(dayIso + 'T12:00:00'));
  } catch {
    return dayIso;
  }
}

export function lpText(key: LivePulseCopyKey, locale: LivePulseLocale): string {
  return LIVE_PULSE_COPY[key][locale];
}

export function useLivePulseI18n() {
  const rawLang = useUILanguage();
  const locale = resolveLivePulseLocale(rawLang);
  const isRtl = locale === 'ar';
  return {
    locale,
    intlLocale: intlLocaleFor(locale),
    isRtl,
    dir: (isRtl ? 'rtl' : 'ltr') as 'rtl' | 'ltr',
    tr: (key: LivePulseCopyKey) => LIVE_PULSE_COPY[key][locale],
  };
}
