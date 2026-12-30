import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { collection, doc, getDoc, getDocs, limit, query, where } from 'firebase/firestore';
import { Globe } from 'lucide-react';
import { db } from '../backend/firebase';
import { decodeFirestoreValue } from '../backend/firestoreCodec';
import { PUBLISHED_SITES } from '../backend/siteDomains';
import { PublishedPage } from './PublishedPage';
import { resolveAssetLanguage } from './asset-language';
import type { Asset } from './asset-model';
import { CallBar } from './ai-sales-agent/CallBar';
import type { PublicCaptureConfig } from './builder-form-capture';
import { translateText, useUILanguage } from '../i18n/display';

function resolvePublishedPage(asset: Asset, subPath: string) {
  const cleanPath = subPath.trim().toLowerCase().replace(/^\/+|\/+$/g, '');
  const pages = asset.document.pages;
  const flow = asset.document.funnel.pagesFlow ?? [];
  const orderedPages = flow.length
    ? flow.map(id => pages.find(page => page.id === id)).filter((page): page is typeof pages[number] => Boolean(page))
    : pages;
  if (!cleanPath) return orderedPages[0] ?? pages[0];

  // Explicit page paths and IDs take precedence over numbered step aliases.
  const explicitPage = pages.find(page =>
    String(page.path || '').toLowerCase().replace(/^\/+|\/+$/g, '') === cleanPath ||
    page.id.toLowerCase() === cleanPath,
  );
  if (explicitPage) return explicitPage;
  if (asset.kind !== 'funnel' || asset.formAsset) return undefined;
  const step = /^step\/([1-9]\d*)$/.exec(cleanPath);
  return step ? orderedPages[Number(step[1]) - 1] : undefined;
}

