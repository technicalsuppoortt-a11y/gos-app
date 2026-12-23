import React, { useContext, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Layers,
  Lock,
  Music2,
  Plus,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Wallet,
} from 'lucide-react';
import { usePaymentMethods, type PaymentMethod, type PaymentScope } from '../backend/paymentMethods';
import { useEntities } from '../backend/workspace';
import type { Product } from './commerce/model';
import { AssetSelect } from './AssetControls';
import { ButtonActionFields } from './button-actions';
import { readCompactImageDataUrl } from '../utils/compactImage';
import { localizeNode, translateText, useDisplayLanguage, useUILanguage } from '../i18n/display';
import { WorkspaceMediaPickerButton } from '../components/media-storage/WorkspaceMediaPicker';
import type { BuilderPage, BuilderSection } from './BuilderWorkspace';

export const BuilderPublicTenantContext = React.createContext<string | undefined>(undefined);

export interface SlideshowSlide {
  id: string;
  badge?: string;
  title: string;
  body: string;
  image: string;
  button?: string;
}

export interface ContentListEntry {
  id: string;
  tag?: string;
  title: string;
  body: string;
}

export const DEFAULT_SLIDESHOW_SLIDES: SlideshowSlide[] = [
  {
    id: 'slide-1',
    badge: 'FEATURED OFFER',
    title: 'Transform Your Results With Proven Guidance',
    body: 'Everything you need to launch faster, convert more visitors, and scale sustainably.',
    image: 'https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&w=1400&q=85',
    button: 'Get Started',
  },
  {
    id: 'slide-2',
    badge: 'CLIENT SUCCESS',
    title: 'Tailored Action Plans Built Around Your Goals',
    body: 'Step-by-step milestones, dedicated accountability, and measurable weekly progress.',
    image: 'https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&w=1400&q=85',
    button: 'Explore Programs',
  },
];

export const DEFAULT_CONTENT_LIST_ITEMS: ContentListEntry[] = [
  {
    id: 'cl-1',
    tag: '01',
    title: 'Personalized Strategy & Onboarding',
    body: 'We audit your current workflow and map out a clear conversion blueprint.',
  },
  {
    id: 'cl-2',
    tag: '02',
    title: 'Done-With-You Execution',
    body: 'Launch high-converting pages, automated follow-ups, and seamless checkout flows.',
  },
  {
    id: 'cl-3',
    tag: '03',
    title: 'Live Tracking & Optimization',
    body: 'Monitor leads, bookings, and verified payments from one unified dashboard.',
  },
];

export const DEFAULT_SOUNDCLOUD_URL = 'https://soundcloud.com/forss/flickermood';
export const DEFAULT_BEFORE_IMAGE =
  'https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?auto=format&fit=crop&w=900&h=540&q=85';
export const DEFAULT_AFTER_IMAGE =
  'https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&w=900&h=540&q=85';
export const DEFAULT_LIST_ITEMS =
  'Instant access to all training modules\n1-on-1 strategy session included\n30-day satisfaction guarantee';

function parseArray<T>(raw?: string, fallback: T[] = []): T[] {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : fallback;
  } catch {
    return fallback;
  }
}

export function useBuilderPaymentGateways(explicitTenantId?: string) {
  const location = useLocation();
  const publicTenantId = useContext(BuilderPublicTenantContext);

  const scope: PaymentScope = location.pathname.startsWith('/super-admin')
    ? 'super_admin'
    : location.pathname.startsWith('/admin')
      ? 'admin'
      : 'user';

  const targetId = explicitTenantId || publicTenantId || undefined;
  const paymentState = usePaymentMethods({ scope, targetId });
  const workspaceProducts = useEntities<Product>('products');

  const isMethodReady = (m: PaymentMethod) =>
    Boolean(
      m.enabled &&
        (m.type === 'manual' || m.status === 'Connected' || m.status === 'Configured'),
    );

  const activeMethods = useMemo(
    () => paymentState.methods.filter(isMethodReady),
    [paymentState.methods],
  );

  const settingsRoute =
    scope === 'super_admin'
      ? '/super-admin/payment-methods'
      : scope === 'admin'
        ? '/admin/payment-methods'
        : '/dashboard/settings/payment-methods';

  const scopeLabel =
    scope === 'super_admin'
      ? 'Super Admin'
      : scope === 'admin'
        ? 'Admin'
        : 'Workspace';

  return {
    scope,
    scopeLabel,
    settingsRoute,
    loading: paymentState.loading,
    methods: paymentState.methods,
    activeMethods,
    products: workspaceProducts,
    isMethodReady,
  };
}

const ENHANCED_TYPES = new Set([
  'Popup',
  'Slideshow',
  'Content List',
  'SoundCloud',
  'Image Comparison',
  'List',
  'Payment',
]);

export function isEnhancedBuilderElement(type: string): boolean {
  return ENHANCED_TYPES.has(type);
}

