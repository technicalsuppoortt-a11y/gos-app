import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Monitor, ShieldCheck, Smartphone, Tablet } from 'lucide-react';
import { useLocation, useParams, useSearchParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import type { RootState } from '../store';
import { pageCatalogTemplates } from '../backend/pageTemplateCatalog';
import { useTemplateCatalogState } from '../backend/templateCatalog';
import { useGlobalFunnelTemplates } from '../backend/globalFunnelTemplates';
import { isSupportedLocale } from '../i18n/initialLocale';
import { translateTextForLanguage, useUILanguage, translateText } from '../i18n/display';
import { AssetSelect } from './AssetControls';
import type { Asset } from './asset-model';
import { TemplateDesign, templateDesignAsset, templateDesktopWidth } from './TemplateDesign';
import { PublishedPage } from './PublishedPage';
import { PreviewLoadingCard } from '../components/business-assets/EmbeddedAssetFileViewer';
import './template-preview-page.css';
import { TemplatePriceBadge } from './admin/TemplatePriceControls';
import type { TemplatePricing } from '../backend/templatePricing';
import { templateOrderFor, useTemplateOrders, type TemplateOrder } from '../backend/templateOrders';

const devices = [
  { key: 'desktop', label: 'Desktop', Icon: Monitor, width: undefined },
  { key: 'tablet', label: 'Tablet', Icon: Tablet, width: 768 },
  { key: 'mobile', label: 'Mobile', Icon: Smartphone, width: 390 },
] as const;

export function TemplatePreviewPage() {
  const { templateId } = useParams();
  const [params] = useSearchParams();
  const source = params.get('source');
  const uid = useSelector((state: RootState) => state.auth.user?.id);
  const language = useTemplatePreviewLanguage(params.get('lang'));
  if (source === 'step') {
    return <StepTemplatePreview key={JSON.stringify([uid, templateId])} templateId={templateId || ''} language={language}/>;
  }
  return <WorkspaceTemplatePreview key={JSON.stringify([uid, source, templateId])} templateId={templateId || ''} source={source} language={language}/>;
}

function StepTemplatePreview({ templateId, language }: { templateId: string; language: string }) {
  const { templates, loading, error } = useGlobalFunnelTemplates({ includeDrafts: false, language });
  const selected = templates.find(item => item.id === templateId);
  const asset = useMemo<Asset | undefined>(() => {
    if (!selected) return undefined;
    return {
      id: selected.id,
      kind: 'funnel',
      name: selected.title,
      domain: '',
      image: selected.page.featuredImage || selected.thumbnail || '',
      updated: selected.updated || new Date().toISOString(),
      description: selected.description,
      settings: {
        seo: selected.title,
        navigation: selected.page.name,
        color: selected.color || '#6366f1',
      },
      document: {
        pages: [selected.page],
        steps: [{ id: selected.page.id, label: selected.page.name, pageId: selected.page.id, type: selected.category }],
        funnel: {
          name: selected.title,
          goal: selected.category,
          audience: '',
          offer: selected.title,
          events: [],
          status: 'Published',
          pagesFlow: [selected.page.id],
        },
        theme: {
          color: selected.color || '#6366f1',
          font: language.startsWith('ar') ? 'Cairo' : 'Inter',
          corners: 'Rounded',
        },
      },
    };
  }, [selected, language]);

  return (
    <StandaloneTemplatePreview
      title={selected?.title || translateTextForLanguage('Template preview', language)}
      asset={asset}
      language={language}
      template={false}
      showLanguageToggle
    >
      <PreviewLoadingCard
        language={language}
        error={
          error ||
          (!loading ? translateTextForLanguage('This template is unavailable.', language) : undefined)
        }
      />
    </StandaloneTemplatePreview>
  );
}

function WorkspaceTemplatePreview({ templateId, source, language }: { templateId: string; source: string | null; language: string }) {
  const { templates, loading, error } = useTemplateCatalogState(language, { id: templateId, source });
  const { orders } = useTemplateOrders();
  const selected = templates.find(item => item.id === templateId && (!source || item.previewSource === source));
  const asset = useMemo(() => {
    const template = selected && pageCatalogTemplates([selected])[0];
    return template && templateDesignAsset(template);
  }, [selected]);
  return (
    <StandaloneTemplatePreview title={asset?.name || translateTextForLanguage('Template preview', language)} asset={asset} language={language} pricing={selected} order={selected && templateOrderFor(orders, selected)}>
      <PreviewLoadingCard
        language={language}
        error={
          error ||
          (!loading ? translateTextForLanguage('This template is unavailable.', language) : undefined)
        }
      />
    </StandaloneTemplatePreview>
  );
}

export function useTemplatePreviewLanguage(requested: string | null) {
  const uiLanguage = useUILanguage();
  const locationKey = useLocation().key;
  const [change, setChange] = useState<{ key: string; language: string }>();
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === 'i18nextLng' && isSupportedLocale(event.newValue)) {
        setChange({ key: locationKey, language: event.newValue });
      }
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [locationKey]);
  if (change?.key === locationKey) return change.language;
  return isSupportedLocale(requested) ? requested : uiLanguage;
}

