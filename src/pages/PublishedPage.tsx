import './static-pages.css';
import { brandKitCssVars } from '../branding/activeBrandKit';
import { hydrateBuilderAsset } from './builder-hydration';
import { isColorDarkHex } from './TemplateBlocks';
import '../branding/funnel-brand.css';
import { translateTextForLanguage } from '../i18n/display';
import { BuilderFormCaptureContext, sendBuilderLead, type PublicCaptureConfig } from './builder-form-capture';
import { isPaying, QuietOffer } from './ai-sales-agent/QuietOffer';
import { keepSentForm, lastSentForm, TalkAfterForm } from './ai-sales-agent/TalkAfterForm';
import { executeButtonAction, BuilderActionPopupModal } from './button-actions';
import './published-page.css';
import './step-templates-pro.css';
import './template-blocks.css';
import { Menu, X, ArrowRight, ShieldCheck, Sparkles } from 'lucide-react';

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { callBackend } from '../backend/firebase';
import { verifyCheckoutSession } from '../backend/stripeService';
import { extractPaymobReturnParams, verifyPaymobCheckoutSession } from '../backend/paymobService';
import { recordAnalyticsView } from '../backend/publicAnalytics';
import { Toaster } from 'sonner';
import { showToast } from '../utils/toast';
import { SectionPreview } from './BuilderWorkspace';
import { HtmlLiquidElement } from './HtmlLiquidElement';
import { BuilderPublicTenantContext } from './BuilderEnhancedElements';
import {
  FunnelCheckoutContext,
  readStoredFunnelOrder,
  writeStoredFunnelOrder,
  type FunnelBuyerInfo,
  type FunnelOrderConfirmation,
} from './funnelCheckoutState';
import { columnCount, columnGrid, deviceElement, elementHidden, elementStyle } from './element-properties';
import type { BuilderSection } from './BuilderWorkspace';
import type { Asset } from './asset-model';
import { OrderedElementParts } from './element-reordering';
import { EditableElementPart } from './EditableElementPart';
import { findSection } from './funnel-tree';
import { resolveFormTheme } from './form-theme';
import { resolveAssetLanguage } from './asset-language';

function sectionsContainPayment(sections: BuilderSection[] | undefined): boolean {
  for (const sec of sections ?? []) {
    if (sec?.type === 'Payment') return true;
    for (const col of sec?.children ?? []) {
      if (sectionsContainPayment(col)) return true;
    }
  }
  return false;
}

