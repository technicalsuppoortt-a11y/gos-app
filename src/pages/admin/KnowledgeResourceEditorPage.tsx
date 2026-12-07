import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { doc, onSnapshot } from 'firebase/firestore';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Check,
  Coins,
  Eye,
  FileCheck2,
  FileText,
  HelpCircle,
  LayoutTemplate,
  LoaderCircle,
  PenTool,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  UploadCloud,
  Wand2,
} from 'lucide-react';
import type { RootState } from '../../store';
import {
  deleteAdminBusinessAsset,
  formatBytesLabel,
  generateKnowledgeResourceDraft,
  saveAdminKnowledgeResource,
  useSharedAdminBusinessAssets,
  type KnowledgeCreationMode,
  type KnowledgeFaqItem,
  type KnowledgeResourceStatus,
  type KnowledgeResourceType,
  type KnowledgeSectionItem,
} from '../../backend/adminBusinessAssets';
import { useCredits } from '../../backend/credits';
import { creditRule, type CreditSettings } from '../../../functions/credit-actions.js';
import { BASelect } from './BASelect';
import { useBAText } from './businessAssetsI18n';
import { showToast } from '../../utils/toast';
import { backendError, primaryDb } from '../../backend/firebase';
import './admin-workspace.css';
import '../settings/settings-controls.css';
import './business-assets.css';

interface ReadyKnowledgeTemplate {
  id: string;
  resourceType: KnowledgeResourceType;
  badge: { ar: string; en: string };
  title: { ar: string; en: string };
  description: { ar: string; en: string };
  sections: Array<{ heading: { ar: string; en: string }; body: { ar: string; en: string } }>;
  faqs: Array<{ q: { ar: string; en: string }; a: { ar: string; en: string } }>;
}

const READY_KNOWLEDGE_TEMPLATES: ReadyKnowledgeTemplate[] = [
  {
    id: 'onboarding-guide',
    resourceType: 'getting_started',
    badge: { ar: 'دليل ترحيبي', en: 'Onboarding' },
    title: { ar: 'دليل البدء السريع للعملاء', en: 'Client Onboarding & Getting Started Guide' },
    description: {
      ar: 'خطوات واضحة للانطلاق السريع مع الخدمة وتجهيز الحساب وتحقيق أفضل النتائج من اليوم الأول.',
      en: 'Step-by-step onboarding instructions to help new clients launch smoothly from day one.',
    },
    sections: [
      {
        heading: { ar: '1. مرحباً بك — كيف نبدأ معاً', en: '1. Welcome & Kickoff Overview' },
        body: {
          ar: 'بمجرد تأكيد اشتراكك أو طلبك، يصلك بريد التفعيل مع بيانات الوصول المباشر ولوحة المتابعة الخاصة بك.',
          en: 'Once your order or registration is confirmed, you receive instant access credentials and your kickoff checklist.',
        },
      },
      {
        heading: { ar: '2. تجهيز متطلبات المشروع والهوية', en: '2. Preparing Your Brand & Project Inputs' },
        body: {
          ar: 'يرجى تزويدنا بالشعار الرسمي، الألوان المعتمدة، وأهداف الحملة أو الموقع عبر نموذج التجهيز المرفق.',
          en: 'Share your primary brand logo, preferred color palette, and core goals using our intake form so our team can tailor everything accurately.',
        },
      },
      {
        heading: { ar: '3. المراجعة، الاعتماد، والإطلاق', en: '3. Review, Approval & Go-Live' },
        body: {
          ar: 'نشارك معك رابط معاينة حية لمراجعة كافة التفاصيل قبل النشر النهائي على النطاق الرسمي.',
          en: 'We share an interactive preview link so you can review every page and flow before final publication on your live domain.',
        },
      },
    ],
    faqs: [
      {
        q: { ar: 'كم يستغرق تجهيز الحساب بالكامل؟', en: 'How long does initial setup take?' },
        a: {
          ar: 'يتم التفعيل الأولي فوراً، وتكتمل إعدادات التخصيص خلال 24 إلى 48 ساعة عمل.',
          en: 'Initial workspace provisioning is immediate, and tailored customization completes within 24–48 business hours.',
        },
      },
    ],
  },
  {
    id: 'faq-pack',
    resourceType: 'faq',
    badge: { ar: 'أسئلة شائعة', en: 'FAQ Pack' },
    title: { ar: 'الأسئلة الشائعة حول المنتجات والخدمات', en: 'Frequently Asked Questions (FAQ)' },
    description: {
      ar: 'إجابات وافية على أكثر استفسارات العملاء شيوعاً حول الباقات، الدفع، الدعم، والتسليم.',
      en: 'Clear, conversion-boosting answers to the most common customer questions about pricing, delivery, and support.',
    },
    sections: [
      {
        heading: { ar: 'مركز مساعدة العملاء', en: 'Customer Help & Clarifications' },
        body: {
          ar: 'جمعنا لك هنا أهم الأسئلة المتكررة مع إجابات مختصرة ومباشرة لتسهيل اتخاذ قرارك بثقة.',
          en: 'Below you will find concise answers to the questions our clients ask most before getting started.',
        },
      },
    ],
    faqs: [
      {
        q: { ar: 'ما طرق الدفع المتاحة والمعتمدة؟', en: 'Which payment methods do you accept?' },
        a: {
          ar: 'ندعم البطاقات البنكية العالمية والمحلية وبوابات الدفع الإلكتروني المشفرة بالكامل.',
          en: 'We accept major credit/debit cards and encrypted regional and international payment gateways.',
        },
      },
      {
        q: { ar: 'هل يمكنني ترقية الباقة أو تعديل الخدمة لاحقاً؟', en: 'Can I upgrade or adjust my plan later?' },
        a: {
          ar: 'نعم، يمكنك الترقية أو إضافة مزايا جديدة في أي وقت مع احتساب تلقائي للفارق.',
          en: 'Yes, you can upgrade your plan or add extra modules anytime with seamless prorated billing.',
        },
      },
      {
        q: { ar: 'كيف أتواصل مع فريق الدعم الفني؟', en: 'How do I reach customer support?' },
        a: {
          ar: 'عبر محادثة الدعم المباشرة أو نموذج التواصل، ويتم الرد خلال ساعات العمل الرسمية.',
          en: 'Reach us via live support chat or our contact form for priority assistance throughout business hours.',
        },
      },
    ],
  },
  {
    id: 'privacy-policy',
    resourceType: 'privacy_policy',
    badge: { ar: 'قانوني وخصوصية', en: 'Compliance' },
    title: { ar: 'سياسة الخصوصية وحماية البيانات', en: 'Privacy & Data Protection Policy' },
    description: {
      ar: 'توضيح رسمي لكيفية جمع البيانات الشخصية واستخدامها وتخزينها وحمايتها وفق أعلى المعايير.',
      en: 'Transparent disclosure covering how customer data is collected, processed, stored, and safeguarded.',
    },
    sections: [
      {
        heading: { ar: '1. البيانات التي نقوم بجمعها', en: '1. Information We Collect' },
        body: {
          ar: 'نجمع فقط البيانات الضرورية لتقديم الخدمة مثل الاسم، البريد الإلكتروني، رقم التواصل، وتفاصيل الطلب التي تدخلها طواعية.',
          en: 'We collect only the information required to deliver our services, including your name, email address, phone number, and order details.',
        },
      },
      {
        heading: { ar: '2. كيفية استخدام البيانات وحمايتها', en: '2. How We Use & Protect Your Data' },
        body: {
          ar: 'تُستخدم بياناتك حصرياً لتنفيذ طلباتك وتحسين تجربتك، وتُحفظ عبر قنوات مشفرة ولا يتم بيعها لأي طرف ثالث.',
          en: 'Your information is used strictly for service fulfillment and account communication, protected with industry-standard encryption, and never sold to third parties.',
        },
      },
      {
        heading: { ar: '3. حقوق المستخدم وطلب الحذف', en: '3. Your Privacy Rights' },
        body: {
          ar: 'يحق لك في أي وقت طلب الاطلاع على بياناتك المسجلة أو تحديثها أو حذفها بالتواصل مع فريقنا.',
          en: 'You may request access to, correction of, or deletion of your personal records at any time by contacting our privacy team.',
        },
      },
    ],
    faqs: [],
  },
  {
    id: 'terms-of-use',
    resourceType: 'terms_of_use',
    badge: { ar: 'شروط وأحكام', en: 'Legal Terms' },
    title: { ar: 'شروط الاستخدام واتفاقية مستوى الخدمة', en: 'Terms of Use & Service Agreement' },
    description: {
      ar: 'الأحكام التنظيمية وحقوق والتزامات الطرفين عند استخدام الموقع أو شراء المنتجات والخدمات.',
      en: 'Standard contractual terms governing platform access, purchases, intellectual property, and user responsibilities.',
    },
    sections: [
      {
        heading: { ar: '1. قبول الشروط ونطاق الخدمة', en: '1. Acceptance of Terms & Scope' },
        body: {
          ar: 'باستخدامك لهذا الموقع أو إتمام عملية الحجز أو الشراء، فإنك توافق على الالتزام بالشروط والأحكام الموضحة في هذه الوثيقة.',
          en: 'By accessing our website, booking a session, or completing a purchase, you agree to abide by the terms outlined in this agreement.',
        },
      },
      {
        heading: { ar: '2. المدفوعات، التسليم، وحقوق الملكية', en: '2. Billing, Delivery & Intellectual Property' },
        body: {
          ar: 'تُسلّم المنتجات الرقمية والخدمات وفق الجدول الموضح في صفحة العرض، وتظل حقوق الملكية الفكرية للمحتوى محفوظة.',
          en: 'Services and digital deliverables are provided per the schedule stated on the offer page. All proprietary materials remain protected under intellectual property law.',
        },
      },
    ],
    faqs: [],
  },
  {
    id: 'best-practices',
    resourceType: 'best_practices',
    badge: { ar: 'دليل احترافي', en: 'Playbook' },
    title: { ar: 'أفضل الممارسات لمضاعفة معدل التحويل', en: 'Best Practices for High-Converting Pages' },
    description: {
      ar: 'توصيات عملية مجربة لتحسين تجربة الزائر ورفع نتائج صفحات الهبوط والنماذج والحجوزات.',
      en: 'Actionable guidelines for structuring offers, headlines, social proof, and forms that convert consistently.',
    },
    sections: [
      {
        heading: { ar: '1. وضوح القيمة في القسم الأول (Hero)', en: '1. Crystal-Clear Above-the-Fold Value' },
        body: {
          ar: 'ابدأ بعنوان يركز على النتيجة النهائية للعميل مع زر إجراء واضح ومباشر دون تشتيت.',
          en: 'Lead with an outcome-driven headline, concise supporting proof, and one unmistakable primary call-to-action.',
        },
      },
      {
        heading: { ar: '2. تبسيط حقول النماذج وبناء الثقة', en: '2. Frictionless Forms & Trust Signals' },
        body: {
          ar: 'اطلب فقط الحقول الأساسية (3–4 حقول كحد أقصى) وأضف شهادات عملاء حقيقية وضمان واضح بجانب النموذج.',
          en: 'Keep lead capture forms to 3–4 essential fields and place verified client testimonials and guarantees right next to the submit button.',
        },
      },
    ],
    faqs: [],
  },
  {
    id: 'refund-delivery',
    resourceType: 'guide',
    badge: { ar: 'سياسات المتجر', en: 'Commerce Policy' },
    title: { ar: 'سياسة الاسترجاع والاستبدال والتسليم', en: 'Refund, Cancellation & Delivery Policy' },
    description: {
      ar: 'سياسة شفافة للمنتجات الرقمية والمادية والحجوزات جاهزة للإدراج في صفحات المنتجات والدفع.',
      en: 'Clear refund, rescheduling, and fulfillment policy ready to attach to product checkouts and booking pages.',
    },
    sections: [
      {
        heading: { ar: '1. مواعيد التسليم والتفعيل', en: '1. Fulfillment & Delivery Timelines' },
        body: {
          ar: 'المنتجات الرقمية تُسلّم فور إتمام الدفع، بينما تُشحن المنتجات المادية خلال 2–5 أيام عمل مع رقم تتبع.',
          en: 'Digital products unlock immediately after payment confirmation. Physical orders ship within 2–5 business days with tracking details.',
        },
      },
      {
        heading: { ar: '2. شروط الاسترجاع أو إعادة الجدولة', en: '2. Refunds & Appointment Rescheduling' },
        body: {
          ar: 'يمكن طلب الاسترجاع خلال 14 يوماً وفق شروط العرض، ويمكن تعديل موعد الحجز مجاناً قبل 24 ساعة من الموعد.',
          en: 'Eligible refund requests are accepted within 14 days of purchase, and bookings may be rescheduled free of charge up to 24 hours in advance.',
        },
      },
    ],
    faqs: [],
  },
];

