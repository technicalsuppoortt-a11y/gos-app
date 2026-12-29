import { randomUUID } from 'node:crypto';
import { HttpsError } from 'firebase-functions/v2/https';
import { executeUsage, toHttpsError } from './billing-service.js';
import { chargeAction } from './gos-metering.js';
import { recordAIUsage } from './ai-usage.js';
import { writingModel } from './openai-model.js';

const pageSchema = {
  headline: 'string', description: 'string', cta: 'string',
  benefits: ['string'], faq: [{ question: 'string', answer: 'string' }],
};
const builders = {
  website: { action: 'website_ai_generate', permission: 'funnels', tool: 'funnel-builder', schema: pageSchema, instruction: 'Write a landing page headline, short description, call to action, exactly three benefit headings, and up to four FAQ entries.' },
  funnel: { action: 'funnel_ai_generate', permission: 'funnels', tool: 'funnel-builder', schema: { ...pageSchema, nextStep: 'string', confirmation: 'string' }, instruction: 'Draft a conversion funnel with an opening headline, short description, call to action, exactly three benefit headings, up to four FAQ entries, next-step copy, and a confirmation message.' },
  funnel_architect: {
    action: 'funnel_ai_generate',
    permission: 'funnels',
    tool: 'funnel-builder',
    schema: {
      headline: 'string',
      subheadline: 'string',
      cta: 'string',
      benefits: [{ title: 'string', description: 'string' }],
      testimonials: [{ author: 'string', role: 'string', quote: 'string' }],
      formTitle: 'string',
      formSubheadline: 'string',
      formCta: 'string',
      formFields: [{ label: 'string', type: { enum: ['text', 'email', 'tel', 'textarea', 'select'] }, required: 'boolean', placeholder: 'string' }],
      faq: [{ question: 'string', answer: 'string' }],
      orderHeadline: 'string',
      orderSummary: 'string',
      thankYouHeadline: 'string',
      thankYouBody: 'string',
      nextActionCta: 'string',
    },
    instruction: 'Architect a high-converting multi-step marketing funnel tailored to the business brief, goal, target audience pain points, offer, output language, and tone of voice. Return standard Western digits (0-9) for all numbers, prices, and percentages. Include 3 concrete benefit pillars, 2 to 5 relevant form fields, up to 4 FAQs, checkout/booking step copy, and thank-you confirmation copy. Return testimonials as an EMPTY array [] unless the user brief explicitly provides real customer quotes.',
  },
  form: { action: 'form_ai_generate', permission: 'forms', tool: 'funnel-builder', schema: {
    name: 'string', description: 'string', submitLabel: 'string', thankYouMessage: 'string', fields: [{ label: 'string', type: { enum: ['text', 'email', 'tel', 'number', 'textarea', 'select', 'radio', 'checkbox'] }, required: 'boolean', placeholder: 'string', options: ['string'] }],
  }, instruction: 'Design an editable form with 2 to 12 fields, using choices for dropdown and radio fields and empty choices for other fields. Ask only for data needed for the stated purpose. Provide submitLabel and thankYouMessage in the EXACT same language as the form.' },
  booking: { action: 'booking_ai_setup', permission: 'booking', tool: 'booking-engine', schema: { name: 'string', description: 'string', duration: 'integer' },
    instruction: 'Draft a booking page title, concise description, and suggested appointment duration in minutes from 5 to 480. Never claim a booking exists or promise dates or availability.' },
};

function schema(shape) {
  if (typeof shape === 'string') return { type: shape };
  if (Array.isArray(shape)) return { type: 'array', items: schema(shape[0]) };
  if (shape.enum) return { type: 'string', enum: shape.enum };
  return { type: 'object', properties: Object.fromEntries(Object.entries(shape).map(([name, child]) => [name, schema(child)])), required: Object.keys(shape), additionalProperties: false };
}

function boundedOutput(value, spec) {
  if (spec.enum) return spec.enum.includes(value);
  if (spec.type === 'string') return typeof value === 'string' && value.length <= 2000;
  if (spec.type === 'boolean') return typeof value === 'boolean';
  if (spec.type === 'integer') return Number.isInteger(value) && value >= 5 && value <= 480;
  if (spec.type === 'array') return Array.isArray(value) && value.length <= 16 && value.every(item => boundedOutput(item, spec.items));
  return value && typeof value === 'object' && spec.required.every(key => boundedOutput(value[key], spec.properties[key]));
}

