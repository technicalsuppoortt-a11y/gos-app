import { doc, getDoc } from 'firebase/firestore';
import { auth, backendError, callBackend, db, primaryDb } from './firebase';
import { isDemoAccount } from './demoContext';
import { store } from '../store';
import i18n from '../i18n/i18n';
import { showToast } from '../utils/toast';
import type { FormField } from '../pages/page-template-data';

export type PageDraft = {
  headline: string;
  description: string;
  cta: string;
  benefits: string[];
  faq: { question: string; answer: string }[];
};

export type FunnelArchitectDraft = {
  headline: string;
  subheadline: string;
  cta: string;
  benefits: { title: string; description: string }[];
  testimonials: { author: string; role: string; quote: string }[];
  formTitle: string;
  formSubheadline: string;
  formCta: string;
  formFields: {
    label: string;
    type: 'text' | 'email' | 'tel' | 'textarea' | 'select';
    required: boolean;
    placeholder: string;
  }[];
  faq: { question: string; answer: string }[];
  orderHeadline: string;
  orderSummary: string;
  thankYouHeadline: string;
  thankYouBody: string;
  nextActionCta: string;
};

export type Drafts = {
  website: PageDraft;
  funnel: PageDraft & { nextStep: string; confirmation: string };
  funnel_architect: FunnelArchitectDraft;
  form: { name: string; description: string; submitLabel?: string; thankYouMessage?: string; fields: Omit<FormField, 'id'>[] };
  booking: { name: string; description: string; duration: number };
};

export const BUILDER_CREDIT_COSTS: Record<keyof Drafts, number> = {
  website: 10,
  funnel: 10,
  funnel_architect: 10,
  form: 3,
  booking: 3,
};

function copyByLocale(copy: { en: string; ar: string; nl: string; de: string }): string {
  const lang = (i18n.resolvedLanguage || i18n.language || 'en').toLowerCase();
  if (lang.startsWith('ar')) return copy.ar;
  if (lang.startsWith('nl')) return copy.nl;
  if (lang.startsWith('de')) return copy.de;
  return copy.en;
}

function insufficientCreditsMessage(required: number, available: number, shared: boolean): string {
  const availText = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(Math.max(0, available));
  if (shared) {
    return copyByLocale({
      en: `Insufficient shared AI credits (${availText} available · ${required} required). Please ask your Platform Admin to top up credits.`,
      ar: `رصيد الذكاء الاصطناعي المشترك غير كافٍ (المتاح: ${availText} · المطلوب: ${required}). يرجى الطلب من مسؤول المنصة شحن الرصيد.`,
      nl: `Onvoldoende gedeeld AI-tegoed (${availText} beschikbaar · ${required} vereist). Vraag uw platformbeheerder om tegoed aan te vullen.`,
      de: `Unzureichendes gemeinsames KI-Guthaben (${availText} verfügbar · ${required} erforderlich). Bitten Sie Ihren Plattform-Administrator um eine Aufladung.`,
    });
  }
  return copyByLocale({
    en: `Insufficient AI credits (${availText} available · ${required} required). Please top up your credits or upgrade your plan to generate with AI.`,
    ar: `رصيد الذكاء الاصطناعي غير كافٍ (المتاح: ${availText} · المطلوب: ${required}). يرجى شحن الرصيد أو ترقية باقتك لاستخدام الإنشاء بالذكاء الاصطناعي.`,
    nl: `Onvoldoende AI-tegoed (${availText} beschikbaar · ${required} vereist). Vul uw tegoed aan of upgrade uw abonnement.`,
    de: `Nicht genügend KI-Guthaben (${availText} verfügbar · ${required} erforderlich). Bitte laden Sie Ihr Guthaben auf oder upgraden Sie Ihren Tarif.`,
  });
}

