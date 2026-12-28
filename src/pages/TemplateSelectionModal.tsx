import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CloudDownload,
  ExternalLink,
  Eye,
  Globe,
  Layers3,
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
import { useIsMobileTemplateGrid } from './PageTemplateLibrary';
import type { PageTemplate } from './page-templates';
import type { TemplateOrder } from '../backend/templateOrders';
import { backendError } from '../backend/firebase';
import { localizeNode, translateText, useUILanguage } from '../i18n/display';
import { matchesLocalizedSearch } from '../utils/arabicSearch';
import './funnel-creator-pages.css';
import { TemplatePriceControls, TemplatePriceBadge } from './admin/TemplatePriceControls';
import {
  DEFAULT_TEMPLATE_FILTER,
  compareTemplatePrice,
  matchesTemplatePrice,
  templatePrice,
} from '../backend/templatePricing';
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
  /** Optional pre-loaded templates from parent wizard to avoid duplicate Firestore listeners */
  prefetchedTemplates?: PageTemplate[];
  prefetchedLoading?: boolean;
}

const nextFrame = () =>
  new Promise<void>(resolve => {
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => resolve());
    } else {
      resolve();
    }
  });

function getPreviewHref(tpl: PageTemplate, uiLang: string) {
  return `/template-preview/${encodeURIComponent(tpl.id)}?${new URLSearchParams({
    source: tpl.previewSource || 'catalog',
    lang: uiLang,
  }).toString()}`;
}

interface TemplatePickerCardProps {
  tpl: PageTemplate;
  uiLang: string;
  ar: boolean;
  isSelected: boolean;
  isBusy: boolean;
  anyBusy: boolean;
  isSelectMode: boolean;
  isMobile: boolean;
  order?: TemplateOrder;
  onChoose: (tpl: PageTemplate) => void;
}

