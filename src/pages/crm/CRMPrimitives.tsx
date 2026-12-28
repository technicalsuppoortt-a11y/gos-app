import { useCurrency } from '../../context/CurrencyContext';
import { useCRMBusy } from './useCRMActions';
import { useSelectPortal } from '../../components/ui/select-layer';
import { formatDisplayMessage, useUILanguage, translateText, localizeNode, uiDirection } from '../../i18n/display';
import { memo, useEffect, useRef, useState } from 'react';
import * as Select from '@radix-ui/react-select';
import { Link } from 'react-router-dom';
import { BadgeCheck, Clock3, Flame, Globe, Mail, MessageCircle, MoreHorizontal, MoreVertical, Phone, Sparkles, ChevronDown, Check, Calendar } from 'lucide-react';
import { InstagramLogo as Instagram, LinkedinLogo as Linkedin } from '@phosphor-icons/react';
import type { CanonicalLead } from '../../store/slices/crmSlice';
import type { LeadStage } from '../../types/business';
import { displayStage, type Pipeline } from './model';
import sarah from '../../assets/inbox/sarah.jpg';
import marcus from '../../assets/inbox/omar.jpg';
import priya from '../../assets/inbox/lina.jpg';
import david from '../../assets/inbox/ahmed.jpg';
import olivia from '../../assets/inbox/diana.jpg';
import ethan from '../../assets/inbox/karim.jpg';
import amara from '../../assets/inbox/nour.jpg';
import noah from '../../assets/inbox/youssef.jpg';

const demoPhotos: Record<string, string> = {
  'ld-101': sarah, 'ld-102': marcus, 'ld-103': priya, 'ld-104': david,
  'ld-105': olivia, 'ld-106': ethan, 'ld-107': amara, 'ld-108': noah,
};

export const CRMAvatar = memo(function CRMAvatar({ lead }: { lead: CanonicalLead }) {
  useUILanguage();
  const [failed, setFailed] = useState(false);
  const photo = lead.photoUrl || demoPhotos[lead.id];
  const avatarText = lead.avatar || (lead.name ? lead.name.split(/\s+/).filter(Boolean).slice(0, 2).map(s => s[0]).join('').toUpperCase() : 'L');
  return photo && !failed
    ? <img className="crm-person-avatar crm-person-photo w-8 h-8 rounded-full" loading="lazy" decoding="async" src={photo} alt={translateText("")} onError={() => setFailed(true)} />
    : <span className={`crm-person-avatar crm-person-${lead.color || 'lilac'}`}>{avatarText}</span>;
});

export function FacebookMark({ size = 11, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
      style={{ flexShrink: 0 }}
    >
      <path d="M22 12.06C22 6.504 17.523 2 12 2S2 6.504 2 12.06c0 5.022 3.657 9.184 8.438 9.94v-7.03H7.898v-2.91h2.54V9.845c0-2.522 1.492-3.915 3.777-3.915 1.094 0 2.238.197 2.238.197v2.476h-1.26c-1.243 0-1.63.776-1.63 1.572v1.885h2.773l-.443 2.91h-2.33V22C18.343 21.244 22 17.082 22 12.06Z" />
    </svg>
  );
}

export function isSyntheticLeadEmail(email?: string | null): boolean {
  const raw = String(email || '').trim();
  if (!raw) return true;
  return /\.(?:gos\.)?invalid$/i.test(raw) || /^inbox\.(?:messenger|facebook|instagram|whatsapp)\./i.test(raw);
}

export function isFacebookLeadSource(source?: string | null, email?: string | null): boolean {
  return /facebook|messenger/i.test(String(source || '')) || /^inbox\.(?:messenger|facebook)\./i.test(String(email || '').trim());
}

