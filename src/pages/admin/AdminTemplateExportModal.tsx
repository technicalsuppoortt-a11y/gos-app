import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ExternalLink,
  FileText,
  Filter,
  Globe2,
  Layers3,
  LayoutTemplate,
  LoaderCircle,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { useTemplateLibrary } from '../../backend/templateOwnership';
import { useGlobalFunnelTemplates } from '../../backend/globalFunnelTemplates';
import {
  exportTemplateToAdminBusinessAssets,
  type AdminBusinessAssetRecord,
} from '../../backend/adminBusinessAssets';
import {
  localizeManagedTemplate,
  type ManagedTemplate,
} from './managed-template';
import { pageCatalogTemplates } from '../../backend/pageTemplateCatalog';
import { TemplateDesignThumbnail, templateDesignAsset } from '../TemplateDesign';
import { FormTemplatePreview } from '../FormTemplatePreview';
import { useBAText } from './businessAssetsI18n';
import { BASelect } from './BASelect';
import { matchesLocalizedSearch } from '../../utils/arabicSearch';
import { showToast } from '../../utils/toast';
import { backendError } from '../../backend/firebase';

export type ExportFlowMode = 'website_funnel' | 'form';

interface CandidateTemplateItem {
  id: string;
  key: string;
  targetKind: 'website' | 'funnel' | 'form';
  sourceScope: 'super_admin' | 'admin' | 'step';
  previewSource: 'catalog' | 'admin' | 'step';
  name: string;
  description: string;
  industry: string;
  goal: string;
  thumbnail: string;
  color: string;
  pagesCount: number;
  managed: ManagedTemplate;
}