export function PublishedPage({ asset, pageId, onNavigate, capture, analytics = capture, viewportWidth, viewportDevice, productSection, readOnly = false, livePublic = false, language, thumbnail = false, templateDesign = false }: { readOnly?: boolean; livePublic?: boolean; productSection?: React.ReactNode; asset: Asset; pageId: string; onNavigate?: (id: string) => void; capture?: PublicCaptureConfig; analytics?: PublicCaptureConfig; viewportWidth?: number; viewportDevice?: 'desktop' | 'tablet' | 'mobile'; language?: string; thumbnail?: boolean; templateDesign?: boolean }) {
  if (!templateDesign) asset = hydrateBuilderAsset(asset);
  const [width, setWidth] = useState(window.innerWidth);
  useEffect(() => {
    if (viewportWidth !== undefined) return;
    const resize = () => setWidth(window.innerWidth);
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [viewportWidth]);
  const visibleWidth = viewportWidth ?? width;
  const device = viewportDevice ?? (visibleWidth < 640 ? 'mobile' : visibleWidth < 1024 ? 'tablet' : 'desktop');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [popupTrigger, setPopupTrigger] = useState<BuilderSection | null>(null);
  const [deadlineExpired, setDeadlineExpired] = useState(false);
  const [buyer, setBuyerState] = useState<FunnelBuyerInfo>({ name: '', email: '', phone: '' });
  const [orderConfirmation, setOrderConfirmationState] = useState<FunnelOrderConfirmation | null>(() =>
    readStoredFunnelOrder(asset.id),
  );
  const [orderVerifying, setOrderVerifying] = useState(false);
  // Only on a page that visitors really use: AI Sales Agent can offer a call to someone who just sent a form.
  const talks = Boolean(capture?.tenantId) && !readOnly && !thumbnail && !templateDesign;
  const [sentForm, setSentForm] = useState(() => (talks ? lastSentForm(asset.id) : null));
  const funnelDisabled = asset.kind === 'funnel' && asset.document.funnel?.funnelActive === false;
  const requestedPage = pageId === '__inactive__'
    ? asset.document.inactivePage
    : asset.document.pages.find(page => page.id === pageId) ?? (!pageId ? asset.document.pages[0] : undefined);
  const page = funnelDisabled && asset.document.inactivePage
    ? asset.document.inactivePage
    : deadlineExpired && asset.document.funnel?.deadlineSettings?.redirectStepId === '__inactive__' && asset.document.inactivePage
      ? asset.document.inactivePage
      : requestedPage;
  const resolvedLanguage = language || resolveAssetLanguage(asset, page);
  const t = (en: string, ar: string) => resolvedLanguage.startsWith('ar') ? ar : translateTextForLanguage(en, resolvedLanguage);

  useEffect(() => {
    if (readOnly || thumbnail || templateDesign || asset.kind !== 'funnel') return;
    const dl = asset.document.funnel?.deadlineSettings;
    if (!dl?.enabled || !requestedPage) {
      setDeadlineExpired(false);
      return;
    }
    const stepProtected = !dl.enabledStepIds?.length || dl.enabledStepIds.includes(requestedPage.id);
    if (!stepProtected) {
      setDeadlineExpired(false);
      return;
    }
    try {
      const storageKey = `upklick_dl_${asset.id}`;
      let firstSeen = Number(window.localStorage.getItem(storageKey) || '0');
      if (!firstSeen) {
        firstSeen = Date.now();
        window.localStorage.setItem(storageKey, String(firstSeen));
      }
      let expiresAt = firstSeen + Math.max(1, Number(dl.days) || 1) * 86400000;
      if (dl.expireAtTimeEnabled && dl.expireAtTime) {
        const [hh, mm] = dl.expireAtTime.split(':').map(Number);
        const d = new Date(expiresAt);
        if (!Number.isNaN(hh)) d.setHours(hh, Number.isNaN(mm) ? 59 : mm, 59, 999);
        expiresAt = d.getTime();
      }
      if (Date.now() > expiresAt) {
        if (dl.redirectStepId && dl.redirectStepId !== '__inactive__' && dl.redirectStepId !== requestedPage.id) {
          const redirectTarget = asset.document.pages.find(p => p.id === dl.redirectStepId);
          if (redirectTarget) {
            if (onNavigate) onNavigate(redirectTarget.id);
            else window.location.assign(new URL(redirectTarget.path, window.location.origin).href);
            return;
          }
        }
        setDeadlineExpired(true);
      }
    } catch {
      // Storage blocked in sandboxed context; allow page render
    }
  }, [asset.id, asset.kind, asset.document.funnel?.deadlineSettings, asset.document.pages, onNavigate, readOnly, requestedPage, templateDesign, thumbnail]);
  const trackedPage = useRef('');
  useEffect(() => {
    if (readOnly || thumbnail || templateDesign || !analytics || !page) return;
    const key = `${analytics.tenantId}/${asset.id}/${page.id}`;
    if (trackedPage.current === key) return;
    trackedPage.current = key;
    void recordAnalyticsView({ ...analytics, assetId: asset.id, pageId: page.id });
  }, [asset.id, analytics, page, readOnly, templateDesign, thumbnail]);

  const navigate = (id: string) => {
    setMobileNavOpen(false);
    const target = asset.document.pages.find(p => p.id === id);
    if (target && onNavigate) { onNavigate(target.id); return; }
    if (target && !readOnly) window.location.assign(new URL(target.path, window.location.origin).href);
  };

  const hasPaymentOnPage = useMemo(() => sectionsContainPayment(page?.sections), [page?.sections]);
  const hasPaymentInFunnel = useMemo(
    () => asset.document.pages.some(p => sectionsContainPayment(p.sections)),
    [asset.document.pages],
  );

  const setOrderConfirmation = (next: FunnelOrderConfirmation | null) => {
    setOrderConfirmationState(next);
    writeStoredFunnelOrder(asset.id, next);
  };

  // Handle gateway return query parameters (Stripe / Paymob / order_id) on live funnel pages.
  const verifiedReturnKey = useRef('');
  useEffect(() => {
    if (readOnly || thumbnail || templateDesign || !capture?.tenantId || !page || typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    const paymentParam = sp.get('payment') || '';
    const sessionId = sp.get('session_id') || '';
    const orderIdParam = sp.get('order_id') || sp.get('gos_order_id') || '';
    const productIdParam = sp.get('product_id') || '';
    if (!orderIdParam && !sessionId) return;
    const runKey = `${capture.tenantId}:${paymentParam}:${sessionId}:${orderIdParam}`;
    if (verifiedReturnKey.current === runKey) return;
    verifiedReturnKey.current = runKey;

    let active = true;
    setOrderVerifying(true);
    const ownerId = capture.tenantId.replace(/^workspace-/, '');
    void (async () => {
      try {
        if (paymentParam === 'success' && sessionId) {
          await verifyCheckoutSession(sessionId, { scope: 'user', ownerId }).catch(() => null);
        } else if (paymentParam === 'paymob_return' || sp.get('provider') === 'paymob') {
          const paymobParams = extractPaymobReturnParams(window.location.search);
          const paymobSessionId = paymobParams?.sessionId || paymobParams?.orderId || orderIdParam;
          if (paymobSessionId) {
            await verifyPaymobCheckoutSession(
              paymobSessionId,
              paymobParams?.callbackParams,
              { scope: 'user', ownerId },
            ).catch(() => null);
          }
        }
        if (orderIdParam) {
          const statusRes = await callBackend<{
            orderId: string;
            status: 'paid' | 'pending' | 'rejected';
            rawStatus?: string;
            productName?: string;
            amount?: number;
            currency?: string;
            method?: string;
            verified: boolean;
            portalPath?: string;
            loginPortalPath?: string;
          }>('productCheckout', {
            action: 'orderStatus',
            tenantId: capture.tenantId,
            orderId: orderIdParam,
            productId: productIdParam || undefined,
          });
          if (!active) return;
          const confirmed: FunnelOrderConfirmation = {
            ...statusRes,
            productId: productIdParam || undefined,
            credentialsEmailed: statusRes.verified,
            savedAt: Date.now(),
          };
          setOrderConfirmation(confirmed);
          // Navigate to Thank You step after gateway return if still on the order step
          const flow = asset.document.funnel.pagesFlow || asset.document.pages.map(p => p.id);
          const nextId = flow[flow.indexOf(page.id) + 1];
          if (hasPaymentOnPage && nextId) {
            navigate(nextId);
          }
        }
      } catch {
        /* ignore invalid or expired order_id parameter */
      } finally {
        if (active) setOrderVerifying(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [capture?.tenantId, asset.id, page?.id, hasPaymentOnPage, readOnly, thumbnail, templateDesign]); // eslint-disable-line react-hooks/exhaustive-deps

  const funnelCheckoutCtx = useMemo(
    () => ({
      assetId: asset.id,
      tenantId: capture?.tenantId,
      hasPaymentOnPage,
      hasPaymentInFunnel,
      buyer,
      setBuyer: (patch: Partial<FunnelBuyerInfo>) =>
        setBuyerState(prev => ({ ...prev, ...patch })),
      orderConfirmation,
      setOrderConfirmation,
      orderVerifying,
      navigateToOrderOffer: () => {
        const orderPage =
          asset.document.pages.find(p => sectionsContainPayment(p.sections)) ??
          asset.document.pages[0];
        if (orderPage) navigate(orderPage.id);
      },
      navigateToThankYou: (order: FunnelOrderConfirmation, nextStepOverride?: string) => {
        setOrderConfirmation(order);
        const flow = asset.document.funnel.pagesFlow || asset.document.pages.map(p => p.id);
        const targetId =
          (nextStepOverride && asset.document.pages.some(p => p.id === nextStepOverride)
            ? nextStepOverride
            : '') ||
          (page ? flow[flow.indexOf(page.id) + 1] : '') ||
          asset.document.pages.find(p => /thank/i.test(p.path || p.name || p.id))?.id ||
          '';
        if (targetId) navigate(targetId);
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [asset.id, capture?.tenantId, hasPaymentOnPage, hasPaymentInFunnel, buyer, orderConfirmation, orderVerifying, page?.id],
  );

  if (!page) return <p>Page not found.</p>;

  const sendForm = async (submission: Parameters<typeof sendBuilderLead>[3]) => {
    if (hasPaymentOnPage) {
      setBuyerState(prev => ({
        name: submission.name?.trim() || prev.name,
        email: submission.email?.trim() || prev.email,
        phone: submission.phone?.trim() || prev.phone,
      }));
    }
    const answer = await sendBuilderLead(asset.id, page.id, device, submission, capture);
    if (talks) setSentForm(keepSentForm(answer, asset.id));
    return answer;
  };

  const action = (item: BuilderSection) => {
    executeButtonAction(item, {
      currentPageId: page.id,
      pagesFlow: asset.document.funnel.pagesFlow,
      pages: asset.document.pages,
      readOnly,
      isPreview: Boolean(onNavigate) && !livePublic,
      tenantId: analytics?.tenantId,
      assetId: asset.id,
      pageName: page.name || asset.name,
      rootSelector: '[data-public-asset="true"]',
      onNavigatePage: navigate,
      onOpenPopup: sec => setPopupTrigger(sec),
      onOpenBookingOrPaymentModal: kind => {
        const flow = asset.document.funnel.pagesFlow;
        const nextId = flow[flow.indexOf(page.id) + 1];
        if (nextId) {
          navigate(nextId);
          return;
        }
        setPopupTrigger({
          ...item,
          content: {
            ...item.content,
            popupSource: 'inline-lead',
            popupTitle:
              kind === 'payment'
                ? item.content.productName || item.content.productId || t('Complete Your Order', 'أكمل طلبك')
                : t('Book Your Session', 'احجز جلستك'),
            popupBody:
              kind === 'payment'
                ? t('Enter your details below to proceed to checkout.', 'أدخل بياناتك أدناه للمتابعة إلى الدفع.')
                : t('Share your contact details and our team will confirm your booking.', 'شارك بيانات التواصل لتأكيد حجزك.'),
            popupCta:
              kind === 'payment'
                ? item.content.button || t('Proceed to Payment', 'المتابعة للدفع')
                : t('Confirm Booking', 'تأكيد الحجز'),
          },
        });
      },
    });
  };

  const formSection = page.sections.find(section => ['Form', 'Contact Form'].includes(section.type));
  const hasShowcaseForm = Boolean(asset.formAsset && formSection?.content.formLayout);
  const formTheme = asset.formAsset && !hasShowcaseForm ? resolveFormTheme(page, formSection) : undefined;
  const isDarkBg = formTheme?.dark ?? Boolean(
    page.backgroundColor &&
    (isColorDarkHex(page.backgroundColor) || page.backgroundColor.includes('#090d16') ||
     page.backgroundColor.includes('#0b0f19') ||
     page.backgroundColor.includes('#0f172a') ||
     page.backgroundColor.includes('#161616') ||
     page.backgroundColor.includes('rgba(15, 23, 42') ||
     page.backgroundColor.includes('rgb(9, 13, 22)'))
  );

  const render = (items: BuilderSection[], parentDark = isDarkBg): React.ReactNode => items.map(source => {
    const item = deviceElement(source, device);
    const sectionDark = item.styles.backgroundColor && item.styles.backgroundColor !== 'transparent' ? isColorDarkHex(item.styles.backgroundColor) : parentDark;
    const hasTemplateLayout = Boolean(item.content.templateLayout);
    const hasFormShowcase = Boolean(item.content.formLayout);
    const isFullBleedHtml = item.type === 'HTML/Liquid' && item.content.fullBleed === 'true';
    const sectionTheme = !hasFormShowcase && ['Form', 'Contact Form'].includes(item.type) ? resolveFormTheme(page, item) : undefined;
    const style = {
      background: hasFormShowcase ? 'transparent' : (item.content.themeCardBg || item.styles.backgroundColor),
      border: hasFormShowcase ? 'none' : item.content.themeCardBorder,
      color: item.content.themeTextColor,
      '--form-card-bg': item.content.themeCardBg,
      '--form-card-border': item.content.themeCardBorder,
      '--form-text': item.content.themeTextColor,
      padding: hasTemplateLayout || hasFormShowcase || isFullBleedHtml ? 0 : `${item.styles.padding}px 22px`,
      textAlign: item.styles.textAlign.toLowerCase() as CSSProperties['textAlign'],
      ...elementStyle(item, device),
      ...(sectionTheme ? { ...sectionTheme.variables, ...sectionTheme.cardStyle } : {}),
      display: elementHidden(item, device) ? 'none' : undefined
    } as CSSProperties;
    if (sectionTheme) { delete style.borderColor; delete style.borderWidth; delete style.borderStyle; }
    return <section key={item.id} id={thumbnail ? undefined : item.content.trackingId || item.id} data-section-id={item.id} data-element-type={item.type} data-section-dark={sectionDark ? 'true' : 'false'} className={`fb-canvas-section ${item.type === 'Hero' && !hasTemplateLayout ? 'fb-hero-section' : ''} ${hasTemplateLayout ? 'has-template-layout' : ''} ${hasFormShowcase ? 'has-form-showcase' : ''} ${isFullBleedHtml ? 'has-full-bleed-html' : ''} ${item.content.htmlClass || ''}`} style={style}>
      {['Columns', 'Section'].includes(item.type) ? <div className="fn-column-layout" style={{ display: 'grid', gridTemplateColumns: columnGrid(item), gap: `${item.content.gap || 16}px` }}>{Array.from({ length: columnCount(item) }, (_, col) => <div className="fn-column" key={col}>{render(item.children?.[col] ?? [], sectionDark)}</div>)}</div>
        : item.type === 'Hero' && !hasTemplateLayout ? <>{item.content.hideImage !== 'true' && (item.content.src || page.featuredImage || asset.image) && <EditableElementPart device={device} item={item} part="src" tag="img" className="fb-hero-image" src={item.content.src || page.featuredImage || asset.image} alt={item.content.alt || ''}/>}<span className="fb-hero-overlay"/><OrderedElementParts item={item}><div className="fb-hero-copy"><EditableElementPart device={device} item={item} part="title" tag="h1">{item.content.title}</EditableElementPart><EditableElementPart device={device} item={item} part="body" tag="p">{item.content.body}</EditableElementPart>{item.content.button && <EditableElementPart device={device} item={item} part="button" tag="button" className="fb-site-primary" onClick={() => action(findSection([item], item.id + '::button') ?? item)}>{item.content.button}</EditableElementPart>}</div></OrderedElementParts></>
          : <SectionPreview isDark={sectionDark} item={item} device={device} language={resolvedLanguage} templateDesign={templateDesign} onAction={action} onImagePick={() => {}} onImageDrop={event => event.preventDefault()} onNotify={message => showToast.info(message)}/>}
    </section>;
  });

  return (
    <BuilderPublicTenantContext.Provider value={capture?.tenantId}>
    <FunnelCheckoutContext.Provider value={funnelCheckoutCtx}>
    <BuilderFormCaptureContext.Provider value={async submission => { if (!readOnly) return sendForm(submission); throw new Error('This is a read-only preview.'); }}>
      <main
        className={`fb-site-frame ${device} ${asset.formAsset ? 'is-form-page' : ''} ${isDarkBg ? 'dark-form' : ''}`}
        data-public-asset="true"
        data-funnel-brand={asset.document.brandKit ? 'true' : undefined}
        data-asset-id={asset.id}
        data-page-id={page.id}
        data-funnel-step={asset.kind === 'funnel' ? (asset.document.steps.find(step => step.pageId === page.id)?.type || page.stepType || page.stepCategory) : undefined}
        lang={resolvedLanguage}
        dir={resolvedLanguage.startsWith('ar') ? 'rtl' : 'ltr'}
        onClickCapture={readOnly ? event => {
          if ((event.target as Element).closest('a[href]')) { event.preventDefault(); event.stopPropagation(); }
        } : undefined}
        onSubmitCapture={readOnly ? event => { event.preventDefault(); event.stopPropagation(); } : undefined}
        data-form-theme={formTheme ? (formTheme.dark ? 'dark' : 'light') : undefined}
        style={{
          width: '100%',
          maxWidth: 'none',
          minHeight: '100dvh',
          margin: 0,
          padding: 0,
          height: 'auto',
          overflow: 'visible',
          background: page.backgroundColor || (asset.formAsset ? '#f8fafc' : '#ffffff'),
          ...(asset.document.brandKit ? brandKitCssVars(asset.document.brandKit) : {}),
          '--fb-accent': asset.settings.color || '#7C3AED',
          '--form-bg': isDarkBg ? '#1e293b' : '#ffffff',
          '--form-border': isDarkBg ? '#475569' : '#cbd5e1',
          '--form-text': isDarkBg ? '#f8fafc' : '#0f172a',
          '--form-text-muted': isDarkBg ? '#cbd5e1' : '#475569',
          '--fb-heading-font': asset.document.theme?.font || 'Manrope',
          ...(formTheme ? { ...formTheme.variables, background: formTheme.background } : {})
        } as CSSProperties}
      >
        {asset.formAsset && !hasShowcaseForm ? (
          <header className="fb-standalone-form-header">
            <div className="fb-standalone-brand-pill">
              <span className="fb-brand-dot" />
              <span className="fb-brand-name">{asset.name}</span>
            </div>
          </header>
        ) : !asset.formAsset && page.showHeader ? (
          <header className="fb-live-page-nav">
            <button className="fb-live-wordmark" onClick={() => navigate(asset.document.pages[0].id)}>
              {(asset.document.brandKit as any)?.logo ? (
                <img
                  src={(asset.document.brandKit as any).logo}
                  alt={asset.document.brandKit?.name || asset.name}
                  style={{ width: 28, height: 28, borderRadius: 8, objectFit: 'contain' }}
                />
              ) : (asset.document.brandKit as any)?.logoSvg ? (
                <span
                  className="fb-nav-logo-mark"
                  style={{ background: 'transparent', padding: 0, width: 28, height: 28, display: 'inline-flex' }}
                  dangerouslySetInnerHTML={{ __html: String((asset.document.brandKit as any).logoSvg) }}
                />
              ) : (
                <span className="fb-nav-logo-mark"><Sparkles size={14} /></span>
              )}
              {asset.document.brandKit?.name || asset.name}
            </button>
            <nav className="fb-live-desktop-nav" aria-label={t('Site navigation', 'التنقّل في الموقع')}>
              {asset.settings.navigation.split(',').map((label, index) => {
                const target = asset.document.pages.find(p => p.name.toLowerCase() === label.trim().toLowerCase());
                return target && !target.hideFromNavigation ? <button key={index} className={target.id === pageId ? 'active' : ''} onClick={() => navigate(target.id)}>{label.trim()}</button> : null;
              })}
            </nav>
            <button
              className="fb-live-mobile-nav-toggle"
              aria-label={mobileNavOpen ? t('Close navigation menu', 'إغلاق قائمة التنقّل') : t('Open navigation menu', 'فتح قائمة التنقّل')}
              aria-expanded={mobileNavOpen}
              onClick={() => setMobileNavOpen(value => !value)}
            >
              {mobileNavOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
            {mobileNavOpen && (
              <nav className="fb-preview-mobile-menu">
                {asset.settings.navigation.split(',').map((label, index) => {
                  const target = asset.document.pages.find(p => p.name.toLowerCase() === label.trim().toLowerCase());
                  return target && !target.hideFromNavigation ? (
                    <button key={index} onClick={() => { setMobileNavOpen(false); navigate(target.id); }}>
                      {label.trim()}
                      <ArrowRight size={13} />
                    </button>
                  ) : null;
                })}
              </nav>
            )}
          </header>
        ) : null}

        <div className={asset.formAsset && !hasShowcaseForm ? "fb-standalone-form-container" : `fb-live-page-body ${page.staticPageKind ? 'static-builder-document' : ''}`}>
          {!(page.hideOnMobile && device === 'mobile') && render(page.sections)}
          {Boolean(page.customCode?.trim()) && !thumbnail && (
            <div className="fb-page-custom-code">
              <HtmlLiquidElement
                item={{
                  id: `${page.id}-custom-code`,
                  type: 'HTML/Liquid',
                  content: { code: page.customCode || '' },
                  styles: {
                    backgroundColor: 'transparent',
                    padding: '0',
                    textAlign: 'Left',
                    typography: '',
                    customCss: '',
                    visibility: 'All devices',
                    animation: 'None',
                  },
                }}
                isDark={isDarkBg}
                language={language}
                editorMode={false}
                onAction={action}
              />
            </div>
          )}
        </div>

        {asset.document.pages.some(item => item.staticPageKind && !item.hideFromNavigation) && <nav className="static-page-links" aria-label={t('Pages', 'الصفحات')}>{asset.document.pages.filter(item => item.staticPageKind && !item.hideFromNavigation).map(item => <button key={item.id} onClick={() => navigate(item.id)}>{item.name}</button>)}</nav>}
        {productSection}

        {asset.formAsset ? (
          <footer className="fb-standalone-footer">
            <div className="fb-footer-security">
              <ShieldCheck size={14} />
              <span>{t('Secure SSL Submission', 'إرسال آمن ومشفّر')}</span>
            </div>
            <div className="fb-footer-powered">
              <span>© {new Date().getFullYear()} {asset.name}. {t('All rights reserved.', 'جميع الحقوق محفوظة.')}</span>
            </div>
          </footer>
        ) : page.showFooter ? (
          <footer className="fb-site-footer">
            <div className="fb-footer-brand">
              <b>{asset.document.brandKit?.name || asset.name}</b>
              <small>© {new Date().getFullYear()} {t('All rights reserved.', 'جميع الحقوق محفوظة.')}</small>
            </div>
            <div className="fb-footer-security">
              <ShieldCheck size={13} />
              <span>{t('Encrypted Lead Capture', 'جمع بيانات العملاء بتشفير')}</span>
            </div>
          </footer>
        ) : null}

        {popupTrigger && !thumbnail && (
          <BuilderActionPopupModal
            triggerItem={popupTrigger}
            isDark={isDarkBg}
            onClose={() => setPopupTrigger(null)}
            onSubmitLead={async data => {
              if (!readOnly) {
                try {
                  await sendForm({
                    formId: popupTrigger.id,
                    requestId: crypto.randomUUID(),
                    name: data.name,
                    email: data.email,
                    phone: data.phone,
                    message: 'Popup opt-in',
                  });
                } catch (err) {
                  showToast.error(err instanceof Error ? err.message : t('Could not submit your details. Please try again.', 'تعذر إرسال بياناتك. يرجى المحاولة مرة أخرى.'));
                  throw err;
                }
              }
            }}
            onNextStep={() => {
              const flow = asset.document.funnel.pagesFlow;
              const nextId = flow[flow.indexOf(page.id) + 1];
              if (nextId) navigate(nextId);
            }}
          />
        )}
        {sentForm && capture && !popupTrigger && <TalkAfterForm key={sentForm.leadId} sent={sentForm} tenantId={capture.tenantId} formAddress={capture.endpoint} title={page.name || asset.name} language={resolvedLanguage} onClose={() => setSentForm(null)} />}
        {talks && capture && <QuietOffer key={page.id} tenantId={capture.tenantId} endpoint={capture.endpoint} assetId={asset.id} title={page.name || asset.name} language={resolvedLanguage} hold={Boolean(sentForm || popupTrigger) || isPaying(page, asset.document.steps.find(step => step.pageId === page.id)?.type)} />}
        {!thumbnail && <Toaster />}
      </main>
    </BuilderFormCaptureContext.Provider>
    </FunnelCheckoutContext.Provider>
    </BuilderPublicTenantContext.Provider>
  );
}