function isArabicText(text) {
  return /[\u0600-\u06FF]/.test(String(text || ''));
}

/** Output language a builder brief asks for: explicit "Dutch/Nederlands/German" wins, then Arabic script, then NL/DE keywords. */
function briefLanguage(text) {
  const value = String(text || '');
  if (/\b(Dutch|Nederlands)\b|"language"\s*:\s*"nl"/i.test(value)) return 'nl';
  if (/\b(German|Deutsch)\b|"language"\s*:\s*"de"/i.test(value)) return 'de';
  if (isArabicText(value)) return 'ar';
  if (/\b(formulier|aanvraag|bedankt|verzenden|afspraak|gegevens|uw)\b/i.test(value)) return 'nl';
  if (/\b(formular|anfrage|danke|absenden|termin|ihre)\b/i.test(value)) return 'de';
  return 'en';
}

function parseBriefDetails(rawBrief) {
  const clean = String(rawBrief || '').trim();
  try {
    const parsed = JSON.parse(clean);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return {
        businessName: String(parsed.businessName || parsed.name || '').trim(),
        businessType: String(parsed.businessType || parsed.niche || '').trim(),
        audience: String(parsed.audience || '').trim(),
        goal: String(parsed.goal || '').trim(),
        raw: clean,
        arabic: isArabicText(clean),
      };
    }
  } catch {
    /* Plain-text brief */
  }
  const bizMatch = clean.match(/Business\s*\/?\s*Product\s*Name:\s*(.+)/i);
  const nicheMatch = clean.match(/Niche\s*\/?\s*Industry:\s*(.+)/i);
  const audMatch = clean.match(/Target\s*Audience[^:]*:\s*(.+)/i);
  const goalMatch = clean.match(/Funnel\s*Goal:\s*(.+)/i);
  const wantsArabic = /modern business Arabic|outputLanguage["':\s]+ar/i.test(clean) || isArabicText(clean);
  return {
    businessName: (bizMatch?.[1] || clean.split(/[.\n]/)[0] || '').trim().slice(0, 80),
    businessType: (nicheMatch?.[1] || '').trim().slice(0, 100),
    audience: (audMatch?.[1] || '').trim().slice(0, 140),
    goal: (goalMatch?.[1] || '').trim().slice(0, 80),
    raw: clean,
    arabic: wantsArabic,
  };
}