export function resolveFacebookHandle(lead: Partial<CanonicalLead> & Record<string, any>): string {
  const custom = lead.customFields && typeof lead.customFields === 'object' ? lead.customFields : {};
  const explicit = [
    lead.facebookHandle,
    lead.socialHandle,
    lead.handle,
    lead.username,
    custom.facebookHandle,
    custom.socialHandle,
    custom.handle,
    custom.username,
  ].find((v) => typeof v === 'string' && v.trim());
  if (typeof explicit === 'string' && explicit.trim()) {
    const clean = explicit.trim().replace(/^@+/, '');
    return `@${clean}`;
  }
  const cleanName = String(lead.name || '').trim();
  if (cleanName && !/^(customer|visitor|lead|unnamed contact|facebook user|messenger user)$/i.test(cleanName)) {
    const slug = cleanName
      .toLowerCase()
      .replace(/[^\p{L}\p{N}._-]+/gu, '.')
      .replace(/\.{2,}/g, '.')
      .replace(/^\.|\.$/g, '');
    if (slug) return `@${slug}`;
  }
  const rawEmail = String(lead.email || '').trim();
  const threadMatch = rawEmail.match(/^inbox\.(?:messenger|facebook)\.([a-z0-9]+)/i);
  if (threadMatch?.[1]) {
    return `fb.me/${threadMatch[1].slice(0, 8)}`;
  }
  return 'Facebook Messenger';
}

export function resolveLeadContactIdentity(lead: Partial<CanonicalLead> & Record<string, any>): {
  isFacebook: boolean;
  realEmail: string;
  facebookHandle: string;
} {
  const rawEmail = String(lead.email || '').trim();
  const synthetic = isSyntheticLeadEmail(rawEmail);
  const isFacebook = isFacebookLeadSource(lead.source, rawEmail);
  return {
    isFacebook,
    realEmail: synthetic ? '' : rawEmail,
    facebookHandle: isFacebook ? resolveFacebookHandle(lead) : '',
  };
}

export const SourceBadge = memo(function SourceBadge({ source }: { source?: string }) {
  useUILanguage();
  const safeSource = source || 'Website';
  const normalized = safeSource.toLowerCase();
  const channel = normalized.includes('instagram') ? { tone: 'instagram', label: 'Instagram', icon: Instagram }
    : normalized.includes('whatsapp') ? { tone: 'whatsapp', label: 'WhatsApp', icon: MessageCircle }
    : normalized.includes('facebook') || normalized.includes('messenger') ? { tone: 'facebook', label: 'Facebook', icon: FacebookMark }
    : normalized.includes('website chat') || normalized.includes('webchat') ? { tone: 'whatsapp', label: 'Website Chat', icon: MessageCircle }
    : normalized.includes('booking') || normalized.includes('calendar') ? { tone: 'website', label: 'Booking', icon: Calendar }
    : normalized.includes('copilot') || normalized.includes('ai agent') ? { tone: 'website', label: 'AI Agent', icon: Sparkles }
    : normalized.includes('email') ? { tone: 'email', label: 'Email', icon: Mail }
    : normalized.includes('linkedin') ? { tone: 'linkedin', label: 'LinkedIn', icon: Linkedin }
    : normalized.includes('call') ? { tone: 'call', label: 'Call', icon: Phone }
    : normalized.includes('referral') ? { tone: 'referral', label: 'Referral', icon: BadgeCheck }
    : { tone: 'website', label: /^(checkout|service|services)$/i.test(safeSource) ? 'Services' : /^forms?$/i.test(safeSource) ? 'Forms' : /website|funnel|landing/i.test(safeSource) ? 'Website' : safeSource, icon: Globe };
  return <span className={`crm-source crm-source-${channel.tone}`} title={translateText(channel.label)}><span className="crm-source-symbol"><channel.icon size={10} strokeWidth={2}/></span><span className="crm-source-label truncate">{localizeNode(channel.label)}</span></span>;
});

