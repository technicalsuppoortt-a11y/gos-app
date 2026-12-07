import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import {
  AppWindow,
  Building2,
  Check,
  Eye,
  FileText,
  Image as ImageIcon,
  LayoutPanelTop,
  LoaderCircle,
  Lock,
  Megaphone,
  Palette,
  Plus,
  Sparkles,
  Tag,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import {
  deleteAdminBusinessAsset,
  detectFileFormat,
  formatBytesLabel,
  saveAdminBrandMediaAsset,
  type AdminBusinessAssetRecord,
  type BrandMediaSubtype,
  type BrandMediaVisibilityScope,
} from '../../backend/adminBusinessAssets';
import { BASelect } from './BASelect';
import { useBAText } from './businessAssetsI18n';
import { showToast } from '../../utils/toast';
import { backendError } from '../../backend/firebase';

const FONT_OPTIONS = [
  'Cairo',
  'Tajawal',
  'IBM Plex Sans Arabic',
  'Inter',
  'Manrope',
  'DM Sans',
  'Plus Jakarta Sans',
  'Poppins',
];

export function BrandMediaUploadModal({
  open,
  adminUid,
  tenantId,
  initialRecord,
  onClose,
}: {
  open: boolean;
  adminUid: string;
  tenantId: string;
  initialRecord?: AdminBusinessAssetRecord | null;
  onClose: () => void;
}) {
  const { dir, tr } = useBAText();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [subtype, setSubtype] = useState<BrandMediaSubtype>('logo');
  const [visibilityScope, setVisibilityScope] =
    useState<BrandMediaVisibilityScope>('templates_and_agencies');
  const [categoryLabel, setCategoryLabel] = useState('Brand Identity');
  const [name, setName] = useState('');
  const [altText, setAltText] = useState('');
  const [description, setDescription] = useState('');
  const [url, setUrl] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  const [paletteColors, setPaletteColors] = useState<string[]>([
    '#7C3AED',
    '#4F46E5',
    '#0F172A',
    '#10B981',
  ]);
  const [headingFont, setHeadingFont] = useState('Cairo');
  const [bodyFont, setBodyFont] = useState('Inter');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setSaving(false);
    setFile(null);
    setFilePreview('');
    if (initialRecord) {
      setSubtype(initialRecord.mediaSubtype || 'logo');
      setVisibilityScope(initialRecord.visibilityScope || 'templates_and_agencies');
      setCategoryLabel(initialRecord.categoryLabel || 'Brand Identity');
      setName(initialRecord.name || '');
      setAltText(initialRecord.altText || '');
      setDescription(initialRecord.description || '');
      setUrl(initialRecord.url || '');
      setTagsInput((initialRecord.tags || []).join(', '));
      setPaletteColors(
        initialRecord.paletteColors?.length
          ? initialRecord.paletteColors
          : ['#7C3AED', '#4F46E5', '#0F172A'],
      );
      setHeadingFont(initialRecord.headingFont || 'Cairo');
      setBodyFont(initialRecord.bodyFont || 'Inter');
    } else {
      setSubtype('logo');
      setVisibilityScope('templates_and_agencies');
      setCategoryLabel('Brand Identity');
      setName('');
      setAltText('');
      setDescription('');
      setUrl('');
      setTagsInput('');
      setPaletteColors(['#7C3AED', '#4F46E5', '#0F172A', '#10B981']);
      setHeadingFont('Cairo');
      setBodyFont('Inter');
    }
  }, [open, initialRecord]);

  useEffect(() => {
    if (!file) {
      setFilePreview('');
      return;
    }
    if (file.type.startsWith('image/')) {
      const obj = URL.createObjectURL(file);
      setFilePreview(obj);
      return () => URL.revokeObjectURL(obj);
    }
    setFilePreview('');
  }, [file]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, saving, onClose]);

  const categoryOptions = useMemo(
    () => [
      {
        value: 'Brand Identity',
        label: tr('Brand Identity', 'الهوية البصرية', 'Merkidentiteit', 'Markenidentität'),
      },
      {
        value: 'Campaigns & Marketing',
        label: tr('Campaigns & Marketing', 'الحملات والتسويق', 'Campagnes & Marketing', 'Kampagnen & Marketing'),
      },
      {
        value: 'Products & Covers',
        label: tr('Products & Covers', 'المنتجات والأغلفة', 'Producten & Covers', 'Produkte & Cover'),
      },
      {
        value: 'UI Icons & Badges',
        label: tr('UI Icons & Badges', 'الأيقونات والشارات', 'Iconen & Badges', 'Icons & Badges'),
      },
      {
        value: 'Guidelines & Manuals',
        label: tr('Guidelines & Manuals', 'الأدلة المرجعية', 'Richtlijnen', 'Richtlinien'),
      },
    ],
    [tr],
  );

  const quickTagPresets = useMemo(
    () => [
      tr('Logo', 'شعار', 'Logo', 'Logo'),
      tr('Brand Identity', 'هوية بصرية', 'Merkidentiteit', 'Markenidentität'),
      tr('Hero Cover', 'غلاف رئيسي', 'Hero-cover', 'Hero-Cover'),
      tr('Promo Banner', 'بانر إعلاني', 'Promobanner', 'Promo-Banner'),
      tr('Official Kit', 'معتمد للوكالات', 'Officiële kit', 'Offizielles Kit'),
      tr('Campaign', 'حملة تسويقية', 'Campagne', 'Kampagne'),
    ],
    [tr],
  );

  const parsedTags = useMemo(
    () =>
      tagsInput
        .split(/[,،]+/)
        .map(s => s.trim())
        .filter(Boolean),
    [tagsInput],
  );

  const toggleQuickTag = (tag: string) => {
    const exists = parsedTags.some(t => t.toLowerCase() === tag.toLowerCase());
    const next = exists
      ? parsedTags.filter(t => t.toLowerCase() !== tag.toLowerCase())
      : [...parsedTags, tag];
    setTagsInput(next.join(', '));
  };

  if (!open || typeof document === 'undefined') return null;

  const handleFilePick = (picked: File | null) => {
    setFile(picked);
    if (picked) {
      const baseTitle = picked.name
        .replace(/\.[^/.]+$/, '')
        .replace(/[-_]+/g, ' ')
        .slice(0, 120);
      if (!name.trim()) {
        setName(baseTitle);
      }
      if (!altText.trim() && picked.type.startsWith('image/')) {
        setAltText(baseTitle);
      }
      if (picked.type === 'application/pdf' && subtype === 'logo') {
        setSubtype('guidelines');
        setCategoryLabel('Guidelines & Manuals');
      }
    }
  };

  const roleDefaultTag = (role: BrandMediaSubtype) => {
    switch (role) {
      case 'logo':
        return tr('Logo', 'شعار', 'Logo', 'Logo');
      case 'cover':
        return tr('Cover', 'غلاف', 'Cover', 'Cover');
      case 'banner':
        return tr('Banner', 'بانر', 'Banner', 'Banner');
      case 'icon':
        return tr('Icon', 'أيقونة', 'Icoon', 'Icon');
      case 'guidelines':
        return tr('Brand Guide', 'دليل العلامة', 'Merkrichtlijn', 'Markenleitfaden');
      case 'palette':
        return tr('Brand Palette', 'الهوية اللونية', 'Kleurenpalet', 'Farbpalette');
      default:
        return tr('Marketing', 'تسويق', 'Marketing', 'Marketing');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setError('');
    setSaving(true);
    try {
      const finalTags = parsedTags.length ? parsedTags : [roleDefaultTag(subtype)];

      await saveAdminBrandMediaAsset({
        adminUid,
        tenantId,
        existingId: initialRecord?.id?.startsWith('legacy-') ? undefined : initialRecord?.id,
        name,
        description,
        altText: subtype === 'palette' ? '' : altText,
        categoryLabel,
        visibilityScope,
        mediaSubtype: subtype,
        file,
        url,
        tags: finalTags,
        paletteColors: subtype === 'palette' ? paletteColors : [],
        headingFont: subtype === 'palette' ? headingFont : '',
        bodyFont: subtype === 'palette' ? bodyFont : '',
      });
      if (initialRecord?.isLegacyTenantAsset && initialRecord.legacyTenantId) {
        await deleteAdminBusinessAsset(
          { ...initialRecord, storagePath: undefined },
          adminUid,
        ).catch(() => {});
      }
      showToast.success(
        initialRecord
          ? tr(
              'Brand asset updated.',
              'تم تحديث ملف الهوية بنجاح.',
              'Merkbestand bijgewerkt.',
              'Markendatei aktualisiert.',
            )
          : visibilityScope === 'admin_only'
            ? tr(
                'Brand asset saved for Admin templates.',
                'تم حفظ الأصل لاستخدام قوالب الأدمين.',
                'Merkbestand opgeslagen voor Admin-sjablonen.',
                'Marken-Asset für Admin-Vorlagen gespeichert.',
              )
            : tr(
                'Brand asset uploaded & shared with Agency users.',
                'تم رفع الأصل ومشاركته مع القوالب ومستخدمي الوكالة.',
                'Merkbestand geüpload en gedeeld.',
                'Marken-Asset hochgeladen und freigegeben.',
              ),
      );
      onClose();
    } catch (err) {
      setError(backendError(err));
    } finally {
      setSaving(false);
    }
  };

  const SUBTYPE_CARDS: Array<{
    id: BrandMediaSubtype;
    title: string;
    desc: string;
    Icon: React.ElementType;
  }> = [
    {
      id: 'logo',
      title: tr('Brand Logo', 'شعار الهوية (Logo)', 'Merklogo', 'Markenlogo'),
      desc: 'SVG · PNG · WEBP',
      Icon: Sparkles,
    },
    {
      id: 'cover',
      title: tr('Cover / Hero', 'صورة غلاف / Hero', 'Cover / Hero', 'Cover / Hero'),
      desc: tr('Hero · Storefront', 'واجهات المواقع والمنتجات', 'Hero · Storefront', 'Hero · Shop'),
      Icon: LayoutPanelTop,
    },
    {
      id: 'banner',
      title: tr('Promo Banner', 'بانر تسويقي', 'Promobanner', 'Promo-Banner'),
      desc: tr('Campaigns · Ads', 'إعلانات وعروض', 'Campagnes', 'Kampagnen'),
      Icon: Megaphone,
    },
    {
      id: 'icon',
      title: tr('Icon / Favicon', 'أيقونة / Favicon', 'Icoon / Favicon', 'Icon / Favicon'),
      desc: '1:1 · SVG · PNG',
      Icon: AppWindow,
    },
    {
      id: 'guidelines',
      title: tr('Brand Guidelines', 'دليل الهوية (PDF)', 'Merkrichtlijnen', 'Markenrichtlinien'),
      desc: 'PDF · Manual',
      Icon: FileText,
    },
    {
      id: 'palette',
      title: tr('Color & Font Tokens', 'الألوان والخطوط', 'Kleuren & Fonts', 'Farben & Schriften'),
      desc: 'HEX · Typography',
      Icon: Palette,
    },
  ];

  const livePreviewImageSrc =
    filePreview ||
    (url && /\.(png|jpe?g|webp|svg|gif|avif)(\?|#|$)/i.test(url) ? url : '') ||
    (!file && initialRecord?.url && initialRecord.fileFormat !== 'PDF' ? initialRecord.url : '');

  const liveFormatLabel =
    subtype === 'palette'
      ? `KIT · ${paletteColors.length} HEX`
      : file
        ? `${detectFileFormat(file.name, file.type)} · ${formatBytesLabel(file.size)}`
        : url
          ? detectFileFormat(url)
          : initialRecord?.fileFormat
            ? [initialRecord.fileFormat, initialRecord.fileSizeLabel].filter(Boolean).join(' · ')
            : 'READY';

  const activeRoleCard =
    SUBTYPE_CARDS.find(c => c.id === subtype) || SUBTYPE_CARDS[0];

  return createPortal(
    <div
      className="ba-modal-backdrop"
      dir={dir}
      onMouseDown={e => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 10 }}
        transition={{ duration: 0.18, ease: 'easeOut' }}
        className="ba-modal-dialog is-brand-studio"
        role="dialog"
        aria-modal="true"
        onMouseDown={e => e.stopPropagation()}
      >
        <header className="ba-modal-header">
          <div className="ba-modal-header-left">
            <span className="ba-modal-icon">
              <UploadCloud size={19} />
            </span>
            <div>
              <h2>
                {initialRecord
                  ? tr(
                      'Edit Brand & Media Asset',
                      'تعديل ملف الهوية والوسائط',
                      'Merkbestand bewerken',
                      'Marken-Asset bearbeiten',
                    )
                  : tr(
                      'Upload Brand Identity or Media File',
                      'رفع ملف هوية أو وسائط جديدة',
                      'Merkidentiteit of media uploaden',
                      'Markenidentität oder Mediendatei hochladen',
                    )}
              </h2>
              <p>
                {tr(
                  'Configure asset usage role, sharing visibility across Templates & Agency user builders, tags, accessibility alt text, and live preview.',
                  'حدد دور الأصل ونطاق مشاركته عبر القوالب وأدوات مستخدمي الوكالات مع الوسوم والنص البديل ومعاينة فورية قبل الحفظ.',
                  'Configureer rol, zichtbaarheid voor sjablonen en Agency users, tags en voorbeeld.',
                  'Konfigurieren Sie Rolle, Freigabe für Vorlagen & Agency-User, Tags, Alt-Text und Live-Vorschau.',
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
            <X size={18} />
          </button>
        </header>

        <form onSubmit={handleSubmit} className="ba-modal-body">
          {/* 1. Asset Usage Role / Scope Picker */}
          <div className="ba-field">
            <span>
              {tr(
                '1. Asset Role & Usage Type',
                '1. دور الأصل ونوع الاستخدام',
                '1. Rol en gebruikstype',
                '1. Asset-Rolle & Verwendungstyp',
              )}
            </span>
            <div className="ba-subtype-grid is-six">
              {SUBTYPE_CARDS.map(({ id, title, desc, Icon }) => {
                const active =
                  subtype === id || (subtype === 'marketing' && id === 'banner');
                return (
                  <button
                    key={id}
                    type="button"
                    className={`ba-subtype-card ${active ? 'is-selected' : ''}`}
                    onClick={() => setSubtype(id)}
                  >
                    <Icon size={16} />
                    <strong>{title}</strong>
                    <small>{desc}</small>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Visibility & Sharing Scope */}
          <div className="ba-field">
            <span>
              {tr(
                '2. Sharing & Builder Visibility Scope',
                '2. نطاق المشاركة والظهور في أدوات البناء',
                '2. Zichtbaarheid & Delen',
                '2. Freigabe- & Sichtbarkeitsbereich',
              )}
            </span>
            <div className="ba-visibility-scope-grid">
              <button
                type="button"
                className={`ba-scope-option ${visibilityScope === 'templates_and_agencies' ? 'is-selected' : ''}`}
                onClick={() => setVisibilityScope('templates_and_agencies')}
              >
                <span className="ba-scope-option-icon">
                  <Building2 size={16} />
                </span>
                <span className="ba-scope-option-copy">
                  <strong>
                    {tr(
                      'Templates & Agency Users',
                      'القوالب ومستخدمو الوكالات (مشترك)',
                      'Sjablonen & Agency users',
                      'Vorlagen & Agency-User',
                    )}
                  </strong>
                  <small>
                    {tr(
                      'Pickable in Admin Templates and Agency Products, Sites, Funnels, Forms & Bookings',
                      'متاح للأدمين ولمستخدمي الوكالات في المواقع والفانل والمنتجات والنماذج والحجوزات',
                      'Beschikbaar in Admin-sjablonen en alle Agency user-builders',
                      'Verfügbar in Admin-Vorlagen und allen Agency-User-Buildern',
                    )}
                  </small>
                </span>
                {visibilityScope === 'templates_and_agencies' && (
                  <Check size={15} className="ba-scope-check" />
                )}
              </button>

              <button
                type="button"
                className={`ba-scope-option ${visibilityScope === 'admin_only' ? 'is-selected' : ''}`}
                onClick={() => setVisibilityScope('admin_only')}
              >
                <span className="ba-scope-option-icon is-private">
                  <Lock size={16} />
                </span>
                <span className="ba-scope-option-copy">
                  <strong>
                    {tr(
                      'Admin Space & Templates Only',
                      'مساحة الأدمين والقوالب فقط',
                      'Alleen Admin-ruimte & Sjablonen',
                      'Nur Admin-Bereich & Vorlagen',
                    )}
                  </strong>
                  <small>
                    {tr(
                      'Reserved for Admin template authoring; hidden from Agency user asset pickers',
                      'مخصص لقوالب الأدمين فقط ومخفي عن منتقي الملفات لدى مستخدمي الوكالة',
                      'Alleen zichtbaar voor Admin; verborgen voor Agency users',
                      'Nur für Admin-Vorlagen sichtbar; für Agency-User ausgeblendet',
                    )}
                  </small>
                </span>
                {visibilityScope === 'admin_only' && (
                  <Check size={15} className="ba-scope-check" />
                )}
              </button>
            </div>
          </div>

          {/* 3. Upload / Palette Studio + Metadata */}
          <div className="ba-brand-upload-layout">
            <div className="ba-brand-upload-main">
              <div className="ba-form-two-col">
                <label className="ba-field">
                  <span>
                    {tr('Asset Title *', 'اسم الملف / الهوية *', 'Titel *', 'Titel *')}
                  </span>
                  <input
                    required
                    value={name}
                    onChange={e => setName(e.target.value)}
                    maxLength={180}
                    placeholder={tr(
                      'e.g. Upklick Primary SVG Logo',
                      'مثال: شعار Upklick الرئيسي svg',
                      'bijv. Primair SVG-logo',
                      'z. B. Primäres SVG-Logo',
                    )}
                  />
                </label>

                <BASelect
                  label={tr('Category', 'التصنيف', 'Categorie', 'Kategorie')}
                  value={categoryLabel}
                  onChange={setCategoryLabel}
                  options={categoryOptions}
                />
              </div>

              {subtype === 'palette' ? (
                <div className="ba-palette-studio">
                  <div className="ba-field">
                    <span>
                      {tr(
                        'Brand Color Swatches (Click to pick HEX)',
                        'لوحة ألوان الهوية البصرية (HEX)',
                        'Merkkleuren (HEX)',
                        'Markenfarben (HEX)',
                      )}
                    </span>
                    <div className="ba-palette-swatches-editor">
                      {paletteColors.map((hexColor, idx) => (
                        <div key={idx} className="ba-swatch-edit-chip">
                          <input
                            type="color"
                            value={hexColor}
                            onChange={e =>
                              setPaletteColors(prev =>
                                prev.map((c, i) =>
                                  i === idx ? e.target.value.toUpperCase() : c,
                                ),
                              )
                            }
                          />
                          <span dir="ltr">{hexColor.toUpperCase()}</span>
                          {paletteColors.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setPaletteColors(prev =>
                                  prev.filter((_, i) => i !== idx),
                                )
                              }
                              aria-label={tr('Remove color', 'حذف اللون')}
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      ))}
                      {paletteColors.length < 8 && (
                        <button
                          type="button"
                          className="ba-btn sm subtle"
                          onClick={() => setPaletteColors(prev => [...prev, '#6366F1'])}
                        >
                          <Plus size={13} />
                          {tr('Add Color', 'إضافة لون', 'Kleur toevoegen', 'Farbe hinzufügen')}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="ba-form-two-col">
                    <BASelect
                      label={tr('Heading Font', 'خط العناوين', 'Koptekstlettertype', 'Überschriftenschrift')}
                      value={headingFont}
                      onChange={setHeadingFont}
                      options={FONT_OPTIONS.map(f => ({ value: f, label: f }))}
                    />
                    <BASelect
                      label={tr('Body Font', 'خط النصوص', 'Broodtekstlettertype', 'Fließtextschrift')}
                      value={bodyFont}
                      onChange={setBodyFont}
                      options={FONT_OPTIONS.map(f => ({ value: f, label: f }))}
                    />
                  </div>
                </div>
              ) : (
                <>
                  <div
                    className={`ba-dropzone ${isDragging ? 'is-dragging' : ''}`}
                    onDragOver={e => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={e => {
                      e.preventDefault();
                      setIsDragging(false);
                      const dropped = e.dataTransfer.files?.[0] ?? null;
                      if (dropped) handleFilePick(dropped);
                    }}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      hidden
                      accept="image/svg+xml,image/png,image/jpeg,image/webp,image/gif,application/pdf,text/plain"
                      onChange={e => handleFilePick(e.target.files?.[0] ?? null)}
                    />
                    {file ? (
                      <div
                        className="ba-dropzone-preview"
                        onClick={e => e.stopPropagation()}
                      >
                        {filePreview ? (
                          <img src={filePreview} alt={file.name} />
                        ) : (
                          <span className="ba-dropzone-orb">
                            <FileText size={24} />
                          </span>
                        )}
                        <div>
                          <strong style={{ display: 'block', fontSize: 13 }}>
                            {file.name}
                          </strong>
                          <small style={{ color: 'var(--ba-muted, #64748b)', fontSize: 11.5 }}>
                            {formatBytesLabel(file.size)}
                          </small>
                        </div>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <button
                            type="button"
                            className="ba-btn sm"
                            onClick={() => fileInputRef.current?.click()}
                          >
                            {tr('Replace', 'استبدال', 'Vervangen', 'Ersetzen')}
                          </button>
                          <button
                            type="button"
                            className="ba-btn sm danger"
                            onClick={() => {
                              setFile(null);
                              if (fileInputRef.current) fileInputRef.current.value = '';
                            }}
                          >
                            {tr('Remove', 'إزالة', 'Verwijderen', 'Entfernen')}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <span className="ba-dropzone-orb">
                          <UploadCloud size={24} />
                        </span>
                        <div>
                          <strong style={{ display: 'block', fontSize: 13.5 }}>
                            {tr(
                              'Drag & drop SVG, PNG, WebP, JPG, or PDF here — or click to browse',
                              'اسحب وأفلت ملف SVG أو PNG أو WebP أو PDF هنا، أو انقر للاختيار',
                              'Sleep SVG, PNG, WebP of PDF hierheen of klik om te bladeren',
                              'SVG, PNG, WebP, JPG oder PDF hierher ziehen oder klicken',
                            )}
                          </strong>
                          <small style={{ color: 'var(--ba-muted, #64748b)', fontSize: 12 }}>
                            {tr(
                              'Up to 10 MB · Stored securely in cloud storage',
                              'حتى 10 ميجابايت · يتم حفظها بأمان في السحابة',
                              'Tot 10 MB · Veilig opgeslagen in de cloud',
                              'Bis zu 10 MB · Sicher im Cloud-Speicher abgelegt',
                            )}
                          </small>
                        </div>
                      </>
                    )}
                  </div>

                  <div className="ba-form-two-col">
                    <label className="ba-field">
                      <span>
                        {tr(
                          'Or Direct Asset URL (HTTPS)',
                          'أو رابط مباشر للملف (HTTPS)',
                          'Of directe HTTPS-URL',
                          'Oder direkte HTTPS-Asset-URL',
                        )}
                      </span>
                      <input
                        type="url"
                        dir="ltr"
                        value={url}
                        onChange={e => setUrl(e.target.value)}
                        placeholder="https://..."
                      />
                    </label>

                    <label className="ba-field">
                      <span>
                        {tr(
                          'Alt Text (SEO & Accessibility)',
                          'النص البديل للصورة (Alt Text)',
                          'Alt-tekst (Toegankelijkheid)',
                          'Alt-Text (SEO & Barrierefreiheit)',
                        )}
                      </span>
                      <input
                        value={altText}
                        onChange={e => setAltText(e.target.value)}
                        maxLength={180}
                        placeholder={tr(
                          'Descriptive text when inserted in pages...',
                          'وصف مختصر يظهر لمحركات البحث وقارئات الشاشة...',
                          'Beschrijvende tekst voor pagina’s...',
                          'Beschreibender Text beim Einfügen...',
                        )}
                      />
                    </label>
                  </div>
                </>
              )}

              {/* Tags + Quick Tag Chips */}
              <div className="ba-field">
                <span>
                  {tr(
                    'Tags (click quick tags or type comma-separated)',
                    'الوسوم (اختر من الوسوم السريعة أو اكتب بفاصلة)',
                    'Tags (klik of typ kommagescheiden)',
                    'Tags (Schnellauswahl oder kommagetrennt)',
                  )}
                </span>
                <input
                  value={tagsInput}
                  onChange={e => setTagsInput(e.target.value)}
                  placeholder={tr(
                    'e.g. Logo, Brand Identity, Campaigns',
                    'مثال: شعار، الهوية البصرية، تسويق',
                    'bijv. Logo, Merkidentiteit',
                    'z. B. Logo, Markenidentität',
                  )}
                />
                <div className="ba-quick-tags-row">
                  {quickTagPresets.map(tag => {
                    const active = parsedTags.some(
                      t => t.toLowerCase() === tag.toLowerCase(),
                    );
                    return (
                      <button
                        key={tag}
                        type="button"
                        className={`ba-quick-tag-chip ${active ? 'is-active' : ''}`}
                        onClick={() => toggleQuickTag(tag)}
                      >
                        <Tag size={11} />
                        <span>{tag}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="ba-field">
                <span>
                  {tr(
                    'Usage Notes & Brand Instructions (optional)',
                    'ملاحظات وتوجيهات الاستخدام (اختياري)',
                    'Gebruiksnotities (optioneel)',
                    'Verwendungshinweise (optional)',
                  )}
                </span>
                <input
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                  maxLength={400}
                  placeholder={tr(
                    'e.g. Use on light backgrounds only; minimum padding 16px...',
                    'مثال: يُستخدم على الخلفيات الفاتحة في الهيدر وصفحات الدفع...',
                    'Richtlijnen voor gebruik van dit bestand...',
                    'Kurze Hinweise zur Verwendung dieser Datei...',
                  )}
                />
              </label>
            </div>

            {/* Live Preview Card Before Saving */}
            <aside className="ba-brand-live-preview">
              <div className="ba-brand-live-preview-head">
                <Eye size={14} />
                <span>
                  {tr(
                    'Live Preview Before Saving',
                    'معاينة مباشرة قبل الحفظ',
                    'Live voorbeeld vóór opslaan',
                    'Live-Vorschau vor dem Speichern',
                  )}
                </span>
              </div>

              <div className="ba-brand-live-card">
                <div
                  className={`ba-brand-live-stage ${subtype === 'logo' || subtype === 'icon' ? 'is-contain' : ''}`}
                >
                  {subtype === 'palette' ? (
                    <div className="ba-palette-preview-box">
                      <div className="ba-palette-bars">
                        {paletteColors.map((hex, idx) => (
                          <span key={idx} style={{ background: hex }} title={hex} />
                        ))}
                      </div>
                      <div className="ba-palette-fonts">
                        <strong>{headingFont}</strong>
                        <small>{bodyFont}</small>
                      </div>
                    </div>
                  ) : livePreviewImageSrc ? (
                    <img
                      src={livePreviewImageSrc}
                      alt={altText || name || 'Preview'}
                    />
                  ) : subtype === 'guidelines' ||
                    (file && file.type === 'application/pdf') ? (
                    <div className="ba-pdf-cover">
                      <span className="ba-pdf-cover-badge">PDF</span>
                      <strong>
                        {name.trim() ||
                          tr('Brand Guidelines', 'دليل الهوية البصرية')}
                      </strong>
                      <small>{categoryLabel}</small>
                    </div>
                  ) : (
                    <div className="ba-brand-live-placeholder">
                      <ImageIcon size={28} />
                      <small>
                        {tr(
                          'Upload a file or paste URL to preview',
                          'ارفع ملفاً أو الصق رابطاً لمعاينته هنا',
                        )}
                      </small>
                    </div>
                  )}
                </div>

                <div className="ba-brand-live-meta">
                  <div className="ba-brand-live-badges">
                    <span className="ba-media-tag">{activeRoleCard.title}</span>
                    <span
                      className={`ba-scope-pill ${visibilityScope === 'admin_only' ? 'is-private' : 'is-shared'}`}
                    >
                      {visibilityScope === 'admin_only'
                        ? tr('Admin Only', 'للأدمين فقط')
                        : tr('Shared w/ Agencies', 'مشترك مع الوكالات')}
                    </span>
                  </div>

                  <strong>
                    {name.trim() ||
                      tr('Untitled Brand Asset', 'اسم ملف الهوية يظهر هنا')}
                  </strong>

                  <small dir="ltr" className="ba-brand-live-format">
                    {liveFormatLabel} · {categoryLabel}
                  </small>

                  {altText.trim() && subtype !== 'palette' && (
                    <small className="ba-brand-live-alt">
                      Alt: {altText.trim()}
                    </small>
                  )}

                  {description.trim() && (
                    <p className="ba-brand-live-desc">{description.trim()}</p>
                  )}

                  <div className="ba-media-tags">
                    {(parsedTags.length
                      ? parsedTags
                      : [roleDefaultTag(subtype)]
                    )
                      .slice(0, 4)
                      .map(tag => (
                        <span key={tag} className="ba-media-tag">
                          {tag}
                        </span>
                      ))}
                  </div>
                </div>
              </div>
            </aside>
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
              disabled={saving}
              onClick={onClose}
            >
              {tr('Cancel', 'إلغاء', 'Annuleren', 'Abbrechen')}
            </button>
            <button type="submit" className="ba-btn primary" disabled={saving}>
              {saving ? (
                <>
                  <LoaderCircle size={15} className="animate-spin" />
                  <span>
                    {tr(
                      'Uploading & Saving...',
                      'جارٍ الرفع والحفظ...',
                      'Opslaan...',
                      'Wird gespeichert...',
                    )}
                  </span>
                </>
              ) : (
                <>
                  <UploadCloud size={15} />
                  <span>
                    {initialRecord
                      ? tr(
                          'Save Changes',
                          'حفظ التعديلات',
                          'Wijzigingen opslaan',
                          'Änderungen speichern',
                        )
                      : tr(
                          'Upload & Save Asset',
                          'رفع وحفظ الملف',
                          'Uploaden & opslaan',
                          'Hochladen & speichern',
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