function fallbackDraftForKind(kind, rawBrief) {
  const info = parseBriefDetails(rawBrief);
  const ar = info.arabic;
  const biz = info.businessName || (ar ? 'مشروعك الاحترافي' : 'Your Business');
  const niche = info.businessType || (ar ? 'الخدمات الرقمية وحلول الأعمال' : 'Modern Business Solutions');
  const aud = info.audience || (ar ? 'العملاء الباحثين عن نتائج سريعة وموثوقة' : 'Clients looking for reliable, measurable outcomes');
  const isBookingGoal = /book|consult|appointment|حجز|استشار|موعد/i.test(`${info.goal} ${info.raw}`);
  const isSalesGoal = /sell|sale|product|order|shop|course|بيع|منتج|طلب|دورة/i.test(`${info.goal} ${info.raw}`);

  if (kind === 'booking') {
    return {
      name: ar ? `جلسة استشارية مع ${biz}` : `${biz} Strategy Session`,
      description: ar
        ? `احجز جلستك المخصصة مع فريق ${biz} لمناقشة احتياجاتك في ${niche} ووضع خطة عمل واضحة.`
        : `Schedule a focused consultation with ${biz} to review your goals in ${niche} and outline practical next steps.`,
      duration: 30,
    };
  }

  if (kind === 'form') {
    const lang = briefLanguage(info.raw);
    const raw = info.raw.toLowerCase();
    const wantsBudget = /budget|price|quote|estimate|ميزانية|سعر|عرض سعر|prijs|offerte/i.test(info.raw);
    const wantsDate = /date|appointment|book|schedule|موعد|تاريخ|حجز|afspraak|termin/i.test(info.raw);
    const fields = lang === 'ar'
      ? [
          { label: 'الاسم الكامل', type: 'text', required: true, placeholder: 'أدخل اسمك الكامل', options: [] },
          { label: 'البريد الإلكتروني', type: 'email', required: true, placeholder: 'name@example.com', options: [] },
          { label: 'رقم الهاتف / واتساب', type: 'tel', required: true, placeholder: '+20 100 000 0000', options: [] },
          ...(wantsBudget
            ? [{ label: 'الميزانية المتوقعة', type: 'select', required: false, placeholder: 'اختر النطاق المناسب', options: ['أقل من 1,000$', '1,000$ - 5,000$', 'أكثر من 5,000$'] }]
            : [{ label: 'نوع الخدمة المطلوبة', type: 'select', required: false, placeholder: 'اختر الخيار الأنسب', options: ['استفسار عام', 'عرض سعر مخصص', 'حجز استشارة'] }]),
          ...(wantsDate
            ? [{ label: 'الوقت المفضل للتواصل', type: 'radio', required: false, placeholder: '', options: ['صباحاً (9 ص - 12 م)', 'مساءً (1 م - 6 م)'] }]
            : []),
          { label: 'تفاصيل إضافية أو ملاحظات', type: 'textarea', required: false, placeholder: 'اشرح احتياجك باختصار لنخدمك بشكل أفضل...', options: [] },
        ]
      : lang === 'nl'
        ? [
            { label: 'Volledige naam', type: 'text', required: true, placeholder: 'Vul uw volledige naam in', options: [] },
            { label: 'E-mailadres', type: 'email', required: true, placeholder: 'naam@bedrijf.nl', options: [] },
            { label: 'Telefoon / WhatsApp', type: 'tel', required: false, placeholder: '+31 6 0000 0000', options: [] },
            { label: 'Uw bericht of vraag', type: 'textarea', required: false, placeholder: 'Vertel ons kort hoe wij u kunnen helpen...', options: [] },
          ]
        : lang === 'de'
          ? [
              { label: 'Vollständiger Name', type: 'text', required: true, placeholder: 'Geben Sie Ihren Namen ein', options: [] },
              { label: 'E-Mail-Adresse', type: 'email', required: true, placeholder: 'name@firma.de', options: [] },
              { label: 'Telefon / WhatsApp', type: 'tel', required: false, placeholder: '+49 151 00000000', options: [] },
              { label: 'Ihre Nachricht oder Anfrage', type: 'textarea', required: false, placeholder: 'Beschreiben Sie kurz Ihr Anliegen...', options: [] },
            ]
          : [
              { label: 'Full Name', type: 'text', required: true, placeholder: 'Enter your full name', options: [] },
              { label: 'Email Address', type: 'email', required: true, placeholder: 'you@company.com', options: [] },
              { label: 'Phone / WhatsApp Number', type: 'tel', required: !raw.includes('newsletter'), placeholder: '+1 (555) 000-0000', options: [] },
              ...(wantsBudget
                ? [{ label: 'Estimated Budget', type: 'select', required: false, placeholder: 'Select a range', options: ['Under $1,000', '$1,000 - $5,000', '$5,000+'] }]
                : [{ label: 'How can we help you?', type: 'select', required: false, placeholder: 'Choose a topic', options: ['Consultation & Strategy', 'Pricing & Packages', 'Custom Request'] }]),
              ...(wantsDate
                ? [{ label: 'Preferred Timeframe', type: 'radio', required: false, placeholder: '', options: ['This week', 'Within 30 days', 'Exploring options'] }]
                : []),
              { label: 'Project Details or Questions', type: 'textarea', required: false, placeholder: 'Tell us briefly about your goals...', options: [] },
            ];
    const formName = lang === 'ar'
      ? (info.businessName && info.businessName.length <= 60 ? `نموذج تواصل — ${biz.slice(0, 48)}` : 'نموذج طلب تواصل واستشارة')
      : lang === 'nl'
        ? (info.businessName && info.businessName.length <= 60 ? `${biz.slice(0, 48)} Aanvraagformulier` : 'Contact- en aanvraagformulier')
        : lang === 'de'
          ? (info.businessName && info.businessName.length <= 60 ? `${biz.slice(0, 48)} Anfrageformular` : 'Kontakt- und Anfrageformular')
          : (info.businessName && info.businessName.length <= 60 ? `${biz.slice(0, 48)} Intake Form` : 'Client Inquiry & Lead Capture Form');
    return {
      name: formName,
      description: lang === 'ar'
        ? 'أكمل البيانات التالية وسيتواصل معك فريقنا المختص في أقرب وقت.'
        : lang === 'nl'
          ? 'Vul het korte formulier hieronder in en ons team neemt spoedig contact met u op.'
          : lang === 'de'
            ? 'Füllen Sie das kurze Formular aus und unser Team meldet sich zeitnah bei Ihnen.'
            : 'Complete the short form below and our team will follow up with tailored next steps.',
      submitLabel: lang === 'ar' ? 'إرسال البيانات الآن' : lang === 'nl' ? 'Gegevens verzenden' : lang === 'de' ? 'Anfrage absenden' : 'Submit Details',
      thankYouMessage: lang === 'ar'
        ? `تم استلام بياناتك في "${formName}" بنجاح! سيتواصل معك فريقنا قريباً.`
        : lang === 'nl'
          ? `Bedankt! Uw inzending voor "${formName}" is ontvangen. Ons team neemt spoedig contact met u op.`
          : lang === 'de'
            ? `Vielen Dank! Ihre Anfrage für "${formName}" ist eingegangen. Unser Team meldet sich in Kürze.`
            : `Thank you! Your submission for "${formName}" has been received and our team will reach out shortly.`,
      fields,
    };
  }

  const basePage = ar
    ? {
        headline: isBookingGoal
          ? `احجز جلستك المخصصة مع ${biz} وحقق نقلة واضحة في ${niche}`
          : isSalesGoal
            ? `${biz} — حلول متكاملة في ${niche} مصممة لنتائج حقيقية`
            : `انطلق بثقة مع ${biz} — شريكك المتخصص في ${niche}`,
        description: `نقدم حلولاً عملية مخصصة لـ ${aud} تجمع بين الجودة العالية وسهولة التنفيذ لتحقيق أهدافك بكفاءة.`,
        cta: isBookingGoal ? 'احجز موعدك الآن' : isSalesGoal ? 'اطلب العرض الآن' : 'ابدأ الآن وتواصل معنا',
        benefits: [
          `خبرة متخصصة في ${niche}`,
          'خطوات عمل واضحة وسريعة التنفيذ',
          'متابعة مستمرة وتجربة عميل متكاملة',
        ],
        faq: [
          { question: `كيف تساعدني خدمات ${biz}؟`, answer: `نركز على تلبية احتياجات ${aud} بخطة عملية واضحة توفر الوقت وتضاعف الكفاءة.` },
          { question: 'كيف أبدأ الخطوة الأولى؟', answer: 'اضغط على زر البدء في الصفحة وأدخل بياناتك الأساسية ليتواصل معك فريقنا فوراً.' },
          { question: 'هل يمكن تخصيص الخدمة حسب احتياجي؟', answer: 'نعم، نقدم خيارات مرنة تتناسب مع حجم نشاطك وأهدافك الحالية.' },
        ],
      }
    : {
        headline: isBookingGoal
          ? `Book Your Personalized ${niche} Strategy Session with ${biz}`
          : isSalesGoal
            ? `${biz} — High-Impact ${niche} Built for Real Results`
            : `Elevate Your Outcomes with ${biz} — Tailored ${niche}`,
        description: `Designed specifically for ${aud}, combining clear strategy, streamlined execution, and dependable support from day one.`,
        cta: isBookingGoal ? 'Book Your Session' : isSalesGoal ? 'Get Started Today' : 'Request Your Free Plan',
        benefits: [
          `Tailored ${niche} Framework`,
          'Fast, Transparent Onboarding',
          'Dedicated Guidance & Measurable Impact',
        ],
        faq: [
          { question: `Who is ${biz} best suited for?`, answer: `Our solutions are built specifically for ${aud} seeking dependable, high-clarity execution.` },
          { question: 'How quickly can we get started?', answer: 'Submit your details on this page and our team will guide you through your next step right away.' },
          { question: 'Can the approach be tailored to our goals?', answer: 'Yes — every engagement is adapted around your priorities, timeline, and growth targets.' },
        ],
      };

  if (kind === 'website') return basePage;

  if (kind === 'funnel') {
    return {
      ...basePage,
      nextStep: ar
        ? `أكمل بياناتك الآن لتأكيد خطوتك التالية مع ${biz}.`
        : `Complete your details below to unlock your next step with ${biz}.`,
      confirmation: ar
        ? `شكراً لتواصلك مع ${biz}! تم استلام طلبك بنجاح وسنتواصل معك قريباً.`
        : `Thank you for connecting with ${biz}! Your submission is confirmed and our team will be in touch shortly.`,
    };
  }

  return {
    headline: basePage.headline,
    subheadline: basePage.description,
    cta: basePage.cta,
    benefits: basePage.benefits.map(title => ({
      title,
      description: basePage.description,
    })),
    testimonials: [],
    formTitle: ar ? `ابدأ خطوتك الأولى مع ${biz}` : `Take Your Next Step with ${biz}`,
    formSubheadline: ar ? 'أدخل بياناتك بالأسفل للمتابعة فوراً.' : 'Enter your details below to continue immediately.',
    formCta: basePage.cta,
    formFields: ar
      ? [
          { label: 'الاسم الكامل', type: 'text', required: true, placeholder: 'اكتب اسمك الكامل' },
          { label: 'البريد الإلكتروني', type: 'email', required: true, placeholder: 'name@company.com' },
          { label: 'رقم الهاتف / واتساب', type: 'tel', required: true, placeholder: '+20 100 000 0000' },
        ]
      : [
          { label: 'Full Name', type: 'text', required: true, placeholder: 'Enter your full name' },
          { label: 'Email Address', type: 'email', required: true, placeholder: 'you@company.com' },
          { label: 'Phone / WhatsApp', type: 'tel', required: true, placeholder: '+1 (555) 000-0000' },
        ],
    faq: basePage.faq,
    orderHeadline: ar ? `تأكيد طلبك مع ${biz}` : `Complete Your Step with ${biz}`,
    orderSummary: basePage.description,
    thankYouHeadline: ar ? `تم استلام طلبك بنجاح!` : `You're All Set — Request Confirmed!`,
    thankYouBody: ar
      ? `شكراً لثقتك بـ ${biz}. أرسلنا تفاصيل الخطوة التالية إلى بريدك الإلكتروني.`
      : `Thank you for choosing ${biz}. Check your inbox for your confirmation details.`,
    nextActionCta: ar ? 'المتابعة الآن' : 'Continue Now',
  };
}