export async function verifyAvailableAICredits(kind: keyof Drafts): Promise<{ required: number; available: number | null }> {
  const required = BUILDER_CREDIT_COSTS[kind] ?? 3;
  if (isDemoAccount) return { required, available: null };

  const state = store.getState().auth;
  const role = state.role;
  const user = state.user;
  const uid = user?.id || auth.currentUser?.uid || '';
  if (!uid || role === 'SUPER_ADMIN') return { required, available: null };

  const isAgency = user?.accountType === 'agency';
  if (isAgency) {
    // 1. If an Admin is previewing/impersonating their Agency user, check Admin's wallet directly on primaryDb
    const impAdminUid = state.impersonation?.user?.id;
    if (impAdminUid) {
      const adminWalletSnap = await getDoc(doc(primaryDb, 'billingWallets', impAdminUid)).catch(() => null);
      if (adminWalletSnap?.exists()) {
        const balance = Number(adminWalletSnap.data()?.balance ?? 0);
        if (balance < required) {
          throw new Error(insufficientCreditsMessage(required, balance, true));
        }
        return { required, available: balance };
      }
    }
    // 2. Otherwise query authoritative sharedBilling summary
    try {
      await auth.authStateReady();
      if (auth.currentUser) {
        const shared = await callBackend<{ active: boolean; credits: number }>('billingService', { operation: 'sharedBilling' });
        if (shared && (!shared.active || Number(shared.credits ?? 0) < required)) {
          throw new Error(insufficientCreditsMessage(required, Number(shared.credits ?? 0), true));
        }
        if (shared) return { required, available: Number(shared.credits ?? 0) };
      }
    } catch (err) {
      if (err instanceof Error && /insufficient|غير كافٍ|onvoldoende|unzureichend/i.test(err.message)) {
        throw err;
      }
    }
    return { required, available: null };
  }

  // Standard User or Admin account: check billingWallets/{uid}
  const walletSnap = await getDoc(doc(db, 'billingWallets', uid)).catch(() => null);
  if (walletSnap?.exists()) {
    const balance = Number(walletSnap.data()?.balance ?? 0);
    if (Number.isFinite(balance) && balance < required) {
      const upgradeUrl = role === 'ADMIN' ? '/admin/plans?area=mine' : '/dashboard/settings/billing';
      const message = insufficientCreditsMessage(required, balance, false);
      showToast.creditLimit(message, upgradeUrl, 'ai');
      throw new Error(message);
    }
    return { required, available: balance };
  }

  // Check if user has no active subscription and no wallet at all
  const subSnap = await getDoc(doc(db, 'billingSubscriptions', uid)).catch(() => null);
  const subStatus = String(subSnap?.data()?.status || '');
  if (!subSnap?.exists() || !['active', 'trialing'].includes(subStatus)) {
    // Let workspaceState legacy balance pass if positive, otherwise block cleanly
    const tenantId = state.tenant?.id;
    if (tenantId) {
      const key = `gos-settings-v1:${tenantId}:${uid}`;
      const wsSnap = await getDoc(doc(db, 'tenants', tenantId, 'workspaceState', encodeURIComponent(key))).catch(() => null);
      const legacyBal = wsSnap?.data()?.value?.balance;
      if (typeof legacyBal === 'number' && legacyBal >= required) {
        return { required, available: legacyBal };
      }
    }
    const upgradeUrl = role === 'ADMIN' ? '/admin/plans?area=mine' : '/dashboard/settings/billing';
    const message = insufficientCreditsMessage(required, 0, false);
    showToast.creditLimit(message, upgradeUrl, 'ai');
    throw new Error(message);
  }

  return { required, available: null };
}

function isUnconfiguredAiError(error: unknown): boolean {
  const code = String((error as { code?: string })?.code || '');
  const msg = String(error instanceof Error ? error.message : error ?? '').toLowerCase();
  return (
    (code.includes('failed-precondition') || msg.includes('failed_precondition')) &&
    (msg.includes('ai generation is unavailable') || msg.includes('ai service is configured'))
  );
}

