import React from 'react';
import { Link } from 'react-router-dom';
import { PLATFORM, usePlans, type BillingPlan } from '../../backend/billing';
import { whiteLabelContent } from '../landing/white-label/white-label-content';
import { getLegalCopy, UPKLICK_CONTACT_INFO } from './legalNavigation';

type SupportedLocale = 'en' | 'ar' | 'nl' | 'de';

type PricingLegalCopy = {
  badge: string;
  title: string;
  subtitle: string;
  updatedLabel: string;
  updatedDate: string;
  summaryTitle: string;
  summaryBody: string;
  pills: {
    price: string;
    currency: string;
    trial: string;
    noCard: string;
    autoCharge: string;
  };
  s1Title: string;
  s1Body: string;
  s1Bullets: { lead: string; text: string }[];
  s2Title: string;
  s2Intro: string;
  flagshipBadge: string;
  flagshipName: string;
  flagshipPrice: string;
  flagshipPeriod: string;
  flagshipSub: string;
  flagshipFeatures: string[];
  additionalPlansTitle: string;
  billingCycleLabels: Record<'monthly' | 'annual' | 'fixed' | 'lifetime' | 'once', string>;
  creditsIncludedLabel: string;
  currencyTitle: string;
  currencyBullets: { lead: string; text: string }[];
  s3Title: string;
  s3Bullets: { lead: string; text: string }[];
  s4Title: string;
  s4Bullets: { lead: string; text: string }[];
  s5Title: string;
  s5Intro: string;
  s5Steps: { lead: string; text: string }[];
  s5AfterTitle: string;
  s5AfterBullets: { lead: string; text: string }[];
  s6Title: string;
  s6Intro: string;
  relatedLinks: {
    terms: string;
    refund: string;
    privacy: string;
    contact: string;
    deletion: string;
  };
  ctaTitle: string;
  ctaSubtitle: string;
  ctaStart: string;
  ctaLogin: string;
};

