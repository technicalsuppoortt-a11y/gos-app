import { useSelector } from 'react-redux';
import { CRMRouting } from '../CRMRouting';
import { useUILanguage, localizeNode, translateText } from '../../i18n/display';
import { ColorPicker, Toggle } from './EditorControls';
import { EditorAvailability } from './EditorAvailability';
import { EditorBookingForm } from './EditorBookingForm';
import { validQualificationQuestions } from '../../../functions/booking-qualification.js';
import { EditorAutomation, calendarAutomationError, validCountryCode } from './EditorAutomation';
import { EditorNotifications } from './EditorNotifications';
import { EditorDurations } from './EditorDurations';
import { BookingSelect } from './BookingSelect';
import { createContext, useContext, useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Bell,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Clock3,
  ExternalLink,
  FileText,
  GitBranch,
  MapPin,
  Plus,
  Sparkles,
  Trash2,
  Users,
  Workflow,
} from 'lucide-react';
import type { RootState } from '../../store';
import { CopyBookingSettingsModal } from './CopyBookingSettingsModal';
import { generateBuilderDraft } from '../../backend/aiBuilders';
import { BuilderBriefDialog } from '../BuilderBriefDialog';
import {
  blankPage,
  normalizeBookingPage,
  publicUrl,
  slugify,
  resolveBookingColor,
  syncQualificationQuestions,
  uid,
  TIMEZONES,
  readMembers,
} from './model';
import type { BookingPage } from './model';
import { LOCATION_TYPES, safeHttpUrl } from './booking-section-schema';
import type { LocationOption, LocationType } from './booking-section-schema';
import { BookingLivePreview } from './BookingLivePreview';
import { bookingBrandSnapshot, useBookingBrand } from './BookingBrandHeader';
import { BrandMediaPickerButton, KnowledgeResourcePickerButton } from '../../components/business-assets/BusinessAssetPickers';
import { WorkspaceMediaPickerButton } from '../../components/media-storage/WorkspaceMediaPicker';
import {
  resolveBookingDesign,
  syncBookingIntoWorkspaceWebsite,
  useBookingWebsiteAndTemplateCatalog,
} from './BookingTemplateShell';
import type { ReactNode, CSSProperties } from 'react';
import './booking-editor-reference.css';

type SectionId = 'Page' | 'Availability' | 'Booking form' | 'Automation' | 'Notifications' | 'After booking';
type PageSubId = 'details' | 'routing' | 'hosts' | 'location' | 'duration' | 'group';

const tabs: { name: SectionId; icon: typeof FileText }[] = [
  { name: 'Page', icon: FileText },
  { name: 'Availability', icon: CalendarDays },
  { name: 'Booking form', icon: ClipboardList },
  { name: 'Automation', icon: Workflow },
  { name: 'Notifications', icon: Bell },
  { name: 'After booking', icon: CheckCircle2 },
];

const sectionTitles: Record<SectionId, string> = {
  Page: 'Booking page',
  Availability: 'Availability',
  'Booking form': 'Booking form & questions',
  Automation: 'Automation',
  Notifications: 'Notifications',
  'After booking': 'After booking',
};

function t4(lang: string, labels: { en: string; ar: string; nl: string; de: string }): string {
  const code = (lang || 'en').toLowerCase().slice(0, 2);
  if (code === 'ar') return labels.ar;
  if (code === 'nl') return labels.nl;
  if (code === 'de') return labels.de;
  return labels.en;
}

const CopySectionContext = createContext<((sectionName: string) => void) | null>(null);

function ConfiguratorSection({
  name,
  expanded,
  toggle,
  children,
  summary,
  subtitle,
  className = '',
}: {
  name: SectionId;
  expanded: boolean;
  toggle: () => void;
  children: ReactNode;
  summary?: string;
  subtitle?: string;
  className?: string;
}) {
  const ar = useUILanguage().startsWith('ar');
  const openCopyModal = useContext(CopySectionContext);
  const Icon = tabs.find(t => t.name === name)?.icon || Users;
  const sectionId = 'booking-section-' + name.replaceAll(' ', '-').replaceAll('/', '-');
  const displayTitle = sectionTitles[name] || name;
  return (
    <section
      id={sectionId}
      className={
        'bk-configurator-card' +
        (expanded ? ' expanded' : '') +
        (className ? ' ' + className : '')
      }
    >
      <div className="bk-configurator-head-row">
        <button
          type="button"
          className="bk-configurator-heading"
          onClick={toggle}
          aria-expanded={expanded}
          aria-controls={sectionId + '-body'}
        >
          <span className="bk-heading-icon" aria-hidden="true">
            <Icon size={16} />
          </span>
          <span className="bk-heading-copy">
            <b>{localizeNode(displayTitle)}</b>
            {subtitle && <small className="bk-section-subtitle">{subtitle}</small>}
          </span>
          {summary && <span className="bk-section-summary tabular-nums">{localizeNode(summary)}</span>}
          <ChevronDown
            size={15}
            className={'bk-accordion-chevron' + (expanded ? ' rotated' : '')}
            aria-hidden="true"
          />
        </button>
        {openCopyModal && expanded && (
          <div className="bk-configurator-head-actions">
            <button
              type="button"
              className="bk-copy-section-trigger"
              onClick={e => {
                e.stopPropagation();
                openCopyModal(name);
              }}
              aria-label={
                ar
                  ? `نسخ إعدادات ${translateText(displayTitle)}`
                  : `Copy ${displayTitle} settings`
              }
              title={ar ? 'نسخ إعدادات صفحة الحجز' : translateText('Copy booking page settings')}
            >
              <ArrowLeftRight size={13.5} />
            </button>
          </div>
        )}
      </div>
      <div
        id={sectionId + '-body'}
        className={'bk-configurator-body' + (expanded ? ' open' : '')}
        aria-hidden={!expanded}
      >
        <div className="bk-configurator-inner">
          <div className="bk-configurator-content">{localizeNode(children)}</div>
        </div>
      </div>
    </section>
  );
}

function UnifiedSubRow({
  id,
  icon,
  title,
  subtitle,
  pills,
  expanded,
  toggle,
  children,
}: {
  id: PageSubId;
  icon: ReactNode;
  title: string;
  subtitle?: string;
  pills?: string[];
  expanded: boolean;
  toggle: () => void;
  children: ReactNode;
}) {
  const rowId = 'booking-sub-' + id;
  return (
    <div id={rowId} className={'bk-subrow' + (expanded ? ' expanded' : '')}>
      <button
        type="button"
        className="bk-subrow-trigger"
        onClick={toggle}
        aria-expanded={expanded}
        aria-controls={rowId + '-body'}
      >
        <span className="bk-subrow-icon" aria-hidden="true">
          {icon}
        </span>
        <span className="bk-subrow-copy">
          <b>{title}</b>
          {subtitle && <small>{subtitle}</small>}
        </span>
        {pills && pills.length > 0 && (
          <span className="bk-subrow-pills">
            {pills.map((pill, i) => (
              <span key={i} className="bk-subrow-pill tabular-nums">
                {pill}
              </span>
            ))}
          </span>
        )}
        <ChevronDown
          size={14}
          className={'bk-subrow-chevron' + (expanded ? ' rotated' : '')}
          aria-hidden="true"
        />
      </button>
      <div
        id={rowId + '-body'}
        className={'bk-subrow-body' + (expanded ? ' open' : '')}
        aria-hidden={!expanded}
      >
        <div className="bk-subrow-inner">
          <div className="bk-subrow-content">{localizeNode(children)}</div>
        </div>
      </div>
    </div>
  );
}

