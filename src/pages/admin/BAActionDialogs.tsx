import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  Check,
  CopyPlus,
  Download,
  FileCode2,
  FileJson,
  FileSpreadsheet,
  FileText,
  LoaderCircle,
  MoreHorizontal,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import {
  downloadBusinessAssetFile,
  exportTableRowsToCsv,
  exportTableRowsToJson,
  formatBrandPaletteCss,
  formatKnowledgeResourceMarkdown,
  formatKnowledgeResourcePlainText,
  sanitizeExportFilename,
  triggerBlobDownload,
  type AdminBusinessAssetRecord,
} from '../../backend/adminBusinessAssets';
import { useBAText } from './businessAssetsI18n';
import { showToast } from '../../utils/toast';
import { backendError } from '../../backend/firebase';

function isDocumentDark(anchorEl?: HTMLElement | null): boolean {
  if (typeof document === 'undefined') return false;
  const html = document.documentElement;
  if (
    html.classList.contains('dark') ||
    html.getAttribute('data-theme') === 'dark' ||
    document.body?.classList.contains('dark') ||
    document.body?.getAttribute('data-theme') === 'dark'
  ) {
    return true;
  }
  if (anchorEl?.closest('.dark, [data-theme="dark"]')) {
    return true;
  }
  return false;
}

function computePortalMenuCoords(
  triggerEl: HTMLElement,
  menuEl: HTMLElement | null,
  dir: 'rtl' | 'ltr',
): { top: number; left: number } {
  const rect = triggerEl.getBoundingClientRect();
  const menuWidth = menuEl?.offsetWidth || 236;
  const menuHeight = menuEl?.offsetHeight || 228;
  const margin = 12;
  const viewportW = document.documentElement.clientWidth || window.innerWidth;
  const viewportH = document.documentElement.clientHeight || window.innerHeight;

  // Vertical placement: prefer directly below trigger; flip above if clipped by viewport bottom
  const spaceBelow = viewportH - rect.bottom - margin;
  const spaceAbove = rect.top - margin;
  let top = rect.bottom + 6;
  if (spaceBelow < menuHeight && spaceAbove > spaceBelow) {
    top = Math.max(margin, rect.top - menuHeight - 6);
  } else if (top + menuHeight > viewportH - margin) {
    top = Math.max(margin, viewportH - menuHeight - margin);
  }

  // Horizontal placement: anchor right beside/under the clicked "..." trigger in both RTL and LTR
  let left = dir === 'rtl' ? rect.left : rect.right - menuWidth;
  if (left + menuWidth > viewportW - margin) {
    left = Math.max(margin, Math.min(rect.right - menuWidth, viewportW - menuWidth - margin));
  }
  if (left < margin) {
    left = Math.min(Math.max(margin, rect.left), Math.max(margin, viewportW - menuWidth - margin));
  }

  return { top: Math.round(top), left: Math.round(left) };
}

/* ==========================================================================
   1. BAActionsMenu — Viewport-aware Portal Dropdown Menu (Never Clipped!)
   ========================================================================== */
export function BAActionsMenu({
  children,
  label,
}: {
  children: (close: () => void) => React.ReactNode;
  label: string;
}) {
  const { dir } = useBAText();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });
  const [dark, setDark] = useState(false);
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);

  const updatePosition = useCallback(() => {
    const triggerEl = triggerRef.current;
    if (!triggerEl) return;
    setCoords(computePortalMenuCoords(triggerEl, menuRef.current, dir));
  }, [dir]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const raf = window.requestAnimationFrame(updatePosition);
    return () => window.cancelAnimationFrame(raf);
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: Event) => {
      const target = e.target as Node | null;
      if (
        target &&
        (triggerRef.current?.contains(target) || menuRef.current?.contains(target))
      ) {
        return;
      }
      setOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onViewportChange = () => updatePosition();

    document.addEventListener('pointerdown', onOutside);
    window.addEventListener('keydown', onEsc);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);
    return () => {
      document.removeEventListener('pointerdown', onOutside);
      window.removeEventListener('keydown', onEsc);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [open, updatePosition]);

  return (
    <div className="ba-menu-anchor">
      <button
        ref={triggerRef}
        type="button"
        className="ba-dots-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        onPointerDown={e => e.stopPropagation()}
        onMouseDown={e => e.stopPropagation()}
        onClick={e => {
          e.preventDefault();
          e.stopPropagation();
          if (open) {
            setOpen(false);
            return;
          }
          const triggerEl = e.currentTarget;
          setCoords(computePortalMenuCoords(triggerEl, null, dir));
          setDark(isDocumentDark(triggerEl));
          setPortalTarget(triggerEl.closest('dialog') ?? document.body);
          setOpen(true);
        }}
      >
        <MoreHorizontal size={16} />
      </button>

      {open &&
        portalTarget &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            dir={dir}
            className={`ba-portal-actions-menu ${dark ? 'is-dark' : ''}`}
            style={{
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              right: 'auto',
              bottom: 'auto',
            }}
            onPointerDown={e => e.stopPropagation()}
            onMouseDown={e => e.stopPropagation()}
            onClick={e => e.stopPropagation()}
          >
            {children(() => setOpen(false))}
          </div>,
          portalTarget,
        )}
    </div>
  );
}

