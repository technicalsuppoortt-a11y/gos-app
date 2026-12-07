import { translateText, useUILanguage } from '../../i18n/display';

export type BASupportedLocale = 'ar' | 'en' | 'nl' | 'de';

export function resolveBALocale(lang: string): BASupportedLocale {
  const lower = (lang || 'en').toLowerCase();
  if (lower.startsWith('ar')) return 'ar';
  if (lower.startsWith('nl')) return 'nl';
  if (lower.startsWith('de')) return 'de';
  return 'en';
}

export interface BAStrings {
  ar: string;
  en: string;
  nl: string;
  de: string;
}

export const BA_COPY = {
  pageTitle: {
    ar: 'أصول الأعمال',
    en: 'Business Assets',
    nl: 'Bedrijfsmiddelen',
    de: 'Geschäftsressourcen',
  },
  pageSubtitleWebsites: {
    ar: 'إدارة مواقعك، مسارات الفانل المُصدَّرة، الهوية والملفات، والموارد المعرفية المشتركة مع مستخدمي الوكالات في مكان واحد.',
    en: 'Manage exported websites & funnels, forms, brand identity files, and shared knowledge resources in one hub.',
    nl: 'Beheer geëxporteerde websites & funnels, formulieren, merkbestanden en gedeelde kennisbronnen op één plek.',
    de: 'Verwalten Sie exportierte Websites & Funnels, Formulare, Markenmedien und Wissensressourcen an einem Ort.',
  },
  pageSubtitleForms: {
    ar: 'إدارة مواقعك، نماذج جمع البيانات، الهوية والملفات، والموارد المعرفية في مكان واحد.',
    en: 'Manage your websites, lead capture forms, brand identity files, and knowledge resources in one place.',
    nl: 'Beheer uw websites, leadformulieren, merkbestanden en kennisbronnen op één centrale plek.',
    de: 'Verwalten Sie Ihre Websites, Lead-Formulare, Markendateien und Wissensressourcen zentral an einem Ort.',
  },
  pageSubtitleMedia: {
    ar: 'إدارة هوية علامتك التجارية وملفات المشاريع والمواد المرجعية لمشاركتها فوراً عبر القوالب ومساحات مستخدمي الوكالة.',
    en: 'Manage your brand identity, media assets, and guidelines for instant reuse across templates and Agency user builders.',
    nl: 'Beheer uw merkidentiteit, mediabestanden en richtlijnen voor direct hergebruik in sjablonen en agency-builders.',
    de: 'Verwalten Sie Markenidentität, Medien und Richtlinien zur direkten Wiederverwendung in Vorlagen und Agency-Buildern.',
  },
  pageSubtitleKnowledge: {
    ar: 'إدارة الموارد المعرفية والسياسات والأدلة القابلة لإعادة الاستخدام في القوالب والمنتجات والمواقع والحجوزات.',
    en: 'Manage reusable knowledge pages, FAQs, and legal policies accessible across templates, products, sites, and bookings.',
    nl: 'Beheer herbruikbare kennisdocumenten, veelgestelde vragen en beleid voor sjablonen, producten, sites en boekingen.',
    de: 'Verwalten Sie wiederverwendbare Wissensseiten, FAQs und Richtlinien für Vorlagen, Produkte, Websites und Buchungen.',
  },
  pageSubtitleAgency: {
    ar: 'تصفح ومعاينة وإدارة مساحات مستخدمي الوكالات المستقلة وصفحات الهبوط (/) والأصول الخاصة بهم.',
    en: 'Browse, preview, and manage isolated Agency user workspaces, root landing pages (/), and digital assets.',
    nl: 'Bekijk en beheer geïsoleerde Agency user-werkruimten, landingspagina’s (/) en digitale activa.',
    de: 'Durchsuchen, prüfen und verwalten Sie isolierte Agency-User-Arbeitsbereiche, Startseiten (/) und Assets.',
  },
  tabAdminSpace: {
    ar: 'مساحة الأدمين',
    en: 'Admin Space',
    nl: 'Admin-ruimte',
    de: 'Admin-Bereich',
  },
  tabAgencyUsers: {
    ar: 'مستخدم وكالة (Agency user)',
    en: 'Agency user',
    nl: 'Agency user',
    de: 'Agency user',
  },
  subTabWebsitesFunnels: {
    ar: 'المواقع والفانل',
    en: 'Websites & Funnels',
    nl: 'Websites & Funnels',
    de: 'Websites & Funnels',
  },
  subTabForms: {
    ar: 'النماذج',
    en: 'Forms',
    nl: 'Formulieren',
    de: 'Formulare',
  },
  subTabBrandMedia: {
    ar: 'الهوية والملفات',
    en: 'Brand Identity & Media',
    nl: 'Merkidentiteit & Media',
    de: 'Markenidentität & Medien',
  },
  subTabKnowledge: {
    ar: 'الموارد المعرفية',
    en: 'Knowledge Resources',
    nl: 'Kennisbronnen',
    de: 'Wissensressourcen',
  },
  addAsset: {
    ar: 'إضافة أصل',
    en: 'Add Asset',
    nl: 'Asset toevoegen',
    de: 'Asset hinzufügen',
  },
  addForm: {
    ar: 'إضافة نموذج',
    en: 'Add Form',
    nl: 'Formulier toevoegen',
    de: 'Formular hinzufügen',
  },
  uploadFile: {
    ar: 'رفع ملف',
    en: 'Upload File',
    nl: 'Bestand uploaden',
    de: 'Datei hochladen',
  },
  addResource: {
    ar: 'إضافة مورد',
    en: 'Add Resource',
    nl: 'Bron toevoegen',
    de: 'Ressource hinzufügen',
  },
  manageAgencyAccounts: {
    ar: 'إدارة حسابات Agency user',
    en: 'Manage Agency users',
    nl: 'Agency users beheren',
    de: 'Agency-User verwalten',
  },
  searchAssets: {
    ar: 'البحث في الأصول...',
    en: 'Search assets...',
    nl: 'Zoek in assets...',
    de: 'Assets durchsuchen...',
  },
  searchForms: {
    ar: 'البحث في النماذج...',
    en: 'Search forms...',
    nl: 'Zoek in formulieren...',
    de: 'Formulare durchsuchen...',
  },
  searchMedia: {
    ar: 'البحث في ملفات الهوية والوسائط...',
    en: 'Search brand files, tags, or formats...',
    nl: 'Zoek merkbestanden, tags of formaten...',
    de: 'Markendateien, Tags oder Formate suchen...',
  },
  searchKnowledge: {
    ar: 'البحث في الموارد...',
    en: 'Search knowledge resources...',
    nl: 'Zoek kennisbronnen...',
    de: 'Wissensressourcen durchsuchen...',
  },
  searchAgency: {
    ar: 'البحث باسم الوكالة أو البريد أو الموقع...',
    en: 'Search by agency name, email, or asset...',
    nl: 'Zoek op agency-naam, e-mail of asset...',
    de: 'Nach Agenturname, E-Mail oder Asset suchen...',
  },
  clearFilters: {
    ar: 'مسح الفلاتر',
    en: 'Clear',
    nl: 'Filters wissen',
    de: 'Filter zurücksetzen',
  },
  filterWorkspace: {
    ar: 'المصدر / المساحة',
    en: 'Source / Workspace',
    nl: 'Bron / Werkruimte',
    de: 'Quelle / Arbeitsbereich',
  },
  filterAllWorkspaces: {
    ar: 'كل المساحات والمصادر',
    en: 'All Sources',
    nl: 'Alle bronnen',
    de: 'Alle Quellen',
  },
  filterType: {
    ar: 'النوع',
    en: 'Type',
    nl: 'Type',
    de: 'Typ',
  },
  filterAllTypes: {
    ar: 'كل الأنواع',
    en: 'All Types',
    nl: 'Alle typen',
    de: 'Alle Typen',
  },
  filterStatus: {
    ar: 'الحالة',
    en: 'Status',
    nl: 'Status',
    de: 'Status',
  },
  filterAllStatuses: {
    ar: 'كل الحالات',
    en: 'All Statuses',
    nl: 'Alle statussen',
    de: 'Alle Status',
  },
  typeWebsite: {
    ar: 'موقع',
    en: 'Website',
    nl: 'Website',
    de: 'Website',
  },
  typeFunnel: {
    ar: 'فانل',
    en: 'Funnel',
    nl: 'Funnel',
    de: 'Funnel',
  },
  typeLanding: {
    ar: 'صفحة هبوط',
    en: 'Landing Page',
    nl: 'Landingspagina',
    de: 'Landingpage',
  },
  typeForm: {
    ar: 'نموذج',
    en: 'Form',
    nl: 'Formulier',
    de: 'Formular',
  },
  statusActive: {
    ar: 'نشط',
    en: 'Active',
    nl: 'Actief',
    de: 'Aktiv',
  },
  statusPublished: {
    ar: 'منشور',
    en: 'Published',
    nl: 'Gepubliceerd',
    de: 'Veröffentlicht',
  },
  statusDraft: {
    ar: 'مسودة',
    en: 'Draft',
    nl: 'Concept',
    de: 'Entwurf',
  },
  statusPaused: {
    ar: 'متوقف',
    en: 'Paused',
    nl: 'Gepauzeerd',
    de: 'Pausiert',
  },
  colAsset: {
    ar: 'الأصل',
    en: 'Asset',
    nl: 'Asset',
    de: 'Asset',
  },
  colFormName: {
    ar: 'اسم النموذج',
    en: 'Form Name',
    nl: 'Formuliernaam',
    de: 'Formularname',
  },
  colName: {
    ar: 'الاسم',
    en: 'Name',
    nl: 'Naam',
    de: 'Name',
  },
  colWorkspace: {
    ar: 'مساحة العمل',
    en: 'Workspace / Source',
    nl: 'Werkruimte / Bron',
    de: 'Arbeitsbereich / Quelle',
  },
  colType: {
    ar: 'النوع',
    en: 'Type',
    nl: 'Type',
    de: 'Typ',
  },
  colStatus: {
    ar: 'الحالة',
    en: 'Status',
    nl: 'Status',
    de: 'Status',
  },
  colUpdated: {
    ar: 'آخر تعديل',
    en: 'Last Updated',
    nl: 'Laatst gewijzigd',
    de: 'Zuletzt geändert',
  },
  colActions: {
    ar: 'الإجراءات',
    en: 'Actions',
    nl: 'Acties',
    de: 'Aktionen',
  },
  externalPreview: {
    ar: 'معاينة احترافية في صفحة خارجية',
    en: 'Preview in New Tab',
    nl: 'Voorbeeld in nieuw tabblad',
    de: 'Vorschau in neuem Tab',
  },
  previewShort: {
    ar: 'معاينة',
    en: 'Preview',
    nl: 'Voorbeeld',
    de: 'Vorschau',
  },
  download: {
    ar: 'تحميل',
    en: 'Download',
    nl: 'Downloaden',
    de: 'Herunterladen',
  },
  copyLink: {
    ar: 'نسخ الرابط',
    en: 'Copy URL',
    nl: 'URL kopiëren',
    de: 'URL kopieren',
  },
  remove: {
    ar: 'حذف',
    en: 'Remove',
    nl: 'Verwijderen',
    de: 'Entfernen',
  },
  edit: {
    ar: 'تعديل',
    en: 'Edit',
    nl: 'Bewerken',
    de: 'Bearbeiten',
  },
  rowsPerPage: {
    ar: 'عدد العناصر في الصفحة',
    en: 'Rows per page',
    nl: 'Rijen per pagina',
    de: 'Zeilen pro Seite',
  },
  sourceSuperAdmin: {
    ar: 'قوالب Upklick الرسمية',
    en: 'Upklick Official Templates',
    nl: 'Officiële Upklick-sjablonen',
    de: 'Offizielle Upklick-Vorlagen',
  },
  sourceAdmin: {
    ar: 'قوالب مساحة الأدمين',
    en: 'Admin Custom Templates',
    nl: 'Admin-sjablonen',
    de: 'Admin-Vorlagen',
  },
  kpiTotalForms: {
    ar: 'إجمالي النماذج',
    en: 'Total Forms',
    nl: 'Totaal formulieren',
    de: 'Formulare gesamt',
  },
  kpiActiveForms: {
    ar: 'النماذج النشطة',
    en: 'Active Forms',
    nl: 'Actieve formulieren',
    de: 'Aktive Formulare',
  },
  kpiTotalLeads: {
    ar: 'إجمالي العملاء المحتملين',
    en: 'Total Captured Leads',
    nl: 'Totaal verzamelde leads',
    de: 'Erfasste Leads gesamt',
  },
  kpiReadyRatio: {
    ar: 'جاهزية المشاركة للوكالات',
    en: 'Agency Readiness Rate',
    nl: 'Agency-gereedheid',
    de: 'Agency-Bereitschaft',
  },
  pickerInsertBrandMedia: {
    ar: 'اختيار من الهوية والملفات',
    en: 'From Brand & Media',
    nl: 'Uit Merk & Media',
    de: 'Aus Marke & Medien',
  },
  pickerInsertKnowledge: {
    ar: 'إدراج من الموارد المعرفية',
    en: 'From Knowledge Resources',
    nl: 'Uit Kennisbronnen',
    de: 'Aus Wissensressourcen',
  },
} as const satisfies Record<string, BAStrings>;

export type BACopyKey = keyof typeof BA_COPY;

export function baText(key: BACopyKey, lang: string): string {
  const locale = resolveBALocale(lang);
  return BA_COPY[key][locale];
}

export function useBAText() {
  const uiLang = useUILanguage();
  const locale = resolveBALocale(uiLang);
  const ar = locale === 'ar';
  const dir: 'rtl' | 'ltr' = ar ? 'rtl' : 'ltr';

  const t = (key: BACopyKey) => BA_COPY[key][locale];
  const tr = (en: string, arabic: string, nl?: string, de?: string): string => {
    if (locale === 'ar') return arabic;
    if (locale === 'nl') return nl || translateText(en);
    if (locale === 'de') return de || translateText(en);
    return en;
  };

  return { locale, ar, dir, t, tr, uiLang };
}

export function formatPaginationRange(
  start: number,
  end: number,
  total: number,
  lang: string,
): string {
  const locale = resolveBALocale(lang);
  if (locale === 'ar') return `عرض ${start} – ${end} من أصل ${total}`;
  if (locale === 'nl') return `${start} – ${end} van ${total} weergegeven`;
  if (locale === 'de') return `${start} – ${end} von ${total} angezeigt`;
  return `Showing ${start} – ${end} of ${total}`;
}
