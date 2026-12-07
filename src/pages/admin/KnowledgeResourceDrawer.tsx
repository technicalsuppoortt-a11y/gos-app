import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import {
  BookOpen,
  FileCheck2,
  FileText,
  HelpCircle,
  LoaderCircle,
  Plus,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  saveAdminKnowledgeResource,
  type AdminBusinessAssetRecord,
  type KnowledgeFaqItem,
  type KnowledgeResourceStatus,
  type KnowledgeResourceType,
  type KnowledgeSectionItem,
} from '../../backend/adminBusinessAssets';
import { useBAText } from './businessAssetsI18n';
import { showToast } from '../../utils/toast';
import { backendError } from '../../backend/firebase';

interface PresetBlueprint {
  type: KnowledgeResourceType;
  titleAr: string;
  titleEn: string;
  descAr: string;
  descEn: string;
  wsAr: string;
  wsEn: string;
  sectionsAr: Array<{ heading: string; body: string }>;
  sectionsEn: Array<{ heading: string; body: string }>;
  faqsAr?: Array<{ question: string; answer: string }>;
  faqsEn?: Array<{ question: string; answer: string }>;
}

const KNOWLEDGE_PRESETS: PresetBlueprint[] = [
  {
    type: 'getting_started',
    titleAr: 'دليل البدء',
    titleEn: 'Getting Started Guide',
    descAr: 'خطوات أساسية للانطلاق السريع وإعداد مساحات العمل والمنتجات.',
    descEn: 'Essential onboarding steps to launch your workspace, products, and funnels.',
    wsAr: 'مساحة العمل الرئيسية',
    wsEn: 'Main Workspace',
    sectionsAr: [
      {
        heading: '1. تهيئة الهوية وإعدادات الحساب',
        body: 'ابدأ بمراجعة شعار العلامة التجارية، الألوان المعتمدة، وربط نطاقك المخصص لضمان تجربة احترافية متناسقة.',
      },
      {
        heading: '2. إطلاق الصفحة أو المنتج الأول',
        body: 'اختر قالباً معتمداً من أصول الأعمال، خصّص العناوين ووسائل الدفع أو الحجز، ثم انشر الصفحة بضغطة واحدة.',
      },
    ],
    sectionsEn: [
      {
        heading: '1. Workspace & Brand Setup',
        body: 'Review your brand logo, approved color tokens, and connect your custom domain for a cohesive customer experience.',
      },
      {
        heading: '2. Launching Your First Offer',
        body: 'Select an approved template from Business Assets, tailor your copy and checkout/booking options, and publish in one click.',
      },
    ],
  },
  {
    type: 'faq',
    titleAr: 'الأسئلة الشائعة',
    titleEn: 'Frequently Asked Questions (FAQ)',
    descAr: 'إجابات واضحة على أكثر أسئلة العملاء شيوعاً حول الخدمات والدفع والدعم.',
    descEn: 'Clear answers to the most common customer questions regarding delivery, billing, and support.',
    wsAr: 'خدمة العملاء',
    wsEn: 'Customer Support',
    sectionsAr: [],
    sectionsEn: [],
    faqsAr: [
      {
        question: 'كيف أحصل على الوصول بعد إتمام الطلب أو الحجز؟',
        answer: 'يتم إرسال تفاصيل الوصول وتأكيد الموعد تلقائياً عبر البريد الإلكتروني فور إتمام العملية بنجاح.',
      },
      {
        question: 'هل يمكنني تعديل موعد الحجز أو التواصل مع فريق الدعم؟',
        answer: 'نعم، يمكنك إعادة جدولة الموعد من رابط التأكيد أو مراسلة فريق الدعم على مدار الساعة.',
      },
    ],
    faqsEn: [
      {
        question: 'How do I receive access after purchase or booking?',
        answer: 'Instant access credentials and booking confirmations are emailed automatically right after completion.',
      },
      {
        question: 'Can I reschedule my session or contact support?',
        answer: 'Yes, use the reschedule link in your confirmation email or reach our support team anytime.',
      },
    ],
  },
  {
    type: 'privacy_policy',
    titleAr: 'سياسة الخصوصية',
    titleEn: 'Privacy Policy',
    descAr: 'كيفية جمع البيانات الشخصية وحمايتها واستخدامها وفق أعلى معايير الخصوصية.',
    descEn: 'How customer data is collected, protected, and processed across forms, checkouts, and bookings.',
    wsAr: 'مساحة العمل الرئيسية',
    wsEn: 'Main Workspace',
    sectionsAr: [
      {
        heading: 'جمع البيانات واستخدامها',
        body: 'نجمع فقط البيانات الضرورية لتقديم الخدمة ومعالجة الطلبات والتواصل مع العميل بموافقته الصريحة.',
      },
      {
        heading: 'حماية المعلومات وأمنها',
        body: 'تُشفّر جميع البيانات الحساسة ومعاملات الدفع ولا تتم مشاركتها مع أي طرف ثالث غير مصرّح له.',
      },
    ],
    sectionsEn: [
      {
        heading: 'Data Collection & Purpose',
        body: 'We collect only the information required to deliver requested services, fulfill orders, and communicate updates.',
      },
      {
        heading: 'Security & Confidentiality',
        body: 'All personal information and payment transactions are encrypted and never sold to third parties.',
      },
    ],
  },
  {
    type: 'terms_of_use',
    titleAr: 'شروط الاستخدام',
    titleEn: 'Terms of Use',
    descAr: 'الأحكام والشروط المنظمة لاستخدام المنتجات الرقمية والخدمات والحجوزات.',
    descEn: 'Standard terms governing digital products, service engagements, and scheduled bookings.',
    wsAr: 'الشؤون القانونية',
    wsEn: 'Legal & Compliance',
    sectionsAr: [
      {
        heading: 'نطاق الترخيص والاستخدام',
        body: 'تُمنح الرخصة للاستخدام المتفق عليه وفق الباقة المختارة، ويُحظر إعادة التوزيع غير المصرح به.',
      },
      {
        heading: 'سياسة الإلغاء والاسترداد',
        body: 'تخضع طلبات الإلغاء أو الاسترداد للشروط الموضحة في صفحة العرض خلال الفترة المحددة.',
      },
    ],
    sectionsEn: [
      {
        heading: 'License & Permitted Use',
        body: 'Access is granted for the subscribed scope and tier; unauthorized redistribution is prohibited.',
      },
      {
        heading: 'Cancellations & Refunds',
        body: 'Refund and rescheduling requests follow the timeframe stated on the offer checkout page.',
      },
    ],
  },
  {
    type: 'best_practices',
    titleAr: 'أفضل الممارسات',
    titleEn: 'Best Practices Playbook',
    descAr: 'نصائح وإرشادات عملية لتحقيق أعلى معدلات التحويل وتجربة العملاء.',
    descEn: 'Actionable conversion, copywriting, and onboarding guidelines for maximum impact.',
    wsAr: 'التسويق والمبيعات',
    wsEn: 'Marketing & Sales',
    sectionsAr: [
      {
        heading: 'تحسين صفحات الهبوط والنماذج',
        body: 'استخدم عنواناً رئيسياً واضح القيمة، وقلّل حقول النموذج إلى الحد الضروري لرفع معدل التحويل.',
      },
    ],
    sectionsEn: [
      {
        heading: 'High-Converting Pages & Forms',
        body: 'Lead with a clear value proposition and keep form fields concise to maximize conversion rates.',
      },
    ],
  },
];