/* ==========================================================================
   2. BADeleteConfirmDialog — Professional Delete Confirmation Modal
   ========================================================================== */
export interface DeleteConfirmTarget {
  id: string;
  title: string;
  typeLabel: string;
  subtitle?: string;
  onConfirm: () => Promise<void>;
}

export function BADeleteConfirmDialog({
  target,
  onClose,
}: {
  target: DeleteConfirmTarget | null;
  onClose: () => void;
}) {
  const { dir, tr, t } = useBAText();
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setDeleting(false);
    setError('');
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [target, deleting, onClose]);

  if (!target || typeof document === 'undefined') return null;

  const handleConfirm = async () => {
    if (deleting) return;
    setError('');
    setDeleting(true);
    try {
      await target.onConfirm();
      onClose();
    } catch (err) {
      setError(backendError(err));
      setDeleting(false);
    }
  };

  return createPortal(
    <div
      className="ba-modal-backdrop is-top-dialog"
      dir={dir}
      onMouseDown={e => {
        if (e.target === e.currentTarget && !deleting) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 10 }}
        transition={{ duration: 0.16, ease: 'easeOut' }}
        className="ba-modal-dialog is-compact"
        role="alertdialog"
        aria-modal="true"
        onMouseDown={e => e.stopPropagation()}
      >
        <header className="ba-modal-header">
          <div className="ba-modal-header-left">
            <span className="ba-modal-icon is-danger">
              <AlertTriangle size={19} />
            </span>
            <div>
              <h2>
                {tr(
                  'Confirm Permanent Deletion',
                  'تأكيد حذف العنصر نهائياً',
                  'Definitief verwijderen bevestigen',
                  'Endgültiges Löschen bestätigen',
                )}
              </h2>
              <p>
                {tr(
                  'This action permanently removes the item from Business Assets and cannot be undone.',
                  'سيتم حذف هذا العنصر نهائياً من أصول الأعمال ولا يمكن التراجع عن هذا الإجراء.',
                  'Dit item wordt definitief verwijderd uit Bedrijfsmiddelen.',
                  'Dieses Element wird dauerhaft aus den Geschäftsressourcen gelöscht.',
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="ba-icon-btn"
            disabled={deleting}
            onClick={onClose}
            aria-label={tr('Close', 'إغلاق')}
          >
            <X size={17} />
          </button>
        </header>

        <div className="ba-modal-body">
          <div className="ba-confirm-target-box">
            <div className="ba-confirm-target-top">
              <strong>{target.title}</strong>
              <span className="ba-media-tag">{target.typeLabel}</span>
            </div>
            {target.subtitle && <small dir="auto">{target.subtitle}</small>}
          </div>

          {error && (
            <div className="ba-inline-error" role="alert">
              {error}
            </div>
          )}

          <div className="ba-modal-footer-inline">
            <button
              type="button"
              className="ba-btn subtle"
              disabled={deleting}
              onClick={onClose}
            >
              {tr('Cancel', 'إلغاء', 'Annuleren', 'Abbrechen')}
            </button>
            <button
              type="button"
              className="ba-btn danger-solid"
              disabled={deleting}
              onClick={() => void handleConfirm()}
            >
              {deleting ? (
                <>
                  <LoaderCircle size={15} className="animate-spin" />
                  <span>
                    {tr('Deleting...', 'جارٍ الحذف...', 'Verwijderen...', 'Wird gelöscht...')}
                  </span>
                </>
              ) : (
                <>
                  <Trash2 size={15} />
                  <span>{t('remove')}</span>
                </>
              )}
            </button>
          </div>
        </div>
      </motion.div>
    </div>,
    document.body,
  );
}

/* ==========================================================================
   3. BADuplicateAssetDialog — Duplicate Any Business Asset with Custom Title
   ========================================================================== */
export function BADuplicateAssetDialog({
  record,
  onConfirmDuplicate,
  onClose,
}: {
  record: AdminBusinessAssetRecord | null;
  onConfirmDuplicate: (
    record: AdminBusinessAssetRecord,
    customTitle: string,
  ) => Promise<void>;
  onClose: () => void;
}) {
  const { ar, dir, tr } = useBAText();
  const [customTitle, setCustomTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!record) return;
    const base = ar && record.title_ar ? record.title_ar : record.name;
    setCustomTitle(ar ? `${base} (نسخة)` : `${base} (Copy)`);
    setSaving(false);
    setError('');
  }, [record, ar]);

  useEffect(() => {
    if (!record) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [record, saving, onClose]);

  if (!record || typeof document === 'undefined') return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !customTitle.trim()) return;
    setError('');
    setSaving(true);
    try {
      await onConfirmDuplicate(record, customTitle.trim());
      onClose();
    } catch (err) {
      setError(backendError(err));
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="ba-modal-backdrop is-top-dialog"
      dir={dir}
      onMouseDown={e => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 10 }}
        transition={{ duration: 0.16, ease: 'easeOut' }}
        className="ba-modal-dialog is-compact"
        role="dialog"
        aria-modal="true"
        onMouseDown={e => e.stopPropagation()}
      >
        <header className="ba-modal-header">
          <div className="ba-modal-header-left">
            <span className="ba-modal-icon">
              <CopyPlus size={19} />
            </span>
            <div>
              <h2>
                {tr(
                  'Duplicate Business Asset',
                  'نسخ وتكرار العنصر في أصول الأعمال',
                  'Item dupliceren',
                  'Element duplizieren',
                )}
              </h2>
              <p>
                {tr(
                  'Choose a distinct title for the new duplicate copy before saving.',
                  'حدد اسماً واضحاً للنسخة الجديدة قبل حفظها في أصول الأعمال.',
                  'Kies een titel voor de nieuwe kopie.',
                  'Wählen Sie einen Namen für die neue Kopie.',
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="ba-icon-btn"
            disabled={saving}
            onClick={onClose}
            aria-label={tr('Close', 'إغلاق')}
          >
            <X size={17} />
          </button>
        </header>

        <form onSubmit={e => void handleSubmit(e)} className="ba-modal-body">
          <label className="ba-field">
            <span>
              {tr(
                'Duplicate Copy Title *',
                'اسم النسخة الجديدة *',
                'Titel van kopie *',
                'Titel der Kopie *',
              )}
            </span>
            <input
              required
              autoFocus
              value={customTitle}
              onChange={e => setCustomTitle(e.target.value)}
              maxLength={180}
            />
          </label>

          {error && (
            <div className="ba-inline-error" role="alert">
              {error}
            </div>
          )}

          <div className="ba-modal-footer-inline">
            <button
              type="button"
              className="ba-btn subtle"
              disabled={saving}
              onClick={onClose}
            >
              {tr('Cancel', 'إلغاء', 'Annuleren', 'Abbrechen')}
            </button>
            <button
              type="submit"
              className="ba-btn primary"
              disabled={saving || !customTitle.trim()}
            >
              {saving ? (
                <>
                  <LoaderCircle size={15} className="animate-spin" />
                  <span>{tr('Duplicating...', 'جارٍ النسخ...')}</span>
                </>
              ) : (
                <>
                  <CopyPlus size={15} />
                  <span>
                    {tr(
                      'Create Duplicate',
                      'إنشاء نسخة مطابقة',
                      'Kopie maken',
                      'Kopie erstellen',
                    )}
                  </span>
                </>
              )}
            </button>
          </div>
        </form>
      </motion.div>
    </div>,
    document.body,
  );
}

