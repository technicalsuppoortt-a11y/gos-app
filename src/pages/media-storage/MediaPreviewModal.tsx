import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSelector } from 'react-redux';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Archive,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Film,
  Image as ImageIcon,
  LoaderCircle,
  Maximize2,
  Minimize2,
  Music2,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { RootState } from '../../store';
import {
  downloadWorkspaceMediaItem,
  formatMediaBytes,
  formatMediaTimestamp,
  resolveMediaBlobForPreview,
  type WorkspaceMediaItem,
} from '../../backend/mediaStorage';
import { copyTextToClipboardReliable, dataUrlToBlob } from '../../backend/adminBusinessAssets';
import { showToast } from '../../utils/toast';
import { useMediaText } from './mediaStorageI18n';

interface ZipEntrySummary {
  name: string;
  sizeBytes: number;
}

function extractYouTubeEmbedUrl(url: string): string | null {
  const m = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/,
  );
  return m ? `https://www.youtube-nocookie.com/embed/${m[1]}?autoplay=1&rel=0` : null;
}

function extractVimeoEmbedUrl(url: string): string | null {
  const m = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  return m ? `https://player.vimeo.com/video/${m[1]}?autoplay=1` : null;
}

function parseCsvRows(raw: string): string[][] {
  const lines = raw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter(line => line.trim().length > 0)
    .slice(0, 120);
  return lines.map(line => {
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  });
}

function parseZipDirectoryEntries(buffer: ArrayBuffer): ZipEntrySummary[] {
  const view = new DataView(buffer);
  const entries: ZipEntrySummary[] = [];
  const decoder = new TextDecoder('utf-8');
  let offset = 0;
  // Parse local file headers (0x04034b50) up to 150 entries
  while (offset + 30 <= view.byteLength && entries.length < 150) {
    const sig = view.getUint32(offset, true);
    if (sig !== 0x04034b50) break;
    const compSize = view.getUint32(offset + 18, true);
    const uncompSize = view.getUint32(offset + 22, true);
    const nameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);
    if (offset + 30 + nameLen > view.byteLength) break;
    const nameBytes = new Uint8Array(buffer, offset + 30, nameLen);
    const fileName = decoder.decode(nameBytes);
    if (fileName && !fileName.endsWith('/')) {
      entries.push({ name: fileName, sizeBytes: uncompSize || compSize });
    }
    if (compSize === 0xffffffff || offset + 30 + nameLen + extraLen + compSize <= offset) {
      break;
    }
    offset += 30 + nameLen + extraLen + compSize;
  }
  return entries;
}

