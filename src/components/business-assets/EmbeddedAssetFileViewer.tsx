import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  LoaderCircle,
  Maximize2,
  Minimize2,
  Palette,
  Share2,
} from 'lucide-react';
import {
  copyTextToClipboardReliable,
  dataUrlToBlob,
  type BrandMediaSubtype,
} from '../../backend/adminBusinessAssets';

export interface AssetViewerDescriptor {
  title: string;
  url?: string;
  storagePath?: string;
  fileFormat?: string;
  sourceFileName?: string;
  fileSizeLabel?: string;
  mediaSubtype?: BrandMediaSubtype;
  paletteColors?: string[];
  headingFont?: string;
  bodyFont?: string;
  altText?: string;
  description?: string;
}

export type AssetViewerKind = 'pdf' | 'image' | 'palette' | 'file' | 'none';

export function detectAssetViewerKind(desc: AssetViewerDescriptor): AssetViewerKind {
  if (desc.mediaSubtype === 'palette') return 'palette';

  const rawUrl = (desc.url || '').trim();
  const fmt = (desc.fileFormat || '').trim().toUpperCase();
  const fileName = (desc.sourceFileName || '').trim();
  const path = (desc.storagePath || '').trim();

  const isPdf =
    fmt === 'PDF' ||
    desc.mediaSubtype === 'guidelines' ||
    /^data:application\/pdf/i.test(rawUrl) ||
    /\.pdf(\?|#|$)/i.test(fileName) ||
    /\.pdf(\?|#|$)/i.test(rawUrl) ||
    /\.pdf$/i.test(path);

  if (isPdf && (rawUrl || path)) return 'pdf';

  const isImg =
    ['SVG', 'PNG', 'JPG', 'JPEG', 'JFIF', 'WEBP', 'GIF', 'AVIF'].includes(fmt) ||
    /^data:image\//i.test(rawUrl) ||
    /\.(png|jpe?g|jfif|webp|svg|gif|avif)(\?|#|$)/i.test(fileName) ||
    /\.(png|jpe?g|jfif|webp|svg|gif|avif)(\?|#|$)/i.test(rawUrl) ||
    /\.(png|jpe?g|jfif|webp|svg|gif|avif)$/i.test(path) ||
    (Boolean(rawUrl) &&
      ['logo', 'cover', 'banner', 'icon', 'marketing'].includes(desc.mediaSubtype || ''));

  if (isImg && rawUrl) return 'image';
  if (rawUrl) return 'file';
  return 'none';
}

function viewerCopy(
  language: string,
  en: string,
  ar: string,
  nl?: string,
  de?: string,
): string {
  const l = (language || 'en').toLowerCase();
  if (l.startsWith('ar')) return ar;
  if (l.startsWith('nl')) return nl || en;
  if (l.startsWith('de')) return de || en;
  return en;
}

export function PreviewLoadingCard({
  language = 'en',
  message,
  error,
}: {
  language?: string;
  message?: string;
  error?: string;
}) {
  const ar = (language || '').toLowerCase().startsWith('ar');

  if (error) {
    return (
      <div className="tp-modern-status-wrap" dir={ar ? 'rtl' : 'ltr'} role="alert">
        <div className="tp-modern-status-card is-error">
          <div className="tp-status-error-orb">
            <AlertCircle size={24} />
          </div>
          <h2>
            {viewerCopy(
              language,
              'Unable to Load Preview',
              'تعذّر فتح المعاينة',
              'Voorbeeld kan niet worden geladen',
              'Vorschau konnte nicht geladen werden',
            )}
          </h2>
          <p>{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="tp-modern-status-wrap" dir={ar ? 'rtl' : 'ltr'} role="status" aria-live="polite">
      <div className="tp-modern-status-card">
        <div className="tp-orbital-spinner" aria-hidden="true">
          <span className="tp-orbital-ring-outer" />
          <span className="tp-orbital-ring-inner" />
          <span className="tp-orbital-core">
            <FileText size={17} />
          </span>
        </div>
        <h2>
          {message ||
            viewerCopy(
              language,
              'Preparing Live Preview…',
              'جارٍ تجهيز المعاينة الحية…',
              'Live voorbeeld voorbereiden…',
              'Live-Vorschau wird vorbereitet…',
            )}
        </h2>
        <p>
          {viewerCopy(
            language,
            'Loading high-resolution document & layout stage',
            'يتم الآن تحميل الملف وتهيئة عرض المستند بأعلى دقة',
            'Document en weergave worden geladen',
            'Dokument und Ansicht werden geladen',
          )}
        </p>
        <div className="tp-shimmer-bars" aria-hidden="true">
          <span style={{ width: '84%' }} />
          <span style={{ width: '64%' }} />
          <span style={{ width: '74%' }} />
        </div>
      </div>
    </div>
  );
}

export interface EmbeddedAssetFileViewerProps extends AssetViewerDescriptor {
  language?: string;
  mode?: 'page' | 'dialog';
  onDownload?: () => void;
  downloading?: boolean;
  onShare?: () => void;
}

export function EmbeddedAssetFileViewer({
  title,
  url,
  storagePath,
  fileFormat,
  sourceFileName,
  fileSizeLabel,
  mediaSubtype,
  paletteColors,
  headingFont,
  bodyFont,
  altText,
  description,
  language = 'en',
  mode = 'page',
  onDownload,
  downloading = false,
  onShare,
}: EmbeddedAssetFileViewerProps) {
  const ar = language.toLowerCase().startsWith('ar');
  const kind = useMemo(
    () =>
      detectAssetViewerKind({
        title,
        url,
        storagePath,
        fileFormat,
        sourceFileName,
        fileSizeLabel,
        mediaSubtype,
        paletteColors,
      }),
    [title, url, storagePath, fileFormat, sourceFileName, fileSizeLabel, mediaSubtype, paletteColors],
  );

  const [blobPdfUrl, setBlobPdfUrl] = useState<string>('');
  const [frameLoaded, setFrameLoaded] = useState(false);
  const [expandedImage, setExpandedImage] = useState(false);
  const [copiedHex, setCopiedHex] = useState<string>('');

  // Convert `data:application/pdf...` to a Blob ObjectURL so browser PDF viewers render multi-page PDFs reliably
  useEffect(() => {
    setFrameLoaded(false);
    const raw = (url || '').trim();
    if (kind !== 'pdf' || !raw.startsWith('data:')) {
      setBlobPdfUrl('');
      return;
    }
    try {
      const blob = dataUrlToBlob(raw);
      const pdfBlob =
        blob.type === 'application/pdf'
          ? blob
          : new Blob([blob], { type: 'application/pdf' });
      const objUrl = URL.createObjectURL(pdfBlob);
      setBlobPdfUrl(objUrl);
      return () => {
        URL.revokeObjectURL(objUrl);
      };
    } catch {
      setBlobPdfUrl('');
    }
  }, [kind, url]);

  // Safety fallback timer so PDF loading overlay never stays stuck if browser extension intercepts iframe load event
  useEffect(() => {
    if (kind !== 'pdf' || frameLoaded) return;
    const timer = window.setTimeout(() => setFrameLoaded(true), 2600);
    return () => window.clearTimeout(timer);
  }, [kind, frameLoaded, url, blobPdfUrl]);

  if (kind === 'none') return null;

  const effectivePdfUrl = blobPdfUrl || (url || '').trim();
  const displayFileName = sourceFileName || title;
  const metaPills = [
    fileFormat || (kind === 'pdf' ? 'PDF' : kind === 'palette' ? 'KIT' : 'FILE'),
    fileSizeLabel,
  ].filter(Boolean);

  if (kind === 'palette') {
    const swatches = paletteColors?.length ? paletteColors : ['#7C3AED', '#4F46E5'];
    return (
      <section className={`tp-file-viewer-card is-${mode}`} dir={ar ? 'rtl' : 'ltr'}>
        <header className="tp-file-viewer-bar">
          <div className="tp-file-viewer-meta">
            <span className="tp-file-viewer-badge is-kit">
              <Palette size={14} />
              <span>KIT</span>
            </span>
            <div className="tp-file-viewer-titles">
              <strong>{displayFileName}</strong>
              <small dir="ltr">{metaPills.join(' · ')}</small>
            </div>
          </div>
          <div className="tp-file-viewer-actions">
            {onShare && (
              <button type="button" className="tp-file-viewer-btn" onClick={onShare}>
                <Share2 size={14} />
                <span>{viewerCopy(language, 'Share', 'مشاركة', 'Delen', 'Teilen')}</span>
              </button>
            )}
            {onDownload && (
              <button
                type="button"
                className="tp-file-viewer-btn is-primary"
                disabled={downloading}
                onClick={onDownload}
              >
                {downloading ? <LoaderCircle size={14} className="animate-spin" /> : <Download size={14} />}
                <span>
                  {viewerCopy(language, 'Download CSS Tokens', 'تحميل ملف الألوان (.css)', 'Download CSS', 'CSS herunterladen')}
                </span>
              </button>
            )}
          </div>
        </header>

        <div className="tp-palette-viewer-stage">
          <div className="tp-palette-swatches-grid">
            {swatches.map((hex, i) => (
              <button
                key={`${hex}-${i}`}
                type="button"
                className="tp-palette-swatch-card"
                onClick={() => {
                  void copyTextToClipboardReliable(hex);
                  setCopiedHex(hex);
                  window.setTimeout(() => setCopiedHex(''), 1500);
                }}
              >
                <span className="tp-palette-swatch-color" style={{ background: hex }} />
                <span className="tp-palette-swatch-label" dir="ltr">
                  <b>{hex}</b>
                  {copiedHex === hex ? <Check size={13} color="#10b981" /> : <Copy size={12} />}
                </span>
              </button>
            ))}
          </div>

          {(headingFont || bodyFont || description) && (
            <div className="tp-palette-typography-box">
              {(headingFont || bodyFont) && (
                <div className="tp-palette-fonts-pair">
                  <div>
                    <small>{viewerCopy(language, 'Heading Font', 'خط العناوين')}</small>
                    <strong>{headingFont || 'Cairo'}</strong>
                  </div>
                  <div>
                    <small>{viewerCopy(language, 'Body Font', 'خط النصوص')}</small>
                    <strong>{bodyFont || 'Inter'}</strong>
                  </div>
                </div>
              )}
              {description && <p>{description}</p>}
            </div>
          )}
        </div>
      </section>
    );
  }

  if (kind === 'pdf' && effectivePdfUrl) {
    const iframeSrc = effectivePdfUrl.includes('#')
      ? effectivePdfUrl
      : `${effectivePdfUrl}#toolbar=1&navpanes=0&view=FitH`;

    return (
      <section className={`tp-file-viewer-card is-pdf is-${mode}`} dir={ar ? 'rtl' : 'ltr'}>
        <header className="tp-file-viewer-bar">
          <div className="tp-file-viewer-meta">
            <span className="tp-file-viewer-badge is-pdf">
              <FileText size={14} />
              <span>PDF</span>
            </span>
            <div className="tp-file-viewer-titles">
              <strong title={displayFileName}>{displayFileName}</strong>
              {metaPills.length > 0 && <small dir="ltr">{metaPills.join(' · ')}</small>}
            </div>
          </div>

          <div className="tp-file-viewer-actions">
            {onShare && (
              <button type="button" className="tp-file-viewer-btn" onClick={onShare}>
                <Share2 size={14} />
                <span>{viewerCopy(language, 'Share', 'مشاركة', 'Delen', 'Teilen')}</span>
              </button>
            )}
            {onDownload && (
              <button
                type="button"
                className="tp-file-viewer-btn"
                disabled={downloading}
                onClick={onDownload}
              >
                {downloading ? <LoaderCircle size={14} className="animate-spin" /> : <Download size={14} />}
                <span>{viewerCopy(language, 'Download', 'تحميل', 'Downloaden', 'Herunterladen')}</span>
              </button>
            )}
            <a
              href={effectivePdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="tp-file-viewer-btn is-primary"
            >
              <ExternalLink size={14} />
              <span>
                {viewerCopy(
                  language,
                  'Open Full PDF',
                  'فتح الملف في تبويب مستقل',
                  'PDF openen',
                  'PDF öffnen',
                )}
              </span>
            </a>
          </div>
        </header>

        <div className={`tp-pdf-frame-stage is-${mode}`}>
          {!frameLoaded && (
            <div className="tp-pdf-loading-overlay" role="status">
              <div className="tp-orbital-spinner is-sm" aria-hidden="true">
                <span className="tp-orbital-ring-outer" />
                <span className="tp-orbital-ring-inner" />
                <span className="tp-orbital-core">
                  <FileText size={15} />
                </span>
              </div>
              <span>
                {viewerCopy(
                  language,
                  'Rendering PDF pages…',
                  'جارٍ عرض صفحات ملف PDF…',
                  'PDF-pagina’s laden…',
                  'PDF-Seiten werden geladen…',
                )}
              </span>
            </div>
          )}
          <iframe
            key={effectivePdfUrl}
            src={iframeSrc}
            title={displayFileName}
            className="tp-pdf-iframe"
            onLoad={() => setFrameLoaded(true)}
          />
        </div>
      </section>
    );
  }

  if (kind === 'image' && url) {
    return (
      <section className={`tp-file-viewer-card is-image is-${mode}`} dir={ar ? 'rtl' : 'ltr'}>
        <header className="tp-file-viewer-bar">
          <div className="tp-file-viewer-meta">
            <span className="tp-file-viewer-badge is-img">
              <ImageIcon size={14} />
              <span>{fileFormat || 'IMG'}</span>
            </span>
            <div className="tp-file-viewer-titles">
              <strong title={displayFileName}>{displayFileName}</strong>
              {metaPills.length > 0 && <small dir="ltr">{metaPills.join(' · ')}</small>}
            </div>
          </div>

          <div className="tp-file-viewer-actions">
            <button
              type="button"
              className="tp-file-viewer-btn"
              onClick={() => setExpandedImage(v => !v)}
              title={viewerCopy(language, 'Toggle Fit / Actual Size', 'تبديل حجم العرض')}
            >
              {expandedImage ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              <span>
                {expandedImage
                  ? viewerCopy(language, 'Fit Stage', 'احتواء العرض')
                  : viewerCopy(language, '100% Zoom', 'تكبير 100%')}
              </span>
            </button>
            {onShare && (
              <button type="button" className="tp-file-viewer-btn" onClick={onShare}>
                <Share2 size={14} />
                <span>{viewerCopy(language, 'Share', 'مشاركة', 'Delen', 'Teilen')}</span>
              </button>
            )}
            {onDownload && (
              <button
                type="button"
                className="tp-file-viewer-btn is-primary"
                disabled={downloading}
                onClick={onDownload}
              >
                {downloading ? <LoaderCircle size={14} className="animate-spin" /> : <Download size={14} />}
                <span>{viewerCopy(language, 'Download', 'تحميل', 'Downloaden', 'Herunterladen')}</span>
              </button>
            )}
          </div>
        </header>

        <div className={`tp-image-viewer-stage ${expandedImage ? 'is-zoomed' : ''} is-${mode}`}>
          <img
            src={url}
            alt={altText || displayFileName}
            className="tp-image-viewer-img"
          />
        </div>

        {(altText || description) && (
          <footer className="tp-file-viewer-caption">
            {description && <p>{description}</p>}
            {altText && (
              <small>
                <strong>Alt:</strong> {altText}
              </small>
            )}
          </footer>
        )}
      </section>
    );
  }

  return (
    <section className={`tp-file-viewer-card is-${mode}`} dir={ar ? 'rtl' : 'ltr'}>
      <header className="tp-file-viewer-bar">
        <div className="tp-file-viewer-meta">
          <span className="tp-file-viewer-badge">
            <FileText size={14} />
            <span>{fileFormat || 'FILE'}</span>
          </span>
          <div className="tp-file-viewer-titles">
            <strong>{displayFileName}</strong>
            {metaPills.length > 0 && <small dir="ltr">{metaPills.join(' · ')}</small>}
          </div>
        </div>
        <div className="tp-file-viewer-actions">
          {onDownload && (
            <button
              type="button"
              className="tp-file-viewer-btn"
              disabled={downloading}
              onClick={onDownload}
            >
              {downloading ? <LoaderCircle size={14} className="animate-spin" /> : <Download size={14} />}
              <span>{viewerCopy(language, 'Download', 'تحميل', 'Downloaden', 'Herunterladen')}</span>
            </button>
          )}
          {url && /^https?:\/\//i.test(url) && (
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="tp-file-viewer-btn is-primary"
            >
              <ExternalLink size={14} />
              <span>{viewerCopy(language, 'Open File', 'فتح الملف الأصلي')}</span>
            </a>
          )}
        </div>
      </header>
    </section>
  );
}