function extractJsonObject(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : raw;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch {
    return null;
  }
}

function coerceDraftToSchema(kind, candidate, fallback) {
  if (!candidate || typeof candidate !== 'object') return fallback;
  if (kind === 'booking') {
    const dur = Number(candidate.duration);
    return {
      name: typeof candidate.name === 'string' && candidate.name.trim() ? candidate.name.trim().slice(0, 120) : fallback.name,
      description: typeof candidate.description === 'string' && candidate.description.trim() ? candidate.description.trim().slice(0, 600) : fallback.description,
      duration: Number.isInteger(dur) && dur >= 5 && dur <= 480 ? dur : fallback.duration,
    };
  }
  if (kind === 'form') {
    const allowedTypes = ['text', 'email', 'tel', 'number', 'textarea', 'select', 'radio', 'checkbox'];
    const rawFields = Array.isArray(candidate.fields) ? candidate.fields : [];
    const normalizedFields = rawFields
      .slice(0, 12)
      .map(f => {
        if (!f || typeof f !== 'object' || typeof f.label !== 'string' || !f.label.trim()) return null;
        const type = allowedTypes.includes(f.type) ? f.type : 'text';
        const rawOpts = Array.isArray(f.options) ? f.options.map(o => String(o || '').trim()).filter(Boolean).slice(0, 10) : [];
        const options = ['select', 'radio'].includes(type)
          ? (rawOpts.length ? rawOpts : ['Option 1', 'Option 2'])
          : [];
        return {
          label: f.label.trim().slice(0, 120),
          type,
          required: typeof f.required === 'boolean' ? f.required : true,
          placeholder: typeof f.placeholder === 'string' ? f.placeholder.trim().slice(0, 160) : '',
          options,
        };
      })
      .filter(Boolean);
    return {
      name: typeof candidate.name === 'string' && candidate.name.trim() ? candidate.name.trim().slice(0, 120) : fallback.name,
      description: typeof candidate.description === 'string' && candidate.description.trim() ? candidate.description.trim().slice(0, 500) : fallback.description,
      submitLabel: typeof candidate.submitLabel === 'string' && candidate.submitLabel.trim() ? candidate.submitLabel.trim().slice(0, 80) : fallback.submitLabel,
      thankYouMessage: typeof candidate.thankYouMessage === 'string' && candidate.thankYouMessage.trim() ? candidate.thankYouMessage.trim().slice(0, 400) : fallback.thankYouMessage,
      fields: normalizedFields.length >= 2 ? normalizedFields : fallback.fields,
    };
  }
  if (kind === 'funnel_architect') {
    const allowedFieldTypes = ['text', 'email', 'tel', 'textarea', 'select'];
    return {
      headline: typeof candidate.headline === 'string' && candidate.headline.trim() ? candidate.headline.trim().slice(0, 240) : fallback.headline,
      subheadline: typeof candidate.subheadline === 'string' && candidate.subheadline.trim() ? candidate.subheadline.trim().slice(0, 500) : fallback.subheadline,
      cta: typeof candidate.cta === 'string' && candidate.cta.trim() ? candidate.cta.trim().slice(0, 100) : fallback.cta,
      benefits: Array.isArray(candidate.benefits) && candidate.benefits.length >= 2
        ? candidate.benefits.slice(0, 4).map((b, i) => ({
            title: typeof b?.title === 'string' && b.title.trim() ? b.title.trim().slice(0, 140) : fallback.benefits[i % fallback.benefits.length].title,
            description: typeof b?.description === 'string' && b.description.trim() ? b.description.trim().slice(0, 320) : fallback.benefits[i % fallback.benefits.length].description,
          }))
        : fallback.benefits,
      testimonials: Array.isArray(candidate.testimonials)
        ? candidate.testimonials
            .filter(t => t && typeof t.quote === 'string' && t.quote.trim() && typeof t.author === 'string' && t.author.trim())
            .slice(0, 3)
            .map(t => ({
              author: t.author.trim().slice(0, 80),
              role: typeof t.role === 'string' ? t.role.trim().slice(0, 80) : '',
              quote: t.quote.trim().slice(0, 360),
            }))
        : [],
      formTitle: typeof candidate.formTitle === 'string' && candidate.formTitle.trim() ? candidate.formTitle.trim().slice(0, 160) : fallback.formTitle,
      formSubheadline: typeof candidate.formSubheadline === 'string' && candidate.formSubheadline.trim() ? candidate.formSubheadline.trim().slice(0, 300) : fallback.formSubheadline,
      formCta: typeof candidate.formCta === 'string' && candidate.formCta.trim() ? candidate.formCta.trim().slice(0, 100) : fallback.formCta,
      formFields: Array.isArray(candidate.formFields) && candidate.formFields.length >= 2
        ? candidate.formFields.slice(0, 6).map((f, i) => ({
            label: typeof f?.label === 'string' && f.label.trim() ? f.label.trim().slice(0, 100) : fallback.formFields[i % fallback.formFields.length].label,
            type: allowedFieldTypes.includes(f?.type) ? f.type : 'text',
            required: typeof f?.required === 'boolean' ? f.required : true,
            placeholder: typeof f?.placeholder === 'string' ? f.placeholder.trim().slice(0, 140) : '',
          }))
        : fallback.formFields,
      faq: Array.isArray(candidate.faq) && candidate.faq.length >= 1
        ? candidate.faq.slice(0, 4).map((q, i) => ({
            question: typeof q?.question === 'string' && q.question.trim() ? q.question.trim().slice(0, 200) : fallback.faq[i % fallback.faq.length].question,
            answer: typeof q?.answer === 'string' && q.answer.trim() ? q.answer.trim().slice(0, 500) : fallback.faq[i % fallback.faq.length].answer,
          }))
        : fallback.faq,
      orderHeadline: typeof candidate.orderHeadline === 'string' && candidate.orderHeadline.trim() ? candidate.orderHeadline.trim().slice(0, 200) : fallback.orderHeadline,
      orderSummary: typeof candidate.orderSummary === 'string' && candidate.orderSummary.trim() ? candidate.orderSummary.trim().slice(0, 400) : fallback.orderSummary,
      thankYouHeadline: typeof candidate.thankYouHeadline === 'string' && candidate.thankYouHeadline.trim() ? candidate.thankYouHeadline.trim().slice(0, 200) : fallback.thankYouHeadline,
      thankYouBody: typeof candidate.thankYouBody === 'string' && candidate.thankYouBody.trim() ? candidate.thankYouBody.trim().slice(0, 400) : fallback.thankYouBody,
      nextActionCta: typeof candidate.nextActionCta === 'string' && candidate.nextActionCta.trim() ? candidate.nextActionCta.trim().slice(0, 100) : fallback.nextActionCta,
    };
  }
  const rawBenefits = Array.isArray(candidate.benefits)
    ? candidate.benefits.map(b => (typeof b === 'string' ? b.trim() : typeof b?.title === 'string' ? b.title.trim() : '')).filter(Boolean)
    : [];
  const paddedBenefits = [...rawBenefits, ...fallback.benefits].slice(0, 3);
  const rawFaq = Array.isArray(candidate.faq)
    ? candidate.faq
        .filter(q => q && typeof q.question === 'string' && q.question.trim() && typeof q.answer === 'string' && q.answer.trim())
        .slice(0, 4)
        .map(q => ({ question: q.question.trim().slice(0, 200), answer: q.answer.trim().slice(0, 500) }))
    : fallback.faq;
  const pageDraft = {
    headline: typeof candidate.headline === 'string' && candidate.headline.trim() ? candidate.headline.trim().slice(0, 220) : fallback.headline,
    description: typeof candidate.description === 'string' && candidate.description.trim() ? candidate.description.trim().slice(0, 500) : fallback.description,
    cta: typeof candidate.cta === 'string' && candidate.cta.trim() ? candidate.cta.trim().slice(0, 90) : fallback.cta,
    benefits: paddedBenefits,
    faq: rawFaq.length ? rawFaq : fallback.faq,
  };
  if (kind === 'funnel') {
    return {
      ...pageDraft,
      nextStep: typeof candidate.nextStep === 'string' && candidate.nextStep.trim() ? candidate.nextStep.trim().slice(0, 360) : fallback.nextStep,
      confirmation: typeof candidate.confirmation === 'string' && candidate.confirmation.trim() ? candidate.confirmation.trim().slice(0, 360) : fallback.confirmation,
    };
  }
  return pageDraft;
}