/* ==========================================================================
   4. BARenameAssetDialog — Quick Edit Title & Workspace for Digital Assets
   ========================================================================== */
export function BARenameAssetDialog({
  record,
  onSave,
  onClose,
}: {
  record: AdminBusinessAssetRecord | null;
  onSave: (
    record: AdminBusinessAssetRecord,
    newTitle: string,
    workspaceLabel: string,
  ) => Promise<void>;
  onClose: () => void;
}) {
  const { ar, dir, tr } = useBAText();
  const [title, setTitle] = useState('');
  const [workspace, setWorkspace] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!record) return;
    setTitle(ar && record.title_ar ? record.title_ar : record.name);
    setWorkspace(record.workspaceLabel || '');
    setSaving(false);
    setError('');
  }, [record, ar]);

  if (!record || typeof document === 'undefined') return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !title.trim()) return;
    setError('');
    setSaving(true);
    try {
      await onSave(record, title.trim(), workspace.trim());
      onClose();
    } catch (err) {
      setError(backendError(err));
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="ba-modal-backdrop is-top-dialog"
      dir={dir}
      onMouseDown={e => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.16, ease: 'easeOut' }}
        className="ba-modal-dialog is-compact"
        role="dialog"
        aria-modal="true"
        onMouseDown={e => e.stopPropagation()}
      >
        <header className="ba-modal-header">
          <div className="ba-modal-header-left">
            <span className="ba-modal-icon">
              <Pencil size={18} />
            </span>
            <div>
              <h2>{tr('Edit Asset Title & Label', 'تعديل اسم الأصل والمساحة')}</h2>
              <p>
                {tr(
                  'Updates the asset title and workspace label immediately.',
                  'يتم تحديث الاسم والتصنيف مباشرة في أصول الأعمال.',
                  'Werkt de naam direct bij in Bedrijfsmiddelen.',
                  'Aktualisiert den Namen sofort in den Geschäftsressourcen.',
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="ba-icon-btn"
            disabled={saving}
            onClick={onClose}
            aria-label={tr('Close', 'إغلاق')}
          >
            <X size={17} />
          </button>
        </header>

        <form onSubmit={e => void handleSubmit(e)} className="ba-modal-body">
          <label className="ba-field">
            <span>{tr('Asset Title *', 'اسم الأصل *')}</span>
            <input
              required
              autoFocus
              value={title}
              onChange={e => setTitle(e.target.value)}
              maxLength={180}
            />
          </label>
          <label className="ba-field">
            <span>{tr('Workspace / Category Label', 'مساحة العمل / التصنيف')}</span>
            <input
              value={workspace}
              onChange={e => setWorkspace(e.target.value)}
              maxLength={80}
            />
          </label>
          {error && (
            <div className="ba-inline-error" role="alert">
              {error}
            </div>
          )}
          <div className="ba-modal-footer-inline">
            <button
              type="button"
              className="ba-btn subtle"
              disabled={saving}
              onClick={onClose}
            >
              {tr('Cancel', 'إلغاء')}
            </button>
            <button
              type="submit"
              className="ba-btn primary"
              disabled={saving || !title.trim()}
            >
              {saving ? (
                <LoaderCircle size={15} className="animate-spin" />
              ) : (
                <Check size={15} />
              )}
              <span>{tr('Save Changes', 'حفظ التعديلات')}</span>
            </button>
          </div>
        </form>
      </motion.div>
    </div>,
    document.body,
  );
}