export function BuilderEnhancedPreview({
  item,
  isDark = false,
  editorMode = false,
  language,
  onAction,
}: {
  item: BuilderSection;
  device?: string;
  isDark?: boolean;
  editorMode?: boolean;
  language?: string;
  onAction: (section: BuilderSection) => void;
}) {
  const { translateText: t, localizeNode: loc } = useDisplayLanguage(language);
  const [slideIdx, setSlideIdx] = useState(0);
  const [splitPct, setSplitPct] = useState(() => {
    const n = Number(item.content.initialSplit);
    return Number.isFinite(n) ? Math.min(95, Math.max(5, n)) : 50;
  });
  const [selectedPayMethodId, setSelectedPayMethodId] = useState('');

  const surfaceBg = isDark ? 'rgba(15, 23, 42, 0.85)' : '#ffffff';
  const surfaceBorder = isDark ? 'rgba(148, 163, 184, 0.22)' : '#e2e8f0';
  const headingColor = isDark ? '#f8fafc' : '#0f172a';
  const mutedColor = isDark ? '#94a3b8' : '#64748b';

  // 1. POPUP
  if (item.type === 'Popup') {
    const headline = item.content.title || '';
    const subtext = item.content.body || '';
    const triggerLabel = item.content.button || t('Unlock Instant Access');
    const popupTitle = item.content.popupTitle || headline || t('Get Instant Access');
    const popupBody =
      item.content.popupBody ||
      subtext ||
      t('Enter your details below to unlock immediate access.');
    const popupCta = item.content.popupCta || t('Submit & Continue');

    const triggerPopup = () => {
      onAction({
        ...item,
        content: {
          ...item.content,
          destinationType: 'Open Popup',
          popupSource: item.content.popupSource || 'inline-lead',
          popupTitle,
          popupBody,
          popupCta,
        },
      });
    };

    return (
      <div
        className="fb-enhanced-popup"
        style={{
          padding: '22px 24px',
          borderRadius: 16,
          border: `1px solid ${surfaceBorder}`,
          background: surfaceBg,
          display: 'flex',
          flexDirection: 'column',
          alignItems: item.styles.textAlign === 'Left' ? 'flex-start' : item.styles.textAlign === 'Right' ? 'flex-end' : 'center',
          gap: 12,
        }}
      >
        {editorMode && (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              fontSize: 10.5,
              fontWeight: 700,
              padding: '3px 9px',
              borderRadius: 999,
              background: 'rgba(124, 58, 237, 0.12)',
              color: 'var(--fb-accent, #7c3aed)',
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
            }}
          >
            <Sparkles size={11} />
            {t('Interactive Popup Trigger')}
          </span>
        )}
        {headline && (
          <h3 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: headingColor }}>
            {loc(headline)}
          </h3>
        )}
        {subtext && (
          <p style={{ margin: 0, fontSize: 14, color: mutedColor, maxWidth: 560 }}>
            {loc(subtext)}
          </p>
        )}
        <button
          type="button"
          className="fb-site-primary"
          onClick={triggerPopup}
          style={{ marginTop: 4 }}
        >
          {loc(triggerLabel)}
          <ArrowRight size={14} />
        </button>
      </div>
    );
  }

  // 2. SLIDESHOW
  if (item.type === 'Slideshow') {
    const slides = parseArray<SlideshowSlide>(item.content.slides, DEFAULT_SLIDESHOW_SLIDES);
    const safeSlides = slides.length > 0 ? slides : DEFAULT_SLIDESHOW_SLIDES;
    const currentIdx = ((slideIdx % safeSlides.length) + safeSlides.length) % safeSlides.length;
    const activeSlide = safeSlides[currentIdx];

    return (
      <div
        className="fb-enhanced-slideshow"
        style={{
          position: 'relative',
          borderRadius: 18,
          overflow: 'hidden',
          minHeight: 340,
          background: '#0f172a',
          color: '#ffffff',
          display: 'flex',
          alignItems: 'flex-end',
        }}
      >
        {activeSlide.image && (
          <img
            src={activeSlide.image}
            alt={activeSlide.title}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
            }}
          />
        )}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background:
              'linear-gradient(180deg, rgba(15,23,42,0.22) 0%, rgba(15,23,42,0.84) 100%)',
          }}
        />
        <div
          style={{
            position: 'relative',
            zIndex: 2,
            width: '100%',
            padding: 'clamp(22px, 4vw, 38px)',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            textAlign: 'start',
          }}
        >
          {activeSlide.badge && (
            <span
              style={{
                alignSelf: 'flex-start',
                padding: '4px 10px',
                borderRadius: 999,
                background: 'rgba(255,255,255,0.16)',
                backdropFilter: 'blur(6px)',
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.05em',
                textTransform: 'uppercase',
              }}
            >
              {loc(activeSlide.badge)}
            </span>
          )}
          <h2 style={{ margin: 0, fontSize: 'clamp(22px, 3vw, 30px)', fontWeight: 800, color: '#ffffff' }}>
            {loc(activeSlide.title)}
          </h2>
          {activeSlide.body && (
            <p style={{ margin: 0, fontSize: 14.5, color: 'rgba(248,250,252,0.88)', maxWidth: 620 }}>
              {loc(activeSlide.body)}
            </p>
          )}
          <div
            style={{
              marginTop: 8,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            {activeSlide.button ? (
              <button
                type="button"
                className="fb-site-primary"
                onClick={() => onAction(item)}
              >
                {loc(activeSlide.button)}
                <ArrowRight size={14} />
              </button>
            ) : (
              <span />
            )}

            {safeSlides.length > 1 && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <button
                  type="button"
                  aria-label={t('Previous slide')}
                  onClick={e => {
                    e.stopPropagation();
                    setSlideIdx(i => i - 1);
                  }}
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: '50%',
                    border: '1px solid rgba(255,255,255,0.3)',
                    background: 'rgba(15,23,42,0.55)',
                    color: '#ffffff',
                    display: 'grid',
                    placeItems: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <ArrowLeft size={14} />
                </button>
                <div style={{ display: 'inline-flex', gap: 5 }}>
                  {safeSlides.map((s, idx) => (
                    <button
                      key={s.id || idx}
                      type="button"
                      aria-label={`${t('Slide')} ${idx + 1}`}
                      onClick={e => {
                        e.stopPropagation();
                        setSlideIdx(idx);
                      }}
                      style={{
                        width: idx === currentIdx ? 20 : 7,
                        height: 7,
                        borderRadius: 999,
                        border: 0,
                        padding: 0,
                        background: idx === currentIdx ? '#ffffff' : 'rgba(255,255,255,0.42)',
                        cursor: 'pointer',
                        transition: 'width 0.2s ease',
                      }}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  aria-label={t('Next slide')}
                  onClick={e => {
                    e.stopPropagation();
                    setSlideIdx(i => i + 1);
                  }}
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: '50%',
                    border: '1px solid rgba(255,255,255,0.3)',
                    background: 'rgba(15,23,42,0.55)',
                    color: '#ffffff',
                    display: 'grid',
                    placeItems: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <ArrowRight size={14} />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // 3. CONTENT LIST
  if (item.type === 'Content List') {
    const entries = parseArray<ContentListEntry>(
      item.content.listItems,
      DEFAULT_CONTENT_LIST_ITEMS,
    );
    const cols = item.content.listLayout === '2 Columns' ? 2 : 1;
    return (
      <div className="fb-enhanced-content-list" style={{ textAlign: 'start' }}>
        {item.content.title && (
          <h2 style={{ margin: '0 0 6px', fontSize: 24, fontWeight: 800, color: headingColor }}>
            {loc(item.content.title)}
          </h2>
        )}
        {item.content.body && (
          <p style={{ margin: '0 0 18px', fontSize: 14.5, color: mutedColor }}>
            {loc(item.content.body)}
          </p>
        )}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: cols === 2 ? 'repeat(auto-fit, minmax(260px, 1fr))' : '1fr',
            gap: 12,
          }}
        >
          {entries.map((entry, idx) => (
            <article
              key={entry.id || idx}
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 14,
                padding: '16px 18px',
                borderRadius: 14,
                border: `1px solid ${surfaceBorder}`,
                background: surfaceBg,
              }}
            >
              <span
                style={{
                  minWidth: 34,
                  height: 34,
                  padding: '0 8px',
                  borderRadius: 10,
                  background: 'rgba(124, 58, 237, 0.12)',
                  color: 'var(--fb-accent, #7c3aed)',
                  fontSize: 12.5,
                  fontWeight: 800,
                  display: 'inline-grid',
                  placeItems: 'center',
                  flexShrink: 0,
                }}
              >
                {entry.tag || String(idx + 1).padStart(2, '0')}
              </span>
              <div style={{ minWidth: 0, flex: 1 }}>
                <b style={{ display: 'block', fontSize: 15, fontWeight: 700, color: headingColor }}>
                  {loc(entry.title)}
                </b>
                {entry.body && (
                  <p style={{ margin: '4px 0 0', fontSize: 13.5, lineHeight: 1.5, color: mutedColor }}>
                    {loc(entry.body)}
                  </p>
                )}
              </div>
            </article>
          ))}
        </div>
      </div>
    );
  }

  // 4. SOUNDCLOUD / WORKSPACE AUDIO PLAYER
  if (item.type === 'SoundCloud') {
    const rawUrl = (item.content.trackUrl ?? DEFAULT_SOUNDCLOUD_URL).trim();
    const isVisual = item.content.visualPlayer === 'true';
    const autoPlay = item.content.autoPlay === 'true';
    const accent = (item.content.accentColor || '#ff5500').replace('#', '');
    const isDirectAudio =
      /\.(mp3|wav|ogg|m4a|aac|flac|opus)(\?|#|$)/i.test(rawUrl) ||
      rawUrl.startsWith('data:audio/') ||
      rawUrl.startsWith('blob:') ||
      (rawUrl.includes('firebasestorage.googleapis.com') && !rawUrl.includes('soundcloud.com'));

    let validScUrl = '';
    if (!isDirectAudio) {
      try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
          validScUrl = parsed.href;
        }
      } catch {
        validScUrl = '';
      }
    }

    const embedSrc = validScUrl
      ? `https://w.soundcloud.com/player/?url=${encodeURIComponent(validScUrl)}&color=%23${encodeURIComponent(accent)}&auto_play=${autoPlay}&hide_related=true&show_comments=false&show_user=true&show_reposts=false&show_teaser=false&visual=${isVisual}`
      : '';

    return (
      <div className="fb-enhanced-soundcloud" style={{ textAlign: 'start' }}>
        {item.content.title && (
          <h3 style={{ margin: '0 0 10px', fontSize: 18, fontWeight: 700, color: headingColor }}>
            {loc(item.content.title)}
          </h3>
        )}
        {isDirectAudio && rawUrl ? (
          <div
            style={{
              padding: '16px 18px',
              borderRadius: 14,
              border: `1px solid ${surfaceBorder}`,
              background: surfaceBg,
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              flexWrap: 'wrap',
            }}
          >
            <span
              style={{
                width: 44,
                height: 44,
                borderRadius: 12,
                background: `#${accent}1f`,
                color: `#${accent}`,
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0,
              }}
            >
              <Music2 size={21} />
            </span>
            <audio
              src={rawUrl}
              controls
              autoPlay={autoPlay && !editorMode}
              style={{ flex: 1, minWidth: 220, height: 38 }}
            />
          </div>
        ) : embedSrc ? (
          <div
            style={{
              borderRadius: 14,
              overflow: 'hidden',
              border: `1px solid ${surfaceBorder}`,
              background: surfaceBg,
            }}
          >
            <iframe
              title={item.content.title || t('SoundCloud audio player')}
              width="100%"
              height={isVisual ? 300 : 166}
              scrolling="no"
              frameBorder="no"
              allow="autoplay"
              src={embedSrc}
              style={{ display: 'block', border: 0 }}
            />
          </div>
        ) : (
          <div
            style={{
              padding: 20,
              borderRadius: 14,
              border: `1px dashed ${surfaceBorder}`,
              background: surfaceBg,
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              color: mutedColor,
            }}
          >
            <Music2 size={22} color="#ff5500" />
            <span>{t('Paste a SoundCloud track or playlist URL in Content settings.')}</span>
          </div>
        )}
      </div>
    );
  }

  // 5. IMAGE COMPARISON
  if (item.type === 'Image Comparison') {
    const beforeImg = item.content.beforeImage || DEFAULT_BEFORE_IMAGE;
    const afterImg = item.content.afterImage || DEFAULT_AFTER_IMAGE;
    const beforeLabel = item.content.beforeLabel || t('Before');
    const afterLabel = item.content.afterLabel || t('After');

    return (
      <div className="fb-enhanced-comparison">
        {item.content.title && (
          <h3 style={{ margin: '0 0 12px', fontSize: 20, fontWeight: 800, color: headingColor }}>
            {loc(item.content.title)}
          </h3>
        )}
        <div
          dir="ltr"
          style={{
            position: 'relative',
            width: '100%',
            aspectRatio: '16 / 9',
            borderRadius: 16,
            overflow: 'hidden',
            userSelect: 'none',
            border: `1px solid ${surfaceBorder}`,
            background: '#0f172a',
          }}
        >
          <img
            src={afterImg}
            alt={afterLabel}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
          />
          <div
            style={{
              position: 'absolute',
              inset: 0,
              clipPath: `inset(0 ${100 - splitPct}% 0 0)`,
            }}
          >
            <img
              src={beforeImg}
              alt={beforeLabel}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          </div>

          <span
            style={{
              position: 'absolute',
              top: 12,
              left: 12,
              padding: '4px 10px',
              borderRadius: 999,
              background: 'rgba(15,23,42,0.72)',
              color: '#ffffff',
              fontSize: 11,
              fontWeight: 700,
              pointerEvents: 'none',
            }}
          >
            {loc(beforeLabel)}
          </span>
          <span
            style={{
              position: 'absolute',
              top: 12,
              right: 12,
              padding: '4px 10px',
              borderRadius: 999,
              background: 'rgba(15,23,42,0.72)',
              color: '#ffffff',
              fontSize: 11,
              fontWeight: 700,
              pointerEvents: 'none',
            }}
          >
            {loc(afterLabel)}
          </span>

          {/* Divider line + handle */}
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: `${splitPct}%`,
              width: 2,
              background: '#ffffff',
              boxShadow: '0 0 10px rgba(0,0,0,0.45)',
              pointerEvents: 'none',
            }}
          >
            <span
              style={{
                position: 'absolute',
                top: '50%',
                left: '50%',
                transform: 'translate(-50%, -50%)',
                width: 36,
                height: 36,
                borderRadius: '50%',
                background: '#ffffff',
                color: '#0f172a',
                boxShadow: '0 4px 14px rgba(0,0,0,0.3)',
                display: 'grid',
                placeItems: 'center',
                fontSize: 13,
                fontWeight: 800,
              }}
            >
              ↔
            </span>
          </div>

          <input
            type="range"
            min={5}
            max={95}
            value={splitPct}
            aria-label={t('Compare before and after images')}
            onChange={e => setSplitPct(Number(e.target.value))}
            onClick={editorMode ? undefined : e => e.stopPropagation()}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              opacity: 0,
              cursor: editorMode ? 'pointer' : 'ew-resize',
              margin: 0,
              pointerEvents: editorMode ? 'none' : 'auto',
            }}
          />
        </div>
      </div>
    );
  }

  // 6. LIST
  if (item.type === 'List') {
    const rawItems = item.content.items ?? DEFAULT_LIST_ITEMS;
    const rows = rawItems
      .split(/\n|·/)
      .map(s => s.trim())
      .filter(Boolean);
    const listStyle = item.content.listStyle || 'Checkmarks';
    const markerColor = item.content.iconColor || '#7c3aed';

    return (
      <div className="fb-enhanced-list" style={{ textAlign: 'start' }}>
        {item.content.title && (
          <h3 style={{ margin: '0 0 12px', fontSize: 20, fontWeight: 800, color: headingColor }}>
            {loc(item.content.title)}
          </h3>
        )}
        {rows.length === 0 ? (
          <div className="fb-empty-widget">{t('Add list items in Content settings.')}</div>
        ) : (
          <ul
            style={{
              listStyle: 'none',
              margin: 0,
              padding: 0,
              display: 'grid',
              gap: 10,
            }}
          >
            {rows.map((text, idx) => (
              <li
                key={`${idx}-${text}`}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  fontSize: 15,
                  lineHeight: 1.5,
                  color: headingColor,
                }}
              >
                {listStyle === 'Numbered' ? (
                  <span
                    style={{
                      minWidth: 24,
                      height: 24,
                      borderRadius: 7,
                      background: `${markerColor}1f`,
                      color: markerColor,
                      fontSize: 12,
                      fontWeight: 800,
                      display: 'inline-grid',
                      placeItems: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {idx + 1}
                  </span>
                ) : listStyle === 'Bullets' ? (
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      marginTop: 8,
                      borderRadius: '50%',
                      background: markerColor,
                      flexShrink: 0,
                    }}
                  />
                ) : (
                  <CheckCircle2
                    size={18}
                    color={markerColor}
                    style={{ marginTop: 2, flexShrink: 0 }}
                  />
                )}
                <span>{loc(text)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  // 7. PAYMENT (Isolated hook so other enhanced elements never subscribe to payment methods)
  return (
    <PaymentElementPreview
      item={item}
      isDark={isDark}
      editorMode={editorMode}
      language={language}
      onAction={onAction}
      selectedPayMethodId={selectedPayMethodId}
      setSelectedPayMethodId={setSelectedPayMethodId}
      surfaceBg={surfaceBg}
      surfaceBorder={surfaceBorder}
      headingColor={headingColor}
      mutedColor={mutedColor}
    />
  );
}

function PaymentElementPreview({
  item,
  isDark,
  editorMode,
  language,
  onAction,
  selectedPayMethodId,
  setSelectedPayMethodId,
  surfaceBg,
  surfaceBorder,
  headingColor,
  mutedColor,
}: {
  item: BuilderSection;
  isDark: boolean;
  editorMode: boolean;
  language?: string;
  onAction: (section: BuilderSection) => void;
  selectedPayMethodId: string;
  setSelectedPayMethodId: (id: string) => void;
  surfaceBg: string;
  surfaceBorder: string;
  headingColor: string;
  mutedColor: string;
}) {
  const { translateText: t, localizeNode: loc } = useDisplayLanguage(language);
  const { activeMethods, methods, products, loading: gatewaysLoading, settingsRoute } =
    useBuilderPaymentGateways();

  const linkedProduct = products.find(
    p => p.id === item.content.productId || p.name === item.content.productId,
  );
  const displayProductName =
    linkedProduct?.name || item.content.productName || item.content.productId || item.content.title || t('Featured Offer');
  const displayPrice =
    item.content.price ||
    (linkedProduct && typeof linkedProduct.price === 'number' ? String(linkedProduct.price) : '49');
  const displayCurrency = item.content.currency || '$';
  const gatewayPref = item.content.gateway || 'auto';

  const displayedMethods: PaymentMethod[] = (() => {
    if (gatewayPref && gatewayPref !== 'auto' && gatewayPref !== 'All active gateways') {
      const matched = activeMethods.filter(
        m =>
          m.id === gatewayPref ||
          m.provider?.toLowerCase() === gatewayPref.toLowerCase() ||
          m.name.toLowerCase() === gatewayPref.toLowerCase(),
      );
      if (matched.length > 0) return matched;
    }
    return activeMethods;
  })();

  const activeChoice =
    displayedMethods.find(m => m.id === selectedPayMethodId) ?? displayedMethods[0] ?? null;

  const fallbackGatewayLabel =
    gatewayPref && gatewayPref !== 'auto' ? gatewayPref : t('Secure Checkout');

  return (
    <div
      className="fb-enhanced-payment"
      style={{
        maxWidth: 580,
        marginInline: item.styles.textAlign === 'Center' ? 'auto' : undefined,
        padding: '22px 24px',
        borderRadius: 18,
        border: `1px solid ${surfaceBorder}`,
        background: surfaceBg,
        boxShadow: isDark ? 'none' : '0 10px 28px -16px rgba(15,23,42,0.14)',
        textAlign: 'start',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 14,
          paddingBottom: 14,
          borderBottom: `1px solid ${surfaceBorder}`,
        }}
      >
        <div>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              fontSize: 11,
              fontWeight: 700,
              color: 'var(--fb-accent, #7c3aed)',
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
            }}
          >
            <CreditCard size={12} />
            {t('Instant Checkout')}
          </span>
          <h3 style={{ margin: '4px 0 0', fontSize: 19, fontWeight: 800, color: headingColor }}>
            {loc(displayProductName)}
          </h3>
          {item.content.body && (
            <p style={{ margin: '4px 0 0', fontSize: 13, color: mutedColor }}>
              {loc(item.content.body)}
            </p>
          )}
        </div>
        <div style={{ textAlign: 'end', flexShrink: 0 }} dir="ltr">
          <strong style={{ fontSize: 24, fontWeight: 800, color: headingColor }}>
            {/^[A-Z]{3}$/.test(displayCurrency)
              ? `${displayPrice} ${displayCurrency}`
              : `${displayCurrency}${displayPrice}`}
          </strong>
        </div>
      </div>

      {/* Active Configured Gateways Selector */}
      <div style={{ marginTop: 14 }}>
        <span style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: mutedColor, marginBottom: 8 }}>
          {t('Payment Method')}
        </span>

        {displayedMethods.length > 0 ? (
          <div style={{ display: 'grid', gap: 8 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {displayedMethods.map(m => {
                const selected = activeChoice?.id === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      setSelectedPayMethodId(m.id);
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 7,
                      padding: '8px 13px',
                      borderRadius: 10,
                      border: selected
                        ? '1.5px solid var(--fb-accent, #7c3aed)'
                        : `1px solid ${surfaceBorder}`,
                      background: selected ? 'rgba(124, 58, 237, 0.08)' : 'transparent',
                      color: headingColor,
                      fontSize: 12.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {m.type === 'manual' ? <Wallet size={14} /> : <CreditCard size={14} />}
                    <span>{m.name}</span>
                    {selected && <Check size={13} color="var(--fb-accent, #7c3aed)" />}
                  </button>
                );
              })}
            </div>

            {activeChoice?.type === 'manual' && (activeChoice.account || activeChoice.instructions) && (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: isDark ? 'rgba(30, 41, 59, 0.7)' : '#f8fafc',
                  border: `1px solid ${surfaceBorder}`,
                  fontSize: 12,
                  color: mutedColor,
                }}
              >
                {activeChoice.account && (
                  <div>
                    <strong style={{ color: headingColor }}>{t('Account')}:</strong>{' '}
                    <span dir="ltr">{activeChoice.account}</span>
                  </div>
                )}
                {activeChoice.instructions && (
                  <div style={{ marginTop: 3 }}>{activeChoice.instructions}</div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 10,
              border: `1px dashed ${surfaceBorder}`,
              fontSize: 12.5,
              color: mutedColor,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              flexWrap: 'wrap',
            }}
          >
            <span>
              {gatewaysLoading
                ? t('Loading configured payment gateways…')
                : editorMode
                  ? t('No active payment gateway enabled yet — enable Stripe, Paymob, or a manual method in Payment Methods.')
                  : fallbackGatewayLabel}
            </span>
            {editorMode && !gatewaysLoading && (
              <a
                href={settingsRoute}
                onClick={e => e.stopPropagation()}
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: 'var(--fb-accent, #7c3aed)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                {t('Configure')} <ExternalLink size={11} />
              </a>
            )}
          </div>
        )}
      </div>

      <button
        type="button"
        className="fb-site-primary"
        onClick={() => onAction(item)}
        style={{ width: '100%', justifyContent: 'center', marginTop: 16 }}
      >
        <Lock size={13} />
        <span>{loc(item.content.button || t('Complete Checkout'))}</span>
        <ArrowRight size={14} />
      </button>

      <div
        style={{
          marginTop: 10,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          fontSize: 11.5,
          color: mutedColor,
        }}
      >
        <ShieldCheck size={13} color="#10b981" />
        <span>
          {displayedMethods.length > 0
            ? `${t('Encrypted checkout')} · ${displayedMethods.map(m => m.name).join(' · ')}`
            : methods.length > 0 && editorMode
              ? t('Gateways found — toggle Enable in Payment Methods to accept live payments')
              : t('256-bit SSL encrypted checkout')}
        </span>
      </div>
    </div>
  );
}

export function BuilderEnhancedInspector({
  activeElement,
  onChange,
  pages = [],
  currentPage,
}: {
  activeElement: BuilderSection;
  onChange: (key: string, value: string) => void;
  pages?: BuilderPage[];
  currentPage?: BuilderPage;
}) {
  useUILanguage();
  const navigate = useNavigate();
  const beforeRef = useRef<HTMLInputElement>(null);
  const afterRef = useRef<HTMLInputElement>(null);
  const slideFileRef = useRef<HTMLInputElement>(null);
  const [uploadSlideIdx, setUploadSlideIdx] = useState<number>(0);

  const {
    scopeLabel,
    settingsRoute,
    methods,
    activeMethods,
    products,
    isMethodReady,
  } = useBuilderPaymentGateways();

  const value = (key: string, fallback = '') => activeElement.content[key] ?? fallback;

  switch (activeElement.type) {
    case 'Popup':
      return (
        <div className="fb-element-settings">
          <label>
            {translateText('Section heading (optional)')}
            <input
              value={value('title')}
              onChange={e => onChange('title', e.target.value)}
              placeholder={translateText('Optional callout above button')}
            />
          </label>
          <label>
            {translateText('Supporting text (optional)')}
            <textarea
              value={value('body')}
              onChange={e => onChange('body', e.target.value)}
              placeholder={translateText('Short description')}
            />
          </label>
          <label>
            {translateText('Trigger button text')}
            <input
              value={value('button', 'Unlock Instant Access')}
              onChange={e => onChange('button', e.target.value)}
            />
          </label>
          <label>
            {translateText('Popup type')}
            <AssetSelect
              label="Popup type"
              value={value('popupSource', 'inline-lead')}
              options={[
                { value: 'inline-lead', label: translateText('Lead Capture Form Popup') },
                { value: 'inline-offer', label: translateText('Special Offer / CTA Modal') },
              ]}
              onChange={next => onChange('popupSource', next)}
            />
          </label>
          <label>
            {translateText('Popup headline')}
            <input
              value={value('popupTitle', 'Get Instant Access')}
              onChange={e => onChange('popupTitle', e.target.value)}
            />
          </label>
          <label>
            {translateText('Popup message')}
            <textarea
              value={value('popupBody', 'Enter your details below to receive instant access.')}
              onChange={e => onChange('popupBody', e.target.value)}
            />
          </label>
          <label>
            {translateText('Popup button text')}
            <input
              value={value('popupCta', 'Submit & Continue')}
              onChange={e => onChange('popupCta', e.target.value)}
            />
          </label>
        </div>
      );

    case 'Slideshow': {
      const slides = parseArray<SlideshowSlide>(value('slides'), DEFAULT_SLIDESHOW_SLIDES);
      const updateSlide = (idx: number, patch: Partial<SlideshowSlide>) =>
        onChange(
          'slides',
          JSON.stringify(slides.map((s, i) => (i === idx ? { ...s, ...patch } : s))),
        );
      return (
        <div className="fb-element-settings">
          <input
            ref={slideFileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={e => {
              const file = e.target.files?.[0];
              if (file) {
                void readCompactImageDataUrl(file).then(url =>
                  updateSlide(uploadSlideIdx, { image: url }),
                );
              }
              e.currentTarget.value = '';
            }}
          />
          {slides.map((slide, idx) => (
            <article className="fb-manager-card" key={slide.id || idx}>
              <div className="fb-manager-card-head">
                <b>
                  {translateText('Slide ')}
                  {localizeNode(idx + 1)}
                </b>
                {slides.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      onChange('slides', JSON.stringify(slides.filter((_, i) => i !== idx)))
                    }
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
              <label>
                {translateText('Badge / Eyebrow')}
                <input
                  value={slide.badge || ''}
                  onChange={e => updateSlide(idx, { badge: e.target.value })}
                />
              </label>
              <label>
                {translateText('Headline')}
                <input
                  value={slide.title}
                  onChange={e => updateSlide(idx, { title: e.target.value })}
                />
              </label>
              <label>
                {translateText('Description')}
                <textarea
                  value={slide.body}
                  onChange={e => updateSlide(idx, { body: e.target.value })}
                />
              </label>
              <label>
                {translateText('Slide image URL')}
                <input
                  value={slide.image}
                  onChange={e => updateSlide(idx, { image: e.target.value })}
                  placeholder="https://…"
                />
              </label>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="fb-upload-image-button"
                  onClick={() => {
                    setUploadSlideIdx(idx);
                    slideFileRef.current?.click();
                  }}
                >
                  <Upload size={13} /> {translateText('Upload Slide Image')}
                </button>
                <WorkspaceMediaPickerButton
                  accept="image"
                  onSelectUrl={selectedUrl => updateSlide(idx, { image: selectedUrl })}
                />
              </div>
              <label>
                {translateText('CTA button label')}
                <input
                  value={slide.button || ''}
                  onChange={e => updateSlide(idx, { button: e.target.value })}
                />
              </label>
            </article>
          ))}
          <button
            type="button"
            className="fb-add-row-button"
            onClick={() =>
              onChange(
                'slides',
                JSON.stringify([
                  ...slides,
                  {
                    id: `slide-${Date.now()}`,
                    badge: 'NEW SLIDE',
                    title: 'Highlight Your Next Benefit',
                    body: 'Add supporting details for this slide.',
                    image: DEFAULT_SLIDESHOW_SLIDES[0].image,
                    button: 'Learn More',
                  },
                ]),
              )
            }
          >
            <Plus size={13} /> {translateText('Add slide')}
          </button>
          <ButtonActionFields element={activeElement} onChange={onChange} pages={pages} currentPage={currentPage} />
        </div>
      );
    }

    case 'Content List': {
      const items = parseArray<ContentListEntry>(
        value('listItems'),
        DEFAULT_CONTENT_LIST_ITEMS,
      );
      const updateEntry = (idx: number, patch: Partial<ContentListEntry>) =>
        onChange(
          'listItems',
          JSON.stringify(items.map((entry, i) => (i === idx ? { ...entry, ...patch } : entry))),
        );
      return (
        <div className="fb-element-settings">
          <label>
            {translateText('Section title')}
            <input
              value={value('title')}
              onChange={e => onChange('title', e.target.value)}
              placeholder={translateText('What You Get Inside')}
            />
          </label>
          <label>
            {translateText('Supporting text')}
            <textarea
              value={value('body')}
              onChange={e => onChange('body', e.target.value)}
            />
          </label>
          <label>
            {translateText('Layout')}
            <AssetSelect
              label="Content list layout"
              value={value('listLayout', 'Stacked')}
              options={['Stacked', '2 Columns']}
              onChange={next => onChange('listLayout', next)}
            />
          </label>
          {items.map((entry, idx) => (
            <article className="fb-manager-card" key={entry.id || idx}>
              <div className="fb-manager-card-head">
                <b>
                  {translateText('Item ')}
                  {localizeNode(idx + 1)}
                </b>
                {items.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      onChange('listItems', JSON.stringify(items.filter((_, i) => i !== idx)))
                    }
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
              <label>
                {translateText('Badge / Number')}
                <input
                  value={entry.tag || ''}
                  onChange={e => updateEntry(idx, { tag: e.target.value })}
                  placeholder={String(idx + 1).padStart(2, '0')}
                />
              </label>
              <label>
                {translateText('Title')}
                <input
                  value={entry.title}
                  onChange={e => updateEntry(idx, { title: e.target.value })}
                />
              </label>
              <label>
                {translateText('Description')}
                <textarea
                  value={entry.body}
                  onChange={e => updateEntry(idx, { body: e.target.value })}
                />
              </label>
            </article>
          ))}
          <button
            type="button"
            className="fb-add-row-button"
            onClick={() =>
              onChange(
                'listItems',
                JSON.stringify([
                  ...items,
                  {
                    id: `cl-${Date.now()}`,
                    tag: String(items.length + 1).padStart(2, '0'),
                    title: 'New Content Item',
                    body: 'Describe this benefit or milestone.',
                  },
                ]),
              )
            }
          >
            <Plus size={13} /> {translateText('Add content item')}
          </button>
        </div>
      );
    }

    case 'SoundCloud':
      return (
        <div className="fb-element-settings">
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <WorkspaceMediaPickerButton
              accept="audio"
              onSelectItem={rec => {
                onChange('trackUrl', rec.url);
                if (!value('title')) onChange('title', rec.name);
              }}
            />
          </div>
          <label>
            {translateText('Title (optional)')}
            <input
              value={value('title')}
              onChange={e => onChange('title', e.target.value)}
              placeholder={translateText('Listen to Episode')}
            />
          </label>
          <label>
            {translateText('Audio File or SoundCloud URL')}
            <input
              value={value('trackUrl', DEFAULT_SOUNDCLOUD_URL)}
              onChange={e => onChange('trackUrl', e.target.value)}
              placeholder="https://… (.mp3, .wav, .m4a or SoundCloud URL)"
              dir="ltr"
            />
          </label>
          <label className="fb-switch-setting">
            <input
              type="checkbox"
              checked={value('visualPlayer') === 'true'}
              onChange={e => onChange('visualPlayer', String(e.target.checked))}
            />
            {translateText('Large artwork visual player')}
          </label>
          <label className="fb-switch-setting">
            <input
              type="checkbox"
              checked={value('autoPlay') === 'true'}
              onChange={e => onChange('autoPlay', String(e.target.checked))}
            />
            {translateText('Autoplay audio')}
          </label>
          <label>
            {translateText('Player accent color')}
            <input
              type="color"
              value={value('accentColor', '#ff5500')}
              onChange={e => onChange('accentColor', e.target.value)}
            />
          </label>
        </div>
      );

    case 'Image Comparison':
      return (
        <div className="fb-element-settings">
          <input
            ref={beforeRef}
            type="file"
            accept="image/*"
            hidden
            onChange={e => {
              const f = e.target.files?.[0];
              if (f) void readCompactImageDataUrl(f).then(url => onChange('beforeImage', url));
              e.currentTarget.value = '';
            }}
          />
          <input
            ref={afterRef}
            type="file"
            accept="image/*"
            hidden
            onChange={e => {
              const f = e.target.files?.[0];
              if (f) void readCompactImageDataUrl(f).then(url => onChange('afterImage', url));
              e.currentTarget.value = '';
            }}
          />
          <label>
            {translateText('Section title (optional)')}
            <input
              value={value('title')}
              onChange={e => onChange('title', e.target.value)}
              placeholder={translateText('Real Client Transformation')}
            />
          </label>
          <article className="fb-manager-card">
            <b>{translateText('Before Image')}</b>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="fb-upload-image-button"
                onClick={() => beforeRef.current?.click()}
              >
                <Upload size={13} /> {translateText('Upload Before Image')}
              </button>
              <WorkspaceMediaPickerButton
                accept="image"
                onSelectUrl={selectedUrl => onChange('beforeImage', selectedUrl)}
              />
            </div>
            <label>
              {translateText('Before image URL')}
              <input
                value={value('beforeImage', DEFAULT_BEFORE_IMAGE)}
                onChange={e => onChange('beforeImage', e.target.value)}
                dir="ltr"
              />
            </label>
            <label>
              {translateText('Before label')}
              <input
                value={value('beforeLabel', 'Before')}
                onChange={e => onChange('beforeLabel', e.target.value)}
              />
            </label>
          </article>
          <article className="fb-manager-card">
            <b>{translateText('After Image')}</b>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="fb-upload-image-button"
                onClick={() => afterRef.current?.click()}
              >
                <Upload size={13} /> {translateText('Upload After Image')}
              </button>
              <WorkspaceMediaPickerButton
                accept="image"
                onSelectUrl={selectedUrl => onChange('afterImage', selectedUrl)}
              />
            </div>
            <label>
              {translateText('After image URL')}
              <input
                value={value('afterImage', DEFAULT_AFTER_IMAGE)}
                onChange={e => onChange('afterImage', e.target.value)}
                dir="ltr"
              />
            </label>
            <label>
              {translateText('After label')}
              <input
                value={value('afterLabel', 'After')}
                onChange={e => onChange('afterLabel', e.target.value)}
              />
            </label>
          </article>
          <label>
            {translateText('Initial divider position · ')}
            {localizeNode(value('initialSplit', '50'))}%
            <input
              type="range"
              min={10}
              max={90}
              value={value('initialSplit', '50')}
              onChange={e => onChange('initialSplit', e.target.value)}
            />
          </label>
        </div>
      );

    case 'List':
      return (
        <div className="fb-element-settings">
          <label>
            {translateText('Heading (optional)')}
            <input
              value={value('title')}
              onChange={e => onChange('title', e.target.value)}
              placeholder={translateText("What's Included")}
            />
          </label>
          <label>
            {translateText('List style')}
            <AssetSelect
              label="List style"
              value={value('listStyle', 'Checkmarks')}
              options={['Checkmarks', 'Bullets', 'Numbered']}
              onChange={next => onChange('listStyle', next)}
            />
          </label>
          <label>
            {translateText('Marker / icon color')}
            <input
              type="color"
              value={value('iconColor', '#7c3aed')}
              onChange={e => onChange('iconColor', e.target.value)}
            />
          </label>
          <label>
            {translateText('List items (one per line)')}
            <textarea
              rows={5}
              value={value('items', DEFAULT_LIST_ITEMS)}
              onChange={e => onChange('items', e.target.value)}
            />
          </label>
        </div>
      );

    case 'Payment': {
      const gatewayOptions = [
        {
          value: 'auto',
          label:
            activeMethods.length > 0
              ? `${translateText('Auto — All Active Gateways')} (${activeMethods.length})`
              : translateText('Auto — Active Configured Gateways'),
          preserveLabel: true,
        },
        ...methods.map(m => ({
          value: m.id,
          label: `${m.name} (${
            isMethodReady(m)
              ? translateText('Active')
              : !m.enabled
                ? translateText('Disabled')
                : translateText(m.status || 'Not configured')
          })`,
          preserveLabel: true,
        })),
      ];

      return (
        <div className="fb-element-settings">
          {/* Active Payment Gateways Readiness Card */}
          <div className="fb-form-picker-card">
            <div className="fb-form-picker-header">
              <span className="fb-form-picker-title">
                <CreditCard size={13} /> {translateText('Payment Gateways')} · {translateText(scopeLabel)}
              </span>
              <span className="fb-form-picker-count">
                {activeMethods.length} {translateText('active')}
              </span>
            </div>

            <div className="fb-form-picker-body">
              {activeMethods.length > 0 ? (
                <div className="fb-form-connected-badge">
                  <div className="fb-form-connected-info">
                    <CheckCircle2 size={13} />
                    <span className="fb-form-connected-name">
                      {activeMethods.map(m => m.name).join(', ')}
                    </span>
                  </div>
                  <span className="fb-form-connected-pill">{translateText('Ready')}</span>
                </div>
              ) : (
                <div className="fb-form-idle-hint">
                  <span>
                    {translateText('No active gateway enabled yet (Stripe, Paymob, or Manual).')}
                  </span>
                </div>
              )}

              {methods.length > 0 && (
                <div style={{ display: 'grid', gap: 5, marginTop: 4 }}>
                  {methods.map(m => {
                    const ready = isMethodReady(m);
                    return (
                      <div
                        key={m.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          fontSize: 11.5,
                          padding: '5px 8px',
                          borderRadius: 7,
                          background: 'rgba(148, 163, 184, 0.08)',
                        }}
                      >
                        <span style={{ fontWeight: 600 }}>{m.name}</span>
                        <span
                          style={{
                            fontWeight: 700,
                            color: ready ? '#059669' : '#64748b',
                          }}
                        >
                          {ready
                            ? translateText(m.status === 'Connected' ? 'Connected' : 'Active')
                            : !m.enabled
                              ? translateText('Off')
                              : translateText(m.status || 'Setup needed')}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                className="fb-create-form-btn"
                onClick={() => navigate(settingsRoute)}
              >
                <Settings size={13} />
                <span>{translateText('Manage Payment Gateways')}</span>
              </button>
            </div>
          </div>

          {products.length > 0 && (
            <label>
              {translateText('Workspace product')}
              <AssetSelect
                label="Workspace product"
                value={products.some(p => p.id === value('productId')) ? value('productId') : ''}
                options={[
                  { value: '', label: translateText('Custom offer / manual price') },
                  ...products.map(p => ({
                    value: p.id,
                    label: `${p.name} (${p.price})`,
                    preserveLabel: true,
                  })),
                ]}
                onChange={prodId => {
                  const found = products.find(p => p.id === prodId);
                  if (found) {
                    onChange('productId', found.id);
                    onChange('productName', found.name);
                    if (typeof found.price === 'number') onChange('price', String(found.price));
                  } else {
                    onChange('productId', '');
                  }
                }}
              />
            </label>
          )}

          <label>
            {translateText('Offer / Product title')}
            <input
              value={value('productName') || value('productId') || value('title')}
              onChange={e => {
                onChange('productName', e.target.value);
                if (!products.some(p => p.id === value('productId'))) {
                  onChange('productId', e.target.value);
                }
              }}
              placeholder={translateText('e.g. Executive Coaching Program')}
            />
          </label>

          <label>
            {translateText('Checkout gateway')}
            <AssetSelect
              label="Checkout gateway"
              value={
                gatewayOptions.some(o => o.value === value('gateway', 'auto'))
                  ? value('gateway', 'auto')
                  : 'auto'
              }
              options={gatewayOptions}
              onChange={next => onChange('gateway', next)}
            />
          </label>

          <div className="fb-price-config">
            <label>
              {translateText('Price')}
              <input
                type="number"
                min="0"
                step="0.01"
                value={value('price', '49')}
                onChange={e => onChange('price', e.target.value)}
                placeholder="49.00"
              />
            </label>
            <label>
              {translateText('Currency')}
              <AssetSelect
                label="Checkout currency"
                value={value('currency', '$')}
                options={['$', '€', '£', 'EGP', 'SAR', 'AED']}
                onChange={next => onChange('currency', next)}
              />
            </label>
          </div>

          <label>
            {translateText('Supporting description (optional)')}
            <textarea
              rows={2}
              value={value('body')}
              onChange={e => onChange('body', e.target.value)}
              placeholder={translateText('Instant access after payment confirmation.')}
            />
          </label>

          <label>
            {translateText('Checkout button text')}
            <input
              value={value('button', 'Complete Checkout')}
              onChange={e => onChange('button', e.target.value)}
            />
          </label>

          <ButtonActionFields element={activeElement} onChange={onChange} pages={pages} currentPage={currentPage} />
        </div>
      );
    }

    default:
      return (
        <div className="fb-element-settings">
          <Layers size={16} />
        </div>
      );
  }
}