const TemplatePickerCard = memo(function TemplatePickerCard({
  tpl,
  uiLang,
  ar,
  isSelected,
  isBusy,
  anyBusy,
  isSelectMode,
  isMobile,
  order,
  onChoose,
}: TemplatePickerCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const isBlank = tpl.id === 'blank-form-template';
  const staticThumb = !isBlank ? tpl.thumbnail || tpl.image || '' : '';
  const showStaticImage = Boolean(staticThumb) && !imgFailed;
  const previewHref = getPreviewHref(tpl, uiLang);
  const accentColor = tpl.color || '#7c3aed';
  const unitCount =
    tpl.mode === 'funnel'
      ? tpl.builderDocument?.steps?.length || 3
      : tpl.builderDocument?.pages?.length || 1;

  const chooseLabel = isBlank
    ? translateText('Start Blank Form')
    : isSelectMode
      ? ar
        ? 'اختيار القالب'
        : translateText('Select Template')
      : ar
        ? 'استخدام القالب'
        : translateText('Use Template');

  if (isMobile) {
    const TileIcon =
      tpl.mode === 'website' ? Globe : tpl.mode === 'funnel' ? Layers3 : LayoutTemplate;
    return (
      <article
        className={`tsm-card tsm-mobile-card${isSelected ? ' is-selected' : ''}`}
        data-template-id={tpl.id}
      >
        <div className="tsm-mobile-head">
          <span
            className="tsm-mobile-icon"
            style={{ backgroundColor: `${accentColor}1a`, color: accentColor }}
            aria-hidden="true"
          >
            <TileIcon size={16} strokeWidth={1.9} />
          </span>
          <div className="tsm-mobile-badges">
            <TemplatePriceBadge value={tpl} order={order} />
            {isSelected && (
              <span className="tsm-mobile-selected">
                <Check size={11} strokeWidth={3} />
                {ar ? 'محدد' : translateText('Selected')}
              </span>
            )}
          </div>
        </div>
        <div className="tsm-card-meta">
          <b>{tpl.name}</b>
          <small>
            {tpl.categoryLabel && <>{tpl.categoryLabel} · </>}
            {translateText(tpl.industry)} · {translateText(tpl.goal)}
            {(tpl.popularity ?? 0) > 0 && (
              <span className="tsm-pop tabular-nums">
                · <CloudDownload size={11} />
                {(tpl.popularity ?? 0).toLocaleString('en-US')}
              </span>
            )}
          </small>
        </div>
        <div className="tsm-mobile-actions">
          {!isBlank && (
            <a
              className="tsm-mobile-preview-btn"
              href={previewHref}
              target="_blank"
              rel="noopener noreferrer"
              title={translateText('Open preview in new tab')}
            >
              <Eye size={13} />
              <span>{translateText('Preview')}</span>
            </a>
          )}
          <button
            type="button"
            className={`tsm-choose-btn${isSelected ? ' is-selected' : ''}`}
            disabled={anyBusy}
            aria-busy={isBusy}
            onClick={() => onChoose(tpl)}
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
                <span>{chooseLabel}</span>
                <ArrowRight size={13} className="cfp-cta-arrow" />
              </>
            )}
          </button>
        </div>
      </article>
    );
  }

  return (
    <article
      className={`tsm-card${isSelected ? ' is-selected' : ''}`}
      data-template-id={tpl.id}
    >
      <div
        className="tsm-card-thumb"
        onClick={() => {
          if (!anyBusy) onChoose(tpl);
        }}
        role="button"
        tabIndex={0}
        onKeyDown={e => {
          if ((e.key === 'Enter' || e.key === ' ') && !anyBusy) {
            e.preventDefault();
            onChoose(tpl);
          }
        }}
      >
        {showStaticImage ? (
          <img
            src={staticThumb}
            alt=""
            loading="lazy"
            decoding="async"
            onError={() => setImgFailed(true)}
          />
        ) : tpl.mode === 'form' && !isBlank ? (
          <FormTemplatePreview template={tpl} />
        ) : (
          <div
            className="tsm-card-wireframe"
            style={{ '--tpl-accent': accentColor } as React.CSSProperties}
            aria-hidden="true"
          >
            <div className="tsm-wire-bar">
              <span className="tsm-wire-dots">
                <i />
                <i />
                <i />
              </span>
              <span className="tsm-wire-tag">
                {localizeNode(
                  tpl.mode === 'funnel'
                    ? ar
                      ? `${unitCount} خطوات`
                      : `Funnel · ${unitCount} steps`
                    : tpl.mode === 'form'
                      ? ar
                        ? 'نموذج'
                        : 'Form'
                      : ar
                        ? `${unitCount} صفحات`
                        : `Website · ${unitCount} pages`,
                )}
              </span>
            </div>
            <div className="tsm-wire-body">
              <span className="tsm-wire-kicker">{translateText(tpl.industry)}</span>
              <strong>{localizeNode(tpl.title || tpl.name)}</strong>
              {tpl.body && <span className="tsm-wire-sub">{localizeNode(tpl.body)}</span>}
              <span className="tsm-wire-cta">{localizeNode(tpl.cta || translateText('Get started'))}</span>
            </div>
          </div>
        )}

        {!isBlank && (
          <a
            className="tsm-preview-pill"
            href={previewHref}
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
          <div className="tsm-card-badge-row">
            <TemplatePriceBadge value={tpl} order={order} />
          </div>
          <small>
            {tpl.categoryLabel && <>{tpl.categoryLabel} · </>}
            {translateText(tpl.industry)} · {translateText(tpl.goal)}
            {(tpl.popularity ?? 0) > 0 && (
              <span className="tsm-pop tabular-nums">
                · <CloudDownload size={11} />
                {(tpl.popularity ?? 0).toLocaleString('en-US')}
              </span>
            )}
          </small>
        </div>

        <button
          type="button"
          className={`tsm-choose-btn${isSelected ? ' is-selected' : ''}`}
          disabled={anyBusy}
          aria-busy={isBusy}
          onClick={() => onChoose(tpl)}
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
              <span>{chooseLabel}</span>
              <ArrowRight size={13} className="cfp-cta-arrow" />
            </>
          )}
        </button>
      </div>
    </article>
  );
});

