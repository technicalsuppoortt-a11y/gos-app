import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSelector } from 'react-redux';
import { motion } from 'framer-motion';
import {
  ArrowUpDown,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Eye,
  FileText,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Link2,
  LoaderCircle,
  Music2,
  Play,
  Plus,
  RotateCcw,
  Search,
  UploadCloud,
  X,
} from 'lucide-react';
import type { RootState } from '../../store';
import {
  mediaTimestampToMillis,
  useWorkspaceMediaStorage,
  type WorkspaceMediaItem,
  type WorkspaceMediaKind,
} from '../../backend/mediaStorage';
import { matchesLocalizedSearch } from '../../utils/arabicSearch';
import { showToast } from '../../utils/toast';
import { useMediaText } from '../../pages/media-storage/mediaStorageI18n';
import { useWorkspaceAccess } from '../../pages/settings/useModuleAccess';
import { MediaSelect } from '../../pages/media-storage/MediaSelect';
import { MediaPreviewModal } from '../../pages/media-storage/MediaPreviewModal';
import {
  ACCEPTED_ALL_MEDIA_INPUT,
  MediaUploadModal,
} from '../../pages/media-storage/MediaUploadEditModal';
import { renderMediaThumbVisual } from '../../pages/media-storage/mediaThumbVisual';
import '../../pages/media-storage/media-storage.css';

export type MediaPickerAccept =
  | 'any'
  | WorkspaceMediaKind
  | WorkspaceMediaKind[];

function normalizeAllowedKinds(accept: MediaPickerAccept): WorkspaceMediaKind[] {
  if (accept === 'any') return ['image', 'video', 'audio', 'file'];
  if (Array.isArray(accept)) return accept.length ? accept : ['image', 'video', 'audio', 'file'];
  return [accept];
}

function inputAcceptForKinds(kinds: WorkspaceMediaKind[]): string {
  if (kinds.length === 4) return ACCEPTED_ALL_MEDIA_INPUT;
  const parts: string[] = [];
  if (kinds.includes('image')) parts.push('image/*,.svg,.webp,.png,.jpg,.jpeg,.gif');
  if (kinds.includes('video')) parts.push('video/*,.mp4,.webm,.mov');
  if (kinds.includes('audio')) parts.push('audio/*,.mp3,.wav,.ogg,.m4a');
  if (kinds.includes('file')) {
    parts.push('.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.ppt,.pptx,.zip,.rar,.json');
  }
  return parts.join(',') || ACCEPTED_ALL_MEDIA_INPUT;
}

const defaultTriggerStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  minHeight: 31,
  padding: '4px 11px',
  borderRadius: 9,
  border: '1px solid rgba(124, 58, 237, 0.34)',
  background: 'rgba(124, 58, 237, 0.09)',
  color: '#7c3aed',
  fontSize: 12,
  fontWeight: 700,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
  lineHeight: 1.2,
};

export interface WorkspaceMediaPickerModalProps {
  open: boolean;
  accept?: MediaPickerAccept;
  title?: string;
  onClose: () => void;
  onSelect: (item: WorkspaceMediaItem) => void;
}