export const TagBadge = memo(function TagBadge({ tag, title }: { tag: string; title?: string }) {
  useUILanguage();
  const text = tag.toLowerCase();
  const isPendingBooking = /pending.?booking/.test(text);
  const tone = /high.?intent|qualified|priority/.test(text) && !text.includes('unqualified') ? 'green'
    : isPendingBooking ? 'orange'
    : /interested|warm/.test(text) ? 'orange'
    : /hot|unqualified/.test(text) ? 'red'
    : /coaching|consultation|course|digital product|service/.test(text) ? 'purple' : 'neutral';
  return <span className={`crm-tag crm-tag-${tone}`} title={title || tag}>{localizeNode(tone === 'green' && <BadgeCheck size={9}/>)} {localizeNode(isPendingBooking ? <Calendar size={9}/> : tone === 'orange' && <Phone size={9}/>)} {localizeNode(tone === 'red' && <Flame size={9}/>)} <span className="crm-tag-text" dir="auto">{tag}</span></span>;
});

function followUp(lead: CanonicalLead): { label: string; tone: string } {
  if (!lead.nextFollowUp && !lead.nextFollowUpAt) return { label: 'No follow-up', tone: 'none' };
  if (/completed/i.test(lead.nextFollowUp ?? '')) return { label: 'Follow-up completed', tone: 'scheduled' };
  if (/tomorrow/i.test(lead.nextFollowUp ?? '')) return { label: 'Follow up tomorrow', tone: 'tomorrow' };
  if (/today/i.test(lead.nextFollowUp ?? '')) return { label: 'Follow up today', tone: 'today' };
  if (lead.nextFollowUpAt) {
    const due = new Date(lead.nextFollowUpAt), now = new Date(), tomorrow = new Date();
    tomorrow.setDate(now.getDate() + 1);
    if (due.toDateString() === now.toDateString()) return { label: 'Follow up today', tone: 'today' };
    if (due.toDateString() === tomorrow.toDateString()) return { label: 'Follow up tomorrow', tone: 'tomorrow' };
    if (due < now) return { label: 'Follow-up overdue', tone: 'today' };
  }
  return { label: 'Follow-up scheduled', tone: 'scheduled' };
}

export function compactActivity(activity?: string) {
  if (!activity) return 'Recently';
  const raw = String(activity).trim();
  const parsed = /^\d{4}-\d{2}-\d{2}T/.test(raw) ? Date.parse(raw) : Number.NaN;
  if (!Number.isNaN(parsed)) {
    const diffMins = Math.max(0, Math.floor((Date.now() - parsed) / 60000));
    if (diffMins < 2) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays < 7) return `${diffDays}d ago`;
    return new Date(parsed).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
  return raw.replace(/(\d+)\s*min(?:ute)?s? ago/i, '$1m ago')
    .replace(/(\d+)\s*hours? ago/i, '$1h ago')
    .replace(/(\d+)\s*days? ago/i, '$1d ago')
    .replace('Yesterday', '1d ago');
}

export function OptionsMenu({ label, actions }: { label: string; actions: { label: string; onSelect: () => void }[] }) {
  useUILanguage();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); ref.current?.querySelector('button')?.focus(); } };
    document.addEventListener('pointerdown', outside); document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open]);
  return <div className="crm-options" ref={ref}><button className="crm-options-trigger" aria-label={translateText(label)} aria-expanded={open} onClick={() => setOpen(!open)}><MoreHorizontal size={16}/></button>{localizeNode(open && <div className="crm-options-popup" aria-label={translateText(label)}>{localizeNode(actions.map(action => <button key={action.label} onClick={() => { setOpen(false); action.onSelect(); }}>{localizeNode(action.label)}</button>))}</div>)}</div>;
}