export function PublicPublishedAssetPage() {
  useUILanguage();
  const { assetId: idParam = '', slug = '', '*': subPath = '' } = useParams();
  // /site/<readable-slug> links (QA P9) resolve to the asset id; /s/<id> and /p/<id> keep working.
  const [slugAssetId, setSlugAssetId] = useState('');
  const [slugMissing, setSlugMissing] = useState(false);
  useEffect(() => {
    if (!slug) return;
    let cancelled = false;
    setSlugAssetId(''); setSlugMissing(false);
    void getDocs(query(collection(db, PUBLISHED_SITES), where('slug', '==', slug), limit(1)))
      .then(snap => { if (!cancelled) { if (snap.empty) setSlugMissing(true); else setSlugAssetId(snap.docs[0].id); } })
      .catch(() => { if (!cancelled) setSlugMissing(true); });
    return () => { cancelled = true; };
  }, [slug]);
  const assetId = slug ? slugAssetId : idParam;
  const location = useLocation();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [asset, setAsset] = useState<Asset | null>(null);
  const [capture, setCapture] = useState<PublicCaptureConfig | undefined>();
  const [analytics, setAnalytics] = useState<PublicCaptureConfig | undefined>();
  const [error, setError] = useState<string>('');

  useEffect(() => {
    if (slug && !assetId && !slugMissing) return; // still resolving the readable link
    if (!assetId) {
      setError(translateText(slug ? 'This page has not been published yet or is no longer available.' : 'This published page link is invalid.'));
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError('');

    void (async () => {
      try {
        const snap = await getDoc(doc(db, PUBLISHED_SITES, assetId));
        if (cancelled) return;
        if (!snap.exists()) {
          setError(translateText('This page has not been published yet or is no longer available.'));
          setLoading(false);
          return;
        }
        const siteData = snap.data();
        const rawSteps: any[] = Array.isArray(siteData.steps)
          ? siteData.steps
          : Array.isArray(siteData.pages)
            ? siteData.pages
            : [];
        if (!rawSteps.length) {
          setError(translateText('This published site has no active pages.'));
          setLoading(false);
          return;
        }

        const decodedPages = rawSteps.map((p: any, idx: number) => {
          const decodedPage = p.publishedPage ? decodeFirestoreValue(p.publishedPage) : {};
          return {
            ...decodedPage,
            id: p.id || decodedPage.id || `page_${idx + 1}`,
            name: p.name || decodedPage.name || 'Page',
            path: p.path || decodedPage.path || (idx === 0 ? '/' : `/page-${idx + 1}`),
            status: 'Published' as const,
            sections: decodeFirestoreValue(p.publishedCanvas ?? decodedPage.sections ?? p.canvas ?? []),
            showHeader: decodedPage.showHeader ?? (siteData.formAsset ? false : true),
            showFooter: decodedPage.showFooter ?? true,
            backgroundColor: decodedPage.backgroundColor || (siteData.formAsset ? '#f8fafc' : '#ffffff'),
          };
        });
        const publishedFlow = Array.isArray(siteData.funnel?.pagesFlow)
          ? [...new Set<string>(siteData.funnel.pagesFlow.filter((id: unknown): id is string =>
              typeof id === 'string' && decodedPages.some(page => page.id === id),
            ))]
          : [];

        const resolvedAsset: Asset = {
          id: assetId,
          kind: siteData.kind === 'website' ? 'website' : 'funnel',
          formAsset: siteData.formAsset === true,
          name: siteData.name || 'Website',
          domain: siteData.domain || '',
          currency: siteData.currency,
          image: siteData.image || '',
          updated: siteData.updatedAt || new Date().toISOString(),
          settings: siteData.settings || {
            seo: siteData.name || 'Website',
            color: '#7C3AED',
            navigation: decodedPages.map(p => p.name).join(', '),
          },
          description: siteData.description || '',
          document: {
            ...(siteData.theme ? { theme: siteData.theme } : {}),
            ...(siteData.brandKit ? { brandKit: decodeFirestoreValue(siteData.brandKit) } : {}),
            ...(siteData.inactivePage ? { inactivePage: decodeFirestoreValue(siteData.inactivePage) } : {}),
            pages: decodedPages,
            funnel: {
              ...(siteData.funnel || {}),
              name: siteData.name || 'Website',
              goal: siteData.funnel?.goal || '',
              audience: siteData.funnel?.audience || '',
              offer: siteData.funnel?.offer || '',
              pagesFlow: publishedFlow.length ? publishedFlow : decodedPages.map(p => p.id),
              events: siteData.funnel?.events || [],
              status: 'Published',
            },
            steps: decodedPages.map(p => ({
              id: p.id,
              label: p.name,
              pageId: p.id,
              type: 'Landing',
            })),
          },
        };

        setAsset(resolvedAsset);
        const projectId = (db as { app?: { options?: { projectId?: string } } })?.app?.options?.projectId || 'gos-app-3c7fb';
        const resolvedCapture = siteData.capture?.tenantId && siteData.capture?.endpoint
          ? siteData.capture
          : siteData.tenantId
            ? {
                tenantId: siteData.tenantId,
                captureToken: siteData.capture?.captureToken || '',
                endpoint: `https://us-central1-${projectId}.cloudfunctions.net/captureAssetLead`,
              }
            : undefined;
        setCapture(resolvedCapture);
        setAnalytics(siteData.analytics);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : translateText('Could not load published page.'));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [assetId, slug, slugMissing]); // eslint-disable-line react-hooks/exhaustive-deps

  // Derive the selected page from the current URL on both direct loads and navigation.
  const pageId = asset ? resolvePublishedPage(asset, subPath)?.id : undefined;

  // SEO: the public page owns the browser title and meta tags (page SEO → funnel default SEO → name).
  useEffect(() => {
    if (!asset) return;
    const page = (asset.document.pages as Array<{ id: string; name?: string; seoTitle?: string; seoDescription?: string; noIndex?: boolean }>).find(item => item.id === pageId);
    const settings = (asset.settings || {}) as { seo?: string; seoDescription?: string; description?: string };
    const title = page?.seoTitle?.trim() || settings.seo?.trim() || asset.name;
    const description = page?.seoDescription?.trim() || settings.seoDescription?.trim() || asset.description?.trim() || '';
    const previousTitle = document.title;
    document.title = title;
    const touched: Array<{ el: HTMLMetaElement; previous: string | null; created: boolean }> = [];
    const setMeta = (attr: 'name' | 'property', key: string, value: string) => {
      let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
      const created = !el;
      if (!el) { el = document.createElement('meta'); el.setAttribute(attr, key); document.head.appendChild(el); }
      touched.push({ el, previous: created ? null : el.getAttribute('content'), created });
      el.setAttribute('content', value);
    };
    setMeta('property', 'og:title', title);
    if (description) { setMeta('name', 'description', description); setMeta('property', 'og:description', description); }
    if (page?.noIndex) setMeta('name', 'robots', 'noindex');
    return () => {
      document.title = previousTitle;
      touched.forEach(({ el, previous, created }) => { if (created) el.remove(); else if (previous !== null) el.setAttribute('content', previous); });
    };
  }, [asset, pageId]);

  if (loading) {
    return (
      <div style={{ minHeight: '100dvh', background: '#0f172a', color: '#f8fafc', display: 'grid', placeItems: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <div
            style={{
              width: 40,
              height: 40,
              border: '3px solid rgba(124, 58, 237, 0.25)',
              borderTopColor: '#7C3AED',
              borderRadius: '50%',
              animation: 'gosPubSpin 0.85s linear infinite',
              margin: '0 auto 14px',
            }}
          />
          <style>{`@keyframes gosPubSpin { to { transform: rotate(360deg); } }`}</style>
          <p style={{ margin: 0, fontSize: 13.5, color: '#94a3b8', fontWeight: 600 }}>
            {translateText('Loading live page…')}
          </p>
        </div>
      </div>
    );
  }

  if (error || !asset || !pageId) {
    return (
      <div style={{ minHeight: '100dvh', background: '#0f172a', color: '#f8fafc', display: 'grid', placeItems: 'center', padding: 20 }}>
        <div style={{ textAlign: 'center', maxWidth: 440, padding: 32, background: '#1e293b', borderRadius: 16, border: '1px solid #334155' }}>
          <Globe size={42} style={{ color: '#a78bfa', margin: '0 auto 14px' }} />
          <h1 style={{ fontSize: 20, fontWeight: 800, margin: '0 0 8px', color: '#f8fafc' }}>
            {translateText('Page Unavailable')}
          </h1>
          <p style={{ color: '#94a3b8', fontSize: 14, margin: 0, lineHeight: 1.6 }}>{error || translateText('This published page link is invalid.')}</p>
        </div>
      </div>
    );
  }

  const prefix = slug ? `/site/${slug}` : location.pathname.startsWith('/p/') ? `/p/${assetId}` : `/s/${assetId}`;

  const activePage = asset.document.pages.find(p => p.id === pageId) ?? asset.document.pages[0];
  const resolvedLang = resolveAssetLanguage(asset, activePage);
  return (<>
    <PublishedPage
      asset={asset}
      pageId={pageId}
      language={resolvedLang}
      capture={capture}
      analytics={analytics}
      livePublic
      onNavigate={nextId => {
        const target = asset.document.pages.find(p => p.id === nextId);
        if (target) {
          const slug = String(target.path || '').replace(/^\/+|\/+$/g, '');
          navigate(slug ? `${prefix}/${slug}` : prefix);
        }
      }}
    />
    {capture && <CallBar tenantId={capture.tenantId} language={resolvedLang} page={activePage?.name || asset.name} assetId={asset.id} />}
  </>);
}

export default PublicPublishedAssetPage;