export function StandaloneTemplatePreview({ title, asset, children, language, pricing, order, template = true, showLanguageToggle = template, initialPageId }: { title: string; asset?: Asset; children?: ReactNode; language?: string; pricing?: TemplatePricing; order?: TemplateOrder; template?: boolean; showLanguageToggle?: boolean; initialPageId?: string }) {
  const uiLanguage = useUILanguage();
  const locale = language || uiLanguage;
  const t = (value: string) => translateTextForLanguage(value, locale);
  const [, setParams] = useSearchParams();
  const [deviceKey, setDevice] = useState<(typeof devices)[number]['key']>('desktop');
  const [pageId, setPageId] = useState(initialPageId || '');
  useEffect(() => {
    if (initialPageId) {
      setPageId(initialPageId);
    }
  }, [initialPageId]);
  const [width, setWidth] = useState(0);
  const canvas = useRef<HTMLDivElement>(null);
  const dock = useRef<HTMLElement>(null);
  const [dockHeight, setDockHeight] = useState(80);
  const phoneScreenRef = useRef<HTMLDivElement>(null);
  const device = devices.find(item => item.key === deviceKey) ?? devices[0];
  useEffect(() => {
    const node = dock.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setDockHeight(Math.ceil(entry.target.getBoundingClientRect().height)));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const page = asset?.document.pages.find(item => item.id === pageId) ?? asset?.document.pages[0];
  const hasCanvas = Boolean(asset && page);
  const isMobileFrame = deviceKey === 'mobile';
  const measuredBase = isMobileFrame ? (width || 375) : (width || window.innerWidth);
  const renderWidth = Math.min(measuredBase, device.width ?? (template ? templateDesktopWidth : Infinity));
  useEffect(() => {
    const node = isMobileFrame ? phoneScreenRef.current : canvas.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasCanvas, isMobileFrame]);
  useEffect(() => {
    const previous = document.title;
    document.title = title + ' | Upklick';
    return () => { document.title = previous; };
  }, [title]);
  const navigate = (id: string) => {
    setPageId(id);
    if (phoneScreenRef.current) {
      phoneScreenRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      canvas.current?.scrollIntoView({ block: 'start' });
    }
  };
  const renderedStage = asset && page ? (
    template ? (
      <div className="template-preview-stage" style={deviceKey === 'desktop' ? { maxWidth: templateDesktopWidth } : undefined}>
        <TemplateDesign asset={asset} pageId={page.id} width={renderWidth}
          device={device.key === 'desktop' ? undefined : device.key} onNavigate={navigate} language={locale}/>
      </div>
    ) : (
      <PublishedPage key={page.id} asset={asset} pageId={page.id} viewportWidth={renderWidth}
        viewportDevice={device.key === 'desktop' ? undefined : device.key} onNavigate={navigate} language={locale} readOnly/>
    )
  ) : null;
  const previewNote = locale.startsWith('ar')
    ? 'للمعاينة فقط · إرسال النماذج والدفع والحجز معطّلة'
    : t('Preview only · Forms, payments and bookings are disabled');
  const previewUrlLabel =
    (asset?.domain ? asset.domain.replace(/^https?:\/\//, '') : 'preview.upklick.app') +
    (page?.path ? (page.path.startsWith('/') ? page.path : `/${page.path}`) : '');

  return <main className="template-preview-page" style={{ '--tp-header-height': `${dockHeight}px` } as CSSProperties} data-active-device={deviceKey} lang={locale} dir={locale.startsWith('ar') ? 'rtl' : 'ltr'}>
    <header ref={dock} className="template-preview-header">
      <div className="tp-dock-inner">
        <div className="tp-dock-brand">
          <span className="tp-dock-badge">
            <i />
            {locale.startsWith('ar') ? 'معاينة حية' : t('Live Preview')}
          </span>
          <h1 title={title}>{title}</h1>
          {pricing && <TemplatePriceBadge value={pricing} order={order} language={locale}/>}
          {hasCanvas && (
            <span className="tp-dock-readonly" title={previewNote}>
              <ShieldCheck size={13} />
              <span>{locale.startsWith('ar') ? 'وضع المعاينة الآمن' : t('Safe preview')}</span>
            </span>
          )}
        </div>

        {asset && page && (
          <div className="tp-dock-center">
            <div className="template-preview-devices" role="group" aria-label={t('Preview viewport')}>
              {devices.map(({ key, label, Icon }) => (
                <button
                  type="button"
                  key={key}
                  aria-pressed={deviceKey === key}
                  aria-label={t(label + ' preview')}
                  onClick={() => setDevice(key)}
                >
                  <Icon size={15} />
                  <span>{t(label)}</span>
                </button>
              ))}
            </div>

            {asset.document.pages.length > 1 && (
              <div className="tp-dock-page-select">
                <AssetSelect
                  label={t('Preview page')}
                  language={locale}
                  value={page.id}
                  onChange={navigate}
                  options={asset.document.pages.map(item => ({ value: item.id, label: item.name }))}
                />
              </div>
            )}
          </div>
        )}

        <div className="tp-dock-end">
          {asset && page && width > 0 && (
            <output className="template-preview-width" aria-label={t('Preview width')} dir="ltr">
              {renderWidth}px
            </output>
          )}
          {showLanguageToggle && (
            <div className="template-preview-devices is-lang" role="group" aria-label={locale === 'ar' ? 'لغة القالب' : translateText('Template language')}>
              {(['en', 'ar', 'nl', 'de'] as const).map(option => (
                <button
                  type="button"
                  key={option}
                  lang={option}
                  aria-pressed={locale.startsWith(option)}
                  onClick={() =>
                    setParams(
                      current => {
                        const next = new URLSearchParams(current);
                        next.set('lang', option);
                        return next;
                      },
                      { replace: true },
                    )
                  }
                >
                  {option === 'ar' ? 'العربية' : option.toUpperCase()}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </header>
    {asset && page ? (
      isMobileFrame ? (
        <div className="tp-mobile-stage-backdrop">
          <div className="tp-phone-frame" role="region" aria-label={t('Mobile preview')}>
            <span className="tp-phone-btn-vol-up" aria-hidden="true" />
            <span className="tp-phone-btn-vol-down" aria-hidden="true" />
            <span className="tp-phone-btn-power" aria-hidden="true" />
            <div className="tp-phone-bezel-inner">
              <div className="tp-phone-statusbar" dir="ltr" aria-hidden="true">
                <span className="tp-phone-time">9:41</span>
                <span className="tp-phone-island">
                  <i className="tp-phone-camera" />
                </span>
                <span className="tp-phone-indicators">
                  <i className="tp-phone-sig" />
                  <i className="tp-phone-bat" />
                </span>
              </div>
              <div
                ref={phoneScreenRef}
                className="tp-phone-screen template-preview-canvas"
                data-device="mobile"
                style={{ '--preview-device-width': '390px' } as CSSProperties}
              >
                {renderedStage}
              </div>
              <div className="tp-phone-homebar-zone" aria-hidden="true">
                <span className="tp-phone-homebar" />
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="tp-stage-outer" data-device={deviceKey}>
          <div
            className="tp-browser-window"
            style={{
              maxWidth: device.width
                ? `${device.width}px`
                : template
                  ? `${templateDesktopWidth}px`
                  : '1360px',
            }}
          >
            <div className="tp-browser-bar" dir="ltr" aria-hidden="true">
              <div className="tp-browser-dots">
                <span className="is-red" />
                <span className="is-amber" />
                <span className="is-green" />
              </div>
              <div className="tp-browser-address">
                <span>https://{previewUrlLabel}</span>
              </div>
              <div className="tp-browser-spacer" />
            </div>
            <div
              className="template-preview-canvas"
              ref={canvas}
              data-device={deviceKey}
              style={{ '--preview-device-width': device.width ? device.width + 'px' : 'none' } as CSSProperties}
            >
              {renderedStage}
            </div>
          </div>
        </div>
      )
    ) : <div className="template-preview-content">{children}</div>}
  </main>;
}