export const LeadCard = memo(function LeadCard({ lead, pipeline, base, dragging, readOnly = false, onDragStart, onDragEnd, onMove, onOpen }: {
  onOpen?: (id: string) => void; lead: CanonicalLead; pipeline: Pipeline; base: string; dragging: boolean; readOnly?: boolean;
  onDragStart: (id: string) => void; onDragEnd: () => void; onMove: (id: string, stage: LeadStage) => void;
}) {
  useUILanguage();
  const { formatPrice } = useCurrency(); const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const status = followUp(lead);
  const formattedPrice = formatPrice(lead.value || 0, (lead as { currency?: string }).currency || 'EUR');
  const leadName = lead.name || translateText('Unnamed contact');
  const companyName = lead.company || translateText('Independent contact');
  const allTags = ((lead.bookingStatus === 'Pending Booking' || lead.bookingStatus === 'Pending') && !(lead.tags || []).some(t => /pending.?booking/i.test(t)))
    ? ['Pending Booking', ...(lead.tags || [])]
    : (lead.tags || []);
  const visibleTags = allTags.slice(0, 2);
  const hiddenTags = allTags.slice(2);
  useEffect(() => {
    if (!menuOpen) return;
    const dismiss = (e: PointerEvent) => { if (!(e.target instanceof Element && e.target.closest('.crm-select-content')) && !menuRef.current?.contains(e.target as Node)) setMenuOpen(false); };
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') { setMenuOpen(false); menuRef.current?.querySelector('button')?.focus(); } };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', dismiss); document.removeEventListener('keydown', escape); };
  }, [menuOpen]);
  return <article className={`crm-lead-card${dragging ? ' crm-is-dragging' : ''}${menuOpen ? ' has-menu-open' : ''}`} draggable={!readOnly && !menuOpen}
    onDragStart={e => {
      if (readOnly) { e.preventDefault(); return; }
      e.dataTransfer.setData('text/plain', lead.id);
      e.dataTransfer.effectAllowed = 'move';
      onDragStart(lead.id);
    }} onDragEnd={onDragEnd}>
    <button className="crm-card-link" type="button" onClick={() => onOpen?.(lead.id)} aria-label={formatDisplayMessage('Quick details for {{0}}', lead.name || translateText('contact'))}/>
    <div className="crm-card-content">
      <div className="crm-card-person">
        <CRMAvatar lead={lead}/>
        <div className="min-w-0">
          <b className="truncate" dir="auto" title={leadName}>{leadName}</b>
          <small className="truncate" dir="auto" title={companyName}>{companyName}</small>
          <SourceBadge source={lead.source}/>
        </div>
      </div>
      {allTags.length > 0 && (
        <div className="crm-card-tags">
          {localizeNode(visibleTags.map(tag => <TagBadge key={tag} tag={tag}/>))}
          {hiddenTags.length > 0 && (
            <span className="crm-tag crm-tag-more" title={hiddenTags.join(', ')}>+{hiddenTags.length}</span>
          )}
        </div>
      )}
      <div className="crm-card-bottom">
        <strong dir="ltr" className="tabular-nums crm-card-value" title={formattedPrice}>{formattedPrice}</strong>
      </div>
      <div className="crm-card-footer">
        <span className="crm-card-followup-wrap" title={translateText(lead.nextFollowUp || status.label)}>
          {localizeNode(status.tone !== 'none' && <Sparkles className="crm-card-sparkle" size={11} aria-hidden="true"/>)}
          <span className={`crm-followup crm-followup-${status.tone}`}>
            {localizeNode(status.label)}
          </span>
        </span>
        <small className="crm-card-time tabular-nums" title={lead.lastActivity || undefined}>
          <Clock3 size={10} aria-hidden="true"/>
          <span>{localizeNode(compactActivity(lead.lastActivity))}</span>
        </small>
      </div>
    </div>
    <div className="crm-card-options" ref={menuRef}>
      <button className="crm-card-menu-button" type="button" aria-label={formatDisplayMessage('Options for {{0}}', lead.name || translateText('contact'))} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}><MoreVertical size={15}/></button>
      {localizeNode(menuOpen && <div className="crm-card-menu"><Link to={`${base}/contacts/${encodeURIComponent(lead.id)}`}>{translateText("Open contact")}</Link>{!readOnly && <label>{translateText("Move to stage")}<CustomSelect aria-label={formatDisplayMessage('Move {{0}} to stage', lead.name || translateText('contact'))} value={displayStage(lead, pipeline)} onChange={val => { onMove(lead.id, pipeline.stages.find(s => s.id === val)!.id); setMenuOpen(false); }} options={pipeline.stages.map(s => ({ value: s.id, label: <bdi>{s.label}</bdi> }))} /></label>}</div>)}
    </div>
  </article>;
});

