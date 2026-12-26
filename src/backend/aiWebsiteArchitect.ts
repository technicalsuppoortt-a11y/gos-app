import { gosApi } from './gosApi';
import {
  generateBuilderDraft,
  verifyAvailableAICredits,
  type FunnelArchitectDraft,
} from './aiBuilders';
import {
  synthesizeTailoredDraft,
  type AIFunnelGenerationPhase,
  type AIFunnelGoal,
  type AIFunnelTone,
} from './aiFunnelArchitect';
import { toWesternDigits, type CurrencyCode } from '../utils/currency';
import type { BuilderDocument, BuilderPage, BuilderSection } from '../pages/BuilderWorkspace';
import type { Asset } from '../pages/asset-model';

const AI_OUTPUT_LANGUAGE: Record<string, string> = {
  ar: 'natural, persuasive modern business Arabic (NOT literal machine translation)',
  nl: 'natural, persuasive Dutch (Nederlands) for the Netherlands, written by a native copywriter (NOT literal machine translation). Use one consistent form of address throughout',
  de: 'natural, persuasive German (Deutsch), written by a native copywriter (NOT literal machine translation)',
};

export type AIWebsiteGoal =
  | 'Generate leads'
  | 'Sell products'
  | 'Book appointments'
  | 'Build brand awareness';

export type AIWebsiteStructure = 'multipage' | 'landing';

export interface AIWebsiteBrief {
  websiteName?: string;
  businessName: string;
  niche: string;
  audience: string;
  servicesOrOffer: string;
  goal: AIWebsiteGoal;
  structure: AIWebsiteStructure;
  language: 'en' | 'ar' | 'nl' | 'de';
  tone: AIFunnelTone;
  accentColor: string;
  surfaceTint: string;
  domain?: string;
  currency?: CurrencyCode;
}

const WEBSITE_HERO_IMAGES: { match: RegExp; url: string }[] = [
  {
    match: /laser|hair removal|ipl|dermatolog|aesthetic clinic|skin clinic|laser clinic|عيادة ليزر|عيادة جلدية|عيادة تجميل|ليزر|إزالة الشعر|ازالة الشعر|جلدية/i,
    url: 'https://images.unsplash.com/photo-1519494026892-80bbd2d6fd0d?auto=format&fit=crop&w=1400&q=80',
  },
  {
    match: /skincare|skin care|beauty|salon|spa|cosmetic|hair|facial|تجميل|صالون|بشرة|عناية بالبشرة/i,
    url: 'https://images.unsplash.com/photo-1570172619644-dfd03ed5d881?auto=format&fit=crop&w=1400&q=80',
  },
  {
    match: /dental|dentist|orthodont|teeth|أسنان|اسنان|تقويم الأسنان/i,
    url: 'https://images.unsplash.com/photo-1629909613654-28e377c37b09?auto=format&fit=crop&w=1400&q=80',
  },
  {
    match: /fitness|gym|workout|athlet|personal train|fitness coach|wellness|yoga|pilates|nutrition|weight|strength|sport|رياض|لياق|نادي|تغذية|صحة|مدرب رياضي/i,
    url: 'https://images.unsplash.com/photo-1571019614242-c5c5dee9f50b?auto=format&fit=crop&w=1400&q=80',
  },
  {
    match: /clinic|medical|doctor|hospital|therap|physio|عياد|طب|مستشفى|علاج/i,
    url: 'https://images.unsplash.com/photo-1519494026892-80bbd2d6fd0d?auto=format&fit=crop&w=1400&q=80',
  },
  {
    match: /real estate|property|interior|architecture|decor|home|villa|عقار|ديكور|تصميم داخلي|معمار|منازل/i,
    url: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1400&q=80',
  },
  {
    match: /course|academy|education|school|learn|masterclass|tutor|training|كورس|أكاديمي|تعليم|دورة|معهد/i,
    url: 'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?auto=format&fit=crop&w=1400&q=80',
  },
  {
    match: /restaurant|cafe|coffee|food|bakery|kitchen|chef|catering|مطعم|كافيه|قهوة|طعام|مخبز/i,
    url: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1400&q=80',
  },
  {
    match: /ecommerce|e-commerce|store|shop|retail|fashion|boutique|product|متجر|تجارة|أزياء|تسوق|منتج/i,
    url: 'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?auto=format&fit=crop&w=1400&q=80',
  },
  {
    match: /law|legal|attorney|finance|accounting|tax|insurance|invest|محام|قانون|مالي|محاسب|تأمين|استثمار/i,
    url: 'https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?auto=format&fit=crop&w=1400&q=80',
  },
  {
    match: /construct|contractor|builder|renovat|roof|plumb|مقاول|بناء|تشطيب|إنشاء/i,
    url: 'https://images.unsplash.com/photo-1504307651254-35680f356dfd?auto=format&fit=crop&w=1400&q=80',
  },
  {
    match: /saas|software|tech|ai|digital|marketing|agency|consult|برمج|تقني|تسويق|وكال|استشار/i,
    url: 'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=1400&q=80',
  },
];

