import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Check,
  CloudDownload,
  ExternalLink,
  Eye,
  LayoutTemplate,
  LoaderCircle,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { useSelector } from 'react-redux';
import type { RootState } from '../store';
import { usePageTemplateCatalogState } from '../backend/pageTemplateCatalog';
import { AssetSelect } from './AssetControls';
import { FormTemplatePreview } from './FormTemplatePreview';
import { LazyBackground } from '../components/common/LazyBackground';
import { TemplateDesignThumbnail, templateDesignAsset } from './TemplateDesign';
import type { PageTemplate } from './page-templates';
import { motion } from 'framer-motion';
import { useWorkspaceMotion } from './WorkspaceMotion';
import { localizeNode, translateText, useUILanguage } from '../i18n/display';
import { matchesLocalizedSearch } from '../utils/arabicSearch';
import './funnel-creator-pages.css';
import { TemplatePriceControls, TemplatePriceBadge } from './admin/TemplatePriceControls';
import { DEFAULT_TEMPLATE_FILTER, matchesTemplatePrice, compareTemplatePrice } from '../backend/templatePricing';
import { useTemplatePurchase } from './admin/TemplateCheckout';

export type TemplateModalCategory = 'Funnels' | 'Websites' | 'Forms';

interface TemplateSelectionModalProps {
  open: boolean;
  category: TemplateModalCategory;
  selectedId?: string;
  onClose: () => void;
  /** Selection mode (e.g. CreateFunnelPage): picks template and returns to configurator */
  onSelect?: (template: PageTemplate) => void;
  /** Direct install mode (e.g. Website / Form creation): creates asset from template */
  onInstall?: (template: PageTemplate) => void | Promise<unknown>;
}