export function AdminTemplateExportModal({
  open,
  mode,
  adminUid,
  onClose,
  onExported,
}: {
  open: boolean;
  mode: ExportFlowMode;
  adminUid: string;
  onClose: () => void;
  onExported?: (record: AdminBusinessAssetRecord) => void;
}) {
  const { ar, dir, locale, tr, t } = useBAText();

  // For `website_funnel`: Step 1 = Choose Website or Funnel, Step 2 = Browse & Preview Upklick Templates, Step 3 = Export Done / Confirm
  // For `form`: Step 1 = Browse & Preview Upklick Form Templates, Step 2 = Export Done / Confirm
  const [chosenType, setChosenType] = useState<'website' | 'funnel'>('website');
  const [step, setStep] = useState<1 | 2 | 3>(1);

  const [rawSearch, setRawSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'super_admin' | 'admin'>('all');
  const [industryFilter, setIndustryFilter] = useState<string>('all');
  const [workspaceLabel, setWorkspaceLabel] = useState('');
  const [pendingItem, setPendingItem] = useState<CandidateTemplateItem | null>(null);
  const [customExportTitle, setCustomExportTitle] = useState('');
  const [exportingKey, setExportingKey] = useState<string | null>(null);
  const [exportedRecord, setExportedRecord] = useState<AdminBusinessAssetRecord | null>(null);

  const generalLib = useTemplateLibrary(open ? 'general' : null);
  const adminLib = useTemplateLibrary(open ? 'mine' : null);
  const stepLib = useGlobalFunnelTemplates({
    includeDrafts: false,
    language: locale,
  });

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(rawSearch.trim()), 180);
    return () => window.clearTimeout(timer);
  }, [rawSearch]);

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setChosenType('website');
    setRawSearch('');
    setDebouncedSearch('');
    setSourceFilter('all');
    setIndustryFilter('all');
    setWorkspaceLabel('');
    setPendingItem(null);
    setCustomExportTitle('');
    setExportingKey(null);
    setExportedRecord(null);
  }, [open, mode]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !exportingKey) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, exportingKey, onClose]);

  const effectiveKind: 'website' | 'funnel' | 'form' =
    mode === 'form' ? 'form' : chosenType;

  const candidates = useMemo<CandidateTemplateItem[]>(() => {
    const items: CandidateTemplateItem[] = [];
    const seen = new Set<string>();

    const matchesCategory = (cat: string) => {
      if (effectiveKind === 'form') return cat === 'Forms';
      if (effectiveKind === 'funnel') return cat === 'Funnels';
      return cat === 'Websites' || cat === 'Landing Pages';
    };

    const pushManaged = (
      tpl: ManagedTemplate,
      sourceScope: 'super_admin' | 'admin',
      previewSource: 'catalog' | 'admin',
    ) => {
      if (!matchesCategory(tpl.category)) return;
      const loc = localizeManagedTemplate(tpl, ar);
      const dedupe = `${sourceScope}:${tpl.id}`;
      if (seen.has(dedupe)) return;
      seen.add(dedupe);
      const docPages =
        loc.builderDocument?.pages || loc.pageTemplate?.builderDocument?.pages || [];
      items.push({
        id: tpl.id,
        key: dedupe,
        targetKind: effectiveKind,
        sourceScope,
        previewSource,
        name: loc.name || tpl.name,
        description: loc.description || tpl.description || '',
        industry: tpl.industry || 'Business',
        goal: tpl.goal || 'Lead Generation',
        thumbnail:
          loc.thumbnail ||
          loc.pageTemplate?.thumbnail ||
          loc.pageTemplate?.image ||
          docPages[0]?.featuredImage ||
          '',
        color: loc.color || '#7C3AED',
        pagesCount: docPages.length || 1,
        managed: tpl,
      });
    };

    generalLib.templates
      .filter(tpl => tpl.active !== false && tpl.status !== 'Draft')
      .forEach(tpl => pushManaged(tpl, 'super_admin', 'catalog'));

    adminLib.templates.forEach(tpl => pushManaged(tpl, 'admin', 'admin'));

    if (effectiveKind === 'funnel') {
      stepLib.templates.forEach(st => {
        const dedupe = `step:${st.id}`;
        if (seen.has(dedupe)) return;
        seen.add(dedupe);
        const syntheticManaged: ManagedTemplate = {
          id: st.id,
          name: st.title,
          title_en: st.title_en || st.title,
          title_ar: st.title_ar || st.title,
          description: st.description || '',
          description_en: st.description_en || st.description || '',
          description_ar: st.description_ar || st.description || '',
          category: 'Funnels',
          industry: st.category || 'Sales Funnel',
          goal: st.category || 'Conversion',
          source: 'official',
          tags: [st.category],
          updated: st.updated || '',
          popularity: 0,
          color: st.color || '#7C3AED',
          active: true,
          status: 'Published',
          thumbnail: st.thumbnail || st.page?.featuredImage || '',
          useThumbnail: Boolean(st.thumbnail),
          content: {
            headline: st.title,
            steps: [st.page.name],
            settings: { enabled: true, language: ar ? 'ar' : 'en' },
          },
          builderDocument: {
            pages: [st.page],
            steps: [
              {
                id: st.page.id,
                label: st.page.name,
                pageId: st.page.id,
                type: st.category,
              },
            ],
            funnel: {
              name: st.title,
              goal: st.category,
              audience: '',
              offer: st.title,
              events: [],
              status: 'Published',
              pagesFlow: [st.page.id],
            },
            theme: {
              color: st.color || '#7C3AED',
              font: ar ? 'Cairo' : 'Inter',
              corners: 'Rounded',
            },
          },
        };
        items.push({
          id: st.id,
          key: dedupe,
          targetKind: 'funnel',
          sourceScope: 'super_admin',
          previewSource: 'step',
          name: st.title,
          description: st.description || '',
          industry: st.category || 'Funnel',
          goal: st.category || 'Conversion',
          thumbnail: st.thumbnail || st.page?.featuredImage || '',
          color: st.color || '#7C3AED',
          pagesCount: 1,
          managed: syntheticManaged,
        });
      });
    }

    return items;
  }, [generalLib.templates, adminLib.templates, stepLib.templates, effectiveKind, ar]);

  const industries = useMemo(
    () => Array.from(new Set(candidates.map(c => c.industry).filter(Boolean))),
    [candidates],
  );

  const filteredCandidates = useMemo(() => {
    return candidates.filter(item => {
      if (sourceFilter !== 'all' && item.sourceScope !== sourceFilter) return false;
      if (industryFilter !== 'all' && item.industry !== industryFilter) return false;
      if (debouncedSearch) {
        return matchesLocalizedSearch(debouncedSearch, [
          item.name,
          item.description,
          item.industry,
          item.goal,
        ]);
      }
      return true;
    });
  }, [candidates, sourceFilter, industryFilter, debouncedSearch]);

  const hasActiveFilters =
    Boolean(rawSearch.trim()) || sourceFilter !== 'all' || industryFilter !== 'all';

  const clearTemplateFilters = () => {
    setRawSearch('');
    setDebouncedSearch('');
    setSourceFilter('all');
    setIndustryFilter('all');
  };

  const getExternalPreviewUrl = (item: CandidateTemplateItem) => {
    const params = new URLSearchParams({
      template: item.id,
      source: item.previewSource,
      lang: ar ? 'ar' : 'en',
    });
    return `/admin-preview?${params.toString()}`;
  };

  const beginCustomizeAndExport = (item: CandidateTemplateItem) => {
    setPendingItem(item);
    setCustomExportTitle(item.name);
    if (!workspaceLabel.trim()) {
      setWorkspaceLabel(
        item.sourceScope === 'admin' ? t('sourceAdmin') : t('sourceSuperAdmin'),
      );
    }
  };

  const handleExportTemplate = async (item: CandidateTemplateItem, customName?: string) => {
    if (exportingKey) return;
    setExportingKey(item.key);
    try {
      const finalTitle = (customName ?? customExportTitle).trim() || item.name;
      const defaultWsLabel =
        workspaceLabel.trim() ||
        (item.sourceScope === 'admin'
          ? t('sourceAdmin')
          : t('sourceSuperAdmin'));
      const record = await exportTemplateToAdminBusinessAssets({
        adminUid,
        template: item.managed,
        targetKind: item.targetKind,
        sourceScope: item.previewSource === 'step' ? 'step' : item.sourceScope,
        workspaceLabel: defaultWsLabel,
        customName: finalTitle,
      });
      setPendingItem(null);
      setExportedRecord(record);
      setStep(mode === 'website_funnel' ? 3 : 2);
      onExported?.(record);
      showToast.success(
        tr(
          `"${finalTitle}" exported to your Business Assets!`,
          `تم تصدير "${finalTitle}" إلى أصول الأعمال بنجاح!`,
          `"${finalTitle}" geëxporteerd naar Bedrijfsmiddelen!`,
          `"${finalTitle}" in Geschäftsressourcen exportiert!`,
        ),
      );
    } catch (err) {
      showToast.error(backendError(err));
    } finally {
      setExportingKey(null);
    }
  };

  if (!open || typeof document === 'undefined') return null;

  const isLoading = generalLib.loading && adminLib.loading;
  const isStep1TypeChoice = mode === 'website_funnel' && step === 1;
  const isBrowseStep =
    (mode === 'website_funnel' && step === 2) || (mode === 'form' && step === 1);
  const isDoneStep =
    (mode === 'website_funnel' && step === 3) || (mode === 'form' && step === 2);

  const totalSteps = mode === 'website_funnel' ? 3 : 2;
  const currentStepNum = step;

  const ForwardIcon = ar ? ArrowLeft : ArrowRight;
  const BackIcon = ar ? ArrowRight : ArrowLeft;

  return createPortal(
    <div
      className="ba-modal-backdrop"
      dir={dir}
      onMouseDown={e => {
        if (e.target === e.currentTarget && !exportingKey) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 10 }}
        transition={{ duration: 0.18, ease: 'easeOut' }}
        className={`ba-modal-dialog ${isBrowseStep ? 'is-wide' : ''}`}
        role="dialog"
        aria-modal="true"
        onMouseDown={e => e.stopPropagation()}
      >
        {/* Header */}
        <header className="ba-modal-header">
          <div className="ba-modal-header-left">
            {(pendingItem || (mode === 'website_funnel' && step === 2)) && (
              <button
                type="button"
                className="ba-btn sm subtle"
                disabled={Boolean(exportingKey)}
                onClick={() => {
                  if (pendingItem) {
                    setPendingItem(null);
                  } else {
                    setStep(1);
                  }
                }}
              >
                <BackIcon size={14} className="ba-no-rtl-flip" />
                {tr('Back', 'رجوع', 'Terug', 'Zurück')}
              </button>
            )}
            <span className="ba-modal-icon">
              {mode === 'form' ? <FileText size={19} /> : <LayoutTemplate size={19} />}
            </span>
            <div>
              <div className="ba-modal-title-row">
                <h2>
                  {mode === 'form'
                    ? tr(
                        'Export Form Template to Business Assets',
                        'إضافة نموذج من قوالب Upklick',
                        'Formuliersjabloon exporteren',
                        'Formularvorlage exportieren',
                      )
                    : isStep1TypeChoice
                      ? tr(
                          'Add Asset to Business Assets',
                          'إضافة أصل إلى أصول الأعمال',
                          'Asset toevoegen aan Bedrijfsmiddelen',
                          'Asset zu Geschäftsressourcen hinzufügen',
                        )
                      : chosenType === 'website'
                        ? tr(
                            'Choose Upklick Website Template',
                            'اختر قالب موقع من قوالب Upklick',
                            'Kies een Upklick-websitesjabloon',
                            'Upklick-Website-Vorlage auswählen',
                          )
                        : tr(
                            'Choose Upklick Funnel Template',
                            'اختر قالب فانل من قوالب Upklick',
                            'Kies een Upklick-funnelsjabloon',
                            'Upklick-Funnel-Vorlage auswählen',
                          )}
                </h2>
                <span className="ba-step-badge">
                  {tr(
                    `Step ${currentStepNum} of ${totalSteps}`,
                    `خطوة ${currentStepNum} من ${totalSteps}`,
                    `Stap ${currentStepNum} van ${totalSteps}`,
                    `Schritt ${currentStepNum} von ${totalSteps}`,
                  )}
                </span>
              </div>
              <p>
                {isStep1TypeChoice
                  ? tr(
                      'Select whether you want to export a Website or a Funnel template into your shared Admin & Agency Assets.',
                      'حدد نوع الأصل الذي ترغب في تصدير نسخة نظيفة منه إلى أصول الأعمال لإدارته ومشاركته مع مستخدمي الوكالات.',
                      'Kies of u een Website- of Funnelsjabloon wilt exporteren naar uw gedeelde bedrijfsmiddelen.',
                      'Wählen Sie, ob Sie eine Website- oder Funnel-Vorlage in Ihre Geschäftsressourcen exportieren möchten.',
                    )
                  : isBrowseStep
                    ? tr(
                        'Preview any Super Admin or Admin template in a full external page, then export a clean copy to Business Assets.',
                        'استعرض قوالب السوبر أدمين وقوالب الأدمين مع معاينة احترافية في صفحة جديدة، ثم صدّر نسخة نظيفة مباشرة إلى أصول الأعمال.',
                        'Bekijk elk sjabloon op een volledige externe pagina en exporteer een schone kopie.',
                        'Öffnen Sie jede Vorlage in einer neuen Vorschauseite und exportieren Sie eine saubere Kopie.',
                      )
                    : tr(
                        'Your exported copy is now saved in Business Assets and ready for you and your Agency users.',
                        'تم حفظ النسخة المُصدَّرة في أصول الأعمال وهي متاحة الآن لك ولمستخدمي الوكالات التابعين لك.',
                        'Uw geëxporteerde kopie is opgeslagen in Bedrijfsmiddelen en direct beschikbaar.',
                        'Ihre exportierte Kopie wurde in den Geschäftsressourcen gespeichert und steht sofort bereit.',
                      )}
              </p>
            </div>
          </div>

          <button
            type="button"
            className="ba-icon-btn"
            aria-label={tr('Close', 'إغلاق', 'Sluiten', 'Schließen')}
            disabled={Boolean(exportingKey)}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>

        {/* Body */}
        <div className="ba-modal-body">
          <AnimatePresence mode="wait">
            {isStep1TypeChoice && (
              <motion.div
                key="step-type-choice"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.16 }}
                className="ba-export-step1"
              >
                <div className="ba-type-choice-grid">
                  <button
                    type="button"
                    className={`ba-type-choice-card ${chosenType === 'website' ? 'is-selected' : ''}`}
                    onClick={() => setChosenType('website')}
                  >
                    <div className="ba-type-choice-top">
                      <span className="ba-type-choice-icon">
                        <Globe2 size={24} />
                      </span>
                      <span className="ba-type-choice-radio">
                        {chosenType === 'website' && <Check size={13} />}
                      </span>
                    </div>
                    <h3>{tr('Website', 'موقع إلكتروني (Website)', 'Website', 'Website')}</h3>
                    <p>
                      {tr(
                        'Multi-page brand websites, storefronts, and agency portals from Upklick Templates.',
                        'مواقع متعددة الصفحات وصفحات أعمال متكاملة جاهزة للتصدير وإعادة الاستخدام لدى مستخدمي الوكالة.',
                        'Meerpagina-merkwebsites en bedrijfsportalen uit Upklick-sjablonen.',
                        'Mehrseitige Marken-Websites und Agenturportale aus den Upklick-Vorlagen.',
                      )}
                    </p>
                  </button>

                  <button
                    type="button"
                    className={`ba-type-choice-card ${chosenType === 'funnel' ? 'is-selected' : ''}`}
                    onClick={() => setChosenType('funnel')}
                  >
                    <div className="ba-type-choice-top">
                      <span className="ba-type-choice-icon funnel">
                        <Filter size={24} />
                      </span>
                      <span className="ba-type-choice-radio">
                        {chosenType === 'funnel' && <Check size={13} />}
                      </span>
                    </div>
                    <h3>{tr('Sales / Lead Funnel', 'مسار فانل (Funnel)', 'Funnel', 'Funnel')}</h3>
                    <p>
                      {tr(
                        'High-converting opt-in, sales, booking, and checkout funnels ready for rapid deployment.',
                        'مسارات تحويل ومبيعات وحجز عالية الأداء جاهزة للتصدير والمشاركة الفورية مع مستخدمي الوكالة.',
                        'Hoogconverterende opt-in-, verkoop- en boekingsfunnels klaar voor gebruik.',
                        'Konversionsstarke Opt-in-, Verkaufs- und Buchungs-Funnels zur sofortigen Nutzung.',
                      )}
                    </p>
                  </button>
                </div>

                <label className="ba-field" style={{ marginTop: 16 }}>
                  <span>
                    {tr(
                      'Category / Workspace Tag (optional)',
                      'تصنيف المساحة / القسم (اختياري)',
                      'Werkruimtelabel (optioneel)',
                      'Arbeitsbereich-Bezeichnung (optional)',
                    )}
                  </span>
                  <input
                    value={workspaceLabel}
                    onChange={e => setWorkspaceLabel(e.target.value)}
                    maxLength={80}
                    placeholder={tr(
                      'e.g. Marketing Campaigns, Online Store, Consulting...',
                      'مثال: الحملات التسويقية، المتجر الإلكتروني، الدورات التدريبية...',
                      'bijv. Marketingcampagnes, Webshop...',
                      'z. B. Marketingkampagnen, Online-Shop...',
                    )}
                  />
                </label>

                <div className="ba-modal-footer-inline">
                  <button type="button" className="ba-btn subtle" onClick={onClose}>
                    {tr('Cancel', 'إلغاء', 'Annuleren', 'Abbrechen')}
                  </button>
                  <button
                    type="button"
                    className="ba-btn primary"
                    onClick={() => setStep(2)}
                  >
                    <span>
                      {tr(
                        'Browse Upklick Templates',
                        'استعراض قوالب Upklick',
                        'Upklick-sjablonen bekijken',
                        'Upklick-Vorlagen durchsuchen',
                      )}
                    </span>
                    <ForwardIcon size={15} className="ba-no-rtl-flip" />
                  </button>
                </div>
              </motion.div>
            )}

            {isBrowseStep && pendingItem && (
              <motion.form
                key="step-customize-export-title"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.16 }}
                className="ba-export-customize-panel"
                onSubmit={e => {
                  e.preventDefault();
                  void handleExportTemplate(pendingItem, customExportTitle);
                }}
              >
                <div className="ba-confirm-target-box">
                  <div className="ba-confirm-target-top">
                    <strong>{pendingItem.name}</strong>
                    <span className="ba-media-tag">{pendingItem.industry}</span>
                  </div>
                  {pendingItem.description && <small>{pendingItem.description}</small>}
                </div>

                <label className="ba-field">
                  <span>
                    {tr(
                      'Custom Asset Title / Name *',
                      'اسم الأصل المخصص عند التصدير *',
                      'Aangepaste naam voor asset *',
                      'Benutzerdefinierter Asset-Name *',
                    )}
                  </span>
                  <input
                    required
                    autoFocus
                    value={customExportTitle}
                    onChange={e => setCustomExportTitle(e.target.value)}
                    maxLength={180}
                    placeholder={pendingItem.name}
                  />
                </label>

                <label className="ba-field">
                  <span>
                    {tr(
                      'Workspace / Category Label',
                      'تصنيف المساحة / القسم',
                      'Werkruimtelabel',
                      'Arbeitsbereich-Bezeichnung',
                    )}
                  </span>
                  <input
                    value={workspaceLabel}
                    onChange={e => setWorkspaceLabel(e.target.value)}
                    maxLength={80}
                    placeholder={tr(
                      'e.g. Marketing Campaigns, Main Store, Sales...',
                      'مثال: الحملات التسويقية، المتجر الإلكتروني، المبيعات...',
                    )}
                  />
                </label>

                <div className="ba-modal-footer-inline">
                  <a
                    href={getExternalPreviewUrl(pendingItem)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ba-btn"
                  >
                    <ExternalLink size={14} />
                    <span>{t('externalPreview')}</span>
                  </a>
                  <button
                    type="button"
                    className="ba-btn subtle"
                    disabled={Boolean(exportingKey)}
                    onClick={() => setPendingItem(null)}
                  >
                    {tr('Back to Templates', 'العودة للقوالب', 'Terug', 'Zurück')}
                  </button>
                  <button
                    type="submit"
                    className="ba-btn primary"
                    disabled={Boolean(exportingKey) || !customExportTitle.trim()}
                  >
                    {exportingKey === pendingItem.key ? (
                      <>
                        <LoaderCircle size={14} className="animate-spin" />
                        <span>{tr('Exporting...', 'جارٍ التصدير...', 'Exporteren...', 'Exportiert...')}</span>
                      </>
                    ) : (
                      <>
                        <Check size={14} />
                        <span>
                          {tr(
                            'Confirm & Save Asset',
                            'تأكيد التصدير وحفظ الأصل',
                            'Bevestigen & exporteren',
                            'Bestätigen & exportieren',
                          )}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </motion.form>
            )}

            {isBrowseStep && !pendingItem && (
              <motion.div
                key="step-browse-templates"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.16 }}
                className="ba-export-browse"
              >
                {/* Controls Bar */}
                <div className="ba-filter-bar compact">
                  <div className="ba-search-box">
                    <Search size={15} className="ba-search-icon" />
                    <input
                      type="text"
                      autoComplete="off"
                      spellCheck={false}
                      value={rawSearch}
                      onChange={e => setRawSearch(e.target.value)}
                      placeholder={tr(
                        'Search Upklick templates by name, industry, or goal...',
                        'ابحث في قوالب Upklick بالاسم أو المجال أو الهدف...',
                        'Zoek Upklick-sjablonen op naam of branche...',
                        'Upklick-Vorlagen nach Name oder Branche durchsuchen...',
                      )}
                    />
                    {rawSearch && (
                      <button
                        type="button"
                        className="ba-search-clear"
                        onClick={() => {
                          setRawSearch('');
                          setDebouncedSearch('');
                        }}
                        aria-label={tr('Clear search', 'مسح البحث')}
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>

                  <div className="ba-filter-controls">
                    <BASelect
                      value={sourceFilter}
                      onChange={val =>
                        setSourceFilter(val as 'all' | 'super_admin' | 'admin')
                      }
                      isFiltered={sourceFilter !== 'all'}
                      ariaLabel={tr('Template source', 'مصدر القالب')}
                      options={[
                        {
                          value: 'all',
                          label: tr('All Upklick Templates', 'كل قوالب Upklick', 'Alle sjablonen', 'Alle Vorlagen'),
                        },
                        { value: 'super_admin', label: t('sourceSuperAdmin') },
                        { value: 'admin', label: t('sourceAdmin') },
                      ]}
                    />

                    <BASelect
                      value={industryFilter}
                      onChange={setIndustryFilter}
                      isFiltered={industryFilter !== 'all'}
                      ariaLabel={tr('Industry', 'المجال')}
                      options={[
                        {
                          value: 'all',
                          label: tr('All Categories', 'كل المجالات', 'Alle categorieën', 'Alle Kategorien'),
                        },
                        ...industries.map(ind => ({ value: ind, label: ind })),
                      ]}
                    />

                    {hasActiveFilters && (
                      <button
                        type="button"
                        className="ba-clear-btn"
                        onClick={clearTemplateFilters}
                      >
                        <RotateCcw size={13} />
                        <span>{t('clearFilters')}</span>
                      </button>
                    )}
                  </div>
                </div>

                {mode === 'form' && (
                  <div style={{ marginBottom: 12 }}>
                    <input
                      className="ba-inline-ws-input"
                      value={workspaceLabel}
                      onChange={e => setWorkspaceLabel(e.target.value)}
                      maxLength={80}
                      placeholder={tr(
                        'Optional workspace / department tag (e.g. Sales, Marketing & Growth, Support)...',
                        'وسم القسم / مساحة العمل (اختياري — مثال: التسويق والنمو، المبيعات، خدمة العملاء)...',
                        'Optioneel afdelingslabel (bijv. Verkoop, Marketing)...',
                        'Optionales Abteilungs-Label (z. B. Vertrieb, Marketing)...',
                      )}
                    />
                  </div>
                )}

                {isLoading ? (
                  <div className="ba-empty-state compact" role="status">
                    <LoaderCircle size={26} className="animate-spin" style={{ color: '#7c3aed' }} />
                    <h4>
                      {tr(
                        'Loading Upklick Templates...',
                        'جارٍ تحميل قوالب Upklick...',
                        'Upklick-sjablonen laden...',
                        'Upklick-Vorlagen werden geladen...',
                      )}
                    </h4>
                  </div>
                ) : filteredCandidates.length === 0 ? (
                  <div className="ba-empty-state compact">
                    <Layers3 size={28} style={{ color: '#7c3aed' }} />
                    <h4>
                      {tr(
                        'No matching templates found',
                        'لا توجد قوالب مطابقة للفلاتر الحالية',
                        'Geen overeenkomende sjablonen gevonden',
                        'Keine passenden Vorlagen gefunden',
                      )}
                    </h4>
                    {hasActiveFilters && (
                      <button type="button" className="ba-btn sm" onClick={clearTemplateFilters}>
                        {t('clearFilters')}
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="ba-tpl-export-grid">
                    {filteredCandidates.map(item => {
                      const isExporting = exportingKey === item.key;
                      const pageTpl = pageCatalogTemplates([
                        localizeManagedTemplate(item.managed, ar),
                      ])[0];
                      return (
                        <article key={item.key} className="ba-tpl-card">
                          <div className="ba-tpl-thumb">
                            {item.thumbnail ? (
                              <img src={item.thumbnail} alt={item.name} loading="lazy" />
                            ) : pageTpl && effectiveKind !== 'form' ? (
                              <div className="ba-tpl-live-thumb">
                                <TemplateDesignThumbnail
                                  asset={templateDesignAsset(pageTpl)}
                                  language={locale}
                                />
                              </div>
                            ) : pageTpl && effectiveKind === 'form' ? (
                              <div className="ba-tpl-live-thumb">
                                <FormTemplatePreview template={pageTpl} />
                              </div>
                            ) : (
                              <div
                                className="ba-tpl-fallback"
                                style={{
                                  background: `linear-gradient(135deg, ${item.color}22, ${item.color}08)`,
                                }}
                              >
                                <LayoutTemplate size={30} style={{ color: item.color }} />
                              </div>
                            )}

                            <span
                              className={`ba-tpl-source-pill ${item.sourceScope === 'admin' ? 'admin' : 'official'}`}
                            >
                              <Sparkles size={10} />
                              {item.sourceScope === 'admin'
                                ? tr('Admin Template', 'قالب أدمين', 'Admin-sjabloon', 'Admin-Vorlage')
                                : tr('Upklick Official', 'Upklick رسمي', 'Upklick Officieel', 'Upklick Offiziell')}
                            </span>
                          </div>

                          <div className="ba-tpl-body">
                            <h3>{item.name}</h3>
                            <small className="ba-tpl-meta">
                              {item.industry} ·{' '}
                              {effectiveKind === 'form'
                                ? tr('Lead Form', 'نموذج بيانات', 'Leadformulier', 'Lead-Formular')
                                : `${item.pagesCount} ${
                                    item.pagesCount === 1
                                      ? tr('Page', 'صفحة', 'Pagina', 'Seite')
                                      : tr('Pages', 'صفحات', 'Pagina’s', 'Seiten')
                                  }`}
                            </small>
                            {item.description && <p>{item.description}</p>}
                          </div>

                          <div className="ba-tpl-footer">
                            <a
                              href={getExternalPreviewUrl(item)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="ba-btn sm"
                              title={t('externalPreview')}
                            >
                              <ExternalLink size={13} />
                              <span>
                                {tr(
                                  'Preview in New Tab',
                                  'معاينة في صفحة جديدة',
                                  'Voorbeeld (nieuw tabblad)',
                                  'Vorschau (neuer Tab)',
                                )}
                              </span>
                            </a>

                            <button
                              type="button"
                              className="ba-btn sm primary"
                              disabled={Boolean(exportingKey)}
                              onClick={() => beginCustomizeAndExport(item)}
                            >
                              {isExporting ? (
                                <>
                                  <LoaderCircle size={13} className="animate-spin" />
                                  <span>{tr('Exporting...', 'جارٍ التصدير...', 'Exporteren...', 'Exportiert...')}</span>
                                </>
                              ) : (
                                <>
                                  <Check size={13} />
                                  <span>
                                    {tr(
                                      'Export to Assets',
                                      'تصدير للأصول',
                                      'Exporteer',
                                      'Exportieren',
                                    )}
                                  </span>
                                </>
                              )}
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </motion.div>
            )}

            {isDoneStep && exportedRecord && (
              <motion.div
                key="step-done"
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                className="ba-export-success"
              >
                <span className="ba-export-success-orb">
                  <CheckCircle2 size={34} />
                </span>
                <h3>
                  {tr(
                    'Exported Successfully to Business Assets!',
                    'تم تصدير القالب إلى أصول الأعمال بنجاح!',
                    'Succesvol geëxporteerd naar Bedrijfsmiddelen!',
                    'Erfolgreich in Geschäftsressourcen exportiert!',
                  )}
                </h3>
                <p>
                  {tr(
                    `"${ar && exportedRecord.title_ar ? exportedRecord.title_ar : exportedRecord.name}" is now active in your Admin Business Assets and available to your Agency users.`,
                    `الأصل "${ar && exportedRecord.title_ar ? exportedRecord.title_ar : exportedRecord.name}" أصبح نشطاً الآن في أصول الأعمال ومتاحاً للاستخدام لك ولمستخدمي الوكالات.`,
                    `"${exportedRecord.name}" is nu actief in uw Bedrijfsmiddelen en beschikbaar voor uw Agency users.`,
                    `"${exportedRecord.name}" ist jetzt in Ihren Geschäftsressourcen aktiv und für Ihre Agency-User verfügbar.`,
                  )}
                </p>

                <div className="ba-export-success-actions">
                  <a
                    href={`/admin-preview?businessAsset=${encodeURIComponent(exportedRecord.id)}&admin=${encodeURIComponent(adminUid)}&lang=${ar ? 'ar' : 'en'}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ba-btn"
                  >
                    <ExternalLink size={15} />
                    <span>{t('externalPreview')}</span>
                  </a>
                  <button
                    type="button"
                    className="ba-btn subtle"
                    onClick={() => {
                      setExportedRecord(null);
                      setStep(mode === 'website_funnel' ? 2 : 1);
                    }}
                  >
                    {tr(
                      'Export Another Template',
                      'تصدير قالب آخر',
                      'Nog een sjabloon exporteren',
                      'Weitere Vorlage exportieren',
                    )}
                  </button>
                  <button type="button" className="ba-btn primary" onClick={onClose}>
                    {tr('Done', 'تم', 'Klaar', 'Fertig')}
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </div>,
    document.body,
  );
}