const PRICING_LEGAL_COPY: Record<SupportedLocale, PricingLegalCopy> = {
  en: {
    badge: 'PRICING & SUBSCRIPTIONS · SUPER ADMIN PLATFORM PLANS',
    title: 'Pricing and Subscriptions',
    subtitle:
      'Transparent subscription pricing, 14-day free trial terms, renewal schedules, billing currency, and cancellation instructions for UpKlick Super Admin & White-Label platform plans.',
    updatedLabel: 'Last updated:',
    updatedDate: 'November 24, 2026',
    summaryTitle: 'Key Platform Billing Facts at a Glance:',
    summaryBody:
      '$99.00 USD / month • 14-Day Free Admin Trial ($0 due today, no credit card required) • No automatic card charge when trial ends • Optional auto-renewal via Wallet only when enabled.',
    pills: {
      price: '$99.00 / month',
      currency: 'Currency: USD ($)',
      trial: '14-Day Free Trial',
      noCard: 'No Card Required for Trial',
      autoCharge: 'No Auto-Charge After Trial',
    },
    s1Title: 'Overview & Platform Scope',
    s1Body:
      'This page outlines the official subscription plans and billing terms offered directly by UpKlick (Super Admin / Cloud SaaS Platform) to Platform Administrators, agencies, and business owners operating their workspaces and 100% White-Label SaaS brands on UpKlick.',
    s1Bullets: [
      {
        lead: 'Super Admin Platform Tier:',
        text: 'Grants an Admin workspace with full access to all 12 AI & business tools, White-Label Brand Studio, custom domain & SSL, PWA mobile app branding, integrated Meta/AI/email/domain providers, and client plan management.',
      },
      {
        lead: 'Independent Client Plans:',
        text: 'Plans that White-Label Admins create and sell to their own end-clients are priced and billed separately by each Admin through their own connected payment gateways.',
      },
      {
        lead: '100% Digital SaaS Delivery:',
        text: 'All platform plans, AI credits, and add-ons are provisioned digitally in the cloud upon activation (no physical shipping).',
      },
    ],
    s2Title: 'Active Platform Plan(s) & Billing Currency',
    s2Intro:
      'UpKlick offers a transparent, all-inclusive Super Admin & White-Label platform subscription billed in United States Dollars (USD):',
    flagshipBadge: 'All-Inclusive Super Admin Plan',
    flagshipName: 'Super Admin & White-Label Platform Plan',
    flagshipPrice: '$99',
    flagshipPeriod: 'USD / month',
    flagshipSub: 'Direct recurring monthly platform subscription • Unlimited client accounts & 0% revenue commission',
    flagshipFeatures: whiteLabelContent.en.s9.features,
    additionalPlansTitle: 'Additional Active Published Platform Plans',
    billingCycleLabels: {
      monthly: 'month',
      annual: 'year',
      fixed: 'fixed period',
      lifetime: 'lifetime',
      once: 'one-time',
    },
    creditsIncludedLabel: 'AI credits / cycle',
    currencyTitle: 'Currency, Payment Methods & Tax / Fee Disclosure',
    currencyBullets: [
      {
        lead: 'Official Billing Currency — USD ($):',
        text: 'All Super Admin platform subscription plans and credit unit rates are priced and invoiced in United States Dollars (USD — $).',
      },
      {
        lead: 'Regional Gateway & Wallet Settlement:',
        text: 'When paying via regional gateways (such as Paymob) or paying from your internal Communication Wallet (denominated in EUR), the checkout displays the converted settlement equivalent using the platform exchange rate before you confirm payment.',
      },
      {
        lead: 'Taxes & Payment Processor Fees:',
        text: 'UpKlick does not add hidden platform surcharges above the displayed checkout total. Promotional coupon discounts are deducted prior to payment. Any applicable local bank foreign-exchange fees, transfer fees, or statutory taxes imposed by your payment provider or jurisdiction are shown by the payment processor at checkout.',
      },
    ],
    s3Title: 'Free Trial Terms (14-Day Free Admin Trial)',
    s3Bullets: [
      {
        lead: 'Trial Duration & Eligibility:',
        text: 'New Admin workspaces receive a complimentary 14-day Free Trial (1 complimentary trial per organization), unlocking all 12 platform tools, White-Label settings, and starter AI/email credits immediately.',
      },
      {
        lead: 'No Credit or Debit Card Required:',
        text: 'No credit card, debit card, or payment method is required to register or activate the 14-day Free Trial ($0 due at signup).',
      },
      {
        lead: 'No Automatic Charging at Trial End:',
        text: 'You are never automatically charged when your 14-day Free Trial ends. If you do not manually select a paid plan and complete checkout, the trial simply expires and dashboard tools pause until you choose to subscribe.',
      },
      {
        lead: 'Seamless Upgrade Anytime:',
        text: 'You can upgrade to the $99/month paid plan at any point during or after your trial while keeping your workspace, custom domain, branding, and client records intact.',
      },
    ],
    s4Title: 'Renewal Date, Billing Cycle & Invoices',
    s4Bullets: [
      {
        lead: 'Billing Cycles Supported:',
        text: 'The flagship Super Admin plan is billed on a monthly cycle ($99 USD/month). Where additional platform tiers are published (monthly, annual, fixed-duration, or lifetime), the exact cycle is displayed on the plan card and at checkout.',
      },
      {
        lead: 'Exact Renewal Date Calculation:',
        text: 'Your paid billing period starts immediately upon verified gateway/wallet payment (or upon administrator approval for manual bank/wallet transfer receipts). Monthly plans renew on the same calendar day of the following month (clamped to the last day of shorter months); annual plans renew 12 months from activation; 14-day trials end exactly 14 × 24 hours from activation. Renewing an already active paid plan extends your current period end date without losing remaining days.',
      },
      {
        lead: 'How Auto-Renewal Works:',
        text: 'Card payments via Stripe Checkout or Paymob are processed as one-time checkout sessions per billing period (cards are not silently auto-billed). Optional automatic renewal occurs only if you explicitly enable the "Auto-renew via Wallet" toggle in your dashboard and maintain sufficient available Wallet balance on your renewal date.',
      },
      {
        lead: 'Dashboard Tracking & Official Invoices:',
        text: 'Your live subscription status, exact period end date, remaining days, credit reset date, and downloadable PDF invoices (INV-YYYYMMDD-XXXXX) are tracked in real time under Admin Dashboard → Plans & Subscriptions → My Platform Subscription (Overview & Invoices tabs).',
      },
    ],
    s5Title: 'How to Cancel a Subscription',
    s5Intro:
      'You are in full control of your subscription and can cancel recurring renewal at any time with zero cancellation penalties:',
    s5Steps: [
      {
        lead: 'Step 1 — Open Your Platform Subscription Console:',
        text: 'Sign in to your Admin Dashboard, click Plans & Subscriptions in the sidebar, and open the "My platform subscription" tab (or go to Settings → Billing for workspace subscriptions).',
      },
      {
        lead: 'Step 2 — Turn Off Auto-Renewal / Pending Requests:',
        text: 'Switch the "Auto-renew via Wallet" toggle to OFF at any time before your next renewal date. Because card checkouts do not auto-charge your card, no further recurring payment will be taken unless you manually initiate a renewal. If you submitted a pending manual transfer receipt, you can also cancel it immediately from the "My requests" tab.',
      },
      {
        lead: 'Step 3 — Optional Direct Support Assistance:',
        text: 'You may also request cancellation confirmation or billing assistance anytime by emailing support@upklick.net or using our Contact Us page prior to your renewal date.',
      },
    ],
    s5AfterTitle: 'What Happens to Access & Data After Cancellation',
    s5AfterBullets: [
      {
        lead: 'Full Access Until End of Paid Period:',
        text: 'Disabling auto-renewal stops future charges immediately while keeping your account active with full access to all paid features until the end of your current paid billing period. In accordance with our Refund Policy, already-activated digital billing periods are non-refundable.',
      },
      {
        lead: 'Workspace Data & Unused Credits After Expiry:',
        text: 'Once the paid period ends without renewal, workspace tools pause and any unused Admin plan credits are safely locked (preserved and unlocked when you renew). Your workspace configuration and data remain stored until you renew or submit a formal erasure request on the Data Deletion page.',
      },
    ],
    s6Title: 'Related Legal Policies & Get Started',
    s6Intro:
      'Review our governing legal agreements and compliance policies for complete transparency before subscribing:',
    relatedLinks: {
      terms: 'Terms of Service',
      refund: 'Refund & Cancellation Policy',
      privacy: 'Privacy Policy',
      contact: 'Contact Us',
      deletion: 'Data Deletion Instructions',
    },
    ctaTitle: 'Ready to explore UpKlick with $0 due today?',
    ctaSubtitle:
      'Start your 14-day Free Admin Trial on the landing page with no credit card required, or sign in to manage an existing subscription.',
    ctaStart: 'Start Now',
    ctaLogin: 'Log in',
  },
  ar: {
    badge: 'الأسعار والاشتراكات · باقات المنصة والإدارة العليا',
    title: 'الأسعار والاشتراكات',
    subtitle:
      'تفاصيل شفافة وكاملة لأسعار اشتراكات منصة UpKlick (باقات Super Admin والعلامة البيضاء)، شروط التجربة المجانية لمدة 14 يوماً، عملة الفوترة، مواعيد التجديد، وخطوات إلغاء الاشتراك.',
    updatedLabel: 'آخر تحديث:',
    updatedDate: '24 نوفمبر 2026',
    summaryTitle: 'ملخص حقائق الفوترة والاشتراك الأساسية:',
    summaryBody:
      '99.00 دولاراً أمريكياً (USD) / شهرياً • تجربة مجانية لمدة 14 يوماً لحساب المدير (0$ مستحق اليوم وبدون بطاقة بنكية) • لا يتم أي خصم تلقائي من البطاقة بعد انتهاء التجربة • التجديد التلقائي اختياري عبر المحفظة فقط عند تفعيله.',
    pills: {
      price: '$99.00 / شهرياً',
      currency: 'العملة: الدولار الأمريكي USD ($)',
      trial: 'تجربة مجانية 14 يوماً',
      noCard: 'بدون بطاقة ائتمانية للتجربة',
      autoCharge: 'لا يوجد خصم تلقائي بعد التجربة',
    },
    s1Title: 'نظرة عامة ونطاق باقات المنصة',
    s1Body:
      'توضح هذه الصفحة الباقات الرسمية وشروط الاشتراك والفوترة المقدمة مباشرةً من منصة UpKlick (منصة برمجيات سحابية كخدمة — Cloud SaaS Platform / Super Admin) لمديري المنصات والوكالات وأصحاب الأعمال الذين يديرون مساحات عملهم أو شركاتهم البرمجية بالعلامة البيضاء (White-Label) عبر UpKlick.',
    s1Bullets: [
      {
        lead: 'باقة الإدارة العليا للمنصة (Super Admin Plan):',
        text: 'تمنحك حساب مدير (Admin) متكامل يشمل جميع أدوات الأعمال والذكاء الاصطناعي الـ 12، واستوديو العلامة البيضاء بنسبة 100%، وربط النطاق المخصص وشهادة SSL، وتطبيق الجوال التقدمي (PWA)، والمزوّد التقني المدمج لقنوات Meta والذكاء الاصطناعي والبريد والنطاقات، وإدارة باقات عملائك.',
      },
      {
        lead: 'استقلالية باقات العملاء الفرعيين:',
        text: 'الباقات التي ينشئها مدير العلامة البيضاء (Admin) لبيعها لعملائه النهائيين تخضع للتسعير وبوابات الدفع الخاصة بكل مدير بشكل مستقل.',
      },
      {
        lead: 'تسليم رقمي سحابي فوري 100%:',
        text: 'تُفعَّل جميع الاشتراكات الرقمية وأرصدة الذكاء الاصطناعي والإضافات إلكترونياً عبر السحابة فور إتمام التفعيل (لا يوجد أي شحن مادي).',
      },
    ],
    s2Title: 'الباقات النشطة وعملة الفوترة المعتمدة',
    s2Intro:
      'تقدم UpKlick باقة شاملة وواضحة لمنصة الإدارة والعلامة البيضاء تتم فوترتها بالدولار الأمريكي (USD):',
    flagshipBadge: 'الباقة الشاملة للمنصة',
    flagshipName: 'باقة المدير الشاملة والعلامة البيضاء (Super Admin & White-Label Plan)',
    flagshipPrice: '$99',
    flagshipPeriod: 'دولار أمريكي (USD) / شهرياً',
    flagshipSub: 'اشتراك شهري مباشر للمنصة • عدد غير محدود من حسابات العملاء و0% عمولة على مبيعاتك',
    flagshipFeatures: whiteLabelContent.ar.s9.features,
    additionalPlansTitle: 'باقات المنصة الإضافية المنشورة',
    billingCycleLabels: {
      monthly: 'شهرياً',
      annual: 'سنوياً',
      fixed: 'مدة محددة',
      lifetime: 'مدى الحياة',
      once: 'دفعة واحدة',
    },
    creditsIncludedLabel: 'رصيد ذكاء اصطناعي / دورة',
    currencyTitle: 'عملة الدفع، وسائل السداد، والضرائب والرسوم',
    currencyBullets: [
      {
        lead: 'عملة الفوترة الرسمية — الدولار الأمريكي USD ($):',
        text: 'تُسعَّر جميع باقات منصة UpKlick الرسمية ووحدات شحن الرصيد وتُصدر فواتيرها بالدولار الأمريكي (USD — $).',
      },
      {
        lead: 'التسوية عبر البوابات الإقليمية والمحفظة الداخلية:',
        text: 'عند اختيار الدفع عبر بوابة دفع إقليمية (مثل Paymob) أو السداد من محفظة التواصل الداخلية (المقومة باليورو EUR)، تعرض شاشة الدفع القيمة المعادلة بسعر الصرف المعتمد في المنصة بوضوح قبل تأكيد العملية.',
      },
      {
        lead: 'الضرائب ورسوم معالجة المدفوعات:',
        text: 'لا تضيف UpKlick أي رسوم خفية فوق المبلغ الإجمالي المعروض في شاشة الدفع، وتُخصم كوبونات الخصم الترويجية مباشرةً قبل السداد. أي رسوم تحويل بنكي أو فروق عملة أو ضرائب محلية يفرضها البنك أو مزود الدفع تظهر لدى مزود الدفع عند إتمام المعاملة.',
      },
    ],
    s3Title: 'شروط التجربة المجانية (14 يوماً مجاناً لحساب المدير)',
    s3Bullets: [
      {
        lead: 'مدة التجربة والأهلية:',
        text: 'تحصل مساحات عمل المدير الجديدة على تجربة مجانية لمدة 14 يوماً (تجربة مجانية واحدة لكل مؤسسة)، تتيح الوصول الفوري إلى جميع الأدوات الـ 12، وإعدادات العلامة البيضاء، ورصيد ترحيبي للذكاء الاصطناعي والبريد.',
      },
      {
        lead: 'لا يلزم إدخال بطاقة ائتمانية أو بنكية:',
        text: 'لا يُشترط إدخال أي بطاقة ائتمان أو خصم مباشر أو وسيلة دفع لبدء التجربة المجانية لمدة 14 يوماً (المبلغ المستحق عند التسجيل 0$).',
      },
      {
        lead: 'لا يوجد سحب أو خصم تلقائي عند انتهاء التجربة:',
        text: 'لن يتم خصم أي مبالغ تلقائياً عند انتهاء فترة الـ 14 يوماً التجريبية. في حال عدم اختيارك الترقية يدوياً وإتمام الدفع، تنتهي الفترة التجريبية وتتوقف أدوات لوحة التحكم مؤقتاً إلى أن تقرر الاشتراك.',
      },
      {
        lead: 'ترقية سلسة في أي وقت:',
        text: 'يمكنك الترقية إلى الباقة المدفوعة ($99/شهرياً) في أي وقت أثناء التجربة أو بعدها مع الاحتفاظ الكامل بنطاقك وهويتك البصرية وبياناتك.',
      },
    ],
    s4Title: 'موعد التجديد ودورة الفوترة والفواتير الرسمية',
    s4Bullets: [
      {
        lead: 'دورات الفوترة المتاحة:',
        text: 'تُفوتر الباقة الرئيسية للمنصة بدورة شهرية ($99 USD شهرياً). وفي حال نشر باقات إضافية (شهرية، سنوية، محددة المدة، أو مدى الحياة)، تُعرض مدة الدورة بوضوح داخل بطاقة الباقة وشاشة الدفع.',
      },
      {
        lead: 'آلية احتساب تاريخ التجديد بدقة:',
        text: 'تبدأ فترة الاشتراك المدفوع فور تأكيد الدفع الإلكتروني عبر البوابة أو المحفظة (أو فور اعتماد الإدارة لإيصال التحويل البنكي/المحفظة اليدوي). تتجدد الباقة الشهرية في نفس اليوم التقويمي من الشهر التالي (أو آخر يوم في الأشهر الأقصر)، والباقة السنوية بعد 12 شهراً من التفعيل، بينما تنتهي التجربة المجانية بعد 14 يوماً بالضبط من لحظة التفعيل. وعند تجديد باقة نشطة مسبقاً، تُضاف الفترة الجديدة فوق تاريخ انتهاء فترتك الحالية دون خسارة أي أيام متبقية.',
      },
      {
        lead: 'كيف يعمل التجديد التلقائي:',
        text: 'تتم مدفوعات البطاقات عبر Stripe Checkout أو Paymob كجلسة دفع مستقلة لكل فترة فوترة (لا يتم السحب الصامت من بطاقتك تلقائياً). يعمل التجديد التلقائي فقط في حال قيامك بتفعيل خيار «تجديد تلقائي من المحفظة» (Auto-renew via Wallet) داخل لوحة التحكم مع توفر رصيد كافٍ في المحفظة بتاريخ الاستحقاق.',
      },
      {
        lead: 'متابعة التواريخ وتنزيل الفواتير:',
        text: 'يمكنك متابعة حالة الاشتراك، وتاريخ انتهاء الفترة، والأيام المتبقية، وموعد تجديد الرصيد، وتنزيل الفواتير الرسمية بصيغة PDF (برقم مرجعي INV-YYYYMMDD-XXXXX) من داخل لوحة تحكم المدير: الباقات والاشتراكات ← اشتراكي مع المنصة (تبويبا نظرة عامة والفواتير).',
      },
    ],
    s5Title: 'كيفية إلغاء الاشتراك خطوة بخطوة',
    s5Intro:
      'يتمتع المشترك بحرية كاملة في إيقاف التجديد التلقائي أو إلغاء اشتراكه في أي وقت دون أي رسوم إلغاء:',
    s5Steps: [
      {
        lead: 'الخطوة 1 — فتح صفحة إدارة اشتراكك:',
        text: 'سجّل الدخول إلى لوحة تحكم المدير (Admin Dashboard)، واضغط على «الباقات والاشتراكات» (Plans & Subscriptions) من القائمة الجانبية، ثم افتح تبويب «اشتراكي مع المنصة» (أو من الإعدادات ← الفوترة لحسابات مساحة العمل).',
      },
      {
        lead: 'الخطوة 2 — إيقاف التجديد التلقائي أو الطلبات المعلقة:',
        text: 'قم بإيقاف مفتاح «تجديد تلقائي من المحفظة» (Auto-renew via Wallet) في أي وقت قبل تاريخ التجديد القادم. ونظراً لأن مدفوعات البطاقات لا تُخصم تلقائياً، فلن يتم تحصيل أي دفعات مستقبلية ما لم تقم بالتجديد بنفسك. كما يمكنك إلغاء أي طلب تحويل يدوي قيد المراجعة فوراً من تبويب «طلباتي».',
      },
      {
        lead: 'الخطوة 3 — المساعدة المباشرة عبر فريق الدعم:',
        text: 'يمكنك أيضاً طلب تأكيد الإلغاء أو المساعدة في الفوترة في أي وقت قبل موعد التجديد بالتواصل معنا عبر البريد الرسمي support@upklick.net أو من خلال صفحة تواصل معنا.',
      },
    ],
    s5AfterTitle: 'ماذا يحدث لصلاحيات الوصول والبيانات بعد الإلغاء؟',
    s5AfterBullets: [
      {
        lead: 'استمرار كامل الصلاحيات حتى نهاية الفترة المدفوعة:',
        text: 'يؤدي إيقاف التجديد التلقائي إلى منع أي رسوم مستقبلية فوراً، مع بقاء حسابك نشطاً بكامل مزايا الباقة حتى نهاية دورة الفوترة الحالية المدفوعة بالكامل. ووفقاً لسياسة الاسترداد المعتمدة، فإن رسوم الفترات الرقمية المفعلة غير قابلة للاسترداد النقدي.',
      },
      {
        lead: 'البيانات والأرصدة المتبقية بعد انتهاء الفترة:',
        text: 'عند انتهاء الفترة المدفوعة دون تجديد، تتوقف أدوات لوحة التحكم مؤقتاً ويُحفظ الرصيد غير المستخدم لحساب المدير مقفلاً بأمان ليُعاد فتحه عند التجديد. وتبقى إعدادات وبيانات مساحة العمل محفوظة إلى أن تقوم بالتجديد أو تقديم طلب حذف نهائي عبر صفحة حذف البيانات.',
      },
    ],
    s6Title: 'السياسات القانونية ذات الصلة والبدء الآن',
    s6Intro:
      'يرجى مراجعة السياسات والاتفاقيات القانونية المرتبطة لمزيد من التفاصيل حول شروط الاستخدام والاسترداد والخصوصية:',
    relatedLinks: {
      terms: 'شروط الخدمة',
      refund: 'سياسة الاسترداد والإلغاء',
      privacy: 'سياسة الخصوصية',
      contact: 'تواصل معنا',
      deletion: 'تعليمات وطلب حذف البيانات',
    },
    ctaTitle: 'هل أنت مستعد لتجربة UpKlick اليوم بتكلفة 0$؟',
    ctaSubtitle:
      'ابدأ تجربتك المجانية لمدة 14 يوماً لحساب المدير من الصفحة الرئيسية دون الحاجة لبطاقة بنكية، أو سجّل الدخول لإدارة اشتراكك الحالي.',
    ctaStart: 'ابدأ الآن',
    ctaLogin: 'تسجيل الدخول',
  },
  nl: {
    badge: 'PRIJZEN & ABONNEMENTEN · SUPER ADMIN PLATFORMPLANNEN',
    title: 'Prijzen en abonnementen',
    subtitle:
      'Transparante abonnementsprijzen, voorwaarden van de gratis proefperiode van 14 dagen, verlengingsdata, valuta en opzeggingsinstructies voor UpKlick Super Admin- & White-Label-platformplannen.',
    updatedLabel: 'Laatst bijgewerkt:',
    updatedDate: '24 november 2026',
    summaryTitle: 'Belangrijkste factureringsfeiten in één oogopslag:',
    summaryBody:
      '$99,00 USD / maand • 14 dagen gratis Admin-proefperiode ($0 vandaag, geen creditcard vereist) • Geen automatische afschrijving na de proefperiode • Automatische verlenging alleen optioneel via Wallet.',
    pills: {
      price: '$99,00 / maand',
      currency: 'Valuta: USD ($)',
      trial: '14 dagen gratis proefperiode',
      noCard: 'Geen betaalkaart vereist voor proef',
      autoCharge: 'Geen automatische afschrijving na proef',
    },
    s1Title: 'Overzicht & platformbereik',
    s1Body:
      'Deze pagina beschrijft de officiële abonnementsplannen en factureringsvoorwaarden die rechtstreeks door UpKlick (Super Admin / Cloud-SaaS-platform) worden aangeboden aan platformbeheerders, bureaus en ondernemers die hun werkruimte en 100% White-Label SaaS-merk op UpKlick beheren.',
    s1Bullets: [
      {
        lead: 'Super Admin-platformabonnement:',
        text: 'Geeft toegang tot een volledige Admin-werkruimte met alle 12 AI- en zakelijke tools, White-Label Brand Studio, eigen domein & SSL, PWA mobiele app-branding, geïntegreerde Meta/AI/e-mail/domein-providers en beheer van klantabonnementen.',
      },
      {
        lead: 'Onafhankelijke klantabonnementen:',
        text: 'Abonnementen die White-Label Admins zelf samenstellen en verkopen aan hun eigen eindklanten worden afzonderlijk geprijsd en gefactureerd via de gekoppelde betaalgateways van de betreffende Admin.',
      },
      {
        lead: '100% digitale SaaS-levering:',
        text: 'Alle platformabonnementen, AI-tegoeden en add-ons worden na activatie direct digitaal in de cloud geleverd (geen fysieke verzending).',
      },
    ],
    s2Title: 'Actieve platformplannen & factureringsvaluta',
    s2Intro:
      'UpKlick biedt een transparant, alles-in-één Super Admin- & White-Label-platformabonnement dat wordt gefactureerd in Amerikaanse dollars (USD):',
    flagshipBadge: 'Alles-in-één Super Admin-plan',
    flagshipName: 'Super Admin & White-Label Platformabonnement',
    flagshipPrice: '$99',
    flagshipPeriod: 'USD / maand',
    flagshipSub: 'Direct maandelijks platformabonnement • Onbeperkt aantal klantaccounts & 0% omzetcommissie',
    flagshipFeatures: whiteLabelContent.nl.s9.features,
    additionalPlansTitle: 'Aanvullende gepubliceerde platformplannen',
    billingCycleLabels: {
      monthly: 'maand',
      annual: 'jaar',
      fixed: 'vaste looptijd',
      lifetime: 'lifetime',
      once: 'eenmalig',
    },
    creditsIncludedLabel: 'AI-credits / cyclus',
    currencyTitle: 'Valuta, betaalmethoden & belastingen / kosten',
    currencyBullets: [
      {
        lead: 'Officiële factureringsvaluta — USD ($):',
        text: 'Alle Super Admin-platformabonnementen en eenheidstarieven voor credits worden geprijsd en gefactureerd in Amerikaanse dollars (USD — $).',
      },
      {
        lead: 'Regionale gateways & Wallet-verrekening:',
        text: 'Bij betaling via regionale betaalgateways (zoals Paymob) of vanuit je interne Communication Wallet (in EUR) toont de checkout vooraf het omgerekende bedrag tegen de platformwisselkoers voordat je bevestigt.',
      },
      {
        lead: 'Belastingen & betalingsverwerkingskosten:',
        text: 'UpKlick rekent geen verborgen platformtoeslagen boven op het getoonde totaalbedrag. Kortingscodes worden direct vóór betaling verrekend. Eventuele bank-, wisselkoers- of wettelijke belastingkosten van je betaalprovider worden tijdens het afrekenen door de betaaldienst getoond.',
      },
    ],
    s3Title: 'Voorwaarden gratis proefperiode (14 dagen gratis Admin-proef)',
    s3Bullets: [
      {
        lead: 'Duur & deelnamevoorwaarden:',
        text: 'Nieuwe Admin-werkruimtes ontvangen een gratis proefperiode van 14 dagen (1 gratis proefperiode per organisatie), waarmee alle 12 tools, White-Label-instellingen en AI-/e-mailstarttegoed direct beschikbaar zijn.',
      },
      {
        lead: 'Geen creditcard of betaalpas vereist:',
        text: 'Er is geen creditcard, betaalpas of betaalmethode nodig om je te registreren of de gratis proefperiode van 14 dagen te starten ($0 bij aanmelding).',
      },
      {
        lead: 'Geen automatische afschrijving na afloop:',
        text: 'Er wordt nooit automatisch geld afgeschreven wanneer je proefperiode van 14 dagen eindigt. Als je niet zelf een betaald abonnement kiest en afrekent, verloopt de proefperiode automatisch en worden de dashboardtools gepauzeerd totdat je besluit te abonneren.',
      },
      {
        lead: 'Op elk moment naadloos upgraden:',
        text: 'Je kunt tijdens of na de proefperiode op elk moment upgraden naar het betaalde abonnement van $99/maand met behoud van je werkruimte, eigen domein, huisstijl en klantgegevens.',
      },
    ],
    s4Title: 'Verlengingsdatum, factureringscyclus & facturen',
    s4Bullets: [
      {
        lead: 'Ondersteunde factureringscycli:',
        text: 'Het hoofdplan voor Super Admin wordt maandelijks gefactureerd ($99 USD/maand). Indien aanvullende platformplannen zijn gepubliceerd (maandelijks, jaarlijks, vaste looptijd of lifetime), staat de exacte cyclus op de plankaart en in de checkout vermeld.',
      },
      {
        lead: 'Berekening van de verlengingsdatum:',
        text: 'Je betaalde periode gaat direct in zodra de gateway- of Wallet-betaling is geverifieerd (of na goedkeuring van een handmatig overboekingsbewijs). Maandplannen eindigen op dezelfde kalenderdag van de volgende maand (of de laatste dag van kortere maanden); jaarplannen na 12 maanden; proefperiodes van 14 dagen exact 14 × 24 uur na activatie. Verleng je een al actief abonnement, dan wordt de nieuwe periode opgeteld bij je huidige einddatum.',
      },
      {
        lead: 'Hoe automatische verlenging werkt:',
        text: 'Kaartbetalingen via Stripe Checkout of Paymob verlopen als losse betalingssessies per periode (je kaart wordt niet stilzwijgend automatisch belast). Automatische verlenging vindt uitsluitend plaats als je zelf de schakelaar "Auto-renew via Wallet" inschakelt en voldoende beschikbaar Wallet-saldo hebt op de verlengingsdatum.',
      },
      {
        lead: 'Inzicht & downloadbare pdf-facturen:',
        text: 'Je actuele abonnementsstatus, exacte einddatum, resterende dagen, credit-resetdatum en officiële pdf-facturen (INV-YYYYMMDD-XXXXX) zijn realtime zichtbaar onder Admin-dashboard → Abonnementen → Mijn platformabonnement (tabbladen Overzicht & Facturen).',
      },
    ],
    s5Title: 'Hoe zeg je een abonnement op?',
    s5Intro:
      'Je hebt volledige controle over je abonnement en kunt automatische verlenging op elk moment zonder opzegkosten uitschakelen:',
    s5Steps: [
      {
        lead: 'Stap 1 — Open je abonnementsbeheer:',
        text: 'Log in op je Admin-dashboard, klik in de zijbalk op Plans & Subscriptions (Abonnementen) en open het tabblad "My platform subscription" (of ga naar Instellingen → Facturering voor werkruimte-abonnementen).',
      },
      {
        lead: 'Stap 2 — Schakel automatische verlenging of openstaande verzoeken uit:',
        text: 'Zet de schakelaar "Auto-renew via Wallet" vóór je volgende verlengingsdatum op UIT. Omdat kaartbetalingen niet automatisch van je kaart worden afgeschreven, volgen er geen nieuwe kosten tenzij je handmatig verlengt. Een openstaand handmatig betalingsverzoek kun je direct annuleren via het tabblad "My requests".',
      },
      {
        lead: 'Stap 3 — Directe hulp via klantenservice:',
        text: 'Je kunt ook altijd vóór je verlengingsdatum per e-mail contact opnemen via support@upklick.net of via onze Contactpagina voor hulp of bevestiging van je opzegging.',
      },
    ],
    s5AfterTitle: 'Wat gebeurt er met toegang en gegevens na opzegging?',
    s5AfterBullets: [
      {
        lead: 'Volledige toegang tot het einde van de betaalde periode:',
        text: 'Het uitschakelen van verlenging stopt toekomstige kosten onmiddellijk, terwijl je account volledig actief blijft tot het einde van de huidige betaalde factureringsperiode. Conform ons Restitutiebeleid zijn reeds geactiveerde digitale abonnementsperiodes niet restitueerbaar.',
      },
      {
        lead: 'Gegevens & ongebruikte credits na afloop:',
        text: 'Na afloop van de betaalde periode zonder verlenging worden de tools gepauzeerd en worden ongebruikte Admin-credits veilig vergrendeld (en weer vrijgegeven zodra je verlengt). Je werkruimtegegevens blijven bewaard totdat je verlengt of een verwijderingsverzoek indient via de pagina Gegevensverwijdering.',
      },
    ],
    s6Title: 'Gerelateerde juridische pagina’s & direct starten',
    s6Intro:
      'Raadpleeg onze bijbehorende voorwaarden en beleidsdocumenten voor volledige duidelijkheid:',
    relatedLinks: {
      terms: 'Servicevoorwaarden',
      refund: 'Restitutie- & annuleringsbeleid',
      privacy: 'Privacybeleid',
      contact: 'Contact',
      deletion: 'Gegevensverwijdering',
    },
    ctaTitle: 'Klaar om UpKlick te testen voor $0 vandaag?',
    ctaSubtitle:
      'Start je gratis Admin-proefperiode van 14 dagen vanaf de startpagina zonder creditcard, of log in om je bestaande abonnement te beheren.',
    ctaStart: 'Start nu',
    ctaLogin: 'Inloggen',
  },
  de: {
    badge: 'PREISE & ABONNEMENTS · SUPER-ADMIN-PLATTFORMTARIFE',
    title: 'Preise und Abonnements',
    subtitle:
      'Transparente Abonnementpreise, Bedingungen der 14-tägigen kostenlosen Testphase, Verlängerungszyklen, Abrechnungswährung und Kündigungsanleitung für UpKlick Super-Admin- & White-Label-Plattformtarife.',
    updatedLabel: 'Zuletzt aktualisiert:',
    updatedDate: '24. November 2026',
    summaryTitle: 'Wichtige Abrechnungsfakten auf einen Blick:',
    summaryBody:
      '$99,00 USD / Monat • 14 Tage kostenlose Admin-Testphase (heute $0 fällig, keine Kreditkarte erforderlich) • Keine automatische Kartenbelastung nach Testende • Automatische Verlängerung nur optional über Wallet.',
    pills: {
      price: '$99,00 / Monat',
      currency: 'Währung: USD ($)',
      trial: '14 Tage Gratis-Testphase',
      noCard: 'Keine Karte für Testphase nötig',
      autoCharge: 'Keine Auto-Abbuchung nach Test',
    },
    s1Title: 'Überblick & Plattformumfang',
    s1Body:
      'Diese Seite erläutert die offiziellen Abonnementtarife und Abrechnungsbedingungen, die direkt von UpKlick (Super Admin / Cloud-SaaS-Plattform) für Plattform-Administratoren, Agenturen und Unternehmen bereitgestellt werden, die ihre Arbeitsbereiche und 100 % White-Label-SaaS-Marken auf UpKlick betreiben.',
    s1Bullets: [
      {
        lead: 'Super-Admin-Plattformtarif:',
        text: 'Umfasst einen vollwertigen Admin-Arbeitsbereich mit allen 12 KI- & Business-Tools, White-Label Brand Studio, eigener Domain & SSL, PWA-Mobile-App-Branding, integrierten Meta-/KI-/E-Mail-/Domain-Providern sowie eigener Kundentarifverwaltung.',
      },
      {
        lead: 'Unabhängige Kundentarife:',
        text: 'Tarife, die White-Label-Admins selbst erstellen und an ihre eigenen Endkunden verkaufen, werden von jedem Admin eigenständig über dessen verbundene Zahlungsgateways abgerechnet.',
      },
      {
        lead: '100 % digitale SaaS-Bereitstellung:',
        text: 'Alle Plattformtarife, KI-Guthaben und Add-ons werden sofort nach Aktivierung digital in der Cloud bereitgestellt (kein physischer Versand).',
      },
    ],
    s2Title: 'Aktive Plattformtarife & Abrechnungswährung',
    s2Intro:
      'UpKlick bietet ein transparentes All-inclusive-Abonnement für Super-Admin & White-Label an, das in US-Dollar (USD) abgerechnet wird:',
    flagshipBadge: 'All-inclusive Super-Admin-Tarif',
    flagshipName: 'Super-Admin- & White-Label-Plattformtarif',
    flagshipPrice: '$99',
    flagshipPeriod: 'USD / Monat',
    flagshipSub: 'Direktes monatliches Plattformabonnement • Unbegrenzte Kundenkonten & 0 % Umsatzprovision',
    flagshipFeatures: whiteLabelContent.de.s9.features,
    additionalPlansTitle: 'Weitere aktive veröffentlichte Plattformtarife',
    billingCycleLabels: {
      monthly: 'Monat',
      annual: 'Jahr',
      fixed: 'feste Laufzeit',
      lifetime: 'Lifetime',
      once: 'einmalig',
    },
    creditsIncludedLabel: 'KI-Credits / Zyklus',
    currencyTitle: 'Währung, Zahlungsmethoden & Steuern / Gebühren',
    currencyBullets: [
      {
        lead: 'Offizielle Abrechnungswährung — USD ($):',
        text: 'Alle Super-Admin-Plattformtarife und Guthaben-Einheitspreise werden in US-Dollar (USD — $) ausgewiesen und in Rechnung gestellt.',
      },
      {
        lead: 'Regionale Gateways & Wallet-Abrechnung:',
        text: 'Bei Zahlung über regionale Zahlungsanbieter (wie Paymob) oder über Ihr internes Communication Wallet (geführt in EUR) zeigt der Checkout vor Zahlungsbestätigung transparent den umgerechneten Betrag zum Plattform-Wechselkurs an.',
      },
      {
        lead: 'Steuern & Zahlungsabwicklungsgebühren:',
        text: 'UpKlick erhebt keine versteckten Plattformaufschläge auf den im Checkout angezeigten Gesamtbetrag. Gutscheinrabatte werden direkt vor der Zahlung abgezogen. Etwaige Fremdwährungs-, Überweisungs- oder gesetzliche Steuergebühren Ihres Zahlungsdienstleisters werden beim Bezahlvorgang ausgewiesen.',
      },
    ],
    s3Title: 'Bedingungen der kostenlosen Testphase (14 Tage Gratis-Test)',
    s3Bullets: [
      {
        lead: 'Dauer & Berechtigung:',
        text: 'Neue Admin-Arbeitsbereiche erhalten eine kostenlose 14-tägige Testphase (1 Gratis-Testphase pro Organisation) mit sofortigem Zugriff auf alle 12 Plattform-Tools, White-Label-Einstellungen sowie KI- und E-Mail-Startguthaben.',
      },
      {
        lead: 'Keine Kredit- oder Debitkarte erforderlich:',
        text: 'Für die Registrierung und Aktivierung der 14-tägigen kostenlosen Testphase ist keine Kreditkarte, Debitkarte oder sonstige Zahlungsmethode erforderlich (heute $0 fällig).',
      },
      {
        lead: 'Keine automatische Abbuchung nach Testende:',
        text: 'Nach Ablauf der 14-tägigen Testphase erfolgt keinerlei automatische Belastung. Wenn Sie nicht aktiv selbst einen kostenpflichtigen Tarif auswählen und bezahlen, endet die Testphase automatisch und die Dashboard-Tools pausieren, bis Sie sich für ein Abonnement entscheiden.',
      },
      {
        lead: 'Nahtloses Upgrade jederzeit möglich:',
        text: 'Sie können während oder nach der Testphase jederzeit auf den Tarif für $99/Monat wechseln und behalten dabei Ihren Arbeitsbereich, Ihre Domain, Ihr Branding und alle Kundendaten.',
      },
    ],
    s4Title: 'Verlängerungsdatum, Abrechnungszyklus & Rechnungen',
    s4Bullets: [
      {
        lead: 'Unterstützte Abrechnungszyklen:',
        text: 'Der zentrale Super-Admin-Tarif wird monatlich abgerechnet ($99 USD/Monat). Sofern zusätzliche Plattformtarife veröffentlicht sind (monatlich, jährlich, feste Laufzeit oder Lifetime), wird der genaue Zyklus auf der Tarifkarte und im Checkout angezeigt.',
      },
      {
        lead: 'Genaue Berechnung des Verlängerungsdatums:',
        text: 'Ihr bezahlter Abrechnungszeitraum beginnt unmittelbar mit bestätigter Gateway- oder Wallet-Zahlung (bzw. nach Freigabe Ihres Überweisungsbelegs bei manueller Zahlung). Monatstarife enden am gleichen Kalendertag des Folgemonats (bzw. am letzten Tag kürzerer Monate), Jahrestarife nach 12 Monaten und 14-tägige Testphasen exakt 14 × 24 Stunden nach Aktivierung. Bei vorzeitiger Verlängerung eines aktiven Tarifs wird die neue Laufzeit nahtlos an das bestehende Periodenende angehängt.',
      },
      {
        lead: 'Funktionsweise der automatischen Verlängerung:',
        text: 'Kartenzahlungen über Stripe Checkout oder Paymob erfolgen als einzelne Checkout-Sitzung pro Abrechnungszeitraum (keine stillschweigende Kartenabbuchung). Eine automatische Verlängerung erfolgt ausschließlich dann, wenn Sie den Schalter „Auto-renew via Wallet“ im Dashboard aktiv einschalten und am Fälligkeitstag ausreichend Wallet-Guthaben verfügbar ist.',
      },
      {
        lead: 'Übersicht & PDF-Rechnungen im Dashboard:',
        text: 'Abonnementstatus, genaues Ablaufdatum, verbleibende Tage, Guthaben-Reset und offizielle PDF-Rechnungen (INV-YYYYMMDD-XXXXX) sind jederzeit unter Admin-Dashboard → Tarife & Abonnements → Mein Plattformabonnement (Reiter Übersicht & Rechnungen) einsehbar.',
      },
    ],
    s5Title: 'So kündigen Sie ein Abonnement',
    s5Intro:
      'Sie behalten jederzeit die volle Kontrolle über Ihr Abonnement und können zukünftige Verlängerungen ohne Kündigungsgebühren beenden:',
    s5Steps: [
      {
        lead: 'Schritt 1 — Abonnementverwaltung öffnen:',
        text: 'Melden Sie sich im Admin-Dashboard an, wählen Sie in der Seitenleiste „Plans & Subscriptions“ (Tarife & Abonnements) und öffnen Sie den Reiter „My platform subscription“ (oder Einstellungen → Abrechnung für Workspace-Abonnements).',
      },
      {
        lead: 'Schritt 2 — Automatische Verlängerung / offene Anfragen deaktivieren:',
        text: 'Schalten Sie „Auto-renew via Wallet“ jederzeit vor Ihrem nächsten Verlängerungsdatum auf AUS. Da Kartenzahlungen nicht automatisch abgebucht werden, entstehen keine weiteren Kosten, solange Sie keine manuelle Verlängerung auslösen. Ausstehende manuelle Überweisungsanfragen können Sie direkt im Reiter „My requests“ stornieren.',
      },
      {
        lead: 'Schritt 3 — Direkte Unterstützung durch den Support:',
        text: 'Alternativ können Sie sich jederzeit vor dem Verlängerungsdatum per E-Mail an support@upklick.net oder über unsere Kontaktseite wenden, um Unterstützung oder eine Kündigungsbestätigung zu erhalten.',
      },
    ],
    s5AfterTitle: 'Was passiert nach der Kündigung mit Zugang & Daten?',
    s5AfterBullets: [
      {
        lead: 'Voller Zugriff bis zum Ende des bezahlten Zeitraums:',
        text: 'Das Deaktivieren der Verlängerung stoppt künftige Abbuchungen sofort, während Ihr Konto bis zum Ablauf des bereits bezahlten Abrechnungszeitraums uneingeschränkt aktiv bleibt. Gemäß unserer Rückerstattungsrichtlinie sind bereits aktivierte digitale Abrechnungszeiträume nicht erstattungsfähig.',
      },
      {
        lead: 'Daten & verbleibendes Guthaben nach Ablauf:',
        text: 'Nach Ablauf des bezahlten Zeitraums ohne Verlängerung pausieren die Tools und ungenutztes Admin-Planguthaben wird sicher gesperrt (und bei einer späteren Verlängerung wieder freigeschaltet). Ihre Arbeitsbereichsdaten bleiben gespeichert, bis Sie verlängern oder über die Seite Datenlöschung eine Löschung beantragen.',
      },
    ],
    s6Title: 'Weiterführende Rechtstexte & Jetzt starten',
    s6Intro:
      'Lesen Sie ergänzend unsere rechtlichen Richtlinien und Vereinbarungen für vollständige Transparenz:',
    relatedLinks: {
      terms: 'Nutzungsbedingungen',
      refund: 'Rückerstattungs- & Kündigungsrichtlinie',
      privacy: 'Datenschutzerklärung',
      contact: 'Kontakt',
      deletion: 'Anleitung zur Datenlöschung',
    },
    ctaTitle: 'Bereit, UpKlick heute für $0 zu testen?',
    ctaSubtitle:
      'Starten Sie Ihre kostenlose 14-tägige Admin-Testphase auf der Startseite ohne Kreditkarte oder melden Sie sich an, um Ihr bestehendes Abonnement zu verwalten.',
    ctaStart: 'Jetzt starten',
    ctaLogin: 'Anmelden',
  },
};