export function MediaPreviewModal({
  item,
  onClose,
  onSelectInsert,
  insertLabel,
}: {
  item: WorkspaceMediaItem | null;
  onClose: () => void;
  onSelectInsert?: (item: WorkspaceMediaItem) => void;
  insertLabel?: string;
}) {
  const { dir, locale, tr } = useMediaText();
  const isDark = useSelector((s: RootState) => s.ui.theme === 'dark');

  const [ready, setReady] = useState(false);
  const [resolvedBlobUrl, setResolvedBlobUrl] = useState<string>('');
  const [textContent, setTextContent] = useState<string | null>(null);
  const [zipEntries, setZipEntries] = useState<ZipEntrySummary[] | null>(null);
  const [docViewerEngine, setDocViewerEngine] = useState<'office' | 'google'>('office');
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [fitImage, setFitImage] = useState<boolean>(true);
  const [rotation, setRotation] = useState<number>(0);
  const [downloading, setDownloading] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, onClose]);

  const fmt = (item?.fileFormat || '').toUpperCase();
  const isPdf = fmt === 'PDF' || /\.pdf(\?|#|$)/i.test(item?.url || '');
  const isTextLike = ['TXT', 'CSV', 'JSON', 'MD', 'XML', 'HTML'].includes(fmt);
  const isOfficeDoc = ['DOCX', 'DOC', 'XLSX', 'XLS', 'PPTX', 'PPT'].includes(fmt);
  const isZipArchive = fmt === 'ZIP';

  useEffect(() => {
    if (!item) return;
    let cancelled = false;
    let createdObjUrl = '';

    setReady(false);
    setResolvedBlobUrl('');
    setTextContent(null);
    setZipEntries(null);
    setZoomPct(100);
    setFitImage(true);
    setRotation(0);

    const hydratePreview = async () => {
      const rawUrl = (item.url || '').trim();

      // Convert data:application/pdf to Blob ObjectURL so browser PDF engines render multi-page controls
      if (isPdf && rawUrl.startsWith('data:')) {
        try {
          const blob = dataUrlToBlob(rawUrl);
          const pdfBlob =
            blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' });
          createdObjUrl = URL.createObjectURL(pdfBlob);
          if (!cancelled) setResolvedBlobUrl(createdObjUrl);
          return;
        } catch {
          /* continue */
        }
      }

      // Read text/CSV/JSON or ZIP contents or Demo Storage blobs directly
      if (
        isTextLike ||
        isZipArchive ||
        rawUrl.includes('/product-access?token=demo') ||
        (isPdf && item.storagePath)
      ) {
        const blob = await resolveMediaBlobForPreview(item);
        if (cancelled) return;
        if (blob) {
          if (isTextLike) {
            const txt = await blob.text().catch(() => '');
            if (!cancelled) {
              setTextContent(txt.slice(0, 120_000));
              setReady(true);
            }
            return;
          }
          if (isZipArchive) {
            const buf = await blob.arrayBuffer().catch(() => null);
            if (!cancelled && buf) {
              setZipEntries(parseZipDirectoryEntries(buf));
              setReady(true);
            }
            return;
          }
          if (isPdf || rawUrl.includes('/product-access?token=demo')) {
            const typed = isPdf && blob.type !== 'application/pdf'
              ? new Blob([blob], { type: 'application/pdf' })
              : blob;
            createdObjUrl = URL.createObjectURL(typed);
            if (!cancelled) {
              setResolvedBlobUrl(createdObjUrl);
            }
          }
        } else if (isTextLike || isZipArchive) {
          if (!cancelled) setReady(true);
        }
      }
    };

    void hydratePreview();

    // Safety fallback timer so loading indicator never hangs if browser extension blocks iframe/media load events
    const fallbackTimer = window.setTimeout(() => {
      if (!cancelled) setReady(true);
    }, 2400);

    return () => {
      cancelled = true;
      window.clearTimeout(fallbackTimer);
      if (createdObjUrl) URL.revokeObjectURL(createdObjUrl);
    };
  }, [item, isPdf, isTextLike, isZipArchive]);

  const effectiveUrl = resolvedBlobUrl || item?.url || '';

  const youtubeEmbed = useMemo(
    () => (item?.mediaType === 'video' ? extractYouTubeEmbedUrl(item.url || '') : null),
    [item],
  );
  const vimeoEmbed = useMemo(
    () => (item?.mediaType === 'video' ? extractVimeoEmbedUrl(item.url || '') : null),
    [item],
  );
  const isSoundCloud = useMemo(
    () => item?.mediaType === 'audio' && /soundcloud\.com/i.test(item.url || ''),
    [item],
  );

  if (!item || typeof document === 'undefined') return null;

  const isPublicHttps =
    /^https:\/\//i.test(item.url || '') &&
    !/^https:\/\/(localhost|127\.0\.0\.1)/i.test(item.url || '');

  const officeEmbedUrl = isPublicHttps
    ? docViewerEngine === 'office'
      ? `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(item.url)}`
      : `https://docs.google.com/gview?url=${encodeURIComponent(item.url)}&embedded=true`
    : '';

  const handleCopyLink = async () => {
    if (!item.url) return;
    await copyTextToClipboardReliable(item.url);
    setCopied(true);
    showToast.success(tr('Media link copied', 'تم نسخ رابط الوسائط', 'Medialink gekopieerd', 'Medienlink kopiert'));
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await downloadWorkspaceMediaItem(item);
      showToast.success(tr('Download started', 'بدأ التحميل', 'Download gestart', 'Download gestartet'));
    } catch {
      showToast.error(tr('Could not download file', 'تعذّر تحميل الملف', 'Download mislukt', 'Download fehlgeschlagen'));
    } finally {
      setDownloading(false);
    }
  };

  const renderPreviewContent = () => {
    // 1. IMAGE PREVIEW
    if (item.mediaType === 'image') {
      return (
        <div
          className="ms-preview-stage"
          style={{
            backgroundImage:
              'linear-gradient(45deg, rgba(255,255,255,0.03) 25%, transparent 25%), linear-gradient(-45deg, rgba(255,255,255,0.03) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(255,255,255,0.03) 75%), linear-gradient(-45deg, transparent 75%, rgba(255,255,255,0.03) 75%)',
            backgroundSize: '20px 20px',
            backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
            padding: 18,
          }}
        >
          {!ready && (
            <div className="ms-preview-loader" role="status">
              <LoaderCircle size={28} className="animate-spin" color="#a78bfa" />
              <span>{tr('Loading full-resolution image…', 'جارٍ تحميل الصورة بدقة كاملة…', 'Afbeelding laden…', 'Bild wird geladen…')}</span>
            </div>
          )}
          <img
            src={effectiveUrl}
            alt={item.altText || item.name}
            onLoad={() => setReady(true)}
            onError={() => setReady(true)}
            style={{
              maxWidth: fitImage ? '100%' : 'none',
              maxHeight: fitImage ? '62vh' : 'none',
              width: fitImage ? 'auto' : `${zoomPct}%`,
              objectFit: 'contain',
              borderRadius: 10,
              transform: rotation ? `rotate(${rotation}deg)` : undefined,
              transition: 'transform 0.2s ease',
              boxShadow: '0 18px 44px rgba(0, 0, 0, 0.45)',
            }}
          />
        </div>
      );
    }

    // 2. VIDEO PREVIEW
    if (item.mediaType === 'video') {
      if (youtubeEmbed || vimeoEmbed) {
        return (
          <div className="ms-preview-stage">
            {!ready && (
              <div className="ms-preview-loader" role="status">
                <LoaderCircle size={28} className="animate-spin" color="#38bdf8" />
                <span>{tr('Initializing video player…', 'جارٍ تشغيل مشغل الفيديو…', 'Videospeler laden…', 'Videoplayer wird geladen…')}</span>
              </div>
            )}
            <iframe
              src={youtubeEmbed || vimeoEmbed || ''}
              title={item.name}
              allow="autoplay; fullscreen; picture-in-picture"
              allowFullScreen
              onLoad={() => setReady(true)}
              style={{ width: '100%', height: '62vh', border: 0 }}
            />
          </div>
        );
      }

      return (
        <div className="ms-preview-stage" style={{ padding: 16 }}>
          {!ready && (
            <div className="ms-preview-loader" role="status">
              <LoaderCircle size={28} className="animate-spin" color="#38bdf8" />
              <span>{tr('Buffering video stream…', 'جارٍ تجهيز مشغل الفيديو…', 'Video laden…', 'Video wird geladen…')}</span>
            </div>
          )}
          <video
            key={effectiveUrl}
            src={effectiveUrl}
            controls
            autoPlay
            playsInline
            onLoadedData={() => setReady(true)}
            onCanPlay={() => setReady(true)}
            onError={() => setReady(true)}
            style={{
              maxWidth: '100%',
              maxHeight: '62vh',
              borderRadius: 12,
              background: '#000000',
              boxShadow: '0 20px 50px rgba(0, 0, 0, 0.6)',
            }}
          />
        </div>
      );
    }

    // 3. AUDIO PREVIEW
    if (item.mediaType === 'audio') {
      if (isSoundCloud) {
        const scSrc = `https://w.soundcloud.com/player/?url=${encodeURIComponent(item.url)}&color=%237c3aed&auto_play=true&visual=true`;
        return (
          <div className="ms-preview-stage" style={{ padding: 24 }}>
            <iframe
              title={item.name}
              src={scSrc}
              width="100%"
              height="320"
              allow="autoplay"
              onLoad={() => setReady(true)}
              style={{ border: 0, borderRadius: 14, maxWidth: 680 }}
            />
          </div>
        );
      }

      return (
        <div className="ms-preview-stage" style={{ padding: 28 }}>
          <div className="ms-preview-audio-card">
            <div
              style={{
                width: 72,
                height: 72,
                borderRadius: 20,
                background: 'linear-gradient(135deg, #7c3aed 0%, #ec4899 100%)',
                display: 'grid',
                placeItems: 'center',
                boxShadow: '0 14px 30px -6px rgba(124, 58, 237, 0.55)',
              }}
            >
              <Music2 size={32} color="#ffffff" />
            </div>
            <div>
              <strong style={{ display: 'block', fontSize: 16, fontWeight: 800 }}>
                {item.name}
              </strong>
              <small style={{ color: '#94a3b8', fontSize: 12 }}>
                {[item.fileFormat, item.duration, item.fileSizeLabel].filter(Boolean).join(' · ')}
              </small>
            </div>
            <audio
              key={effectiveUrl}
              src={effectiveUrl}
              controls
              autoPlay
              onCanPlay={() => setReady(true)}
              onLoadedMetadata={() => setReady(true)}
              onError={() => setReady(true)}
              style={{ width: '100%', marginTop: 4 }}
            />
          </div>
        </div>
      );
    }

    // 4. PDF DOCUMENT PREVIEW
    if (isPdf && effectiveUrl) {
      const pdfSrc = effectiveUrl.includes('#')
        ? effectiveUrl
        : `${effectiveUrl}#toolbar=1&navpanes=0&view=FitH`;
      return (
        <div className="ms-preview-stage is-doc-stage">
          {!ready && (
            <div className="ms-preview-loader" role="status">
              <LoaderCircle size={28} className="animate-spin" color="#f87171" />
              <span>{tr('Rendering PDF document pages…', 'جارٍ عرض صفحات مستند PDF…', 'PDF-document laden…', 'PDF-Dokument wird geladen…')}</span>
            </div>
          )}
          <iframe
            key={pdfSrc}
            src={pdfSrc}
            title={item.name}
            onLoad={() => setReady(true)}
            style={{ width: '100%', height: '64vh', border: 0, background: '#ffffff' }}
          />
        </div>
      );
    }

    // 5. CSV / SPREADSHEET TABLE PREVIEW
    if (fmt === 'CSV' && textContent !== null) {
      const rows = parseCsvRows(textContent);
      const headers = rows[0] || [];
      const bodyRows = rows.slice(1);
      return (
        <div className="ms-preview-stage is-doc-stage" style={{ padding: 14 }}>
          <div
            style={{
              width: '100%',
              maxHeight: '60vh',
              overflow: 'auto',
              borderRadius: 11,
              border: '1px solid var(--ms-border)',
              background: 'var(--ms-surface)',
            }}
          >
            {headers.length > 0 ? (
              <table className="ms-csv-preview-table">
                <thead>
                  <tr>
                    {headers.map((h, idx) => (
                      <th key={idx}>{h || `#${idx + 1}`}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {bodyRows.map((r, rIdx) => (
                    <tr key={rIdx}>
                      {headers.map((_, cIdx) => (
                        <td key={cIdx}>{r[cIdx] ?? ''}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <pre style={{ padding: 16, margin: 0, fontSize: 12 }}>{textContent || '—'}</pre>
            )}
          </div>
        </div>
      );
    }

    // 6. TXT / JSON / MD / CODE PREVIEW
    if (isTextLike && textContent !== null) {
      let formatted = textContent;
      if (fmt === 'JSON') {
        try {
          formatted = JSON.stringify(JSON.parse(textContent), null, 2);
        } catch {
          /* raw */
        }
      }
      return (
        <div className="ms-preview-stage is-doc-stage" style={{ padding: 14 }}>
          <pre
            dir="auto"
            style={{
              width: '100%',
              maxHeight: '60vh',
              overflow: 'auto',
              margin: 0,
              padding: 16,
              borderRadius: 12,
              background: 'var(--ms-surface)',
              color: 'var(--ms-text)',
              border: '1px solid var(--ms-border)',
              fontSize: 12.5,
              lineHeight: 1.6,
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-word',
            }}
          >
            {formatted || tr('(Empty file)', '(ملف فارغ)')}
          </pre>
        </div>
      );
    }

    // 7. OFFICE DOCUMENTS (DOCX / XLSX / PPTX) EMBEDDED VIEWER
    if (isOfficeDoc && officeEmbedUrl) {
      return (
        <div className="ms-preview-stage is-doc-stage" style={{ flexDirection: 'column' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              padding: '7px 14px',
              background: 'var(--ms-surface)',
              borderBottom: '1px solid var(--ms-border)',
              fontSize: 11.5,
            }}
          >
            <span style={{ color: 'var(--ms-text-muted)', fontWeight: 600 }}>
              {tr('Embedded Document Viewer', 'عارض المستندات المدمج', 'Ingesloten documentviewer', 'Eingebettete Dokumentvorschau')}
            </span>
            <div style={{ display: 'inline-flex', gap: 5 }}>
              <button
                type="button"
                className="ms-btn"
                style={{
                  height: 26,
                  padding: '0 9px',
                  fontSize: 11,
                  borderColor: docViewerEngine === 'office' ? 'var(--ms-accent)' : undefined,
                  color: docViewerEngine === 'office' ? 'var(--ms-accent)' : undefined,
                }}
                onClick={() => {
                  setReady(false);
                  setDocViewerEngine('office');
                }}
              >
                Office Viewer
              </button>
              <button
                type="button"
                className="ms-btn"
                style={{
                  height: 26,
                  padding: '0 9px',
                  fontSize: 11,
                  borderColor: docViewerEngine === 'google' ? 'var(--ms-accent)' : undefined,
                  color: docViewerEngine === 'google' ? 'var(--ms-accent)' : undefined,
                }}
                onClick={() => {
                  setReady(false);
                  setDocViewerEngine('google');
                }}
              >
                Docs Viewer
              </button>
            </div>
          </div>
          <div style={{ position: 'relative', flex: 1, minHeight: '56vh' }}>
            {!ready && (
              <div className="ms-preview-loader" role="status">
                <LoaderCircle size={26} className="animate-spin" color="#60a5fa" />
                <span>{tr('Rendering document pages…', 'جارٍ عرض صفحات المستند…')}</span>
              </div>
            )}
            <iframe
              key={officeEmbedUrl}
              src={officeEmbedUrl}
              title={item.name}
              onLoad={() => setReady(true)}
              style={{ width: '100%', height: '58vh', border: 0, background: '#ffffff' }}
            />
          </div>
        </div>
      );
    }

    // 8. ZIP ARCHIVE CONTENTS INSPECTOR
    if (isZipArchive && zipEntries && zipEntries.length > 0) {
      return (
        <div className="ms-preview-stage is-doc-stage" style={{ padding: 16 }}>
          <div
            style={{
              width: '100%',
              maxHeight: '58vh',
              overflow: 'auto',
              borderRadius: 12,
              border: '1px solid var(--ms-border)',
              background: 'var(--ms-surface)',
            }}
          >
            <div
              style={{
                padding: '10px 14px',
                borderBottom: '1px solid var(--ms-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontWeight: 700,
                fontSize: 12.5,
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <Archive size={15} color="#d97706" />
                {tr('Archive Contents', 'محتويات الملف المضغوط (ZIP)', 'Archiefinhoud', 'Archivinhalt')}
              </span>
              <span style={{ color: 'var(--ms-text-muted)', fontSize: 11.5 }}>
                {zipEntries.length} {tr('files inside', 'ملفات بالداخل', 'bestanden', 'Dateien')}
              </span>
            </div>
            <table className="ms-csv-preview-table">
              <thead>
                <tr>
                  <th>{tr('File Path', 'مسار الملف', 'Bestandspad', 'Dateipfad')}</th>
                  <th style={{ width: 110 }}>{tr('Size', 'الحجم', 'Grootte', 'Größe')}</th>
                </tr>
              </thead>
              <tbody>
                {zipEntries.map((entry, idx) => (
                  <tr key={idx}>
                    <td dir="ltr" style={{ fontFamily: 'ui-monospace, monospace' }}>
                      {entry.name}
                    </td>
                    <td dir="ltr">{formatMediaBytes(entry.sizeBytes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    // 9. GENERAL DOCUMENT / BINARY INTERACTIVE STAGE (e.g., local Office file or custom package)
    const DocIcon = ['XLSX', 'XLS', 'CSV'].includes(fmt)
      ? FileSpreadsheet
      : isZipArchive
        ? Archive
        : FileText;

    return (
      <div className="ms-preview-stage" style={{ padding: 28 }}>
        <div className="ms-preview-audio-card" style={{ maxWidth: 520 }}>
          <div
            style={{
              width: 68,
              height: 68,
              borderRadius: 18,
              background: 'rgba(124, 58, 237, 0.2)',
              color: '#c4b5fd',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <DocIcon size={32} />
          </div>
          <div>
            <strong style={{ display: 'block', fontSize: 16, fontWeight: 800 }}>
              {item.sourceFileName || item.name}
            </strong>
            <small style={{ color: '#94a3b8', fontSize: 12.5 }}>
              {[item.fileFormat, item.fileSizeLabel, formatMediaTimestamp(item.createdAt, locale)]
                .filter(Boolean)
                .join(' · ')}
            </small>
          </div>
          {item.description && (
            <p style={{ margin: 0, fontSize: 13, color: '#cbd5e1', lineHeight: 1.5 }}>
              {item.description}
            </p>
          )}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
            <button
              type="button"
              className="ms-btn is-primary"
              onClick={() => void handleDownload()}
              disabled={downloading}
            >
              {downloading ? <LoaderCircle size={14} className="animate-spin" /> : <Download size={14} />}
              <span>{tr('Download File', 'تحميل الملف', 'Bestand downloaden', 'Datei herunterladen')}</span>
            </button>
            {effectiveUrl && (
              <a
                href={effectiveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ms-btn"
                style={{ textDecoration: 'none' }}
              >
                <ExternalLink size={14} />
                <span>{tr('Open in New Tab', 'فتح في تبويب جديد', 'Openen in nieuw tabblad', 'In neuem Tab öffnen')}</span>
              </a>
            )}
          </div>
        </div>
      </div>
    );
  };

  const TypeBadgeIcon =
    item.mediaType === 'image'
      ? ImageIcon
      : item.mediaType === 'video'
        ? Film
        : item.mediaType === 'audio'
          ? Music2
          : FileText;

  return createPortal(
    <AnimatePresence>
      <div
        className="ms-modal-backdrop"
        dir={dir}
        onMouseDown={e => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 10 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          role="dialog"
          aria-modal="true"
          aria-label={item.name}
          className={`ms-modal-card is-lg${isDark ? ' is-dark' : ''}`}
          onMouseDown={e => e.stopPropagation()}
        >
          <header className="ms-modal-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <span
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  background: 'var(--ms-accent-soft)',
                  color: 'var(--ms-accent)',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                }}
              >
                <TypeBadgeIcon size={17} />
              </span>
              <div style={{ minWidth: 0 }}>
                <strong
                  style={{
                    display: 'block',
                    fontSize: 14.5,
                    fontWeight: 800,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {item.name}
                </strong>
                <small style={{ color: 'var(--ms-text-muted)', fontSize: 11.5 }} dir="ltr">
                  {[
                    item.fileFormat,
                    item.fileSizeLabel,
                    item.dimensions,
                    item.duration,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              {item.mediaType === 'image' && (
                <>
                  <button
                    type="button"
                    className="ms-btn"
                    style={{ height: 30, padding: '0 9px', fontSize: 11.5 }}
                    onClick={() => {
                      setFitImage(v => !v);
                      setZoomPct(100);
                    }}
                    title={tr('Toggle Fit / Actual Size', 'تبديل احتواء العرض / الحجم الفعلي')}
                  >
                    {fitImage ? <Maximize2 size={13} /> : <Minimize2 size={13} />}
                    <span>{fitImage ? '100%' : tr('Fit', 'احتواء')}</span>
                  </button>
                  <button
                    type="button"
                    className="ms-icon-btn"
                    onClick={() => {
                      setFitImage(false);
                      setZoomPct(z => Math.max(40, z - 25));
                    }}
                    title={tr('Zoom out', 'تصغير')}
                  >
                    <ZoomOut size={14} />
                  </button>
                  <button
                    type="button"
                    className="ms-icon-btn"
                    onClick={() => {
                      setFitImage(false);
                      setZoomPct(z => Math.min(250, z + 25));
                    }}
                    title={tr('Zoom in', 'تكبير')}
                  >
                    <ZoomIn size={14} />
                  </button>
                  <button
                    type="button"
                    className="ms-icon-btn"
                    onClick={() => setRotation(r => (r + 90) % 360)}
                    title={tr('Rotate 90°', 'تدوير 90 درجة')}
                  >
                    <RotateCw size={14} />
                  </button>
                </>
              )}

              {item.url && !item.url.startsWith('data:') && (
                <button
                  type="button"
                  className="ms-btn"
                  style={{ height: 30, padding: '0 10px', fontSize: 11.5 }}
                  onClick={() => void handleCopyLink()}
                >
                  {copied ? <Check size={13} color="#10b981" /> : <Copy size={13} />}
                  <span>{tr('Copy URL', 'نسخ الرابط', 'URL kopiëren', 'URL kopieren')}</span>
                </button>
              )}

              <button
                type="button"
                className="ms-btn"
                style={{ height: 30, padding: '0 10px', fontSize: 11.5 }}
                disabled={downloading}
                onClick={() => void handleDownload()}
              >
                {downloading ? (
                  <LoaderCircle size={13} className="animate-spin" />
                ) : (
                  <Download size={13} />
                )}
                <span>{tr('Download', 'تحميل', 'Downloaden', 'Herunterladen')}</span>
              </button>

              {onSelectInsert && item.active && (
                <button
                  type="button"
                  className="ms-btn is-primary"
                  style={{ height: 30, padding: '0 12px', fontSize: 11.5 }}
                  onClick={() => {
                    onSelectInsert(item);
                    onClose();
                  }}
                >
                  <Check size={13} />
                  <span>
                    {insertLabel ||
                      tr('Insert Media', 'إدراج في الأداة', 'Media invoegen', 'Medien einfügen')}
                  </span>
                </button>
              )}

              <button
                type="button"
                className="ms-icon-btn"
                onClick={onClose}
                aria-label={tr('Close preview', 'إغلاق المعاينة', 'Sluiten', 'Schließen')}
              >
                <X size={17} />
              </button>
            </div>
          </header>

          {renderPreviewContent()}

          {(item.altText || item.description || item.tags.length > 0 || item.category) && (
            <footer
              style={{
                padding: '10px 18px',
                borderTop: '1px solid var(--ms-border)',
                background: 'var(--ms-surface-muted)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
                fontSize: 12,
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                {item.description && (
                  <span style={{ color: 'var(--ms-text-secondary)' }}>{item.description}</span>
                )}
                {item.altText && (
                  <small style={{ color: 'var(--ms-text-muted)' }}>
                    <b>Alt:</b> {item.altText}
                  </small>
                )}
              </div>
              <div className="ms-card-tags">
                {item.category && <span className="ms-tag-chip">{item.category}</span>}
                {item.tags.map(tag => (
                  <span key={tag} className="ms-tag-chip">
                    #{tag}
                  </span>
                ))}
              </div>
            </footer>
          )}
        </motion.div>
      </div>
    </AnimatePresence>,
    document.body,
  );
}
