import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import {
  BookOpen,
  Check,
  FileText,
  HelpCircle,
  Image as ImageIcon,
  Palette,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  formatKnowledgeResourcePlainText,
  useSharedAdminBusinessAssets,
  type AdminBusinessAssetRecord,
  type BrandMediaSubtype,
  type KnowledgeResourceType,
} from '../../backend/adminBusinessAssets';
import { useBAText } from '../../pages/admin/businessAssetsI18n';
import { BASelect } from '../../pages/admin/BASelect';
import { matchesLocalizedSearch } from '../../utils/arabicSearch';
import { showToast } from '../../utils/toast';

function isPickableImage(item: AdminBusinessAssetRecord): boolean {
  if (item.mediaSubtype === 'palette') return false;
  const fmt = (item.fileFormat || '').toUpperCase();
  if (['SVG', 'PNG', 'WEBP', 'JPG', 'GIF'].includes(fmt)) return true;
  const u = (item.url || '').toLowerCase();
  return (
    /\.(png|jpe?g|webp|svg|gif|avif)(\?|#|$)/i.test(u) ||
    u.startsWith('data:image/') ||
    (u.includes('firebasestorage.googleapis.com') &&
      !/\.(pdf|txt)(\?|#|$)/i.test(u) &&
      fmt !== 'PDF')
  );
}

const inlineBtnStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  minHeight: 31,
  padding: '4px 11px',
  borderRadius: 9,
  border: '1px solid rgba(124, 58, 237, 0.32)',
  background: 'rgba(124, 58, 237, 0.08)',
  color: '#7c3aed',
  fontSize: 12,
  fontWeight: 700,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
  lineHeight: 1.2,
};

export function BrandMediaPickerButton({
  accept = 'image',
  label,
  disabled = false,
  className,
  style,
  onSelectUrl,
  onSelectColor,
  onSelectRecord,
}: {
  accept?: 'image' | 'file' | 'palette' | 'any';
  label?: string;
  disabled?: boolean;
  className?: string;
  style?: React.CSSProperties;
  onSelectUrl?: (url: string, record: AdminBusinessAssetRecord) => void;
  onSelectColor?: (
    hex: string,
    record: AdminBusinessAssetRecord,
  ) => void;
  onSelectRecord?: (record: AdminBusinessAssetRecord) => void;
}) {
  const hub = useSharedAdminBusinessAssets();
  const { dir, t, tr } = useBAText();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | BrandMediaSubtype>('all');

  useEffect(() => {
    if (!open) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [open]);

  const items = useMemo(() => {
    return hub.brandMedia.filter(item => {
      if (accept === 'image' && !isPickableImage(item)) return false;
      if (accept === 'palette' && item.mediaSubtype !== 'palette') return false;
      if (accept === 'file' && !item.url) return false;
      if (typeFilter !== 'all' && (item.mediaSubtype || 'logo') !== typeFilter) return false;
      if (search.trim()) {
        return matchesLocalizedSearch(search.trim(), [
          item.name,
          item.altText || '',
          item.categoryLabel || '',
          item.description || '',
          item.fileFormat || '',
          ...(item.tags || []),
          ...(item.paletteColors || []),
        ]);
      }
      return true;
    });
  }, [hub.brandMedia, accept, typeFilter, search]);

  // Strictly scoped to Admin & Agency users — invisible to regular end users and Super Admin
  if (!hub.allowed) return null;

  const buttonLabel =
    label ||
    (accept === 'palette'
      ? tr('Brand Colors', 'ألوان الهوية', 'Merkkleuren', 'Markenfarben')
      : t('pickerInsertBrandMedia'));

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        className={className}
        style={className ? style : { ...inlineBtnStyle, ...style }}
        onClick={e => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
      >
        {accept === 'palette' ? <Palette size={13} /> : <ImageIcon size={13} />}
        <span>{buttonLabel}</span>
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 2400,
              background: 'rgba(15, 23, 42, 0.56)',
              backdropFilter: 'blur(4px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 18,
            }}
            dir={dir}
            onMouseDown={e => {
              if (e.target === e.currentTarget) setOpen(false);
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.16 }}
              onMouseDown={e => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              style={{
                width: '100%',
                maxWidth: 780,
                maxHeight: '84vh',
                display: 'flex',
                flexDirection: 'column',
                borderRadius: 18,
                background: 'var(--adm-surface, #ffffff)',
                color: 'var(--adm-text, #0f172a)',
                border: '1px solid rgba(148, 163, 184, 0.25)',
                boxShadow: '0 24px 60px -16px rgba(15, 23, 42, 0.35)',
                overflow: 'hidden',
              }}
            >
              <header
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '16px 20px',
                  borderBottom: '1px solid rgba(148, 163, 184, 0.2)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 10,
                      display: 'grid',
                      placeItems: 'center',
                      background: 'rgba(124, 58, 237, 0.12)',
                      color: '#7c3aed',
                    }}
                  >
                    <Palette size={18} />
                  </span>
                  <div>
                    <strong style={{ display: 'block', fontSize: 15.5 }}>
                      {tr(
                        'Select from Shared Brand Identity & Media',
                        'اختيار من الهوية والملفات المشتركة',
                        'Kies uit Merkidentiteit & Media',
                        'Aus Markenidentität & Medien wählen',
                      )}
                    </strong>
                    <small style={{ color: '#64748b', fontSize: 12 }}>
                      {tr(
                        'Click any approved brand asset to insert it immediately.',
                        'انقر على أي شعار أو صورة أو لون معتمد لإدراجه مباشرة.',
                      )}
                    </small>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 9,
                    border: '1px solid rgba(148, 163, 184, 0.25)',
                    background: 'transparent',
                    color: '#64748b',
                    display: 'grid',
                    placeItems: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <X size={16} />
                </button>
              </header>

              {/* Search & Filter Strip */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  flexWrap: 'wrap',
                  padding: '12px 20px',
                  borderBottom: '1px solid rgba(148, 163, 184, 0.16)',
                }}
              >
                <div
                  style={{
                    flex: '1 1 220px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    height: 36,
                    padding: '0 11px',
                    borderRadius: 9,
                    border: '1px solid rgba(148, 163, 184, 0.3)',
                  }}
                >
                  <Search size={14} color="#64748b" />
                  <input
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder={t('searchMedia')}
                    style={{
                      border: 'none',
                      outline: 'none',
                      background: 'transparent',
                      color: 'inherit',
                      fontSize: 12.5,
                      width: '100%',
                    }}
                  />
                </div>

                {accept !== 'palette' && (
                  <BASelect
                    value={typeFilter}
                    onChange={val => setTypeFilter(val as 'all' | BrandMediaSubtype)}
                    isFiltered={typeFilter !== 'all'}
                    ariaLabel={t('filterType')}
                    options={[
                      { value: 'all', label: t('filterAllTypes') },
                      { value: 'logo', label: tr('Logos', 'الشعارات') },
                      { value: 'cover', label: tr('Covers / Hero', 'أغلفة وصور رئيسية') },
                      { value: 'banner', label: tr('Promo Banners', 'بانرات تسويقية') },
                      { value: 'icon', label: tr('Icons / Favicon', 'أيقونات') },
                      { value: 'marketing', label: tr('Marketing Media', 'وسائط عامة') },
                      ...(accept !== 'image'
                        ? [{ value: 'guidelines', label: tr('Guidelines (PDF)', 'أدلة الهوية PDF') }]
                        : []),
                    ]}
                  />
                )}

                {(search || typeFilter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setTypeFilter('all');
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      height: 36,
                      padding: '0 11px',
                      borderRadius: 9,
                      border: '1px solid rgba(148, 163, 184, 0.3)',
                      background: 'transparent',
                      color: '#64748b',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    <RotateCcw size={12} />
                    {t('clearFilters')}
                  </button>
                )}
              </div>

              <div style={{ padding: 20, overflowY: 'auto', flex: 1 }}>
                {items.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '36px 16px', color: '#64748b' }}>
                    <Sparkles size={26} color="#7c3aed" style={{ margin: '0 auto 8px' }} />
                    <strong style={{ display: 'block', fontSize: 14, color: 'inherit' }}>
                      {tr(
                        'No shared brand assets available yet',
                        'لا توجد ملفات هوية مشتركة مطابقة حالياً',
                      )}
                    </strong>
                    <p style={{ margin: '4px 0 0', fontSize: 12.5 }}>
                      {tr(
                        'Upload brand logos, palettes, or media in Business Assets → Brand Identity & Media.',
                        'ارفع الشعارات أو الألوان أو الملفات من قسم أصول الأعمال ← الهوية والملفات.',
                      )}
                    </p>
                  </div>
                ) : (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
                      gap: 12,
                    }}
                  >
                    {items.map(item => {
                      if (item.mediaSubtype === 'palette') {
                        return (
                          <div
                            key={item.id}
                            style={{
                              padding: 12,
                              borderRadius: 13,
                              border: '1px solid rgba(148, 163, 184, 0.28)',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 10,
                            }}
                          >
                            <strong style={{ fontSize: 13 }}>{item.name}</strong>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              {(item.paletteColors || []).map((hex, i) => (
                                <button
                                  key={i}
                                  type="button"
                                  title={hex}
                                  onClick={() => {
                                    onSelectColor?.(hex, item);
                                    onSelectRecord?.(item);
                                    showToast.success(
                                      tr(`Applied brand color ${hex}`, `تم تطبيق لون الهوية ${hex}`),
                                    );
                                    setOpen(false);
                                  }}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 5,
                                    padding: '4px 8px',
                                    borderRadius: 8,
                                    border: '1px solid rgba(148, 163, 184, 0.3)',
                                    background: 'transparent',
                                    cursor: 'pointer',
                                    fontSize: 11.5,
                                    fontWeight: 700,
                                    color: 'inherit',
                                  }}
                                >
                                  <span
                                    style={{
                                      width: 14,
                                      height: 14,
                                      borderRadius: 4,
                                      background: hex,
                                      display: 'inline-block',
                                    }}
                                  />
                                  <span dir="ltr">{hex}</span>
                                </button>
                              ))}
                            </div>
                          </div>
                        );
                      }

                      const imgPreview = isPickableImage(item) && item.url;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            if (item.url) onSelectUrl?.(item.url, item);
                            onSelectRecord?.(item);
                            showToast.success(
                              tr(`Inserted "${item.name}"`, `تم إدراج "${item.name}" بنجاح`),
                            );
                            setOpen(false);
                          }}
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            textAlign: 'start',
                            padding: 10,
                            gap: 8,
                            borderRadius: 13,
                            border: '1px solid rgba(148, 163, 184, 0.28)',
                            background: 'transparent',
                            color: 'inherit',
                            cursor: 'pointer',
                          }}
                        >
                          <div
                            style={{
                              width: '100%',
                              height: 112,
                              borderRadius: 9,
                              background: 'rgba(124, 58, 237, 0.06)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              overflow: 'hidden',
                            }}
                          >
                            {imgPreview ? (
                              <img
                                src={item.url}
                                alt={item.altText || item.name}
                                style={{
                                  width: '100%',
                                  height: '100%',
                                  objectFit:
                                    item.mediaSubtype === 'logo' || item.mediaSubtype === 'icon'
                                      ? 'contain'
                                      : 'cover',
                                  padding:
                                    item.mediaSubtype === 'logo' || item.mediaSubtype === 'icon'
                                      ? 12
                                      : 0,
                                }}
                              />
                            ) : (
                              <FileText size={28} color="#7c3aed" />
                            )}
                          </div>
                          <div style={{ width: '100%', minWidth: 0 }}>
                            <strong
                              style={{
                                display: 'block',
                                fontSize: 12.5,
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {item.name}
                            </strong>
                            <small style={{ color: '#64748b', fontSize: 11 }}>
                              {[item.fileFormat || 'FILE', item.fileSizeLabel]
                                .filter(Boolean)
                                .join(' · ')}
                            </small>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </motion.div>
          </div>,
          document.body,
        )}
    </>
  );
}

