import React from 'react'
import { Settings2, CheckCircle2, PlayCircle, Clock, Mail, MessageCircle, MessageSquareText, Plus, RefreshCw, Send, Target, Zap } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { useUILanguage, translateText as t } from '../../i18n/display'
import { api as flowApi } from '../flow-builder/api'
import { campaignsApi, type Campaign } from '../campaigns/api'
import type { Flow } from '../flow-builder/types'
import './automationHub.css'
import { WhatsAppLogo } from './SectionKit'
import { AutomationShowcase } from './AutomationShowcase'
import { AutomationLoading } from '../AutomationLoading'

/** Tabs of the Automation page the hub links to (AIFollowUp's Tab names). */
export type HubTarget = 'Flow Builder' | 'Automations' | 'Campaign' | 'Email' | 'SMS'

type FlowRow = Pick<Flow, 'id' | 'name' | 'status' | 'has_unpublished_changes' | 'updated_at'>

const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0)
const num = (value: number) => value.toLocaleString('en-US')

export function AutomationHub({ onOpen }: { onOpen: (target: HubTarget, action?: 'new') => void }) {
  useUILanguage()
  const [flows, setFlows] = React.useState<FlowRow[] | null>(null)
  const [campaigns, setCampaigns] = React.useState<Campaign[] | null>(null)
  const [error, setError] = React.useState('')
  const [params, setParams] = useSearchParams()
  const demo = params.get('showcase')
  const closeDemo = () => setParams(previous => { const next = new URLSearchParams(previous); next.delete('showcase'); return next }, { replace: true })

  const load = React.useCallback(() => {
    setError('')
    setFlows(null)
    setCampaigns(null)
    flowApi.list().then(setFlows).catch(() => { setFlows([]); setError(t('Some numbers could not be loaded.')) })
    campaignsApi.list().then(setCampaigns).catch(() => { setCampaigns([]); setError(t('Some numbers could not be loaded.')) })
  }, [])
  React.useEffect(load, [load])

  const live = flows?.filter(f => f.status === 'live').length ?? 0
  const totals = (campaigns ?? []).reduce((s, c) => ({
    sent: s.sent + c.stats.sent, delivered: s.delivered + c.stats.delivered, read: s.read + c.stats.read, replied: s.replied + c.stats.replied,
  }), { sent: 0, delivered: 0, read: 0, replied: 0 })
  const loading = flows === null || campaigns === null
  const show = (value: string) => (loading ? '…' : value)

  const series = [...(campaigns ?? [])].sort((a, b) => String(a.created_at ?? '').localeCompare(String(b.created_at ?? ''))).map(c => c.stats.sent).slice(-12)
  const peak = Math.max(1, ...series)
  const spark = series.length > 1 ? series.map((v, i) => `${(i / (series.length - 1)) * 300},${96 - (v / peak) * 86}`).join(' ') : ''

  const areas: { key: string; title: string; text: string; icon: React.ElementType; color: string; target?: HubTarget }[] = [
    { key: 'flows', title: 'Automation', text: 'Build automated flows across multiple channels.', icon: Zap, color: '#7C3AED', target: 'Flow Builder' },
    { key: 'follow', title: 'Follow-Up', text: 'Never miss a lead. Automate your follow-up.', icon: RefreshCw, color: '#7C3AED', target: 'Automations' },
    { key: 'wa', title: 'WhatsApp', text: 'Manage WhatsApp templates and messages.', icon: WhatsAppLogo, color: '#25D366', target: 'Campaign' },
    { key: 'email', title: 'Email Marketing', text: 'Send campaigns, newsletters and automations.', icon: Mail, color: '#2563EB', target: 'Email' },
    { key: 'sms', title: 'SMS', text: 'Send text messages and automated alerts.', icon: MessageSquareText, color: '#EA580C', target: 'SMS' },
  ]

  const kpis: { label: string; value: string; hint: string; icon: React.ElementType }[] = [
    { label: 'Total Messages', value: show(num(totals.sent)), hint: `${num(live)} ${t('active flows')}`, icon: Send },
    { label: 'Delivered', value: show(`${pct(totals.delivered, totals.sent)}%`), hint: `${t('Read rate')} ${pct(totals.read, totals.delivered)}%`, icon: CheckCircle2 },
    { label: 'Replies', value: show(num(totals.replied)), hint: `${pct(totals.replied, totals.delivered)}% ${t('reply rate')}`, icon: MessageCircle },
    { label: 'Conversions', value: '—', hint: t('Coming soon'), icon: Target },
  ]

  if (demo === 'flows' || demo === 'follow' || demo === 'wa') return <AutomationShowcase initial={demo} onBack={closeDemo} onOpen={(target, action) => { closeDemo(); onOpen(target, action) }} />

  return (
    <div className="ah-root">
      <header className="ah-head">
        <div className="ak-title">
          <span className="ak-title-ic" aria-hidden="true"><Zap size={34} strokeWidth={1.8} /></span>
          <div><h2>{t('Automation')}</h2><p>{t('Automate your marketing, follow-up, and communication in one place.')}</p></div>
        </div>
        <div className="ah-head-actions">
          <button type="button" className="ah-btn ah-btn-ghost" onClick={() => setParams(previous => { const next = new URLSearchParams(previous); next.set('showcase', 'flows'); next.delete('tab'); return next })}><PlayCircle size={16} aria-hidden="true" /><span>{t('Watch demo')}</span></button>
          <button type="button" className="ah-btn" onClick={() => onOpen('Flow Builder', 'new')}><Plus size={16} aria-hidden="true" /><span>{t('Create Automation')}</span></button>
        </div>
      </header>

      <section className="ah-areas" aria-label={t('Automation areas')}>
        {areas.map(a => a.target ? (
          <button key={a.key} type="button" className={`ah-card ah-area${a.key === 'flows' ? ' is-on' : ''}`} onClick={() => onOpen(a.target!)}>
            <span className="ah-ic" style={{ color: a.color }}>{a.key === 'wa' ? <WhatsAppLogo size={34} /> : <a.icon size={30} strokeWidth={1.8} aria-hidden="true" />}</span>
            <b>{t(a.title)}</b>
            <small>{t(a.text)}</small>
            <span className="ah-go" aria-hidden="true"><Settings2 size={16} /></span>
          </button>
        ) : (
          <div key={a.key} className="ah-card ah-area is-soon" aria-disabled="true">
            <span className="ah-ic" style={{ color: a.color }}><a.icon size={30} strokeWidth={1.8} aria-hidden="true" /></span>
            <b>{t(a.title)}</b>
            <small>{t(a.text)}</small>
            <span className="ah-soon">{t('Coming soon')}</span>
          </div>
        ))}
      </section>

      {error && <p className="ah-error" role="alert">{error} <button type="button" className="ah-link" onClick={load}>{t('Retry')}</button></p>}

      {loading ? <AutomationLoading variant="overview" label={t('Loading…')} /> : <section className="ah-kpis" aria-label={t('Key numbers')}>
        {kpis.map(k => (
          <div key={k.label} className="ah-card ah-kpi">
            <span className="ah-ic"><k.icon size={20} aria-hidden="true" /></span>
            <div>
              <span className="ah-muted">{t(k.label)}</span>
              <b>{k.value}</b>
              {k.hint && <small className="ah-muted">{k.hint}</small>}
            </div>
          </div>
        ))}
        <div className="ah-card ah-spark">
          {spark ? (
            <svg viewBox="0 0 300 100" preserveAspectRatio="none" role="img" aria-label={t('Messages sent per campaign')}>
              <defs><linearGradient id="ah-sg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#A78BFA" stopOpacity=".5" /><stop offset="1" stopColor="#A78BFA" stopOpacity="0" /></linearGradient></defs>
              <polygon points={`0,100 ${spark} 300,100`} fill="url(#ah-sg)" />
              <polyline points={spark} />
            </svg>
          ) : <small className="ah-muted">{t('Send campaigns to see the trend.')}</small>}
        </div>
      </section>}

      <p className="ah-foot ah-muted"><Clock size={13} aria-hidden="true" />{t('Conversions, Email and SMS are coming soon.')}</p>
    </div>
  )
}
