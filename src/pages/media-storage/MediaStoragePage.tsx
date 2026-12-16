import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Archive,
  ArrowUpDown,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Copy,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Film,
  Filter,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  LayoutGrid,
  Link2,
  List as ListIcon,
  LoaderCircle,
  Music2,
  PauseCircle,
  Pencil,
  Play,
  Plus,
  Power,
  RotateCcw,
  Search,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import {
  downloadWorkspaceMediaItem,
  formatMediaTimestamp,
  MAX_MEDIA_UPLOAD_BYTES,
  mediaTimestampToMillis,
  toggleWorkspaceMediaActive,
  uploadWorkspaceMediaFile,
  useWorkspaceMediaStorage,
  type WorkspaceMediaItem,
  type WorkspaceMediaKind,
} from '../../backend/mediaStorage';
import { copyTextToClipboardReliable } from '../../backend/adminBusinessAssets';
import { matchesLocalizedSearch } from '../../utils/arabicSearch';
import { showToast } from '../../utils/toast';
import { useMediaText } from './mediaStorageI18n';
import { MediaSelect } from './MediaSelect';
import { MediaPreviewModal } from './MediaPreviewModal';
import {
  ACCEPTED_ALL_MEDIA_INPUT,
  MediaDeleteDialog,
  MediaEditModal,
  MediaUploadModal,
} from './MediaUploadEditModal';
import './media-storage.css';

type TypeFilterValue = 'all' | WorkspaceMediaKind;
type StatusFilterValue = 'all' | 'active' | 'inactive';
type SortValue = 'newest' | 'oldest' | 'name_asc' | 'size_desc' | 'size_asc';
type ViewMode = 'grid' | 'table';

export function renderMediaThumbVisual(item: WorkspaceMediaItem, compact = false) {
  const fmt = (item.fileFormat || 'FILE').toUpperCase();

  if (item.mediaType === 'image' && item.url) {
    return (
      <img
        src={item.url}
        alt={item.altText || item.name}
        loading="lazy"
        decoding="async"
      />
    );
  }

  if (item.mediaType === 'video') {
    const isDirectVideo =
      Boolean(item.url) &&
      !/youtu\.?be|youtube\.com|vimeo\.com/i.test(item.url) &&
      !item.url.includes('/product-access?');
    if (isDirectVideo && !compact) {
      return (
        <video
          src={item.url}
          muted
          playsInline
          preload="metadata"
        />
      );
    }
    return (
      <div className="ms-type-visual is-video">
        <Film size={compact ? 18 : 28} />
        {!compact && <small style={{ fontSize: 10.5, fontWeight: 700 }}>{fmt}</small>}
      </div>
    );
  }

  if (item.mediaType === 'audio') {
    return (
      <div className="ms-type-visual is-audio">
        <Music2 size={compact ? 18 : 26} />
        {!compact && (
          <div className="ms-audio-bars" aria-hidden="true">
            <span style={{ height: 7 }} />
            <span style={{ height: 14 }} />
            <span style={{ height: 10 }} />
            <span style={{ height: 17 }} />
            <span style={{ height: 11 }} />
            <span style={{ height: 15 }} />
            <span style={{ height: 8 }} />
          </div>
        )}
      </div>
    );
  }

  const isPdf = fmt === 'PDF';
  const isSheet = ['XLSX', 'XLS', 'CSV'].includes(fmt);
  const isZip = ['ZIP', 'RAR', '7Z'].includes(fmt);
  const cls = isPdf ? 'is-pdf' : isSheet ? 'is-sheet' : 'is-doc';
  const DocIcon = isSheet ? FileSpreadsheet : isZip ? Archive : FileText;

  return (
    <div className={`ms-type-visual ${cls}`}>
      <DocIcon size={compact ? 18 : 28} />
      {!compact && <small style={{ fontSize: 10.5, fontWeight: 800 }}>{fmt}</small>}
    </div>
  );
}