const DEFAULT_WEBSITE_HERO =
  'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=1400&q=80';

export function pickWebsiteImage(niche: string, offer = '', name = ''): string {
  for (const context of [niche, offer, name]) {
    const match = WEBSITE_HERO_IMAGES.find(item => item.match.test(context));
    if (match) return match.url;
  }
  return DEFAULT_WEBSITE_HERO;
}

function w(text: unknown, fallback = ''): string {
  if (typeof text !== 'string' || !text.trim()) return toWesternDigits(fallback);
  return toWesternDigits(text.trim());
}

function extractJsonObject(raw: string): Partial<FunnelArchitectDraft> | null {
  if (!raw) return null;
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : raw;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace < 0 || lastBrace <= firstBrace) return null;
  try {
    const parsed = JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
    return parsed && typeof parsed === 'object' ? (parsed as Partial<FunnelArchitectDraft>) : null;
  } catch {
    return null;
  }
}

function makeSection(
  type: BuilderSection['type'],
  title: string,
  body: string,
  content: Record<string, string> = {},
  styles: Partial<BuilderSection['styles']> = {},
  children?: BuilderSection[][],
): BuilderSection {
  return {
    id: crypto.randomUUID(),
    type,
    content: {
      title,
      body,
      ...content,
    },
    styles: {
      backgroundColor: '#ffffff',
      padding: '32',
      textAlign: 'Left',
      typography: 'Default',
      customCss: '',
      visibility: 'All devices',
      animation: 'None',
      ...styles,
    },
    ...(children ? { children } : {}),
  };
}

function mapWebsiteGoalToArchitectGoal(goal: AIWebsiteGoal): AIFunnelGoal {
  if (goal === 'Sell products') return 'sale';
  if (goal === 'Book appointments') return 'booking';
  return 'audience';
}

function mergeWebsiteDraft(
  base: FunnelArchitectDraft,
  partial: Partial<FunnelArchitectDraft> | null,
): FunnelArchitectDraft {
  if (!partial) return base;
  const benefits =
    Array.isArray(partial.benefits) && partial.benefits.length >= 2
      ? partial.benefits
          .filter(b => b && typeof b.title === 'string' && b.title.trim())
          .slice(0, 3)
          .map((b, idx) => ({
            title: w(b.title, base.benefits[idx]?.title || ''),
            description: w(b.description, base.benefits[idx]?.description || base.subheadline),
          }))
      : base.benefits;

  const testimonials =
    Array.isArray(partial.testimonials)
      ? partial.testimonials
          .filter(t => t && typeof t.quote === 'string' && t.quote.trim() && typeof t.author === 'string' && t.author.trim())
          .slice(0, 3)
          .map(t => ({
            author: w(t.author),
            role: w(t.role, ''),
            quote: w(t.quote),
          }))
      : [];

  const faq =
    Array.isArray(partial.faq) && partial.faq.length >= 2
      ? partial.faq
          .filter(q => q && typeof q.question === 'string' && q.question.trim())
          .slice(0, 4)
          .map((q, idx) => ({
            question: w(q.question, base.faq[idx]?.question || ''),
            answer: w(q.answer, base.faq[idx]?.answer || ''),
          }))
      : base.faq;

  const formFields =
    Array.isArray(partial.formFields) && partial.formFields.length >= 2
      ? partial.formFields
          .filter(f => f && typeof f.label === 'string' && f.label.trim())
          .slice(0, 5)
          .map(f => ({
            label: w(f.label),
            type: (['text', 'email', 'tel', 'textarea', 'select'].includes(f.type)
              ? f.type
              : 'text') as FunnelArchitectDraft['formFields'][number]['type'],
            required: typeof f.required === 'boolean' ? f.required : true,
            placeholder: w(f.placeholder),
          }))
      : base.formFields;

  return {
    ...base,
    headline: w(partial.headline, base.headline),
    subheadline: w(partial.subheadline, base.subheadline),
    cta: w(partial.cta, base.cta),
    benefits: benefits.length >= 3 ? benefits : [...benefits, ...base.benefits].slice(0, 3),
    testimonials,
    faq,
    formTitle: w(partial.formTitle, base.formTitle),
    formSubheadline: w(partial.formSubheadline, base.formSubheadline),
    formCta: w(partial.formCta, base.formCta),
    formFields,
    orderHeadline: w(partial.orderHeadline, base.orderHeadline),
    orderSummary: w(partial.orderSummary, base.orderSummary),
    thankYouHeadline: w(partial.thankYouHeadline, base.thankYouHeadline),
    thankYouBody: w(partial.thankYouBody, base.thankYouBody),
    nextActionCta: w(partial.nextActionCta, base.nextActionCta),
  };
}