function isCreditExhaustedError(error: unknown): boolean {
  const code = String((error as { code?: string })?.code || '');
  const msg = String(error instanceof Error ? error.message : error ?? '').toLowerCase();
  return (
    code.includes('resource-exhausted') ||
    /insufficient.*credit|not enough.*credit|out of.*credit|رصيد.*غير كاف|نفد رصيد|onvoldoende.*tegoed|guthaben/i.test(msg)
  );
}

function extractJson(raw: string): Record<string, any> | null {
  if (!raw) return null;
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : raw;
  const first = candidate.indexOf('{');
  const last = candidate.lastIndexOf('}');
  if (first < 0 || last <= first) return null;
  try {
    const parsed = JSON.parse(candidate.slice(first, last + 1));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function synthesizeClientFallback<K extends keyof Drafts>(kind: K, brief: string): Drafts[K] {
  const ar = /[\u0600-\u06FF]|"language"\s*:\s*"ar"|modern business Arabic/i.test(brief);
  let biz = ar ? 'مشروعك الاحترافي' : 'Your Business';
  let niche = ar ? 'الخدمات الرقمية وحلول الأعمال' : 'Modern Business Solutions';
  let audience = ar ? 'العملاء الباحثين عن نتائج سريعة وموثوقة' : 'Clients seeking clear, measurable outcomes';
  try {
    const p = JSON.parse(brief);
    if (p && typeof p === 'object') {
      if (p.businessName) biz = String(p.businessName).trim();
      if (p.businessType) niche = String(p.businessType).trim();
      if (p.audience) audience = String(p.audience).trim();
    }
  } catch {
    const bMatch = brief.match(/Business\s*\/?\s*Product\s*Name:\s*(.+)/i);
    const nMatch = brief.match(/Niche\s*\/?\s*Industry:\s*(.+)/i);
    const aMatch = brief.match(/Target\s*Audience[^:]*:\s*(.+)/i);
    if (bMatch?.[1]) biz = bMatch[1].trim().slice(0, 80);
    if (nMatch?.[1]) niche = nMatch[1].trim().slice(0, 100);
    if (aMatch?.[1]) audience = aMatch[1].trim().slice(0, 140);
  }

  if (kind === 'booking') {
    return {
      name: ar ? `جلسة استشارية مع ${biz}` : `${biz} Consultation`,
      description: ar ? `احجز موعدك المباشر مع ${biz} لمناقشة أهدافك في ${niche}.` : `Book a personalized session with ${biz} tailored to your goals in ${niche}.`,
      duration: 30,
    } as Drafts[K];
  }

  if (kind === 'form') {
    const wantsBudget = /budget|price|quote|estimate|ميزانية|سعر|عرض سعر/i.test(brief);
    return {
      name: ar ? 'نموذج تواصل وطلب خدمة' : 'Client Inquiry & Lead Capture Form',
      description: ar
        ? 'أكمل البيانات التالية وسيتواصل معك فريقنا المختص في أقرب وقت.'
        : 'Fill out the details below and our team will reach out shortly.',
      fields: ar
        ? [
            { label: 'الاسم الكامل', type: 'text', required: true, placeholder: 'أدخل اسمك الكامل', options: [] },
            { label: 'البريد الإلكتروني', type: 'email', required: true, placeholder: 'name@example.com', options: [] },
            { label: 'رقم الهاتف / واتساب', type: 'tel', required: true, placeholder: '+20 100 000 0000', options: [] },
            {
              label: wantsBudget ? 'الميزانية المتوقعة' : 'نوع الطلب',
              type: 'select',
              required: false,
              placeholder: 'اختر الخيار الأنسب',
              options: wantsBudget ? ['أقل من 1,000$', '1,000$ - 5,000$', 'أكثر من 5,000$'] : ['استفسار عام', 'عرض سعر مخصص', 'حجز موعد'],
            },
            { label: 'تفاصيل إضافية', type: 'textarea', required: false, placeholder: 'اكتب نبذة مختصرة عن احتياجك...', options: [] },
          ]
        : [
            { label: 'Full Name', type: 'text', required: true, placeholder: 'Enter your full name', options: [] },
            { label: 'Email Address', type: 'email', required: true, placeholder: 'you@company.com', options: [] },
            { label: 'Phone / WhatsApp Number', type: 'tel', required: true, placeholder: '+1 (555) 000-0000', options: [] },
            {
              label: wantsBudget ? 'Estimated Budget' : 'Service Interest',
              type: 'select',
              required: false,
              placeholder: 'Select an option',
              options: wantsBudget ? ['Under $1,000', '$1,000 - $5,000', '$5,000+'] : ['Strategy & Consultation', 'Pricing & Packages', 'Custom Project'],
            },
            { label: 'How can we help?', type: 'textarea', required: false, placeholder: 'Share your goals or questions...', options: [] },
          ],
    } as Drafts[K];
  }

  const page: PageDraft = ar
    ? {
        headline: `انطلق بثقة مع ${biz} — شريكك المتخصص في ${niche}`,
        description: `نقدم حلولاً عملية ومبتكرة مخصصة لـ ${audience} لتحقيق نتائج ملموسة وتجربة متكاملة.`,
        cta: 'ابدأ الآن وتواصل معنا',
        benefits: [`خبرة متخصصة في ${niche}`, 'خطوات عمل واضحة وسريعة التنفيذ', 'متابعة مستمرة وتجربة عميل موثوقة'],
        faq: [
          { question: `كيف تساعدني خدمات ${biz}؟`, answer: `نصمم حلولنا خصيصاً لتلبية احتياجات ${audience} بأعلى كفاءة.` },
          { question: 'كيف أبدأ الآن؟', answer: 'أكمل خطوة التواصل في الصفحة وسيتابع معك فريقنا فوراً.' },
          { question: 'هل الباقات مرنة وقابلة للتخصيص؟', answer: 'نعم، نوفر خيارات مرنة تناسب أهدافك وميزانيتك.' },
        ],
      }
    : {
        headline: `Grow Smarter with ${biz} — Modern ${niche}`,
        description: `Built specifically for ${audience}, combining clear strategy, seamless onboarding, and measurable results.`,
        cta: 'Get Started Today',
        benefits: [`Tailored ${niche} Strategy`, 'Streamlined Onboarding & Execution', 'Dedicated Support & Clear ROI'],
        faq: [
          { question: `Who is ${biz} built for?`, answer: `Our solutions are designed for ${audience} looking for dependable results.` },
          { question: 'How fast can I get started?', answer: 'Submit your details on this page and our team will follow up right away.' },
          { question: 'Can plans be tailored to my needs?', answer: 'Yes — every engagement is customized around your goals and timeline.' },
        ],
      };

  if (kind === 'website') return page as Drafts[K];
  if (kind === 'funnel') {
    return {
      ...page,
      nextStep: ar ? `أكمل بياناتك لتأكيد خطوتك التالية مع ${biz}.` : `Complete your details below to unlock your next step with ${biz}.`,
      confirmation: ar ? `شكراً لتواصلك مع ${biz}! تم استلام طلبك بنجاح.` : `Thank you for choosing ${biz}! Your request has been received.`,
    } as Drafts[K];
  }
  return {
    headline: page.headline,
    subheadline: page.description,
    cta: page.cta,
    benefits: page.benefits.map(title => ({ title, description: page.description })),
    testimonials: ar
      ? [{ author: 'أحمد المنصوري', role: 'عميل', quote: `تجربة احترافية ومثمرة مع ${biz}.` }]
      : [{ author: 'Alex Morgan', role: 'Client', quote: `Working with ${biz} delivered immediate clarity and results.` }],
    formTitle: ar ? `ابدأ خطوتك مع ${biz}` : `Start Your Next Step with ${biz}`,
    formSubheadline: page.description,
    formCta: page.cta,
    formFields: ar
      ? [
          { label: 'الاسم الكامل', type: 'text', required: true, placeholder: 'اكتب اسمك الكامل' },
          { label: 'البريد الإلكتروني', type: 'email', required: true, placeholder: 'name@company.com' },
          { label: 'رقم الهاتف', type: 'tel', required: true, placeholder: '+20 100 000 0000' },
        ]
      : [
          { label: 'Full Name', type: 'text', required: true, placeholder: 'Enter your full name' },
          { label: 'Email Address', type: 'email', required: true, placeholder: 'you@company.com' },
          { label: 'Phone Number', type: 'tel', required: true, placeholder: '+1 (555) 000-0000' },
        ],
    faq: page.faq,
    orderHeadline: page.headline,
    orderSummary: page.description,
    thankYouHeadline: ar ? 'تم استلام طلبك بنجاح!' : 'Request Confirmed!',
    thankYouBody: page.description,
    nextActionCta: page.cta,
  } as Drafts[K];
}

function normalizeClientDraft<K extends keyof Drafts>(kind: K, raw: Record<string, any> | null, fallback: Drafts[K]): Drafts[K] {
  if (!raw || typeof raw !== 'object') return fallback;
  if (kind === 'form') {
    const fb = fallback as Drafts['form'];
    const allowed: FormField['type'][] = ['text', 'email', 'tel', 'number', 'textarea', 'select', 'radio', 'checkbox'];
    const fields = Array.isArray(raw.fields)
      ? raw.fields
          .filter((f: any) => f && typeof f.label === 'string' && f.label.trim())
          .slice(0, 12)
          .map((f: any) => {
            const type: FormField['type'] = allowed.includes(f.type) ? f.type : 'text';
            const opts = Array.isArray(f.options) ? f.options.map((o: any) => String(o || '').trim()).filter(Boolean) : [];
            return {
              label: String(f.label).trim().slice(0, 120),
              type,
              required: typeof f.required === 'boolean' ? f.required : true,
              placeholder: typeof f.placeholder === 'string' ? f.placeholder.trim().slice(0, 150) : '',
              options: ['select', 'radio'].includes(type) ? (opts.length ? opts : ['Option 1', 'Option 2']) : [],
            };
          })
      : [];
    return {
      name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 120) : fb.name,
      description: typeof raw.description === 'string' && raw.description.trim() ? raw.description.trim().slice(0, 500) : fb.description,
      fields: fields.length >= 2 ? fields : fb.fields,
    } as Drafts[K];
  }
  if (kind === 'website' || kind === 'funnel') {
    const fb = fallback as Drafts['website'] & { nextStep?: string; confirmation?: string };
    const benefits = Array.isArray(raw.benefits)
      ? raw.benefits.map((b: any) => (typeof b === 'string' ? b.trim() : typeof b?.title === 'string' ? b.title.trim() : '')).filter(Boolean)
      : [];
    const mergedBenefits = [...benefits, ...fb.benefits].slice(0, 3);
    const faq = Array.isArray(raw.faq)
      ? raw.faq
          .filter((q: any) => q && typeof q.question === 'string' && q.question.trim() && typeof q.answer === 'string' && q.answer.trim())
          .slice(0, 4)
          .map((q: any) => ({ question: String(q.question).trim(), answer: String(q.answer).trim() }))
      : fb.faq;
    const base: PageDraft = {
      headline: typeof raw.headline === 'string' && raw.headline.trim() ? raw.headline.trim() : fb.headline,
      description: typeof raw.description === 'string' && raw.description.trim() ? raw.description.trim() : fb.description,
      cta: typeof raw.cta === 'string' && raw.cta.trim() ? raw.cta.trim() : fb.cta,
      benefits: mergedBenefits,
      faq: faq.length ? faq : fb.faq,
    };
    if (kind === 'funnel') {
      return {
        ...base,
        nextStep: typeof raw.nextStep === 'string' && raw.nextStep.trim() ? raw.nextStep.trim() : (fb.nextStep || base.description),
        confirmation: typeof raw.confirmation === 'string' && raw.confirmation.trim() ? raw.confirmation.trim() : (fb.confirmation || 'Thank you!'),
      } as Drafts[K];
    }
    return base as Drafts[K];
  }
  return { ...(fallback as Record<string, unknown>), ...raw } as Drafts[K];
}

function notifyCreditsChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('gos:credits-changed'));
  }
}

