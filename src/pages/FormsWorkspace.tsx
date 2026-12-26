import { BookingSelect as DashboardSelect } from './booking/BookingSelect';
import { TemplateFormShowcase, isHalfWidthFormField } from './TemplateBlocks';
import { hexLuminance, normalizeHexColor, resolveFormTheme } from './form-theme';
import { FormCustomThemeEditor, type FormCustomColors } from './FormCustomThemeEditor';
import { useActiveBrandKit } from '../branding/activeBrandKit';
import { useUILanguage, translateText, formatDisplayMessage } from '../i18n/display';
import { motion } from 'framer-motion';
import { useActiveLine, usePaneReveal, useWorkspaceMotion } from './WorkspaceMotion';
import React, { useState, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { useSelector } from 'react-redux';
import { collection, deleteDoc, doc, onSnapshot, query, where } from 'firebase/firestore';
import { createPageAsset } from './page-templates';
import type { Asset, Workspace } from './asset-model';
import { readWorkspace } from './asset-model';
import { BuilderWorkspace } from './BuilderWorkspace';
import { findFormSection } from './form-sections';
import { changeSection } from './funnel-tree';
import { flushAssetWrites, useEntities } from '../backend/workspace';
import { CRMRouting } from './CRMRouting';
import { publishWorkspaceAsset, unpublishWorkspaceAsset, deleteWorkspaceAsset } from '../backend/hosting';
import { backendError, db } from '../backend/firebase';
import { PUBLISHED_SITES } from '../backend/siteDomains';
import type { RootState } from '../store';
import { generateBuilderDraft } from '../backend/aiBuilders';
import { defaultFormSubmitLabel, defaultFormThankYou, detectTextLanguage } from './asset-language';
import { BuilderBriefDialog } from './BuilderBriefDialog';
import { TemplateSelectionModal } from './TemplateSelectionModal';
import { openExternalAssetPreview } from './externalPreview';
import { showToast } from '../utils/toast';
import { useWorkspaceAccess } from './settings/useModuleAccess';
import { pageTemplates, type FormField, type FormFieldType, FORM_BACKGROUND_PRESETS, type FormBackgroundPreset } from './page-template-data';
import { usePageTemplateCatalog } from '../backend/pageTemplateCatalog';
import { BrandMediaPickerButton, KnowledgeResourcePickerButton } from '../components/business-assets/BusinessAssetPickers';
import { WorkspaceMediaPickerButton } from '../components/media-storage/WorkspaceMediaPicker';
import {
  Plus,
  Search,
  Globe,
  Share2,
  Trash2,
  Copy,
  ChevronDown,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  Inbox,
  Settings2,
  CheckCircle2,
  Sparkles,
  Layers,
  ArrowLeft,
  X,
  ExternalLink,
  Code2,
  SlidersHorizontal,
  FileText,
  Mail,
  Phone,
  Hash,
  AlignLeft,
  ListFilter,
  CheckSquare,
  CircleDot,
  Send,
  LoaderCircle,
  HelpCircle,
  Star,
  Check,
  Palette
} from 'lucide-react';
import './form-fields.css';

export type { FormField, FormFieldType };

interface FormsWorkspaceProps {
  workspace: Workspace;
  save: (update: (w: Workspace) => Workspace) => Promise<unknown>;
  go: (path: string) => void;
  loading?: boolean;
  initialSelected?: string;
  onComplete?: (asset: Asset) => void;
  onCancel?: () => void;
  onStudioChange?: (open: boolean) => void;
}

const PRESET_OPTIONS: Record<string, string[]> = {
  'Inquiry Topics': ['General Inquiry', 'Sales & Pricing', 'Technical Support', 'Partnership Opportunity'],
  'Budget Ranges': ['Under $1,000', '$1,000 - $5,000', '$5,000 - $15,000', '$15,000+'],
  'Timeline Urgency': ['Immediately (Within 1-2 weeks)', 'This Month', 'Next Quarter', 'Flexible / Exploring options'],
  'Satisfaction Rating': ['⭐⭐⭐⭐⭐ 5 - Outstanding', '⭐⭐⭐⭐ 4 - Very Good', '⭐⭐⭐ 3 - Average', '⭐⭐ 2 - Needs Improvement', '⭐ 1 - Unsatisfactory'],
  'Yes / No': ['Yes', 'No'],
  'Contact Preference': ['Email', 'Phone call', 'WhatsApp', 'SMS text message']
};

interface CustomSelectBoxProps {
  value: string;
  placeholder?: string;
  options: string[];
  onChange: (val: string) => void;
  disabled?: boolean;
  required?: boolean;
  id?: string;
  name?: string;
}

function CustomSelectBox({
  value,
  placeholder = 'Select an option...',
  options = [],
  onChange,
  disabled = false,
  required = false,
  id,
  name
}: CustomSelectBoxProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const selectedOption = options.find(o => o.trim() === (value || '').trim()) || '';

  return (
    <div className="form-custom-select-wrapper" ref={containerRef}>
      {name && <input type="hidden" name={name} value={value} required={required} />}
      <button
        type="button"
        id={id}
        className={`form-custom-select-trigger ${isOpen ? 'is-open' : ''}`}
        onClick={() => !disabled && setIsOpen(!isOpen)}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
      >
        <span className={selectedOption ? '' : 'select-placeholder'}>
          {selectedOption || placeholder}
        </span>
        <ChevronDown size={16} className="select-chevron" />
      </button>

      {isOpen && (
        <div className="form-custom-select-dropdown" role="listbox">
          {placeholder && (
            <div
              className={`form-custom-select-option ${!value ? 'is-selected' : ''}`}
              role="option"
              aria-selected={!value}
              onClick={() => {
                onChange('');
                setIsOpen(false);
              }}
            >
              <span style={{ color: 'var(--form-text-muted)' }}>{placeholder}</span>
              {!value && <CheckCircle2 size={14} color="#7C3AED" />}
            </div>
          )}
          {options.map((opt, idx) => {
            const isSel = opt.trim() === (value || '').trim();
            return (
              <div
                key={idx}
                className={`form-custom-select-option ${isSel ? 'is-selected' : ''}`}
                role="option"
                aria-selected={isSel}
                onClick={() => {
                  onChange(opt.trim());
                  setIsOpen(false);
                }}
              >
                <span>{opt}</span>
                {isSel && <CheckCircle2 size={14} color="#7C3AED" />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface DeleteFormModalProps {
  form: Asset | null;
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
  deleting: boolean;
}

function DeleteFormModal({ form, isOpen, onClose, onConfirm, deleting }: DeleteFormModalProps) {
  const language = useUILanguage();
  const { reveal } = useWorkspaceMotion();
  if (!isOpen || !form) return null;

  const isPublished = form.document?.funnel?.status === 'Published';
  let fieldCount = 0;
  try {
    const raw = findFormSection(form.document?.pages?.[0]?.sections ?? [])?.content.customFields;
    fieldCount = raw ? JSON.parse(raw).length : 0;
  } catch {
    fieldCount = 0;
  }

  return createPortal(
    <div className="delete-form-modal-overlay" onClick={onClose}>
      <motion.div {...reveal} role="alertdialog" aria-modal="true" aria-label={translateText("Delete Form Permanently?")} className="delete-form-modal-card" onClick={e => e.stopPropagation()}>
        <div className="delete-form-modal-header">
          <div className="delete-form-icon-halo">
            <Trash2 size={24} />
          </div>
          <div className="delete-form-modal-title-wrap">
            <h3>{translateText("Delete Form Permanently?")}</h3>
            <p>{translateText("This will remove the form asset from your workspace.")}</p>
          </div>
          <button className="delete-form-close-btn" onClick={onClose} title={translateText("Cancel")}>
            <X size={18} />
          </button>
        </div>

        <div className="delete-form-modal-body">
          <div className="delete-form-asset-preview">
            <div className="delete-form-asset-info">
              <span className="delete-form-asset-name">{form.name}</span>
              <div className="delete-form-asset-meta">
                <span>{formatDisplayMessage(fieldCount === 1 ? '{{0}} input field' : '{{0}} input fields', fieldCount)}</span>
                <span>•</span>
                <span>{translateText("Updated ")}{new Date(form.updated).toLocaleDateString(language)}</span>
              </div>
            </div>
            <span className={`form-status-pill ${isPublished ? 'published' : 'draft'}`}>
              {isPublished ? translateText("Published & Live") : translateText("Draft")}
            </span>
          </div>

          {isPublished ? (
            <div className="delete-form-warning-callout">
              <span style={{ fontSize: 16 }}>⚠️</span>
              <div>
                <strong>{translateText("Warning: This form is currently Live.")}</strong>
                <div style={{ marginTop: 2 }}>
                  {translateText("Deleting it will immediately unpublish the form, deactivate its live URL, and remove it from any linked funnels or websites.")}
                </div>
              </div>
            </div>
          ) : (
            <div className="delete-form-warning-callout">
              <span style={{ fontSize: 16 }}>ℹ️</span>
              <div>
                {translateText("This form and all configured fields will be permanently deleted from your workspace. This action cannot be undone.")}
              </div>
            </div>
          )}
        </div>

        <div className="delete-form-modal-footer">
          <button className="delete-btn-cancel" onClick={onClose} disabled={deleting}>{translateText("Cancel")}</button>
          <button className="delete-btn-confirm" onClick={onConfirm} disabled={deleting}>
            {deleting ? (
              <>
                <LoaderCircle size={15} className="animate-spin" />
                {translateText("Deleting Form...")}
              </>
            ) : (
              <>
                <Trash2 size={15} />
                {translateText("Delete Form")}
              </>
            )}
          </button>
        </div>
      </motion.div>
    </div>,
    document.body
  );
}

const currentIso = () => new Date().toISOString();
const makeFieldId = (type: string) => `${type}_${crypto.randomUUID().slice(0, 8)}`;
const EMPTY_ASSET_MAP = new Map<string, Asset>();
const EMPTY_URL_MAP = new Map<string, string>();
const EMPTY_COUNT_MAP = new Map<string, number>();

function useFields(serialized?: string): FormField[] {
  return useMemo(() => {
    try {
      return JSON.parse(serialized || '[]');
    } catch {
      return [];
    }
  }, [serialized]);
}

// The serialized schema is re-parsed after each field change. Compare the displayed
// values so unrelated fields (including long option lists) keep their rendered preview.
const FieldPreview = React.memo(function FieldPreview({ field }: { field: FormField }) {
  useUILanguage();
  return (
    <div>
    {field.type === 'textarea' ? (
      <div className="form-field-preview-control" style={{ minHeight: 64, alignItems: 'flex-start' }}>
        <span>{field.placeholder || translateText("Long text message...")}</span>
      </div>
    ) : field.type === 'select' ? (
      <div className="form-field-preview-control select-preview">
        <span>{field.placeholder || translateText("Choose an option...")}</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#7C3AED', fontSize: 12 }}>
          <span>{field.options?.length || 0}{translateText(" choices")}</span>
          <ChevronDown size={15} />
        </div>
      </div>
    ) : field.type === 'radio' ? (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '4px 0' }}>
        {(field.options || []).map((opt, i) => (
          <label key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
            <input type="radio" disabled checked={i === 0} style={{ accentColor: '#7C3AED' }} />
            <span>{opt}</span>
          </label>
        ))}
      </div>
    ) : field.type === 'checkbox' ? (
      <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
        <input type="checkbox" disabled checked style={{ accentColor: '#7C3AED' }} />
        <span>{field.label}</span>
      </label>
    ) : (
      <div className="form-field-preview-control">
        <span>{field.placeholder || field.label}</span>
      </div>
    )}
    {field.helperText && (
      <div style={{ fontSize: 11, color: 'var(--form-text-muted)', marginTop: 4 }}>
        {field.helperText}
      </div>
    )}
  </div>
  );
}, ({ field: a }, { field: b }) =>
  a.type === b.type && a.label === b.label && a.placeholder === b.placeholder &&
  a.helperText === b.helperText && (a.options === b.options ||
    (a.options?.length === b.options?.length && !!a.options?.every((value, i) => value === b.options?.[i])))
);

export function FormsWorkspace({ workspace, save, loading, initialSelected, onComplete, onCancel, onStudioChange }: FormsWorkspaceProps) {
  const { isViewer, canWrite } = useWorkspaceAccess();
  const readOnly = isViewer || !canWrite('funnels');
  const activeLine = useActiveLine('forms-filter');
  const { reveal, card } = useWorkspaceMotion();
  const location = useLocation();
  const navigate = useNavigate();
  const searchParams = useMemo(() => {
    try {
      return new URLSearchParams(location.search);
    } catch {
      return new URLSearchParams();
    }
  }, [location.search]);

  // Read query params for selection, action & builder return
  const querySelected = useMemo(
    () => searchParams.get('selected') || (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('selected') || '' : ''),
    [searchParams]
  );
  const actionParam = useMemo(() => searchParams.get('action') || (location.state as any)?.action || '', [searchParams, location.state]);
  const returnToBuilder = useMemo(() => searchParams.get('returnToBuilder') === 'true' || Boolean((location.state as any)?.returnToBuilder), [searchParams, location.state]);
  const returnUrl = useMemo(() => searchParams.get('returnUrl') || (location.state as any)?.returnUrl || '', [searchParams, location.state]);
  const currentFunnelId = useMemo(() => searchParams.get('currentFunnelId') || (location.state as any)?.currentFunnelId || '', [searchParams, location.state]);

  const tenantId = useSelector((s: RootState) => s.auth.tenant?.id ?? '');
  const crmPipelines = useSelector((s: RootState) => s.crm.pipelines).filter(p => !p.archived);
  const [selected, setSelected] = useState<string>(initialSelected ?? querySelected);
  const [prevQuerySelected, setPrevQuerySelected] = useState(querySelected);
  if (prevQuerySelected !== querySelected) {
    setPrevQuerySelected(querySelected);
    if (querySelected && querySelected !== selected) {
      setSelected(querySelected);
    }
  }
  const uiLang = useUILanguage();
  const ar = uiLang.startsWith('ar');
  const [formMode, setFormMode] = useState<'fast' | 'advanced'>('fast');
  const [mobileStudioPane, setMobileStudioPane] = useState<'canvas' | 'fields' | 'settings'>('canvas');
  const studioGrid = usePaneReveal(mobileStudioPane, ar);
  const [activeTab, setActiveTab] = useState<'builder' | 'preview'>('builder');
  const [selectedFieldId, setSelectedFieldId] = useState<string>('');
  const [working, setBusy] = useState(false);
  const [showAiDraft, setShowAiDraft] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Published' | 'Draft' | 'CRM Connected'>('All');
  const [searchFocused, setSearchFocused] = useState(false);
  const publicationLock = React.useRef(false);
  const [publicationBusy, setPublicationBusy] = useState(false);
  const busy = working || publicationBusy;
  const setPublicationPending = (pending: boolean) => {
    publicationLock.current = pending;
    setPublicationBusy(pending);
  };
  const searchContainerRef = React.useRef<HTMLDivElement>(null);

  // Reuse WorkspaceData's live assets & leads stores instead of opening duplicate collection listeners.
  const workspaceLeads = useEntities<Record<string, unknown>>('leads');
  const [rawLivePublishedSites, setLivePublishedSites] = useState<Map<string, string>>(() => new Map());
  const firebaseFormsMap = EMPTY_ASSET_MAP;
  const livePublishedSites = tenantId ? rawLivePublishedSites : EMPTY_URL_MAP;
  const { liveFormLeadsCount, liveFormLeadsByAsset } = useMemo(() => {
    if (!tenantId || !workspaceLeads.length) {
      return { liveFormLeadsCount: 0, liveFormLeadsByAsset: EMPTY_COUNT_MAP };
    }
    let total = 0;
    const byAsset = new Map<string, number>();
    for (const d of workspaceLeads) {
      if (!d) continue;
      const assetRefId = String(d.sourceAssetId || d.assetId || d.formAssetId || d.funnelId || '');
      const isFormLead =
        Boolean(assetRefId) ||
        /form|funnel|website|landing/i.test(String(d.source || d.channel || ''));
      if (isFormLead) {
        total += 1;
        if (assetRefId) {
          byAsset.set(assetRefId, (byAsset.get(assetRefId) ?? 0) + 1);
        }
      }
    }
    return { liveFormLeadsCount: total, liveFormLeadsByAsset: byAsset };
  }, [tenantId, workspaceLeads]);
  const [optimisticPub, setOptimisticPub] = useState<Record<string, { published: boolean; url?: string }>>({});

  React.useEffect(() => {
    onStudioChange?.(Boolean(selected));
    return () => onStudioChange?.(false);
  }, [selected, onStudioChange]);

  React.useEffect(() => {
    if (!tenantId) return;

    const unsubPublished = onSnapshot(
      query(collection(db, PUBLISHED_SITES), where('tenantId', '==', tenantId)),
      snap => {
        const next = new Map<string, string>();
        const origin = typeof window !== 'undefined' ? window.location.origin : 'https://app.upklick.net';
        snap.docs.forEach(docSnap => {
          const d = docSnap.data();
          const url = d.domain ? `https://${d.domain}` : `${origin}/s/${docSnap.id}`;
          next.set(docSnap.id, url);
        });
        setLivePublishedSites(next);
      },
      () => {}
    );

    return () => {
      unsubPublished();
    };
  }, [tenantId]);

  // Modals & Deletion State
  const [showCRMModal, setShowCRMModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showThemeModal, setShowThemeModal] = useState(false);
  const brandKit = useActiveBrandKit();
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [formToDelete, setFormToDelete] = useState<Asset | null>(null);
  const [deletedFormIds, setDeletedFormIds] = useState<Set<string>>(() => new Set());
  const [isDeleting, setIsDeleting] = useState(false);

  // Inspector Bulk Option Input State
  const [bulkOptionMode, setBulkOptionMode] = useState(false);
  const [bulkOptionText, setBulkOptionText] = useState('');

  // Embedding state
  const [targetId, setTargetId] = useState('');
  const [targetPageId, setTargetPageId] = useState('');

  // Interactive preview state
  const [previewValues, setPreviewValues] = useState<Record<string, string>>({});
  const [previewSubmitted, setPreviewSubmitted] = useState(false);
  const [previewErrors, setPreviewErrors] = useState<Record<string, 'required' | 'email'>>({});

  const handleDeleteForm = async () => {
    if (!formToDelete) return;
    setIsDeleting(true);
    try {
      await deleteWorkspaceAsset(formToDelete.id);
      // The backend delete can fail silently; the Firestore asset then kept the form in
      // "Total Forms Created". Hide it now and remove the asset record directly as well.
      setDeletedFormIds(prev => new Set(prev).add(formToDelete.id));
      if (tenantId) await deleteDoc(doc(db, 'tenants', tenantId, 'assets', formToDelete.id)).catch(() => undefined);
      try {
        await save(w => ({
          ...w,
          assets: w.assets.filter(a => a.id !== formToDelete.id)
        }));
      } catch (saveErr) {
        console.warn('[handleDeleteForm] save sync notice:', saveErr);
      }
      showToast.success(formatDisplayMessage('Form "{{0}}" deleted successfully.', formToDelete.name));
      if (selected === formToDelete.id) {
        setSelected('');
      }
      setFormToDelete(null);
    } catch (err) {
      showToast.error(backendError(err));
    } finally {
      setIsDeleting(false);
    }
  };

  const forms = useMemo(() => {
    const localForms = workspace.assets.filter(a => a.formAsset && !a.archived);
    const localIds = new Set(localForms.map(a => a.id));
    const merged = localForms.map(local => {
      const fb = firebaseFormsMap.get(local.id);
      const opt = optimisticPub[local.id];
      const liveSiteUrl = livePublishedSites.get(local.id) || '';
      const resolvedUrl =
        opt !== undefined
          ? opt.url || ''
          : local.publishedUrl || fb?.publishedUrl || liveSiteUrl;
      const resolvedCrm = local.crmRouting?.pipelineId
        ? local.crmRouting
        : fb?.crmRouting?.pipelineId
          ? fb.crmRouting
          : local.crmRouting;
      return {
        ...local,
        ...(resolvedUrl ? { publishedUrl: resolvedUrl } : { publishedUrl: '' }),
        ...(resolvedCrm ? { crmRouting: resolvedCrm } : {}),
      };
    });
    firebaseFormsMap.forEach((fbAsset, id) => {
      if (!localIds.has(id) && !fbAsset.archived && !deletedFormIds.has(id)) {
        const liveSiteUrl = livePublishedSites.get(id) || '';
        merged.push({
          ...fbAsset,
          publishedUrl: fbAsset.publishedUrl || liveSiteUrl || '',
        });
      }
    });
    return merged.filter(form => !deletedFormIds.has(form.id));
  }, [workspace.assets, firebaseFormsMap, livePublishedSites, optimisticPub, deletedFormIds]);

  const isFormLive = React.useCallback(
    (item: Asset): boolean => {
      const opt = optimisticPub[item.id];
      if (opt !== undefined) return opt.published;
      const fb = firebaseFormsMap.get(item.id);
      if (livePublishedSites.has(item.id)) return true;
      if (fb?.document?.funnel?.status === 'Published') return true;
      return item.document?.funnel?.status === 'Published';
    },
    [optimisticPub, firebaseFormsMap, livePublishedSites]
  );

  const isFormRouted = React.useCallback((item: Asset): boolean => {
    if (item.crmRouting?.pipelineId) return true;
    const sec = findFormSection(item.document?.pages?.[0]?.sections ?? []);
    return Boolean(sec?.content?.crmPipelineId);
  }, []);

  const handleUnpublishForm = async (targetForm: Asset) => {
    if (publicationLock.current) return;
    setPublicationPending(true);
    setOptimisticPub(prev => ({ ...prev, [targetForm.id]: { published: false, url: '' } }));
    try {
      await unpublishWorkspaceAsset(targetForm.id);
      showToast.success(formatDisplayMessage('Form "{{0}}" unpublished and moved to Draft.', targetForm.name));
    } catch (err) {
      setOptimisticPub(prev => {
        const copy = { ...prev };
        delete copy[targetForm.id];
        return copy;
      });
      showToast.error(backendError(err));
    } finally {
      setPublicationPending(false);
    }
  };

  const asset = useMemo(() => forms.find(a => a.id === selected), [forms, selected]);
  const block = findFormSection(asset?.document.pages[0]?.sections ?? []);
  const fields = useFields(block?.content.customFields);
  const studioOpen = Boolean(asset && block);

  const targets = useMemo(() => workspace.assets.filter(a => !a.formAsset && !a.archived), [workspace.assets]);
  const target = targets.find(a => a.id === targetId);
  const targetPage = target?.document.pages.find(p => p.id === targetPageId) ?? target?.document.pages[0];

  // Selected field in inspector
  const activeField = useMemo(() => {
    return fields.find(f => f.id === selectedFieldId) || fields[0] || null;
  }, [fields, selectedFieldId]);

  // Asset Update Helper
  const updateAsset = (fn: (a: Asset) => Asset) => {
    return save(w => ({
      ...w,
      assets: w.assets.map(a => (a.id === selected ? fn(a) : a))
    }));
  };

  const changeFields = (next: FormField[]) => {
    return updateAsset(a => ({
      ...a,
      updated: new Date().toISOString(),
      document: {
        ...a.document,
        funnel: { ...a.document.funnel, status: 'Draft' },
        pages: a.document.pages.map((p, i) =>
          i ? p : {
            ...p,
            sections: changeSection(p.sections, block?.id ?? '', s => [{ ...s, content: { ...s.content, customFields: JSON.stringify(next) } }])
          }
        )
      }
    }));
  };

  const updateFormContent = (key: string, value: string) => {
    return updateAsset(a => ({
      ...a,
      updated: new Date().toISOString(),
      document: {
        ...a.document,
        funnel: { ...a.document.funnel, status: 'Draft' },
        pages: a.document.pages.map((p, i) =>
          i ? p : {
            ...p,
            headline: key === 'title' ? value : p.headline,
            sections: changeSection(p.sections, block?.id ?? '', s => [{ ...s, content: { ...s.content, [key]: value } }])
          }
        )
      }
    }));
  };

  // Field Manipulation
  const addField = (type: FormFieldType) => {
    const id = makeFieldId(type);
    const defaults: Record<FormFieldType, { label: string; placeholder: string; options: string[] }> = {
      text: { label: 'Single Line Text', placeholder: 'Enter text...', options: [] },
      email: { label: 'Email Address', placeholder: 'name@example.com', options: [] },
      tel: { label: 'Phone Number', placeholder: '+1 (555) 000-0000', options: [] },
      number: { label: 'Numeric Value', placeholder: '0', options: [] },
      textarea: { label: 'Long Description / Message', placeholder: 'Write your message...', options: [] },
      select: { label: 'Select an Option', placeholder: 'Choose an option...', options: ['First Option', 'Second Option', 'Third Option'] },
      radio: { label: 'Select One', placeholder: '', options: ['Option A', 'Option B'] },
      checkbox: { label: 'I agree to the terms and privacy policy', placeholder: '', options: [] }
    };

    const newField: FormField = {
      id,
      label: defaults[type].label,
      type,
      required: false,
      options: defaults[type].options,
      placeholder: defaults[type].placeholder
    };

    const next = [...fields, newField];
    void changeFields(next);
    setSelectedFieldId(id);
    setMobileStudioPane('canvas');
    showToast.success(translateText('Field added') + ' · ' + newField.label);
  };

  const moveField = (index: number, direction: 'up' | 'down') => {
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= fields.length) return;
    const next = [...fields];
    const [moved] = next.splice(index, 1);
    next.splice(targetIdx, 0, moved);
    void changeFields(next);
  };

  const duplicateField = (field: FormField) => {
    const copy: FormField = {
      ...structuredClone(field),
      id: makeFieldId(field.type),
      label: `${field.label} (Copy)`
    };
    const next = [...fields, copy];
    void changeFields(next);
    setSelectedFieldId(copy.id);
    showToast.success(translateText('Field duplicated'));
  };

  const removeField = (id: string) => {
    const next = fields.filter(f => f.id !== id);
    void changeFields(next);
    if (selectedFieldId === id) {
      setSelectedFieldId(next[0]?.id || '');
    }
    showToast.info(translateText('Field removed'));
  };

  const updateActiveField = (patch: Partial<FormField>) => {
    if (!activeField) return;
    const next = fields.map(f => (f.id === activeField.id ? { ...f, ...patch } : f));
    if (patch.id !== undefined) setSelectedFieldId(patch.id);
    void changeFields(next);
  };

  // Option Builder Helpers
  const addOption = () => {
    if (!activeField) return;
    const newOptions = [...(activeField.options || []), `Option ${(activeField.options?.length || 0) + 1}`];
    updateActiveField({ options: newOptions });
  };

  const updateOption = (idx: number, val: string) => {
    if (!activeField) return;
    const newOptions = [...(activeField.options || [])];
    newOptions[idx] = val;
    updateActiveField({ options: newOptions });
  };

  const removeOption = (idx: number) => {
    if (!activeField || (activeField.options?.length || 0) <= 1) return;
    const newOptions = (activeField.options || []).filter((_, i) => i !== idx);
    updateActiveField({ options: newOptions });
  };

  const moveOption = (idx: number, direction: 'up' | 'down') => {
    if (!activeField) return;
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= (activeField.options?.length || 0)) return;
    const newOptions = [...(activeField.options || [])];
    const [moved] = newOptions.splice(idx, 1);
    newOptions.splice(targetIdx, 0, moved);
    updateActiveField({ options: newOptions });
  };

  const applyPreset = (presetName: string) => {
    const preset = PRESET_OPTIONS[presetName];
    if (!preset || !activeField) return;
    updateActiveField({ options: [...preset] });
    showToast.success(formatDisplayMessage('Loaded "{{0}}" options', presetName));
  };

  const applyBulkOptions = (text: string) => {
    if (!activeField) return;
    const items = text
      .split(/[\n,]+/)
      .map(s => s.trim())
      .filter(Boolean);
    if (items.length) {
      updateActiveField({ options: items });
      setBulkOptionMode(false);
      setBulkOptionText('');
      showToast.success(translateText('Choices added') + ' · ' + items.length.toLocaleString(uiLang));
    }
  };

  // Blank Form Creation
  const createBlank = async (name = 'New Lead Capture Form') => {
    setBusy(true);
    try {
      const a = createPageAsset('form', name);
      await save(w => ({ ...w, assets: [a, ...w.assets] }));
      setSelected(a.id);
      setSelectedFieldId(fields[0]?.id || 'name');
      showToast.success(translateText('Form created'));
    } catch (e) {
      showToast.error(backendError(e));
    } finally {
      setBusy(false);
    }
  };

  const createAiForm = async (brief: string) => {
    const generated = await generateBuilderDraft('form', brief);
    const detectedLang = detectTextLanguage(`${brief} ${generated.name} ${generated.description}`);
    const asset = createPageAsset('form', generated.name.slice(0, 120));
    const page = asset.document.pages[0];
    const form = findFormSection(page.sections);
    const fields: FormField[] = generated.fields.map(field => ({ ...field, id: crypto.randomUUID() }));
    const isBookingOrQuote = /book|consult|appointment|quote|audit|demo|استشار|موعد|عرض سعر|حجز|afspraak|offerte|termin|angebot/i.test(`${brief} ${generated.name}`);
    const submitLabel = (generated.submitLabel || '').trim() || defaultFormSubmitLabel(detectedLang, isBookingOrQuote);
    const successCopy = (generated.thankYouMessage || '').trim() || defaultFormThankYou(detectedLang, generated.name);
    const preset = FORM_BACKGROUND_PRESETS[0];
    if (form) {
      form.content.title = generated.name;
      form.content.body = generated.description;
      form.content.button = submitLabel;
      form.content.cta = submitLabel;
      form.content.buttonText = submitLabel;
      form.content.successMessage = successCopy;
      form.content.customFields = JSON.stringify(fields);
      if (preset) {
        form.styles = { ...form.styles, backgroundColor: preset.cardBackground };
        form.content.themeBackgroundId = preset.id;
        form.content.themeCardBg = preset.cardBackground;
        form.content.themeCardBorder = preset.cardBorder;
        form.content.themeTextColor = preset.textColor;
      }
    }
    page.headline = generated.name;
    page.subheadline = generated.description;
    page.seoTitle = generated.name;
    page.language = detectedLang;
    (asset.document as { language?: string }).language = detectedLang;
    if (preset) page.backgroundColor = preset.background;
    asset.description = generated.description;
    await save(current => ({ ...current, assets: [asset, ...current.assets] }));
    setSelected(asset.id);
    setSelectedFieldId(fields[0]?.id ?? '');
    showToast.success(translateText('Form draft created'));
  };

  const createBlankRef = React.useRef(createBlank);
  React.useLayoutEffect(() => { createBlankRef.current = createBlank; });

  React.useEffect(() => {
    const onCreateBlank = () => {
      if (!busy) void createBlankRef.current('New Lead Capture Form');
    };
    const onCreateAi = () => {
      if (!busy) setShowAiDraft(true);
    };
    const onBrowseTemplates = () => {
      if (!busy) setShowTemplateModal(true);
    };
    window.addEventListener('gos:forms-create-blank', onCreateBlank);
    window.addEventListener('gos:forms-create-ai', onCreateAi);
    window.addEventListener('gos:forms-browse-templates', onBrowseTemplates);
    return () => {
      window.removeEventListener('gos:forms-create-blank', onCreateBlank);
      window.removeEventListener('gos:forms-create-ai', onCreateAi);
      window.removeEventListener('gos:forms-browse-templates', onBrowseTemplates);
    };
  }, [busy]);

  const autoCreatedRef = React.useRef(false);
  React.useEffect(() => {
    if (actionParam === 'create' && !autoCreatedRef.current) {
      autoCreatedRef.current = true;
      void createBlankRef.current('New Lead Capture Form');
    }
  }, [actionParam]);

  // Template Instantiation
  const catalogPageTemplates = usePageTemplateCatalog();
  const applyTemplate = async (templateId: string) => {
    const tmpl =
      catalogPageTemplates.find(t => t.id === templateId && t.mode === 'form') ||
      pageTemplates.find(t => t.id === templateId && t.mode === 'form');
    if (!tmpl) return;
    setBusy(true);
    try {
      const a = createPageAsset('form', tmpl.name, tmpl);
      await save(w => ({ ...w, assets: [a, ...w.assets] }));
      setSelected(a.id);
      showToast.success(formatDisplayMessage('Created form from "{{0}}"', tmpl.name));
    } catch (e) {
      showToast.error(backendError(e));
    } finally {
      setBusy(false);
    }
  };

  // Background & Theme Application
  const applyBackground = (preset: FormBackgroundPreset) => {
    void updateAsset(a => ({
      ...a,
      updated: new Date().toISOString(),
      document: {
        ...a.document,
        pages: a.document.pages.map((p, i) =>
          i
            ? p
            : {
                ...p,
                backgroundColor: preset.background,
                sections: changeSection(p.sections, block?.id ?? '', s => [{
                        ...s,
                        styles: { ...s.styles, backgroundColor: preset.cardBackground },
                        content: {
                          ...s.content,
                          themeBackgroundId: preset.id,
                          themeCardBg: preset.cardBackground,
                          themeCardBorder: preset.cardBorder,
                          themeTextColor: preset.textColor,
                          themeAccentColor: '',
                          themeIsDark: ''
                        }
                      }])
              }
        )
      }
    }));
    showToast.success(`Theme set to "${preset.name}"`);
    setShowThemeModal(false);
  };

  // Custom colour theme (exact brand colours via picker or hex input)
  const applyCustomColors = (colors: FormCustomColors) => {
    const isDark = hexLuminance(colors.cardBackground) < 0.22;
    const cardBorder = `1px solid ${isDark ? '#ffffff26' : '#0f172a1f'}`;
    void updateAsset(a => ({
      ...a,
      updated: new Date().toISOString(),
      document: {
        ...a.document,
        pages: a.document.pages.map((p, i) =>
          i
            ? p
            : {
                ...p,
                backgroundColor: colors.background,
                sections: changeSection(p.sections, block?.id ?? '', s => [{
                  ...s,
                  styles: { ...s.styles, backgroundColor: colors.cardBackground },
                  content: {
                    ...s.content,
                    themeBackgroundId: 'custom',
                    themeCardBg: colors.cardBackground,
                    themeCardBorder: cardBorder,
                    themeTextColor: colors.text,
                    themeAccentColor: colors.accent,
                    themeIsDark: isDark ? 'true' : 'false',
                  }
                }])
              }
        )
      }
    }));
    showToast.success(translateText('Custom colors applied'));
    setShowThemeModal(false);
  };

  // Filtered forms in Hub
  const filteredForms = useMemo(() => {
    if (studioOpen) return [];
    const q = searchQuery.trim().toLowerCase();
    return forms.filter(f => {
      const pub = isFormLive(f);
      const routed = isFormRouted(f);
      const matchesSearch =
        !q ||
        f.name.toLowerCase().includes(q) ||
        (f.description || '').toLowerCase().includes(q);
      const matchesStatus =
        statusFilter === 'All'
          ? true
          : statusFilter === 'Published'
            ? pub
            : statusFilter === 'CRM Connected'
              ? routed
              : !pub;
      return matchesSearch && matchesStatus;
    });
  }, [forms, searchQuery, statusFilter, isFormLive, isFormRouted, studioOpen]);

  // Live Form Stats backed by Firebase
  const publishedCount = useMemo(() => studioOpen ? 0 : forms.filter(isFormLive).length, [forms, isFormLive, studioOpen]);
  const routedCount = useMemo(() => studioOpen ? 0 : forms.filter(isFormRouted).length, [forms, isFormRouted, studioOpen]);

  // Handle Interactive Preview Submit
  const handlePreviewSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const errors: typeof previewErrors = {};
    for (const f of fields) {
      const val = previewValues[f.id] || '';
      if (f.required && !val.trim()) {
        errors[f.id] = 'required';
      }
      if (f.type === 'email' && val && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
        errors[f.id] = 'email';
      }
    }
    if (Object.keys(errors).length > 0) {
      setPreviewErrors(errors);
      showToast.error(translateText('Please resolve required fields'));
      return;
    }
    setPreviewErrors({});
    setPreviewSubmitted(true);
  };

  if (readOnly) {
    return (
      <section className="module-access-message" role="status">
        <h1>{translateText('Read-only access')}</h1>
        <p>{translateText('Viewers have read-only access and cannot create or edit forms.')}</p>
        <button type="button" className="aw-secondary" onClick={() => navigate('/dashboard')}>
          {translateText('Back to Dashboard')}
        </button>
      </section>
    );
  }

  // =========================================================================
  // VIEW: FORM BUILDER STUDIO
  // =========================================================================
  if (selected && asset && block) {
    const isPublished = isFormLive(asset);
    const formTitle = block.content.title || asset.name;
    const submitBtnText = block.content.button || translateText('Submit');
    const successMsg = block.content.successMessage || translateText('Thank you. We will be in touch.');
    const formTheme = resolveFormTheme(asset.document.pages[0], block);
    const currentBg = formTheme.background;
    const currentThemeId = block.content.themeBackgroundId || 'blank';
    const isDarkCanvas = formTheme.dark;

    return (
      <section className="forms-workspace form-studio">
        {/* Top Studio Bar */}
        <motion.header {...reveal} className="form-studio-nav">
          <div className="form-studio-nav-left">
            <button
              className="aw-secondary"
              onClick={() => {
                if (onCancel) {
                  onCancel();
                } else if (returnUrl) {
                  navigate(returnUrl);
                } else if (currentFunnelId) {
                  navigate(`/dashboard/funnels/${currentFunnelId}`);
                } else {
                  setSelected('');
                }
              }}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <ArrowLeft size={15} /> {(onCancel || returnToBuilder || returnUrl) ? translateText("Back to page builder") : translateText("All Forms")}
            </button>
            <input
              className="form-title-input"
              value={asset.name}
              disabled={formMode === 'advanced' && activeTab === 'builder'}
              onChange={e => { const name = e.target.value; void updateAsset(a => ({ ...a, name, document: { ...a.document, funnel: { ...a.document.funnel, name } } })); }}
              placeholder={translateText("Form name...")}
              title={translateText("Click to rename form")}
            />
            <span className={`form-status-pill ${isPublished ? 'published' : 'draft'}`}>
              <span className="form-status-dot" />
              {isPublished ? translateText("Published") : translateText("Draft")}
            </span>
          </div>

          <div className="form-studio-nav-tabs">
            <div className="form-mode-selector" role="group" aria-label={translateText("Form editing mode")}>
              <button className={`form-studio-nav-tab ${formMode === 'fast' ? 'active' : ''}`} aria-pressed={formMode === 'fast'} onClick={() => setFormMode('fast')}>{translateText("Fast Form")}</button>
              <button className={`form-studio-nav-tab ${formMode === 'advanced' ? 'active' : ''}`} aria-pressed={formMode === 'advanced'} onClick={async () => { try { await flushAssetWrites(); setFormMode('advanced'); } catch (error) { showToast.error(backendError(error)); } }}>{translateText("Advanced Form")}</button>
            </div>
            <button
              className={`form-studio-nav-tab ${activeTab === 'builder' ? 'active' : ''}`}
              onClick={() => setActiveTab('builder')}
            >
              <SlidersHorizontal size={14} />{translateText(" Builder")}
            </button>
            <button
              className="form-studio-nav-tab"
              type="button"
              onClick={() => openExternalAssetPreview(asset.id, { draftAsset: asset, lang: uiLang })}
              title={translateText("Open preview in new tab")}
            >
              <Eye size={14} />{translateText(" Preview")}
            </button>
          </div>

          <div className="form-studio-nav-right">
            {(onComplete || returnToBuilder || returnUrl) && (
              <button
                className="aw-primary"
                aria-busy={publicationBusy}
                disabled={busy || !fields.length}
                onClick={async () => {
                  if (publicationLock.current) return;
                  const previousOptimistic = optimisticPub[asset.id];
                  setPublicationPending(true);
                  setOptimisticPub(prev => ({ ...prev, [asset.id]: { published: true, url: asset.publishedUrl || prev[asset.id]?.url } }));
                  try {
                    const res = await publishWorkspaceAsset(asset.id);
                    setOptimisticPub(prev => ({ ...prev, [asset.id]: { published: true, url: res.url } }));
                    if (onComplete) {
                      onComplete(readWorkspace().assets.find(item => item.id === asset.id) ?? asset);
                    } else if (returnUrl) {
                      const separator = returnUrl.includes('?') ? '&' : '?';
                      const targetUrl = `${returnUrl}${separator}connectFormId=${asset.id}`;
                      navigate(targetUrl, { state: { connectedFormId: asset.id } });
                      showToast.success(formatDisplayMessage('Form "{{0}}" published & connected!', asset.name));
                    } else if (currentFunnelId) {
                      navigate(`/dashboard/funnels/${currentFunnelId}?connectFormId=${asset.id}`, { state: { connectedFormId: asset.id } });
                      showToast.success(formatDisplayMessage('Form "{{0}}" published & connected!', asset.name));
                    } else {
                      showToast.success(formatDisplayMessage('Form "{{0}}" published!', asset.name));
                    }
                  } catch (error) {
                    setOptimisticPub(prev => {
                      const copy = { ...prev };
                      if (previousOptimistic) copy[asset.id] = previousOptimistic;
                      else delete copy[asset.id];
                      return copy;
                    });
                    showToast.error(backendError(error));
                  } finally {
                    setPublicationPending(false);
                  }
                }}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                {publicationBusy ? <LoaderCircle size={15} className="animate-spin" /> : <Globe size={15} />}
                {translateText("Publish & Select Form")}
              </button>
            )}
            <button
              className="aw-secondary"
              onClick={() => { setFormMode('fast'); setShowThemeModal(true); }}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <Palette size={14} color="#7C3AED" />
              {translateText("Theme & Background")}
            </button>

            <button
              className="aw-secondary"
              onClick={() => setShowCRMModal(true)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              <Layers size={14} color="#7C3AED" />
              {translateText("CRM Routing ")}{isFormRouted(asset) ? '✓' : ''}
            </button>

            {asset.publishedUrl && (
              <button
                className="aw-secondary"
                onClick={() => setShowShareModal(true)}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <Share2 size={14} />{translateText(" Share & Embed")}
              </button>
            )}

            {!onComplete && !returnToBuilder && !returnUrl && isPublished && (
              <button
                className="aw-secondary"
                disabled={busy}
                onClick={() => void handleUnpublishForm(asset)}
                title={translateText("Unpublish form and return to Draft")}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <EyeOff size={14} />{translateText(" Unpublish")}
              </button>
            )}

            {!onComplete && !returnToBuilder && !returnUrl && (
              <button
                className="aw-secondary"
                onClick={() => setFormToDelete(asset)}
                title={translateText("Delete this form")}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#EF4444' }}
              >
                <Trash2 size={14} />{translateText(" Delete")}
              </button>
            )}

            {!onComplete && !returnToBuilder && !returnUrl && (
              <button
                className="aw-primary"
                aria-busy={publicationBusy}
                disabled={busy || !fields.length}
                onClick={async () => {
                  if (publicationLock.current) return;
                  const previousOptimistic = optimisticPub[asset.id];
                  setPublicationPending(true);
                  setOptimisticPub(prev => ({ ...prev, [asset.id]: { published: true, url: asset.publishedUrl || prev[asset.id]?.url } }));
                  try {
                    const res = await publishWorkspaceAsset(asset.id);
                    setOptimisticPub(prev => ({ ...prev, [asset.id]: { published: true, url: res.url } }));
                    showToast.success(res.draftChanged ? formatDisplayMessage('Published {{0}}. Newer edits remain a draft.', res.url) : formatDisplayMessage('Form live at {{0}}', res.url));
                  } catch (e) {
                    setOptimisticPub(prev => {
                      const copy = { ...prev };
                      if (previousOptimistic) copy[asset.id] = previousOptimistic;
                      else delete copy[asset.id];
                      return copy;
                    });
                    showToast.error(backendError(e));
                  } finally {
                    setPublicationPending(false);
                  }
                }}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                {publicationBusy ? <LoaderCircle size={15} className="animate-spin" /> : <Globe size={15} />}
                {isPublished ? translateText("Republish Changes") : translateText("Publish Form")}
              </button>
            )}
          </div>
        </motion.header>

        {/* Studio Content */}
        {activeTab === 'builder' && formMode === 'advanced' ? (
          <div className="aw-editor-host form-advanced-editor">
            <BuilderWorkspace formEditor publicationLock={publicationLock} publicationBusy={publicationBusy} onPendingChange={setPublicationPending} key={asset.id} mode="website" document={asset.document} selectedPageId={asset.document.pages[0].id}
              initialColor={asset.settings.color} onBack={() => setFormMode('fast')}
              onPreview={async document => {
                const updatedDocument = {
                  ...document,
                  pages: document.pages.map((page, index) => index || findFormSection(page.sections) ? page : { ...page, sections: [...page.sections, block] }),
                };
                await updateAsset(a => ({ ...a, document: updatedDocument, name: document.funnel.name, updated: new Date().toISOString() }));
                openExternalAssetPreview(asset.id, {
                  draftAsset: { ...asset, document: updatedDocument, name: document.funnel.name, updated: currentIso() },
                  lang: uiLang,
                });
              }}
              onDocumentChange={document => updateAsset(a => ({ ...a, document: {
                ...document,
                pages: document.pages.map((page, index) => index || findFormSection(page.sections) ? page : { ...page, sections: [...page.sections, block] })
              }, name: document.funnel.name, updated: new Date().toISOString() }))}
              onPublish={async () => {
                const res = await publishWorkspaceAsset(asset.id);
                setOptimisticPub(prev => ({ ...prev, [asset.id]: { published: true, url: res.url } }));
                return res;
              }} />
          </div>
        ) : activeTab === 'builder' ? (
          <>
          <div className="form-mobile-pane-tabs" role="tablist" aria-label={ar ? 'أقسام محرر النموذج' : translateText('Form studio panels')}>
            <button type="button" role="tab" aria-selected={mobileStudioPane === 'canvas'} className={mobileStudioPane === 'canvas' ? 'active' : ''} onClick={() => setMobileStudioPane('canvas')}><Eye size={14} /><span>{ar ? 'النموذج' : translateText('Canvas')}</span></button>
            <button type="button" role="tab" aria-selected={mobileStudioPane === 'fields'} className={mobileStudioPane === 'fields' ? 'active' : ''} onClick={() => setMobileStudioPane('fields')}><Plus size={14} /><span>{ar ? 'إضافة حقول' : translateText('Add Fields')}</span></button>
            <button type="button" role="tab" aria-selected={mobileStudioPane === 'settings'} className={mobileStudioPane === 'settings' ? 'active' : ''} onClick={() => setMobileStudioPane('settings')}><Settings2 size={14} /><span>{ar ? 'خصائص الحقل' : translateText('Field Settings')}</span></button>
          </div>
          <div ref={studioGrid} data-mobile-pane={mobileStudioPane} className="form-studio-layout">
            {/* COLUMN 1: FIELD PALETTE */}
            <aside className="form-studio-panel">
              <div className="form-panel-header">
                <h3>
                  <Plus size={15} color="#7C3AED" />{translateText(" Input Fields")}
                </h3>
              </div>
              <div className="form-panel-body">
                <div className="form-palette-group">
                  <span className="form-palette-category-label">{translateText("Text & Contact")}</span>
                  <button className="form-palette-btn" onClick={() => addField('text')}>
                    <span className="form-palette-btn-icon">
                      <FileText size={16} />
                    </span>
                    <div>
                      <div>{translateText("Single Line Text")}</div>
                      <small style={{ color: 'var(--form-text-muted)', fontSize: 11 }}>{translateText("Names, titles, keywords")}</small>
                    </div>
                  </button>

                  <button className="form-palette-btn" onClick={() => addField('email')}>
                    <span className="form-palette-btn-icon">
                      <Mail size={16} />
                    </span>
                    <div>
                      <div>{translateText("Email Address")}</div>
                      <small style={{ color: 'var(--form-text-muted)', fontSize: 11 }}>{translateText("Validation enabled")}</small>
                    </div>
                  </button>

                  <button className="form-palette-btn" onClick={() => addField('tel')}>
                    <span className="form-palette-btn-icon">
                      <Phone size={16} />
                    </span>
                    <div>
                      <div>{translateText("Phone Number")}</div>
                      <small style={{ color: 'var(--form-text-muted)', fontSize: 11 }}>{translateText("Mobile / Telephone")}</small>
                    </div>
                  </button>

                  <button className="form-palette-btn" onClick={() => addField('number')}>
                    <span className="form-palette-btn-icon">
                      <Hash size={16} />
                    </span>
                    <div>
                      <div>{translateText("Number Input")}</div>
                      <small style={{ color: 'var(--form-text-muted)', fontSize: 11 }}>{translateText("Budgets, ratings, count")}</small>
                    </div>
                  </button>

                  <button className="form-palette-btn" onClick={() => addField('textarea')}>
                    <span className="form-palette-btn-icon">
                      <AlignLeft size={16} />
                    </span>
                    <div>
                      <div>{translateText("Paragraph / Textarea")}</div>
                      <small style={{ color: 'var(--form-text-muted)', fontSize: 11 }}>{translateText("Multi-line inquiries")}</small>
                    </div>
                  </button>
                </div>

                <div className="form-palette-group">
                  <span className="form-palette-category-label">{translateText("Selections & Dropdowns")}</span>
                  <button className="form-palette-btn" onClick={() => addField('select')}>
                    <span className="form-palette-btn-icon" style={{ background: 'rgba(124, 58, 237, 0.18)' }}>
                      <ListFilter size={16} />
                    </span>
                    <div>
                      <div style={{ color: '#7C3AED', fontWeight: 700 }}>{translateText("Dropdown Select")}</div>
                      <small style={{ color: 'var(--form-text-muted)', fontSize: 11 }}>{translateText("Curated choices menu")}</small>
                    </div>
                  </button>

                  <button className="form-palette-btn" onClick={() => addField('radio')}>
                    <span className="form-palette-btn-icon">
                      <CircleDot size={16} />
                    </span>
                    <div>
                      <div>{translateText("Radio Choice")}</div>
                      <small style={{ color: 'var(--form-text-muted)', fontSize: 11 }}>{translateText("Single selection group")}</small>
                    </div>
                  </button>

                  <button className="form-palette-btn" onClick={() => addField('checkbox')}>
                    <span className="form-palette-btn-icon">
                      <CheckSquare size={16} />
                    </span>
                    <div>
                      <div>{translateText("Checkbox Opt-in")}</div>
                      <small style={{ color: 'var(--form-text-muted)', fontSize: 11 }}>{translateText("Agreements & terms")}</small>
                    </div>
                  </button>
                </div>
              </div>
            </aside>

            {/* COLUMN 2: VISUAL FORM CANVAS */}
            <main
              className={`form-canvas-wrapper ${isDarkCanvas ? 'dark-canvas' : ''}`}
              data-form-theme={isDarkCanvas ? 'dark' : 'light'}
              style={{
                ...formTheme.variables,
                background: currentBg,
                transition: 'background 0.3s ease',
                padding: '24px 20px',
                borderRadius: 16
              }}
            >
              {block?.content.formLayout && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, padding: '12px 16px', marginBottom: 14, borderRadius: 14, background: isDarkCanvas ? 'rgba(30,41,59,0.75)' : '#ffffff', border: '1px solid var(--form-border)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                    {block.content.image && (
                      <img src={block.content.image} alt="" style={{ width: 52, height: 52, borderRadius: 10, objectFit: 'cover', flexShrink: 0 }} />
                    )}
                    <div style={{ minWidth: 0 }}>
                      <span style={{ display: 'inline-block', fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#7C3AED' }}>
                        {block.content.eyebrow || translateText("Template Showcase Layout")}
                      </span>
                      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--form-text)', marginTop: 2 }}>
                        {block.content.formLayout === 'trainer-split'
                          ? translateText("Personal Trainer Split Gold Card")
                          : block.content.formLayout === 'architecture-split'
                            ? translateText("Architecture Studio Split Card")
                            : translateText("Editorial Estimate Sheet")}
                      </div>
                      {block.content.body && (
                        <input
                          style={{ width: '100%', fontSize: 12, color: 'var(--form-text-muted)', background: 'transparent', border: 'none', outline: 'none', marginTop: 2 }}
                          value={block.content.body}
                          onChange={e => void updateFormContent('body', e.target.value)}
                          placeholder={translateText("Subtitle / supporting description...")}
                        />
                      )}
                    </div>
                  </div>
                  <button type="button" className="aw-secondary" onClick={() => openExternalAssetPreview(asset.id, { draftAsset: asset, lang: uiLang })} style={{ flexShrink: 0 }}>
                    <Eye size={14} /> {translateText("Preview")}
                  </button>
                </div>
              )}
              {/* Form Title & Subtitle Card */}
              <div className="form-canvas-header-card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                  <label style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: '#7C3AED', letterSpacing: '0.05em' }}>
                    {translateText("Form Display Headline")}
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <WorkspaceMediaPickerButton
                      accept="image"
                      onSelectUrl={selectedUrl => void updateFormContent('image', selectedUrl)}
                    />
                    <BrandMediaPickerButton
                      accept="image"
                      onSelectUrl={selectedUrl => void updateFormContent('image', selectedUrl)}
                    />
                    <KnowledgeResourcePickerButton
                      onSelect={(res, plain) => {
                        const consentId = `checkbox_${Date.now().toString(36)}`;
                        const consentField: FormField = {
                          id: consentId,
                          label: ar ? `أوافق على ${res.name}` : `I agree to ${res.name}`,
                          type: 'checkbox',
                          required: true,
                          options: [],
                          helperText: (res.description || plain).slice(0, 220),
                        };
                        void changeFields([...fields, consentField]);
                        setSelectedFieldId(consentId);
                      }}
                    />
                  </div>
                </div>
                <div>
                  <input
                    style={{
                      width: '100%',
                      fontSize: 20,
                      fontWeight: 750,
                      background: 'transparent',
                      border: 'none',
                      outline: 'none',
                      color: 'var(--form-text)',
                      marginTop: 4
                    }}
                    value={formTitle}
                    onChange={e => void updateFormContent('title', e.target.value)}
                    placeholder={translateText("Enter form title...")}
                  />
                </div>
                <div style={{ fontSize: 12, color: 'var(--form-text-muted)' }}>
                  {translateText("Fields below represent the user-facing form. Click any element to configure its properties.")}
                </div>
              </div>

              {/* Form Fields Canvas */}
              <div className="form-canvas-fields-list">
                {fields.length === 0 ? (
                  <div
                    style={{
                      padding: 48,
                      textAlign: 'center',
                      borderRadius: 14,
                      border: '2px dashed var(--form-border)',
                      background: 'var(--form-surface)'
                    }}
                  >
                    <Plus size={36} color="#7C3AED" style={{ margin: '0 auto 12px' }} />
                    <h4 style={{ margin: '0 0 6px 0', fontSize: 16 }}>{translateText("No fields in this form")}</h4>
                    <p style={{ margin: 0, fontSize: 13, color: 'var(--form-text-muted)' }}>
                      {translateText("Choose an input from the field palette to add it to your form.")}
                    </p>
                  </div>
                ) : (
                  fields.map((field, idx) => {
                    const isSelected = activeField?.id === field.id;
                    return (
                      <div
                        key={field.id}
                        className={`form-field-card ${isSelected ? 'is-selected' : ''}`}
                        onClick={() => setSelectedFieldId(field.id)}
                      >
                        <div className="form-field-card-bar">
                          <div className="form-field-summary">
                            <span className="form-field-card-type-tag">
                              {field.type === 'select'
                                ? translateText("Dropdown")
                                : field.type === 'textarea'
                                ? translateText("Textarea")
                                : translateText(field.type)}
                            </span>
                            <button type="button" className="form-field-label" aria-pressed={isSelected}>
                              {field.label || translateText("Field Label")}
                            </button>
                            <bdi className="form-key" dir="ltr">{field.id}</bdi>
                            {field.required && (
                              <span style={{ color: '#EF4444', fontSize: 12, fontWeight: 700 }}>* {translateText('Required')}</span>
                            )}
                          </div>

                          <div className="form-field-card-actions" onClick={e => e.stopPropagation()}>
                            <button
                              className="form-icon-btn form-mobile-edit-btn"
                              title={ar ? 'خصائص الحقل' : translateText('Field Settings')}
                              onClick={() => { setSelectedFieldId(field.id); setMobileStudioPane('settings'); }}
                            >
                              <Settings2 size={14} />
                            </button>
                            <button
                              className="form-icon-btn"
                              title={translateText("Move Up")}
                              disabled={idx === 0}
                              onClick={() => moveField(idx, 'up')}
                            >
                              <ArrowUp size={14} />
                            </button>
                            <button
                              className="form-icon-btn"
                              title={translateText("Move Down")}
                              disabled={idx === fields.length - 1}
                              onClick={() => moveField(idx, 'down')}
                            >
                              <ArrowDown size={14} />
                            </button>
                            <button
                              className="form-icon-btn"
                              title={translateText("Duplicate Field")}
                              onClick={() => duplicateField(field)}
                            >
                              <Copy size={13} />
                            </button>
                            <button
                              className="form-icon-btn danger"
                              title={translateText("Remove Field")}
                              onClick={() => removeField(field.id)}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>

                        <FieldPreview field={field} />
                      </div>
                    );
                  })
                )}

                {/* Form Footer Configuration (Submit button & Success message) */}
                <div className="form-footer-config">
                  <div className="form-footer-config-grid">
                    <div>
                      <label>
                        {translateText("Submit Button Text")}
                      </label>
                      <input
                        value={submitBtnText}
                        onChange={e => void updateFormContent('button', e.target.value)}
                        placeholder={translateText("Submit")}
                      />
                    </div>
                    <div>
                      <label>
                        {translateText("Post-Submission Message")}
                      </label>
                      <input
                        value={successMsg}
                        onChange={e => void updateFormContent('successMessage', e.target.value)}
                        placeholder={translateText("Thank you. We will be in touch.")}
                      />
                    </div>
                  </div>
                  <div className="form-footer-download-row">
                    <div className="form-footer-download-meta">
                      <span>
                        {translateText("Post-Submission Downloadable File (optional)")}
                      </span>
                      {block?.content.downloadFileUrl && (
                        <small>
                          {block.content.downloadFileName || block.content.downloadFileUrl}
                        </small>
                      )}
                    </div>
                    <div className="form-footer-download-actions">
                      <WorkspaceMediaPickerButton
                        accept="any"
                        onSelectItem={rec => {
                          void updateFormContent('downloadFileUrl', rec.url);
                          void updateFormContent('downloadFileName', rec.sourceFileName || rec.name);
                        }}
                      />
                      {block?.content.downloadFileUrl && (
                        <button
                          type="button"
                          className="aw-secondary"
                          style={{ padding: '4px 10px', fontSize: 11.5 }}
                          onClick={() => {
                            void updateFormContent('downloadFileUrl', '');
                            void updateFormContent('downloadFileName', '');
                          }}
                        >
                          {translateText("Remove")}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </main>

            {/* COLUMN 3: ADVANCED FIELD INSPECTOR */}
            <aside className="form-studio-panel">
              <div className="form-panel-header">
                <h3>
                  <Settings2 size={15} color="#7C3AED" />{translateText(" Field Settings")}
                </h3>
                {activeField && (
                  <span style={{ fontSize: 11, fontWeight: 700, color: '#7C3AED', background: 'rgba(124, 58, 237, 0.1)', padding: '2px 6px', borderRadius: 4 }}>
                    {translateText(activeField.type.toUpperCase())}
                  </span>
                )}
              </div>

              <div className="form-panel-body">
                {activeField ? (
                  <>
                    <div className="form-inspector-section">
                      <label>
                        {translateText("Field Label")}
                        <input
                          value={activeField.label}
                          onChange={e => updateActiveField({ label: e.target.value })}
                          placeholder={translateText("e.g. Work Email Address")}
                        />
                      </label>
                    </div>

                    <div className="form-inspector-section form-mapping">
                      <label>
                        {translateText("CRM / Lead Field Key")}
                        <input dir="ltr"
                          value={activeField.id}
                          onChange={e => updateActiveField({ id: e.target.value.toLowerCase().replace(/[^\w-]/g, '_') })}
                          placeholder={translateText("e.g. work_email")}
                        />
                      </label>
                      <small style={{ fontSize: 11, color: 'var(--form-text-muted)' }}>
                        {translateText("Mapped directly to CRM lead properties.")}
                      </small>
                    </div>

                    <div className="form-inspector-section">
                      <label>
                        {translateText("Field Input Type")}
                        <DashboardSelect
                          className="form-select-control"
                          value={activeField.type}
                          onChange={e => updateActiveField({ type: e.target.value as FormFieldType })}
                        >
                          <option value="text">{translateText("Single Line Text")}</option>
                          <option value="email">{translateText("Email Address")}</option>
                          <option value="tel">{translateText("Phone / Mobile")}</option>
                          <option value="number">{translateText("Number")}</option>
                          <option value="textarea">{translateText("Paragraph / Textarea")}</option>
                          <option value="select">{translateText("Dropdown Select")}</option>
                          <option value="radio">{translateText("Radio Choice")}</option>
                          <option value="checkbox">{translateText("Checkbox")}</option>
                        </DashboardSelect>
                      </label>
                    </div>

                    {activeField.type !== 'checkbox' && activeField.type !== 'radio' && (
                      <div className="form-inspector-section">
                        <label>
                          {translateText("Placeholder Text")}
                          <input
                            value={activeField.placeholder || ''}
                            onChange={e => updateActiveField({ placeholder: e.target.value })}
                            placeholder={translateText("e.g. Enter your response...")}
                          />
                        </label>
                      </div>
                    )}

                    <div className="form-inspector-section">
                      <label>
                        {translateText("Helper Text / Guide")}
                        <input
                          value={activeField.helperText || ''}
                          onChange={e => updateActiveField({ helperText: e.target.value })}
                          placeholder={translateText("Optional guidance under the field")}
                        />
                      </label>
                    </div>

                    <div className="form-inspector-section" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: '8px 0' }}>
                      <span style={{ fontSize: 13, fontWeight: 600 }}>{translateText("Required Field")}</span>
                      <input
                        type="checkbox"
                        checked={activeField.required}
                        onChange={e => updateActiveField({ required: e.target.checked })}
                        style={{ width: 18, height: 18, accentColor: '#7C3AED', cursor: 'pointer' }}
                      />
                    </div>

                    {/* REDESIGNED DROPDOWN & RADIO OPTION BUILDER */}
                    {(activeField.type === 'select' || activeField.type === 'radio') && (
                      <div className="form-options-builder">
                        <div className="form-options-builder-header">
                          <h4>{translateText("Choices (")}{activeField.options?.length || 0})</h4>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              type="button"
                              className="aw-secondary"
                              onClick={() => setBulkOptionMode(!bulkOptionMode)}
                              style={{ padding: '3px 8px', fontSize: 11 }}
                            >
                              {bulkOptionMode ? translateText("List View") : translateText("Bulk Paste")}
                            </button>
                            <button
                              type="button"
                              className="aw-secondary"
                              onClick={addOption}
                              style={{ padding: '3px 8px', fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                            >
                              <Plus size={12} />{translateText(" Add")}
                            </button>
                          </div>
                        </div>

                        {/* Quick Preset Chips */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--form-text-muted)' }}>
                            {translateText("Quick Presets (Click to load)")}
                          </span>
                          <div className="form-preset-chips">
                            {Object.keys(PRESET_OPTIONS).map(name => (
                              <button
                                key={name}
                                type="button"
                                className="form-preset-chip"
                                onClick={() => applyPreset(name)}
                                title={formatDisplayMessage('Load {{0}}', translateText(name))}
                              >
                                {name}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Bulk Paste Editor */}
                        {bulkOptionMode ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
                            <textarea
                              value={bulkOptionText}
                              onChange={e => setBulkOptionText(e.target.value)}
                              placeholder={translateText("Paste choices here (one choice per line or separated by commas)...")}
                              style={{
                                width: '100%',
                                minHeight: 100,
                                fontSize: 12.5,
                                padding: 10,
                                borderRadius: 8,
                                border: '1px solid var(--form-border)',
                                background: 'var(--form-bg)',
                                color: 'var(--form-text)',
                                resize: 'vertical'
                              }}
                            />
                            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                              <button
                                type="button"
                                className="aw-secondary"
                                onClick={() => {
                                  setBulkOptionMode(false);
                                  setBulkOptionText('');
                                }}
                                style={{ padding: '5px 10px', fontSize: 11.5 }}
                              >{translateText("Cancel")}</button>
                              <button
                                type="button"
                                className="aw-primary"
                                disabled={!bulkOptionText.trim()}
                                onClick={() => applyBulkOptions(bulkOptionText)}
                                style={{ padding: '5px 12px', fontSize: 11.5 }}
                              >
                                {translateText("Apply Options")}
                              </button>
                            </div>
                          </div>
                        ) : (
                          /* Options List */
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 250, overflowY: 'auto', paddingRight: 4 }}>
                            {(activeField.options || []).map((opt, optIdx) => {
                              const isDefault = activeField.defaultValue === opt;
                              return (
                                <div key={optIdx} className="form-option-row">
                                  <input
                                    value={opt}
                                    onChange={e => updateOption(optIdx, e.target.value)}
                                    placeholder={formatDisplayMessage('Option {{0}}', optIdx + 1)}
                                  />
                                  <div className="form-option-row-actions">
                                    <button
                                      type="button"
                                      className={`form-icon-btn ${isDefault ? 'active' : ''}`}
                                      onClick={() => updateActiveField({ defaultValue: isDefault ? '' : opt })}
                                      title={isDefault ? translateText("Default selection (active)") : translateText("Set as default choice")}
                                      style={{ color: isDefault ? '#7C3AED' : undefined }}
                                    >
                                      <Star size={11} fill={isDefault ? '#7C3AED' : 'none'} />
                                    </button>
                                    <button
                                      type="button"
                                      className="form-icon-btn"
                                      disabled={optIdx === 0}
                                      onClick={() => moveOption(optIdx, 'up')}
                                      title={translateText("Move option up")}
                                    >
                                      <ArrowUp size={11} />
                                    </button>
                                    <button
                                      type="button"
                                      className="form-icon-btn"
                                      disabled={optIdx === (activeField.options?.length || 0) - 1}
                                      onClick={() => moveOption(optIdx, 'down')}
                                      title={translateText("Move option down")}
                                    >
                                      <ArrowDown size={11} />
                                    </button>
                                    <button
                                      type="button"
                                      className="form-icon-btn danger"
                                      disabled={(activeField.options?.length || 0) <= 1}
                                      onClick={() => removeOption(optIdx)}
                                      title={translateText("Delete option")}
                                    >
                                      <Trash2 size={11} />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* Default Selected Selector */}
                        <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--form-border)' }}>
                          <label style={{ fontSize: 11, fontWeight: 600, color: 'var(--form-text-muted)', display: 'block', marginBottom: 4 }}>
                            {translateText("Default Selected Choice")}
                          </label>
                          <DashboardSelect
                            className="form-select-control"
                            value={activeField.defaultValue || ''}
                            onChange={e => updateActiveField({ defaultValue: e.target.value })}
                            style={{ width: '100%', fontSize: 13, minHeight: 40 }}
                          >
                            <option value="">{translateText("None (Prompt with placeholder)")}</option>
                            {(activeField.options || []).map((opt, i) => (
                              <option key={i} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </DashboardSelect>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div style={{ textAlign: 'center', padding: 24, color: 'var(--form-text-muted)' }}>
                    {translateText("Select any field in the canvas to customize its settings.")}
                  </div>
                )}
              </div>
            </aside>
          </div>
          </>
        ) : (
          /* =========================================================================
             VIEW: LIVE INTERACTIVE PREVIEW
             ========================================================================= */
          block?.content.formLayout ? (
            <div
              data-form-theme={isDarkCanvas ? 'dark' : 'light'}
              style={{
                ...formTheme.variables,
                flex: 1,
                width: '100%',
                minHeight: '80vh',
                background: currentBg,
                padding: '40px 16px',
                transition: 'background 0.3s ease',
              }}
            >
              <TemplateFormShowcase
                item={block}
                customFormBody={
                  previewSubmitted ? (
                    <div style={{ textAlign: 'center', padding: '36px 18px' }} role="status">
                      <CheckCircle2 size={46} color="#10b981" style={{ margin: '0 auto 12px' }} />
                      <h3 style={{ fontSize: 20, fontWeight: 800, color: '#0f172a', margin: '0 0 6px' }}>{translateText("Submission Received!")}</h3>
                      <p style={{ fontSize: 14, color: '#475569', margin: 0 }}>{successMsg}</p>
                      {block.content.downloadFileUrl && (
                        <div style={{ marginTop: 12 }}>
                          <a
                            href={block.content.downloadFileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            download={block.content.downloadFileName || ''}
                            className="aw-primary"
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, textDecoration: 'none' }}
                          >
                            {block.content.downloadFileName || translateText("Download File")}
                          </a>
                        </div>
                      )}
                      <button
                        type="button"
                        className="aw-secondary"
                        style={{ marginTop: 14 }}
                        onClick={() => {
                          setPreviewValues({});
                          setPreviewSubmitted(false);
                        }}
                      >
                        {translateText("Test Again (Reset Form)")}
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handlePreviewSubmit} className="fb-demo-form fb-custom-form" style={{ maxWidth: '100%', width: '100%', margin: 0 }}>
                      <div className="tb-form-fields-grid">
                        {fields.map(f => {
                          const issue = previewErrors[f.id];
                          const error = issue === 'required'
                            ? formatDisplayMessage('Please complete {{0}}', f.label)
                            : issue === 'email' ? translateText('Enter a valid email address') : '';
                          const half = isHalfWidthFormField(f, block.content.formLayout || '');
                          const wrapClass = half ? '' : 'tb-form-field-span-2';
                          if (f.type === 'checkbox') {
                            return (
                              <div key={f.id} className={wrapClass}>
                                <label className="fb-custom-field is-checkbox">
                                  <input
                                    type="checkbox"
                                    checked={previewValues[f.id] === 'true'}
                                    onChange={e => setPreviewValues(prev => ({ ...prev, [f.id]: e.target.checked ? 'true' : '' }))}
                                  />
                                  <span>{f.label}{f.required ? ' *' : ''}</span>
                                </label>
                                {error && <small style={{ color: '#EF4444', fontSize: 12 }}>{error}</small>}
                              </div>
                            );
                          }
                          if (f.type === 'radio') {
                            return (
                              <div key={f.id} className={`fb-custom-field ${wrapClass}`}>
                                <span className="fb-field-label">{f.label}{f.required ? ' *' : ''}</span>
                                <div className="fb-custom-radio-group">
                                  {(f.options || []).map((opt, i) => (
                                    <label key={i} className="fb-radio-option">
                                      <input
                                        type="radio"
                                        name={f.id}
                                        value={opt}
                                        checked={previewValues[f.id] === opt}
                                        onChange={() => setPreviewValues(prev => ({ ...prev, [f.id]: opt }))}
                                      />
                                      <span>{opt}</span>
                                    </label>
                                  ))}
                                </div>
                                {error && <small style={{ color: '#EF4444', fontSize: 12 }}>{error}</small>}
                              </div>
                            );
                          }
                          return (
                            <label key={f.id} className={`fb-custom-field ${wrapClass}`}>
                              <span className="fb-field-label">
                                {f.label}
                                {f.required ? <em style={{ color: '#dc2626', fontStyle: 'normal' }}> *</em> : null}
                              </span>
                              {f.type === 'textarea' ? (
                                <textarea
                                  placeholder={f.placeholder || ''}
                                  value={previewValues[f.id] || ''}
                                  onChange={e => setPreviewValues(prev => ({ ...prev, [f.id]: e.target.value }))}
                                />
                              ) : f.type === 'select' ? (
                                <select
                                  value={previewValues[f.id] ?? (f.defaultValue || '')}
                                  onChange={e => setPreviewValues(prev => ({ ...prev, [f.id]: e.target.value }))}
                                >
                                  <option value="">{f.placeholder || translateText('Choose an option...')}</option>
                                  {(f.options || []).map((opt, i) => (
                                    <option key={i} value={opt}>{opt}</option>
                                  ))}
                                </select>
                              ) : (
                                <input
                                  type={f.type}
                                  placeholder={f.placeholder || ''}
                                  value={previewValues[f.id] || ''}
                                  onChange={e => setPreviewValues(prev => ({ ...prev, [f.id]: e.target.value }))}
                                />
                              )}
                              {error && <small style={{ color: '#EF4444', fontSize: 12 }}>{error}</small>}
                            </label>
                          );
                        })}
                      </div>
                      <button
                        className={
                          block.content.formLayout === 'trainer-split'
                            ? 'tb-form-submit-trainer'
                            : block.content.formLayout === 'architecture-split'
                              ? 'tb-form-submit-arch'
                              : 'tb-form-submit-flooring'
                        }
                        type="submit"
                      >
                        {submitBtnText}
                      </button>
                    </form>
                  )
                }
              />
            </div>
          ) : (
          <div
            data-form-theme={isDarkCanvas ? 'dark' : 'light'}
            style={{
              ...formTheme.variables,
              flex: 1,
              width: '100%',
              minHeight: '80vh',
              background: currentBg,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '40px 16px',
              transition: 'background 0.3s ease'
            }}
          >
            <div
              className="form-live-preview-card"
              style={{
                maxWidth: 680,
                width: '100%',
                padding: 36,
                borderRadius: 24,
                ...formTheme.cardStyle
              }}
            >
            {previewSubmitted ? (
              <div style={{ textAlign: 'center', padding: '40px 20px' }}>
                <CheckCircle2 size={56} color="#10B981" style={{ margin: '0 auto 16px' }} />
                <h2 style={{ fontSize: 24, fontWeight: 800, margin: '0 0 8px 0' }}>{translateText("Submission Received!")}</h2>
                <p style={{ color: 'var(--form-text-muted)', fontSize: 15, margin: '0 0 24px 0' }}>
                  {successMsg}
                </p>
                {block?.content.downloadFileUrl && (
                  <div style={{ marginBottom: 16 }}>
                    <a
                      href={block.content.downloadFileUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      download={block.content.downloadFileName || ''}
                      className="aw-primary"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 6, textDecoration: 'none' }}
                    >
                      {block.content.downloadFileName || translateText("Download File")}
                    </a>
                  </div>
                )}
                <button
                  className="aw-secondary"
                  onClick={() => {
                    setPreviewValues({});
                    setPreviewSubmitted(false);
                  }}
                >
                  {translateText("Test Again (Reset Form)")}
                </button>
              </div>
            ) : (
              <form onSubmit={handlePreviewSubmit} className="fb-demo-form fb-custom-form" style={{ maxWidth: '100%', margin: 0 }}>
                <div>
                  <h2 style={{ fontSize: 24, fontWeight: 800, margin: '0 0 6px 0', color: 'var(--form-text)' }}>
                    {formTitle}
                  </h2>
                  <p style={{ fontSize: 14, color: 'var(--form-text-muted)', margin: 0 }}>
                    {translateText("Please fill out the details below.")}
                  </p>
                </div>

                {fields.map(f => {
                  const issue = previewErrors[f.id];
                  const error = issue === 'required'
                    ? formatDisplayMessage('Please complete {{0}}', f.label)
                    : issue === 'email' ? translateText('Enter a valid email address') : '';
                  if (f.type === 'checkbox') {
                    return (
                      <div key={f.id}>
                        <label className="fb-custom-field is-checkbox">
                          <input
                            type="checkbox"
                            checked={previewValues[f.id] === 'true'}
                            onChange={e =>
                              setPreviewValues(prev => ({ ...prev, [f.id]: e.target.checked ? 'true' : '' }))
                            }
                          />
                          <span>
                            {f.label} {f.required && <span style={{ color: '#EF4444' }}>*</span>}
                          </span>
                        </label>
                        {error && <small style={{ color: '#EF4444', fontSize: 12 }}>{error}</small>}
                      </div>
                    );
                  }

                  if (f.type === 'radio') {
                    return (
                      <div key={f.id} className="fb-custom-field">
                        <span className="fb-field-label">
                          {f.label} {f.required && <span style={{ color: '#EF4444' }}>*</span>}
                        </span>
                        <div className="fb-custom-radio-group">
                          {(f.options || []).map((opt, i) => (
                            <label key={i} className="fb-radio-option">
                              <input
                                type="radio"
                                name={f.id}
                                value={opt}
                                checked={previewValues[f.id] === opt}
                                onChange={() => setPreviewValues(prev => ({ ...prev, [f.id]: opt }))}
                              />
                              <span>{opt}</span>
                            </label>
                          ))}
                        </div>
                        {f.helperText && <small className="fb-field-helper">{f.helperText}</small>}
                        {error && <small style={{ color: '#EF4444', fontSize: 12 }}>{error}</small>}
                      </div>
                    );
                  }

                  return (
                    <label key={f.id} className="fb-custom-field">
                      <span className="fb-field-label">
                        {f.label} {f.required && <span style={{ color: '#EF4444' }}>*</span>}
                      </span>

                      {f.type === 'textarea' ? (
                        <textarea
                          placeholder={f.placeholder || ''}
                          value={previewValues[f.id] || ''}
                          onChange={e => setPreviewValues(prev => ({ ...prev, [f.id]: e.target.value }))}
                        />
                      ) : f.type === 'select' ? (
                        <CustomSelectBox
                          id={f.id}
                          value={previewValues[f.id] ?? (f.defaultValue || '')}
                          placeholder={f.placeholder || translateText('Choose an option...')}
                          options={f.options || []}
                          onChange={val => setPreviewValues(prev => ({ ...prev, [f.id]: val }))}
                        />
                      ) : (
                        <input
                          type={f.type}
                          placeholder={f.placeholder || ''}
                          value={previewValues[f.id] || ''}
                          onChange={e => setPreviewValues(prev => ({ ...prev, [f.id]: e.target.value }))}
                        />
                      )}

                      {f.helperText && <small className="fb-field-helper">{f.helperText}</small>}
                      {error && <small style={{ color: '#EF4444', fontSize: 12 }}>{error}</small>}
                    </label>
                  );
                })}

                <button className="fb-site-primary" type="submit">
                  <Send size={15} /> {submitBtnText}
                </button>
              </form>
            )}
          </div>
        </div>
          )
      )}

        {/* MODAL: CRM ROUTING */}
        {showCRMModal && createPortal(
          <div className="form-modal-overlay" onClick={() => setShowCRMModal(false)}>
            <motion.div {...reveal} className="form-modal-dialog" role="dialog" aria-label={translateText("CRM & Lead Stage Routing")} aria-modal="true" onClick={e => e.stopPropagation()}>
              <div className="form-modal-header">
                <h2>{translateText("CRM & Lead Stage Routing")}</h2>
                <button className="form-icon-btn" aria-label={translateText("Close")} onClick={() => setShowCRMModal(false)}>
                  <X size={16} />
                </button>
              </div>
              <div className="form-modal-body">
                <p style={{ margin: 0, fontSize: 14, color: 'var(--form-text-muted)' }}>
                  {translateText("Route all incoming form submissions directly into your CRM pipelines. When leads submit this form, they will automatically appear in your chosen pipeline and stage.")}
                </p>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--form-border)', background: 'var(--form-surface)' }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: asset.crmRouting?.pipelineId ? '#059669' : 'var(--form-text-muted)' }}>
                    {asset.crmRouting?.pipelineId
                      ? `${translateText('CRM Connected')} · ${crmPipelines.find(p => p.id === asset.crmRouting?.pipelineId)?.name || translateText('Main Pipeline')}`
                      : translateText('Not connected to a CRM pipeline')}
                  </span>
                  {asset.crmRouting?.pipelineId ? (
                    <button
                      type="button"
                      className="aw-secondary"
                      style={{ padding: '5px 10px', fontSize: 12 }}
                      onClick={() => {
                        void updateAsset(a => ({ ...a, crmRouting: {} }));
                        showToast.info(translateText('CRM pipeline disconnected'));
                      }}
                    >
                      {translateText('Disconnect')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="aw-primary"
                      style={{ padding: '5px 12px', fontSize: 12 }}
                      onClick={() => {
                        const defaultPipe = crmPipelines[0];
                        void updateAsset(a => ({
                          ...a,
                          crmRouting: {
                            pipelineId: defaultPipe?.id || 'main',
                            stageId: defaultPipe?.stages?.[0]?.id || 'LEAD_CAPTURED',
                          },
                        }));
                        showToast.success(translateText('CRM pipeline connected'));
                      }}
                    >
                      {translateText('Connect Pipeline')}
                    </button>
                  )}
                </div>
                <CRMRouting
                  value={asset.crmRouting}
                  onChange={crmRouting => void updateAsset(a => ({ ...a, crmRouting }))}
                />
              </div>
              <div className="form-modal-footer">
                <button className="aw-primary" onClick={() => setShowCRMModal(false)}>{translateText("Done")}</button>
              </div>
            </motion.div>
          </div>,
          document.body
        )}

        {/* MODAL: SHARE & EMBED */}
        {showShareModal && asset.publishedUrl && createPortal(
          <div className="form-modal-overlay" onClick={() => setShowShareModal(false)}>
            <motion.div {...reveal} className="form-modal-dialog" role="dialog" aria-label={translateText("Share & Embed Form")} aria-modal="true" onClick={e => e.stopPropagation()}>
              <div className="form-modal-header">
                <h2>{translateText("Share & Embed Form")}</h2>
                <button className="form-icon-btn" aria-label={translateText("Close")} onClick={() => setShowShareModal(false)}>
                  <X size={16} />
                </button>
              </div>
              <div className="form-modal-body">
                <div>
                  <label style={{ fontSize: 13, fontWeight: 700, display: 'block', marginBottom: 6 }}>
                    {translateText("Direct Shareable Link")}
                  </label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      readOnly
                      value={asset.publishedUrl}
                      style={{
                        flex: 1,
                        padding: '8px 12px',
                        borderRadius: 8,
                        border: '1px solid var(--form-border)',
                        background: 'var(--form-surface)',
                        fontSize: 13
                      }}
                    />
                    <button
                      className="aw-secondary"
                      onClick={() => {
                        void navigator.clipboard.writeText(asset.publishedUrl!);
                        showToast.success(translateText('Link copied'));
                      }}
                    >
                      <Copy size={14} />{translateText(" Copy")}
                    </button>
                    <a
                      className="aw-secondary"
                      href={asset.publishedUrl}
                      target="_blank"
                      rel="noreferrer"
                      style={{ display: 'inline-flex', alignItems: 'center' }}
                    >
                      <ExternalLink size={14} />
                    </a>
                  </div>
                </div>

                <div>
                  <label style={{ fontSize: 13, fontWeight: 700, display: 'block', marginBottom: 6 }}>
                    {translateText("Iframe Embed Code")}
                  </label>
                  <div className="form-code-snippet">
                    {`<iframe src="${asset.publishedUrl}" title="${asset.name}" width="100%" height="650" style="border:0;border-radius:12px;" loading="lazy"></iframe>`}
                    <button
                      className="form-code-copy-btn"
                      onClick={() => {
                        void navigator.clipboard.writeText(
                          `<iframe src="${asset.publishedUrl}" title="${asset.name}" width="100%" height="650" style="border:0;border-radius:12px;" loading="lazy"></iframe>`
                        );
                        showToast.success(translateText('Embed code copied'));
                      }}
                    >
                      <Copy size={11} />{translateText(" Copy Code")}
                    </button>
                  </div>
                </div>

                <div style={{ borderTop: '1px solid var(--form-border)', paddingTop: 16 }}>
                  <label style={{ fontSize: 13, fontWeight: 700, display: 'block', marginBottom: 6 }}>
                    {translateText("Embed Directly into Existing Funnel or Website Page")}
                  </label>
                  <div className="form-embed-select-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
                    <DashboardSelect
                      className="form-select-control"
                      value={targetId}
                      onChange={e => {
                        setTargetId(e.target.value);
                        setTargetPageId('');
                      }}
                    >
                      <option value="">{translateText("Select funnel or website...")}</option>
                      {targets.map(t => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({translateText(t.kind)})
                        </option>
                      ))}
                    </DashboardSelect>

                    <DashboardSelect
                      className="form-select-control"
                      value={targetPage?.id || ''}
                      onChange={e => setTargetPageId(e.target.value)}
                      disabled={!target}
                    >
                      <option value="">{translateText("Select destination page...")}</option>
                      {target?.document.pages.map(p => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </DashboardSelect>
                  </div>

                  <button
                    className="aw-primary"
                    disabled={busy || !targetPage}
                    onClick={async () => {
                      if (!target || !targetPage) return;
                      setBusy(true);
                      try {
                        await save(w => ({
                          ...w,
                          assets: w.assets.map(a =>
                            a.id !== target.id
                              ? a
                              : {
                                  ...a,
                                  updated: new Date().toISOString(),
                                  document: {
                                    ...a.document,
                                    funnel: { ...a.document.funnel, status: 'Draft' },
                                    pages: a.document.pages.map(p =>
                                      p.id !== targetPage.id
                                        ? p
                                        : {
                                            ...p,
                                            status: 'Draft',
                                            sections: [
                                              ...p.sections,
                                              {
                                                id: crypto.randomUUID(),
                                                type: 'Form',
                                                content: {
                                                  title: asset.name,
                                                  publishedFormUrl: asset.publishedUrl!
                                                },
                                                styles: { ...block.styles }
                                              }
                                            ]
                                          }
                                    )
                                  }
                                }
                          )
                        }));
                        showToast.success(translateText('Form embedded in page successfully!'));
                        setShowShareModal(false);
                      } catch (e) {
                        showToast.error(backendError(e));
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    <Code2 size={14} />{translateText(" Embed in Selected Page")}
                  </button>
                </div>
              </div>
              <div className="form-modal-footer">
                <button className="aw-secondary" onClick={() => setShowShareModal(false)}>
                  {translateText("Close")}
                </button>
              </div>
            </motion.div>
          </div>,
          document.body
        )}

        {/* MODAL: FORM BACKGROUND & THEME SELECTOR */}
        {showThemeModal && createPortal(
          <div className="form-modal-overlay" onClick={() => setShowThemeModal(false)}>
            <motion.div {...reveal} className="form-modal-dialog" role="dialog" aria-label={translateText("Form Background & Theme")} aria-modal="true" style={{ maxWidth: 740 }} onClick={e => e.stopPropagation()}>
              <div className="form-modal-header">
                <div>
                  <h2>{translateText("Form Background & Theme")}</h2>
                  <small style={{ color: 'var(--form-text-muted)', fontSize: 13 }}>
                    {translateText("Select a professional styling for your form canvas, card container, and published page.")}
                  </small>
                </div>
                <button className="form-icon-btn" aria-label={translateText("Close")} onClick={() => setShowThemeModal(false)}>
                  <X size={16} />
                </button>
              </div>

              <div className="form-modal-body" style={{ maxHeight: '70vh' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: 14 }}>
                  {FORM_BACKGROUND_PRESETS.map(preset => {
                    const isCurrent = (block.content.themeBackgroundId || 'blank') === preset.id;
                    return (
                      <div
                        key={preset.id}
                        onClick={() => applyBackground(preset)}
                        style={{
                          padding: 14,
                          borderRadius: 12,
                          border: isCurrent ? '2px solid #7C3AED' : '1.5px solid var(--form-border)',
                          background: 'var(--form-bg)',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 10,
                          transition: 'all 0.15s ease',
                          boxShadow: isCurrent ? '0 0 0 3px rgba(124, 58, 237, 0.15)' : 'none'
                        }}
                      >
                        <div
                          style={{
                            height: 76,
                            borderRadius: 8,
                            background: preset.background,
                            border: `1px solid ${preset.previewBorder}`,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            position: 'relative',
                            overflow: 'hidden'
                          }}
                        >
                          <div
                            style={{
                              padding: '5px 12px',
                              borderRadius: 6,
                              background: preset.cardBackground,
                              border: preset.cardBorder,
                              color: preset.textColor,
                              fontSize: 11,
                              fontWeight: 700,
                              boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
                            }}
                          >
                            {translateText("Form Card")}
                          </div>
                          {isCurrent && (
                            <div
                              style={{
                                position: 'absolute',
                                top: 6,
                                right: 6,
                                background: '#7C3AED',
                                color: '#fff',
                                borderRadius: '50%',
                                width: 18,
                                height: 18,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center'
                              }}
                            >
                              <Check size={11} />
                            </div>
                          )}
                        </div>

                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 }}>
                            <b style={{ fontSize: 13, color: 'var(--form-text)' }}>{preset.name}</b>
                            {preset.id === 'blank' && (
                              <span style={{ fontSize: 10, fontWeight: 700, background: '#E2E8F0', padding: '1px 5px', borderRadius: 4 }}>
                                {translateText("BLANK")}
                              </span>
                            )}
                          </div>
                          <p style={{ margin: 0, fontSize: 11.5, color: 'var(--form-text-muted)', lineHeight: 1.35 }}>
                            {preset.description}
                          </p>
                        </div>

                        <button
                          type="button"
                          className={isCurrent ? 'aw-primary' : 'aw-secondary'}
                          style={{ width: '100%', padding: '6px 12px', fontSize: 12, marginTop: 'auto' }}
                        >
                          {isCurrent ? translateText("Current Theme") : translateText("Apply Theme")}
                        </button>
                      </div>
                    );
                  })}
                </div>
                <FormCustomThemeEditor
                  key={`${block.id}:${currentThemeId}:${block.content.themeAccentColor || ''}`}
                  initial={{
                    background: normalizeHexColor(currentBg) || (isDarkCanvas ? '#0f172a' : '#ffffff'),
                    cardBackground: normalizeHexColor(block.content.themeCardBg || block.styles.backgroundColor || '') || (isDarkCanvas ? '#1e293b' : '#ffffff'),
                    text: normalizeHexColor(formTheme.text) || (isDarkCanvas ? '#f8fafc' : '#0f172a'),
                    accent: normalizeHexColor(block.content.themeAccentColor || '') || brandKit.primary,
                  }}
                  brandColors={brandKit.isCustom ? { accent: brandKit.primary } : undefined}
                  onApply={applyCustomColors}
                />
              </div>

              <div className="form-modal-footer">
                <button className="aw-secondary" onClick={() => setShowThemeModal(false)}>{translateText("Done")}</button>
              </div>
            </motion.div>
          </div>,
          document.body
        )}
      </section>
    );
  }

  // =========================================================================
  // VIEW: FORMS HUB / OVERVIEW
  // =========================================================================
  return (
    <section className="forms-workspace">
      {/* Forms Hub Header */}
      <motion.div {...reveal} className="forms-hub-header">
        <div className="forms-hub-title">
          <h1>{translateText("Forms & Lead Capture")}</h1>
          <p>
            {translateText("Build high-converting dynamic forms, configure CRM lead pipelines, and share or embed them anywhere.")}
          </p>
        </div>

        <div className="forms-hub-actions">
          <button type="button" className="aw-secondary" disabled={busy} onClick={() => setShowAiDraft(true)}><Sparkles size={16} /> {translateText('Create form with AI')}</button>
          <button
            type="button"
            className="aw-secondary"
            onClick={() => setShowTemplateModal(true)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
          >
            <Sparkles size={16} color="#7C3AED" />{translateText("Browse Form Templates")}
          </button>
          <button
            className="aw-primary"
            disabled={busy}
            onClick={() => void createBlank()}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
          >
            <Plus size={16} />{translateText("Create Blank Form")}</button>
        </div>
      </motion.div>

      {/* Live Firebase Analytics Ribbon */}
      <div className="forms-stats-ribbon">
        <motion.button {...card}
          type="button"
          className={`forms-stat-card is-interactive ${statusFilter === 'All' ? 'is-active-filter' : ''}`}
          onClick={() => setStatusFilter('All')}
        >
          <div className="forms-stat-icon">
            <FileText size={20} />
          </div>
          <div className="forms-stat-info">
            <span className="forms-stat-val">{forms.length.toLocaleString(uiLang)}</span>
            <span className="forms-stat-label">{translateText("Total Forms Created")}</span>
          </div>
        </motion.button>

        <motion.button {...card}
          type="button"
          className={`forms-stat-card is-interactive ${statusFilter === 'Published' ? 'is-active-filter' : ''}`}
          onClick={() => setStatusFilter(prev => (prev === 'Published' ? 'All' : 'Published'))}
        >
          <div className="forms-stat-icon" style={{ background: 'rgba(16, 185, 129, 0.12)', color: '#059669' }}>
            <Globe size={20} />
          </div>
          <div className="forms-stat-info">
            <span className="forms-stat-val">{publishedCount.toLocaleString(uiLang)}</span>
            <span className="forms-stat-label">{translateText("Published & Live")}</span>
          </div>
        </motion.button>

        <motion.button {...card}
          type="button"
          className={`forms-stat-card is-interactive ${statusFilter === 'CRM Connected' ? 'is-active-filter' : ''}`}
          onClick={() => setStatusFilter(prev => (prev === 'CRM Connected' ? 'All' : 'CRM Connected'))}
        >
          <div className="forms-stat-icon" style={{ background: 'rgba(167, 139, 250, 0.18)', color: '#7C3AED' }}>
            <Layers size={20} />
          </div>
          <div className="forms-stat-info">
            <span className="forms-stat-val">{routedCount.toLocaleString(uiLang)}</span>
            <span className="forms-stat-label">{translateText("CRM Pipelines Connected")}</span>
          </div>
        </motion.button>

        <motion.div {...card} className="forms-stat-card">
          <div className="forms-stat-icon" style={{ background: 'rgba(59, 130, 246, 0.12)', color: '#2563EB' }}>
            <Inbox size={20} />
          </div>
          <div className="forms-stat-info">
            <span className="forms-stat-val">{liveFormLeadsCount.toLocaleString(uiLang)}</span>
            <span className="forms-stat-label">{translateText("Form Submissions")}</span>
          </div>
        </motion.div>
      </div>

      {/* Filters & Search Toolbar */}
      <div className="forms-filter-bar">
        <div className="forms-search-container" ref={searchContainerRef}>
          <div className={`forms-search-box ${searchFocused ? 'is-focused' : ''}`}>
            <Search size={16} />
            <input
              type="text"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              data-lpignore="true"
              data-1p-ignore="true"
              data-form-type="other"
              aria-label={translateText("Search forms by name...")}
              placeholder={translateText("Search forms by name...")}
              value={searchQuery}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setSearchFocused(false)}
              onChange={e => setSearchQuery(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Escape' && searchQuery) {
                  e.preventDefault();
                  setSearchQuery('');
                }
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                style={{ border: 0, background: 'transparent', padding: 2, cursor: 'pointer', color: '#94a3b8', display: 'flex' }}
                title={translateText("Clear search")}
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        <div className="forms-status-tabs">
          {(['All', 'Published', 'Draft', 'CRM Connected'] as const).map(tab => (
            <button
              key={tab}
              aria-pressed={statusFilter === tab}
              className={`forms-status-tab ${statusFilter === tab ? 'active' : ''}`}
              onClick={() => setStatusFilter(tab)}
            >
              {translateText(tab)}
              {statusFilter === tab && activeLine}
            </button>
          ))}
        </div>
      </div>

      {/* Forms Cards Grid */}
      {loading && !forms.length ? (
        <div className="aw-loading" role="status">
          <LoaderCircle size={18} className="animate-spin" />
          {translateText('Syncing the latest workspace data.')}
        </div>
      ) : filteredForms.length === 0 ? (
        <div className="forms-hub-empty">
          <FileText size={40} color="#7C3AED" style={{ margin: '0 auto 16px' }} />
          <h3 style={{ fontSize: 18, fontWeight: 700, margin: '0 0 8px 0' }}>
            {searchQuery || statusFilter !== 'All' ? translateText("No forms match your search") : translateText("No forms created yet")}
          </h3>
          <p style={{ color: 'var(--form-text-muted)', fontSize: 14, margin: '0 0 20px 0' }}>
            {translateText("Start with a ready-made template or build a custom form from scratch.")}
          </p>
          <div className="forms-hub-empty-actions">
            <button type="button" className="aw-secondary" onClick={() => setShowTemplateModal(true)}>
              <Sparkles size={15} />{translateText(" Browse Templates")}
            </button>
            <button type="button" className="aw-primary" onClick={() => void createBlank()}>
              <Plus size={15} />{translateText(" Create Blank Form")}</button>
          </div>
        </div>
      ) : (
        <div className="forms-cards-grid">
          {filteredForms.map(item => {
            const isPub = isFormLive(item);
            const isRouted = isFormRouted(item);
            const submissionsForForm = liveFormLeadsByAsset.get(item.id) ?? 0;
            const itemBlock = findFormSection(item.document.pages[0]?.sections ?? []);
            let itemFields: FormField[] = [];
            try {
              itemFields = JSON.parse(itemBlock?.content.customFields || '[]');
            } catch {
              itemFields = [];
            }

            return (
              <motion.div {...card} key={item.id} className="form-hub-card">
                <div>
                  <div className="form-hub-card-header">
                    <h3 className="form-hub-card-title">{item.name}</h3>
                    <span className={`form-status-pill ${isPub ? 'published' : 'draft'}`}>
                      <span className="form-status-dot" />
                      {isPub ? translateText("Published") : translateText("Draft")}
                    </span>
                  </div>

                  <div className="form-hub-card-meta">
                    <div className="form-hub-card-pill-row">
                      <span className="form-meta-tag">
                        <FileText size={12} /> {itemFields.length} {itemFields.length === 1 ? translateText("field") : translateText("fields")}
                      </span>
                      {isRouted ? (
                        <span className="form-meta-tag" style={{ color: '#059669', borderColor: 'rgba(16, 185, 129, 0.3)' }}>
                          <CheckCircle2 size={12} />{translateText(" CRM Connected")}
                        </span>
                      ) : (
                        <span className="form-meta-tag">
                          <HelpCircle size={12} />{translateText(" Unrouted")}
                        </span>
                      )}
                      {submissionsForForm > 0 && (
                        <span className="form-meta-tag" style={{ color: '#2563EB', borderColor: 'rgba(59, 130, 246, 0.3)' }}>
                          <Inbox size={12} /> {submissionsForForm}
                        </span>
                      )}
                    </div>
                    <small style={{ color: 'var(--form-text-muted)', fontSize: 12 }}>{translateText("Updated ")}{new Date(item.updated).toLocaleDateString(uiLang)}
                    </small>
                  </div>
                </div>

                <div className="form-hub-card-actions">
                  <button
                    className="aw-primary"
                    onClick={() => {
                      setSelected(item.id);
                      setSelectedFieldId(itemFields[0]?.id || '');
                    }}
                    style={{ flex: 1, padding: '7px 14px', fontSize: 13 }}
                  >
                    {translateText("Edit & Customize")}
                  </button>

                  <button
                    type="button"
                    className="form-icon-btn"
                    title={translateText("Preview form")}
                    onClick={() => openExternalAssetPreview(item.id, { draftAsset: item, lang: uiLang })}
                  >
                    <Eye size={15} />
                  </button>

                  {isPub && item.publishedUrl && (
                    <a
                      className="form-icon-btn"
                      href={item.publishedUrl}
                      target="_blank"
                      rel="noreferrer"
                      title={translateText("View live published form")}
                    >
                      <ExternalLink size={15} />
                    </a>
                  )}

                  {isPub && (
                    <button
                      type="button"
                      className="form-icon-btn"
                      disabled={busy}
                      title={translateText("Unpublish form")}
                      onClick={() => void handleUnpublishForm(item)}
                    >
                      <EyeOff size={15} />
                    </button>
                  )}

                  <button
                    className="form-icon-btn danger"
                    title={translateText("Delete form")}
                    onClick={() => setFormToDelete(item)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      {/* MODAL: PROFESSIONAL DELETE FORM CONFIRMATION */}
      {showAiDraft && <BuilderBriefDialog title={translateText("Create form with AI")} placeholder={translateText("Describe the form’s purpose and the information you need to collect.")} close={() => setShowAiDraft(false)} generate={createAiForm} />}
      <TemplateSelectionModal
        open={showTemplateModal}
        category="Forms"
        onClose={() => setShowTemplateModal(false)}
        onInstall={async tpl => {
          await applyTemplate(tpl.id);
          setShowTemplateModal(false);
        }}
      />
      {formToDelete && (
        <DeleteFormModal
          form={formToDelete}
          isOpen={Boolean(formToDelete)}
          onClose={() => setFormToDelete(null)}
          onConfirm={handleDeleteForm}
          deleting={isDeleting}
        />
      )}
    </section>
  );
}

export default FormsWorkspace;

import './specialized-compact.css';