export function KnowledgeResourceDrawer({
  open,
  adminUid,
  initialRecord,
  onClose,
}: {
  open: boolean;
  adminUid: string;
  initialRecord?: AdminBusinessAssetRecord | null;
  onClose: () => void;
}) {
  const { ar, dir, tr } = useBAText();

  const [resourceType, setResourceType] = useState<KnowledgeResourceType>('getting_started');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [workspaceLabel, setWorkspaceLabel] = useState('');
  const [status, setStatus] = useState<KnowledgeResourceStatus>('Published');
  const [externalUrl, setExternalUrl] = useState('');
  const [sections, setSections] = useState<KnowledgeSectionItem[]>([]);
  const [faqItems, setFaqItems] = useState<KnowledgeFaqItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setSaving(false);
    if (initialRecord) {
      setResourceType(initialRecord.resourceType || 'guide');
      setName(initialRecord.name || '');
      setDescription(initialRecord.description || '');
      setWorkspaceLabel(initialRecord.workspaceLabel || '');
      setStatus(
        initialRecord.status === 'Draft' ? 'Draft' : 'Published',
      );
      setExternalUrl(initialRecord.externalUrl || '');
      setSections(
        initialRecord.sections?.length
          ? initialRecord.sections
          : [{ id: crypto.randomUUID(), heading: '', body: '' }],
      );
      setFaqItems(initialRecord.faqItems || []);
    } else {
      setResourceType('getting_started');
      setName('');
      setDescription('');
      setWorkspaceLabel(ar ? 'مساحة العمل الرئيسية' : 'Main Workspace');
      setStatus('Published');
      setExternalUrl('');
      setSections([{ id: crypto.randomUUID(), heading: '', body: '' }]);
      setFaqItems([]);
    }
  }, [open, initialRecord, ar]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, saving, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const applyPreset = (preset: PresetBlueprint) => {
    setResourceType(preset.type);
    setName(ar ? preset.titleAr : preset.titleEn);
    setDescription(ar ? preset.descAr : preset.descEn);
    setWorkspaceLabel(ar ? preset.wsAr : preset.wsEn);
    const secs = (ar ? preset.sectionsAr : preset.sectionsEn).map(s => ({
      id: crypto.randomUUID(),
      heading: s.heading,
      body: s.body,
    }));
    setSections(secs);
    const faqs = ((ar ? preset.faqsAr : preset.faqsEn) || []).map(f => ({
      id: crypto.randomUUID(),
      question: f.question,
      answer: f.answer,
    }));
    setFaqItems(faqs);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError('');
    setSaving(true);
    try {
      await saveAdminKnowledgeResource({
        adminUid,
        existingId: initialRecord?.id?.startsWith('legacy-') ? undefined : initialRecord?.id,
        name,
        description,
        resourceType,
        workspaceLabel,
        status,
        sections,
        faqItems,
        externalUrl,
      });
      showToast.success(
        initialRecord
          ? tr('Knowledge resource updated.', 'تم تحديث المورد المعرفي بنجاح.', 'Kennisbron bijgewerkt.', 'Wissensressource aktualisiert.')
          : tr('Knowledge resource saved & available across builders.', 'تم حفظ المورد المعرفي وإتاحته في القوالب ومساحات الوكالة.', 'Kennisbron opgeslagen.', 'Wissensressource gespeichert.'),
      );
      onClose();
    } catch (err) {
      setError(backendError(err));
    } finally {
      setSaving(false);
    }
  };

  const TYPE_OPTIONS: Array<{ value: KnowledgeResourceType; label: string }> = [
    { value: 'getting_started', label: tr('Getting Started Guide', 'دليل البدء', 'Startgids', 'Erste-Schritte-Leitfaden') },
    { value: 'faq', label: tr('FAQ', 'الأسئلة الشائعة', 'Veelgestelde vragen', 'Häufige Fragen (FAQ)') },
    { value: 'privacy_policy', label: tr('Privacy Policy', 'سياسة الخصوصية', 'Privacybeleid', 'Datenschutzerklärung') },
    { value: 'terms_of_use', label: tr('Terms of Use', 'شروط الاستخدام', 'Gebruiksvoorwaarden', 'Nutzungsbedingungen') },
    { value: 'best_practices', label: tr('Best Practices', 'أفضل الممارسات', 'Best practices', 'Best Practices') },
    { value: 'guide', label: tr('Article / Operational Doc', 'مقالة / وثيقة تشغيلية', 'Artikel / Document', 'Artikel / Dokument') },
  ];

  return createPortal(
    <div
      className="ba-modal-backdrop is-drawer"
      dir={dir}
      onMouseDown={e => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <motion.aside
        initial={{ opacity: 0, x: ar ? -40 : 40 }}
        animate={{ opacity: 1, x: 0 }}
        exit={{ opacity: 0, x: ar ? -40 : 40 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
        className="ba-drawer-panel"
        role="dialog"
        aria-modal="true"
        onMouseDown={e => e.stopPropagation()}
      >
        <header className="ba-modal-header">
          <div className="ba-modal-header-left">
            <span className="ba-modal-icon">
              <BookOpen size={19} />
            </span>
            <div>
              <h2>
                {initialRecord
                  ? tr('Edit Knowledge Resource', 'تعديل المورد المعرفي', 'Kennisbron bewerken', 'Wissensressource bearbeiten')
                  : tr('Create Knowledge Resource', 'إضافة مورد معرفي جديد', 'Nieuwe kennisbron', 'Wissensressource erstellen')}
              </h2>
              <p>
                {tr(
                  'Published resources can be inserted directly into Templates, Products, Websites, Funnels, Forms & Bookings.',
                  'الموارد المنشورة تصبح قابلة للإدراج الفوري داخل القوالب والمنتجات والمواقع والفانل والنماذج والحجوزات.',
                  'Gepubliceerde bronnen zijn direct inzetbaar in alle builders.',
                  'Veröffentlichte Ressourcen sind direkt in Vorlagen, Produkten, Websites, Formularen & Buchungen einfügbar.',
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="ba-icon-btn"
            disabled={saving}
            onClick={onClose}
            aria-label={tr('Close', 'إغلاق')}
          >
            <X size={18} />
          </button>
        </header>

        <form onSubmit={handleSave} className="ba-drawer-body">
          {!initialRecord && (
            <div className="ba-preset-strip">
              <span className="ba-preset-label">
                <Sparkles size={13} />
                {tr('Quick Templates:', 'قوالب معرفية جاهزة:', 'Snelle sjablonen:', 'Schnellvorlagen:')}
              </span>
              <div className="ba-preset-pills">
                {KNOWLEDGE_PRESETS.map(p => (
                  <button
                    key={p.type}
                    type="button"
                    className="ba-preset-chip"
                    onClick={() => applyPreset(p)}
                  >
                    {ar ? p.titleAr : p.titleEn}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="ba-form-two-col">
            <label className="ba-field">
              <span>{tr('Resource Title *', 'اسم المورد *', 'Titel *', 'Titel *')}</span>
              <input
                required
                value={name}
                onChange={e => setName(e.target.value)}
                maxLength={180}
                placeholder={tr(
                  'e.g. Privacy Policy, Onboarding Guide...',
                  'مثال: دليل البدء، سياسة الخصوصية، الأسئلة الشائعة...',
                  'bijv. Privacybeleid, Startgids...',
                  'z. B. Datenschutzerklärung, Leitfaden...',
                )}
              />
            </label>

            <label className="ba-field">
              <span>{tr('Resource Type', 'نوع المورد', 'Brontype', 'Ressourcentyp')}</span>
              <select
                value={resourceType}
                onChange={e => setResourceType(e.target.value as KnowledgeResourceType)}
              >
                {TYPE_OPTIONS.map(opt => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="ba-field">
            <span>{tr('Short Summary', 'وصف مختصر', 'Korte samenvatting', 'Kurzbeschreibung')}</span>
            <input
              value={description}
              onChange={e => setDescription(e.target.value)}
              maxLength={320}
              placeholder={tr(
                'Brief 1-line summary shown under the resource title...',
                'وصف موجز يظهر أسفل عنوان المورد في الجدول...',
                'Korte samenvatting onder de titel...',
                'Kurze Zusammenfassung unter dem Titel...',
              )}
            />
          </label>

          <div className="ba-form-two-col">
            <label className="ba-field">
              <span>{tr('Workspace / Department', 'مساحة العمل / القسم', 'Werkruimte / Afdeling', 'Arbeitsbereich / Abteilung')}</span>
              <input
                value={workspaceLabel}
                onChange={e => setWorkspaceLabel(e.target.value)}
                maxLength={100}
                placeholder={tr(
                  'e.g. Main Workspace, Customer Support...',
                  'مثال: مساحة العمل الرئيسية، خدمة العملاء...',
                )}
              />
            </label>

            <div className="ba-field">
              <span>{tr('Publication Status', 'حالة النشر', 'Publicatiestatus', 'Status')}</span>
              <div className="ba-status-toggle-group" role="radiogroup">
                <button
                  type="button"
                  role="radio"
                  aria-checked={status === 'Published'}
                  className={status === 'Published' ? 'is-active published' : ''}
                  onClick={() => setStatus('Published')}
                >
                  <FileCheck2 size={14} />
                  {tr('Published', 'منشور', 'Gepubliceerd', 'Veröffentlicht')}
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={status === 'Draft'}
                  className={status === 'Draft' ? 'is-active draft' : ''}
                  onClick={() => setStatus('Draft')}
                >
                  <FileText size={14} />
                  {tr('Draft', 'مسودة', 'Concept', 'Entwurf')}
                </button>
              </div>
            </div>
          </div>

          {/* Structured Sections Builder */}
          <div className="ba-sections-editor">
            <div className="ba-sections-editor-head">
              <strong>
                <ShieldCheck size={15} />
                {tr('Structured Content Sections', 'أقسام المحتوى المنظمة', 'Gestructureerde secties', 'Strukturierte Inhaltsabschnitte')}
              </strong>
              <button
                type="button"
                className="ba-btn sm subtle"
                onClick={() =>
                  setSections(prev => [
                    ...prev,
                    { id: crypto.randomUUID(), heading: '', body: '' },
                  ])
                }
              >
                <Plus size={13} />
                {tr('Add Section', 'إضافة قسم', 'Sectie toevoegen', 'Abschnitt hinzufügen')}
              </button>
            </div>

            {sections.map((sec, idx) => (
              <div key={sec.id} className="ba-section-block">
                <div className="ba-section-block-top">
                  <span>
                    {tr(`Section ${idx + 1}`, `القسم ${idx + 1}`, `Sectie ${idx + 1}`, `Abschnitt ${idx + 1}`)}
                  </span>
                  {sections.length > 1 && (
                    <button
                      type="button"
                      className="ba-icon-btn sm danger"
                      onClick={() => setSections(prev => prev.filter(s => s.id !== sec.id))}
                      aria-label={tr('Remove section', 'حذف القسم')}
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
                <input
                  value={sec.heading}
                  onChange={e =>
                    setSections(prev =>
                      prev.map(s => (s.id === sec.id ? { ...s, heading: e.target.value } : s)),
                    )
                  }
                  placeholder={tr('Section heading...', 'عنوان القسم...')}
                />
                <textarea
                  rows={3}
                  value={sec.body}
                  onChange={e =>
                    setSections(prev =>
                      prev.map(s => (s.id === sec.id ? { ...s, body: e.target.value } : s)),
                    )
                  }
                  placeholder={tr(
                    'Write policy clauses, onboarding instructions, or guide content...',
                    'اكتب تفاصيل السياسة أو خطوات الدليل أو المحتوى المعرفي...',
                  )}
                />
              </div>
            ))}
          </div>

          {/* FAQ Q&A Items Builder */}
          <div className="ba-sections-editor">
            <div className="ba-sections-editor-head">
              <strong>
                <HelpCircle size={15} />
                {tr('FAQ Questions & Answers (optional)', 'الأسئلة والأجوبة الشائعة (اختياري)', 'Veelgestelde vragen (optioneel)', 'FAQ-Fragen & Antworten (optional)')}
              </strong>
              <button
                type="button"
                className="ba-btn sm subtle"
                onClick={() =>
                  setFaqItems(prev => [
                    ...prev,
                    { id: crypto.randomUUID(), question: '', answer: '' },
                  ])
                }
              >
                <Plus size={13} />
                {tr('Add Q&A', 'إضافة سؤال وجواب', 'Vraag toevoegen', 'Frage hinzufügen')}
              </button>
            </div>

            {faqItems.map((faq, idx) => (
              <div key={faq.id} className="ba-section-block">
                <div className="ba-section-block-top">
                  <span>
                    {tr(`Q&A #${idx + 1}`, `سؤال #${idx + 1}`, `Vraag #${idx + 1}`, `Frage #${idx + 1}`)}
                  </span>
                  <button
                    type="button"
                    className="ba-icon-btn sm danger"
                    onClick={() => setFaqItems(prev => prev.filter(f => f.id !== faq.id))}
                    aria-label={tr('Remove Q&A', 'حذف السؤال')}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
                <input
                  value={faq.question}
                  onChange={e =>
                    setFaqItems(prev =>
                      prev.map(f => (f.id === faq.id ? { ...f, question: e.target.value } : f)),
                    )
                  }
                  placeholder={tr('Question...', 'السؤال...')}
                />
                <textarea
                  rows={2}
                  value={faq.answer}
                  onChange={e =>
                    setFaqItems(prev =>
                      prev.map(f => (f.id === faq.id ? { ...f, answer: e.target.value } : f)),
                    )
                  }
                  placeholder={tr('Answer...', 'الإجابة...')}
                />
              </div>
            ))}
          </div>

          <label className="ba-field">
            <span>
              {tr(
                'External Reference URL (optional)',
                'رابط مرجعي خارجي (اختياري — HTTPS)',
                'Externe referentie-URL (optioneel)',
                'Externe Referenz-URL (optional)',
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

          {error && (
            <div className="ba-inline-error" role="alert">
              {error}
            </div>
          )}

          <div className="ba-drawer-footer">
            <button type="button" className="ba-btn subtle" disabled={saving} onClick={onClose}>
              {tr('Cancel', 'إلغاء', 'Annuleren', 'Abbrechen')}
            </button>
            <button type="submit" className="ba-btn primary" disabled={saving}>
              {saving ? (
                <>
                  <LoaderCircle size={15} className="animate-spin" />
                  <span>{tr('Saving...', 'جارٍ الحفظ...', 'Opslaan...', 'Speichern...')}</span>
                </>
              ) : (
                <>
                  <Save size={15} />
                  <span>
                    {initialRecord
                      ? tr('Save Changes', 'حفظ التعديلات', 'Wijzigingen opslaan', 'Änderungen speichern')
                      : tr('Save Resource', 'حفظ المورد', 'Bron opslaan', 'Ressource speichern')}
                  </span>
                </>
              )}
            </button>
          </div>
        </form>
      </motion.aside>
    </div>,
    document.body,
  );
}