/* ==========================================================================
   5. BAAssetExportDialog — Single Item Export with Customizable Title/Name
   ========================================================================== */
export function BAAssetExportDialog({
  record,
  onClose,
}: {
  record: AdminBusinessAssetRecord | null;
  onClose: () => void;
}) {
  const { ar, dir, tr } = useBAText();
  const [customTitle, setCustomTitle] = useState('');
  const [format, setFormat] = useState<'md' | 'txt' | 'json' | 'css' | 'file'>('json');

  useEffect(() => {
    if (!record) return;
    const base = ar && record.title_ar ? record.title_ar : record.name;
    setCustomTitle(base);
    if (record.kind === 'knowledge') {
      setFormat('md');
    } else if (record.kind === 'media' && record.mediaSubtype === 'palette') {
      setFormat('css');
    } else if (record.kind === 'media' && record.url) {
      setFormat('file');
    } else {
      setFormat('json');
    }
  }, [record, ar]);

  useEffect(() => {
    if (!record) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [record, onClose]);

  if (!record || typeof document === 'undefined') return null;

  const availableFormats: Array<{
    id: 'md' | 'txt' | 'json' | 'css' | 'file';
    label: string;
    desc: string;
    Icon: React.ElementType;
  }> =
    record.kind === 'knowledge'
      ? [
          ...(record.externalUrl || record.url || record.storagePath
            ? [
                {
                  id: 'file' as const,
                  label: tr('Original Attached File', 'تنزيل الملف المرفق الأصلي'),
                  desc: `${record.sourceFileName || record.fileFormat || 'FILE'}${record.sourceFileSizeLabel ? ` · ${record.sourceFileSizeLabel}` : ''}`,
                  Icon: Download,
                },
              ]
            : []),
          {
            id: 'md' as const,
            label: tr('Markdown (.md)', 'مستند Markdown (.md)'),
            desc: tr('Structured headings, sections & FAQs', 'عناوين وأقسام وأسئلة منسقة'),
            Icon: FileText,
          },
          {
            id: 'txt' as const,
            label: tr('Plain Text (.txt)', 'ملف نصي (.txt)'),
            desc: tr('Clean plain text ready to paste', 'نص نظيف جاهز للنسخ واللصق'),
            Icon: FileText,
          },
          {
            id: 'json' as const,
            label: tr('Portable JSON (.json)', 'حزمة بيانات (.json)'),
            desc: tr('Complete structured schema backup', 'نسخة مهيكلة كاملة بجميع الحقول'),
            Icon: FileJson,
          },
        ]
      : record.kind === 'media' && record.mediaSubtype === 'palette'
        ? [
            {
              id: 'css',
              label: tr('CSS Design Tokens (.css)', 'متغيرات ألوان وخطوط (.css)'),
              desc: tr(':root HEX & font variables', 'متغيرات جاهزة للتصميم والمواقع'),
              Icon: FileCode2,
            },
            {
              id: 'json',
              label: tr('Brand Kit JSON (.json)', 'ملف هوية لونية (.json)'),
              desc: tr('Swatches, fonts & usage metadata', 'الألوان والخطوط والوسوم كاملة'),
              Icon: FileJson,
            },
          ]
        : record.kind === 'media'
          ? [
              ...(record.url
                ? [
                    {
                      id: 'file' as const,
                      label: tr('Original Media File', 'تنزيل ملف الوسائط الأصلي'),
                      desc: `${record.fileFormat || 'FILE'}${record.fileSizeLabel ? ` · ${record.fileSizeLabel}` : ''}`,
                      Icon: Download,
                    },
                  ]
                : []),
              {
                id: 'json',
                label: tr('Asset Manifest (.json)', 'حزمة بيانات الأصل (.json)'),
                desc: tr('Title, URL, alt text, role & tags', 'العنوان والرابط والوسوم والنص البديل'),
                Icon: FileJson,
              },
            ]
          : [
              {
                id: 'json',
                label: tr('Asset Blueprint (.json)', 'حزمة القالب والأصل (.json)'),
                desc: tr('Complete pages, design & metadata', 'الصفحات والتصميم والإعدادات كاملة'),
                Icon: FileJson,
              },
            ];

  const handleExport = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = customTitle.trim() || record.name;
    const safeFile = sanitizeExportFilename(cleanTitle, record.kind);

    if (format === 'md') {
      const md = formatKnowledgeResourceMarkdown(record, cleanTitle);
      triggerBlobDownload(
        new Blob([md], { type: 'text/markdown;charset=utf-8;' }),
        `${safeFile}.md`,
      );
    } else if (format === 'txt') {
      const txt = formatKnowledgeResourcePlainText(record, cleanTitle);
      triggerBlobDownload(
        new Blob([txt], { type: 'text/plain;charset=utf-8;' }),
        `${safeFile}.txt`,
      );
    } else if (format === 'css') {
      const css = formatBrandPaletteCss(record, cleanTitle);
      triggerBlobDownload(
        new Blob([css], { type: 'text/css;charset=utf-8;' }),
        `${safeFile}.css`,
      );
    } else if (format === 'file' && (record.url || record.externalUrl || record.storagePath)) {
      await downloadBusinessAssetFile(record, cleanTitle);
    } else {
      exportTableRowsToJson(safeFile, {
        exportedTitle: cleanTitle,
        exportedAt: new Date().toISOString(),
        kind: record.kind,
        asset: {
          ...record,
          name: cleanTitle,
          ...(record.title_ar ? { title_ar: cleanTitle } : {}),
        },
      });
    }

    showToast.success(
      tr(
        `Exported "${cleanTitle}" successfully!`,
        `تم تصدير "${cleanTitle}" بنجاح!`,
      ),
    );
    onClose();
  };

  return createPortal(
    <div
      className="ba-modal-backdrop is-top-dialog"
      dir={dir}
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.16, ease: 'easeOut' }}
        className="ba-modal-dialog is-compact"
        role="dialog"
        aria-modal="true"
        onMouseDown={e => e.stopPropagation()}
      >
        <header className="ba-modal-header">
          <div className="ba-modal-header-left">
            <span className="ba-modal-icon">
              <Download size={19} />
            </span>
            <div>
              <h2>
                {tr(
                  'Export Asset with Custom Title',
                  'تصدير العنصر مع تخصيص الاسم',
                  'Asset exporteren',
                  'Asset exportieren',
                )}
              </h2>
              <p>
                {tr(
                  'Customize the exported title / filename and choose your preferred export format.',
                  'يمكنك تعديل العنوان أو اسم الملف المراد تصديره واختيار الصيغة المناسبة.',
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="ba-icon-btn"
            onClick={onClose}
            aria-label={tr('Close', 'إغلاق')}
          >
            <X size={17} />
          </button>
        </header>

        <form onSubmit={e => void handleExport(e)} className="ba-modal-body">
          <label className="ba-field">
            <span>
              {tr(
                'Custom Export Title / Filename *',
                'العنوان / الاسم المخصص عند التصدير *',
                'Exporttitel / Bestandsnaam *',
                'Exporttitel / Dateiname *',
              )}
            </span>
            <input
              required
              autoFocus
              value={customTitle}
              onChange={e => setCustomTitle(e.target.value)}
              maxLength={180}
            />
          </label>

          <div className="ba-field">
            <span>{tr('Export Format', 'صيغة التصدير')}</span>
            <div className="ba-export-format-list">
              {availableFormats.map(({ id, label, desc, Icon }) => {
                const active = format === id;
                return (
                  <button
                    key={id}
                    type="button"
                    className={`ba-scope-option ${active ? 'is-selected' : ''}`}
                    onClick={() => setFormat(id)}
                  >
                    <span className="ba-scope-option-icon">
                      <Icon size={16} />
                    </span>
                    <span className="ba-scope-option-copy">
                      <strong>{label}</strong>
                      <small>{desc}</small>
                    </span>
                    {active && <Check size={15} className="ba-scope-check" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="ba-modal-footer-inline">
            <button type="button" className="ba-btn subtle" onClick={onClose}>
              {tr('Cancel', 'إلغاء')}
            </button>
            <button
              type="submit"
              className="ba-btn primary"
              disabled={!customTitle.trim()}
            >
              <Download size={15} />
              <span>{tr('Export Now', 'تصدير الآن', 'Nu exporteren', 'Jetzt exportieren')}</span>
            </button>
          </div>
        </form>
      </motion.div>
    </div>,
    document.body,
  );
}

/* ==========================================================================
   6. BATableExportButton — Export Option on Every Table in /admin/business-assets
   ========================================================================== */
export function BATableExportButton({
  defaultTitle,
  rowCount,
  headers,
  getCsvRows,
  getJsonData,
}: {
  defaultTitle: string;
  rowCount: number;
  headers: string[];
  getCsvRows: () => Array<Array<string | number | boolean | null | undefined>>;
  getJsonData: (customTitle: string) => unknown;
}) {
  const { dir, tr } = useBAText();
  const [open, setOpen] = useState(false);
  const [customTitle, setCustomTitle] = useState(defaultTitle);
  const [format, setFormat] = useState<'csv' | 'json'>('csv');

  useEffect(() => {
    if (open) {
      const today = new Date().toISOString().slice(0, 10);
      setCustomTitle(`${defaultTitle} - ${today}`);
      setFormat('csv');
    }
  }, [open, defaultTitle]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const handleTableExport = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = customTitle.trim() || defaultTitle;
    if (format === 'csv') {
      exportTableRowsToCsv(cleanTitle, headers, getCsvRows());
    } else {
      exportTableRowsToJson(cleanTitle, getJsonData(cleanTitle));
    }
    showToast.success(
      tr(
        `Exported ${rowCount} record(s) as ${format.toUpperCase()}.`,
        `تم تصدير ${rowCount} سجل بصيغة ${format.toUpperCase()} بنجاح.`,
      ),
    );
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        className="ba-btn ba-table-export-trigger"
        disabled={rowCount === 0}
        onClick={() => setOpen(true)}
        title={tr(
          'Export table records (CSV / JSON)',
          'تصدير بيانات الجدول (CSV / JSON)',
        )}
      >
        <Download size={14} />
        <span>{tr('Export', 'تصدير', 'Exporteren', 'Exportieren')}</span>
        {rowCount > 0 && <b className="ba-export-count-pill">{rowCount}</b>}
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="ba-modal-backdrop is-top-dialog"
            dir={dir}
            onMouseDown={e => {
              if (e.target === e.currentTarget) setOpen(false);
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
              className="ba-modal-dialog is-compact"
              role="dialog"
              aria-modal="true"
              onMouseDown={e => e.stopPropagation()}
            >
              <header className="ba-modal-header">
                <div className="ba-modal-header-left">
                  <span className="ba-modal-icon">
                    <Download size={19} />
                  </span>
                  <div>
                    <h2>
                      {tr(
                        'Export Table Records',
                        'تصدير بيانات الجدول',
                        'Tabelgegevens exporteren',
                        'Tabellendaten exportieren',
                      )}
                    </h2>
                    <p>
                      {tr(
                        `Ready to export ${rowCount} matching record(s) with full Arabic & UTF-8 support.`,
                        `جاهز لتصدير ${rowCount} سجل مطابق بدعم كامل للغة العربية وترميز UTF-8.`,
                      )}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  className="ba-icon-btn"
                  onClick={() => setOpen(false)}
                  aria-label={tr('Close', 'إغلاق')}
                >
                  <X size={17} />
                </button>
              </header>

              <form onSubmit={handleTableExport} className="ba-modal-body">
                <label className="ba-field">
                  <span>
                    {tr(
                      'Export Title / Filename *',
                      'اسم ملف التصدير *',
                      'Bestandsnaam *',
                      'Dateiname *',
                    )}
                  </span>
                  <input
                    required
                    autoFocus
                    value={customTitle}
                    onChange={e => setCustomTitle(e.target.value)}
                    maxLength={140}
                  />
                </label>

                <div className="ba-visibility-scope-grid">
                  <button
                    type="button"
                    className={`ba-scope-option ${format === 'csv' ? 'is-selected' : ''}`}
                    onClick={() => setFormat('csv')}
                  >
                    <span className="ba-scope-option-icon">
                      <FileSpreadsheet size={16} />
                    </span>
                    <span className="ba-scope-option-copy">
                      <strong>CSV (Excel / Sheets)</strong>
                      <small>
                        {tr(
                          'UTF-8 Spreadsheet table',
                          'جدول بيانات متوافق مع Excel',
                        )}
                      </small>
                    </span>
                    {format === 'csv' && <Check size={15} className="ba-scope-check" />}
                  </button>

                  <button
                    type="button"
                    className={`ba-scope-option ${format === 'json' ? 'is-selected' : ''}`}
                    onClick={() => setFormat('json')}
                  >
                    <span className="ba-scope-option-icon">
                      <FileJson size={16} />
                    </span>
                    <span className="ba-scope-option-copy">
                      <strong>JSON (.json)</strong>
                      <small>
                        {tr(
                          'Structured data backup',
                          'ملف بيانات مهيكل كامل',
                        )}
                      </small>
                    </span>
                    {format === 'json' && <Check size={15} className="ba-scope-check" />}
                  </button>
                </div>

                <div className="ba-modal-footer-inline">
                  <button
                    type="button"
                    className="ba-btn subtle"
                    onClick={() => setOpen(false)}
                  >
                    {tr('Cancel', 'إلغاء')}
                  </button>
                  <button
                    type="submit"
                    className="ba-btn primary"
                    disabled={!customTitle.trim()}
                  >
                    <Download size={15} />
                    <span>
                      {tr(
                        `Export ${format.toUpperCase()}`,
                        `تصدير ملف ${format.toUpperCase()}`,
                      )}
                    </span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>,
          document.body,
        )}
    </>
  );
}