export function WorkspaceMediaPickerModal({
  open,
  accept = 'any',
  title,
  onClose,
  onSelect,
}: WorkspaceMediaPickerModalProps) {
  const { dir, isRtl, locale, tr } = useMediaText();
  const { isViewer } = useWorkspaceAccess();
  const isDark = useSelector((s: RootState) => s.ui.theme === 'dark');
  const { activeItems, loading } = useWorkspaceMediaStorage();

  const allowedKinds = useMemo(() => normalizeAllowedKinds(accept), [accept]);
  const [rawSearch, setRawSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [typeTab, setTypeTab] = useState<'all' | WorkspaceMediaKind>(
    allowedKinds.length === 1 ? allowedKinds[0] : 'all',
  );
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'name_asc' | 'size_desc'>('newest');
  const [rowsPerPage, setRowsPerPage] = useState<number>(8);
  const [page, setPage] = useState(1);

  const [previewItem, setPreviewItem] = useState<WorkspaceMediaItem | null>(null);
  const [uploadMode, setUploadMode] = useState<false | 'file' | 'url'>(false);

  useEffect(() => {
    if (!open) return;
    setRawSearch('');
    setDebouncedSearch('');
    setTypeTab(allowedKinds.length === 1 ? allowedKinds[0] : 'all');
    setPage(1);
  }, [open, allowedKinds]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(rawSearch.trim()), 180);
    return () => window.clearTimeout(timer);
  }, [rawSearch]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, typeTab, sortBy, rowsPerPage]);

  useEffect(() => {
    if (!open) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !previewItem && !uploadMode) {
        onClose();
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [open, previewItem, uploadMode, onClose]);

  const compatibleActiveItems = useMemo(
    () => activeItems.filter(item => allowedKinds.includes(item.mediaType)),
    [activeItems, allowedKinds],
  );

  const countsByKind = useMemo(() => {
    const map: Record<WorkspaceMediaKind, number> = {
      image: 0,
      video: 0,
      audio: 0,
      file: 0,
    };
    for (const item of compatibleActiveItems) {
      map[item.mediaType] += 1;
    }
    return map;
  }, [compatibleActiveItems]);

  const filtered = useMemo(() => {
    const list = compatibleActiveItems.filter(item => {
      if (typeTab !== 'all' && item.mediaType !== typeTab) return false;
      if (debouncedSearch) {
        return matchesLocalizedSearch(debouncedSearch, [
          item.name,
          item.sourceFileName || '',
          item.fileFormat,
          item.category || '',
          item.altText || '',
          item.description || '',
          ...(item.tags || []),
        ]);
      }
      return true;
    });

    return list.sort((a, b) => {
      if (sortBy === 'oldest') {
        return (
          mediaTimestampToMillis(a.updatedAt || a.createdAt) -
          mediaTimestampToMillis(b.updatedAt || b.createdAt)
        );
      }
      if (sortBy === 'name_asc') return a.name.localeCompare(b.name, locale);
      if (sortBy === 'size_desc') return (b.fileSizeBytes || 0) - (a.fileSizeBytes || 0);
      return (
        mediaTimestampToMillis(b.updatedAt || b.createdAt) -
        mediaTimestampToMillis(a.updatedAt || a.createdAt)
      );
    });
  }, [compatibleActiveItems, typeTab, debouncedSearch, sortBy, locale]);

  if (!open || typeof document === 'undefined') return null;

  const totalPages = Math.max(1, Math.ceil(filtered.length / rowsPerPage));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * rowsPerPage;
  const pageItems = filtered.slice(startIdx, startIdx + rowsPerPage);

  const handleChoose = (item: WorkspaceMediaItem) => {
    onSelect(item);
    showToast.success(
      tr(
        `Inserted "${item.name}" from Media Storage`,
        `تم إدراج "${item.name}" من تخزين الوسائط`,
        `"${item.name}" ingevoegd uit Mediaopslag`,
        `"${item.name}" aus Medienspeicher eingefügt`,
      ),
    );
    onClose();
  };

  const tabDefs: Array<{ key: 'all' | WorkspaceMediaKind; label: string; count: number }> = [
    ...(allowedKinds.length > 1
      ? [
          {
            key: 'all' as const,
            label: tr('All', 'الكل', 'Alles', 'Alle'),
            count: compatibleActiveItems.length,
          },
        ]
      : []),
    ...(allowedKinds.includes('image')
      ? [
          {
            key: 'image' as const,
            label: tr('Images', 'صور', 'Afbeeldingen', 'Bilder'),
            count: countsByKind.image,
          },
        ]
      : []),
    ...(allowedKinds.includes('video')
      ? [
          {
            key: 'video' as const,
            label: tr('Videos', 'فيديو', 'Video’s', 'Videos'),
            count: countsByKind.video,
          },
        ]
      : []),
    ...(allowedKinds.includes('audio')
      ? [
          {
            key: 'audio' as const,
            label: tr('Audio', 'صوت', 'Audio', 'Audio'),
            count: countsByKind.audio,
          },
        ]
      : []),
    ...(allowedKinds.includes('file')
      ? [
          {
            key: 'file' as const,
            label: tr('Files', 'ملفات', 'Bestanden', 'Dateien'),
            count: countsByKind.file,
          },
        ]
      : []),
  ];

  return createPortal(
    <>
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
          transition={{ duration: 0.16 }}
          role="dialog"
          aria-modal="true"
          className={`ms-modal-card is-xl${isDark ? ' is-dark' : ''}`}
          onMouseDown={e => e.stopPropagation()}
        >
          {/* Picker Header */}
          <header className="ms-modal-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <span
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  background: 'linear-gradient(135deg, #7c3aed 0%, #9333ea 100%)',
                  color: '#ffffff',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                }}
              >
                <FolderOpen size={17} />
              </span>
              <div style={{ minWidth: 0 }}>
                <strong style={{ display: 'block', fontSize: 15, fontWeight: 800 }}>
                  {title ||
                    tr(
                      'Select from Media Storage',
                      'اختيار من تخزين الوسائط',
                      'Kiezen uit Mediaopslag',
                      'Aus Medienspeicher auswählen',
                    )}
                </strong>
                <small style={{ color: 'var(--ms-text-muted)', fontSize: 11.5 }}>
                  {tr(
                    'Showing your Active workspace media — click any item to insert or upload new.',
                    'يعرض الوسائط النشطة فقط — انقر على أي عنصر لإدراجه فوراً أو ارفع ملفاً جديداً.',
                    'Toont uw actieve werkruimtemedia — klik om in te voegen of upload nieuw.',
                    'Zeigt Ihre aktiven Medien — zum Einfügen klicken oder neu hochladen.',
                  )}
                </small>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
              {!isViewer && (
                <>
                  <button
                    type="button"
                    className="ms-btn"
                    style={{ height: 31, fontSize: 12 }}
                    onClick={() => setUploadMode('url')}
                  >
                    <Link2 size={13} />
                    <span>{tr('Add URL', 'إضافة رابط', 'URL toevoegen', 'URL hinzufügen')}</span>
                  </button>
                  <button
                    type="button"
                    className="ms-btn is-primary"
                    style={{ height: 31, fontSize: 12 }}
                    onClick={() => setUploadMode('file')}
                  >
                    <Plus size={14} />
                    <span>{tr('Upload New', 'رفع ملف جديد', 'Nieuw uploaden', 'Neu hochladen')}</span>
                  </button>
                </>
              )}
              <button
                type="button"
                className="ms-icon-btn"
                onClick={onClose}
                aria-label={tr('Close', 'إغلاق')}
              >
                <X size={17} />
              </button>
            </div>
          </header>

          {/* Filter & Type Tabs Bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexWrap: 'wrap',
              padding: '10px 18px',
              borderBottom: '1px solid var(--ms-border)',
              background: 'var(--ms-surface-muted)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              {tabDefs.map(tab => {
                const active = typeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    className={`ms-picker-tab-btn${active ? ' is-active' : ''}`}
                    onClick={() => setTypeTab(tab.key)}
                  >
                    <span>{tab.label}</span>
                    <small style={{ opacity: 0.78, fontSize: 10.5 }}>{tab.count}</small>
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: '1 1 280px', justifyContent: 'flex-end' }}>
              <div className="ms-search-box" style={{ maxWidth: 260, height: 31 }}>
                <Search size={13.5} color="var(--ms-text-muted)" />
                <input
                  type="search"
                  value={rawSearch}
                  onChange={e => setRawSearch(e.target.value)}
                  placeholder={tr('Search media…', 'ابحث في الوسائط…', 'Zoek media…', 'Medien suchen…')}
                />
                {rawSearch && (
                  <button
                    type="button"
                    className="ms-search-clear"
                    onClick={() => setRawSearch('')}
                  >
                    <X size={12} />
                  </button>
                )}
              </div>

              <MediaSelect
                value={sortBy}
                onChange={setSortBy}
                icon={ArrowUpDown}
                options={[
                  { value: 'newest', label: tr('Newest', 'الأحدث', 'Nieuwste', 'Neueste') },
                  { value: 'oldest', label: tr('Oldest', 'الأقدم', 'Oudste', 'Älteste') },
                  { value: 'name_asc', label: tr('Name A–Z', 'الاسم أ–ي', 'Naam A–Z', 'Name A–Z') },
                  { value: 'size_desc', label: tr('Largest', 'الأكبر حجماً', 'Grootste', 'Größte') },
                ]}
              />

              {(rawSearch || (allowedKinds.length > 1 && typeTab !== 'all')) && (
                <button
                  type="button"
                  className="ms-btn"
                  style={{ height: 31, padding: '0 9px', fontSize: 11.5 }}
                  onClick={() => {
                    setRawSearch('');
                    setDebouncedSearch('');
                    if (allowedKinds.length > 1) setTypeTab('all');
                  }}
                >
                  <RotateCcw size={12} />
                  <span>{tr('Clear', 'مسح', 'Wissen', 'Leeren')}</span>
                </button>
              )}
            </div>
          </div>

          {/* Grid Body */}
          <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: 16 }}>
            {loading && compatibleActiveItems.length === 0 ? (
              <div className="ms-empty-state">
                <LoaderCircle size={26} className="animate-spin" color="var(--ms-accent)" />
                <p>{tr('Loading active media…', 'جارٍ تحميل الوسائط النشطة…')}</p>
              </div>
            ) : filtered.length === 0 ? (
              <div className="ms-empty-state">
                <span className="ms-empty-orb">
                  <UploadCloud size={24} />
                </span>
                <h3>
                  {compatibleActiveItems.length === 0
                    ? tr(
                        'No active media of this type yet',
                        'لا توجد وسائط نشطة من هذا النوع حتى الآن',
                        'Nog geen actieve media van dit type',
                        'Noch keine aktiven Medien dieses Typs',
                      )
                    : tr(
                        'No matching media found',
                        'لا توجد وسائط مطابقة للبحث',
                      )}
                </h3>
                <p>
                  {tr(
                    'Upload directly here — your file will be stored in Media Storage and inserted right away.',
                    'ارفع ملفك مباشرة من هنا — سيتم حفظه تلقائياً في تخزين الوسائط وإدراجه فوراً.',
                  )}
                </p>
                {!isViewer && (
                  <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                    <button
                      type="button"
                      className="ms-btn is-primary"
                      onClick={() => setUploadMode('file')}
                    >
                      <UploadCloud size={14} />
                      <span>{tr('Upload & Insert', 'رفع وإدراج الآن', 'Uploaden & invoegen', 'Hochladen & einfügen')}</span>
                    </button>
                    <button
                      type="button"
                      className="ms-btn"
                      onClick={() => setUploadMode('url')}
                    >
                      <Link2 size={14} />
                      <span>{tr('Add URL', 'إضافة رابط')}</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(195px, 1fr))',
                  gap: 12,
                }}
              >
                {pageItems.map(item => (
                  <article key={item.id} className="ms-card">
                    <div
                      className="ms-card-thumb"
                      style={{ height: 114 }}
                      onClick={() => handleChoose(item)}
                    >
                      {renderMediaThumbVisual(item)}
                      <div className="ms-card-badges-top">
                        <span className="ms-format-pill" dir="ltr">
                          {item.fileFormat}
                        </span>
                      </div>
                      {item.duration && (
                        <span className="ms-duration-pill" dir="ltr">
                          {item.duration}
                        </span>
                      )}
                      <div className="ms-card-thumb-overlay">
                        <span className="ms-thumb-play-circle">
                          <Check size={17} strokeWidth={2.6} />
                        </span>
                      </div>
                    </div>

                    <div className="ms-card-body" style={{ padding: '8px 10px' }}>
                      <strong className="ms-card-title" title={item.name}>
                        {item.name}
                      </strong>
                      <div className="ms-card-specs">
                        <span dir="ltr">{item.fileSizeLabel}</span>
                        {item.dimensions && (
                          <>
                            <span>·</span>
                            <span dir="ltr">{item.dimensions}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <footer className="ms-card-actions" style={{ padding: '6px 8px' }}>
                      <button
                        type="button"
                        className="ms-btn is-primary"
                        style={{ height: 26, padding: '0 10px', fontSize: 11.5, flex: 1 }}
                        onClick={() => handleChoose(item)}
                      >
                        <Check size={12} />
                        <span>{tr('Insert', 'إدراج', 'Invoegen', 'Einfügen')}</span>
                      </button>
                      <button
                        type="button"
                        className="ms-icon-btn"
                        style={{ width: 26, height: 26 }}
                        onClick={e => {
                          e.stopPropagation();
                          setPreviewItem(item);
                        }}
                        title={tr('Preview', 'معاينة', 'Voorbeeld', 'Vorschau')}
                      >
                        {item.mediaType === 'video' || item.mediaType === 'audio' ? (
                          <Play size={13} />
                        ) : (
                          <Eye size={13.5} />
                        )}
                      </button>
                    </footer>
                  </article>
                ))}
              </div>
            )}
          </div>

          {/* Picker Pagination */}
          {filtered.length > 0 && (
            <footer className="ms-pagination-bar">
              <div className="ms-pagination-left">
                <span>
                  {startIdx + 1}–{Math.min(startIdx + rowsPerPage, filtered.length)} / {filtered.length}
                </span>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span>{tr('Rows:', 'لكل صفحة:', 'Rijen:', 'Zeilen:')}</span>
                  <MediaSelect
                    value={String(rowsPerPage)}
                    upward
                    onChange={val => setRowsPerPage(Number(val))}
                    ariaLabel={tr('Items per page', 'عدد العناصر في الصفحة')}
                    options={[
                      { value: '4', label: '4' },
                      { value: '8', label: '8' },
                      { value: '12', label: '12' },
                      { value: '20', label: '20' },
                      { value: '50', label: '50' },
                    ]}
                  />
                </div>
              </div>
              <div className="ms-pagination-controls">
                <button
                  type="button"
                  className="ms-page-btn"
                  disabled={safePage <= 1}
                  onClick={() => setPage(1)}
                  aria-label={tr('First page', 'الصفحة الأولى')}
                >
                  {isRtl ? <ChevronsRight size={14} /> : <ChevronsLeft size={14} />}
                </button>
                <button
                  type="button"
                  className="ms-page-btn"
                  disabled={safePage <= 1}
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                  aria-label={tr('Previous page', 'الصفحة السابقة')}
                >
                  {isRtl ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
                </button>
                <span style={{ padding: '0 8px', fontWeight: 700 }}>
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  className="ms-page-btn"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                  aria-label={tr('Next page', 'الصفحة التالية')}
                >
                  {isRtl ? <ChevronLeft size={14} /> : <ChevronRight size={14} />}
                </button>
                <button
                  type="button"
                  className="ms-page-btn"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage(totalPages)}
                  aria-label={tr('Last page', 'الصفحة الأخيرة')}
                >
                  {isRtl ? <ChevronsLeft size={14} /> : <ChevronsRight size={14} />}
                </button>
              </div>
            </footer>
          )}
        </motion.div>
      </div>

      {/* Inline Preview inside Picker */}
      <MediaPreviewModal
        item={previewItem}
        onClose={() => setPreviewItem(null)}
        onSelectInsert={chosen => handleChoose(chosen)}
      />

      {/* Direct Upload to Media Storage from inside Picker */}
      <MediaUploadModal
        open={Boolean(uploadMode)}
        initialMode={uploadMode || 'file'}
        defaultMediaType={allowedKinds.length === 1 ? allowedKinds[0] : undefined}
        acceptInput={inputAcceptForKinds(allowedKinds)}
        onClose={() => setUploadMode(false)}
        onUploaded={created => {
          if (created.length === 1 && created[0].active && allowedKinds.includes(created[0].mediaType)) {
            handleChoose(created[0]);
          }
        }}
      />
    </>,
    document.body,
  );
}