export function KnowledgeResourcePickerButton({
  label,
  disabled = false,
  className,
  style,
  filterTypes,
  onSelect,
}: {
  label?: string;
  disabled?: boolean;
  className?: string;
  style?: React.CSSProperties;
  filterTypes?: KnowledgeResourceType[];
  onSelect: (resource: AdminBusinessAssetRecord, plainText: string) => void;
}) {
  const hub = useSharedAdminBusinessAssets();
  const { dir, t, tr } = useBAText();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | KnowledgeResourceType>('all');

  useEffect(() => {
    if (!open) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [open]);

  const items = useMemo(() => {
    return hub.publishedKnowledgeResources.filter(item => {
      const rType = item.resourceType || 'guide';
      if (filterTypes?.length && !filterTypes.includes(rType)) return false;
      if (typeFilter !== 'all' && rType !== typeFilter) return false;
      if (search.trim()) {
        return matchesLocalizedSearch(search.trim(), [
          item.name,
          item.description || '',
          ...(item.sections || []).map(s => `${s.heading} ${s.body}`),
          ...(item.faqItems || []).map(f => `${f.question} ${f.answer}`),
        ]);
      }
      return true;
    });
  }, [hub.publishedKnowledgeResources, filterTypes, typeFilter, search]);

  // Strictly scoped to Admin & Agency users — invisible to regular end users and Super Admin
  if (!hub.allowed) return null;

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        className={className}
        style={className ? style : { ...inlineBtnStyle, ...style }}
        onClick={e => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
      >
        <BookOpen size={13} />
        <span>{label || t('pickerInsertKnowledge')}</span>
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 2400,
              background: 'rgba(15, 23, 42, 0.56)',
              backdropFilter: 'blur(4px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 18,
            }}
            dir={dir}
            onMouseDown={e => {
              if (e.target === e.currentTarget) setOpen(false);
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.16 }}
              onMouseDown={e => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              style={{
                width: '100%',
                maxWidth: 720,
                maxHeight: '84vh',
                display: 'flex',
                flexDirection: 'column',
                borderRadius: 18,
                background: 'var(--adm-surface, #ffffff)',
                color: 'var(--adm-text, #0f172a)',
                border: '1px solid rgba(148, 163, 184, 0.25)',
                boxShadow: '0 24px 60px -16px rgba(15, 23, 42, 0.35)',
                overflow: 'hidden',
              }}
            >
              <header
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '16px 20px',
                  borderBottom: '1px solid rgba(148, 163, 184, 0.2)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 10,
                      display: 'grid',
                      placeItems: 'center',
                      background: 'rgba(124, 58, 237, 0.12)',
                      color: '#7c3aed',
                    }}
                  >
                    <BookOpen size={18} />
                  </span>
                  <div>
                    <strong style={{ display: 'block', fontSize: 15.5 }}>
                      {tr(
                        'Insert Published Knowledge Resource',
                        'إدراج مورد معرفي منشور',
                        'Gepubliceerde kennisbron invoegen',
                        'Veröffentlichte Wissensressource einfügen',
                      )}
                    </strong>
                    <small style={{ color: '#64748b', fontSize: 12 }}>
                      {tr(
                        'Select a policy, FAQ, or onboarding guide from Business Assets.',
                        'اختر سياسة أو أسئلة شائعة أو دليل بدء من أصول الأعمال لإدراجه فوراً.',
                      )}
                    </small>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: 9,
                    border: '1px solid rgba(148, 163, 184, 0.25)',
                    background: 'transparent',
                    color: '#64748b',
                    display: 'grid',
                    placeItems: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <X size={16} />
                </button>
              </header>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  flexWrap: 'wrap',
                  padding: '12px 20px',
                  borderBottom: '1px solid rgba(148, 163, 184, 0.16)',
                }}
              >
                <div
                  style={{
                    flex: '1 1 220px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    height: 36,
                    padding: '0 11px',
                    borderRadius: 9,
                    border: '1px solid rgba(148, 163, 184, 0.3)',
                  }}
                >
                  <Search size={14} color="#64748b" />
                  <input
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder={t('searchKnowledge')}
                    style={{
                      border: 'none',
                      outline: 'none',
                      background: 'transparent',
                      color: 'inherit',
                      fontSize: 12.5,
                      width: '100%',
                    }}
                  />
                </div>

                <BASelect
                  value={typeFilter}
                  onChange={val => setTypeFilter(val as 'all' | KnowledgeResourceType)}
                  isFiltered={typeFilter !== 'all'}
                  ariaLabel={t('filterType')}
                  options={[
                    { value: 'all', label: t('filterAllTypes') },
                    { value: 'getting_started', label: tr('Getting Started', 'دليل البدء') },
                    { value: 'faq', label: tr('FAQ', 'الأسئلة الشائعة') },
                    { value: 'privacy_policy', label: tr('Privacy Policy', 'سياسة الخصوصية') },
                    { value: 'terms_of_use', label: tr('Terms of Use', 'شروط الاستخدام') },
                    { value: 'best_practices', label: tr('Best Practices', 'أفضل الممارسات') },
                    { value: 'guide', label: tr('Article / Doc', 'مقالة / وثيقة') },
                  ]}
                />

                {(search || typeFilter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setTypeFilter('all');
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      height: 36,
                      padding: '0 11px',
                      borderRadius: 9,
                      border: '1px solid rgba(148, 163, 184, 0.3)',
                      background: 'transparent',
                      color: '#64748b',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    <RotateCcw size={12} />
                    {t('clearFilters')}
                  </button>
                )}
              </div>

              <div style={{ padding: 20, overflowY: 'auto', flex: 1, display: 'grid', gap: 10 }}>
                {items.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '36px 16px', color: '#64748b' }}>
                    <BookOpen size={26} color="#7c3aed" style={{ margin: '0 auto 8px' }} />
                    <strong style={{ display: 'block', fontSize: 14, color: 'inherit' }}>
                      {tr(
                        'No published knowledge resources found',
                        'لا توجد موارد معرفية منشورة مطابقة حالياً',
                      )}
                    </strong>
                    <p style={{ margin: '4px 0 0', fontSize: 12.5 }}>
                      {tr(
                        'Publish guides, FAQs, or policies in Business Assets → Knowledge Resources.',
                        'أنشئ وانشر الأدلة أو السياسات من قسم أصول الأعمال ← الموارد المعرفية.',
                      )}
                    </p>
                  </div>
                ) : (
                  items.map(res => (
                    <div
                      key={res.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 14,
                        padding: '13px 16px',
                        borderRadius: 13,
                        border: '1px solid rgba(148, 163, 184, 0.25)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 11, minWidth: 0 }}>
                        <span
                          style={{
                            width: 36,
                            height: 36,
                            borderRadius: 10,
                            display: 'grid',
                            placeItems: 'center',
                            background: 'rgba(124, 58, 237, 0.1)',
                            color: '#7c3aed',
                            flexShrink: 0,
                          }}
                        >
                          {res.resourceType === 'faq' ? (
                            <HelpCircle size={17} />
                          ) : (
                            <ShieldCheck size={17} />
                          )}
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <strong style={{ display: 'block', fontSize: 13.5 }}>{res.name}</strong>
                          {res.description && (
                            <p
                              style={{
                                margin: '2px 0 0',
                                fontSize: 12,
                                color: '#64748b',
                              }}
                            >
                              {res.description}
                            </p>
                          )}
                          <small style={{ color: '#7c3aed', fontSize: 11, fontWeight: 700 }}>
                            {(res.sections || []).length}{' '}
                            {tr('sections', 'أقسام')}
                            {(res.faqItems || []).length > 0
                              ? ` · ${(res.faqItems || []).length} Q&A`
                              : ''}
                          </small>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          onSelect(res, formatKnowledgeResourcePlainText(res));
                          showToast.success(
                            tr(`Inserted "${res.name}"`, `تم إدراج "${res.name}" بنجاح`),
                          );
                          setOpen(false);
                        }}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          height: 34,
                          padding: '0 13px',
                          borderRadius: 9,
                          border: 'none',
                          background: '#7c3aed',
                          color: '#ffffff',
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: 'pointer',
                          flexShrink: 0,
                        }}
                      >
                        <Check size={13} />
                        <span>{tr('Insert', 'إدراج', 'Invoegen', 'Einfügen')}</span>
                      </button>
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          </div>,
          document.body,
        )}
    </>
  );
}