export const MediaStoragePage: React.FC = () => {
  const { dir, isRtl, locale, tr } = useMediaText();
  const { items, stats, loading, error } = useWorkspaceMediaStorage();

  // Search (debounced) & Filters
  const [rawSearch, setRawSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilterValue>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilterValue>('all');
  const [sortBy, setSortBy] = useState<SortValue>('newest');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [rowsPerPage, setRowsPerPage] = useState<number>(4);
  const [page, setPage] = useState<number>(1);

  // Modals & Drag state
  const [uploadOpen, setUploadOpen] = useState<false | 'file' | 'url'>(false);
  const [previewItem, setPreviewItem] = useState<WorkspaceMediaItem | null>(null);
  const [editItem, setEditItem] = useState<WorkspaceMediaItem | null>(null);
  const [deleteItem, setDeleteItem] = useState<WorkspaceMediaItem | null>(null);
  const [togglingId, setTogglingId] = useState<string>('');
  const [copiedId, setCopiedId] = useState<string>('');

  // Full-page quick drag-and-drop upload
  const [pageDragging, setPageDragging] = useState(false);
  const dragDepthRef = useRef(0);
  const quickUploadLock = useRef(false);
  const [quickUploading, setQuickUploading] = useState<{ active: boolean; pct: number; count: number }>({
    active: false,
    pct: 0,
    count: 0,
  });

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(rawSearch.trim());
    }, 200);
    return () => window.clearTimeout(t);
  }, [rawSearch]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, typeFilter, statusFilter, sortBy, rowsPerPage]);

  const hasActiveFilters =
    Boolean(rawSearch.trim()) || typeFilter !== 'all' || statusFilter !== 'all' || sortBy !== 'newest';

  const filteredItems = useMemo(() => {
    const filtered = items.filter(item => {
      if (typeFilter !== 'all' && item.mediaType !== typeFilter) return false;
      if (statusFilter === 'active' && !item.active) return false;
      if (statusFilter === 'inactive' && item.active) return false;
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

    return filtered.sort((a, b) => {
      if (sortBy === 'oldest') {
        return (
          mediaTimestampToMillis(a.updatedAt || a.createdAt) -
          mediaTimestampToMillis(b.updatedAt || b.createdAt)
        );
      }
      if (sortBy === 'name_asc') {
        return a.name.localeCompare(b.name, locale);
      }
      if (sortBy === 'size_desc') {
        return (b.fileSizeBytes || 0) - (a.fileSizeBytes || 0);
      }
      if (sortBy === 'size_asc') {
        return (a.fileSizeBytes || 0) - (b.fileSizeBytes || 0);
      }
      return (
        mediaTimestampToMillis(b.updatedAt || b.createdAt) -
        mediaTimestampToMillis(a.updatedAt || a.createdAt)
      );
    });
  }, [items, typeFilter, statusFilter, debouncedSearch, sortBy, locale]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / rowsPerPage));
  const safePage = Math.min(page, totalPages);
  const startIndex = (safePage - 1) * rowsPerPage;
  const paginatedItems = useMemo(
    () => filteredItems.slice(startIndex, startIndex + rowsPerPage),
    [filteredItems, startIndex, rowsPerPage],
  );

  const visiblePageNumbers = useMemo(() => {
    const pages: number[] = [];
    const start = Math.max(1, safePage - 2);
    const end = Math.min(totalPages, start + 4);
    for (let p = Math.max(1, end - 4); p <= end; p++) {
      pages.push(p);
    }
    return pages;
  }, [safePage, totalPages]);

  const handleToggleStatus = async (item: WorkspaceMediaItem) => {
    if (togglingId === item.id) return;
    setTogglingId(item.id);
    try {
      const next = !item.active;
      await toggleWorkspaceMediaActive(item, next);
      showToast.success(
        next
          ? tr(
              `"${item.name}" is now Active across workspace builders`,
              `تم تفعيل "${item.name}" ليظهر في جميع أدوات البناء`,
              `"${item.name}" is nu actief in builders`,
              `"${item.name}" ist jetzt in Buildern aktiv`,
            )
          : tr(
              `"${item.name}" deactivated — safely stored in Media Storage`,
              `تم إيقاف "${item.name}" مع الاحتفاظ به بأمان في تخزين الوسائط`,
              `"${item.name}" gedeactiveerd`,
              `"${item.name}" deaktiviert`,
            ),
      );
    } catch (err) {
      showToast.error(err instanceof Error ? err.message : 'Status update failed.');
    } finally {
      setTogglingId('');
    }
  };

  const handleCopyUrl = async (item: WorkspaceMediaItem) => {
    if (!item.url) return;
    await copyTextToClipboardReliable(item.url);
    setCopiedId(item.id);
    showToast.success(tr('Asset URL copied', 'تم نسخ رابط الملف', 'URL gekopieerd', 'URL kopiert'));
    window.setTimeout(() => setCopiedId(prev => (prev === item.id ? '' : prev)), 1600);
  };

  const handleQuickDropFiles = async (fileList: FileList | null) => {
    if (!fileList?.length || quickUploading.active || quickUploadLock.current) return;
    const files = Array.from(fileList).slice(0, 12);
    const oversized = files.find(f => f.size > MAX_MEDIA_UPLOAD_BYTES);
    if (oversized) {
      showToast.error(
        tr(
          `"${oversized.name}" exceeds the 100 MB limit.`,
          `الملف "${oversized.name}" يتجاوز الحد الأقصى 100 ميجابايت.`,
        ),
      );
      return;
    }

    setQuickUploading({ active: true, pct: 0, count: files.length });
    quickUploadLock.current = true;
    try {
      for (let i = 0; i < files.length; i++) {
        await uploadWorkspaceMediaFile(files[i], {
          active: true,
          onProgress: p => {
            const total = Math.round(((i + p / 100) / files.length) * 100);
            setQuickUploading({ active: true, pct: total, count: files.length });
          },
        });
      }
      showToast.success(
        files.length === 1
          ? tr('File uploaded to Media Storage', 'تم رفع الملف إلى تخزين الوسائط')
          : tr(
              `${files.length} files uploaded to Media Storage`,
              `تم رفع ${files.length} ملفات إلى تخزين الوسائط`,
            ),
      );
    } catch (err) {
      showToast.error(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setQuickUploading({ active: false, pct: 0, count: 0 });
      quickUploadLock.current = false;
    }
  };

  const mediaTypeLabel = (kind: WorkspaceMediaKind) => {
    if (kind === 'image') return tr('Image', 'صورة', 'Afbeelding', 'Bild');
    if (kind === 'video') return tr('Video', 'فيديو', 'Video', 'Video');
    if (kind === 'audio') return tr('Audio', 'صوت', 'Audio', 'Audio');
    return tr('File', 'ملف', 'Bestand', 'Datei');
  };

  return (
    <section
      className="ms-page"
      dir={dir}
      onDragEnter={e => {
        if (!e.dataTransfer?.types?.includes('Files') || uploadOpen) return;
        e.preventDefault();
        dragDepthRef.current += 1;
        setPageDragging(true);
      }}
      onDragOver={e => {
        if (!e.dataTransfer?.types?.includes('Files') || uploadOpen) return;
        e.preventDefault();
      }}
      onDragLeave={e => {
        if (uploadOpen) return;
        e.preventDefault();
        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
        if (dragDepthRef.current === 0) setPageDragging(false);
      }}
      onDrop={e => {
        // A drop already handled by the upload dialog's own drop zone must not upload again here.
        if (uploadOpen || e.defaultPrevented) return;
        e.preventDefault();
        dragDepthRef.current = 0;
        setPageDragging(false);
        if (e.dataTransfer?.files?.length) {
          void handleQuickDropFiles(e.dataTransfer.files);
        }
      }}
    >
      <AnimatePresence>
        {pageDragging && !uploadOpen && (
          <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            className="ms-drop-overlay"
          >
            <UploadCloud size={38} color="var(--ms-accent)" />
            <strong style={{ fontSize: 16 }}>
              {tr(
                'Drop files anywhere to upload directly to Media Storage',
                'أفلت الملفات في أي مكان لرفعها فوراً إلى تخزين الوسائط',
                'Laat bestanden los om direct te uploaden',
                'Dateien loslassen, um sie direkt hochzuladen',
              )}
            </strong>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 1. Compact Header Card */}
      <header className="ms-header-card">
        <div className="ms-header-title-group">
          <span className="ms-header-orb">
            <FolderOpen size={19} />
          </span>
          <div className="ms-header-copy">
            <h1>{tr('Media Storage', 'تخزين الوسائط', 'Mediaopslag', 'Medienspeicher')}</h1>
            <p>
              {tr(
                'Central library for images, videos, audio, and documents — reusable across Products, Bookings, Funnels, Websites & Forms.',
                'مكتبتك المركزية للصور والفيديو والصوت والملفات — جاهزة للاستخدام المباشر في المنتجات والحجوزات والفانل والمواقع والنماذج.',
                'Centrale bibliotheek voor afbeeldingen, video, audio en documenten in je werkruimte.',
                'Zentrale Bibliothek für Bilder, Videos, Audio und Dokumente in Ihrem Arbeitsbereich.',
              )}
            </p>
          </div>
        </div>

        <div className="ms-header-actions">
          <button
            type="button"
            className="ms-btn"
            onClick={() => setUploadOpen('url')}
          >
            <Link2 size={14} />
            <span>{tr('Add URL', 'إضافة رابط', 'URL toevoegen', 'URL hinzufügen')}</span>
          </button>
          <button
            type="button"
            className="ms-btn is-primary"
            onClick={() => setUploadOpen('file')}
          >
            <Plus size={15} strokeWidth={2.4} />
            <span>{tr('Upload Media', 'رفع وسائط', 'Media uploaden', 'Medien hochladen')}</span>
          </button>
        </div>
      </header>

      {/* 2. Compact KPI & Storage Strip */}
      <div className="ms-kpi-strip">
        <div className="ms-kpi-card">
          <div className="ms-kpi-meta">
            <span className="ms-kpi-label">
              {tr('Total Assets & Storage', 'إجمالي الوسائط والمساحة', 'Totaal & opslag', 'Gesamt & Speicher')}
            </span>
            <div className="ms-kpi-value-row">
              <strong className="ms-kpi-value">{stats.totalCount}</strong>
              <span className="ms-kpi-sub" dir="ltr">
                · {stats.totalSizeLabel}
              </span>
            </div>
          </div>
          <span className="ms-kpi-icon is-violet">
            <HardDrive size={17} />
          </span>
        </div>

        <div className="ms-kpi-card">
          <div className="ms-kpi-meta">
            <span className="ms-kpi-label">
              {tr('Active in Builders', 'نشط في الأدوات', 'Actief in builders', 'Aktiv in Buildern')}
            </span>
            <div className="ms-kpi-value-row">
              <strong className="ms-kpi-value">{stats.activeCount}</strong>
              {stats.inactiveCount > 0 && (
                <span className="ms-kpi-sub">
                  · {stats.inactiveCount} {tr('paused', 'متوقف', 'gepauzeerd', 'pausiert')}
                </span>
              )}
            </div>
          </div>
          <span className="ms-kpi-icon is-emerald">
            <CheckCircle2 size={17} />
          </span>
        </div>

        <div className="ms-kpi-card">
          <div className="ms-kpi-meta">
            <span className="ms-kpi-label">
              {tr('Images & Videos', 'الصور والفيديو', 'Afbeeldingen & video', 'Bilder & Videos')}
            </span>
            <div className="ms-kpi-value-row">
              <strong className="ms-kpi-value">{stats.imageCount}</strong>
              <span className="ms-kpi-sub">
                {tr('img', 'صور', 'afb.', 'Bilder')} · {stats.videoCount}{' '}
                {tr('vid', 'فيديو', 'video', 'Videos')}
              </span>
            </div>
          </div>
          <span className="ms-kpi-icon is-sky">
            <ImageIcon size={17} />
          </span>
        </div>

        <div className="ms-kpi-card">
          <div className="ms-kpi-meta">
            <span className="ms-kpi-label">
              {tr('Audio & Files', 'الصوت والملفات', 'Audio & bestanden', 'Audio & Dateien')}
            </span>
            <div className="ms-kpi-value-row">
              <strong className="ms-kpi-value">{stats.audioCount + stats.fileCount}</strong>
              <span className="ms-kpi-sub">
                {stats.audioCount} {tr('audio', 'صوت')} · {stats.fileCount}{' '}
                {tr('files', 'ملفات', 'best.', 'Dateien')}
              </span>
            </div>
          </div>
          <span className="ms-kpi-icon is-amber">
            <FileText size={17} />
          </span>
        </div>
      </div>

      {/* Live Quick-Drop Upload Progress */}
      {quickUploading.active && (
        <div className="ms-upload-progress-bar" role="status">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <LoaderCircle size={14} className="animate-spin" />
            {tr(
              `Uploading ${quickUploading.count} file(s) to Cloud Storage…`,
              `جارٍ رفع ${quickUploading.count} ملف إلى التخزين السحابي…`,
            )}{' '}
            {quickUploading.pct}%
          </span>
          <div className="ms-progress-track">
            <div className="ms-progress-fill" style={{ width: `${quickUploading.pct}%` }} />
          </div>
        </div>
      )}

      {/* 3. Single-Row Search, Dropdowns, Clear & View Switcher */}
      <div className="ms-toolbar">
        <div className="ms-toolbar-filters">
          <div className="ms-search-box">
            <Search size={14} color="var(--ms-text-muted)" />
            <input
              type="search"
              value={rawSearch}
              onChange={e => setRawSearch(e.target.value)}
              placeholder={tr(
                'Search by title, format, tag, or category…',
                'ابحث بالاسم أو الصيغة أو الوسم أو التصنيف…',
                'Zoek op titel, formaat of taal',
                'Nach Titel, Format oder Tag suchen…',
              )}
              aria-label={tr('Search media', 'البحث في الوسائط', 'Media zoeken', 'Medien durchsuchen')}
            />
            {rawSearch && (
              <button
                type="button"
                className="ms-search-clear"
                onClick={() => setRawSearch('')}
                aria-label={tr('Clear search', 'مسح البحث', 'Zoekopdracht wissen', 'Suche löschen')}
              >
                <X size={13} />
              </button>
            )}
          </div>

          <MediaSelect<TypeFilterValue>
            value={typeFilter}
            onChange={setTypeFilter}
            icon={Filter}
            isFiltered={typeFilter !== 'all'}
            ariaLabel={tr('Filter by media type', 'تصفية حسب النوع', 'Filteren op mediatype', 'Nach Medientyp filtern')}
            label={tr('Type', 'النوع', 'Type', 'Typ')}
            options={[
              {
                value: 'all',
                label: tr('All Types', 'الكل (جميع الأنواع)', 'Alle typen', 'Alle Typen'),
                badge: stats.totalCount,
              },
              {
                value: 'image',
                label: tr('Images', 'صور', 'Afbeeldingen', 'Bilder'),
                badge: stats.imageCount,
              },
              {
                value: 'video',
                label: tr('Videos', 'فيديو', 'Video’s', 'Videos'),
                badge: stats.videoCount,
              },
              {
                value: 'audio',
                label: tr('Audio', 'صوت', 'Audio', 'Audio'),
                badge: stats.audioCount,
              },
              {
                value: 'file',
                label: tr('Documents & Files', 'ملفات ومستندات', 'Bestanden', 'Dateien'),
                badge: stats.fileCount,
              },
            ]}
          />

          <MediaSelect<StatusFilterValue>
            value={statusFilter}
            onChange={setStatusFilter}
            isFiltered={statusFilter !== 'all'}
            ariaLabel={tr('Filter by status', 'تصفية حسب الحالة', 'Filteren op status', 'Nach Status filtern')}
            label={tr('Status', 'الحالة', 'Status', 'Status')}
            options={[
              { value: 'all', label: tr('All Statuses', 'كل الحالات', 'Alle statussen', 'Alle Status') },
              {
                value: 'active',
                label: tr('Active', 'نشط', 'Actief', 'Aktiv'),
                badge: stats.activeCount,
              },
              {
                value: 'inactive',
                label: tr('Deactivated', 'متوقف', 'Inactief', 'Deaktiviert'),
                badge: stats.inactiveCount,
              },
            ]}
          />

          <MediaSelect<SortValue>
            value={sortBy}
            onChange={setSortBy}
            icon={ArrowUpDown}
            isFiltered={sortBy !== 'newest'}
            ariaLabel={tr('Sort media', 'ترتيب الوسائط', 'Media sorteren', 'Medien sortieren')}
            label={tr('Sort', 'الترتيب', 'Sorteren', 'Sortieren')}
            options={[
              { value: 'newest', label: tr('Newest First', 'الأحدث أولاً', 'Nieuwste eerst', 'Neueste zuerst') },
              { value: 'oldest', label: tr('Oldest First', 'الأقدم أولاً', 'Oudste eerst', 'Älteste zuerst') },
              { value: 'name_asc', label: tr('Name (A–Z)', 'الاسم (أ–ي)', 'Naam (A–Z)', 'Name (A–Z)') },
              { value: 'size_desc', label: tr('Size (Largest)', 'الحجم (الأكبر)', 'Grootste eerst', 'Größte zuerst') },
              { value: 'size_asc', label: tr('Size (Smallest)', 'الحجم (الأصغر)', 'Kleinste eerst', 'Kleinste zuerst') },
            ]}
          />

          {hasActiveFilters && (
            <button
              type="button"
              className="ms-btn"
              onClick={() => {
                setRawSearch('');
                setDebouncedSearch('');
                setTypeFilter('all');
                setStatusFilter('all');
                setSortBy('newest');
              }}
            >
              <RotateCcw size={12} />
              <span>{tr('Clear Filters', 'مسح الفلاتر', 'Filters wissen', 'Filter zurücksetzen')}</span>
            </button>
          )}
        </div>

        {/* Grid / Table View Switcher */}
        <div
          className="ms-view-toggle"
          role="group"
          aria-label={tr('View mode', 'طريقة العرض', 'Weergave', 'Ansicht')}
        >
          <button
            type="button"
            className={`ms-view-btn${viewMode === 'grid' ? ' is-active' : ''}`}
            onClick={() => setViewMode('grid')}
            aria-pressed={viewMode === 'grid'}
            title={tr('Grid view', 'عرض شبكي', 'Rasterweergave', 'Rasteransicht')}
          >
            {viewMode === 'grid' && (
              <motion.span
                layoutId="msViewModePill"
                className="ms-view-pill"
                transition={{ type: 'spring', bounce: 0.18, duration: 0.35 }}
              />
            )}
            <LayoutGrid size={14} />
          </button>
          <button
            type="button"
            className={`ms-view-btn${viewMode === 'table' ? ' is-active' : ''}`}
            onClick={() => setViewMode('table')}
            aria-pressed={viewMode === 'table'}
            title={tr('Table view', 'عرض جدولي', 'Lijstweergave', 'Tabellenansicht')}
          >
            {viewMode === 'table' && (
              <motion.span
                layoutId="msViewModePill"
                className="ms-view-pill"
                transition={{ type: 'spring', bounce: 0.18, duration: 0.35 }}
              />
            )}
            <ListIcon size={14} />
          </button>
        </div>
      </div>

      {/* 4. Viewport Content Stage (Internally Scrollable + Fixed Compact Pagination) */}
      <div className="ms-viewport-stage">
        <div className="ms-scroll-area">
          {loading && items.length === 0 ? (
            <div className="ms-empty-state">
              <LoaderCircle size={28} className="animate-spin" color="var(--ms-accent)" />
              <p>
                {tr(
                  'Loading your Media Storage…',
                  'جارٍ تحميل مكتبة الوسائط…',
                  'Je mediaopslag wordt geladen…',
                  'Ihr Medienspeicher wird geladen…',
                )}
              </p>
            </div>
          ) : error && items.length === 0 ? (
            <div className="ms-empty-state">
              <p style={{ color: '#ef4444', fontWeight: 600 }}>{error}</p>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="ms-empty-state">
              <span className="ms-empty-orb">
                <UploadCloud size={24} />
              </span>
              <h3>
                {items.length === 0
                  ? tr(
                      'Your Media Storage is ready',
                      'مكتبة تخزين الوسائط جاهزة لاستقبال ملفاتك',
                      'Nog geen media',
                      'Noch keine Medien vorhanden',
                    )
                  : tr(
                      'No media items match your current filters',
                      'لا توجد وسائط مطابقة للفلاتر الحالية',
                      'Geen media gevonden voor deze filters',
                      'Keine Medien für diese Filter gefunden',
                    )}
              </h3>
              <p>
                {items.length === 0
                  ? tr(
                      'Upload images, promo videos, audio tracks, PDFs, or digital files once — and insert them anywhere across Products, Bookings, Funnels, Websites, and Forms.',
                      'ارفع الصور ومقاطع الفيديو والصوت وملفات PDF والملفات الرقمية مرة واحدة، واستخدمها بضغطة زر في المنتجات والحجوزات والفانل والمواقع والنماذج.',
                      'Upload afbeeldingen, video’s, audio en bestanden om ze overal in je werkruimte te hergebruiken.',
                      'Laden Sie Bilder, Videos, Audio und Dateien hoch, um sie überall wiederzuverwenden.',
                    )
                  : tr(
                      'Try clearing your search or switching the media type and status filters.',
                      'جرّب مسح الفلاتر أو تغيير نوع الوسائط وحالة التفعيل.',
                      'Probeer je zoekopdracht te wissen of pas het mediatype en de statusfilters aan.',
                      'Versuchen Sie, Ihre Suche zu löschen oder die Filter anzupassen.',
                    )}
              </p>
              <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                {items.length === 0 ? (
                  <>
                    <button
                      type="button"
                      className="ms-btn is-primary"
                      onClick={() => setUploadOpen('file')}
                    >
                      <UploadCloud size={14} />
                      <span>{tr('Upload First Media', 'رفع أول ملف وسائط', 'Eerste bestand uploaden', 'Erste Datei hochladen')}</span>
                    </button>
                    <button
                      type="button"
                      className="ms-btn"
                      onClick={() => setUploadOpen('url')}
                    >
                      <Link2 size={14} />
                      <span>{tr('Add External URL', 'إضافة رابط خارجي')}</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="ms-btn"
                    onClick={() => {
                      setRawSearch('');
                      setDebouncedSearch('');
                      setTypeFilter('all');
                      setStatusFilter('all');
                      setSortBy('newest');
                    }}
                  >
                    <RotateCcw size={13} />
                    <span>{tr('Reset Filters', 'مسح الفلاتر')}</span>
                  </button>
                )}
              </div>
            </div>
          ) : viewMode === 'grid' ? (
            <motion.div
              key="grid"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.16 }}
              className="ms-grid"
            >
              {paginatedItems.map(item => (
                <motion.article
                  key={item.id}
                  layout="position"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.16 }}
                  className={`ms-card${item.active ? '' : ' is-inactive'}`}
                >
                  <div
                    className="ms-card-thumb"
                    onClick={() => setPreviewItem(item)}
                    role="button"
                    tabIndex={0}
                    aria-label={`${tr('Preview', 'معاينة')} ${item.name}`}
                    onKeyDown={e => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setPreviewItem(item);
                      }
                    }}
                  >
                    {renderMediaThumbVisual(item)}

                    <div className="ms-card-badges-top">
                      <span className="ms-format-pill" dir="ltr">
                        {item.fileFormat}
                      </span>
                      <span
                        className={`ms-status-pill ${item.active ? 'is-active' : 'is-inactive'}`}
                      >
                        {item.active ? (
                          <CheckCircle2 size={10} />
                        ) : (
                          <PauseCircle size={10} />
                        )}
                        <span>
                          {item.active
                            ? tr('Active', 'نشط', 'Actief', 'Aktiv')
                            : tr('Inactive', 'متوقف', 'Inactief', 'Inaktiv')}
                        </span>
                      </span>
                    </div>

                    {item.duration && (
                      <span className="ms-duration-pill" dir="ltr">
                        {item.duration}
                      </span>
                    )}

                    <div className="ms-card-thumb-overlay">
                      <span className="ms-thumb-play-circle">
                        {item.mediaType === 'video' || item.mediaType === 'audio' ? (
                          <Play size={16} fill="currentColor" />
                        ) : (
                          <Eye size={17} />
                        )}
                      </span>
                    </div>
                  </div>

                  <div className="ms-card-body">
                    <strong className="ms-card-title" title={item.name}>
                      {item.name}
                    </strong>
                    <div className="ms-card-specs">
                      <span>{mediaTypeLabel(item.mediaType)}</span>
                      <span>·</span>
                      <span dir="ltr">{item.fileSizeLabel}</span>
                      {item.dimensions && (
                        <>
                          <span>·</span>
                          <span dir="ltr">{item.dimensions}</span>
                        </>
                      )}
                    </div>
                    {(item.category || item.tags.length > 0) && (
                      <div className="ms-card-tags">
                        {item.category && <span className="ms-tag-chip">{item.category}</span>}
                        {item.tags.slice(0, 2).map(tag => (
                          <span key={tag} className="ms-tag-chip">
                            #{tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <footer className="ms-card-actions">
                    <button
                      type="button"
                      className={`ms-toggle-btn ${item.active ? 'is-active' : 'is-inactive'}`}
                      disabled={togglingId === item.id}
                      onClick={() => void handleToggleStatus(item)}
                      title={
                        item.active
                          ? tr('Deactivate from builders', 'إيقاف من أدوات البناء', 'Deactiveren', 'Deaktivieren')
                          : tr('Activate for builders', 'تفعيل في أدوات البناء', 'Activeren', 'Aktivieren')
                      }
                    >
                      <Power size={11} />
                      <span>
                        {item.active
                          ? tr('Active', 'نشط', 'Actief', 'Aktiv')
                          : tr('Activate', 'تفعيل', 'Activeren', 'Aktivieren')}
                      </span>
                    </button>

                    <div className="ms-action-group">
                      <button
                        type="button"
                        className="ms-icon-btn"
                        onClick={() => setPreviewItem(item)}
                        title={tr('Preview', 'معاينة', 'Voorbeeld', 'Vorschau')}
                        aria-label={`${tr('Preview', 'معاينة')} ${item.name}`}
                      >
                        <Eye size={14} />
                      </button>
                      <button
                        type="button"
                        className="ms-icon-btn"
                        onClick={() => setEditItem(item)}
                        title={tr('Edit', 'تعديل', 'Bewerken', 'Bearbeiten')}
                        aria-label={`${tr('Edit', 'تعديل')} ${item.name}`}
                      >
                        <Pencil size={13.5} />
                      </button>
                      {item.url && !item.url.startsWith('data:') && (
                        <button
                          type="button"
                          className="ms-icon-btn"
                          onClick={() => void handleCopyUrl(item)}
                          title={tr('Copy URL', 'نسخ الرابط', 'URL kopiëren', 'URL kopieren')}
                          aria-label={`${tr('Copy URL', 'نسخ الرابط')} ${item.name}`}
                        >
                          {copiedId === item.id ? (
                            <Check size={13.5} color="#10b981" />
                          ) : (
                            <Copy size={13.5} />
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        className="ms-icon-btn is-danger"
                        onClick={() => setDeleteItem(item)}
                        title={tr('Delete', 'حذف', 'Verwijderen', 'Löschen')}
                        aria-label={`${tr('Delete', 'حذف')} ${item.name}`}
                      >
                        <Trash2 size={13.5} />
                      </button>
                    </div>
                  </footer>
                </motion.article>
              ))}
            </motion.div>
          ) : (
            <motion.div
              key="table"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.16 }}
              className="ms-table-wrap"
            >
              <table className="ms-table">
                <thead>
                  <tr>
                    <th>{tr('Media Item', 'عنصر الوسائط', 'Media-item', 'Medienelement')}</th>
                    <th>{tr('Type & Format', 'النوع والصيغة', 'Type & formaat', 'Typ & Format')}</th>
                    <th>{tr('Size / Specs', 'الحجم والأبعاد', 'Grootte', 'Größe')}</th>
                    <th>{tr('Status', 'الحالة', 'Status', 'Status')}</th>
                    <th>{tr('Added', 'تاريخ الإضافة', 'Toegevoegd', 'Hinzugefügt')}</th>
                    <th style={{ textAlign: 'end' }}>
                      {tr('Actions', 'الإجراءات', 'Acties', 'Aktionen')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedItems.map(item => (
                    <tr key={item.id} style={{ opacity: item.active ? 1 : 0.78 }}>
                      <td>
                        <div className="ms-table-item-cell">
                          <div
                            className="ms-table-thumb"
                            onClick={() => setPreviewItem(item)}
                            title={tr('Preview', 'معاينة')}
                          >
                            {renderMediaThumbVisual(item, true)}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <strong
                              style={{
                                display: 'block',
                                color: 'var(--ms-text)',
                                fontSize: 12.5,
                                maxWidth: 260,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {item.name}
                            </strong>
                            {(item.category || item.tags.length > 0) && (
                              <div className="ms-card-tags">
                                {item.category && (
                                  <span className="ms-tag-chip">{item.category}</span>
                                )}
                                {item.tags.slice(0, 2).map(tag => (
                                  <span key={tag} className="ms-tag-chip">
                                    #{tag}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td>
                        <span style={{ fontWeight: 600 }}>{mediaTypeLabel(item.mediaType)}</span>{' '}
                        <small style={{ color: 'var(--ms-text-muted)' }} dir="ltr">
                          ({item.fileFormat})
                        </small>
                      </td>
                      <td dir="ltr" style={{ whiteSpace: 'nowrap' }}>
                        {[item.fileSizeLabel, item.dimensions, item.duration]
                          .filter(Boolean)
                          .join(' · ')}
                      </td>
                      <td>
                        <button
                          type="button"
                          className={`ms-toggle-btn ${item.active ? 'is-active' : 'is-inactive'}`}
                          disabled={togglingId === item.id}
                          onClick={() => void handleToggleStatus(item)}
                        >
                          <Power size={11} />
                          <span>
                            {item.active
                              ? tr('Active', 'نشط', 'Actief', 'Aktiv')
                              : tr('Inactive', 'متوقف', 'Inactief', 'Inaktiv')}
                          </span>
                        </button>
                      </td>
                      <td style={{ whiteSpace: 'nowrap', fontSize: 11.5 }}>
                        {formatMediaTimestamp(item.createdAt, locale)}
                      </td>
                      <td>
                        <div
                          className="ms-action-group"
                          style={{ justifyContent: 'flex-end', width: '100%' }}
                        >
                          <button
                            type="button"
                            className="ms-icon-btn"
                            onClick={() => setPreviewItem(item)}
                            title={tr('Preview', 'معاينة', 'Voorbeeld', 'Vorschau')}
                          >
                            <Eye size={14} />
                          </button>
                          <button
                            type="button"
                            className="ms-icon-btn"
                            onClick={() => setEditItem(item)}
                            title={tr('Edit', 'تعديل', 'Bewerken', 'Bearbeiten')}
                          >
                            <Pencil size={13.5} />
                          </button>
                          {item.url && !item.url.startsWith('data:') && (
                            <button
                              type="button"
                              className="ms-icon-btn"
                              onClick={() => void handleCopyUrl(item)}
                              title={tr('Copy URL', 'نسخ الرابط')}
                            >
                              {copiedId === item.id ? (
                                <Check size={13.5} color="#10b981" />
                              ) : (
                                <Copy size={13.5} />
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            className="ms-icon-btn"
                            onClick={() => void downloadWorkspaceMediaItem(item)}
                            title={tr('Download', 'تحميل', 'Downloaden', 'Herunterladen')}
                          >
                            <Download size={13.5} />
                          </button>
                          <button
                            type="button"
                            className="ms-icon-btn is-danger"
                            onClick={() => setDeleteItem(item)}
                            title={tr('Delete', 'حذف', 'Verwijderen', 'Löschen')}
                          >
                            <Trash2 size={13.5} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </motion.div>
          )}
        </div>

        {/* 5. Compact RTL/LTR-Aware Pagination Footer */}
        {filteredItems.length > 0 && (
          <footer className="ms-pagination-bar">
            <div className="ms-pagination-left">
              <span>
                {tr(
                  `Showing ${startIndex + 1}–${Math.min(startIndex + rowsPerPage, filteredItems.length)} of ${filteredItems.length}`,
                  `عرض ${startIndex + 1}–${Math.min(startIndex + rowsPerPage, filteredItems.length)} من أصل ${filteredItems.length}`,
                  `${startIndex + 1}–${Math.min(startIndex + rowsPerPage, filteredItems.length)} van ${filteredItems.length}`,
                  `${startIndex + 1}–${Math.min(startIndex + rowsPerPage, filteredItems.length)} von ${filteredItems.length}`,
                )}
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
                title={tr('First page', 'الصفحة الأولى', 'Eerste pagina', 'Erste Seite')}
                aria-label={tr('First page', 'الصفحة الأولى')}
              >
                {isRtl ? <ChevronsRight size={14} /> : <ChevronsLeft size={14} />}
              </button>

              <button
                type="button"
                className="ms-page-btn"
                disabled={safePage <= 1}
                onClick={() => setPage(p => Math.max(1, p - 1))}
                title={tr('Previous page', 'الصفحة السابقة', 'Vorige pagina', 'Vorherige Seite')}
                aria-label={tr('Previous page', 'الصفحة السابقة')}
              >
                {isRtl ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
              </button>

              {visiblePageNumbers.map(num => (
                <button
                  key={num}
                  type="button"
                  className={`ms-page-btn${num === safePage ? ' is-active' : ''}`}
                  onClick={() => setPage(num)}
                >
                  {num}
                </button>
              ))}

              <button
                type="button"
                className="ms-page-btn"
                disabled={safePage >= totalPages}
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                title={tr('Next page', 'الصفحة التالية', 'Volgende pagina', 'Nächste Seite')}
                aria-label={tr('Next page', 'الصفحة التالية')}
              >
                {isRtl ? <ChevronLeft size={14} /> : <ChevronRight size={14} />}
              </button>

              <button
                type="button"
                className="ms-page-btn"
                disabled={safePage >= totalPages}
                onClick={() => setPage(totalPages)}
                title={tr('Last page', 'الصفحة الأخيرة', 'Laatste pagina', 'Letzte Seite')}
                aria-label={tr('Last page', 'الصفحة الأخيرة')}
              >
                {isRtl ? <ChevronsLeft size={14} /> : <ChevronsRight size={14} />}
              </button>
            </div>
          </footer>
        )}
      </div>

      {/* Upload, Preview, Edit & Delete Modals */}
      <MediaUploadModal
        open={Boolean(uploadOpen)}
        initialMode={uploadOpen || 'file'}
        acceptInput={ACCEPTED_ALL_MEDIA_INPUT}
        onClose={() => setUploadOpen(false)}
      />

      <MediaPreviewModal
        item={previewItem}
        onClose={() => setPreviewItem(null)}
      />

      <MediaEditModal
        item={editItem}
        onClose={() => setEditItem(null)}
      />

      <MediaDeleteDialog
        item={deleteItem}
        onClose={() => setDeleteItem(null)}
      />
    </section>
  );
};

export default MediaStoragePage;