interface TemplateSelectionModalContentProps {
  category: TemplateModalCategory;
  selectedId?: string;
  onClose: () => void;
  onSelect?: (template: PageTemplate) => void;
  onInstall?: (template: PageTemplate) => void | Promise<unknown>;
  allTemplates: PageTemplate[];
  loading: boolean;
}

function TemplateSelectionModalContent({
  category,
  selectedId,
  onClose,
  onSelect,
  onInstall,
  allTemplates,
  loading,
}: TemplateSelectionModalContentProps) {
  const uiLang = useUILanguage();
  const isMobile = useIsMobileTemplateGrid();
  const [priceFilter, setPriceFilter] = useState(DEFAULT_TEMPLATE_FILTER);
  const purchase = useTemplatePurchase();
  const ar = uiLang.startsWith('ar');
  const theme = useSelector((s: RootState) => s.ui.theme);
  const isDark =
    theme === 'dark' ||
    (typeof document !== 'undefined' && document.documentElement.classList.contains('dark'));

  const [search, setSearch] = useState('');
  const [industry, setIndustry] = useState('All industries');
  const [goal, setGoal] = useState('All goals');
  const [busyTemplateId, setBusyTemplateId] = useState<string | null>(null);
  const [selectionError, setSelectionError] = useState('');
  const choosingRef = useRef(false);

  useEffect(() => {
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
  }, [onClose]);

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
    () => [
      'All industries',
      ...Array.from(new Set(categoryTemplates.map(t => t.industry).filter(Boolean))),
    ],
    [categoryTemplates],
  );

  const goals = useMemo(
    () => [
      'All goals',
      ...Array.from(new Set(categoryTemplates.map(t => t.goal).filter(Boolean))),
    ],
    [categoryTemplates],
  );

  const filtered = useMemo(() => {
    const cleanQuery = search.trim();
    return categoryTemplates
      .filter(tpl => {
        const matchInd = industry === 'All industries' || tpl.industry === industry;
        const matchGoal = goal === 'All goals' || tpl.goal === goal;
        const matchQuery =
          !cleanQuery ||
          matchesLocalizedSearch(cleanQuery, [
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
      })
      .sort((a, b) => compareTemplatePrice(a, b, priceFilter));
  }, [categoryTemplates, industry, goal, search, priceFilter]);

  const resetFilters = useCallback(() => {
    setSearch('');
    setIndustry('All industries');
    setGoal('All goals');
    setPriceFilter(DEFAULT_TEMPLATE_FILTER);
  }, []);

  const hasActiveFilters =
    Boolean(search) ||
    industry !== 'All industries' ||
    goal !== 'All goals' ||
    priceFilter.price !== DEFAULT_TEMPLATE_FILTER.price ||
    priceFilter.min !== DEFAULT_TEMPLATE_FILTER.min ||
    priceFilter.max !== DEFAULT_TEMPLATE_FILTER.max;

  const purchaseChooseRef = useRef(purchase.choose);
  purchaseChooseRef.current = purchase.choose;

  const handleChoose = useCallback(
    (tpl: PageTemplate) => {
      if (choosingRef.current) return;
      setSelectionError('');

      // Wizard selection mode (e.g. CreateFunnelPage): free templates select synchronously
      // with zero network round-trips or deep cloning; paid templates still verify access.
      if (onSelect) {
        if (!templatePrice(tpl)) {
          onSelect(tpl);
          onClose();
          return;
        }
        choosingRef.current = true;
        setBusyTemplateId(tpl.id);
        void (async () => {
          try {
            await purchaseChooseRef.current(tpl, () => {
              onSelect(tpl);
              onClose();
            });
          } catch (err) {
            setSelectionError(backendError(err));
          } finally {
            choosingRef.current = false;
            setBusyTemplateId(null);
          }
        })();
        return;
      }

      if (!onInstall) return;
      choosingRef.current = true;
      setBusyTemplateId(tpl.id);
      void (async () => {
        try {
          // Yield one paint frame so the inline spinner shows immediately before cloning.
          await nextFrame();
          await purchaseChooseRef.current(tpl, () => onInstall(tpl));
        } catch (err) {
          setSelectionError(backendError(err));
        } finally {
          choosingRef.current = false;
          setBusyTemplateId(null);
        }
      })();
    },
    [onSelect, onInstall, onClose],
  );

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

  const countLabel =
    filtered.length !== categoryTemplates.length
      ? ar
        ? `${filtered.length} / ${categoryTemplates.length} قالب`
        : `${filtered.length} / ${categoryTemplates.length} ${translateText('templates')}`
      : ar
        ? `${filtered.length} قالب`
        : `${filtered.length} ${translateText('templates')}`;

  return createPortal(
    <>
      {purchase.checkout}
      <div
        className={`tsm-backdrop${isDark ? ' is-dark' : ''}`}
        dir={ar ? 'rtl' : 'ltr'}
        onMouseDown={e => {
          if (e.target === e.currentTarget) {
            onClose();
          }
        }}
      >
        <section
          className="tsm-dialog"
          dir={ar ? 'rtl' : 'ltr'}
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
                  <span className="tsm-count-pill tabular-nums">{countLabel}</span>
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

          {/* Price / Sort / Currency Bar */}
          <div className="tsm-price-bar">
            <TemplatePriceControls value={priceFilter} onChange={setPriceFilter} />
          </div>

          {/* Search & Category Filter Toolbar */}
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
              {hasActiveFilters && (
                <button
                  type="button"
                  className="tsm-reset-btn"
                  onClick={resetFilters}
                >
                  <RotateCcw size={13} />
                  <span>{ar ? 'إعادة ضبط' : translateText('Reset')}</span>
                </button>
              )}
            </div>
          </div>

          {selectionError && (
            <div className="tsm-error-banner" role="alert">
              <AlertCircle size={15} style={{ flexShrink: 0 }} />
              <span>{selectionError}</span>
            </div>
          )}

          {/* Scrollable Body */}
          <div className="tsm-body">
            {loading && categoryTemplates.length === 0 ? (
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
                  onClick={resetFilters}
                >
                  <RotateCcw size={13} />
                  <span>{translateText('Show all templates')}</span>
                </button>
              </div>
            ) : (
              <div className={`tsm-grid${isMobile ? ' is-mobile' : ''}`}>
                {filtered.map(tpl => (
                  <TemplatePickerCard
                    key={`${tpl.previewSource || 'catalog'}:${tpl.id}`}
                    tpl={tpl}
                    uiLang={uiLang}
                    ar={ar}
                    isSelected={Boolean(selectedId && selectedId === tpl.id)}
                    isBusy={busyTemplateId === tpl.id}
                    anyBusy={busyTemplateId !== null}
                    isSelectMode={Boolean(onSelect)}
                    isMobile={isMobile}
                    order={purchase.orderFor(tpl)}
                    onChoose={handleChoose}
                  />
                ))}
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
        </section>
      </div>
    </>,
    document.body,
  );
}

function CatalogTemplateSelectionModal(
  props: Omit<TemplateSelectionModalProps, 'open' | 'prefetchedTemplates' | 'prefetchedLoading'>,
) {
  const { templates, loading } = usePageTemplateCatalogState();
  return <TemplateSelectionModalContent {...props} allTemplates={templates} loading={loading} />;
}

export function TemplateSelectionModal({
  open,
  prefetchedTemplates,
  prefetchedLoading,
  ...rest
}: TemplateSelectionModalProps) {
  if (!open || typeof document === 'undefined') return null;
  if (prefetchedTemplates !== undefined) {
    return (
      <TemplateSelectionModalContent
        {...rest}
        allTemplates={prefetchedTemplates}
        loading={Boolean(prefetchedLoading)}
      />
    );
  }
  return <CatalogTemplateSelectionModal {...rest} />;
}