function parseUploadedDocumentText(rawText: string, fallbackHeading: string): {
  summary: string;
  sections: KnowledgeSectionItem[];
} {
  const normalized = rawText
    .replace(/\r\n/g, '\n')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .trim();

  if (!normalized) {
    return {
      summary: '',
      sections: [{ id: 'sec-1', heading: fallbackHeading, body: '' }],
    };
  }

  // Strip HTML tags gracefully if HTML uploaded
  const isHtml = /<\/?(h[1-6]|p|div|article|section|body)\b/i.test(normalized);
  const workingText = isHtml
    ? normalized
        .replace(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi, '\n## $1\n')
        .replace(/<\/(p|div|li|section|article|br)>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
    : normalized;

  // Split by Markdown headings (# / ## / ###) if present
  const lines = workingText.split('\n');
  const sections: KnowledgeSectionItem[] = [];
  let currentHeading = '';
  let currentBody: string[] = [];

  const flush = () => {
    const body = currentBody.join('\n').trim();
    if (currentHeading || body) {
      sections.push({
        id: `sec-${sections.length + 1}-${crypto.randomUUID().slice(0, 4)}`,
        heading: currentHeading || `${fallbackHeading} (${sections.length + 1})`,
        body: body.slice(0, 4000),
      });
    }
    currentHeading = '';
    currentBody = [];
  };

  for (const line of lines) {
    const headingMatch = line.match(/^#{1,3}\s+(.+)$/);
    if (headingMatch) {
      flush();
      currentHeading = headingMatch[1].trim();
    } else {
      currentBody.push(line);
    }
  }
  flush();

  if (sections.length <= 1 && workingText.length > 0 && !/^#{1,3}\s+/m.test(workingText)) {
    const blocks = workingText
      .split(/\n{2,}/)
      .map(b => b.trim())
      .filter(Boolean);
    const chunked: KnowledgeSectionItem[] = blocks.slice(0, 8).map((block, idx) => {
      const firstLineEnd = block.indexOf('\n');
      if (firstLineEnd > 0 && firstLineEnd < 90) {
        return {
          id: `sec-${idx + 1}`,
          heading: block.slice(0, firstLineEnd).trim(),
          body: block.slice(firstLineEnd + 1).trim(),
        };
      }
      return {
        id: `sec-${idx + 1}`,
        heading: idx === 0 ? fallbackHeading : `${fallbackHeading} — ${idx + 1}`,
        body: block,
      };
    });
    return {
      summary: blocks[0]?.slice(0, 260) || '',
      sections: chunked.length ? chunked : [{ id: 'sec-1', heading: fallbackHeading, body: workingText.slice(0, 4000) }],
    };
  }

  const firstBody = sections[0]?.body || '';
  return {
    summary: firstBody.split('\n')[0]?.slice(0, 260) || '',
    sections: sections.slice(0, 12),
  };
}

export function KnowledgeResourceEditorPage() {
  const navigate = useNavigate();
  const { resourceId } = useParams<{ resourceId?: string }>();
  const isEditMode = Boolean(resourceId);

  const tenantId = useSelector((state: RootState) => state.auth.tenant?.id);
  const userId = useSelector((state: RootState) => state.auth.user?.id);
  const role = useSelector((state: RootState) => state.auth.role);
  const impersonation = useSelector((state: RootState) => state.auth.impersonation);

  const { ar, dir, uiLang, t, tr } = useBAText();
  const adminUid = userId || tenantId || '';
  const effectiveTenantId = tenantId || adminUid;

  const hub = useSharedAdminBusinessAssets(effectiveTenantId);
  const existingRecord = useMemo(
    () =>
      resourceId
        ? hub.knowledgeResources.find(item => item.id === resourceId) || null
        : null,
    [hub.knowledgeResources, resourceId],
  );

  const [mode, setMode] = useState<KnowledgeCreationMode>('scratch');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [resourceType, setResourceType] = useState<KnowledgeResourceType>('getting_started');
  const [workspaceLabel, setWorkspaceLabel] = useState('');
  const [status, setStatus] = useState<KnowledgeResourceStatus>('Published');
  const [externalUrl, setExternalUrl] = useState('');
  const [sections, setSections] = useState<KnowledgeSectionItem[]>([
    { id: 'sec-1', heading: '', body: '' },
  ]);
  const [faqItems, setFaqItems] = useState<KnowledgeFaqItem[]>([]);

  // Mode 1: Upload From Browser state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [localPdfPreviewUrl, setLocalPdfPreviewUrl] = useState<string>('');
  const [isDragging, setIsDragging] = useState(false);
  const [parsingFile, setParsingFile] = useState(false);

  // Mode 4: Build with Copilot AI + Live Credits state
  const creditsBalance = useCredits();
  const [creditSettings, setCreditSettings] = useState<CreditSettings | null>(null);
  const [aiTopic, setAiTopic] = useState('');
  const [aiAudience, setAiAudience] = useState('');
  const [aiTone, setAiTone] = useState('Professional & Clear');
  const [generatingAi, setGeneratingAi] = useState(false);
  const [lastCreditCharge, setLastCreditCharge] = useState<{
    deducted: number;
    remaining: number | null;
  } | null>(null);

  useEffect(() => {
    const unsub = onSnapshot(
      doc(primaryDb, 'billingSettings', 'creditWeights'),
      snap => {
        setCreditSettings(snap.exists() ? (snap.data() as CreditSettings) : null);
      },
      () => setCreditSettings(null),
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!uploadedFile || uploadedFile.type !== 'application/pdf') {
      setLocalPdfPreviewUrl('');
      return;
    }
    const objUrl = URL.createObjectURL(uploadedFile);
    setLocalPdfPreviewUrl(objUrl);
    return () => {
      URL.revokeObjectURL(objUrl);
    };
  }, [uploadedFile]);

  const copilotCreditCost = Math.max(
    1,
    creditRule('copilot_chat', creditSettings?.rules).weight || 2,
  );
  const hasInsufficientCredits =
    creditsBalance !== null && creditsBalance < copilotCreditCost;

  // Form persistence state
  const [hydratedId, setHydratedId] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isEditMode) {
      setWorkspaceLabel(
        ar ? 'مساحة العمل الرئيسية' : 'Main Workspace',
      );
      return;
    }
    if (existingRecord && hydratedId !== existingRecord.id) {
      setHydratedId(existingRecord.id);
      setMode(existingRecord.creationMode || 'scratch');
      setName(existingRecord.name || '');
      setDescription(existingRecord.description || '');
      setResourceType(existingRecord.resourceType || 'guide');
      setWorkspaceLabel(
        existingRecord.workspaceLabel ||
          (ar ? 'مساحة العمل الرئيسية' : 'Main Workspace'),
      );
      setStatus(existingRecord.status === 'Draft' ? 'Draft' : 'Published');
      setExternalUrl(existingRecord.externalUrl || '');
      setSections(
        existingRecord.sections?.length
          ? existingRecord.sections
          : [{ id: 'sec-1', heading: existingRecord.name, body: existingRecord.description || '' }],
      );
      setFaqItems(existingRecord.faqItems || []);
    }
  }, [isEditMode, existingRecord, hydratedId, ar]);

  // Strictly scoped to Admin (redirect raw Super Admin)
  if (role === 'SUPER_ADMIN' && !impersonation) {
    return <Navigate to="/super-admin" replace />;
  }

  const BackArrow = ar ? ArrowRight : ArrowLeft;

  const resourceTypeOptions = [
    {
      value: 'getting_started',
      label: tr('Getting Started Guide', 'دليل البدء', 'Startgids', 'Startleitfaden'),
    },
    {
      value: 'faq',
      label: tr('FAQ (Questions & Answers)', 'الأسئلة الشائعة', 'FAQ', 'FAQ'),
    },
    {
      value: 'privacy_policy',
      label: tr('Privacy Policy', 'سياسة الخصوصية', 'Privacybeleid', 'Datenschutzerklärung'),
    },
    {
      value: 'terms_of_use',
      label: tr('Terms of Use', 'شروط الاستخدام', 'Gebruiksvoorwaarden', 'Nutzungsbedingungen'),
    },
    {
      value: 'best_practices',
      label: tr('Best Practices Playbook', 'أفضل الممارسات', 'Best practices', 'Best Practices'),
    },
    {
      value: 'guide',
      label: tr('General Article / Reference', 'مقالة / وثيقة مرجعية', 'Artikel / Document', 'Artikel / Dokument'),
    },
  ];

  const aiToneOptions = [
    {
      value: 'Professional & Clear',
      label: tr('Professional & Clear', 'احترافي وواضح', 'Professioneel & Helder', 'Professionell & Klar'),
    },
    {
      value: 'Warm & Welcoming',
      label: tr('Warm & Welcoming', 'ترحيبي وودود', 'Warm & Gastvrij', 'Freundlich & Einladend'),
    },
    {
      value: 'Formal & Legal',
      label: tr('Formal & Compliance-Ready', 'رسمي وقانوني دقيق', 'Formeel & Juridisch', 'Formell & Rechtssicher'),
    },
    {
      value: 'Actionable & Concise',
      label: tr('Actionable & Step-by-Step', 'عملي ومباشر خطوة بخطوة', 'Praktisch & Beknopt', 'Praxisnah & Kompakt'),
    },
  ];

  const creationModes: Array<{
    id: KnowledgeCreationMode;
    title: string;
    subtitle: string;
    Icon: React.ElementType;
  }> = [
    {
      id: 'upload',
      title: tr('Upload From Browser', 'رفع ملف من المتصفح', 'Uploaden vanuit browser', 'Aus Browser hochladen'),
      subtitle: tr(
        'Upload PDF, Markdown, TXT, or HTML & store securely',
        'رفع ملف PDF أو TXT أو Markdown مع استخراج الأقسام وحفظ الملف الأصلي',
        'Upload PDF, TXT of Markdown naar Bedrijfsmiddelen',
        'PDF, TXT oder Markdown hochladen & speichern',
      ),
      Icon: UploadCloud,
    },
    {
      id: 'scratch',
      title: tr('From Scratch', 'إنشاء من الصفر', 'Vanaf nul opbouwen', 'Von Grund auf erstellen'),
      subtitle: tr(
        'Author structured sections, policies & FAQs manually',
        'كتابة وتنظيم الأقسام والفقرات والأسئلة الشائعة بحرية كاملة',
        'Schrijf zelf gestructureerde secties en FAQ’s',
        'Strukturierte Abschnitte & FAQs frei verfassen',
      ),
      Icon: PenTool,
    },
    {
      id: 'template',
      title: tr('Use Ready Template', 'استخدام قالب جاهز', 'Klaar sjabloon gebruiken', 'Fertige Vorlage nutzen'),
      subtitle: tr(
        'Start from Onboarding, FAQ, Privacy, Terms, or Best Practices',
        'ابدأ من قوالب دليل البدء أو الأسئلة الشائعة أو الخصوصية والشروط',
        'Start vanuit Onboarding, FAQ, Privacy of Voorwaarden',
        'Onboarding, FAQ, Datenschutz oder AGB als Vorlage',
      ),
      Icon: LayoutTemplate,
    },
    {
      id: 'ai',
      title: tr('Build with AI', 'الإنشاء بالذكاء الاصطناعي', 'Bouwen met AI', 'Mit KI erstellen'),
      subtitle: tr(
        'Draft structured sections & FAQs with AI, then review & publish',
        'توليد مسودة متكاملة بالأقسام والأسئلة بالذكاء الاصطناعي لمراجعتها ونشرها',
        'Genereer secties & FAQ’s met AI en publiceer',
        'Abschnitte & FAQs per KI entwerfen & veröffentlichen',
      ),
      Icon: Wand2,
    },
  ];

  const handleBrowserFileSelected = async (picked: File | null) => {
    if (!picked) return;
    setError('');

    const maxBytes = 10 * 1024 * 1024;
    if (picked.size > maxBytes) {
      setError(
        tr(
          'File size exceeds the 10 MB limit. Please choose a smaller document.',
          'حجم الملف يتجاوز الحد المسموح (10 ميجابايت). يرجى اختيار ملف أصغر.',
        ),
      );
      return;
    }

    setUploadedFile(picked);
    const derivedTitle = picked.name
      .replace(/\.[^/.]+$/, '')
      .replace(/[-_]+/g, ' ')
      .trim()
      .slice(0, 160);
    if (!name.trim()) {
      setName(derivedTitle);
    }

    const lowerName = picked.name.toLowerCase();
    const isTextReadable =
      picked.type.startsWith('text/') ||
      /\.(txt|md|markdown|html|htm|csv|json)$/i.test(lowerName);

    if (isTextReadable) {
      setParsingFile(true);
      try {
        const text = await picked.text();
        const parsed = parseUploadedDocumentText(
          text,
          derivedTitle || tr('Imported Document', 'مستند مستورد'),
        );
        if (parsed.summary && !description.trim()) {
          setDescription(parsed.summary);
        }
        if (parsed.sections.length > 0) {
          setSections(parsed.sections);
        }
        showToast.success(
          tr(
            `Extracted ${parsed.sections.length} editable section(s) from "${picked.name}".`,
            `تم استخراج ${parsed.sections.length} أقسام قابلة للتعديل من "${picked.name}".`,
          ),
        );
      } catch {
        /* keep file queued for upload even if text read fails */
      } finally {
        setParsingFile(false);
      }
    } else {
      // PDF or binary doc: seed a clean overview section if sections are currently blank
      if (sections.length === 1 && !sections[0].heading.trim() && !sections[0].body.trim()) {
        setSections([
          {
            id: 'sec-1',
            heading: derivedTitle || tr('Document Overview', 'نظرة عامة على المستند'),
            body: tr(
              `Attached reference document: ${picked.name} (${formatBytesLabel(picked.size)}). Add key highlights or summary notes below for instant insertion across builders.`,
              `مستند مرجعي مرفق: ${picked.name} (${formatBytesLabel(picked.size)}). يمكنك إضافة ملخص أو أبرز النقاط أدناه لسهولة إدراجها في القوالب والمواقع.`,
            ),
          },
        ]);
      }
      if (!description.trim()) {
        setDescription(
          tr(
            `Uploaded reference file (${picked.name} · ${formatBytesLabel(picked.size)}).`,
            `ملف معرفي مرفق (${picked.name} · ${formatBytesLabel(picked.size)}).`,
          ),
        );
      }
      showToast.success(
        tr(
          `"${picked.name}" validated and ready to upload and save.`,
          `تم التحقق من "${picked.name}" وهو جاهز للرفع والحفظ.`,
          `"${picked.name}" is klaar om op te slaan.`,
          `"${picked.name}" ist bereit zum Speichern.`,
        ),
      );
    }
  };

  const applyReadyTemplate = (tpl: ReadyKnowledgeTemplate) => {
    const langKey = ar ? 'ar' : 'en';
    setSelectedTemplateId(tpl.id);
    setResourceType(tpl.resourceType);
    setName(tpl.title[langKey]);
    setDescription(tpl.description[langKey]);
    setSections(
      tpl.sections.map((s, idx) => ({
        id: `sec-${idx + 1}-${crypto.randomUUID().slice(0, 4)}`,
        heading: s.heading[langKey],
        body: s.body[langKey],
      })),
    );
    setFaqItems(
      tpl.faqs.map((f, idx) => ({
        id: `faq-${idx + 1}-${crypto.randomUUID().slice(0, 4)}`,
        question: f.q[langKey],
        answer: f.a[langKey],
      })),
    );
    showToast.success(
      tr(
        `Applied "${tpl.title.en}" template — customize any section below!`,
        `تم تطبيق قالب "${tpl.title.ar}" — يمكنك تخصيص أي قسم بحرية قبل النشر!`,
      ),
    );
  };

  const handleGenerateWithAI = async () => {
    if (generatingAi) return;
    setError('');
    setGeneratingAi(true);
    try {
      const draft = await generateKnowledgeResourceDraft({
        topic: aiTopic,
        resourceType,
        audience: aiAudience,
        tone: aiTone,
        language: uiLang,
      });
      setName(draft.name);
      setDescription(draft.description);
      if (draft.sections.length > 0) {
        setSections(draft.sections);
      }
      setFaqItems(draft.faqItems);
      setLastCreditCharge({
        deducted: draft.creditsDeducted,
        remaining: draft.remainingCredits,
      });
      const creditNote =
        draft.creditsDeducted > 0
          ? ar
            ? ` (تم خصم ${draft.creditsDeducted} رصيد${draft.remainingCredits !== null ? ` · المتبقي ${new Intl.NumberFormat('en-US').format(draft.remainingCredits)}` : ''})`
            : ` (${draft.creditsDeducted} credits used${draft.remainingCredits !== null ? ` · ${new Intl.NumberFormat('en-US').format(draft.remainingCredits)} left` : ''})`
          : '';
      showToast.success(
        tr(
          `Copilot AI draft generated!${creditNote}`,
          `تم توليد المسودة عبر Copilot AI بنجاح!${creditNote}`,
          `Concept gegenereerd met Copilot AI!${creditNote}`,
          `Entwurf mit Copilot AI erstellt!${creditNote}`,
        ),
      );
    } catch (err) {
      const msg = backendError(err);
      setError(msg);
      showToast.error(msg);
    } finally {
      setGeneratingAi(false);
    }
  };

  const moveSection = (idx: number, delta: -1 | 1) => {
    setSections(prev => {
      const target = idx + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const handleSaveResource = async (
    e: React.FormEvent,
    overrideStatus?: KnowledgeResourceStatus,
  ) => {
    e.preventDefault();
    if (saving) return;
    setError('');
    setSaving(true);
    try {
      const targetStatus = overrideStatus || status;
      await saveAdminKnowledgeResource({
        adminUid,
        tenantId: effectiveTenantId,
        existingId:
          existingRecord?.id && !existingRecord.id.startsWith('legacy-')
            ? existingRecord.id
            : undefined,
        name,
        description,
        resourceType,
        creationMode: mode,
        workspaceLabel,
        status: targetStatus,
        sections,
        faqItems,
        externalUrl,
        file: uploadedFile,
        sourceFileName: existingRecord?.sourceFileName,
        sourceFileSizeLabel: existingRecord?.sourceFileSizeLabel,
      });
      if (existingRecord?.isLegacyTenantAsset && existingRecord.legacyTenantId) {
        await deleteAdminBusinessAsset(
          { ...existingRecord, storagePath: undefined },
          adminUid,
        ).catch(() => {});
      }
      showToast.success(
        isEditMode
          ? tr(
              'Knowledge resource updated successfully.',
              'تم تحديث المورد المعرفي بنجاح.',
              'Kennisbron succesvol bijgewerkt.',
              'Wissensressource erfolgreich aktualisiert.',
            )
          : targetStatus === 'Published'
            ? tr(
                'Knowledge resource published & shared across builders!',
                'تم نشر المورد المعرفي وإتاحته في القوالب وأدوات مستخدمي الوكالة!',
              )
            : tr(
                'Knowledge resource saved as Draft.',
                'تم حفظ المورد المعرفي كمسودة.',
              ),
      );
      navigate('/admin/business-assets?tab=knowledge');
    } catch (err) {
      setError(backendError(err));
    } finally {
      setSaving(false);
    }
  };

  const aiQuickPrompts = ar
    ? [
        'دليل ترحيب متكامل لعملاء وكالة التسويق الرقمي مع خطوات التسليم',
        'سياسة خصوصية وحماية بيانات متوافقة مع المتاجر وصفحات الهبوط',
        'الأسئلة الشائعة لخدمة الاستشارات والحجوزات عبر الإنترنت',
        'شروط الاستخدام وسياسة الاسترجاع للمنتجات الرقمية والدورات',
      ]
    : [
        'Comprehensive client onboarding guide for a digital marketing agency',
        'GDPR-friendly privacy & data protection policy for websites and funnels',
        'Customer FAQ covering online bookings, payments, and rescheduling',
        'Terms of service & refund policy for digital products and courses',
      ];

  return (
    <div className="adm-workspace workspace-customization-panel">
      <div className="ba-hub ba-kr-page" dir={dir}>
        {/* Breadcrumb & Page Top Header */}
        <header className="ba-kr-page-header">
          <div className="ba-kr-header-start">
            <Link
              to="/admin/business-assets?tab=knowledge"
              className="ba-btn sm subtle ba-kr-back-btn"
            >
              <BackArrow size={14} className="ba-no-rtl-flip" />
              <span>
                {tr(
                  'Back to Knowledge Resources',
                  'العودة إلى الموارد المعرفية',
                  'Terug naar Kennisbronnen',
                  'Zurück zu Wissensressourcen',
                )}
              </span>
            </Link>

            <nav className="ba-kr-breadcrumbs" aria-label="Breadcrumb">
              <Link to="/admin/business-assets">{t('pageTitle')}</Link>
              <span>/</span>
              <Link to="/admin/business-assets?tab=knowledge">
                {t('subTabKnowledge')}
              </Link>
              <span>/</span>
              <strong>
                {isEditMode
                  ? tr('Edit Resource', 'تعديل مورد معرفي', 'Bron bewerken', 'Ressource bearbeiten')
                  : tr('Add New Knowledge Resource', 'إضافة مورد معرفي جديد', 'Nieuwe kennisbron', 'Neue Wissensressource')}
              </strong>
            </nav>

            <div className="ba-kr-title-row">
              <span className="ba-title-glyph">
                <BookOpen size={21} />
              </span>
              <div>
                <h1>
                  {isEditMode
                    ? tr(
                        'Edit Knowledge Resource',
                        'تعديل المورد المعرفي',
                        'Kennisbron bewerken',
                        'Wissensressource bearbeiten',
                      )
                    : tr(
                        'Add New Knowledge Resource',
                        'إضافة مورد معرفي جديد',
                        'Nieuwe kennisbron toevoegen',
                        'Neue Wissensressource erstellen',
                      )}
                </h1>
                <p>
                  {tr(
                    'Published resources become immediately reusable when creating Admin Templates and when Agency users build Products, Websites, Funnels, Forms, or Bookings.',
                    'الموارد المنشورة تصبح متاحة فوراً للإدراج عند إنشاء قوالب الأدمين ولدى مستخدمي الوكالات في المنتجات والمواقع والفانل والنماذج والحجوزات.',
                    'Gepubliceerde bronnen zijn direct bruikbaar in sjablonen en alle Agency user-builders.',
                    'Veröffentlichte Ressourcen sind sofort in Admin-Vorlagen und allen Agency-User-Buildern einsetzbar.',
                  )}
                </p>
              </div>
            </div>
          </div>

          <div className="ba-kr-header-actions">
            <button
              type="button"
              className="ba-btn subtle"
              disabled={saving}
              onClick={() => navigate('/admin/business-assets?tab=knowledge')}
            >
              {tr('Cancel', 'إلغاء', 'Annuleren', 'Abbrechen')}
            </button>
            <button
              type="button"
              className="ba-btn"
              disabled={saving || !name.trim()}
              onClick={e => void handleSaveResource(e, 'Draft')}
            >
              <FileText size={15} />
              <span>
                {tr('Save as Draft', 'حفظ كمسودة', 'Opslaan als concept', 'Als Entwurf speichern')}
              </span>
            </button>
            <button
              type="submit"
              form="ba-knowledge-editor-form"
              className="ba-btn primary"
              disabled={saving}
            >
              {saving ? (
                <>
                  <LoaderCircle size={15} className="animate-spin" />
                  <span>{tr('Saving...', 'جارٍ الحفظ...', 'Opslaan...', 'Speichert...')}</span>
                </>
              ) : (
                <>
                  <FileCheck2 size={15} />
                  <span>
                    {status === 'Published'
                      ? tr(
                          'Publish & Save Resource',
                          'نشر وحفظ المورد المعرفي',
                          'Publiceren & opslaan',
                          'Veröffentlichen & speichern',
                        )
                      : tr(
                          'Save Resource',
                          'حفظ المورد المعرفي',
                          'Bron opslaan',
                          'Ressource speichern',
                        )}
                  </span>
                </>
              )}
            </button>
          </div>
        </header>

        {/* 4 Clear Creation Mode Switcher Cards */}
        <section
          className="ba-kr-modes-section"
          aria-label={tr('Creation Method', 'طريقة الإنشاء')}
        >
          <div className="ba-kr-modes-grid">
            {creationModes.map(({ id, title, subtitle, Icon }) => {
              const active = mode === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  className={`ba-kr-mode-card ${active ? 'is-active' : ''}`}
                  onClick={() => setMode(id)}
                >
                  <div className="ba-kr-mode-card-top">
                    <span className="ba-kr-mode-icon">
                      <Icon size={19} />
                    </span>
                    <span className="ba-kr-mode-check">
                      {active && <Check size={13} />}
                    </span>
                  </div>
                  <strong>{title}</strong>
                  <small>{subtitle}</small>
                </button>
              );
            })}
          </div>
        </section>

        {/* Mode-Specific Interactive Studio Banner (Upload / Template / AI) */}
        <AnimatePresence mode="wait">
          {mode === 'upload' && (
            <motion.section
              key="kr-mode-upload"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18 }}
              className="ba-kr-mode-panel"
            >
              <div className="ba-kr-panel-head">
                <UploadCloud size={18} />
                <div>
                  <h2>
                    {tr(
                      'Upload Existing Document From Browser',
                      'رفع ملف أو مستند معرفي من المتصفح',
                    )}
                  </h2>
                  <p>
                    {tr(
                      'Supports .PDF, .MD, .TXT, .HTML, and .CSV (up to 10 MB). Text & Markdown files automatically populate editable sections below, and the original file is saved in Business Assets.',
                      'يدعم ملفات PDF و Markdown و TXT و HTML (حتى 10 ميجابايت). يتم استخراج الأقسام تلقائياً من الملفات النصية لتعديلها مع حفظ النسخة الأصلية بأمان في أصول الأعمال.',
                      'Ondersteunt .PDF, .MD, .TXT en .HTML (tot 10 MB) met automatische sectie-extractie.',
                      'Unterstützt .PDF, .MD, .TXT und .HTML (bis 10 MB) mit automatischer Abschnittsextraktion.',
                    )}
                  </p>
                </div>
              </div>

              <div
                className={`ba-dropzone ${isDragging ? 'is-dragging' : ''}`}
                onDragOver={e => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={e => {
                  e.preventDefault();
                  setIsDragging(false);
                  const dropped = e.dataTransfer.files?.[0] ?? null;
                  if (dropped) void handleBrowserFileSelected(dropped);
                }}
                onClick={() => fileInputRef.current?.click()}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  hidden
                  accept=".pdf,.txt,.md,.markdown,.html,.htm,.csv,.json,application/pdf,text/plain,text/markdown,text/html"
                  onChange={e =>
                    void handleBrowserFileSelected(e.target.files?.[0] ?? null)
                  }
                />
                {parsingFile ? (
                  <div className="ba-dropzone-preview">
                    <LoaderCircle size={26} className="animate-spin" />
                    <strong>
                      {tr(
                        'Extracting document sections...',
                        'جارٍ قراءة المستند واستخراج الأقسام...',
                      )}
                    </strong>
                  </div>
                ) : uploadedFile ? (
                  <div
                    className="ba-dropzone-preview"
                    onClick={e => e.stopPropagation()}
                  >
                    <span className="ba-dropzone-orb">
                      <FileCheck2 size={24} />
                    </span>
                    <div>
                      <strong style={{ display: 'block', fontSize: 13.5 }}>
                        {uploadedFile.name}
                      </strong>
                      <small style={{ color: 'var(--ba-muted)', fontSize: 12 }}>
                        {formatBytesLabel(uploadedFile.size)} ·{' '}
                        {tr(
                          'Ready to upload & save',
                          'جاهز للرفع والحفظ عند النشر',
                          'Klaar om op te slaan',
                          'Bereit zum Speichern',
                        )}
                      </small>
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="ba-btn sm"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        {tr('Choose Another File', 'اختيار ملف آخر')}
                      </button>
                      <button
                        type="button"
                        className="ba-btn sm danger"
                        onClick={() => {
                          setUploadedFile(null);
                          if (fileInputRef.current) fileInputRef.current.value = '';
                        }}
                      >
                        {tr('Remove File', 'إزالة الملف')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <span className="ba-dropzone-orb">
                      <UploadCloud size={24} />
                    </span>
                    <div>
                      <strong style={{ display: 'block', fontSize: 14 }}>
                        {tr(
                          'Drag & drop your PDF, Markdown (.md), TXT, or HTML document here — or click to browse',
                          'اسحب وأفلت ملف PDF أو Markdown أو TXT أو HTML هنا، أو انقر للاختيار من جهازك',
                        )}
                      </strong>
                      <small style={{ color: 'var(--ba-muted)', fontSize: 12 }}>
                        {tr(
                          'Max 10 MB · Validated & saved securely in Business Assets',
                          'بحد أقصى 10 ميجابايت · يتم التحقق منه وحفظه بأمان في أصول الأعمال',
                          'Max 10 MB · Veilig opgeslagen in Bedrijfsmiddelen',
                          'Max. 10 MB · Sicher gespeichert in den Geschäftsressourcen',
                        )}
                      </small>
                    </div>
                  </>
                )}
              </div>
            </motion.section>
          )}

          {mode === 'template' && (
            <motion.section
              key="kr-mode-template"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18 }}
              className="ba-kr-mode-panel"
            >
              <div className="ba-kr-panel-head">
                <LayoutTemplate size={18} />
                <div>
                  <h2>
                    {tr(
                      'Choose a Ready Knowledge Template',
                      'اختر قالباً معرفياً جاهزاً للبدء الفوري',
                    )}
                  </h2>
                  <p>
                    {tr(
                      'Select any blueprint below to pre-fill structured sections and FAQs, then tailor the copy to your brand.',
                      'انقر على أي قالب لتعبئة العناوين والأقسام والأسئلة الشائعة تلقائياً، ثم خصّص النصوص بما يناسب علامتك.',
                    )}
                  </p>
                </div>
              </div>

              <div className="ba-kr-templates-grid">
                {READY_KNOWLEDGE_TEMPLATES.map(tpl => {
                  const langKey = ar ? 'ar' : 'en';
                  const selected = selectedTemplateId === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      className={`ba-kr-tpl-card ${selected ? 'is-selected' : ''}`}
                      onClick={() => applyReadyTemplate(tpl)}
                    >
                      <div className="ba-kr-tpl-card-top">
                        <span className="ba-media-tag">{tpl.badge[langKey]}</span>
                        {selected && (
                          <span className="ba-kr-tpl-applied">
                            <Check size={12} />
                            {tr('Applied', 'مُطبّق')}
                          </span>
                        )}
                      </div>
                      <strong>{tpl.title[langKey]}</strong>
                      <p>{tpl.description[langKey]}</p>
                      <small>
                        {tpl.sections.length}{' '}
                        {tr('sections', 'أقسام')}
                        {tpl.faqs.length > 0
                          ? ` · ${tpl.faqs.length} ${tr('FAQs', 'أسئلة')}`
                          : ''}
                      </small>
                    </button>
                  );
                })}
              </div>
            </motion.section>
          )}

          {mode === 'ai' && (
            <motion.section
              key="kr-mode-ai"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.18 }}
              className="ba-kr-mode-panel is-ai"
            >
              <div className="ba-kr-panel-head is-ai-head">
                <div className="ba-kr-panel-head-main">
                  <Sparkles size={18} />
                  <div>
                    <h2>
                      {tr(
                        'Build Structured Knowledge Resource with Copilot AI',
                        'توليد مورد معرفي متكامل عبر Copilot AI',
                        'Kennisbron genereren met Copilot AI',
                        'Wissensressource mit Copilot AI erstellen',
                      )}
                    </h2>
                    <p>
                      {tr(
                        'Describe your policy, guide, or FAQ topic. Upklick Copilot AI drafts structured sections and Q&A pairs below so you can review, refine, and publish.',
                        'صِف موضوع الدليل أو السياسة أو الأسئلة الشائعة، وسيقوم مساعد Upklick Copilot AI بصياغة الأقسام والأسئلة لتتمكن من مراجعتها وتعديلها ونشرها.',
                        'Beschrijf uw onderwerp en Copilot AI genereert secties en FAQ’s.',
                        'Beschreiben Sie Ihr Thema und Copilot AI entwirft Abschnitte und FAQs.',
                      )}
                    </p>
                  </div>
                </div>

                <div className="ba-copilot-credit-strip">
                  <span className="ba-copilot-cost-pill">
                    <Sparkles size={12} />
                    <span>
                      Copilot AI ·{' '}
                      {tr(
                        `${copilotCreditCost} Credits / run`,
                        `${copilotCreditCost} رصيد لكل توليد`,
                        `${copilotCreditCost} credits`,
                        `${copilotCreditCost} Credits`,
                      )}
                    </span>
                  </span>
                  {creditsBalance !== null && (
                    <span
                      className={`ba-copilot-balance-pill ${hasInsufficientCredits ? 'is-low' : ''}`}
                    >
                      <Coins size={13} />
                      <span>
                        {tr('Available:', 'الأرصدة المتاحة:', 'Beschikbaar:', 'Verfügbar:')}{' '}
                        <strong dir="ltr">
                          {new Intl.NumberFormat('en-US', {
                            maximumFractionDigits: 2,
                          }).format(creditsBalance)}
                        </strong>
                      </span>
                    </span>
                  )}
                </div>
              </div>

              <div className="ba-kr-ai-composer">
                <label className="ba-field">
                  <span>
                    {tr(
                      'What should this knowledge resource cover? *',
                      'ما الموضوع أو السياسة التي تريد إنشاءها؟ *',
                    )}
                  </span>
                  <textarea
                    rows={3}
                    value={aiTopic}
                    onChange={e => setAiTopic(e.target.value)}
                    placeholder={tr(
                      'e.g. Onboarding guide for new SaaS & agency clients covering kickoff steps, asset submission, timelines, and support SLAs...',
                      'مثال: دليل البدء للعملاء الجدد يتضمن خطوات تجهيز الهوية ومواعيد التسليم وقنوات الدعم الفني...',
                    )}
                  />
                </label>

                <div className="ba-quick-tags-row">
                  {aiQuickPrompts.map(prompt => (
                    <button
                      key={prompt}
                      type="button"
                      className="ba-quick-tag-chip"
                      onClick={() => setAiTopic(prompt)}
                    >
                      <Sparkles size={11} />
                      <span>{prompt}</span>
                    </button>
                  ))}
                </div>

                <div className="ba-form-two-col">
                  <label className="ba-field">
                    <span>
                      {tr(
                        'Target Audience (optional)',
                        'الجمهور المستهدف (اختياري)',
                      )}
                    </span>
                    <input
                      value={aiAudience}
                      onChange={e => setAiAudience(e.target.value)}
                      placeholder={tr(
                        'e.g. Agency clients, Store shoppers, Course students...',
                        'مثال: عملاء الوكالات، المتسوقون، طلاب الدورات...',
                      )}
                    />
                  </label>

                  <BASelect
                    label={tr('Writing Tone', 'نبرة الصياغة')}
                    value={aiTone}
                    onChange={setAiTone}
                    options={aiToneOptions}
                  />
                </div>

                <div className="ba-kr-ai-actions">
                  <button
                    type="button"
                    className="ba-btn primary"
                    disabled={generatingAi || !aiTopic.trim() || hasInsufficientCredits}
                    onClick={() => void handleGenerateWithAI()}
                  >
                    {generatingAi ? (
                      <>
                        <LoaderCircle size={15} className="animate-spin" />
                        <span>
                          {tr(
                            'Copilot AI is drafting sections & FAQs...',
                            'جارٍ الصياغة عبر Copilot AI وخصم الرصيد...',
                            'Copilot AI schrijft secties...',
                            'Copilot AI erstellt Abschnitte...',
                          )}
                        </span>
                      </>
                    ) : (
                      <>
                        <Wand2 size={15} />
                        <span>
                          {sections.some(s => s.body.trim())
                            ? tr(
                                `Regenerate with Copilot AI (${copilotCreditCost} Credits)`,
                                `إعادة التوليد عبر Copilot AI (${copilotCreditCost} رصيد)`,
                                `Opnieuw met Copilot AI (${copilotCreditCost} credits)`,
                                `Neu generieren mit Copilot AI (${copilotCreditCost} Credits)`,
                              )
                            : tr(
                                `Generate with Copilot AI (${copilotCreditCost} Credits)`,
                                `توليد المسودة عبر Copilot AI (${copilotCreditCost} رصيد)`,
                                `Genereren met Copilot AI (${copilotCreditCost} credits)`,
                                `Mit Copilot AI generieren (${copilotCreditCost} Credits)`,
                              )}
                        </span>
                      </>
                    )}
                  </button>

                  {hasInsufficientCredits ? (
                    <span className="ba-copilot-credit-note is-low">
                      {tr(
                        `Insufficient AI credits (${copilotCreditCost} required). Top up your plan to generate.`,
                        `رصيد الذكاء الاصطناعي غير كافٍ (المطلوب ${copilotCreditCost} رصيد). يرجى شحن الرصيد للتوليد.`,
                        `Onvoldoende AI-tegoed (${copilotCreditCost} vereist).`,
                        `Nicht genügend KI-Guthaben (${copilotCreditCost} erforderlich).`,
                      )}
                    </span>
                  ) : (
                    lastCreditCharge &&
                    lastCreditCharge.deducted > 0 && (
                      <span className="ba-copilot-credit-note is-ok">
                        <Check size={13} />
                        <span>
                          {tr(
                            `Deducted ${lastCreditCharge.deducted} credits${lastCreditCharge.remaining !== null ? ` · Balance: ${new Intl.NumberFormat('en-US').format(lastCreditCharge.remaining)}` : ''}`,
                            `تم خصم ${lastCreditCharge.deducted} رصيد بنجاح${lastCreditCharge.remaining !== null ? ` · الرصيد الحالي: ${new Intl.NumberFormat('en-US').format(lastCreditCharge.remaining)}` : ''}`,
                          )}
                        </span>
                      </span>
                    )
                  )}
                </div>
              </div>
            </motion.section>
          )}
        </AnimatePresence>

        {error && (
          <div className="ba-inline-error" role="alert">
            {error}
          </div>
        )}

        {/* Main 2-Column Authoring Studio + Live Document Reader Preview */}
        <form
          id="ba-knowledge-editor-form"
          onSubmit={e => void handleSaveResource(e)}
          className="ba-kr-studio-grid"
        >
          <div className="ba-kr-editor-col">
            {/* Metadata Card */}
            <div className="ba-surface-card ba-kr-card">
              <div className="ba-kr-card-head">
                <FileText size={16} />
                <h3>
                  {tr(
                    'Resource Details & Classification',
                    'بيانات المورد والتصنيف وحالة النشر',
                  )}
                </h3>
              </div>

              <div className="ba-form-two-col">
                <label className="ba-field">
                  <span>
                    {tr('Resource Title *', 'عنوان المورد المعرفي *')}
                  </span>
                  <input
                    required
                    value={name}
                    onChange={e => setName(e.target.value)}
                    maxLength={180}
                    placeholder={tr(
                      'e.g. Getting Started Guide, Privacy Policy...',
                      'مثال: دليل البدء، الأسئلة الشائعة، سياسة الخصوصية...',
                    )}
                  />
                </label>

                <BASelect
                  label={tr('Resource Type', 'نوع المورد')}
                  value={resourceType}
                  onChange={val => setResourceType(val as KnowledgeResourceType)}
                  options={resourceTypeOptions}
                />
              </div>

              <div className="ba-form-two-col">
                <label className="ba-field">
                  <span>
                    {tr(
                      'Workspace / Department Label',
                      'مساحة العمل / القسم التابع',
                    )}
                  </span>
                  <input
                    value={workspaceLabel}
                    onChange={e => setWorkspaceLabel(e.target.value)}
                    maxLength={80}
                    placeholder={tr(
                      'e.g. Main Workspace, Customer Support...',
                      'مثال: مساحة العمل الرئيسية، خدمة العملاء...',
                    )}
                  />
                </label>

                <div className="ba-field">
                  <span>{tr('Publication Status', 'حالة النشر والمشاركة')}</span>
                  <div className="ba-status-toggle-group">
                    <button
                      type="button"
                      className={status === 'Published' ? 'is-active published' : ''}
                      onClick={() => setStatus('Published')}
                    >
                      <Check size={13} />
                      <span>{t('statusPublished')}</span>
                    </button>
                    <button
                      type="button"
                      className={status === 'Draft' ? 'is-active draft' : ''}
                      onClick={() => setStatus('Draft')}
                    >
                      <span>{t('statusDraft')}</span>
                    </button>
                  </div>
                </div>
              </div>

              <label className="ba-field">
                <span>
                  {tr(
                    'Short Summary / Subtitle',
                    'وصف مختصر (يظهر في الجدول وأعلى الصفحة)',
                  )}
                </span>
                <input
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  maxLength={320}
                  placeholder={tr(
                    'Concise summary displayed in tables and builder pickers...',
                    'ملخص واضح للمحتوى يظهر في قائمة الموارد ومنتقي الصفحات...',
                  )}
                />
              </label>

              <label className="ba-field">
                <span>
                  {tr(
                    'External Reference / Attached File URL (optional)',
                    'رابط خارجي مرجعي أو رابط ملف مرفق (اختياري)',
                  )}
                </span>
                <input
                  type="url"
                  dir="ltr"
                  value={externalUrl}
                  onChange={e => setExternalUrl(e.target.value)}
                  placeholder="https://..."
                />
              </label>
            </div>

            {/* Structured Content Sections Card */}
            <div className="ba-surface-card ba-kr-card">
              <div className="ba-sections-editor-head">
                <strong>
                  <BookOpen size={16} />
                  {tr(
                    'Structured Content Sections',
                    'أقسام المحتوى المنظم',
                  )}
                  <span className="ba-title-count">{sections.length}</span>
                </strong>
                <button
                  type="button"
                  className="ba-btn sm"
                  onClick={() =>
                    setSections(prev => [
                      ...prev,
                      {
                        id: `sec-${Date.now()}`,
                        heading: '',
                        body: '',
                      },
                    ])
                  }
                >
                  <Plus size={13} />
                  <span>{tr('Add Section', 'إضافة قسم جديد')}</span>
                </button>
              </div>

              <div className="ba-kr-sections-list">
                {sections.map((sec, idx) => (
                  <div key={sec.id} className="ba-section-block">
                    <div className="ba-section-block-top">
                      <span>
                        {tr(`Section ${idx + 1}`, `القسم ${idx + 1}`)}
                      </span>
                      <div className="ba-section-block-tools">
                        <button
                          type="button"
                          className="ba-icon-btn sm"
                          disabled={idx === 0}
                          onClick={() => moveSection(idx, -1)}
                          title={tr('Move up', 'تحريك لأعلى')}
                        >
                          <ArrowUp size={13} />
                        </button>
                        <button
                          type="button"
                          className="ba-icon-btn sm"
                          disabled={idx === sections.length - 1}
                          onClick={() => moveSection(idx, 1)}
                          title={tr('Move down', 'تحريك لأسفل')}
                        >
                          <ArrowDown size={13} />
                        </button>
                        {sections.length > 1 && (
                          <button
                            type="button"
                            className="ba-icon-btn sm danger"
                            onClick={() =>
                              setSections(prev =>
                                prev.filter((_, i) => i !== idx),
                              )
                            }
                            aria-label={tr('Remove section', 'حذف القسم')}
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                    <input
                      value={sec.heading}
                      onChange={e =>
                        setSections(prev =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, heading: e.target.value }
                              : item,
                          ),
                        )
                      }
                      placeholder={tr('Section Heading', 'عنوان القسم الفرعي')}
                    />
                    <textarea
                      rows={4}
                      value={sec.body}
                      onChange={e =>
                        setSections(prev =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, body: e.target.value } : item,
                          ),
                        )
                      }
                      placeholder={tr(
                        'Write detailed guidance, policy clauses, or instructions...',
                        'اكتب محتوى القسم أو بنود السياسة أو خطوات العمل بالتفصيل...',
                      )}
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* FAQ Pairs Card */}
            <div className="ba-surface-card ba-kr-card">
              <div className="ba-sections-editor-head">
                <strong>
                  <HelpCircle size={16} />
                  {tr(
                    'FAQ Items (Questions & Answers)',
                    'عناصر الأسئلة والأجوبة (اختياري)',
                  )}
                  {faqItems.length > 0 && (
                    <span className="ba-title-count">{faqItems.length}</span>
                  )}
                </strong>
                <button
                  type="button"
                  className="ba-btn sm"
                  onClick={() =>
                    setFaqItems(prev => [
                      ...prev,
                      { id: `faq-${Date.now()}`, question: '', answer: '' },
                    ])
                  }
                >
                  <Plus size={13} />
                  <span>{tr('Add Q&A Pair', 'إضافة سؤال وجواب')}</span>
                </button>
              </div>

              {faqItems.length === 0 ? (
                <p className="ba-kr-faq-empty">
                  {tr(
                    'Optional: Add Q&A pairs to automatically generate an interactive FAQ block when this resource is inserted into Websites, Funnels, Products, or Bookings.',
                    'اختياري: أضف أسئلة وأجوبة ليتم تحويلها تلقائياً إلى قسم أسئلة شائعة تفاعلي عند إدراج المورد في المواقع والفانل والمنتجات والحجوزات.',
                  )}
                </p>
              ) : (
                <div className="ba-kr-sections-list">
                  {faqItems.map((faq, idx) => (
                    <div key={faq.id} className="ba-section-block">
                      <div className="ba-section-block-top">
                        <span>{tr(`Question #${idx + 1}`, `سؤال #${idx + 1}`)}</span>
                        <button
                          type="button"
                          className="ba-icon-btn sm danger"
                          onClick={() =>
                            setFaqItems(prev =>
                              prev.filter((_, i) => i !== idx),
                            )
                          }
                          aria-label={tr('Remove FAQ', 'حذف السؤال')}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                      <input
                        value={faq.question}
                        onChange={e =>
                          setFaqItems(prev =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, question: e.target.value }
                                : item,
                            ),
                          )
                        }
                        placeholder={tr('Question', 'نص السؤال')}
                      />
                      <textarea
                        rows={2}
                        value={faq.answer}
                        onChange={e =>
                          setFaqItems(prev =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, answer: e.target.value }
                                : item,
                            ),
                          )
                        }
                        placeholder={tr('Answer', 'الإجابة التفصيلية')}
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Sticky Live Reader Preview Column */}
          <aside className="ba-kr-preview-col">
            <div className="ba-surface-card ba-kr-preview-card">
              <div className="ba-kr-preview-top">
                <span className="ba-kr-preview-badge">
                  <Eye size={13} />
                  {tr('Live Document Preview', 'معاينة حية للمورد المعرفي')}
                </span>
                <span
                  className={`ba-status-pill ${status === 'Published' ? 'active' : 'draft'}`}
                >
                  <i />
                  {status === 'Published'
                    ? t('statusPublished')
                    : t('statusDraft')}
                </span>
              </div>

              <div className="ba-kr-reader-doc">
                <div className="ba-kr-reader-hero">
                  <div className="ba-kr-reader-meta">
                    <span className="ba-media-tag">
                      {resourceTypeOptions.find(o => o.value === resourceType)
                        ?.label || resourceType}
                    </span>
                    {workspaceLabel && <small>{workspaceLabel}</small>}
                  </div>
                  <h2>
                    {name.trim() ||
                      tr(
                        'Your Knowledge Resource Title',
                        'عنوان المورد المعرفي يظهر هنا',
                      )}
                  </h2>
                  {description.trim() && <p>{description.trim()}</p>}
                  {(uploadedFile || existingRecord?.sourceFileName || externalUrl.trim()) && (
                    <div className="ba-kr-attached-chip">
                      <ShieldCheck size={13} />
                      <span>
                        {uploadedFile
                          ? `${uploadedFile.name} (${formatBytesLabel(uploadedFile.size)})`
                          : existingRecord?.sourceFileName || externalUrl.trim()}
                      </span>
                    </div>
                  )}
                </div>

                <div className="ba-kr-reader-body">
                  {(localPdfPreviewUrl ||
                    (existingRecord?.fileFormat === 'PDF' &&
                      (existingRecord.externalUrl || existingRecord.url))) && (
                    <div className="ba-kr-inline-pdf-box">
                      <iframe
                        src={`${localPdfPreviewUrl || existingRecord?.externalUrl || existingRecord?.url}#toolbar=0&navpanes=0&view=FitH`}
                        title={name.trim() || 'PDF Preview'}
                      />
                    </div>
                  )}

                  {sections.some(s => s.heading.trim() || s.body.trim()) ? (
                    sections.map((sec, idx) =>
                      sec.heading.trim() || sec.body.trim() ? (
                        <div key={sec.id || idx} className="ba-kr-reader-sec">
                          {sec.heading.trim() && <h4>{sec.heading.trim()}</h4>}
                          {sec.body.trim() && <p>{sec.body.trim()}</p>}
                        </div>
                      ) : null,
                    )
                  ) : (
                    <div className="ba-kr-reader-placeholder">
                      <RefreshCw size={18} />
                      <span>
                        {tr(
                          'Start typing, choose a template, upload a file, or generate with AI to preview your structured document here.',
                          'ابدأ الكتابة أو اختر قالباً جاهزاً أو ارفع ملفاً أو ولّد بالذكاء الاصطناعي لمعاينة الوثيقة هنا.',
                        )}
                      </span>
                    </div>
                  )}

                  {faqItems.some(f => f.question.trim() || f.answer.trim()) && (
                    <div className="ba-kr-reader-faqs">
                      <h4>
                        <HelpCircle size={14} />
                        {tr('Frequently Asked Questions', 'الأسئلة الشائعة')}
                      </h4>
                      {faqItems.map((faq, idx) =>
                        faq.question.trim() || faq.answer.trim() ? (
                          <div key={faq.id || idx} className="ba-kr-reader-faq-item">
                            <strong>{faq.question.trim() || '...'}</strong>
                            <p>{faq.answer.trim()}</p>
                          </div>
                        ) : null,
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </aside>
        </form>
      </div>
    </div>
  );
}

export default KnowledgeResourceEditorPage;
