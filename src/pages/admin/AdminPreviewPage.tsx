import { translateTextForLanguage } from '../../i18n/display';
import { useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  BookOpen,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  HelpCircle,
  Image as ImageIcon,
  LoaderCircle,
  Palette,
  Share2,
  ShieldCheck,
} from 'lucide-react';
import { localizeManagedTemplate } from './managed-template';
import { useSearchParams } from 'react-router-dom';
import { useAdminManagement } from '../../backend/adminManagement';
import { useManagedTemplatePreview } from '../../backend/templateOwnership';
import { useGlobalFunnelTemplates } from '../../backend/globalFunnelTemplates';
import { backendError, db, primaryDb } from '../../backend/firebase';
import { decodeFirestoreValue } from '../../backend/firestoreCodec';
import {
  buildShareableMediaAssetLink,
  businessAssetToManagedTemplate,
  copyTextToClipboardReliable,
  downloadBusinessAssetFile,
  formatBusinessAssetTimestamp,
  formatKnowledgeResourcePlainText,
  type AdminBusinessAssetRecord,
} from '../../backend/adminBusinessAssets';
import {
  detectAssetViewerKind,
  EmbeddedAssetFileViewer,
  PreviewLoadingCard,
} from '../../components/business-assets/EmbeddedAssetFileViewer';
import { showToast } from '../../utils/toast';
import type { RootState } from '../../store';
import type { ManagementResource } from './live-model';
import { TemplateContent } from './AdminRecordDetails';
import { StandaloneTemplatePreview, useTemplatePreviewLanguage } from '../TemplatePreviewPage';
import { readExternalAdminDraftPreview } from '../externalPreview';
import type { Asset } from '../asset-model';
import type { BuilderDocument } from '../BuilderWorkspace';
import { pageCatalogTemplates } from '../../backend/pageTemplateCatalog';
import { templateDesignAsset } from '../TemplateDesign';
import './admin-live.css';

/** Full-page version of the admin preview, opened in a new tab from the management tables & Business Assets hub. */
export function AdminPreviewPage() {
  const [params] = useSearchParams();
  const language = useTemplatePreviewLanguage(params.get('lang'));
  const draftKey = params.get('draftKey') || '';
  if (draftKey) {
    return <AdminDraftSiteExternalPreview draftKey={draftKey} language={language} />;
  }
  if (params.get('source') === 'step') {
    return <AdminStepTemplatePreview templateId={params.get('template') || ''} language={language} />;
  }
  if (params.get('businessAsset')) {
    return (
      <AdminBusinessAssetPreview
        assetId={params.get('businessAsset') || ''}
        adminUidParam={params.get('admin') || ''}
        language={language}
      />
    );
  }
  if (params.get('tenant') && params.get('asset')) {
    return (
      <AdminDirectTenantAssetPreview
        tenantId={params.get('tenant') || ''}
        assetId={params.get('asset') || ''}
        language={language}
      />
    );
  }
  return <AdminCatalogOrRecordPreview language={language} />;
}

function AdminDraftSiteExternalPreview({ draftKey, language }: { draftKey: string; language: string }) {
  const ar = language.startsWith('ar');
  const t = (en: string, arabic: string) => (ar ? arabic : translateTextForLanguage(en, language || 'en'));
  const draft = useMemo(() => readExternalAdminDraftPreview(draftKey), [draftKey]);
  const localizedRecord = useMemo(
    () => (draft?.templateRecord ? localizeManagedTemplate(draft.templateRecord, ar) : undefined),
    [ar, draft?.templateRecord],
  );
  const asset = useMemo<Asset | undefined>(() => {
    if (!draft) return undefined;
    if (localizedRecord) {
      const pageTemplate = pageCatalogTemplates([localizedRecord])[0];
      if (pageTemplate) return templateDesignAsset(pageTemplate);
    }
    const docData = localizedRecord?.builderDocument || draft.document;
    if (!docData?.pages?.length) return undefined;
    return {
      id: localizedRecord?.id || 'draft-preview',
      name: localizedRecord?.name || draft.name || t('Preview', 'معاينة'),
      kind: draft.kind || (localizedRecord?.category === 'Funnels' ? 'funnel' : 'website'),
      formAsset: Boolean(draft.template?.formAsset || localizedRecord?.category === 'Forms'),
      templateDesign: draft.template?.templateDesign,
      domain: draft.domain || '',
      image: draft.image || docData.pages[0]?.featuredImage || '',
      description: localizedRecord?.description || '',
      updated: new Date().toISOString(),
      settings: draft.settings || {
        color: docData.theme?.color || '#7C3AED',
        navigation: docData.pages.map(p => p.name).join(', '),
        seo: draft.name,
      },
      document: docData,
    };
  }, [draft, localizedRecord]);

  return (
    <StandaloneTemplatePreview
      key={`${draftKey}:${language}`}
      title={asset?.name || draft?.name || t('Template preview', 'معاينة القالب')}
      asset={asset}
      language={language}
      template={Boolean(draft?.templateRecord || draft?.template?.templateDesign)}
      showLanguageToggle
    >
      <PreviewLoadingCard
        language={language}
        error={!draft ? t('Draft preview expired. Reopen preview from the editor.', 'انتهت جلسة معاينة المسودة. أعد فتح المعاينة من المحرر.') : undefined}
      />
    </StandaloneTemplatePreview>
  );
}