function resolveLocale(language: string): SupportedLocale {
  const base = language.split('-')[0]?.toLowerCase();
  if (base === 'ar' || base === 'nl' || base === 'de') return base;
  return 'en';
}

function formatLivePlanCycle(plan: BillingPlan, copy: PricingLegalCopy, locale: SupportedLocale): string {
  if (plan.billingType === 'fixed' && plan.durationDays) {
    if (locale === 'ar') return `${plan.durationDays} يوماً`;
    if (locale === 'nl') return `${plan.durationDays} dagen`;
    if (locale === 'de') return `${plan.durationDays} Tage`;
    return `${plan.durationDays} days`;
  }
  return copy.billingCycleLabels[plan.billingType] ?? copy.billingCycleLabels.monthly;
}

export function PricingSubscriptionsSection({ language }: { language: string }) {
  const locale = resolveLocale(language);
  const isAr = locale === 'ar';
  const copy = PRICING_LEGAL_COPY[locale];
  const legal = getLegalCopy(language);

  // Dynamically read any active published Super Admin plans when viewable (e.g., signed-in Admin/Super Admin),
  // while always rendering the canonical $99/month Super Admin plan for public visitors without auth errors.
  const { data: livePlans } = usePlans(PLATFORM);
  const extraPublishedPlans = React.useMemo(
    () =>
      (livePlans || []).filter(
        plan =>
          plan &&
          plan.kind === 'plan' &&
          plan.visible &&
          plan.status === 'active' &&
          !(plan.price === 99 && (plan.currency || 'USD') === 'USD' && plan.billingType === 'monthly'),
      ),
    [livePlans],
  );

  return (
    <>
      <header className="uk-policy-heading">
        <span className="uk-pricing-eyebrow">{copy.badge}</span>
        <h1>{legal.labels[5] ?? copy.title}</h1>
        <p>{copy.subtitle}</p>
        <small>
          {copy.updatedLabel} {copy.updatedDate}
        </small>
      </header>

      <div className="uk-pricing-highlight-banner">
        <div className="uk-pricing-highlight-title">{copy.summaryTitle}</div>
        <div className="uk-pricing-highlight-body">{copy.summaryBody}</div>
        <div className="uk-pricing-pills">
          <span dir="ltr">{copy.pills.price}</span>
          <span>{copy.pills.currency}</span>
          <span>{copy.pills.trial}</span>
          <span>{copy.pills.noCard}</span>
          <span>{copy.pills.autoCharge}</span>
        </div>
      </div>

      <section className="uk-card">
        <h2>
          <span className="uk-step-num">01</span>
          {copy.s1Title}
        </h2>
        <div>
          <p style={{ marginTop: 0 }}>{copy.s1Body}</p>
          <ul>
            {copy.s1Bullets.map((item, idx) => (
              <li key={idx}>
                <strong>{item.lead}</strong> {item.text}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="uk-card">
        <h2>
          <span className="uk-step-num">02</span>
          {copy.s2Title}
        </h2>
        <div>
          <p style={{ marginTop: 0 }}>{copy.s2Intro}</p>

          <div className="uk-pricing-plan-box">
            <div className="uk-pricing-plan-head">
              <div>
                <span className="uk-pricing-plan-badge">{copy.flagshipBadge}</span>
                <h3>{copy.flagshipName}</h3>
                <p className="uk-pricing-plan-sub">{copy.flagshipSub}</p>
              </div>
              <div className="uk-pricing-plan-price">
                <strong dir="ltr">{copy.flagshipPrice}</strong>
                <span>{copy.flagshipPeriod}</span>
              </div>
            </div>
            <ul className="uk-pricing-feature-grid">
              {copy.flagshipFeatures.map((feat, idx) => (
                <li key={idx}>{feat}</li>
              ))}
            </ul>
          </div>

          {extraPublishedPlans.length > 0 && (
            <div className="uk-pricing-extra-plans">
              <h3 className="uk-pricing-subhead">{copy.additionalPlansTitle}</h3>
              <div className="uk-pricing-extra-grid">
                {extraPublishedPlans.map(plan => {
                  const title = (isAr ? plan.name?.ar : plan.name?.en) || plan.name?.en || plan.name?.ar || 'Plan';
                  const cycle = formatLivePlanCycle(plan, copy, locale);
                  const currency = plan.currency || 'USD';
                  const credits = plan.aiCredits ?? plan.credits ?? 0;
                  return (
                    <div key={plan.id} className="uk-pricing-extra-card">
                      <div className="uk-pricing-extra-top">
                        <strong>{title}</strong>
                        <span className="uk-pricing-extra-amount" dir="ltr">
                          {currency === 'USD' ? `$${plan.price}` : `${plan.price} ${currency}`} / {cycle}
                        </span>
                      </div>
                      {credits > 0 && (
                        <small>
                          {credits.toLocaleString('en-US')} {copy.creditsIncludedLabel}
                        </small>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <h3 className="uk-pricing-subhead">{copy.currencyTitle}</h3>
          <ul>
            {copy.currencyBullets.map((item, idx) => (
              <li key={idx}>
                <strong>{item.lead}</strong> {item.text}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="uk-card">
        <h2>
          <span className="uk-step-num">03</span>
          {copy.s3Title}
        </h2>
        <div>
          <ul>
            {copy.s3Bullets.map((item, idx) => (
              <li key={idx}>
                <strong>{item.lead}</strong> {item.text}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="uk-card">
        <h2>
          <span className="uk-step-num">04</span>
          {copy.s4Title}
        </h2>
        <div>
          <ul>
            {copy.s4Bullets.map((item, idx) => (
              <li key={idx}>
                <strong>{item.lead}</strong> {item.text}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="uk-card">
        <h2>
          <span className="uk-step-num">05</span>
          {copy.s5Title}
        </h2>
        <div>
          <p style={{ marginTop: 0 }}>{copy.s5Intro}</p>
          <ul>
            {copy.s5Steps.map((step, idx) => (
              <li key={idx}>
                <strong>{step.lead}</strong> {step.text}
              </li>
            ))}
          </ul>
          <h3 className="uk-pricing-subhead">{copy.s5AfterTitle}</h3>
          <ul>
            {copy.s5AfterBullets.map((item, idx) => (
              <li key={idx}>
                <strong>{item.lead}</strong> {item.text}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="uk-card">
        <h2>
          <span className="uk-step-num">06</span>
          {copy.s6Title}
        </h2>
        <div>
          <p style={{ marginTop: 0 }}>{copy.s6Intro}</p>
          <div className="uk-pricing-related-links">
            <Link to="/terms-of-service">{copy.relatedLinks.terms}</Link>
            <Link to="/refund-policy">{copy.relatedLinks.refund}</Link>
            <Link to="/privacy-policy">{copy.relatedLinks.privacy}</Link>
            <Link to="/contact-us">{copy.relatedLinks.contact}</Link>
            <Link to="/data-deletion">{copy.relatedLinks.deletion}</Link>
          </div>

          <div className="uk-pricing-cta-bar">
            <div className="uk-pricing-cta-copy">
              <strong>{copy.ctaTitle}</strong>
              <p>{copy.ctaSubtitle}</p>
              <small>
                <a href={`mailto:${UPKLICK_CONTACT_INFO.emailPrimary}`} dir="ltr">
                  {UPKLICK_CONTACT_INFO.emailPrimary}
                </a>{' '}
                ·{' '}
                <a href={UPKLICK_CONTACT_INFO.phoneHref} dir="ltr">
                  {UPKLICK_CONTACT_INFO.phoneDisplay}
                </a>
              </small>
            </div>
            <div className="uk-pricing-cta-actions">
              <Link to="/" className="uk-pricing-btn-primary">
                {copy.ctaStart}
              </Link>
              <Link to="/login" className="uk-pricing-btn-secondary">
                {copy.ctaLogin}
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