export function CustomSelect({ value: propValue, onChange: propOnChange, defaultValue, options, placeholder, className = "", 'aria-label': ariaLabel, icon: Icon, name, disabled }: {
  value?: string;
  onChange?: (val: string) => void;
  defaultValue?: string;
  options: { value: string; label: React.ReactNode }[];
  placeholder?: string;
  className?: string;
  'aria-label'?: string;
  icon?: React.ElementType;
  name?: string;
  disabled?: boolean;
}) {
  useUILanguage();
  const busy = useCRMBusy();
  const [internalValue, setInternalValue] = useState(defaultValue ?? options[0]?.value ?? "");
  const value = propValue !== undefined ? propValue : internalValue;
  const portal = useSelectPortal();
  const onChange = propOnChange || setInternalValue;
  
  // Radix portals prevent menus from being clipped by the fixed CRM viewport.
  const encode = (v: string) => 'crm:' + v;
  return <div className={`crm-custom-select ${className}`}>
    {localizeNode(name && <input type="hidden" name={name} value={value}/>)}
    <Select.Root disabled={busy || disabled} dir={uiDirection()} value={encode(value)} onValueChange={v => onChange(v.slice(4))} onOpenChange={portal.onOpenChange}>
      <Select.Trigger ref={portal.trigger} className="crm-custom-select-trigger" aria-label={translateText(ariaLabel)} disabled={busy || disabled}>
        {localizeNode(Icon && <Icon size={14} className="crm-custom-select-icon"/>)}
        <Select.Value placeholder={translateText(placeholder || 'Select…')}/><Select.Icon asChild><ChevronDown size={14} className="crm-custom-select-chevron"/></Select.Icon>
      </Select.Trigger>
      <Select.Portal container={portal.container}><Select.Content className="crm-select-content" position="popper" sideOffset={6} collisionPadding={10}>
        <Select.ScrollUpButton className="crm-select-scroll"><ChevronDown size={14} style={{ transform: 'rotate(180deg)' }}/></Select.ScrollUpButton>
        <Select.Viewport>{localizeNode(options.map(opt => <Select.Item className="crm-select-item" key={opt.value} value={encode(opt.value)}><Select.ItemText>{localizeNode(opt.label)}</Select.ItemText><Select.ItemIndicator><Check size={14}/></Select.ItemIndicator></Select.Item>))}</Select.Viewport>
        <Select.ScrollDownButton className="crm-select-scroll"><ChevronDown size={14}/></Select.ScrollDownButton>
      </Select.Content></Select.Portal>
    </Select.Root>
  </div>;
}

export function CustomDatePicker({ value, onChange, placeholder = "Select date...", className = "", name, type = "date", 'aria-label': ariaLabel }: { 'aria-label'?: string, value: string, onChange: (v: string) => void, placeholder?: string, className?: string, name?: string, type?: "date" | "datetime-local" }) {
  useUILanguage();
  const busy = useCRMBusy();
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className={`crm-custom-select crm-custom-date ${className}`} style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
      <Calendar size={14} className="crm-custom-select-icon" style={{ position: 'absolute', insetInlineStart: 10, pointerEvents: 'none', zIndex: 1 }} />
      <input
        ref={ref}
        disabled={busy}
        aria-label={translateText(ariaLabel || placeholder)}
        placeholder={translateText(placeholder)}
        type={type}
        name={name}
        value={value}
        onChange={e => onChange(e.target.value)}
        className="crm-custom-select-trigger"
        style={{ paddingInlineStart: 32, paddingInlineEnd: 10, width: '100%', cursor: busy ? 'not-allowed' : 'pointer', colorScheme: 'auto' }}
      />
    </div>
  );
}