export function WorkspaceMediaPickerButton({
  accept = 'image',
  label,
  title,
  disabled = false,
  className,
  style,
  onSelectUrl,
  onSelectItem,
}: {
  accept?: MediaPickerAccept;
  label?: string;
  title?: string;
  disabled?: boolean;
  className?: string;
  style?: React.CSSProperties;
  onSelectUrl?: (url: string, item: WorkspaceMediaItem) => void;
  onSelectItem?: (item: WorkspaceMediaItem) => void;
}) {
  const { tr } = useMediaText();
  const [open, setOpen] = useState(false);
  const allowedKinds = useMemo(() => normalizeAllowedKinds(accept), [accept]);

  const TriggerIcon =
    allowedKinds.length === 1
      ? allowedKinds[0] === 'image'
        ? ImageIcon
        : allowedKinds[0] === 'video'
          ? Film
          : allowedKinds[0] === 'audio'
            ? Music2
            : FileText
      : FolderOpen;

  const defaultLabel =
    allowedKinds.length === 1 && allowedKinds[0] === 'image'
      ? tr('Media Storage', 'مكتبة الوسائط', 'Mediaopslag', 'Medienspeicher')
      : allowedKinds.length === 1 && allowedKinds[0] === 'video'
        ? tr('Pick Video', 'اختر من الوسائط', 'Kies video', 'Video wählen')
        : allowedKinds.length === 1 && allowedKinds[0] === 'audio'
          ? tr('Pick Audio', 'اختر مقطع صوتي', 'Kies audio', 'Audio wählen')
          : tr('Media Storage', 'تخزين الوسائط', 'Mediaopslag', 'Medienspeicher');

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        className={className}
        style={className ? style : { ...defaultTriggerStyle, ...(disabled ? { opacity: 0.5, cursor: 'not-allowed' } : {}), ...style }}
        onClick={e => {
          e.preventDefault();
          e.stopPropagation();
          if (!disabled) setOpen(true);
        }}
      >
        <TriggerIcon size={13} />
        <span>{label || defaultLabel}</span>
      </button>

      <WorkspaceMediaPickerModal
        open={open}
        accept={accept}
        title={title}
        onClose={() => setOpen(false)}
        onSelect={item => {
          if (item.url) onSelectUrl?.(item.url, item);
          onSelectItem?.(item);
        }}
      />
    </>
  );
}
