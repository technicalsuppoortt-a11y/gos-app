import { AssetSelect } from './AssetControls';
import { FormTemplatePreview } from './FormTemplatePreview';
import { LazyBackground } from '../components/common/LazyBackground';
import { AssetAsyncButton } from './AssetAsyncButton';
import { useUILanguage, localizeNode, translateText, translateTextForLanguage } from '../i18n/display';
import { motion } from 'framer-motion';
import { useActiveLine, useWorkspaceMotion } from './WorkspaceMotion';
import { memo, useState, useMemo } from 'react';
import { TemplatePriceControls, TemplatePriceBadge } from './admin/TemplatePriceControls';
import { DEFAULT_TEMPLATE_FILTER, matchesTemplatePrice, compareTemplatePrice } from '../backend/templatePricing';
import { useTemplatePurchase } from './admin/TemplateCheckout';
import { Eye, ArrowRight, Search, LoaderCircle, X, RotateCcw, Layers3, LayoutTemplate, CloudDownload } from 'lucide-react';
import { usePageTemplateCatalogState } from '../backend/pageTemplateCatalog';
import type { PageTemplate } from './page-templates';
import { TemplateDesignThumbnail, templateDesignAsset } from './TemplateDesign';
import { UserStepTemplatesCatalog } from './UserStepTemplatesCatalog';
import './pagefly-editor.css';
import { matchesLocalizedSearch } from '../utils/arabicSearch';

const DesignCover = memo(function DesignCover({ template, language }: { template: PageTemplate; language: string }) {
  return <TemplateDesignThumbnail asset={templateDesignAsset(template)} language={language}/>;
});

export function PageTemplateCards({templates=[],install}:{templates?:PageTemplate[];install:(template:PageTemplate)=>void | Promise<unknown>}) {
  const language = useUILanguage();
  const purchase = useTemplatePurchase();
  const { card } = useWorkspaceMotion();
  return <>{purchase.checkout}{localizeNode(templates.map(template => {
    const isBlank = template.id === 'blank-form-template';
    const hasDesign = !!template.design || (!!template.previewSource && !isBlank);
    const cover = !isBlank && (!hasDesign || template.useThumbnail) && template.thumbnail;
    const previewHref = `/template-preview/${encodeURIComponent(template.id)}?${new URLSearchParams({ source: template.previewSource || 'catalog', lang: language })}`;
    return (
      <motion.article {...card} key={`${template.previewSource || 'catalog'}:${template.id}`} className={`pf-template-entry ${hasDesign || cover ? 'has-template-design' : ''}`}>
      {(hasDesign || cover) && <div className="pf-template-design-cover">
        {cover ? <img className="pf-template-cover-image" src={cover} alt="" loading="lazy" decoding="async"/> :
          <DesignCover template={template} language={language}/>}
      </div>}
      <AssetAsyncButton busyText="Creating..." className={`pf-template-card ${isBlank ? 'pf-template-blank-card' : ''}`} data-template-id={template.id} onClick={()=>purchase.choose(template, () => install(template))} aria-label={translateText('Use Template') + ' · ' + template.name}>
        {busy => <>
          {!hasDesign && !cover && (template.mode === 'form' ? <FormTemplatePreview template={template}/> : <LazyBackground className="pf-template-preview" image={template.image || template.thumbnail || ''}>
            <small>{template.mode === 'funnel'
              ? <>{translateText('Funnel')} · {translateText('Steps')} {template.builderDocument?.steps?.length || 3}</>
              : <>{translateText('Website')} · {translateText('Pages')} {template.builderDocument?.pages?.length || 1}</>}</small>
            <strong>{localizeNode(template.title)}</strong>
            <span style={{backgroundColor:template.color}}>{localizeNode(template.cta)}</span>
          </LazyBackground>)}
          <div className="pf-template-description">
            <b>{template.name}</b>
            <TemplatePriceBadge value={template} order={purchase.orderFor(template)}/>
            <small>{template.categoryLabel && <>{template.categoryLabel} · </>}{localizeNode(template.industry)} · {localizeNode(template.goal)}{(template.popularity ?? 0) > 0 && <> · <em style={{ fontStyle: 'normal', display: 'inline-flex', alignItems: 'center', gap: 3, verticalAlign: 'middle' }}><CloudDownload size={12}/>{(template.popularity ?? 0).toLocaleString(language)}</em></>}</small>
            <span>{busy ? <><LoaderCircle size={12} className="animate-spin"/>{translateText("Creating...")}</> : <>{translateText(isBlank ? "Start Blank Form " : "Use Template ")}<ArrowRight size={12}/></>}</span>
          </div>
        </>}
      </AssetAsyncButton>
      <a className="pf-template-preview-action" href={previewHref} target="_blank" rel="noopener" aria-label={translateText('Preview') + ' · ' + template.name}><Eye size={15}/>{translateText('Preview')}</a>
      </motion.article>
    );
  }))}</>;
}