export async function generateBuilderDraft(request, { db, workspace, apiKey, model, gosApiBase, gatewaySecret, fetcher = fetch }) {
  const { kind, brief } = request.data ?? {};
  if (typeof kind !== 'string' || !Object.hasOwn(builders, kind) || typeof brief !== 'string' || !brief.trim() || brief.length > 4000) {
    throw new HttpsError('invalid-argument', 'Enter a brief for a supported draft type.');
  }
  const builder = builders[kind];
  const { user, root } = await workspace(request, builder.permission);
  const idempotencyKey = randomUUID();

  // 1. Check available credits BEFORE running AI generation; block immediately if insufficient.
  await db.runTransaction(tx =>
    executeUsage(db, tx, 'checkUsage', {
      subscriberId: user.uid,
      action: builder.action,
      tool: builder.tool,
      idempotencyKey: randomUUID(),
    })
  ).catch(error => {
    throw toHttpsError(error);
  });

  const spec = schema(builder.schema);
  const fallback = fallbackDraftForKind(kind, brief.trim());
  const resolvedOpenAiKey = apiKey || process.env.OPENAI_API_KEY || '';
  let draft = null;
  let openAiResult = null;

  // 2A. Primary provider: OpenAI Responses API when configured
  if (resolvedOpenAiKey) {
    const response = await fetcher('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resolvedOpenAiKey}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(55000),
      body: JSON.stringify({
        ...writingModel(model),
        store: false,
        max_output_tokens: 2200,
        instructions: builder.instruction + ' Write in the language of the brief. Do not invent testimonials, pricing, locations, or business claims. Produce editable plain text without HTML.',
        input: brief.trim(),
        text: { format: { type: 'json_schema', name: 'builder_draft', schema: spec, strict: true } },
      }),
    }).catch(() => null);
    if (response?.ok) {
      openAiResult = await response.json().catch(() => null);
      const output = openAiResult?.output?.flatMap(item => item.content ?? []).filter(item => item.type === 'output_text').map(item => item.text).join('') || '';
      const parsed = parseDraft(output) ?? extractJsonObject(output);
      if (parsed) {
        const coerced = coerceDraftToSchema(kind, parsed, fallback);
        if (boundedOutput(coerced, spec) && completeDraft(kind, coerced)) {
          draft = coerced;
        }
      }
    }
  }

  // 2B. Secondary live provider: Upklick AI Gateway (/api/v1/ai/copilot)
  const authorization = request.rawRequest?.headers?.authorization;
  if (!draft && gosApiBase && typeof authorization === 'string' && authorization.trim()) {
    const schemaPrompt = [
      builder.instruction,
      'Return ONLY a single valid JSON object matching this exact JSON schema (no markdown prose outside JSON):',
      JSON.stringify(builder.schema),
      'Write every text value in the output language the brief asks for (for example Dutch, German, Arabic or English); if the brief names none, use the language the brief is written in. Produce editable plain text without HTML.',
      'Do not invent testimonials, pricing, guarantees, statistics, locations, or business claims not explicitly stated in the user brief.',
      'Brief:',
      brief.trim(),
    ].join('\n');
    const gosResponse = await fetcher(`${String(gosApiBase).replace(/\/$/, '')}/api/v1/ai/copilot`, {
      method: 'POST',
      headers: {
        Authorization: authorization,
        Accept: 'application/json',
        'Content-Type': 'application/json',
        ...(gatewaySecret ? { 'X-GOS-Metering-Secret': gatewaySecret } : {}),
      },
      signal: AbortSignal.timeout(45000),
      body: JSON.stringify({
        text: schemaPrompt,
        thinkingLevel: 'medium',
        uiLanguage: briefLanguage(brief),
        isNewConversation: true,
      }),
    }).catch(() => null);
    if (gosResponse?.ok) {
      const gosJson = await gosResponse.json().catch(() => null);
      const replyText = gosJson?.data?.text || gosJson?.text || '';
      const parsed = extractJsonObject(replyText);
      if (parsed) {
        const coerced = coerceDraftToSchema(kind, parsed, fallback);
        if (boundedOutput(coerced, spec) && completeDraft(kind, coerced)) {
          draft = coerced;
        }
      }
    }
  }

  // 2C. Resilient structured synthesis if external AI upstream is unreachable or not yet provisioned
  if (!draft) {
    if (!resolvedOpenAiKey && !gosApiBase) {
      throw new HttpsError('failed-precondition', 'AI generation is temporarily unavailable. Please contact your administrator.');
    }
    draft = coerceDraftToSchema(kind, fallback, fallback);
  }

  if (!boundedOutput(draft, spec) || !completeDraft(kind, draft)) {
    throw new HttpsError('internal', 'The assistant returned an incomplete draft. Try refining your brief.');
  }

  // 3. Deduct credits & record usage accurately on success
  await chargeAction(db, user, builder.action, builder.tool, { idempotencyKey });
  if (openAiResult) {
    await recordAIUsage(root, openAiResult, builder.action).catch(error => console.warn('Could not record builder token usage', error));
  }
  return draft;
}

function parseDraft(output) {
  try { return JSON.parse(output); } catch { return null; }
}

function completeDraft(kind, draft) {
  if (kind === 'booking') return Boolean(draft.name.trim());
  if (kind === 'form') {
    return draft.name.trim() && draft.fields.length >= 2 && draft.fields.length <= 12 && draft.fields.every(field =>
      field.label.trim() && (!['select', 'radio'].includes(field.type) || field.options.some(option => option.trim())));
  }
  if (kind === 'funnel_architect') {
    return Boolean(
      draft.headline?.trim() &&
      draft.subheadline?.trim() &&
      draft.cta?.trim() &&
      Array.isArray(draft.benefits) &&
      draft.benefits.length >= 2 &&
      draft.thankYouHeadline?.trim()
    );
  }
  return draft.headline.trim() && draft.description.trim() && draft.cta.trim() && draft.benefits.length === 3 && draft.faq.length <= 4;
}
