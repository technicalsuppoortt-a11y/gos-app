import React from 'react'
import { useSelector } from 'react-redux'
import { Settings2, CheckCircle2, PlayCircle, Clock, Mail, Layers, MessageSquareText, Plus, RefreshCw, Send, Target, Zap } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { useUILanguage, translateText as t } from '../../i18n/display'
import type { RootState } from '../../store'
import { api as flowApi, readWarmFlows } from '../flow-builder/api'
import { listFlowDrafts } from '../flow-builder/drafts'
import { useFlowStatistics } from '../flow-builder/useFlowStatistics'
import type { Flow } from '../flow-builder/types'
import './automationHub.css'
import { WhatsAppLogo } from './SectionKit'
import { AutomationShowcase } from './AutomationShowcase'
import { AutomationLoading } from '../AutomationLoading'
import { useWorkspaceAccess } from '../settings/useModuleAccess'

/** Tabs of the Automation page the hub links to (AIFollowUp's Tab names). */
export type HubTarget = 'Flow Builder' | 'Automations' | 'Campaign' | 'Email' | 'SMS'

type FlowRow = Pick<Flow, 'id' | 'name' | 'status' | 'has_unpublished_changes' | 'updated_at'>

const num = (value: number) => value.toLocaleString('en-US')

export function AutomationHub({ onOpen }: { onOpen: (target: HubTarget, action?: 'new') => void }) {
  useUILanguage()
  const { isViewer, canWrite } = useWorkspaceAccess()
  const readOnly = isViewer || !canWrite('follow-up')
  const scopeKey = useSelector((s: RootState) => {
    const uid = s.auth.user?.id ?? ''
    const tenantId = s.auth.tenant?.id ?? ''
    return uid && tenantId ? `${uid}:${tenantId}` : ''
  })
  const [flows, setFlows] = React.useState<FlowRow[] | null>(() => readWarmFlows(scopeKey))
  const [draftCount, setDraftCount] = React.useState(() => listFlowDrafts().filter(draft => !draft.flowId).length)
  const [error, setError] = React.useState('')
  const [params, setParams] = useSearchParams()
  const demo = params.get('showcase')
  const closeDemo = () => setParams(previous => { const next = new URLSearchParams(previous); next.delete('showcase'); return next }, { replace: true })

  const load = React.useCallback((forceReset = false) => {
    let active = true
    setError('')
    const cached = readWarmFlows(scopeKey)
    if (forceReset && !cached) {
      setFlows(null)
    } else if (cached) {
      setFlows(prev => prev ?? cached)
    }
    setDraftCount(listFlowDrafts().filter(draft => !draft.flowId).length)
    flowApi
      .list()
      .then(rows => {
        if (active) setFlows(rows)
      })
      .catch(() => {
        if (!active) return
        setFlows(prev => prev ?? [])
        if (!cached) setError(t('Some numbers could not be loaded.'))
      })
    return () => { active = false }
  }, [scopeKey])
  React.useEffect(() => load(false), [load])

  const live = flows?.filter(f => f.status === 'live').length ?? 0
  const statistics = useFlowStatistics(flows)
  const loading = flows === null
  const showStats = (value: string) => (error || statistics.error ? '—' : statistics.loading ? '…' : value)

  const series = React.useMemo(
    () =>
      [...(flows ?? [])]
        .sort((a, b) => String(a.updated_at ?? '').localeCompare(String(b.updated_at ?? '')))
        .map(flow => statistics.totals[flow.id]?.sent ?? 0)
        .slice(-12),
    [flows, statistics.totals],
  )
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
    { label: 'Messages Sent', value: showStats(num(statistics.sent)), hint: `${num(live)} ${t('active flows')}`, icon: Send },
    { label: 'Completion Rate', value: showStats(`${statistics.rate}%`), hint: '', icon: CheckCircle2 },
    { label: 'Total Flows', value: error ? '—' : num((flows?.length ?? 0) + draftCount), hint: '', icon: Layers },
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
          {!readOnly && <button type="button" className="ah-btn" onClick={() => onOpen('Flow Builder', 'new')}><Plus size={16} aria-hidden="true" /><span>{t('Create Automation')}</span></button>}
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

      {(error || statistics.error) && <p className="ah-error" role="alert">{error || t('Some numbers could not be loaded.')} <button type="button" className="ah-link" onClick={() => load(true)}>{t('Retry')}</button></p>}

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
          {!statistics.loading && !statistics.error && !error && spark ? (
            <svg viewBox="0 0 300 100" preserveAspectRatio="none" role="img" aria-label={t('Messages Sent')}>
              <defs><linearGradient id="ah-sg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#A78BFA" stopOpacity=".5" /><stop offset="1" stopColor="#A78BFA" stopOpacity="0" /></linearGradient></defs>
              <polygon points={`0,100 ${spark} 300,100`} fill="url(#ah-sg)" />
              <polyline points={spark} />
            </svg>
          ) : <small className="ah-muted">{t(statistics.loading ? 'Loading…' : error || statistics.error ? 'Some numbers could not be loaded.' : 'Publish a flow to see its results here.')}</small>}
        </div>
      </section>}

      <p className="ah-foot ah-muted"><Clock size={13} aria-hidden="true" />{t('Conversions, Email and SMS are coming soon.')}</p>
    </div>
  )
}