type Category = 'All' | 'Funnels' | 'Websites' | 'Forms';
type LibraryProps = {
  install: (template: PageTemplate) => void | Promise<unknown>;
  initialCategory?: Category;
  showStepTemplates?: boolean;
  onCategoryChange?: (category: Category) => void;
};

// Keep filtered searches local so the catalog and design objects stay stable while typing.
export function PageTemplateLibrary(props: LibraryProps) {
  const catalog = usePageTemplateCatalogState();
  return <TemplateBrowser {...props} catalog={catalog} />;
}

function TemplateBrowser({ install, initialCategory = 'All', showStepTemplates = false, onCategoryChange, catalog }:
  LibraryProps & { catalog: ReturnType<typeof usePageTemplateCatalogState> }) {
  const [priceFilter, setPriceFilter] = useState(DEFAULT_TEMPLATE_FILTER);
  const uiLang = useUILanguage();
  const activeLine = useActiveLine('template-category');
  const { reveal } = useWorkspaceMotion();
  const ar = uiLang.startsWith('ar');
  const [category,setCategory]=useState(initialCategory);
  const [funnelSubMode,setFunnelSubMode]=useState<'full'|'steps'>('full');
  const [industry,setIndustry]=useState('All industries'),[goal,setGoal]=useState('All goals'),[search,setSearch]=useState('');

  const [prevInitialCategory, setPrevInitialCategory] = useState(initialCategory);
  if (prevInitialCategory !== initialCategory) {
    setPrevInitialCategory(initialCategory);
    if (initialCategory) {
      setCategory(initialCategory);
      if (initialCategory !== 'Funnels') setFunnelSubMode('full');
      setIndustry('All industries');
      setGoal('All goals');
    }
  }

  const { templates: pageTemplates, loading, error } = catalog;
  const categoryTemplates = useMemo(() => pageTemplates.filter(template => {
    return category==='All' ? true : category==='Funnels' ? template.mode==='funnel' : category==='Websites' ? template.mode==='website' : template.mode==='form';
  }), [pageTemplates, category]);

  const filtered=useMemo(() => categoryTemplates.filter(template=>{
    const matchInd = industry==='All industries' || template.industry===industry;
    const matchGoal = goal==='All goals' || template.goal===goal;
    const matchQuery = matchesLocalizedSearch(search.trim(), [template.name, template.title, template.industry, template.goal, translateTextForLanguage(template.goal, uiLang), template.description || '', ...(template.tags || []), template.categoryLabel || '']);
    return matchInd && matchGoal && matchQuery && matchesTemplatePrice(template, priceFilter);
  }).sort((a, b) => compareTemplatePrice(a, b, priceFilter)), [categoryTemplates, industry, goal, search, priceFilter, uiLang]);

  const availableIndustries = ['All industries', ...new Set(categoryTemplates.map(template => template.industry))];
  const availableGoals = ['All goals', ...new Set(categoryTemplates.map(template => template.goal))];

  return <>
    <div className="pf-template-categories" role="tablist" aria-label={translateText("Template categories")}>
      {localizeNode((['All','Funnels','Websites','Forms'] as const).map(tab => (
        <button
          key={tab}
          role="tab"
          aria-selected={category===tab}
          onClick={() => {
            setCategory(tab);
            onCategoryChange?.(tab);
            if (tab !== 'Funnels') setFunnelSubMode('full');
            setIndustry('All industries');
            setGoal('All goals');
          }}
        >
          {localizeNode(tab)}
          {category === tab && activeLine}
        </button>
      )))}
    </div>
    {showStepTemplates && category === 'Funnels' && (
      <div
        className="sys-user-funnel-scope-bar"
        role="group"
        aria-label={ar ? 'نوع قوالب المسارات' : translateText('Funnel template type')}
        dir={ar ? 'rtl' : 'ltr'}
      >
        <button
          type="button"
          data-user-funnel-subview="full"
          aria-pressed={funnelSubMode === 'full'}
          className={`sys-user-funnel-scope-btn ${funnelSubMode === 'full' ? 'active' : ''}`}
          onClick={() => setFunnelSubMode('full')}
        >
          <Layers3 size={15} />
          <span>{ar ? 'مسارات متكاملة جاهزة' : translateText('Complete Multi-Step Funnels')}</span>
          <b>{categoryTemplates.length}</b>
        </button>
        <button
          type="button"
          data-user-funnel-subview="steps"
          aria-pressed={funnelSubMode === 'steps'}
          className={`sys-user-funnel-scope-btn ${funnelSubMode === 'steps' ? 'active' : ''}`}
          onClick={() => setFunnelSubMode('steps')}
        >
          <LayoutTemplate size={15} />
          <span>
            {ar
              ? 'قوالب الخطوات (الاشتراك · المبيعات · الطلب · الشكر)'
              : translateText('Step Templates (Opt-in · Sales · Order Form · Thank You)')}
          </span>
        </button>
      </div>
    )}
    {showStepTemplates && category === 'Funnels' && funnelSubMode === 'steps' ? (
      <UserStepTemplatesCatalog install={install} />
    ) : <>
    <TemplatePriceControls value={priceFilter} onChange={setPriceFilter}/>
    <div className="pf-template-filters">
      <label>
        <Search size={15}/>
        <input type="text" autoComplete="off" autoCorrect="off" spellCheck={false} data-lpignore="true" data-1p-ignore="true" data-form-type="other" aria-label={translateText("Search templates")} value={search} onChange={e=>setSearch(e.target.value)} placeholder={translateText("Search templates by name, style, or topic...")}/>
        {search && (
          <button
            type="button"
            onClick={() => setSearch('')}
            style={{ border: 0, background: 'transparent', padding: 2, cursor: 'pointer', color: '#94a3b8', display: 'flex' }}
            title={translateText("Clear search")}
          >
            <X size={14} />
          </button>
        )}
      </label>
      <AssetSelect label="Template industry" className={industry !== 'All industries' ? 'is-filtered' : ''} value={industry} onChange={setIndustry} options={availableIndustries}/>
      <AssetSelect label="Template goal" className={goal !== 'All goals' ? 'is-filtered' : ''} value={goal} onChange={setGoal} options={availableGoals}/>
      {(search || industry !== 'All industries' || goal !== 'All goals') && (
        <button
          type="button"
          className="pf-clear-filters-btn"
          onClick={() => {
            setSearch('');
            setIndustry('All industries');
            setGoal('All goals');
          }}
          title={translateText("Reset all filters")}
        >
          <RotateCcw size={13} />
          <span>{translateText("Reset")}</span>
        </button>
      )}
    </div>
    <motion.div {...reveal} className="pf-template-library" aria-busy={loading}>
      {loading && <p className="aw-loading" role="status"><LoaderCircle size={16} className="animate-spin"/>{translateText('Loading templates…')}</p>}
      {error && <p role="alert">{error}</p>}
      <PageTemplateCards templates={filtered} install={install}/>
    </motion.div>
    {localizeNode(!loading&&!error&&!filtered.length&&<p className="pf-empty-copy">{translateText("No templates match these filters.")}</p>)}
    </>}
  </>;
}
