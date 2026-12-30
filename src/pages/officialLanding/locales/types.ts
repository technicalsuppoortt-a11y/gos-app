export type OfficialLocale = 'en' | 'ar' | 'nl' | 'de';

export interface OfficialNavLink {
  id: string;
  label: string;
}

export interface OfficialFeatureItem {
  id: string;
  title: string;
  text: string;
  badge?: string;
  module: 'agent' | 'ads' | 'minichat' | 'email' | 'automation' | 'social' | 'inbox' | 'funnels' | 'analytics';
}

export interface OfficialCompareBrand {
  id: string;
  name: string;
  short: string;
  color: string;
}

export interface OfficialCompareRow {
  id: string;
  feature: string;
  highlightNote?: string;
  replaces: OfficialCompareBrand[];
  otherCostLabel: string;
  monthlyUsd: number;
  upklickPill?: string;
  uniqueTag?: boolean;
}

export interface OfficialAgencyTier {
  id: string;
  accounts: number;
  accountsLabel: string;
  priceMonthly: number;
  strikeMonthly: number;
}

export interface OfficialLandingCopy {
  meta: {
    title: string;
    description: string;
  };
  nav: {
    ariaLabel: string;
    links: OfficialNavLink[];
    moreLabel: string;
    extraLinks: OfficialNavLink[];
    login: string;
    cta: string;
    menuLabel: string;
    closeLabel: string;
  };
  marketing: {
    badge: string;
    titleA: string;
    titleHighlight: string;
    subtitle: string;
    illustrativeLabel: string;
    features: OfficialFeatureItem[];
    automationTitle: string;
    automationSteps: string[];
    sidebarItems: { key: string; label: string }[];
    dashboardTitle: string;
    kpis: { label: string; value: string; delta: string }[];
    autoReplyTitle: string;
    autoReplyUser: string;
    autoReplyBot: string;
    metaAdsTitle: string;
    metaAdsStatus: string;
    metaAdsCta: string;
    pipelineTitle: string;
    pipelineSubtitle: string;
    pipelineSteps: { title: string; sub: string }[];
  };
  funnels: {
    badge: string;
    titleA: string;
    titleHighlight: string;
    subtitle: string;
    features: { title: string; text: string }[];
    primaryCta: string;
    secondaryCta: string;
    builderTitle: string;
    devices: [string, string, string];
    previewBtn: string;
    publishBtn: string;
    publishedLabel: string;
    tabs: [string, string, string];
    blocks: { id: string; label: string }[];
    siteBrand: string;
    siteNav: string[];
    siteBookBtn: string;
    sitePill: string;
    siteHeading: string;
    siteBody: string;
    siteCtaPrimary: string;
    siteCtaSecondary: string;
    stepsTitle: string;
    steps: { label: string; previewHeading: string; previewBody: string }[];
    bookingWidgetTitle: string;
    days: { short: string; num: string }[];
    times: string[];
    confirmBooking: string;
    bookingConfirmed: string;
    flowStrip: [string, string, string];
  };
  payments: {
    badge: string;
    titleA: string;
    titleHighlight: string;
    subtitle: string;
    features: { title: string; text: string }[];
    primaryCta: string;
    secondaryCta: string;
    sidebar: string[];
    productsTitle: string;
    addProductBtn: string;
    products: { name: string; price: string; tag: string; tone: string }[];
    checkoutOptionsLabel: string;
    oneTimeLabel: string;
    recurringLabel: string;
    paymentCardTitle: string;
    paymentCardSubtitle: string;
    paymentTabs: { id: 'global' | 'mena' | 'personal'; label: string }[];
    paymentMethods: { group: 'global' | 'mena' | 'personal'; title: string; sub: string }[];
    connectedLabel: string;
    connectPaymentBtn: string;
    stripGlobalTitle: string;
    stripMenaTitle: string;
    stripPersonalTitle: string;
    stripPersonalDesc: string;
  };
  salesMeeting: {
    badge: string;
    titleA: string;
    titleHighlight: string;
    subtitle: string;
    benefits: { title: string; text: string }[];
    primaryCta: string;
    secondaryCta: string;
    adCampaignTitle: string;
    talkNowBtn: string;
    joinLiveTitle: string;
    liveBadge: string;
    salesTeamLabel: string;
    clientLabel: string;
    aiCoreLabel: string;
    capabilities: { label: string; whisper: string }[];
    controlsAria: { expand: string; mic: string; camera: string; share: string; more: string; end: string };
    callEndedNote: string;
    rejoinBtn: string;
  };
  aiManager: {
    badge: string;
    titleA: string;
    titleHighlight: string;
    subtitle: string;
    bullets: { title: string; text: string }[];
    primaryCta: string;
    statusTitle: string;
    statusSub: string;
    runningLabel: string;
    runningSub: string;
    metricAutomations: string;
    metricTasks: string;
    hubLabel: string;
    startNode: string;
    endNode: string;
    stages: { id: string; title: string; text: string }[];
    promptPlaceholder: string;
    sendAria: string;
    quickChips: { label: string; stageIndex: number; reply: string }[];
  };
  compare: {
    badge: string;
    title: string;
    subtitle: string;
    colFeature: string;
    colReplaces: string;
    colOther: string;
    colPlatform: string;
    includedLabel: string;
    domainsNote: string;
    socialIncludedPill: string;
    overallLabel: string;
    overallNote: string;
    overallPrice: string;
    overallPeriod: string;
    trialPill: string;
    cta: string;
    rows: OfficialCompareRow[];
  };
  architectureTabs: [string, string, string, string, string];
  calculator: {
    eyebrow: string;
    title: string;
    subtitle: string;
    clientsLabel: string;
    priceLabel: string;
    usageLabel: string;
    markupLabel: string;
    markupSuffix: string;
    perClientHint: string;
    disclaimer: string;
    clientsPayLabel: string;
    clientsPayFormula: string;
    weChargeLabel: string;
    weChargeFormula: string;
    tierPillTemplate: string;
    youKeepLabel: string;
    yearlyTemplate: string;
    cta: string;
  };
  pricing: {
    eyebrow: string;
    title: string;
    subtitle: string;
    trustPills: string[];
    mostPopular: string;
    perMonth: string;
    oneTime: string;
    subAccountsLabel: string;
    subAccountsHint: string;
    noCreditCard: string;
    direct: {
      name: string;
      tagline: string;
      strike: string;
      price: string;
      summary: [string, string];
      listHeading: string;
      features: string[];
      cta: string;
    };
    saas: {
      name: string;
      tagline: string;
      summaryPrefix: string;
      listHeading: string;
      features: string[];
      cta: string;
      tiers: OfficialAgencyTier[];
    };
    setup: {
      name: string;
      tagline: string;
      strike: string;
      price: string;
      summary: [string, string];
      listHeading: string;
      features: string[];
      cta: string;
    };
    affiliate: {
      name: string;
      tagline: string;
      price: string;
      summary: [string, string];
      listHeading: string;
      features: string[];
      cta: string;
    };
    faqBadge: string;
    faqTitle: string;
    faqSubtitle: string;
    faq: { q: string; a: string }[];
  };
  footer: {
    tagline: string;
    explore: string;
    account: string;
    legal: string;
    login: string;
    cta: string;
    deletion: string;
    rights: string;
  };
}
