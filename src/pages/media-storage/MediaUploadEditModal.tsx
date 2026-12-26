import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSelector } from 'react-redux';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  Archive,
  Check,
  CheckCircle2,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Film,
  Image as ImageIcon,
  Link2,
  LoaderCircle,
  Music2,
  PauseCircle,
  Pencil,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import type { RootState } from '../../store';
import {
  createWorkspaceMediaFromUrl,
  deleteWorkspaceMediaItem,
  detectMediaFormat,
  detectMediaKind,
  formatMediaBytes,
  formatMediaDuration,
  MAX_MEDIA_UPLOAD_BYTES,
  updateWorkspaceMediaItem,
  uploadWorkspaceMediaFile,
  type WorkspaceMediaItem,
  type WorkspaceMediaKind,
} from '../../backend/mediaStorage';
import { showToast } from '../../utils/toast';
import { useMediaText } from './mediaStorageI18n';
import { MediaSelect } from './MediaSelect';
import { MediaTagInput } from './MediaTagInput';

export const ACCEPTED_ALL_MEDIA_INPUT =
  'image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.ppt,.pptx,.zip,.rar,.json,.md,.svg,.webp,.mp4,.webm,.mov,.mp3,.wav,.ogg,.m4a';

function extractPreSubmitYouTubeEmbed(url: string): string | null {
  const m = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/,
  );
  return m ? `https://www.youtube-nocookie.com/embed/${m[1]}?rel=0` : null;
}

function extractPreSubmitVimeoEmbed(url: string): string | null {
  const m = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  return m ? `https://player.vimeo.com/video/${m[1]}` : null;
}