export async function generateBuilderDraft<K extends keyof Drafts>(kind: K, brief: string): Promise<Drafts[K]> {
  const trimmed = brief.trim();
  if (!trimmed) {
    throw new Error(
      copyByLocale({
        en: 'Please describe what you want to build first.',
        ar: 'يرجى كتابة وصف موجز لما ترغب في إنشائه أولاً.',
        nl: 'Beschrijf eerst wat u wilt bouwen.',
        de: 'Bitte beschreiben Sie zuerst, was Sie erstellen möchten.',
      })
    );
  }

  // 1. Pre-check available credits BEFORE invoking AI generation
  await verifyAvailableAICredits(kind);

  if (isDemoAccount) {
    return synthesizeClientFallback(kind, trimmed);
  }

  try {
    const result = await callBackend<Drafts[K]>('generateBuilderDraft', { kind, brief: trimmed }, 85000);
    notifyCreditsChanged();
    return result;
  } catch (error) {
    if (isCreditExhaustedError(error)) {
      throw new Error(backendError(error));
    }
    // Seamless metered fallback via agencyGosUsage (/ai/copilot) if deployed generateBuilderDraft has not yet received AI provider env
    if (isUnconfiguredAiError(error)) {
      const fallback = synthesizeClientFallback(kind, trimmed);
      const ar = /[\u0600-\u06FF]|"language"\s*:\s*"ar"|modern business Arabic/i.test(trimmed);
      const schemaHint =
        kind === 'form'
          ? '{"name":"string","description":"string","fields":[{"label":"string","type":"text|email|tel|number|textarea|select|radio|checkbox","required":true,"placeholder":"string","options":["string"]}]}'
          : kind === 'website'
            ? '{"headline":"string","description":"string","cta":"string","benefits":["string","string","string"],"faq":[{"question":"string","answer":"string"}]}'
            : kind === 'funnel'
              ? '{"headline":"string","description":"string","cta":"string","benefits":["string","string","string"],"faq":[{"question":"string","answer":"string"}],"nextStep":"string","confirmation":"string"}'
              : '{"headline":"string","subheadline":"string","cta":"string","benefits":[{"title":"string","description":"string"}],"testimonials":[{"author":"string","role":"string","quote":"string"}],"formTitle":"string","formSubheadline":"string","formCta":"string","formFields":[{"label":"string","type":"text|email|tel|textarea|select","required":true,"placeholder":"string"}],"faq":[{"question":"string","answer":"string"}],"orderHeadline":"string","orderSummary":"string","thankYouHeadline":"string","thankYouBody":"string","nextActionCta":"string"}';

      try {
        const metered = await callBackend<{ text?: string }>(
          'agencyGosUsage',
          {
            action: 'copilot',
            payload: {
              text: `Generate a ${kind} builder draft strictly as a single raw JSON object (no markdown commentary) in ${ar ? 'Arabic' : 'English'} matching this schema: ${schemaHint}\n\nBrief:\n${trimmed}`,
              conversationId: `builder_${crypto.randomUUID().slice(0, 12)}`,
              thinkingLevel: 'medium',
              uiLanguage: ar ? 'ar' : 'en',
            },
          },
          85000
        );
        notifyCreditsChanged();
        const parsed = extractJson(metered?.text || '');
        return normalizeClientDraft(kind, parsed, fallback);
      } catch (meteredError) {
        if (isCreditExhaustedError(meteredError)) {
          throw new Error(backendError(meteredError));
        }
        throw new Error(backendError(meteredError));
      }
    }
    throw new Error(backendError(error));
  }
}
