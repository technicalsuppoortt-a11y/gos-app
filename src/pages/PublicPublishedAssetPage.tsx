import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';
import { Globe } from 'lucide-react';
import { db } from '../backend/firebase';
import { decodeFirestoreValue } from '../backend/firestoreCodec';
import { PUBLISHED_SITES } from '../backend/siteDomains';
import { PublishedPage } from './PublishedPage';
import type { Asset } from './asset-model';
import type { PublicCaptureConfig } from './builder-form-capture';
import { translateText, useUILanguage } from '../i18n/display';

export function PublicPublishedAssetPage() {
  useUILanguage();
  const { assetId = '', '*': subPath = '' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [asset, setAsset] = useState<Asset | null>(null);
  const [pageId, setPageId] = useState<string>('');
  const [capture, setCapture] = useState<PublicCaptureConfig | undefined>();
  const [analytics, setAnalytics] = useState<PublicCaptureConfig | undefined>();
  const [error, setError] = useState<string>('');

  useEffect(() => {
    if (!assetId) {
      setError(translateText('This published page link is invalid.'));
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
              pagesFlow: decodedPages.map(p => p.id),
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

        const cleanSub = subPath.trim().toLowerCase().replace(/^\/+|\/+$/g, '');
        let matched = cleanSub
          ? decodedPages.find(
              p =>
                String(p.path || '')
                  .toLowerCase()
                  .replace(/^\/+|\/+$/g, '') === cleanSub || p.id.toLowerCase() === cleanSub
            )
          : decodedPages[0];
        if (!matched) matched = decodedPages[0];

        setAsset(resolvedAsset);
        setCapture(siteData.capture || siteData.analytics);
        setAnalytics(siteData.analytics || siteData.capture);
        setPageId(matched.id);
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
  }, [assetId]);

  // Sync pageId when subPath changes on client-side step navigation
  useEffect(() => {
    if (!asset) return;
    const cleanSub = subPath.trim().toLowerCase().replace(/^\/+|\/+$/g, '');
    if (!cleanSub) {
      if (asset.document.pages[0] && pageId !== asset.document.pages[0].id) {
        setPageId(asset.document.pages[0].id);
      }
      return;
    }
    const matched = asset.document.pages.find(
      p =>
        String(p.path || '')
          .toLowerCase()
          .replace(/^\/+|\/+$/g, '') === cleanSub || p.id.toLowerCase() === cleanSub
    );
    if (matched && matched.id !== pageId) {
      setPageId(matched.id);
    }
  }, [subPath, asset, pageId]);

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
          <p style={{ color: '#94a3b8', fontSize: 14, margin: 0, lineHeight: 1.6 }}>{error}</p>
        </div>
      </div>
    );
  }

  const prefix = location.pathname.startsWith('/p/') ? `/p/${assetId}` : `/s/${assetId}`;

  return (
    <PublishedPage
      asset={asset}
      pageId={pageId}
      capture={capture}
      analytics={analytics}
      onNavigate={nextId => {
        setPageId(nextId);
        const target = asset.document.pages.find(p => p.id === nextId);
        if (target) {
          const slug = String(target.path || '').replace(/^\/+|\/+$/g, '');
          navigate(slug ? `${prefix}/${slug}` : prefix);
        }
      }}
    />
  );
}

export default PublicPublishedAssetPage;