export function buildAIWebsiteAsset(
  brief: AIWebsiteBrief,
  draft: FunnelArchitectDraft,
): Asset {
  const ar = brief.language === 'ar';
  const align = ar ? 'Right' : 'Left';
  const accent = brief.accentColor || '#7C3AED';
  const surfaceTint = brief.surfaceTint || '#f8fafc';
  const heroImg = pickWebsiteImage(brief.niche, brief.servicesOrOffer, brief.businessName);
  const siteTitle = w(brief.websiteName?.trim() || brief.businessName.trim());

  const customFieldsPayload = draft.formFields.map((f, idx) => ({
    id: `web_field_${idx + 1}`,
    label: f.label,
    type: f.type,
    required: f.required,
    placeholder: f.placeholder,
    options: [],
  }));

  const makeBenefitColumns = () =>
    draft.benefits.slice(0, 3).map((item, idx) => [
      makeSection(
        'Heading',
        `0${idx + 1}. ${item.title}`,
        '',
        { headingTag: 'H3' },
        { padding: '14', textAlign: align, backgroundColor: '#ffffff' },
      ),
      makeSection(
        'Paragraph',
        '',
        item.description,
        {},
        { padding: '14', textAlign: align, backgroundColor: '#ffffff' },
      ),
    ]);

  const makeTestimonials = () =>
    makeSection(
      'Testimonials',
      ar ? 'ماذا يقول عملاؤنا' : 'What Our Clients Say',
      ar
        ? `قصص نجاح حقيقية من عملاء وثقوا بـ ${w(brief.businessName)}.`
        : `Real outcomes from clients working with ${w(brief.businessName)}.`,
      {
        testimonials: JSON.stringify(
          draft.testimonials.map(t => ({
            id: crypto.randomUUID(),
            author: t.author,
            role: t.role,
            quote: t.quote,
            rating: 5,
            avatar: '',
          })),
        ),
      },
      { backgroundColor: '#ffffff', padding: '40', textAlign: align },
    );

  const makeFaq = () =>
    makeSection(
      'FAQ',
      ar ? 'الأسئلة الشائعة' : 'Frequently Asked Questions',
      ar
        ? 'كل ما تحتاج معرفته قبل البدء معنا.'
        : 'Everything you need to know before working with us.',
      {
        questions: JSON.stringify(
          draft.faq.map(q => ({
            id: crypto.randomUUID(),
            question: q.question,
            answer: q.answer,
          })),
        ),
      },
      { backgroundColor: surfaceTint, padding: '40', textAlign: align },
    );

  const makeContactFormSection = () =>
    makeSection(
      'Form',
      draft.formTitle,
      draft.formSubheadline,
      {
        fields: JSON.stringify(['Name', 'Email', 'Phone', 'Message']),
        customFields: JSON.stringify(customFieldsPayload),
        button: draft.formCta,
        successMessage: draft.thankYouHeadline,
      },
      { backgroundColor: '#ffffff', padding: '40', textAlign: align },
    );

  const homeContactSection = makeContactFormSection();
  const servicesPageId = crypto.randomUUID();
  const aboutPageId = crypto.randomUUID();
  const contactPageId = crypto.randomUUID();

  const homePrimaryDestType =
    brief.structure === 'multipage' ? 'Next Step' : 'Scroll to Section';
  const homePrimaryDest =
    brief.structure === 'multipage' ? contactPageId : homeContactSection.id;

  const homePage: BuilderPage = {
    id: crypto.randomUUID(),
    name: ar ? 'الرئيسية' : 'Home',
    path: '/',
    status: 'Draft',
    isFunnelStep: false,
    showHeader: true,
    header: 'Modern website header',
    showFooter: true,
    footer: 'Modern website footer',
    headline: draft.headline,
    subheadline: draft.subheadline,
    cta: draft.cta,
    featuredImage: heroImg,
    seoTitle: `${siteTitle} — ${w(brief.niche)}`,
    seoDescription: draft.subheadline,
    backgroundColor: surfaceTint,
    sections: [
      makeSection(
        'Hero',
        draft.headline,
        draft.subheadline,
        {
          button: draft.cta,
          src: heroImg,
          image: heroImg,
          destinationType: homePrimaryDestType,
          destination: homePrimaryDest,
        },
        {
          backgroundColor: '#0f172a',
          customCss: 'color:#ffffff;',
          padding: '52',
          textAlign: align,
        },
      ),
      makeSection(
        'Stats',
        '',
        '',
        {
          items: ar
            ? '98% نسبة رضا العملاء · 24/7 دعم ومتابعة احترافية · 4.9/5 متوسط تقييم الخدمة · 100% حلول مخصصة لأهدافك'
            : '98% Client Satisfaction · 24/7 Dedicated Support · 4.9/5 Verified Client Rating · 100% Tailored Execution',
        },
        { backgroundColor: '#ffffff', padding: '26', textAlign: 'Center' },
      ),
      makeSection(
        'Columns',
        ar ? `خدمات وحلول ${w(brief.businessName)}` : `How ${w(brief.businessName)} Helps You Grow`,
        w(brief.servicesOrOffer),
        { columnLayout: '3 Col (33/33/33)', gap: '20' },
        { backgroundColor: surfaceTint, padding: '40', textAlign: align },
        makeBenefitColumns(),
      ),
      ...(draft.testimonials.length ? [makeTestimonials()] : []),
      makeFaq(),
      homeContactSection,
    ],
  };

  const pages: BuilderPage[] = [homePage];

  if (brief.structure === 'multipage') {
    const servicesPage: BuilderPage = {
      id: servicesPageId,
      name: ar ? 'الخدمات' : 'Services',
      path: '/services',
      status: 'Draft',
      isFunnelStep: false,
      showHeader: true,
      header: 'Modern website header',
      showFooter: true,
      footer: 'Modern website footer',
      headline: ar
        ? `خدماتنا المتخصصة في ${w(brief.niche)}`
        : `Our ${w(brief.niche)} Services & Solutions`,
      subheadline: w(brief.servicesOrOffer || draft.subheadline),
      cta: draft.cta,
      featuredImage: heroImg,
      seoTitle: `${ar ? 'الخدمات' : 'Services'} | ${siteTitle}`,
      seoDescription: w(brief.servicesOrOffer || draft.subheadline),
      backgroundColor: surfaceTint,
      sections: [
        makeSection(
          'Hero',
          ar
            ? `حلول مصممة خصيصاً لـ ${w(brief.audience)}`
            : `Tailored ${w(brief.niche)} Built for ${w(brief.audience)}`,
          w(brief.servicesOrOffer || draft.subheadline),
          {
            button: draft.cta,
            image: heroImg,
            destinationType: 'Next Step',
            destination: contactPageId,
          },
          {
            backgroundColor: '#1e1b4b',
            customCss: 'color:#ffffff;',
            padding: '46',
            textAlign: align,
          },
        ),
        makeSection(
          'Columns',
          ar ? 'الركائز الأساسية لخدماتنا' : 'Core Service Pillars',
          '',
          { columnLayout: '3 Col (33/33/33)', gap: '20' },
          { backgroundColor: '#ffffff', padding: '40', textAlign: align },
          makeBenefitColumns(),
        ),
        makeFaq(),
      ],
    };

    const aboutValuesCols: BuilderSection[][] = (
      ar
        ? [
            {
              title: 'الجودة والاحترافية',
              desc: `نلتزم في ${w(brief.businessName)} بأعلى معايير الدقة والتنفيذ في كل مشروع.`,
            },
            {
              title: 'شراكة حقيقية مع العميل',
              desc: `نضع أهداف (${w(brief.audience)}) في صميم كل خطة عمل نقدمها.`,
            },
            {
              title: 'نتائج قابلة للقياس',
              desc: 'نركز على الأثر الفعلي والعائد الملموس بدلاً من الوعود العامة.',
            },
          ]
        : [
            {
              title: 'Uncompromising Quality',
              desc: `${w(brief.businessName)} delivers precision, clarity, and dependable execution across every engagement.`,
            },
            {
              title: 'Client-First Partnership',
              desc: `Every roadmap is built around the real-world priorities of ${w(brief.audience)}.`,
            },
            {
              title: 'Measurable Outcomes',
              desc: 'We focus on clear milestones, transparent communication, and lasting ROI.',
            },
          ]
    ).map(val => [
      makeSection(
        'Heading',
        val.title,
        '',
        { headingTag: 'H3' },
        { padding: '14', textAlign: align, backgroundColor: '#ffffff' },
      ),
      makeSection(
        'Paragraph',
        '',
        val.desc,
        {},
        { padding: '14', textAlign: align, backgroundColor: '#ffffff' },
      ),
    ]);

    const aboutPage: BuilderPage = {
      id: aboutPageId,
      name: ar ? 'من نحن' : 'About',
      path: '/about',
      status: 'Draft',
      isFunnelStep: false,
      showHeader: true,
      header: 'Modern website header',
      showFooter: true,
      footer: 'Modern website footer',
      headline: ar ? `عن ${w(brief.businessName)}` : `About ${w(brief.businessName)}`,
      subheadline: draft.subheadline,
      cta: draft.cta,
      featuredImage: heroImg,
      seoTitle: `${ar ? 'من نحن' : 'About'} | ${siteTitle}`,
      seoDescription: draft.subheadline,
      backgroundColor: surfaceTint,
      sections: [
        makeSection(
          'Hero',
          ar
            ? `رسالتنا في ${w(brief.businessName)}: تمكين عملائنا بنتائج استثنائية`
            : `About ${w(brief.businessName)} — Dedicated Excellence in ${w(brief.niche)}`,
          draft.subheadline,
          {
            button: draft.cta,
            destinationType: 'Next Step',
            destination: contactPageId,
          },
          {
            backgroundColor: '#0f172a',
            customCss: 'color:#ffffff;',
            padding: '44',
            textAlign: align,
          },
        ),
        makeSection(
          'Columns',
          ar ? 'قيمنا ومنهجيتنا في العمل' : 'Our Principles & Approach',
          '',
          { columnLayout: '3 Col (33/33/33)', gap: '20' },
          { backgroundColor: surfaceTint, padding: '40', textAlign: align },
          aboutValuesCols,
        ),
        ...(draft.testimonials.length ? [makeTestimonials()] : []),
      ],
    };

    const contactPage: BuilderPage = {
      id: contactPageId,
      name: ar ? 'تواصل معنا' : 'Contact',
      path: '/contact',
      status: 'Draft',
      isFunnelStep: false,
      showHeader: true,
      header: 'Modern website header',
      showFooter: true,
      footer: 'Modern website footer',
      headline: draft.formTitle,
      subheadline: draft.formSubheadline,
      cta: draft.formCta,
      featuredImage: heroImg,
      seoTitle: `${ar ? 'تواصل معنا' : 'Contact'} | ${siteTitle}`,
      seoDescription: draft.formSubheadline,
      backgroundColor: surfaceTint,
      sections: [
        makeSection(
          'Hero',
          ar ? `تواصل مع فريق ${w(brief.businessName)}` : `Get in Touch with ${w(brief.businessName)}`,
          draft.formSubheadline,
          {
            button: draft.formCta,
          },
          {
            backgroundColor: '#0f172a',
            customCss: 'color:#ffffff;',
            padding: '42',
            textAlign: align,
          },
        ),
        makeContactFormSection(),
      ],
    };

    pages.push(servicesPage, aboutPage, contactPage);
  }

  const document: BuilderDocument = {
    pages,
    steps: [],
    funnel: {
      name: siteTitle,
      goal: brief.goal,
      currency: brief.currency || 'USD',
      audience: w(brief.audience),
      offer: w(brief.servicesOrOffer || `${brief.businessName} · ${brief.niche}`),
      events: ['PageView', 'Lead'],
      status: 'Draft',
      pagesFlow: pages.map(p => p.id),
    },
    theme: {
      color: accent,
      font: ar ? 'Cairo' : 'Manrope',
      corners: 'Rounded',
    },
    language: brief.language,
  };

  return {
    id: crypto.randomUUID(),
    kind: 'website',
    name: siteTitle,
    domain: brief.domain || '',
    currency: brief.currency || 'USD',
    image: heroImg,
    updated: new Date().toISOString(),
    description: draft.subheadline,
    settings: {
      seo: siteTitle,
      navigation: pages.map(p => p.name).join(', '),
      color: accent,
    },
    document,
  };
}