function NumberInput({
  label,
  value,
  change,
  min = 0,
  max = 10000,
  step = 1,
}: {
  label: string;
  value: number;
  change: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
}) {
  useUILanguage();
  return (
    <label>
      {localizeNode(label)}
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={e =>
          change(
            Math.max(
              min,
              Math.min(max, step === 1 ? Math.round(Number(e.target.value)) : Number(e.target.value))
            )
          )
        }
      />
    </label>
  );
}

export function BookingBuilder({
  page,
  pages,
  save,
  close,
  templateEditor = false,
}: {
  page?: BookingPage;
  pages: BookingPage[];
  save: (page: BookingPage) => void;
  close: () => void;
  templateEditor?: boolean;
}) {
  const uiLang = useUILanguage();
  const [draft, setDraft] = useState<BookingPage>(() =>
    normalizeBookingPage(structuredClone(page || blankPage()))
  );
  const deferredDraft = useDeferredValue(draft);
  const teamMembers = useMemo(() => readMembers(), []);
  const crmPipelines = useSelector((s: RootState) => s.crm.pipelines);
  const { allDesigns, workspace, setWorkspace } = useBookingWebsiteAndTemplateCatalog();
  // Active workspace Brand Kit: drives untouched page colors and is stamped on save
  // so anonymous visitors of the public page see the same brand.
  const bookingBrand = useBookingBrand(draft);
  const brandSnapshot = templateEditor ? undefined : bookingBrandSnapshot(bookingBrand.kit);

  const [openSections, setOpenSections] = useState<Record<SectionId, boolean>>({
    Page: false,
    Availability: false,
    'Booking form': false,
    Automation: false,
    Notifications: false,
    'After booking': false,
  });
  const toggleSection = (name: SectionId) =>
    setOpenSections(prev => ({ ...prev, [name]: !prev[name] }));

  const [openPageSubs, setOpenPageSubs] = useState<Record<PageSubId, boolean>>({
    details: true,
    routing: false,
    hosts: false,
    location: false,
    duration: false,
    group: false,
  });
  const togglePageSub = (id: PageSubId) =>
    setOpenPageSubs(prev => ({ ...prev, [id]: !prev[id] }));

  const [scrollTarget, setScrollTarget] = useState<{ id: string; n: number } | null>(null);

  const routingSummary = useMemo(() => {
    const activePipelines = crmPipelines.filter(p => !p.archived);
    const chosenId = draft.crmRouting?.pipelineId || 'main';
    const pipeline = activePipelines.find(p => p.id === chosenId);
    const stageId = draft.crmRouting?.stageId || (draft.crmRouting?.pipelineId ? pipeline?.stages[0]?.id : 'BOOKING');
    const stage = pipeline?.stages.find(s => s.id === stageId);
    const pipelineLabel = pipeline
      ? pipeline.name
      : draft.crmRouting?.pipelineId
        ? t4(uiLang, { en: 'Custom', ar: 'مخصص', nl: 'Aangepast', de: 'Benutzerdefiniert' })
        : t4(uiLang, { en: 'Default', ar: 'الافتراضي', nl: 'Standaard', de: 'Standard' });
    return {
      pipelineLabel,
      stageLabel: stage?.label || '',
    };
  }, [crmPipelines, draft.crmRouting, uiLang]);

  const activeWeekdayCount = draft.availability.filter(h => h.enabled).length;
  const activeQuestions = draft.questions.filter(q => q.active !== false && q.type !== 'text-block');
  const screeningCount = activeQuestions.filter(q => q.isScreening).length;
  const enabledWorkflows = Object.values(draft.notificationWorkflows).filter(w => w.enabled);

  const minLabel = t4(uiLang, { en: 'min', ar: 'دقيقة', nl: 'min', de: 'Min.' });
  const durationPill = `${draft.durationOptions.join(', ')} ${minLabel}`;
  const pricePill = draft.free
    ? t4(uiLang, { en: 'Free', ar: 'مجاني', nl: 'Gratis', de: 'Kostenlos' })
    : `${draft.price} ${draft.currency}`;
  const groupPill =
    draft.groupCapacity > 1
      ? t4(uiLang, {
          en: `Max ${draft.groupCapacity}`,
          ar: `بحد أقصى ${draft.groupCapacity}`,
          nl: `Max ${draft.groupCapacity}`,
          de: `Max. ${draft.groupCapacity}`,
        })
      : t4(uiLang, { en: 'One-to-one', ar: 'فردي', nl: 'Een-op-een', de: 'Einzeltermin' });
  const locationPill =
    draft.locationOptions
      .filter(Boolean)
      .map(loc =>
        loc.trim().toLowerCase() === 'none'
          ? t4(uiLang, { en: 'None', ar: 'بدون مكان', nl: 'Geen', de: 'Keine' })
          : translateText(loc.trim())
      )
      .join(' / ') ||
    t4(uiLang, { en: 'None', ar: 'بدون مكان', nl: 'Geen', de: 'Keine' });
  const hostPill =
    draft.hostName.trim() ||
    t4(uiLang, { en: 'One host (you)', ar: 'مضيف واحد', nl: 'Een host (jij)', de: 'Ein Gastgeber' });

  const pageSummaryTitle =
    draft.titleOverride.trim() ||
    draft.name.trim() ||
    t4(uiLang, { en: 'Untitled', ar: 'بدون عنوان', nl: 'Zonder titel', de: 'Ohne Titel' });

  const sectionSummary: Record<SectionId, string> = {
    Page: `${draft.duration} ${minLabel} · ${draft.groupCapacity > 1 ? t4(uiLang, { en: `${draft.groupCapacity} spots`, ar: `${draft.groupCapacity} مقاعد`, nl: `${draft.groupCapacity} plaatsen`, de: `${draft.groupCapacity} Plätze` }) : t4(uiLang, { en: '1:1', ar: 'فردي', nl: '1:1', de: '1:1' })}`,
    Availability: draft.hostTimezone,
    'Booking form': screeningCount
      ? t4(uiLang, {
          en: `${activeQuestions.length} fields · ${screeningCount} screening`,
          ar: `${activeQuestions.length} حقول · ${screeningCount} فرز`,
          nl: `${activeQuestions.length} velden · ${screeningCount} screening`,
          de: `${activeQuestions.length} Felder · ${screeningCount} Screening`,
        })
      : t4(uiLang, {
          en: `${activeQuestions.length} fields`,
          ar: `${activeQuestions.length} حقول`,
          nl: `${activeQuestions.length} velden`,
          de: `${activeQuestions.length} Felder`,
        }),
    Automation: translateText(draft.automation?.enabled ? 'On' : 'Off'),
    Notifications: t4(uiLang, {
      en: `${enabledWorkflows.length} workflows`,
      ar: `${enabledWorkflows.length} إشعارات`,
      nl: `${enabledWorkflows.length} workflows`,
      de: `${enabledWorkflows.length} Workflows`,
    }),
    'After booking':
      draft.templateSettings.postBookingMode === 'standard'
        ? t4(uiLang, { en: 'Confirmation', ar: 'التأكيد', nl: 'Bevestiging', de: 'Bestätigung' })
        : draft.templateSettings.postBookingMode === 'custom_url'
          ? t4(uiLang, { en: 'Redirect', ar: 'إعادة توجيه', nl: 'Doorsturen', de: 'Weiterleitung' })
          : t4(uiLang, { en: 'Template', ar: 'قالب', nl: 'Sjabloon', de: 'Vorlage' }),
  };

  const sectionSubtitle: Record<SectionId, string> = {
    Page: `${pageSummaryTitle} · ${hostPill} · ${locationPill}`,
    Availability: t4(uiLang, {
      en: `${activeWeekdayCount} active days · Define when invitees can book`,
      ar: `${activeWeekdayCount} أيام متاحة · حدد أوقات الحجز المتاحة`,
      nl: `${activeWeekdayCount} actieve dagen · Bepaal wanneer mensen kunnen boeken`,
      de: `${activeWeekdayCount} aktive Tage · Buchbare Zeiten festlegen`,
    }),
    'Booking form': (() => {
      const labels = activeQuestions
        .map(q => q.label.trim())
        .filter(Boolean)
        .map(label => translateText(label));
      if (!labels.length) {
        return t4(uiLang, {
          en: 'Customize invitee fields and screening questions',
          ar: 'خصّص حقول نموذج الحجز وأسئلة التأهيل',
          nl: 'Pas boekingsvelden en screeningvragen aan',
          de: 'Formularfelder und Screening-Fragen anpassen',
        });
      }
      const head = labels.slice(0, 3).join(' · ');
      const rest = labels.length - 3;
      return rest > 0
        ? t4(uiLang, {
            en: `${head} + ${rest} more`,
            ar: `${head} + ${rest} أخرى`,
            nl: `${head} + ${rest} meer`,
            de: `${head} + ${rest} weitere`,
          })
        : head;
    })(),
    Automation: translateText('Check the answers, then confirm and run an automation'),
    Notifications: t4(uiLang, {
      en: `${enabledWorkflows.length} active · Confirmation, reminders & follow-ups`,
      ar: `${enabledWorkflows.length} فعّالة · التأكيد والتذكيرات والمتابعة`,
      nl: `${enabledWorkflows.length} actief · Bevestiging, herinneringen en opvolging`,
      de: `${enabledWorkflows.length} aktiv · Bestätigung, Erinnerungen & Follow-up`,
    }),
    'After booking': (() => {
      const parts: string[] = [sectionSummary['After booking']];
      if (draft.afterBooking.webhookEnabled) {
        parts.push(t4(uiLang, { en: 'Webhook', ar: 'ويب هوك', nl: 'Webhook', de: 'Webhook' }));
      }
      if (draft.afterBooking.prefill) {
        parts.push(t4(uiLang, { en: 'Prefill', ar: 'ملء تلقائي', nl: 'Vooraf invullen', de: 'Vorausfüllen' }));
      }
      if (draft.afterBooking.allowCancelReschedule) {
        parts.push(t4(uiLang, { en: 'Reschedule', ar: 'إعادة جدولة', nl: 'Verzetten', de: 'Umbuchen' }));
      }
      return parts.join(' · ');
    })(),
  };

  const [error, setError] = useState('');
  const [showAiDraft, setShowAiDraft] = useState(false);
  const [copyModalSection, setCopyModalSection] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const field = <K extends keyof BookingPage>(key: K, value: BookingPage[K]) =>
    setDraft(d => ({ ...d, [key]: value }));
  const patch = (next: Partial<BookingPage>) => setDraft(d => ({ ...d, ...next }));
  const after = (next: Partial<BookingPage['afterBooking']>) =>
    field('afterBooking', { ...draft.afterBooking, ...next });
  const templates = (next: Partial<BookingPage['templateSettings']>) =>
    field('templateSettings', { ...draft.templateSettings, ...next });
  const locations = (next: LocationOption[]) =>
    setDraft(d => ({
      ...d,
      locations: next,
      locationOptions: next.map(l => l.label),
      location: next[0]?.label || 'None',
    }));

  const fail = (target: string, message: string) => {
    setError(message);
    if (target === 'Duration') {
      setOpenSections(prev => ({ ...prev, Page: true }));
      setOpenPageSubs(prev => ({ ...prev, duration: true }));
      setScrollTarget(prev => ({ id: 'booking-sub-duration', n: (prev?.n ?? 0) + 1 }));
    } else if (target === 'Location') {
      setOpenSections(prev => ({ ...prev, Page: true }));
      setOpenPageSubs(prev => ({ ...prev, location: true }));
      setScrollTarget(prev => ({ id: 'booking-sub-location', n: (prev?.n ?? 0) + 1 }));
    } else if (target === 'Hosts & Resources') {
      setOpenSections(prev => ({ ...prev, Page: true }));
      setOpenPageSubs(prev => ({ ...prev, hosts: true }));
      setScrollTarget(prev => ({ id: 'booking-sub-hosts', n: (prev?.n ?? 0) + 1 }));
    } else if (target === 'Group / class') {
      setOpenSections(prev => ({ ...prev, Page: true }));
      setOpenPageSubs(prev => ({ ...prev, group: true }));
      setScrollTarget(prev => ({ id: 'booking-sub-group', n: (prev?.n ?? 0) + 1 }));
    } else if (target === 'Page') {
      setOpenSections(prev => ({ ...prev, Page: true }));
      setOpenPageSubs(prev => ({ ...prev, details: true }));
      setScrollTarget(prev => ({ id: 'booking-section-Page', n: (prev?.n ?? 0) + 1 }));
    } else if (target === 'Templates') {
      setOpenSections(prev => ({ ...prev, Page: true }));
      setScrollTarget(prev => ({ id: 'booking-section-Page', n: (prev?.n ?? 0) + 1 }));
    } else {
      const sec = target as SectionId;
      setOpenSections(prev => ({ ...prev, [sec]: true }));
      setScrollTarget(prev => ({
        id: 'booking-section-' + target.replaceAll(' ', '-').replaceAll('/', '-'),
        n: (prev?.n ?? 0) + 1,
      }));
    }
  };

  useEffect(() => {
    if (!error || !scrollTarget) return;
    const timer = window.setTimeout(() => {
      document
        .getElementById(scrollTarget.id)
        ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [scrollTarget, error]);

  const submit = () => {
    const normalizedQuestions = draft.questions.map(q => ({
      ...q,
      label: q.label.trim(),
      required: q.type === 'text-block' ? false : q.isScreening ? true : q.required,
      options: q.options.map(o => o.trim()).filter(Boolean),
    }));
    const qualificationQuestions = syncQualificationQuestions(normalizedQuestions);
    if (!validQualificationQuestions(qualificationQuestions))
      return fail('Booking form', 'Review the screening questions before saving.');
    const slug = slugify(draft.slug || draft.name).slice(0, 50);
    if (!draft.name.trim() || !slug)
      return fail('Page', 'Enter a booking title and a valid booking URL.');
    if (pages.some(p => p.id !== draft.id && p.slug.toLowerCase() === slug.toLowerCase()))
      return fail('Page', 'This booking URL is already in use.');
    if (draft.passwordProtect && !draft.password.trim())
      return fail('Page', 'Enter a password or turn off password protection.');
    if (
      draft.image &&
      !draft.image.startsWith('data:image/') &&
      !draft.image.startsWith('data:video/') &&
      !/^\/(?!\/)/.test(draft.image) &&
      !safeHttpUrl(draft.image)
    )
      return fail('Page', 'Use an HTTP(S) media URL or upload a media file.');
    if (!draft.durationOptions.length) return fail('Duration', 'Add at least one duration.');
    if (draft.durationOptions.some(n => !Number.isFinite(n) || n < 1 || n > 1440))
      return fail('Duration', 'Durations must be between 1 and 1440 minutes.');
    if (draft.locations.length === 0 || draft.locations.some(l => !l.label.trim()))
      return fail('Location', 'Add at least one meeting location with a label.');
    if (new Set(draft.locations.map(l => l.label)).size !== draft.locations.length)
      return fail('Location', 'Give each meeting location a unique label.');
    const intervals = [
      ...draft.availability.filter(h => h.enabled),
      ...draft.additionalWeekdayAvailability,
      ...draft.specificDateAvailability,
      ...draft.breaks,
    ];
    if (intervals.some(h => !h.start || !h.end || h.start >= h.end))
      return fail('Availability', 'Every interval must end after it starts.');
    if (
      !draft.availability.some(h => h.enabled) &&
      !draft.additionalWeekdayAvailability.length &&
      !draft.specificDateAvailability.length
    )
      return fail('Availability', 'Add at least one weekly interval or date override.');
    if (draft.specificDateAvailability.some(h => !h.date))
      return fail('Availability', 'Choose a date for every date override.');
    if (
      draft.fixedDateRange.start &&
      draft.fixedDateRange.end &&
      draft.fixedDateRange.start > draft.fixedDateRange.end
    )
      return fail('Availability', 'The fixed date range must end after it starts.');
    if (draft.lookBusy.min > draft.lookBusy.max)
      return fail('Availability', 'The look-busy minimum must not exceed its maximum.');
    if (
      draft.questions.some(
        q => !q.label.trim() || (['radio', 'select'].includes(q.type) && !q.options.some(o => o.trim()))
      )
    )
      return fail(
        'Booking form',
        'Give every question a label and provide choices for radio or dropdown questions.'
      );
    if (
      draft.formSettings.nameType === 'firstlast' &&
      (!draft.formSettings.firstNameLabel.trim() || !draft.formSettings.lastNameLabel.trim())
    )
      return fail('Booking form', 'Enter labels for both first and last names.');
    const automationError = calendarAutomationError(draft);
    if (automationError) return fail('Automation', automationError);
    if (!validCountryCode(draft.defaultCountryCode)) return fail('Automation', 'Enter a country code like 20 or 966, without + or zeros.');
    const redirect = draft.templateSettings.redirectUrl || draft.afterBooking.redirectUrl;
    if (draft.templateSettings.postBookingMode === 'custom_url' && !safeHttpUrl(redirect))
      return fail('After booking', 'Enter a valid HTTP(S) redirect URL.');
    if (draft.afterBooking.webhookEnabled && !safeHttpUrl(draft.afterBooking.webhookUrl))
      return fail('After booking', 'Enter a valid HTTP(S) webhook URL.');
    if (
      draft.templateSettings.previewMode === 'template' &&
      !draft.templateSettings.previewTemplateId.trim()
    )
      return fail('Templates', 'Select a website or template from the list.');
    if (
      draft.templateSettings.postBookingMode === 'template' &&
      !draft.templateSettings.thankYouTemplateId.trim()
    )
      return fail('After booking', 'Enter the confirmation template ID.');
    if (
      draft.templateSettings.emailNotificationMode === 'template' &&
      !draft.templateSettings.emailTemplateId.trim()
    )
      return fail('Templates', 'Enter the email template ID.');
    setError('');
    const durationOptions = [...new Set(draft.durationOptions)];
    const savedPage: BookingPage = {
      ...draft,
      name: draft.name.trim(),
      slug,
      duration: durationOptions.includes(draft.duration) ? draft.duration : durationOptions[0],
      durationOptions,
      location: draft.locations[0].label,
      locationOptions: draft.locations.map(l => l.label),
      questions: normalizedQuestions,
      qualificationQuestions,
      ...(brandSnapshot ? { brandSnapshot } : {}),
      afterBooking: {
        ...draft.afterBooking,
        redirectUrl: redirect,
        redirectEnabled: draft.templateSettings.postBookingMode === 'custom_url',
      },
    };
    if (brandSnapshot && typeof window !== 'undefined') {
      try {
        window.localStorage.setItem('gos.booking.brand.' + slug.toLowerCase(), JSON.stringify(brandSnapshot));
      } catch {
        /* ignore storage quota errors */
      }
    }
    const chosenDesign = resolveBookingDesign(savedPage, allDesigns);
    if (chosenDesign && !templateEditor) {
      void syncBookingIntoWorkspaceWebsite({
        design: chosenDesign,
        bookingPage: savedPage,
        workspace,
        setWorkspace,
      });
    }
    save(savedPage);
  };

  const submitLabel = templateEditor
    ? translateText('Use booking changes')
    : page
      ? translateText('Save changes')
      : t4(uiLang, {
          en: 'Create booking page',
          ar: 'إنشاء صفحة حجز',
          nl: 'Boekingspagina aanmaken',
          de: 'Buchungsseite erstellen',
        });

  const previewPublicUrl = page && !templateEditor ? publicUrl(page) : undefined;
  const previewShareUrl =
    !templateEditor && draft.slug
      ? publicUrl({ ...draft, slug: slugify(draft.slug) || draft.slug })
      : previewPublicUrl;

  return (
    <main
      className="bk-editor-page bk-reference-editor overflow-hidden flex flex-col"
      style={{ '--booking-color': resolveBookingColor(draft.color, bookingBrand.brandColor) } as CSSProperties}
    >
      <header className="bk-editor-header">
        <div className="bk-editor-bar-inner">
          <button
            type="button"
            className="bk-icon"
            aria-label={translateText(templateEditor ? 'Template details' : 'Back to booking pages')}
            onClick={close}
          >
            <ArrowLeft size={18} className="bk-back-icon" />
          </button>
          <div className="bk-header-titles">
            <span className="bk-eyebrow">{translateText('BOOKING WORKSPACE')}</span>
            <h1>{localizeNode(page ? 'Edit booking page' : 'New booking page')}</h1>
          </div>
          <span className="bk-pill tabular-nums">
            <Clock3 size={12} />
            {localizeNode(draft.duration)}
            {translateText(' min')}
          </span>
          {localizeNode(
            page && !templateEditor && (
              <a
                className="bk-button"
                href={publicUrl(page)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink size={14} />
                {translateText('View page')}
              </a>
            )
          )}
          <button type="button" className="bk-button primary" disabled={uploading} onClick={submit}>
            <Check size={15} />
            {submitLabel}
          </button>
        </div>
      </header>
      {showAiDraft && (
        <BuilderBriefDialog
          title={translateText("Draft booking page with AI")}
          placeholder={translateText("Describe the appointment, who it is for, and how long it should take.")}
          close={() => setShowAiDraft(false)}
          generate={async brief => {
            const generated = await generateBuilderDraft('booking', brief);
            const name = generated.name.slice(0, 120);
            patch({
              name,
              description: generated.description,
              duration: generated.duration,
              durationOptions: [generated.duration],
              ...(page ? {} : { slug: slugify(name).slice(0, 50) }),
            });
            setOpenSections(prev => ({ ...prev, Page: true }));
            setOpenPageSubs(prev => ({ ...prev, details: true, duration: true }));
          }}
        />
      )}
      {copyModalSection && !templateEditor && (
        <CopyBookingSettingsModal
          initialSectionName={copyModalSection}
          currentDraft={draft}
          isEditingExisting={Boolean(page)}
          pages={pages}
          onApplyToDraft={updated => setDraft(updated)}
          onClose={() => setCopyModalSection(null)}
        />
      )}
      <div className="bk-editor-split">
        <CopySectionContext.Provider value={templateEditor ? null : setCopyModalSection}>
          <div className="bk-editor-configurator custom-scrollbar">
            {localizeNode(
              error && (
                <p className="bk-error" role="alert">
                  {localizeNode(error)}
                </p>
              )
            )}
            <button type="button" className="bk-button bk-ai-draft-bar" onClick={() => setShowAiDraft(true)}>
              <Sparkles size={14} />
              {translateText('Draft booking page with AI')}
            </button>

            <ConfiguratorSection
              className="is-unified-page"
              name="Page"
              summary={sectionSummary['Page']}
              subtitle={sectionSubtitle['Page']}
              expanded={openSections['Page']}
              toggle={() => toggleSection('Page')}
            >
              <div className="bk-unified-rows">
                <UnifiedSubRow
                  id="details"
                  icon={<FileText size={15} />}
                  title={t4(uiLang, {
                    en: 'Booking page details',
                    ar: 'تفاصيل الصفحة والوسائط',
                    nl: 'Paginadetails en media',
                    de: 'Seitendetails & Medien',
                  })}
                  subtitle={draft.slug ? `/book/${draft.slug}` : undefined}
                  pills={[pageSummaryTitle]}
                  expanded={openPageSubs.details}
                  toggle={() => togglePageSub('details')}
                >
                  <div className="bk-builder-grid">
                    <section className="bk-card bk-form">
                      <h3>{translateText('Booking page')}</h3>
                      <label>
                        {translateText('Booking page title')}
                        <input
                          value={draft.name}
                          maxLength={120}
                          onChange={e => {
                            const val = e.target.value;
                            setDraft(d => ({
                              ...d,
                              name: val,
                              ...(!page ? { slug: slugify(val).slice(0, 50) } : {}),
                            }));
                          }}
                        />
                      </label>
                      <label>
                        <span className="bk-field-label-sub">
                          <span>{translateText('Public title override')}</span>
                          <small>{translateText('Subtitle')}</small>
                        </span>
                        <input
                          value={draft.titleOverride}
                          placeholder={t4(uiLang, {
                            en: 'Shown beneath the main title on your booking page',
                            ar: 'يظهر أسفل العنوان الرئيسي في صفحة الحجز',
                            nl: 'Wordt onder de hoofdtitel op je boekingspagina weergegeven',
                            de: 'Wird unter dem Haupttitel auf Ihrer Buchungsseite angezeigt',
                          })}
                          onChange={e => field('titleOverride', e.target.value)}
                        />
                      </label>
                      <label>
                        {translateText('Booking URL')}
                        <div className="bk-input-prefix" dir="ltr">
                          <span>/book/</span>
                          <input
                            value={draft.slug}
                            maxLength={50}
                            placeholder="your-booking-link"
                            onChange={e => field('slug', slugify(e.target.value))}
                          />
                        </div>
                      </label>
                      <label>
                        <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                          <span>{translateText('Description')}</span>
                          <KnowledgeResourcePickerButton
                            onSelect={(_res, plain) =>
                              field(
                                'description',
                                draft.description ? `${draft.description}\n\n${plain}` : plain,
                              )
                            }
                          />
                        </span>
                        <textarea
                          rows={4}
                          value={draft.description}
                          onChange={e => field('description', e.target.value)}
                        />
                      </label>
                      <div className="bk-form-grid">
                        <label>
                          {translateText('Page language')}
                          <BookingSelect
                            aria-label={translateText('Page language')}
                            value={draft.language}
                            onChange={e => field('language', e.target.value as 'en' | 'ar' | 'nl' | 'de')}
                          >
                            <option value="nl">Nederlands</option>
                            <option value="en">English</option>
                            <option value="de">Deutsch</option>
                            <option value="ar">العربية</option>
                          </BookingSelect>
                        </label>
                        <div>
                          <ColorPicker value={draft.color} change={v => field('color', v)} brandColor={bookingBrand.brandColor || undefined} />
                          <div style={{ marginTop: 6 }}>
                            <BrandMediaPickerButton
                              accept="palette"
                              onSelectColor={hex => field('color', hex)}
                            />
                          </div>
                        </div>
                      </div>
                      {(() => {
                        const brandDisplayName = bookingBrand.name || 'Upklick';
                        const lowerLang = (uiLang || '').toLowerCase();
                        const brandToggleText = lowerLang.startsWith('ar')
                          ? `إظهار علامة ${brandDisplayName} التجارية`
                          : lowerLang.startsWith('nl')
                            ? `${brandDisplayName}-branding weergeven`
                            : lowerLang.startsWith('de')
                              ? `${brandDisplayName}-Branding anzeigen`
                              : `Display ${brandDisplayName} branding`;
                        return (
                          <Toggle
                            label={brandToggleText}
                            labelNode={
                              <span className="bk-brand-toggle-label">
                                {bookingBrand.logoUrl && (
                                  <img src={bookingBrand.logoUrl} alt="" className="bk-brand-toggle-logo" />
                                )}
                                <span>{brandToggleText}</span>
                              </span>
                            }
                            checked={draft.displayBranding}
                            change={v => field('displayBranding', v)}
                          />
                        );
                      })()}
                      <Toggle
                        label="Booking page is active"
                        checked={draft.active}
                        change={v => field('active', v)}
                      />
                    </section>
                    <section className="bk-card bk-form">
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                        <h3 style={{ margin: 0 }}>{translateText('Media & access')}</h3>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <WorkspaceMediaPickerButton
                            accept={['image', 'video']}
                            onSelectItem={rec => {
                              field('image', rec.url);
                              field('mediaType', rec.mediaType === 'video' ? 'video' : 'image');
                            }}
                          />
                          <BrandMediaPickerButton
                            accept="image"
                            onSelectUrl={selectedUrl => {
                              field('image', selectedUrl);
                              field('mediaType', 'image');
                            }}
                          />
                        </div>
                      </div>
                      <label>
                        {translateText('Image or video URL')}
                        <input
                          type="url"
                          value={draft.image.startsWith('data:') ? '' : draft.image}
                          placeholder={translateText('https://...')}
                          onChange={e => field('image', e.target.value)}
                        />
                      </label>
                      <div className="bk-form-grid">
                        <label>
                          {translateText('Media type')}
                          <BookingSelect
                            aria-label={translateText('Media type')}
                            value={draft.mediaType}
                            onChange={e => field('mediaType', e.target.value as 'image' | 'video')}
                          >
                            <option value="image">{translateText('Image')}</option>
                            <option value="video">{translateText('Video')}</option>
                          </BookingSelect>
                        </label>
                        <label>
                          {translateText('Upload image or video')}
                          <input
                            type="file"
                            accept="image/*,video/*"
                            disabled={uploading}
                            onChange={async e => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              if (file.size > 2 * 1024 * 1024) {
                                setError('Use a media URL for files larger than 2 MB.');
                                return;
                              }
                              setUploading(true);
                              try {
                                const value = await new Promise<string>((resolve, reject) => {
                                  const reader = new FileReader();
                                  reader.onload = () => resolve(String(reader.result));
                                  reader.onerror = () => reject(new Error('Could not read this file.'));
                                  reader.readAsDataURL(file);
                                });
                                field('image', value);
                                field('mediaType', file.type.startsWith('video/') ? 'video' : 'image');
                              } catch (err) {
                                setError(err instanceof Error ? err.message : 'Could not read this file.');
                              } finally {
                                setUploading(false);
                              }
                            }}
                          />
                        </label>
                      </div>
                      {localizeNode(
                        draft.image && (
                          <div className="bk-media-preview">
                            {localizeNode(
                              draft.mediaType === 'video' ? (
                                <video src={draft.image} controls playsInline />
                              ) : (
                                <img
                                  src={draft.image}
                                  alt={translateText('Booking page media')}
                                  style={{ borderRadius: draft.imageRound ? '50%' : 12 }}
                                />
                              )
                            )}
                            <button type="button" className="bk-button" onClick={() => field('image', '')}>
                              {translateText('Remove media')}
                            </button>
                          </div>
                        )
                      )}
                      <Toggle
                        label="Make media round"
                        checked={draft.imageRound}
                        change={v => field('imageRound', v)}
                      />
                      <Toggle
                        label="Password protect this preview"
                        checked={draft.passwordProtect}
                        change={v => field('passwordProtect', v)}
                      />
                      {localizeNode(
                        draft.passwordProtect && (
                          <label>
                            {translateText('Page password')}
                            <input
                              type="password"
                              autoComplete="new-password"
                              value={draft.password}
                              onChange={e => field('password', e.target.value)}
                            />
                            <small>
                              {translateText(
                                'Live password protection requires a server-published page.'
                              )}
                            </small>
                          </label>
                        )
                      )}
                    </section>
                  </div>
                </UnifiedSubRow>

                <UnifiedSubRow
                  id="routing"
                  icon={<GitBranch size={15} />}
                  title={translateText('CRM lead routing')}
                  subtitle={t4(uiLang, {
                    en: 'Pipeline & initial stage for new bookings',
                    ar: 'مسار المبيعات والمرحلة الأولى للحجوزات الجديدة',
                    nl: 'Pipeline en startfase voor nieuwe boekingen',
                    de: 'Pipeline und Startphase für neue Buchungen',
                  })}
                  pills={
                    routingSummary.stageLabel
                      ? [routingSummary.pipelineLabel, routingSummary.stageLabel]
                      : [routingSummary.pipelineLabel]
                  }
                  expanded={openPageSubs.routing}
                  toggle={() => togglePageSub('routing')}
                >
                  <div className="bk-embedded-crm-routing bk-form">
                    <CRMRouting
                      defaultStage="BOOKING"
                      value={draft.crmRouting}
                      onChange={crmRouting => setDraft(d => ({ ...d, crmRouting }))}
                    />
                  </div>
                </UnifiedSubRow>

                <UnifiedSubRow
                  id="hosts"
                  icon={<Users size={15} />}
                  title={translateText('Hosts & Resources')}
                  subtitle={draft.hostTimezone}
                  pills={[hostPill]}
                  expanded={openPageSubs.hosts}
                  toggle={() => togglePageSub('hosts')}
                >
                  <section className="bk-card bk-form">
                    <h3>{translateText('Your host')}</h3>
                    {localizeNode(
                      teamMembers.length > 0 && (
                        <label>
                          {translateText('Select team member')}
                          <BookingSelect
                            value={draft.hostName}
                            onChange={e => field('hostName', e.target.value)}
                          >
                            <option value="">{translateText('Custom host...')}</option>
                            {localizeNode(
                              teamMembers.map(m => (
                                <option key={m.id} value={m.name}>
                                  {m.name} ({localizeNode(m.role)})
                                </option>
                              ))
                            )}
                          </BookingSelect>
                        </label>
                      )
                    )}
                    <label>
                      {translateText('Host name')}
                      <input
                        value={draft.hostName}
                        placeholder={translateText('e.g. Samir Morgan')}
                        onChange={e => field('hostName', e.target.value)}
                      />
                    </label>
                    <label>
                      {translateText('Host timezone')}
                      <BookingSelect
                        aria-label={translateText('Host timezone')}
                        value={draft.hostTimezone}
                        onChange={e => field('hostTimezone', e.target.value)}
                      >
                        {localizeNode(
                          TIMEZONES.map(z => (
                            <option key={z} value={z}>
                              {localizeNode(z)}
                            </option>
                          ))
                        )}
                      </BookingSelect>
                    </label>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 12.5, fontWeight: 700 }}>
                          {translateText('Host / Staff photo')}
                        </span>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <WorkspaceMediaPickerButton
                            accept="image"
                            onSelectUrl={selectedUrl => field('hostAvatar', selectedUrl)}
                          />
                          {draft.hostAvatar && (
                            <button
                              type="button"
                              className="bk-button"
                              onClick={() => field('hostAvatar', '')}
                            >
                              {translateText('Remove')}
                            </button>
                          )}
                        </div>
                      </div>
                      {draft.hostAvatar && (
                        <img
                          src={draft.hostAvatar}
                          alt={draft.hostName || 'Host'}
                          style={{ width: 52, height: 52, borderRadius: '50%', objectFit: 'cover', border: '2px solid rgba(124, 58, 237, 0.25)' }}
                        />
                      )}
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 6, paddingTop: 10, borderTop: '1px solid rgba(148, 163, 184, 0.2)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 12.5, fontWeight: 700 }}>
                          {translateText('Service attachments & resources')}
                        </span>
                        <WorkspaceMediaPickerButton
                          accept="any"
                          onSelectItem={rec => {
                            const existingList = draft.attachments || [];
                            if (existingList.some(a => a.id === rec.id || a.url === rec.url)) return;
                            field('attachments', [
                              ...existingList,
                              {
                                id: rec.id,
                                name: rec.name,
                                url: rec.url,
                                fileFormat: rec.fileFormat,
                                fileSizeLabel: rec.fileSizeLabel,
                              },
                            ]);
                          }}
                        />
                      </div>
                      {(draft.attachments || []).length > 0 && (
                        <div style={{ display: 'grid', gap: 6 }}>
                          {(draft.attachments || []).map(att => (
                            <div
                              key={att.id}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 8,
                                padding: '6px 10px',
                                borderRadius: 9,
                                border: '1px solid rgba(148, 163, 184, 0.25)',
                                fontSize: 12,
                              }}
                            >
                              <a
                                href={att.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{ fontWeight: 600, color: '#7c3aed', textDecoration: 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                              >
                                {att.name} {att.fileFormat ? `(${att.fileFormat})` : ''}
                              </a>
                              <button
                                type="button"
                                className="bk-button danger"
                                style={{ padding: '3px 8px', fontSize: 11 }}
                                onClick={() =>
                                  field(
                                    'attachments',
                                    (draft.attachments || []).filter(x => x.id !== att.id),
                                  )
                                }
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </section>
                </UnifiedSubRow>

                <UnifiedSubRow
                  id="location"
                  icon={<MapPin size={15} />}
                  title={translateText('Location')}
                  pills={[locationPill]}
                  expanded={openPageSubs.location}
                  toggle={() => togglePageSub('location')}
                >
                  <section className="bk-card bk-form bk-section-form">
                    <h3>{translateText('Meeting locations')}</h3>
                    <p>{translateText('Add the places or providers your invitees can choose from.')}</p>
                    {localizeNode(
                      draft.locations.map((l, index) => (
                        <div className="bk-question" key={l.id}>
                          <div className="bk-form-grid">
                            <label>
                              {translateText('Location type')}
                              <BookingSelect
                                aria-label={translateText('Location type')}
                                value={l.type}
                                onChange={e => {
                                  const type = e.target.value as LocationType;
                                  locations(
                                    draft.locations.map(v =>
                                      v.id === l.id
                                        ? { ...v, type, label: LOCATION_TYPES[type], customLabel: '' }
                                        : v
                                    )
                                  );
                                }}
                              >
                                {localizeNode(
                                  Object.entries(LOCATION_TYPES).map(([key, label]) => (
                                    <option value={key} key={key}>
                                      {localizeNode(label)}
                                    </option>
                                  ))
                                )}
                              </BookingSelect>
                            </label>
                            <label>
                              {translateText('Invitee-facing label')}
                              <input
                                value={l.label}
                                onChange={e =>
                                  locations(
                                    draft.locations.map(v =>
                                      v.id === l.id
                                        ? { ...v, label: e.target.value, customLabel: e.target.value }
                                        : v
                                    )
                                  )
                                }
                              />
                            </label>
                          </div>
                          {localizeNode(
                            ['in-person', 'custom', 'phone'].includes(l.type) && (
                              <label>
                                {localizeNode(
                                  l.type === 'phone'
                                    ? 'Host phone number'
                                    : 'Address or meeting details'
                                )}
                                <input
                                  value={l.address}
                                  onChange={e =>
                                    locations(
                                      draft.locations.map(v =>
                                        v.id === l.id ? { ...v, address: e.target.value } : v
                                      )
                                    )
                                  }
                                />
                              </label>
                            )
                          )}
                          <div className="bk-question-footer">
                            <span className="bk-muted">
                              {translateText('Location ')}
                              {localizeNode(index + 1)}
                              {localizeNode(
                                ['zoom', 'meet', 'teams'].includes(l.type)
                                  ? ' · Provider connection required'
                                  : ''
                              )}
                            </span>
                            <button
                              type="button"
                              className="bk-button danger"
                              disabled={draft.locations.length === 1}
                              onClick={() => locations(draft.locations.filter(v => v.id !== l.id))}
                            >
                              <Trash2 size={13} />
                              {translateText('Remove')}
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                    <button
                      type="button"
                      className="bk-button"
                      onClick={() =>
                        locations([
                          ...draft.locations,
                          {
                            id: uid(),
                            type: 'custom',
                            label: 'Custom location ' + (draft.locations.length + 1),
                            customLabel: '',
                            address: '',
                            linked: false,
                          },
                        ])
                      }
                    >
                      <Plus size={14} />
                      {translateText('Add location')}
                    </button>
                  </section>
                </UnifiedSubRow>

                <UnifiedSubRow
                  id="duration"
                  icon={<Clock3 size={15} />}
                  title={translateText('Appointment types')}
                  pills={[durationPill, pricePill]}
                  expanded={openPageSubs.duration}
                  toggle={() => togglePageSub('duration')}
                >
                  <div className="bk-builder-grid">
                    <EditorDurations page={draft} change={patch} />
                    <section className="bk-card bk-form">
                      <h3>{translateText('Price settings')}</h3>
                      <Toggle
                        label="This meeting is free"
                        checked={draft.free}
                        change={v => field('free', v)}
                      />
                      {localizeNode(
                        !draft.free && (
                          <>
                            <NumberInput
                              label="Price"
                              step={0.01}
                              value={draft.price}
                              change={v => field('price', v)}
                            />
                            <div className="bk-form-grid">
                              <label>
                                {translateText('Currency')}
                                <BookingSelect
                                  aria-label={translateText('Currency')}
                                  value={draft.currency}
                                  onChange={e => field('currency', e.target.value)}
                                >
                                  {localizeNode(
                                    ['USD', 'EUR', 'GBP', 'EGP', 'SAR', 'AED'].map(c => (
                                      <option key={c} value={c}>
                                        {localizeNode(c)}
                                      </option>
                                    ))
                                  )}
                                </BookingSelect>
                              </label>
                              <label>
                                {translateText('Price type')}
                                <BookingSelect
                                  aria-label={translateText('Price type')}
                                  value={draft.priceType}
                                  onChange={e =>
                                    field('priceType', e.target.value as BookingPage['priceType'])
                                  }
                                >
                                  <option value="fixed">{translateText('Fixed')}</option>
                                  <option value="hourly">{translateText('Hourly')}</option>
                                  <option value="per_attendee">{translateText('Per attendee')}</option>
                                </BookingSelect>
                              </label>
                            </div>
                            <p className="bk-tip">
                              {translateText(
                                'Paid bookings are recorded as pending payment. Checkout requires a connected payment provider.'
                              )}
                            </p>
                          </>
                        )
                      )}
                    </section>
                  </div>
                </UnifiedSubRow>

                <UnifiedSubRow
                  id="group"
                  icon={<Users size={15} />}
                  title={translateText('Group / class')}
                  pills={
                    draft.requireApproval
                      ? [
                          groupPill,
                          t4(uiLang, { en: 'Approval', ar: 'بموافقة', nl: 'Goedkeuring', de: 'Genehmigung' }),
                        ]
                      : [groupPill]
                  }
                  expanded={openPageSubs.group}
                  toggle={() => togglePageSub('group')}
                >
                  <section className="bk-card bk-form bk-section-form">
                    <h3>{translateText('Group / class')}</h3>
                    <NumberInput
                      label="How many people can book the same time?"
                      value={draft.groupCapacity}
                      min={1}
                      max={1000}
                      change={v => field('groupCapacity', v)}
                    />
                    <NumberInput
                      label="Daily booking limit"
                      value={draft.dailyLimit}
                      min={1}
                      change={v => field('dailyLimit', v)}
                    />
                    <Toggle
                      label="Show remaining spots"
                      checked={draft.displaySpotsLeft}
                      change={v => field('displaySpotsLeft', v)}
                    />
                    <Toggle
                      label="Require approval before confirming"
                      checked={draft.requireApproval}
                      change={v => field('requireApproval', v)}
                    />
                  </section>
                </UnifiedSubRow>
              </div>
            </ConfiguratorSection>

            <ConfiguratorSection
              name="Availability"
              summary={sectionSummary['Availability']}
              subtitle={sectionSubtitle['Availability']}
              expanded={openSections['Availability']}
              toggle={() => toggleSection('Availability')}
            >
              <EditorAvailability page={draft} change={patch} />
            </ConfiguratorSection>

            <ConfiguratorSection
              name="Booking form"
              summary={sectionSummary['Booking form']}
              subtitle={sectionSubtitle['Booking form']}
              expanded={openSections['Booking form']}
              toggle={() => toggleSection('Booking form')}
            >
              <EditorBookingForm page={draft} change={patch} />
            </ConfiguratorSection>

            <ConfiguratorSection
              name="Automation"
              summary={sectionSummary['Automation']}
              subtitle={sectionSubtitle['Automation']}
              expanded={openSections['Automation']}
              toggle={() => toggleSection('Automation')}
            >
              <EditorAutomation page={draft} change={patch} />
            </ConfiguratorSection>

            <ConfiguratorSection
              name="Notifications"
              summary={sectionSummary['Notifications']}
              subtitle={sectionSubtitle['Notifications']}
              expanded={openSections['Notifications']}
              toggle={() => toggleSection('Notifications')}
            >
              <EditorNotifications page={draft} change={patch} />
            </ConfiguratorSection>

            <ConfiguratorSection
              name="After booking"
              summary={sectionSummary['After booking']}
              subtitle={sectionSubtitle['After booking']}
              expanded={openSections['After booking']}
              toggle={() => toggleSection('After booking')}
            >
              <div className="bk-builder-grid">
                <section className="bk-card bk-form">
                  <h3>{translateText('After-booking action')}</h3>
                  <label>
                    {translateText('After-booking action')}
                    <BookingSelect
                      aria-label={translateText('After-booking action')}
                      value={draft.templateSettings.postBookingMode}
                      onChange={e =>
                        templates({
                          postBookingMode: e.target
                            .value as BookingPage['templateSettings']['postBookingMode'],
                        })
                      }
                    >
                      <option value="standard">{translateText('Standard confirmation page')}</option>
                      <option value="template">{translateText('Custom confirmation template')}</option>
                      <option value="custom_url">{translateText('Redirect to external URL')}</option>
                    </BookingSelect>
                  </label>
                  {localizeNode(
                    draft.templateSettings.postBookingMode === 'custom_url' && (
                      <label>
                        {translateText('Redirect URL')}
                        <input
                          type="url"
                          placeholder={translateText('https://your-site.com/thank-you')}
                          value={
                            draft.templateSettings.redirectUrl || draft.afterBooking.redirectUrl
                          }
                          onChange={e => {
                            templates({ redirectUrl: e.target.value });
                            after({ redirectUrl: e.target.value });
                          }}
                        />
                      </label>
                    )
                  )}
                  {localizeNode(
                    draft.templateSettings.postBookingMode === 'template' && (
                      <label>
                        {translateText('Confirmation template ID')}
                        <input
                          value={draft.templateSettings.thankYouTemplateId}
                          onChange={e => templates({ thankYouTemplateId: e.target.value })}
                        />
                      </label>
                    )
                  )}
                  <label>
                    <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                      <span>{translateText('Confirmation message')}</span>
                      <KnowledgeResourcePickerButton
                        onSelect={(_res, plain) =>
                          after({
                            confirmationBody: draft.afterBooking.confirmationBody
                              ? `${draft.afterBooking.confirmationBody}\n\n${plain}`
                              : plain,
                          })
                        }
                      />
                    </span>
                    <textarea
                      rows={4}
                      value={draft.afterBooking.confirmationBody}
                      onChange={e => after({ confirmationBody: e.target.value })}
                    />
                  </label>
                  <Toggle
                    label="Allow self-cancel / reschedule"
                    checked={draft.afterBooking.allowCancelReschedule}
                    change={v => after({ allowCancelReschedule: v })}
                  />
                  {draft.afterBooking.allowCancelReschedule && (
                    <label>
                      <span>{translateText('Cancellation policy')}</span>
                      <textarea
                        rows={3}
                        value={draft.afterBooking.cancellationPolicy || ''}
                        placeholder={translateText('Example: Please cancel or reschedule at least 24 hours before your appointment.')}
                        onChange={e => after({ cancellationPolicy: e.target.value })}
                      />
                    </label>
                  )}
                  <Toggle
                    label="Show Book another button"
                    checked={draft.afterBooking.scheduleAnother}
                    change={v => after({ scheduleAnother: v })}
                  />
                  <Toggle
                    label="Auto-fill returning visitor data"
                    checked={draft.afterBooking.prefill}
                    change={v => after({ prefill: v })}
                  />
                  <Toggle
                    label="Enable webhook"
                    checked={draft.afterBooking.webhookEnabled}
                    change={v => after({ webhookEnabled: v })}
                  />
                  {localizeNode(
                    draft.afterBooking.webhookEnabled && (
                      <label>
                        {translateText('Webhook URL')}
                        <input
                          type="url"
                          value={draft.afterBooking.webhookUrl}
                          onChange={e => after({ webhookUrl: e.target.value })}
                        />
                        <small>
                          {translateText(
                            'Saved for a connected booking service; this preview does not dispatch webhooks.'
                          )}
                        </small>
                      </label>
                    )
                  )}
                </section>
                <section className="bk-card bk-confirm-preview">
                  <span className="bk-success-orb">
                    <Check size={28} />
                  </span>
                  <h3>
                    {localizeNode(
                      draft.requireApproval ? 'Booking request received' : 'You’re booked!'
                    )}
                  </h3>
                  <p>{localizeNode(draft.afterBooking.confirmationBody)}</p>
                  <b>{draft.name || draft.titleOverride || translateText('Your meeting title')}</b>
                  {Boolean(
                    draft.name.trim() &&
                      draft.titleOverride.trim() &&
                      draft.titleOverride.trim() !== draft.name.trim(),
                  ) && <small className="bk-confirm-subtitle">{draft.titleOverride}</small>}
                  <small>
                    {localizeNode(draft.duration)}
                    {translateText(' minutes · ')}
                    {localizeNode(draft.locationOptions.join(' / '))}
                  </small>
                </section>
              </div>
            </ConfiguratorSection>
          </div>
        </CopySectionContext.Provider>
        <div className="bk-preview-column">
          <BookingLivePreview
            key={deferredDraft.duration}
            page={deferredDraft}
            viewUrl={previewPublicUrl}
            shareUrl={previewShareUrl}
          />
        </div>
      </div>
      <footer className="bk-editor-footer">
        <div className="bk-editor-bar-inner">
          <span className="bk-muted">
            {translateText('Your changes are saved when you create or update this page.')}
          </span>
          <button type="button" className="bk-button" onClick={close}>
            {translateText('Cancel')}
          </button>
          <button type="button" className="bk-button primary" disabled={uploading} onClick={submit}>
            <Check size={15} />
            {submitLabel}
          </button>
        </div>
      </footer>
    </main>
  );
}
