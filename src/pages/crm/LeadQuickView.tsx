import { localizeNode, translateText, useUILanguage } from '../../i18n/display';
import { useState, type ReactNode } from 'react';
import { useSelector } from 'react-redux';
import { Building2, Calendar, ExternalLink, Mail, Phone, Sparkles, UserRound } from 'lucide-react';
import { useCurrency } from '../../context/CurrencyContext';
import { safeDate } from '../../utils/safeDate';
import type { RootState } from '../../store';
import type { CanonicalLead } from '../../store/slices/crmSlice';
import { QuickDetails } from '../../components/ui/QuickDetails';
import { CRMRouting, type CRMRoute } from '../CRMRouting';
import { CRMAvatar, FacebookMark, SourceBadge, resolveLeadContactIdentity } from './CRMPrimitives';
import { displayStage, mainPipeline } from './model';

export function LeadQuickView({ lead, close, save, fullRecord, busy }: { lead: CanonicalLead; close: () => void; save: (changes: Partial<CanonicalLead>) => Promise<unknown>; fullRecord: () => void; busy: boolean }) {
  const language = useUILanguage();
  const { currency: activeCurrency, formatPrice } = useCurrency();
  const [note, setNote] = useState('');
  const [route, setRoute] = useState<CRMRoute>({ pipelineId: lead.pipelineId || 'main', stageId: lead.stage });
  const [saving, setSaving] = useState(false), [message, setMessage] = useState(''), [error, setError] = useState('');
  const pipelines = useSelector((s: RootState) => s.crm.pipelines);
  const activePipeline = pipelines.find(p => p.id === (lead.pipelineId || 'main') && !p.archived) || mainPipeline;
  const target = pipelines.find(p => p.id === (route.pipelineId || 'main') && !p.archived);
  const changed = (route.pipelineId || 'main') !== (lead.pipelineId || 'main') || route.stageId !== lead.stage;
  const fields = lead as CanonicalLead & { customFields?: Record<string, unknown>; customFieldLabels?: Record<string, string> };
  const identity = resolveLeadContactIdentity(lead);
  const stageMeta = activePipeline.stages.find(s => s.id === displayStage(lead, activePipeline)) || activePipeline.stages[0];

  const formatTimestamp = (raw?: string) => {
    if (!raw) return '—';
    const parsed = safeDate(raw);
    if (!parsed) return raw;
    const lower = (language || '').toLowerCase();
    if (lower.startsWith('nl')) {
      const pad = (n: number) => String(n).padStart(2, '0');
      return `${pad(parsed.getDate())}-${pad(parsed.getMonth() + 1)}-${parsed.getFullYear()} ${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;
    }
    const locale = lower.startsWith('de') ? 'de-DE' : lower.startsWith('ar') ? 'ar-EG' : 'en-US';
    return parsed.toLocaleString(locale, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: !lower.startsWith('de'),
    });
  };

  const persist = async (changes: Partial<CanonicalLead>, success: string) => {
    setSaving(true); setError(''); setMessage('');
    try { const result = await save(changes); if (!result) throw new Error(translateText('Changes could not be saved. Please try again.')); setMessage(translateText(success)); return true; }
    catch (err) { setError(err instanceof Error ? translateText(err.message) : translateText('Changes could not be saved. Please try again.')); return false; }
    finally { setSaving(false); }
  };

  const valueDisplay = formatPrice(lead.value || 0, (lead as { currency?: string }).currency || activeCurrency);
  const infoCards: Array<{ key: string; label: string; content: ReactNode; fullWidth?: boolean }> = [
    identity.realEmail
      ? {
          key: 'email',
          label: 'Email',
          fullWidth: identity.realEmail.length > 30,
          content: (
            <div className="qd-contact-stack">
              <a href={`mailto:${identity.realEmail}`} className="qd-email-link" dir="ltr" title={identity.realEmail}>
                <Mail size={13} className="qd-inline-icon" />
                <span className="qd-truncate-text">{identity.realEmail}</span>
              </a>
              {identity.isFacebook && (
                <span className="qd-fb-chip" title={identity.facebookHandle}>
                  <FacebookMark size={11} />
                  <span dir="ltr">{identity.facebookHandle}</span>
                </span>
              )}
            </div>
          ),
        }
      : identity.isFacebook
        ? {
            key: 'facebook',
            label: 'Facebook',
            content: (
              <span className="qd-fb-chip is-primary" title={identity.facebookHandle}>
                <FacebookMark size={12} />
                <span className="qd-truncate-text" dir="ltr">{identity.facebookHandle}</span>
              </span>
            ),
          }
        : {
            key: 'email',
            label: 'Email',
            content: <span className="detail-muted">—</span>,
          },
    {
      key: 'phone',
      label: 'Phone',
      content: lead.phone ? (
        <a href={`tel:${lead.phone.replace(/\s+/g, '')}`} className="qd-phone-link" dir="ltr" title={lead.phone}>
          <Phone size={13} className="qd-inline-icon" />
          <span>{lead.phone}</span>
        </a>
      ) : (
        <span className="detail-muted">—</span>
      ),
    },
    {
      key: 'company',
      label: 'Company',
      content: (
        <span className="qd-value-row" title={lead.company || undefined}>
          <Building2 size={13} className="qd-inline-icon" />
          <span className="qd-truncate-text">{lead.company || '—'}</span>
        </span>
      ),
    },
    {
      key: 'source',
      label: 'Source',
      content: (
        <span className="qd-source-wrap">
          <SourceBadge source={/^(checkout|service|services)$/i.test(String(lead.source || '')) ? 'Services' : lead.source} />
        </span>
      ),
    },
    ...(lead.bookingStatus && lead.bookingStatus !== 'Not Scheduled'
      ? [{
          key: 'booking',
          label: 'Booking status',
          content: <span className="qd-pill">{translateText(lead.bookingStatus === 'Pending' ? 'Pending Booking' : lead.bookingStatus)}</span>,
        }]
      : []),
    ...(lead.qualificationStatus
      ? [{
          key: 'qualification',
          label: 'Qualification',
          content: (
            <span className="qd-value-row">
              <Sparkles size={13} className="qd-inline-icon" />
              <span>{translateText(lead.qualificationStatus)}</span>
            </span>
          ),
        }]
      : []),
    ...(lead.interest
      ? [{
          key: 'purchased',
          label: 'Purchased',
          content: <span className="qd-truncate-text" title={lead.interest}>{lead.interest}</span>,
        }]
      : []),
    {
      key: 'owner',
      label: 'Owner',
      content: (
        <span className="qd-value-row" title={lead.owner || 'Unassigned'}>
          <UserRound size={13} className="qd-inline-icon" />
          <span className="qd-truncate-text">{translateText(lead.owner || 'Unassigned')}</span>
        </span>
      ),
    },
    {
      key: 'created',
      label: 'Created',
      content: (
        <span className="qd-value-row">
          <Calendar size={13} className="qd-inline-icon" />
          <span>{formatTimestamp(lead.createdAt)}</span>
        </span>
      ),
    },
  ];

  return (
    <QuickDetails title={lead.name || translateText('Lead details')} close={close}>
      <div className="qd-hero-card">
        <CRMAvatar lead={lead} />
        <div className="qd-hero-meta">
          <div className="qd-hero-badges">
            <SourceBadge source={lead.source} />
            <span
              className="qd-stage-badge"
              style={{
                color: stageMeta.color,
                backgroundColor: `${stageMeta.color}16`,
                borderColor: `${stageMeta.color}38`,
              }}
            >
              {localizeNode(stageMeta.label)}
            </span>
          </div>
          <span className="qd-hero-sub">{activePipeline.name}</span>
        </div>
        <div className="qd-hero-value">
          <small>{translateText('Value')}</small>
          <strong dir="ltr">{valueDisplay}</strong>
        </div>
      </div>

      <section>
        <h3>{translateText('Contact info')}</h3>
        <dl className="qd-info-grid">
          {infoCards.map((item) => (
            <div key={item.key} className={`qd-info-cell${item.fullWidth ? ' is-wide' : ''}`}>
              <dt>{translateText(item.label)}</dt>
              <dd>{item.content}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="qd-routing-section">
        <h3>{translateText('Pipeline routing')}</h3>
        <p className="detail-muted">{translateText('Transfer this lead to an active pipeline and choose its destination stage.')}</p>
        <div className="qd-routing-box">
          <CRMRouting disabled={busy || saving} value={route} onChange={next => { setRoute(next); setMessage(''); setError(''); }} />
          <button
            type="button"
            className="detail-primary qd-routing-save"
            disabled={busy || saving || !changed || !target?.stages.some(s => s.id === route.stageId)}
            onClick={() => void persist({ pipelineId: target!.id, stage: route.stageId as CanonicalLead['stage'], lifecycleStage: route.stageId as CanonicalLead['stage'] }, 'Pipeline routing saved.')}
          >
            {saving ? translateText('Saving…') : translateText('Save pipeline routing')}
          </button>
        </div>
      </section>

      {error && <p className="qd-feedback is-error" role="alert">{error}</p>}
      {message && <p className="qd-feedback is-ok" role="status">{message}</p>}

      <section>
        <h3>{translateText('Custom fields')}</h3>
        {Object.keys(fields.customFields ?? {}).length ? (
          <dl className="qd-info-grid">
            {Object.entries(fields.customFields ?? {}).map(([key, value]) => (
              <div key={key} className="qd-info-cell">
                <dt>{fields.customFieldLabels?.[key] || key}</dt>
                <dd className="qd-truncate-text" title={String(value)}>{String(value)}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="detail-muted">{translateText('No custom fields added.')}</p>
        )}
      </section>

      <section>
        <h3>{translateText('Notes')}</h3>
        {lead.notes?.length ? (
          <div className="qd-notes-list">
            {lead.notes.map((n, i) => <p key={i} className="qd-note-item">{n}</p>)}
          </div>
        ) : null}
        <form className="qd-note-form" onSubmit={async e => { e.preventDefault(); if (note.trim() && await persist({ notes: [...(lead.notes ?? []), note.trim()] }, 'Note added.')) setNote(''); }}>
          <textarea aria-label={translateText('New note')} placeholder={translateText('Write a quick note…')} value={note} onChange={e => setNote(e.target.value)} />
          <button disabled={busy || saving || !note.trim()} className="detail-primary">{translateText('Add note')}</button>
        </form>
      </section>

      <section>
        <h3>{translateText('Activity')}</h3>
        {lead.activities?.length ? (
          <div className="qd-activity-list">
            {lead.activities.map((a, i) => (
              <article key={a.id || i} className="qd-activity-item">
                <b>{localizeNode(a.title)}</b>
                <p>{localizeNode(a.detail)}</p>
                <small>{formatTimestamp(a.at)}</small>
              </article>
            ))}
          </div>
        ) : (
          <p className="detail-muted">{translateText('No activity yet.')}</p>
        )}
      </section>

      <button type="button" className="detail-primary qd-open-full" onClick={fullRecord}>
        <span>{translateText('Open full record')}</span>
        <ExternalLink size={15} />
      </button>
    </QuickDetails>
  );
}