export function TemplateSelectionModal({
  open,
  category,
  selectedId,
  onClose,
  onSelect,
  onInstall,
}: TemplateSelectionModalProps) {
  const uiLang = useUILanguage();
  const { reveal, card } = useWorkspaceMotion();
  const [priceFilter, setPriceFilter] = useState(DEFAULT_TEMPLATE_FILTER);
  const purchase = useTemplatePurchase();
  const ar = uiLang.startsWith('ar');
  const theme = useSelector((s: RootState) => s.ui.theme);
  const isDark =
    theme === 'dark' ||
    (typeof document !== 'undefined' && document.documentElement.classList.contains('dark'));

  const { templates: allTemplates, loading } = usePageTemplateCatalogState();

  const [search, setSearch] = useState('');
  const [industry, setIndustry] = useState('All industries');
  const [goal, setGoal] = useState('All goals');
  const [installingId, setInstallingId] = useState<string | null>(null);
  if (!open && installingId !== null) {
    setInstallingId(null);
  }

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.querySelector('dialog[open], .bl-scrim')) return;
        if (document.querySelector('[data-radix-popper-content-wrapper]')) return;
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  const categoryTemplates = useMemo(
    () =>
      allTemplates.filter(t =>
        category === 'Funnels'
          ? t.mode === 'funnel'
          : category === 'Websites'
            ? t.mode === 'website'
            : t.mode === 'form',
      ),
    [allTemplates, category],
  );

  const industries = useMemo(
    () => ['All industries', ...Array.from(new Set(categoryTemplates.map(t => t.industry).filter(Boolean)))],
    [categoryTemplates],
  );

  const goals = useMemo(
    () => ['All goals', ...Array.from(new Set(categoryTemplates.map(t => t.goal).filter(Boolean)))],
    [categoryTemplates],
  );

  const filtered = useMemo(
    () =>
      categoryTemplates.filter(tpl => {
        const matchInd = industry === 'All industries' || tpl.industry === industry;
        const matchGoal = goal === 'All goals' || tpl.goal === goal;
        const matchQuery = matchesLocalizedSearch(search.trim(), [
          tpl.name,
          tpl.title,
          tpl.industry,
          tpl.goal,
          translateText(tpl.goal),
          tpl.description || '',
          ...(tpl.tags || []),
          tpl.categoryLabel || '',
        ]);
        return matchInd && matchGoal && matchQuery && matchesTemplatePrice(tpl, priceFilter);
      }).sort((a, b) => compareTemplatePrice(a, b, priceFilter)),
    [categoryTemplates, industry, goal, search, priceFilter],
  );

  if (!open || typeof document === 'undefined') return null;

  const modalTitle =
    category === 'Funnels'
      ? ar
        ? 'اختر قالب المسار'
        : translateText('Choose a Funnel Template')
      : category === 'Websites'
        ? ar
          ? 'اختر قالب الموقع'
          : translateText('Choose a Website Template')
        : ar
          ? 'اختر قالب النموذج'
          : translateText('Choose a Form Template');

  const modalSubtitle =
    category === 'Funnels'
      ? ar
        ? 'استعرض القوالب الجاهزة وعاينها مباشرة قبل اختيار القالب المناسب لمسارك.'
        : translateText('Browse conversion-ready funnel templates, preview any layout, and select one to customize.')
      : category === 'Websites'
        ? ar
          ? 'اختر تصميماً احترافياً جاهزاً للتعديل الفوري وإطلاقه لمشروعك.'
          : translateText('Pick a professionally crafted website template and customize every section.')
        : ar
          ? 'اختر قالب نموذج عالي التحويل لجمع بيانات العملاء وربطه مع CRM.'
          : translateText('Select a ready-made lead capture or survey form template to launch in seconds.');

  const handleChoose = async (tpl: PageTemplate) => {
    await purchase.choose(tpl, () => installChosen(tpl));
  };
  const installChosen = async (tpl: PageTemplate) => {
    if (installingId) return;
    if (onSelect) {
      onSelect(tpl);
      onClose();
      return;
    }
    if (onInstall) {
      setInstallingId(tpl.id);
      try {
        await onInstall(tpl);
      } finally {
        setInstallingId(null);
      }
    }
  };

  const getPreviewHref = (tpl: PageTemplate) =>
    `/template-preview/${encodeURIComponent(tpl.id)}?${new URLSearchParams({
      source: tpl.previewSource || 'catalog',
      lang: uiLang,
    }).toString()}`;

  return createPortal(
    <>{purchase.checkout}<div
      className={`tsm-backdrop${isDark ? ' is-dark' : ''}`}
      dir={ar ? 'rtl' : 'ltr'}
      onMouseDown={e => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <motion.section {...reveal}
        className="tsm-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tsm-dialog-title"
        onMouseDown={e => e.stopPropagation()}
      >
        {/* Header */}
        <header className="tsm-header">
          <div className="tsm-header-main">
            <span className="tsm-header-icon" aria-hidden="true">
              <LayoutTemplate size={19} />
            </span>
            <div className="tsm-header-copy">
              <div className="tsm-title-row">
                <h2 id="tsm-dialog-title">{modalTitle}</h2>
                <span className="tsm-count-pill">
                  {ar
                    ? `${filtered.length} قالب`
                    : `${filtered.length} ${translateText('templates')}`}
                </span>
              </div>
              <p>{modalSubtitle}</p>
            </div>
          </div>

          <div className="tsm-header-actions">
            <button
              type="button"
              className="tsm-close-btn"
              onClick={onClose}
              aria-label={translateText('Close')}
            >
              <X size={17} />
            </button>
          </div>
        </header>

        <>
            {/* Filter Toolbar */}
            <TemplatePriceControls value={priceFilter} onChange={setPriceFilter}/>
            <div className="tsm-toolbar">
              <div className="tsm-search">
                <Search size={15} aria-hidden="true" />
                <input
                  type="text"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  data-lpignore="true"
                  data-1p-ignore="true"
                  data-form-type="other"
                  aria-label={translateText('Search templates')}
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder={
                    ar
                      ? 'ابحث بالاسم أو المجال أو الهدف...'
                      : translateText('Search templates by name, industry, or goal...')
                  }
                />
                {search && (
                  <button
                    type="button"
                    className="tsm-search-clear"
                    onClick={() => setSearch('')}
                    aria-label={translateText('Clear search')}
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              <div className="tsm-filters-group">
                <AssetSelect
                  label="Template industry"
                  value={industry}
                  options={industries}
                  onChange={setIndustry}
                />
                <AssetSelect
                  label="Template goal"
                  value={goal}
                  options={goals}
                  onChange={setGoal}
                />
                {(search || industry !== 'All industries' || goal !== 'All goals') && (
                  <button
                    type="button"
                    className="tsm-reset-btn"
                    onClick={() => {
                      setSearch('');
                      setIndustry('All industries');
                      setGoal('All goals');
                    }}
                  >
                    <RotateCcw size={13} />
                    <span>{ar ? 'إعادة ضبط' : translateText('Reset')}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="tsm-body">
              {loading ? (
                <div className="tsm-empty">
                  <LoaderCircle size={26} className="animate-spin" />
                  <p>{translateText('Loading templates…')}</p>
                </div>
              ) : filtered.length === 0 ? (
                <div className="tsm-empty">
                  <Sparkles size={26} />
                  <b>
                    {ar
                      ? 'لا توجد قوالب مطابقة لبحثك'
                      : translateText('No templates match your filters')}
                  </b>
                  <p>
                    {ar
                      ? 'جرّب تغيير كلمات البحث أو إزالة الفلاتر لعرض جميع القوالب المتاحة.'
                      : translateText('Try clearing your search or choosing another industry filter.')}
                  </p>
                  <button
                    type="button"
                    className="tsm-reset-btn"
                    onClick={() => {
                      setSearch('');
                      setIndustry('All industries');
                      setGoal('All goals');
                    }}
                  >
                    <RotateCcw size={13} />
                    <span>{translateText('Show all templates')}</span>
                  </button>
                </div>
              ) : (
                <div className="tsm-grid">
                  {filtered.map(tpl => {
                    const isBlank = tpl.id === 'blank-form-template';
                    const isSelected = Boolean(selectedId && selectedId === tpl.id);
                    const isBusy = installingId === tpl.id;
                    const hasDesign = Boolean(tpl.design || (tpl.previewSource && !isBlank));
                    const cover = !isBlank && (!hasDesign || tpl.useThumbnail) && tpl.thumbnail;

                    return (
                      <motion.article {...card}
                        key={`${tpl.previewSource || 'catalog'}:${tpl.id}`}
                        className={`tsm-card${isSelected ? ' is-selected' : ''}`}
                        data-template-id={tpl.id}
                      >
                        <div
                          className="tsm-card-thumb"
                          onClick={() => void handleChoose(tpl)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={e => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              void handleChoose(tpl);
                            }
                          }}
                        >
                          {cover ? (
                            <img src={cover} alt="" loading="lazy" decoding="async" />
                          ) : hasDesign ? (
                            <TemplateDesignThumbnail
                              asset={templateDesignAsset(tpl)}
                              language={uiLang}
                            />
                          ) : tpl.mode === 'form' ? (
                            <FormTemplatePreview template={tpl} />
                          ) : (
                            <LazyBackground
                              className="tsm-card-fallback"
                              image={tpl.image || tpl.thumbnail || ''}
                            >
                              <small>
                                {localizeNode(
                                  tpl.mode === 'funnel'
                                    ? `Funnel · ${tpl.builderDocument?.steps?.length || 3} steps`
                                    : `Website · ${tpl.builderDocument?.pages?.length || 1} pages`,
                                )}
                              </small>
                              <strong>{localizeNode(tpl.title || tpl.name)}</strong>
                            </LazyBackground>
                          )}

                          {!isBlank && (
                            <a
                              className="tsm-preview-pill"
                              href={getPreviewHref(tpl)}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={e => e.stopPropagation()}
                              onKeyDown={e => e.stopPropagation()}
                              title={translateText('Open preview in new tab')}
                            >
                              <Eye size={12} />
                              <span>{translateText('Preview')}</span>
                              <ExternalLink size={10} />
                            </a>
                          )}

                          {isSelected && (
                            <span className="tsm-selected-badge">
                              <Check size={12} strokeWidth={3} />
                              {ar ? 'محدد' : translateText('Selected')}
                            </span>
                          )}
                        </div>

                        <div className="tsm-card-body">
                          <div className="tsm-card-meta">
                            <b>{tpl.name}</b>
                            <TemplatePriceBadge value={tpl} order={purchase.orderFor(tpl)}/>
                            <small>
                              {tpl.categoryLabel && <>{tpl.categoryLabel} · </>}
                              {translateText(tpl.industry)} · {translateText(tpl.goal)}
                              {(tpl.popularity ?? 0) > 0 && (
                                <span className="tsm-pop">
                                  · <CloudDownload size={11} />
                                  {(tpl.popularity ?? 0).toLocaleString('en-US')}
                                </span>
                              )}
                            </small>
                          </div>

                          <button
                            type="button"
                            className={`tsm-choose-btn${isSelected ? ' is-selected' : ''}`}
                            disabled={Boolean(installingId)}
                            onClick={() => void handleChoose(tpl)}
                          >
                            {isBusy ? (
                              <>
                                <LoaderCircle size={13} className="animate-spin" />
                                <span>{translateText('Creating...')}</span>
                              </>
                            ) : isSelected ? (
                              <>
                                <Check size={13} strokeWidth={2.6} />
                                <span>{ar ? 'تم الاختيار' : translateText('Selected')}</span>
                              </>
                            ) : (
                              <>
                                <span>
                                  {isBlank
                                    ? translateText('Start Blank Form')
                                    : onSelect
                                      ? ar
                                        ? 'اختيار القالب'
                                        : translateText('Select Template')
                                      : ar
                                        ? 'استخدام القالب'
                                        : translateText('Use Template')}
                                </span>
                                <ArrowRight size={13} className="cfp-cta-arrow" />
                              </>
                            )}
                          </button>
                        </div>
                      </motion.article>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Footer */}
            <footer className="tsm-footer">
              <span className="tsm-footer-hint">
                {ar
                  ? 'جميع القوالب قابلة للتخصيص الكامل بعد الإنشاء.'
                  : translateText('Every template is 100% customizable inside the visual builder.')}
              </span>
              <button type="button" className="tsm-cancel-btn" onClick={onClose}>
                {translateText('Close')}
              </button>
            </footer>
          </>
      </motion.section>
    </div></>,
    document.body,
  );
}