export async function generateAIWebsiteAsset(
  brief: AIWebsiteBrief,
  onPhase?: (phase: AIFunnelGenerationPhase) => void,
): Promise<Asset> {
  onPhase?.('analyzing');

  const baseSynthesized = synthesizeTailoredDraft({
    funnelName: brief.websiteName || brief.businessName,
    businessName: brief.businessName,
    niche: brief.niche,
    goal: mapWebsiteGoalToArchitectGoal(brief.goal),
    audienceAndPainPoints: brief.audience,
    offer: brief.servicesOrOffer || `${brief.businessName} — ${brief.niche}`,
    currency: brief.currency || 'USD',
    language: brief.language,
    tone: brief.tone,
    accentColor: brief.accentColor,
    domain: brief.domain,
  });

  onPhase?.('generating');

  const isDemo =
    typeof window !== 'undefined' &&
    (window.sessionStorage?.getItem('gos.demo-account.active') === '1' ||
      new URLSearchParams(window.location.search).has('account-demo'));

  let aiPartial: Partial<FunnelArchitectDraft> | null = null;

  const structuredPrompt = [
    `You are an elite B2B & Brand Website Conversion Architect.`,
    `Generate rich, professional website copy strictly as a raw JSON object (no markdown commentary) in ${
      AI_OUTPUT_LANGUAGE[brief.language] ?? 'crisp, authoritative, conversion-focused English'
    }. Every text value, including navigation, buttons, form labels and the contact section, must be in that language.`,
    `IMPORTANT: Render ALL numbers and percentages using standard Western digits (0-9).`,
    `Business Name: ${brief.businessName}`,
    `Industry / Niche: ${brief.niche}`,
    `Target Audience: ${brief.audience}`,
    `Core Services / Value Proposition: ${brief.servicesOrOffer || brief.niche}`,
    `Primary Website Goal: ${brief.goal}`,
    `Website Structure: ${brief.structure === 'multipage' ? 'Multi-page website (Home, Services, About, Contact)' : 'Single-page conversion landing website'}`,
    `Tone of Voice: ${brief.tone}`,
    `Required JSON keys: headline, subheadline, cta, benefits (array of 3 {title, description}), testimonials (EMPTY array [] unless the brief explicitly supplies real quotes — NEVER invent fake customer names, ratings, or statistics), formTitle, formSubheadline, formCta, formFields (array of 3-4 {label, type, required, placeholder}), faq (array of 3 {question, answer}), orderHeadline, orderSummary, thankYouHeadline, thankYouBody, nextActionCta.`,
  ].join('\n');

  if (!isDemo) {
    await verifyAvailableAICredits('website');

    const rethrowIfBlocked = (err: unknown) => {
      const code = String((err as { code?: string })?.code || '');
      const msg = String(err instanceof Error ? err.message : err ?? '');
      if (
        code.includes('resource-exhausted') ||
        code.includes('permission-denied') ||
        code.includes('unauthenticated') ||
        /insufficient|not enough|exhausted|permission|غير كاف|نفد رصيد|صلاحية|onvoldoende|tegoed|guthaben|berechtigung/i.test(
          msg,
        )
      ) {
        throw err;
      }
    };

    try {
      const cloudDraft = await generateBuilderDraft('funnel_architect', structuredPrompt);
      if (cloudDraft) {
        aiPartial = cloudDraft;
      }
    } catch (err) {
      rethrowIfBlocked(err);
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 20000);
        try {
          const copilotRes = await gosApi.copilot(
            {
              text: structuredPrompt,
              thinkingLevel: 'medium',
              uiLanguage: brief.language,
              isNewConversation: true,
            },
            controller.signal,
          );
          if (copilotRes?.text) {
            aiPartial = extractJsonObject(copilotRes.text);
          }
        } finally {
          clearTimeout(timeout);
        }
      } catch (fallbackErr) {
        rethrowIfBlocked(fallbackErr);
      }
    }
  }

  onPhase?.('assembling');
  const finalDraft = mergeWebsiteDraft(baseSynthesized, aiPartial);
  return buildAIWebsiteAsset(brief, finalDraft);
}