function isValidHttpUrl(raw: string): boolean {
  const clean = raw.trim();
  if (!/^https?:\/\/\S+/i.test(clean)) return false;
  try {
    const parsed = new URL(clean);
    return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

/* ==========================================================================
   Live Pre-Submit Media Preview Card (Images, Video, Audio, PDF & Files)
   ========================================================================== */
function LivePreSubmitPreview({
  mode,
  files,
  activeFileIndex,
  onSelectFileIndex,
  onRemoveFile,
  externalUrl,
  urlMediaType,
  customTitle,
  category,
  tags,
  active,
  busy,
}: {
  mode: 'file' | 'url';
  files: File[];
  activeFileIndex: number;
  onSelectFileIndex: (idx: number) => void;
  onRemoveFile: (idx: number) => void;
  externalUrl: string;
  urlMediaType: 'auto' | WorkspaceMediaKind;
  customTitle: string;
  category: string;
  tags: string[];
  active: boolean;
  busy: boolean;
}) {
  const { tr } = useMediaText();
  const cardRef = useRef<HTMLDivElement>(null);
  const safeIdx = Math.min(activeFileIndex, Math.max(0, files.length - 1));
  const currentFile = mode === 'file' ? files[safeIdx] || null : null;
  const cleanUrl = mode === 'url' ? externalUrl.trim() : '';
  const hasUrl = mode === 'url' && isValidHttpUrl(cleanUrl);

  const [objectUrl, setObjectUrl] = useState<string>('');
  const [textSnippet, setTextSnippet] = useState<string>('');
  const [probedDimensions, setProbedDimensions] = useState<string>('');
  const [probedDuration, setProbedDuration] = useState<string>('');
  const [mediaLoadError, setMediaLoadError] = useState<boolean>(false);
  const [previewLoading, setPreviewLoading] = useState<boolean>(false);

  useEffect(() => {
    setProbedDimensions('');
    setProbedDuration('');
    setMediaLoadError(false);
    setTextSnippet('');

    if (!currentFile) {
      setObjectUrl('');
      setPreviewLoading(false);
      return;
    }

    const blobUrl = URL.createObjectURL(currentFile);
    setObjectUrl(blobUrl);

    const fmt = detectMediaFormat(currentFile.name, currentFile.type);
    const kind = detectMediaKind(currentFile.name, currentFile.type, fmt);
    const needsVisualLoad = kind === 'image' || kind === 'video' || fmt === 'PDF';
    setPreviewLoading(needsVisualLoad);

    const isTextLike =
      ['TXT', 'CSV', 'JSON', 'MD'].includes(fmt) ||
      (currentFile.type && currentFile.type.startsWith('text/') && fmt !== 'SVG');

    let cancelled = false;
    if (isTextLike) {
      void currentFile
        .slice(0, 2400)
        .text()
        .then(txt => {
          if (!cancelled) setTextSnippet(txt.trim());
        })
        .catch(() => {
          /* ignore */
        });
    }

    // Scroll preview card smoothly into view inside modal body
    const scrollTimer = window.setTimeout(() => {
      cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);

    return () => {
      cancelled = true;
      window.clearTimeout(scrollTimer);
      // Defer revocation slightly so React 18 StrictMode double-effects never revoke an active src mid-paint
      window.setTimeout(() => {
        URL.revokeObjectURL(blobUrl);
      }, 1200);
    };
  }, [currentFile]);

  useEffect(() => {
    setProbedDimensions('');
    setProbedDuration('');
    setMediaLoadError(false);
    if (mode === 'url' && hasUrl) {
      const fmt = detectMediaFormat(cleanUrl);
      const kind = urlMediaType === 'auto' ? detectMediaKind(cleanUrl, undefined, fmt) : urlMediaType;
      const needsLoad =
        kind === 'image' ||
        kind === 'video' ||
        fmt === 'PDF' ||
        ['DOC', 'DOCX', 'XLS', 'XLSX', 'PPT', 'PPTX'].includes(fmt);
      setPreviewLoading(needsLoad);
    } else {
      setPreviewLoading(false);
    }
  }, [mode, hasUrl, cleanUrl, urlMediaType]);

  const previewMeta = useMemo(() => {
    if (mode === 'file' && currentFile) {
      const format = detectMediaFormat(currentFile.name, currentFile.type);
      const kind = detectMediaKind(currentFile.name, currentFile.type, format);
      const defaultTitle = currentFile.name.replace(/\.[^.]+$/, '') || currentFile.name;
      return {
        src: objectUrl,
        format,
        kind,
        displayTitle:
          files.length === 1 && customTitle.trim() ? customTitle.trim() : defaultTitle,
        fileName: currentFile.name,
        sizeLabel: formatMediaBytes(currentFile.size),
      };
    }
    if (mode === 'url' && hasUrl) {
      const format = detectMediaFormat(cleanUrl);
      const kind =
        urlMediaType === 'auto'
          ? detectMediaKind(cleanUrl, undefined, format)
          : urlMediaType;
      let fallbackName = 'External Media';
      try {
        const seg = decodeURIComponent(
          new URL(cleanUrl).pathname.split('/').filter(Boolean).pop() || '',
        );
        if (seg) fallbackName = seg.replace(/\.[^.]+$/, '') || seg;
      } catch {
        /* ignore */
      }
      return {
        src: cleanUrl,
        format,
        kind,
        displayTitle: customTitle.trim() || fallbackName,
        fileName: cleanUrl,
        sizeLabel: tr('External HTTPS', 'رابط خارجي', 'Externe URL', 'Externe URL'),
      };
    }
    return null;
  }, [
    mode,
    currentFile,
    objectUrl,
    files.length,
    customTitle,
    hasUrl,
    cleanUrl,
    urlMediaType,
    tr,
  ]);

  if (!previewMeta) return null;

  const kindLabel =
    previewMeta.kind === 'image'
      ? tr('Image', 'صورة', 'Afbeelding', 'Bild')
      : previewMeta.kind === 'video'
        ? tr('Video', 'فيديو', 'Video', 'Video')
        : previewMeta.kind === 'audio'
          ? tr('Audio', 'صوت', 'Audio', 'Audio')
          : tr('Document / File', 'ملف / مستند', 'Bestand', 'Datei');

  const ytEmbed =
    mode === 'url' && previewMeta.kind === 'video'
      ? extractPreSubmitYouTubeEmbed(previewMeta.src)
      : null;
  const vimeoEmbed =
    mode === 'url' && previewMeta.kind === 'video' && !ytEmbed
      ? extractPreSubmitVimeoEmbed(previewMeta.src)
      : null;
  const isSoundCloud =
    mode === 'url' &&
    previewMeta.kind === 'audio' &&
    /soundcloud\.com/i.test(previewMeta.src);

  const isPdf = previewMeta.format === 'PDF';
  const isOfficeExternal =
    mode === 'url' &&
    ['DOC', 'DOCX', 'XLS', 'XLSX', 'PPT', 'PPTX'].includes(previewMeta.format);
  const isSheet = ['XLS', 'XLSX', 'CSV'].includes(previewMeta.format);
  const isArchive = ['ZIP', 'RAR', '7Z'].includes(previewMeta.format);
  const DocIcon = isSheet ? FileSpreadsheet : isArchive ? Archive : FileText;

  const waitingForLocalBlob = mode === 'file' && Boolean(currentFile) && !previewMeta.src;

  return (
    <div ref={cardRef} className="ms-live-preview-card">
      <div className="ms-live-preview-head">
        <span className="ms-live-preview-badge">
          <Eye size={13} />
          <span>
            {tr(
              'Live Pre-Submit Preview',
              'معاينة حية قبل الرفع والحفظ',
              'Live voorbeeld vóór opslaan',
              'Live-Vorschau vor dem Speichern',
            )}
          </span>
        </span>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          {previewMeta.src && (
            <a
              href={previewMeta.src}
              target="_blank"
              rel="noopener noreferrer"
              className="ms-live-open-link"
              title={tr('Open preview in new tab', 'فتح المعاينة في تبويب جديد', 'Openen in nieuw tabblad', 'In neuem Tab öffnen')}
            >
              <ExternalLink size={11.5} />
              <span>{tr('Open', 'فتح', 'Openen', 'Öffnen')}</span>
            </a>
          )}
          <span className="ms-live-preview-type-pill">
            {previewMeta.kind === 'image' ? (
              <ImageIcon size={11.5} />
            ) : previewMeta.kind === 'video' ? (
              <Film size={11.5} />
            ) : previewMeta.kind === 'audio' ? (
              <Music2 size={11.5} />
            ) : (
              <FileText size={11.5} />
            )}
            <span>{kindLabel}</span>
            <span dir="ltr">· {previewMeta.format}</span>
          </span>
        </div>
      </div>

      {/* Multi-file Switcher Strip when >1 files queued */}
      {mode === 'file' && files.length > 1 && (
        <div className="ms-live-file-tabs" role="tablist">
          {files.map((f, idx) => {
            const isSelected = idx === safeIdx;
            return (
              <div
                key={`${f.name}-${idx}`}
                className={`ms-live-file-tab${isSelected ? ' is-active' : ''}`}
              >
                <button
                  type="button"
                  className="ms-live-file-tab-select"
                  onClick={() => onSelectFileIndex(idx)}
                >
                  <span className="ms-live-file-tab-index">{idx + 1}</span>
                  <span className="ms-live-file-tab-name">{f.name}</span>
                </button>
                <button
                  type="button"
                  className="ms-live-file-tab-remove"
                  disabled={busy}
                  onClick={() => onRemoveFile(idx)}
                  aria-label={`${tr('Remove', 'إزالة')} ${f.name}`}
                >
                  <X size={11} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Rich Media Stage */}
      <div
        className={`ms-live-preview-stage is-${previewMeta.kind}${isPdf || isOfficeExternal ? ' is-pdf-stage' : ''}`}
      >
        {(waitingForLocalBlob || (previewLoading && !mediaLoadError)) && (
          <div className="ms-live-stage-spinner" aria-hidden="true">
            <LoaderCircle size={20} className="animate-spin" />
            <span>{tr('Loading preview…', 'جارٍ تجهيز المعاينة…', 'Voorbeeld laden…', 'Vorschau lädt…')}</span>
          </div>
        )}

        {waitingForLocalBlob ? null : previewMeta.kind === 'image' && previewMeta.src && !mediaLoadError ? (
          <img
            key={previewMeta.src}
            src={previewMeta.src}
            alt={previewMeta.displayTitle}
            className="ms-live-preview-img"
            onLoad={e => {
              setPreviewLoading(false);
              const img = e.currentTarget;
              if (img.naturalWidth && img.naturalHeight) {
                setProbedDimensions(`${img.naturalWidth}×${img.naturalHeight}`);
              }
            }}
            onError={() => {
              setPreviewLoading(false);
              setMediaLoadError(true);
            }}
          />
        ) : previewMeta.kind === 'video' && (ytEmbed || vimeoEmbed) ? (
          <iframe
            key={ytEmbed || vimeoEmbed || ''}
            src={ytEmbed || vimeoEmbed || ''}
            title={previewMeta.displayTitle}
            className="ms-live-preview-iframe"
            allow="accelerometer; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            onLoad={() => setPreviewLoading(false)}
          />
        ) : previewMeta.kind === 'video' && previewMeta.src && !mediaLoadError ? (
          <video
            key={previewMeta.src}
            src={previewMeta.src}
            controls
            playsInline
            preload="metadata"
            className="ms-live-preview-video"
            onLoadedMetadata={e => {
              setPreviewLoading(false);
              const v = e.currentTarget;
              const d = formatMediaDuration(v.duration);
              if (d) setProbedDuration(d);
              if (v.videoWidth && v.videoHeight) {
                setProbedDimensions(`${v.videoWidth}×${v.videoHeight}`);
              }
            }}
            onCanPlay={() => setPreviewLoading(false)}
            onError={() => {
              setPreviewLoading(false);
              setMediaLoadError(true);
            }}
          />
        ) : previewMeta.kind === 'audio' && isSoundCloud ? (
          <iframe
            key={previewMeta.src}
            title={previewMeta.displayTitle}
            src={`https://w.soundcloud.com/player/?url=${encodeURIComponent(previewMeta.src)}&color=%237c3aed&visual=false`}
            className="ms-live-preview-soundcloud"
            allow="autoplay"
            onLoad={() => setPreviewLoading(false)}
          />
        ) : previewMeta.kind === 'audio' && previewMeta.src && !mediaLoadError ? (
          <div className="ms-live-preview-audio-box">
            <div className="ms-live-audio-visual">
              <span className="ms-live-audio-orb">
                <Music2 size={20} />
              </span>
              <div className="ms-live-audio-copy">
                <strong>{previewMeta.displayTitle}</strong>
                <small dir="ltr">
                  {[previewMeta.format, previewMeta.sizeLabel, probedDuration]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </div>
            </div>
            <audio
              key={previewMeta.src}
              src={previewMeta.src}
              controls
              preload="metadata"
              className="ms-live-audio-player"
              onLoadedMetadata={e => {
                setPreviewLoading(false);
                const d = formatMediaDuration(e.currentTarget.duration);
                if (d) setProbedDuration(d);
              }}
              onError={() => {
                setPreviewLoading(false);
                setMediaLoadError(true);
              }}
            />
          </div>
        ) : isPdf && previewMeta.src ? (
          <iframe
            key={previewMeta.src}
            src={`${previewMeta.src}#toolbar=0&navpanes=0`}
            title={previewMeta.displayTitle}
            className="ms-live-preview-pdf"
            onLoad={() => setPreviewLoading(false)}
          />
        ) : isOfficeExternal && previewMeta.src ? (
          <iframe
            key={previewMeta.src}
            src={`https://docs.google.com/gview?url=${encodeURIComponent(previewMeta.src)}&embedded=true`}
            title={previewMeta.displayTitle}
            className="ms-live-preview-pdf"
            onLoad={() => setPreviewLoading(false)}
          />
        ) : textSnippet ? (
          <div className="ms-live-text-snippet">
            <div className="ms-live-text-snippet-head">
              <DocIcon size={14} />
              <span dir="ltr">{previewMeta.fileName}</span>
            </div>
            <pre dir="ltr">{textSnippet}</pre>
          </div>
        ) : (
          <div className="ms-live-doc-fallback">
            <span className="ms-live-doc-icon">
              <DocIcon size={24} />
            </span>
            <div style={{ minWidth: 0, flex: 1 }}>
              <strong>{previewMeta.displayTitle}</strong>
              <small dir="ltr">
                {mediaLoadError
                  ? tr(
                      'Preview cannot be embedded inline — click Open above or save directly.',
                      'تعذّر التضمين المباشر للمعاينة — يمكنك فتحه من زر «فتح» أعلاه أو حفظه مباشرة.',
                    )
                  : [previewMeta.format, previewMeta.sizeLabel].filter(Boolean).join(' · ')}
              </small>
            </div>
          </div>
        )}
      </div>

      {/* Live Pre-Submit Metadata Summary */}
      <div className="ms-live-preview-meta">
        <div className="ms-live-preview-meta-main">
          <strong className="ms-live-preview-title" title={previewMeta.displayTitle}>
            {previewMeta.displayTitle}
          </strong>
          <div className="ms-live-preview-specs">
            <span dir="ltr">{previewMeta.sizeLabel}</span>
            {probedDimensions && (
              <>
                <span>·</span>
                <span dir="ltr">{probedDimensions}</span>
              </>
            )}
            {probedDuration && (
              <>
                <span>·</span>
                <span dir="ltr">{probedDuration}</span>
              </>
            )}
            {mode === 'file' && files.length === 1 && (
              <button
                type="button"
                className="ms-live-remove-single"
                disabled={busy}
                onClick={() => onRemoveFile(0)}
              >
                <X size={11} />
                <span>{tr('Remove file', 'إزالة الملف', 'Verwijderen', 'Entfernen')}</span>
              </button>
            )}
          </div>
        </div>

        <div className="ms-live-preview-pills">
          <span className={`ms-status-pill ${active ? 'is-active' : 'is-inactive'}`}>
            {active ? <CheckCircle2 size={10} /> : <PauseCircle size={10} />}
            <span>
              {active
                ? tr('Active', 'نشط', 'Actief', 'Aktiv')
                : tr('Inactive', 'متوقف', 'Inactief', 'Inaktiv')}
            </span>
          </span>
          {category.trim() && <span className="ms-tag-chip">{category.trim()}</span>}
          {tags.slice(0, 4).map(t => (
            <span key={t} className="ms-tag-chip">
              #{t}
            </span>
          ))}
          {tags.length > 4 && <span className="ms-tag-chip">+{tags.length - 4}</span>}
        </div>
      </div>
    </div>
  );
}

/* ==========================================================================
   1. Upload Media Modal (Multi-File Drag & Drop + External HTTPS Asset URL)
   ========================================================================== */
export function MediaUploadModal({
  open,
  initialMode = 'file',
  defaultMediaType,
  acceptInput = ACCEPTED_ALL_MEDIA_INPUT,
  onClose,
  onUploaded,
}: {
  open: boolean;
  initialMode?: 'file' | 'url';
  defaultMediaType?: WorkspaceMediaKind;
  acceptInput?: string;
  onClose: () => void;
  onUploaded?: (items: WorkspaceMediaItem[]) => void;
}) {
  const { dir, tr } = useMediaText();
  const isDark = useSelector((s: RootState) => s.ui.theme === 'dark');

  const [mode, setMode] = useState<'file' | 'url'>(initialMode);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [previewFileIndex, setPreviewFileIndex] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [urlMediaType, setUrlMediaType] = useState<'auto' | WorkspaceMediaKind>(
    defaultMediaType || 'auto',
  );
  const [category, setCategory] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [altText, setAltText] = useState('');
  const [description, setDescription] = useState('');
  const [active, setActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  // Synchronous lock: `busy` state only updates after a re-render, so a double click or
  // Enter + click could start the same upload twice (each file stored and counted twice).
  const submitLock = useRef(false);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setSelectedFiles([]);
    setPreviewFileIndex(0);
    setCustomTitle('');
    setExternalUrl('');
    setUrlMediaType(defaultMediaType || 'auto');
    setCategory('');
    setTags([]);
    setAltText('');
    setDescription('');
    setActive(true);
    setBusy(false);
    setProgress(0);
    setError('');
  }, [open, initialMode, defaultMediaType]);

  useEffect(() => {
    if (!open) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [open, busy, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const appendFiles = (list: FileList | null) => {
    if (!list?.length) return;
    const incoming = Array.from(list);
    const oversized = incoming.find(f => f.size > MAX_MEDIA_UPLOAD_BYTES);
    if (oversized) {
      setError(
        tr(
          `"${oversized.name}" exceeds the 100 MB maximum file size.`,
          `الملف "${oversized.name}" يتجاوز الحد الأقصى المسموح (100 ميجابايت).`,
          `"${oversized.name}" overschrijdt de limiet van 100 MB.`,
          `"${oversized.name}" überschreitet das Limit von 100 MB.`,
        ),
      );
      return;
    }
    setError('');
    setSelectedFiles(prev => {
      // Ignore a file that is already queued (picked and then dropped again).
      const key = (f: File) => `${f.name}:${f.size}:${f.lastModified}`;
      const queued = new Set(prev.map(key));
      const fresh = incoming.filter(f => !queued.has(key(f)) && queued.add(key(f)));
      const next = [...prev, ...fresh].slice(0, 15);
      setPreviewFileIndex(Math.max(0, next.length - Math.max(1, fresh.length)));
      return next;
    });
  };

  const removeQueuedFile = (idx: number) => {
    setSelectedFiles(prev => {
      const next = prev.filter((_, i) => i !== idx);
      setPreviewFileIndex(curr => Math.min(curr, Math.max(0, next.length - 1)));
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || submitLock.current) return;
    submitLock.current = true;
    try {
      await submitUpload();
    } finally {
      submitLock.current = false;
    }
  };

  const submitUpload = async () => {

    if (mode === 'file') {
      if (selectedFiles.length === 0) {
        setError(
          tr(
            'Select at least one file to upload.',
            'يرجى اختيار ملف واحد على الأقل للرفع.',
            'Selecteer ten minste één bestand.',
            'Bitte mindestens eine Datei auswählen.',
          ),
        );
        return;
      }

      setBusy(true);
      setError('');
      setProgress(0);

      try {
        const created: WorkspaceMediaItem[] = [];
        for (let i = 0; i < selectedFiles.length; i++) {
          const f = selectedFiles[i];
          const item = await uploadWorkspaceMediaFile(f, {
            customName: selectedFiles.length === 1 ? customTitle : undefined,
            category,
            tags,
            altText,
            description,
            active,
            onProgress: pct => {
              const overall = Math.round(((i + pct / 100) / selectedFiles.length) * 100);
              setProgress(overall);
            },
          });
          created.push(item);
        }
        showToast.success(
          created.length === 1
            ? tr(
                `"${created[0].name}" uploaded to Media Storage`,
                `تم رفع "${created[0].name}" في تخزين الوسائط`,
                `"${created[0].name}" geüpload naar Mediaopslag`,
                `"${created[0].name}" in Medienspeicher hochgeladen`,
              )
            : tr(
                `${created.length} media files uploaded successfully`,
                `تم رفع ${created.length} ملفات وسائط بنجاح`,
                `${created.length} mediabestanden geüpload`,
                `${created.length} Mediendateien hochgeladen`,
              ),
        );
        onUploaded?.(created);
        onClose();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Upload failed.';
        setError(msg);
        showToast.error(msg);
      } finally {
        setBusy(false);
      }
      return;
    }

    // External URL mode
    if (!externalUrl.trim()) {
      setError(
        tr(
          'Enter a valid HTTPS media or document URL.',
          'يرجى إدخال رابط HTTPS صالح للوسائط أو الملف.',
          'Voer een geldige HTTPS-URL in.',
          'Geben Sie eine gültige HTTPS-URL ein.',
        ),
      );
      return;
    }

    setBusy(true);
    setError('');
    try {
      const created = await createWorkspaceMediaFromUrl({
        url: externalUrl.trim(),
        name: customTitle.trim(),
        mediaType: urlMediaType === 'auto' ? undefined : urlMediaType,
        category,
        tags,
        altText,
        description,
        active,
      });
      showToast.success(
        tr(
          `"${created.name}" saved to Media Storage`,
          `تم حفظ "${created.name}" في تخزين الوسائط`,
          `"${created.name}" opgeslagen in Mediaopslag`,
          `"${created.name}" im Medienspeicher gespeichert`,
        ),
      );
      onUploaded?.([created]);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save URL.';
      setError(msg);
      showToast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div
      className="ms-modal-backdrop"
      dir={dir}
      onMouseDown={e => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.16 }}
        role="dialog"
        aria-modal="true"
        className={`ms-modal-card is-upload-modal${isDark ? ' is-dark' : ''}`}
        onMouseDown={e => e.stopPropagation()}
      >
        <header className="ms-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                background: 'var(--ms-accent-soft)',
                color: 'var(--ms-accent)',
                display: 'grid',
                placeItems: 'center',
              }}
            >
              <UploadCloud size={17} />
            </span>
            <div>
              <strong style={{ display: 'block', fontSize: 15, fontWeight: 800 }}>
                {tr('Upload Media & Files', 'رفع الوسائط والملفات', 'Media & bestanden uploaden', 'Medien & Dateien hochladen')}
              </strong>
              <small style={{ color: 'var(--ms-text-muted)', fontSize: 11.5 }}>
                {tr(
                  'Images, videos, audio & documents up to 100 MB',
                  'صور، فيديو، مقاطع صوتية، ومستندات حتى 100 ميجابايت',
                  'Afbeeldingen, video, audio & documenten tot 100 MB',
                  'Bilder, Videos, Audio & Dokumente bis 100 MB',
                )}
              </small>
            </div>
          </div>
          <button
            type="button"
            className="ms-icon-btn"
            disabled={busy}
            onClick={onClose}
            aria-label={tr('Close', 'إغلاق')}
          >
            <X size={16} />
          </button>
        </header>

        <form onSubmit={e => void handleSubmit(e)} style={{ display: 'contents' }}>
          <div className="ms-modal-body">
            {/* Mode Tabs */}
            <div className="ms-mode-tabs">
              <button
                type="button"
                className={`ms-mode-tab${mode === 'file' ? ' is-active' : ''}`}
                onClick={() => {
                  setMode('file');
                  setError('');
                }}
              >
                <UploadCloud size={14} />
                <span>{tr('Upload Files', 'رفع من الجهاز', 'Bestanden uploaden', 'Dateien hochladen')}</span>
              </button>
              <button
                type="button"
                className={`ms-mode-tab${mode === 'url' ? ' is-active' : ''}`}
                onClick={() => {
                  setMode('url');
                  setError('');
                }}
              >
                <Link2 size={14} />
                <span>{tr('External HTTPS URL', 'رابط خارجي HTTPS', 'Externe HTTPS-URL', 'Externe HTTPS-URL')}</span>
              </button>
            </div>

            {mode === 'file' ? (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  hidden
                  accept={acceptInput}
                  onChange={e => {
                    appendFiles(e.target.files);
                    e.currentTarget.value = '';
                  }}
                />
                <div
                  className={`ms-dropzone${selectedFiles.length > 0 ? ' is-compact' : ''}${dragging ? ' is-dragging' : ''}`}
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={e => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={e => {
                    e.preventDefault();
                    setDragging(false);
                    appendFiles(e.dataTransfer.files);
                  }}
                >
                  <UploadCloud size={selectedFiles.length > 0 ? 22 : 28} color="var(--ms-accent)" />
                  <strong style={{ fontSize: selectedFiles.length > 0 ? 12.5 : 13.5 }}>
                    {selectedFiles.length > 0
                      ? tr(
                          'Drop or click to add more files',
                          'اسحب أو انقر لإضافة ملفات أخرى',
                          'Klik of sleep om meer bestanden toe te voegen',
                          'Klicken oder ziehen, um weitere Dateien hinzuzufügen',
                        )
                      : tr(
                          'Drag & drop files here, or click to browse',
                          'اسحب وأفلت الملفات هنا أو انقر للاختيار من جهازك',
                          'Sleep bestanden hierheen of klik om te bladeren',
                          'Dateien hierher ziehen oder klicken zum Durchsuchen',
                        )}
                  </strong>
                  <small style={{ color: 'var(--ms-text-muted)', fontSize: 11.2 }}>
                    PNG, JPG, WEBP, SVG, GIF · MP4, WEBM, MOV · MP3, WAV, OGG, M4A · PDF, DOCX, XLSX, CSV, ZIP
                  </small>
                </div>
              </>
            ) : (
              <div className="ms-form-row-2">
                <label className="ms-form-field">
                  <span>{tr('HTTPS Asset URL *', 'رابط الملف أو الوسائط (HTTPS) *', 'HTTPS-bron-URL *', 'HTTPS-Medien-URL *')}</span>
                  <input
                    type="url"
                    dir="ltr"
                    required
                    className="ms-input"
                    value={externalUrl}
                    onChange={e => setExternalUrl(e.target.value)}
                    placeholder="https://example.com/media/banner.webp"
                  />
                </label>

                <div className="ms-form-field">
                  <span>{tr('Media Type', 'نوع الوسائط', 'Mediatype', 'Medientyp')}</span>
                  <MediaSelect
                    value={urlMediaType}
                    onChange={setUrlMediaType}
                    options={[
                      { value: 'auto', label: tr('Auto-detect from URL', 'اكتشاف تلقائي من الرابط', 'Automatisch detecteren', 'Automatisch erkennen') },
                      { value: 'image', label: tr('Image', 'صورة', 'Afbeelding', 'Bild') },
                      { value: 'video', label: tr('Video', 'فيديو', 'Video', 'Video') },
                      { value: 'audio', label: tr('Audio', 'صوت', 'Audio', 'Audio') },
                      { value: 'file', label: tr('Document / File', 'ملف / مستند', 'Document / Bestand', 'Dokument / Datei') },
                    ]}
                  />
                </div>
              </div>
            )}

            {/* Live Pre-Submit Rich Preview */}
            <LivePreSubmitPreview
              mode={mode}
              files={selectedFiles}
              activeFileIndex={previewFileIndex}
              onSelectFileIndex={setPreviewFileIndex}
              onRemoveFile={removeQueuedFile}
              externalUrl={externalUrl}
              urlMediaType={urlMediaType}
              customTitle={customTitle}
              category={category}
              tags={tags}
              active={active}
              busy={busy}
            />

            {(mode === 'url' || selectedFiles.length <= 1) && (
              <div className="ms-form-row-2">
                <label className="ms-form-field">
                  <span>
                    {tr(
                      'Display Title (optional)',
                      'عنوان العرض (اختياري)',
                      'Weergavetitel (optioneel)',
                      'Anzeigetitel (optional)',
                    )}
                  </span>
                  <input
                    className="ms-input"
                    maxLength={180}
                    value={customTitle}
                    onChange={e => setCustomTitle(e.target.value)}
                    placeholder={tr('e.g. Product Hero Video', 'مثال: فيديو العرض الرئيسي للمنتج')}
                  />
                </label>

                <label className="ms-form-field">
                  <span>{tr('Category / Folder', 'التصنيف / المجلد', 'Categorie', 'Kategorie')}</span>
                  <input
                    className="ms-input"
                    maxLength={80}
                    value={category}
                    onChange={e => setCategory(e.target.value)}
                    placeholder={tr('e.g. Products, Hero, Guides', 'مثال: منتجات، واجهات، ملفات')}
                  />
                </label>
              </div>
            )}

            {mode === 'file' && selectedFiles.length > 1 && (
              <label className="ms-form-field">
                <span>{tr('Category / Folder', 'التصنيف / المجلد', 'Categorie', 'Kategorie')}</span>
                <input
                  className="ms-input"
                  maxLength={80}
                  value={category}
                  onChange={e => setCategory(e.target.value)}
                  placeholder={tr('e.g. Products, Hero, Guides', 'مثال: منتجات، واجهات، ملفات')}
                />
              </label>
            )}

            {/* Interactive Dynamic Tag Chips */}
            <div className="ms-form-field">
              <span>{tr('Tags', 'الوسوم', 'Tags', 'Tags')}</span>
              <MediaTagInput tags={tags} onChange={setTags} disabled={busy} />
            </div>

            <label className="ms-form-field">
              <span>
                {tr(
                  'Alt Text / Description (optional)',
                  'النص البديل / الوصف (اختياري)',
                  'Alt-tekst / Beschrijving',
                  'Alt-Text / Beschreibung',
                )}
              </span>
              <input
                className="ms-input"
                maxLength={240}
                value={altText}
                onChange={e => {
                  setAltText(e.target.value);
                  setDescription(e.target.value);
                }}
                placeholder={tr(
                  'Short accessible description for SEO & builders',
                  'وصف مختصر لتحسين محركات البحث وسهولة الوصول',
                )}
              />
            </label>

            <label className="ms-active-check-card">
              <div>
                <strong style={{ display: 'block', fontSize: 12.5 }}>
                  {tr(
                    'Active in Workspace Builders',
                    'نشط ومتاح في جميع الأدوات',
                    'Actief in builders',
                    'Aktiv in Buildern',
                  )}
                </strong>
                <small style={{ color: 'var(--ms-text-muted)', fontSize: 11 }}>
                  {tr(
                    'Available immediately in Products, Bookings, Funnels, Websites & Forms',
                    'يظهر فوراً للاختيار داخل المنتجات والحجوزات والفانل والمواقع والنماذج',
                  )}
                </small>
              </div>
              <input
                type="checkbox"
                checked={active}
                onChange={e => setActive(e.target.checked)}
                style={{ width: 17, height: 17, accentColor: '#7c3aed', cursor: 'pointer' }}
              />
            </label>

            {busy && mode === 'file' && (
              <div className="ms-upload-progress-bar">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <LoaderCircle size={14} className="animate-spin" />
                  {tr('Uploading to Cloud Storage…', 'جارٍ الرفع إلى التخزين السحابي…')} {progress}%
                </span>
                <div className="ms-progress-track">
                  <div className="ms-progress-fill" style={{ width: `${progress}%` }} />
                </div>
              </div>
            )}

            {error && (
              <p
                role="alert"
                style={{
                  margin: 0,
                  padding: '8px 11px',
                  borderRadius: 9,
                  background: 'rgba(239, 68, 68, 0.1)',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                  color: '#ef4444',
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                {error}
              </p>
            )}
          </div>

          <footer className="ms-modal-footer">
            <button type="button" className="ms-btn" disabled={busy} onClick={onClose}>
              {tr('Cancel', 'إلغاء', 'Annuleren', 'Abbrechen')}
            </button>
            <button type="submit" className="ms-btn is-primary" disabled={busy}>
              {busy ? (
                <LoaderCircle size={14} className="animate-spin" />
              ) : (
                <Check size={14} />
              )}
              <span>
                {busy
                  ? tr('Saving…', 'جارٍ الحفظ…', 'Opslaan…', 'Speichern…')
                  : mode === 'file'
                    ? tr('Upload Now', 'رفع الآن', 'Nu uploaden', 'Jetzt hochladen')
                    : tr('Save Media Link', 'حفظ الرابط', 'Link opslaan', 'Link speichern')}
              </span>
            </button>
          </footer>
        </form>
      </motion.div>
    </div>,
    document.body,
  );
}

/* ==========================================================================
   2. Edit Media Metadata & Visibility Modal (تعديل)
   ========================================================================== */
export function MediaEditModal({
  item,
  onClose,
}: {
  item: WorkspaceMediaItem | null;
  onClose: () => void;
}) {
  const { dir, tr } = useMediaText();
  const isDark = useSelector((s: RootState) => s.ui.theme === 'dark');

  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [altText, setAltText] = useState('');
  const [description, setDescription] = useState('');
  const [active, setActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!item) return;
    setName(item.name || '');
    setCategory(item.category || '');
    setTags(Array.isArray(item.tags) ? item.tags.filter(Boolean) : []);
    setAltText(item.altText || '');
    setDescription(item.description || '');
    setActive(item.active);
    setBusy(false);
    setError('');
  }, [item]);

  useEffect(() => {
    if (!item) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [item, busy, onClose]);

  if (!item || typeof document === 'undefined') return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError(
        tr(
          'Enter a valid title for this media item.',
          'يرجى إدخال اسم صالح لعنصر الوسائط.',
        ),
      );
      return;
    }

    setBusy(true);
    setError('');
    try {
      await updateWorkspaceMediaItem(item.id, {
        name: name.trim(),
        category: category.trim(),
        tags,
        altText: altText.trim(),
        description: description.trim(),
        active,
      });
      showToast.success(
        tr(
          'Media details updated',
          'تم تحديث بيانات الوسائط بنجاح',
          'Mediagegevens bijgewerkt',
          'Mediendetails aktualisiert',
        ),
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update media item.');
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div
      className="ms-modal-backdrop"
      dir={dir}
      onMouseDown={e => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.16 }}
        role="dialog"
        aria-modal="true"
        className={`ms-modal-card${isDark ? ' is-dark' : ''}`}
        onMouseDown={e => e.stopPropagation()}
      >
        <header className="ms-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                background: 'var(--ms-accent-soft)',
                color: 'var(--ms-accent)',
                display: 'grid',
                placeItems: 'center',
              }}
            >
              <Pencil size={16} />
            </span>
            <div>
              <strong style={{ display: 'block', fontSize: 15, fontWeight: 800 }}>
                {tr('Edit Media Details', 'تعديل بيانات الوسائط', 'Mediagegevens bewerken', 'Mediendetails bearbeiten')}
              </strong>
              <small style={{ color: 'var(--ms-text-muted)', fontSize: 11.5 }} dir="ltr">
                {[item.fileFormat, item.fileSizeLabel].filter(Boolean).join(' · ')}
              </small>
            </div>
          </div>
          <button
            type="button"
            className="ms-icon-btn"
            disabled={busy}
            onClick={onClose}
            aria-label={tr('Close', 'إغلاق')}
          >
            <X size={16} />
          </button>
        </header>

        <form onSubmit={e => void handleSave(e)} style={{ display: 'contents' }}>
          <div className="ms-modal-body">
            <div className="ms-form-row-2">
              <label className="ms-form-field">
                <span>{tr('Title / Name *', 'الاسم / العنوان *', 'Titel / Naam *', 'Titel / Name *')}</span>
                <input
                  required
                  maxLength={180}
                  className="ms-input"
                  value={name}
                  onChange={e => setName(e.target.value)}
                />
              </label>

              <label className="ms-form-field">
                <span>{tr('Category / Folder', 'التصنيف / المجلد', 'Categorie', 'Kategorie')}</span>
                <input
                  maxLength={80}
                  className="ms-input"
                  value={category}
                  onChange={e => setCategory(e.target.value)}
                  placeholder={tr('e.g. Products, Funnels', 'مثال: منتجات، صفحات')}
                />
              </label>
            </div>

            <div className="ms-form-field">
              <span>{tr('Tags', 'الوسوم', 'Tags', 'Tags')}</span>
              <MediaTagInput tags={tags} onChange={setTags} disabled={busy} />
            </div>

            <label className="ms-form-field">
              <span>{tr('Alt Text (Accessibility & SEO)', 'النص البديل (Alt Text)', 'Alt-tekst', 'Alt-Text')}</span>
              <input
                maxLength={240}
                className="ms-input"
                value={altText}
                onChange={e => setAltText(e.target.value)}
                placeholder={tr('Describe image or media context', 'وصف مختصر للصورة أو الوسائط')}
              />
            </label>

            <label className="ms-form-field">
              <span>{tr('Description / Notes', 'الوصف / ملاحظات الاستخدام', 'Beschrijving', 'Beschreibung')}</span>
              <textarea
                rows={3}
                maxLength={1000}
                className="ms-textarea"
                value={description}
                onChange={e => setDescription(e.target.value)}
                placeholder={tr('Optional internal notes or caption…', 'وصف إضافي أو ملاحظات…')}
              />
            </label>

            <label className="ms-active-check-card">
              <div>
                <strong style={{ display: 'block', fontSize: 12.5 }}>
                  {tr(
                    'Active Status (Visible in Builders)',
                    'حالة التفعيل (متاح في أدوات البناء)',
                    'Actieve status (zichtbaar in builders)',
                    'Aktiver Status (in Buildern sichtbar)',
                  )}
                </strong>
                <small style={{ color: 'var(--ms-text-muted)', fontSize: 11 }}>
                  {active
                    ? tr(
                        'Active — ready to pick in Products, Bookings, Funnels, Websites & Forms',
                        'نشط — يظهر للاختيار في المنتجات والحجوزات والفانل والمواقع والنماذج',
                      )
                    : tr(
                        'Deactivated — hidden from builder pickers, safely stored in Media Storage',
                        'متوقف — مخفي من نوافذ الاختيار في الأدوات ومحفوظ بأمان في تخزين الوسائط',
                      )}
                </small>
              </div>
              <input
                type="checkbox"
                checked={active}
                onChange={e => setActive(e.target.checked)}
                style={{ width: 17, height: 17, accentColor: '#7c3aed', cursor: 'pointer' }}
              />
            </label>

            {error && (
              <p
                role="alert"
                style={{
                  margin: 0,
                  padding: '8px 11px',
                  borderRadius: 9,
                  background: 'rgba(239, 68, 68, 0.1)',
                  color: '#ef4444',
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                {error}
              </p>
            )}
          </div>

          <footer className="ms-modal-footer">
            <button type="button" className="ms-btn" disabled={busy} onClick={onClose}>
              {tr('Cancel', 'إلغاء', 'Annuleren', 'Abbrechen')}
            </button>
            <button type="submit" className="ms-btn is-primary" disabled={busy}>
              {busy ? <LoaderCircle size={14} className="animate-spin" /> : <Check size={14} />}
              <span>{tr('Save Changes', 'حفظ التعديلات', 'Wijzigingen opslaan', 'Änderungen speichern')}</span>
            </button>
          </footer>
        </form>
      </motion.div>
    </div>,
    document.body,
  );
}

/* ==========================================================================
   3. Delete Confirmation Dialog (حذف)
   ========================================================================== */
export function MediaDeleteDialog({
  item,
  onClose,
}: {
  item: WorkspaceMediaItem | null;
  onClose: () => void;
}) {
  const { dir, tr } = useMediaText();
  const isDark = useSelector((s: RootState) => s.ui.theme === 'dark');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!item) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [item, busy, onClose]);

  if (!item || typeof document === 'undefined') return null;

  const confirmDelete = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await deleteWorkspaceMediaItem(item);
      showToast.success(
        tr(
          `"${item.name}" permanently deleted`,
          `تم حذف "${item.name}" نهائياً`,
          `"${item.name}" definitief verwijderd`,
          `"${item.name}" dauerhaft gelöscht`,
        ),
      );
      onClose();
    } catch (err) {
      showToast.error(err instanceof Error ? err.message : 'Could not delete item.');
      setBusy(false);
    }
  };

  return createPortal(
    <div
      className="ms-modal-backdrop"
      dir={dir}
      onMouseDown={e => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.15 }}
        role="alertdialog"
        aria-modal="true"
        className={`ms-modal-card is-sm${isDark ? ' is-dark' : ''}`}
        onMouseDown={e => e.stopPropagation()}
      >
        <div className="ms-modal-body" style={{ paddingTop: 22, textAlign: 'center', alignItems: 'center' }}>
          <span
            style={{
              width: 48,
              height: 48,
              borderRadius: 14,
              background: 'rgba(239, 68, 68, 0.12)',
              color: '#ef4444',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <AlertTriangle size={23} />
          </span>
          <strong style={{ fontSize: 15.5, fontWeight: 800 }}>
            {tr('Delete Media Item?', 'تأكيد حذف الوسائط؟', 'Media-item verwijderen?', 'Medienelement löschen?')}
          </strong>
          <p style={{ margin: 0, fontSize: 12.5, color: 'var(--ms-text-muted)', lineHeight: 1.55 }}>
            {tr(
              `Are you sure you want to permanently delete "${item.name}" from Media Storage? Tip: You can Deactivate it instead to keep it stored safely.`,
              `هل أنت متأكد من حذف "${item.name}" نهائياً من تخزين الوسائط؟ يمكنك بدلاً من ذلك إيقاف تفعيله للاحتفاظ به بأمان داخل المكتبة.`,
              `Weet u zeker dat u "${item.name}" definitief wilt verwijderen uit Mediaopslag?`,
              `Möchten Sie "${item.name}" wirklich dauerhaft aus dem Medienspeicher löschen?`,
            )}
          </p>
        </div>
        <footer className="ms-modal-footer" style={{ justifyContent: 'center' }}>
          <button type="button" className="ms-btn" disabled={busy} onClick={onClose}>
            {tr('Cancel', 'إلغاء', 'Annuleren', 'Abbrechen')}
          </button>
          <button
            type="button"
            className="ms-btn is-danger"
            disabled={busy}
            onClick={() => void confirmDelete()}
          >
            {busy ? <LoaderCircle size={14} className="animate-spin" /> : <Trash2 size={14} />}
            <span>{tr('Delete Permanently', 'حذف نهائي', 'Definitief verwijderen', 'Dauerhaft löschen')}</span>
          </button>
        </footer>
      </motion.div>
    </div>,
    document.body,
  );
}