function AdminBusinessAssetPreview({
  assetId,
  adminUidParam,
  language,
}: {
  assetId: string;
  adminUidParam: string;
  language: string;
}) {
  const ar = language.startsWith('ar');
  const t = (en: string, arabic: string) =>
    ar ? arabic : translateTextForLanguage(en, language || 'en');
  const authState = useSelector((s: RootState) => s.auth);
  const effectiveAdminUid = adminUidParam || authState.user?.id || '';
  const firestoreDb = !authState.impersonation ? primaryDb : db;
  const [state, setState] = useState<{
    loading: boolean;
    error: string;
    record?: AdminBusinessAssetRecord;
  }>({ loading: true, error: '' });
  const [copied, setCopied] = useState(false);
  const [sharedCopied, setSharedCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const handleDownloadRecordFile = async (rec: AdminBusinessAssetRecord) => {
    if (downloading) return;
    setDownloading(true);
    try {
      const savedName = await downloadBusinessAssetFile(rec);
      showToast.success(
        t(`Downloaded "${savedName}"`, `تم تحميل "${savedName}" بنجاح`),
      );
    } catch (err) {
      showToast.error(backendError(err));
    } finally {
      setDownloading(false);
    }
  };

  const handleShareRecordLink = async (rec: AdminBusinessAssetRecord) => {
    const shareUrl = buildShareableMediaAssetLink(rec, effectiveAdminUid, language);
    const ok = await copyTextToClipboardReliable(shareUrl);
    if (ok) {
      setSharedCopied(true);
      window.setTimeout(() => setSharedCopied(false), 1800);
      showToast.success(
        t('Shareable link copied!', 'تم نسخ رابط المشاركة بنجاح!'),
      );
    }
  };

  useEffect(() => {
    if (!effectiveAdminUid || !assetId || assetId.includes('/')) {
      setState({ loading: false, error: t('Invalid business asset link.', 'رابط الأصل غير صالح.') });
      return;
    }
    setState({ loading: true, error: '' });
    return onSnapshot(
      doc(firestoreDb, 'workspaces', effectiveAdminUid, 'business_assets', assetId),
      snap => {
        if (!snap.exists()) {
          setState({ loading: false, error: t('This asset is unavailable.', 'هذا الأصل غير متاح.') });
          return;
        }
        const decoded = {
          ...(decodeFirestoreValue(snap.data()) as AdminBusinessAssetRecord),
          id: snap.id,
        };
        setState({ loading: false, error: '', record: decoded });
      },
      err => setState({ loading: false, error: backendError(err) }),
    );
  }, [effectiveAdminUid, assetId, firestoreDb]);

  const record = state.record;

  const asset = useMemo<Asset | undefined>(() => {
    if (!record || !['website', 'funnel', 'landing', 'form'].includes(record.kind)) return undefined;
    const managed = businessAssetToManagedTemplate(record, ar);
    const pageTpl = pageCatalogTemplates([managed])[0];
    if (pageTpl) return templateDesignAsset(pageTpl);
    const docVal = managed.builderDocument;
    if (!docVal?.pages?.length) return undefined;
    return {
      id: record.id,
      name: managed.name,
      document: docVal,
      kind: record.kind === 'funnel' ? 'funnel' : 'website',
      formAsset: record.kind === 'form',
      image: record.thumbnail || docVal.pages[0]?.featuredImage || '',
      domain: record.domain || '',
      description: managed.description || '',
      updated: '',
      settings: {
        color: record.color || docVal.theme?.color || '#7C3AED',
        navigation: docVal.pages.map(p => p.name).join(', '),
        seo: managed.name,
      },
    };
  }, [record, ar]);

  if (record?.kind === 'media') {
    const roleLabel =
      record.mediaSubtype === 'logo'
        ? t('Brand Logo', 'شعار الهوية')
        : record.mediaSubtype === 'cover'
          ? t('Cover / Hero Image', 'غلاف وصورة رئيسية')
          : record.mediaSubtype === 'banner'
            ? t('Promo Banner', 'بانر تسويقي')
            : record.mediaSubtype === 'icon'
              ? t('App Icon / Favicon', 'أيقونة / Favicon')
              : record.mediaSubtype === 'guidelines'
                ? t('Brand Guidelines (PDF)', 'دليل الهوية (PDF)')
                : record.mediaSubtype === 'palette'
                  ? t('Color & Font Kit', 'لوحة الألوان والخطوط')
                  : t('Brand & Media Asset', 'ملف هوية ووسائط');

    return (
      <main
        className="template-preview-page"
        lang={language}
        dir={ar ? 'rtl' : 'ltr'}
      >
        <header className="template-preview-header">
          <div className="tp-dock-inner">
            <div className="tp-dock-brand">
              <span className="tp-dock-badge">
                {record.mediaSubtype === 'palette' ? <Palette size={13} /> : <ImageIcon size={13} />}
                {roleLabel}
              </span>
              <h1 title={record.name}>{record.name}</h1>
              <span className="tp-dock-readonly">
                <ShieldCheck size={13} />
                <span>
                  {[record.fileFormat, record.fileSizeLabel].filter(Boolean).join(' · ')}
                  {' · '}
                  {formatBusinessAssetTimestamp(record.updatedAt || record.createdAt, language)}
                </span>
              </span>
            </div>

            <div className="tp-dock-end">
              <button
                type="button"
                className="tp-knowledge-action-btn"
                onClick={() => void handleShareRecordLink(record)}
              >
                {sharedCopied ? <Check size={14} color="#10b981" /> : <Share2 size={14} />}
                <span>
                  {sharedCopied
                    ? t('Link Copied', 'تم نسخ الرابط')
                    : t('Share Link', 'مشاركة الرابط')}
                </span>
              </button>
              <button
                type="button"
                className="tp-knowledge-action-btn is-primary"
                disabled={downloading}
                onClick={() => void handleDownloadRecordFile(record)}
              >
                {downloading ? <LoaderCircle size={14} className="animate-spin" /> : <Download size={14} />}
                <span>{t('Download File', 'تحميل الملف')}</span>
              </button>
            </div>
          </div>
        </header>

        <div className="tp-asset-reader-shell">
          <EmbeddedAssetFileViewer
            title={record.name}
            url={record.url}
            storagePath={record.storagePath}
            fileFormat={record.fileFormat}
            fileSizeLabel={record.fileSizeLabel}
            mediaSubtype={record.mediaSubtype}
            paletteColors={record.paletteColors}
            headingFont={record.headingFont}
            bodyFont={record.bodyFont}
            altText={record.altText}
            description={record.description}
            language={language}
            mode="page"
            downloading={downloading}
            onDownload={() => void handleDownloadRecordFile(record)}
            onShare={() => void handleShareRecordLink(record)}
          />
        </div>
      </main>
    );
  }

  if (record?.kind === 'knowledge') {
    const typeLabel =
      record.resourceType === 'faq'
        ? t('FAQ', 'الأسئلة الشائعة')
        : record.resourceType === 'privacy_policy'
          ? t('Privacy Policy', 'سياسة الخصوصية')
          : record.resourceType === 'terms_of_use'
            ? t('Terms of Use', 'شروط الاستخدام')
            : record.resourceType === 'best_practices'
              ? t('Best Practices', 'أفضل الممارسات')
              : record.resourceType === 'getting_started'
                ? t('Getting Started Guide', 'دليل البدء')
                : t('Knowledge Resource', 'مورد معرفي');

    const attachedUrl = (record.externalUrl || record.url || '').trim();
    const viewerKind = detectAssetViewerKind({
      title: record.name,
      url: attachedUrl,
      storagePath: record.storagePath,
      fileFormat: record.fileFormat,
      sourceFileName: record.sourceFileName,
      fileSizeLabel: record.sourceFileSizeLabel,
    });
    const hasEmbeddedFile = viewerKind !== 'none';

    // Suppress auto-seeded "Attached reference document: ..." placeholder section when the live PDF/file itself is rendered
    const meaningfulSections = (record.sections || []).filter(sec => {
      const body = (sec.body || '').trim();
      if (!body && !sec.heading?.trim()) return false;
      if (
        hasEmbeddedFile &&
        /^(Attached reference document:|مستند مرجعي مرفق:)/i.test(body)
      ) {
        return false;
      }
      return true;
    });
    const hasCustomArticleContent =
      meaningfulSections.length > 0 || (record.faqItems || []).length > 0;

    return (
      <main
        className="template-preview-page"
        lang={language}
        dir={ar ? 'rtl' : 'ltr'}
      >
        <header className="template-preview-header">
          <div className="tp-dock-inner">
            <div className="tp-dock-brand">
              <span className="tp-dock-badge">
                {record.resourceType === 'faq' ? <HelpCircle size={13} /> : <BookOpen size={13} />}
                {typeLabel}
              </span>
              <h1 title={record.name}>{record.name}</h1>
              <span className="tp-dock-readonly">
                <ShieldCheck size={13} />
                <span>
                  {record.status === 'Published' ? t('Published', 'منشور') : t('Draft', 'مسودة')}
                  {' · '}
                  {formatBusinessAssetTimestamp(record.updatedAt || record.createdAt, language)}
                </span>
              </span>
            </div>

            <div className="tp-dock-end">
              {hasCustomArticleContent && (
                <button
                  type="button"
                  className="tp-knowledge-action-btn"
                  onClick={() => {
                    void copyTextToClipboardReliable(formatKnowledgeResourcePlainText(record));
                    setCopied(true);
                    window.setTimeout(() => setCopied(false), 1800);
                  }}
                >
                  {copied ? <Check size={14} color="#10b981" /> : <Copy size={14} />}
                  <span>{copied ? t('Copied', 'تم النسخ') : t('Copy Content', 'نسخ المحتوى')}</span>
                </button>
              )}
              {hasEmbeddedFile && (
                <button
                  type="button"
                  className="tp-knowledge-action-btn"
                  disabled={downloading}
                  onClick={() => void handleDownloadRecordFile(record)}
                >
                  {downloading ? <LoaderCircle size={14} className="animate-spin" /> : <Download size={14} />}
                  <span>{t('Download File', 'تحميل الملف')}</span>
                </button>
              )}
              {attachedUrl && /^https?:\/\//i.test(attachedUrl) && (
                <a
                  href={attachedUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tp-knowledge-action-btn is-primary"
                >
                  <ExternalLink size={14} />
                  <span>{t('Open Original', 'فتح الملف الأصلي')}</span>
                </a>
              )}
            </div>
          </div>
        </header>

        <div className="tp-asset-reader-shell">
          {hasEmbeddedFile && (
            <EmbeddedAssetFileViewer
              title={record.name}
              url={attachedUrl}
              storagePath={record.storagePath}
              fileFormat={record.fileFormat}
              sourceFileName={record.sourceFileName}
              fileSizeLabel={record.sourceFileSizeLabel}
              description={record.description}
              language={language}
              mode="page"
              downloading={downloading}
              onDownload={() => void handleDownloadRecordFile(record)}
              onShare={() => void handleShareRecordLink(record)}
            />
          )}

          {(!hasEmbeddedFile || hasCustomArticleContent) && (
            <article className="tp-knowledge-article-card">
              <div className="tp-knowledge-article-head">
                <h2>{record.name}</h2>
                {record.description && <p>{record.description}</p>}
              </div>

              {meaningfulSections.length > 0 && (
                <div className="tp-knowledge-sections-stack">
                  {meaningfulSections.map((sec, idx) => (
                    <section key={sec.id || idx} className="tp-knowledge-sec-block">
                      {sec.heading && (
                        <h3>
                          <FileText size={16} color="#7c3aed" />
                          <span>{sec.heading}</span>
                        </h3>
                      )}
                      {sec.body && <div className="tp-knowledge-sec-body">{sec.body}</div>}
                    </section>
                  ))}
                </div>
              )}

              {(record.faqItems || []).length > 0 && (
                <div className="tp-knowledge-faqs-stack">
                  <h3>{t('Frequently Asked Questions', 'الأسئلة والأجوبة')}</h3>
                  {(record.faqItems || []).map((faq, idx) => (
                    <div key={faq.id || idx} className="tp-knowledge-faq-box">
                      <strong>{faq.question}</strong>
                      <p>{faq.answer}</p>
                    </div>
                  ))}
                </div>
              )}
            </article>
          )}
        </div>
      </main>
    );
  }

  const title = record
    ? ar && record.title_ar
      ? record.title_ar
      : record.name
    : t('Business Asset Preview', 'معاينة الأصل');

  return (
    <StandaloneTemplatePreview
      key={`biz:${assetId}:${language}`}
      title={title}
      asset={asset}
      language={language}
      template={Boolean(record?.design_en || record?.design_ar)}
      showLanguageToggle
    >
      <PreviewLoadingCard
        language={language}
        error={
          state.error ||
          (!state.loading ? t('This item is unavailable.', 'هذا العنصر غير متاح.') : undefined)
        }
      />
    </StandaloneTemplatePreview>
  );
}

function AdminDirectTenantAssetPreview({
  tenantId,
  assetId,
  language,
}: {
  tenantId: string;
  assetId: string;
  language: string;
}) {
  const ar = language.startsWith('ar');
  const t = (en: string, arabic: string) =>
    ar ? arabic : translateTextForLanguage(en, language || 'en');
  const authState = useSelector((s: RootState) => s.auth);
  const firestoreDb = !authState.impersonation ? primaryDb : db;
  const [state, setState] = useState<{
    loading: boolean;
    error: string;
    data?: Record<string, any>;
  }>({ loading: true, error: '' });

  useEffect(() => {
    if (!tenantId || !assetId || tenantId.includes('/') || assetId.includes('/')) {
      setState({ loading: false, error: t('Invalid preview target.', 'هدف المعاينة غير صالح.') });
      return;
    }
    setState({ loading: true, error: '' });
    return onSnapshot(
      doc(firestoreDb, 'tenants', tenantId, 'assets', assetId),
      snap => {
        if (!snap.exists()) {
          setState({ loading: false, error: t('This item is unavailable.', 'هذا العنصر غير متاح.') });
          return;
        }
        setState({
          loading: false,
          error: '',
          data: decodeFirestoreValue(snap.data()) as Record<string, any>,
        });
      },
      err => setState({ loading: false, error: backendError(err) }),
    );
  }, [tenantId, assetId, firestoreDb]);

  const asset = useMemo<Asset | undefined>(() => {
    const d = state.data;
    if (!d?.document?.pages?.length) return undefined;
    const docVal = d.document as BuilderDocument;
    return {
      id: assetId,
      name: String(d.name || assetId),
      document: docVal,
      kind: d.kind === 'funnel' ? 'funnel' : 'website',
      formAsset: Boolean(d.formAsset),
      image: String(d.image || docVal.pages[0]?.featuredImage || ''),
      domain: String(d.publishedUrl || d.domain || ''),
      description: String(d.description || ''),
      updated: String(d.updated || ''),
      settings: d.settings || {
        color: docVal.theme?.color || '#7C3AED',
        navigation: docVal.pages.map(p => p.name).join(', '),
        seo: String(d.name || assetId),
      },
    };
  }, [state.data, assetId]);

  const title = state.data ? String(state.data.name || assetId) : t('Workspace Preview', 'معاينة مساحة العمل');

  return (
    <StandaloneTemplatePreview
      key={`tenant:${tenantId}:${assetId}:${language}`}
      title={title}
      asset={asset}
      language={language}
      template={false}
      showLanguageToggle
    >
      <PreviewLoadingCard
        language={language}
        error={
          state.error ||
          (!state.loading ? t('This item is unavailable.', 'هذا العنصر غير متاح.') : undefined)
        }
      />
    </StandaloneTemplatePreview>
  );
}

function AdminStepTemplatePreview({ templateId, language }: { templateId: string; language: string }) {
  const ar = language.startsWith('ar');
  const t = (en: string, arabic: string) => (ar ? arabic : translateTextForLanguage(en, language || 'en'));
  const { templates, loading, error } = useGlobalFunnelTemplates({ includeDrafts: true, language });
  const selected = templates.find(item => item.id === templateId);
  const asset = useMemo<Asset | undefined>(() => {
    if (!selected) return undefined;
    return {
      id: selected.id,
      kind: 'funnel',
      name: selected.title,
      domain: '',
      image: selected.page.featuredImage || selected.thumbnail || '',
      updated: selected.updated || new Date().toISOString(),
      description: selected.description,
      settings: {
        seo: selected.title,
        navigation: selected.page.name,
        color: selected.color || '#6366f1',
      },
      document: {
        pages: [selected.page],
        steps: [{ id: selected.page.id, label: selected.page.name, pageId: selected.page.id, type: selected.category }],
        funnel: {
          name: selected.title,
          goal: selected.category,
          audience: '',
          offer: selected.title,
          events: [],
          status: selected.status,
          pagesFlow: [selected.page.id],
        },
        theme: {
          color: selected.color || '#6366f1',
          font: ar ? 'Cairo' : 'Inter',
          corners: 'Rounded',
        },
      },
    };
  }, [selected, ar]);

  return (
    <StandaloneTemplatePreview
      key={`${templateId}:${language}`}
      title={selected?.title || t('Step Template Preview', 'معاينة قالب الخطوة')}
      asset={asset}
      language={language}
      template={false}
      showLanguageToggle
    >
      <PreviewLoadingCard
        language={language}
        error={error || (!loading ? t('This item is unavailable.', 'هذا العنصر غير متاح.') : undefined)}
      />
    </StandaloneTemplatePreview>
  );
}

function AdminCatalogOrRecordPreview({ language }: { language: string }) {
  const [params] = useSearchParams();
  const ar = language.startsWith('ar'), t = (en: string, arabic: string) => ar ? arabic : translateTextForLanguage(en, language || 'en');
  const templateId = params.get('template') || '', recordPath = params.get('record') || '';
  const resources = useMemo<ManagementResource[]>(() => recordPath ? ['assets'] : [], [recordPath]);
  const preview = useManagedTemplatePreview(templateId, params.get('source'));
  const live = useAdminManagement(resources, false, false, 0, !!recordPath && !templateId);
  const template = useMemo(() => preview.template && localizeManagedTemplate(preview.template, ar), [preview.template, ar]);
  const templateAsset = useMemo(() => {
    if (!template) return;
    const pageTemplate = pageCatalogTemplates([template])[0];
    if (pageTemplate) return templateDesignAsset(pageTemplate);
  }, [template]);
  const loading = templateId ? preview.loading : !!recordPath && live.loading;
  const error = templateId ? preview.error : live.error;
  const record = !templateId && recordPath ? live.records.find(item => item.path === recordPath) : undefined;
  const name = template?.name || (record ? String(record.data.name || record.id) : t('Preview', 'معاينة'));
  const document: BuilderDocument | undefined = template?.builderDocument || template?.pageTemplate?.builderDocument || record?.data.document;
  const asset: Asset | undefined = templateAsset || (document?.pages?.length ? {
    id: templateId || record?.id || 'preview', name, document,
    kind: template?.category === 'Funnels' || record?.data.kind === 'funnel' ? 'funnel' : 'website',
    formAsset: template?.category === 'Forms' || record?.data.formAsset === true,
    image: template?.pageTemplate?.image || record?.data.image || document.pages[0]?.featuredImage || '',
    domain: '', description: template?.description || '', updated: '',
    settings: record?.data.settings || { color: document.theme?.color || '#7C3AED', navigation: document.pages.map(page => page.name).join(', '), seo: name },
  } : undefined);
  return <StandaloneTemplatePreview key={templateId ? preview.key : recordPath} title={name} asset={asset} language={language} template={!!templateId}>
    {template ? <div className="adm-live"><TemplateContent template={template}/></div>
      : <PreviewLoadingCard language={language} error={error || (!loading ? t('This item is unavailable.', 'هذا العنصر غير متاح.') : undefined)} />}
  </StandaloneTemplatePreview>;
}
