import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSelector } from 'react-redux'
import {
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Layers,
  Mail,
  MessageSquareText,
  PlayCircle,
  Plus,
  RefreshCw,
  Send,
  Settings2,
  Target,
  Zap,
} from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { useUILanguage, translateText as t } from '../../i18n/display'
import type { RootState } from '../../store'
import { cloudStorage } from '../../backend/workspace'
import { api as flowApi, readWarmFlows } from '../flow-builder/api'
import { listFlowDrafts } from '../flow-builder/drafts'
import { completionRate, useFlowStatistics, type FlowTotals } from '../flow-builder/useFlowStatistics'
import type { Flow } from '../flow-builder/types'
import { WORKFLOWS_KEY, type Workflow as SavedWorkflow } from '../follow-up-workflow'
import { WhatsAppLogo } from './SectionKit'
import { useWorkspaceAccess } from '../settings/useModuleAccess'
import './automationHub.css'

const AutomationShowcase = React.lazy(() =>
  import('./AutomationShowcase').then(module => ({ default: module.AutomationShowcase })),
)

/** Tabs of the Automation page the hub links to (AIFollowUp's Tab names). */
export type HubTarget = 'Flow Builder' | 'Automations' | 'Campaign' | 'Email' | 'SMS'

type ChannelKey = 'flows' | 'follow' | 'wa' | 'email' | 'sms'
type FlowRow = Pick<Flow, 'id' | 'name' | 'status' | 'has_unpublished_changes' | 'updated_at'>
type ChannelDef = {
  key: ChannelKey
  title: string
  text: string
  icon: React.ElementType
  color: string
  target: HubTarget
  soon?: boolean
}

const FLOWS_FRESH_SKIP_MS = 15_000
const lastFlowsLoadByScope = new Map<string, number>()

const CHANNEL_DEFS: ChannelDef[] = [
  { key: 'flows', title: 'Automation', text: 'Build automated flows across multiple channels.', icon: Zap, color: '#7C3AED', target: 'Flow Builder' },
  { key: 'follow', title: 'Follow-Up', text: 'Never miss a lead. Automate your follow-up.', icon: RefreshCw, color: '#7C3AED', target: 'Automations' },
  { key: 'wa', title: 'WhatsApp', text: 'Manage WhatsApp templates and messages.', icon: WhatsAppLogo, color: '#25D366', target: 'Campaign' },
  { key: 'email', title: 'Email Marketing', text: 'Send campaigns, newsletters and automations.', icon: Mail, color: '#2563EB', target: 'Email', soon: true },
  { key: 'sms', title: 'SMS', text: 'Send text messages and automated alerts.', icon: MessageSquareText, color: '#EA580C', target: 'SMS', soon: true },
]

const num = (value: number) => value.toLocaleString('en-US')

function readSavedWorkflows(): SavedWorkflow[] {
  try {
    if (typeof cloudStorage === 'undefined') return []
    const raw = cloudStorage.getItem(WORKFLOWS_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is SavedWorkflow =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as SavedWorkflow).id === 'string' &&
        typeof (item as SavedWorkflow).name === 'string' &&
        typeof (item as SavedWorkflow).active === 'boolean' &&
        Array.isArray((item as SavedWorkflow).sequenceSteps),
    )
  } catch {
    return []
  }
}

const ChannelRail = memo(function ChannelRail({
  selected,
  onSelect,
  onOpen,
}: {
  selected: ChannelKey
  onSelect: (key: ChannelKey) => void
  onOpen: (target: HubTarget) => void
}) {
  return (
    <section className="ah-areas" role="tablist" aria-label={t('Automation areas')}>
      {CHANNEL_DEFS.map(channel => {
        const isSelected = selected === channel.key
        const Icon = channel.icon
        return (
          <div
            key={channel.key}
            role="tab"
            tabIndex={0}
            aria-selected={isSelected}
            className={`ah-card ah-area${isSelected ? ' is-on' : ''}`}
            onClick={() => onSelect(channel.key)}
            onDoubleClick={() => onOpen(channel.target)}
            onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onSelect(channel.key)
              }
            }}
          >
            <span className="ah-ic" style={{ color: channel.color }} aria-hidden="true">
              {channel.key === 'wa' ? <WhatsAppLogo size={34} /> : <Icon size={30} strokeWidth={1.8} aria-hidden="true" />}
            </span>
            <b>{t(channel.title)}</b>
            <small>{t(channel.text)}</small>
            <button
              type="button"
              className="ah-go"
              aria-label={`${t('Open')} · ${t(channel.title)}`}
              title={`${t('Open')} · ${t(channel.title)}`}
              onClick={e => {
                e.stopPropagation()
                onOpen(channel.target)
              }}
            >
              <Settings2 size={16} aria-hidden="true" />
            </button>
          </div>
        )
      })}
    </section>
  )
})

const KpiStrip = memo(function KpiStrip({
  sentValue,
  rateValue,
  totalFlowsValue,
  liveCount,
  spark,
  loading,
  statsLoading,
  hasError,
}: {
  sentValue: string
  rateValue: string
  totalFlowsValue: string
  liveCount: number
  spark: string
  loading: boolean
  statsLoading: boolean
  hasError: boolean
}) {
  const items: { label: string; value: string; hint: string; icon: React.ElementType }[] = [
    { label: 'Messages Sent', value: sentValue, hint: `${num(liveCount)} ${t('active flows')}`, icon: Send },
    { label: 'Completion Rate', value: rateValue, hint: '', icon: CheckCircle2 },
    { label: 'Total Flows', value: totalFlowsValue, hint: '', icon: Layers },
    { label: 'Conversions', value: '—', hint: t('Coming soon'), icon: Target },
  ]
  return (
    <section className="ah-kpis" aria-label={t('Key numbers')}>
      {items.map(item => (
        <div key={item.label} className="ah-card ah-kpi">
          <span className="ah-ic" aria-hidden="true"><item.icon size={20} aria-hidden="true" /></span>
          <div>
            <span className="ah-muted">{t(item.label)}</span>
            <b className="tabular-nums">{item.value}</b>
            {item.hint && <small className="ah-muted tabular-nums">{item.hint}</small>}
          </div>
        </div>
      ))}
      <div className="ah-card ah-spark">
        {!loading && !statsLoading && !hasError && spark ? (
          <svg viewBox="0 0 300 100" preserveAspectRatio="none" role="img" aria-label={t('Messages Sent')}>
            <defs>
              <linearGradient id="ah-sg" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#A78BFA" stopOpacity=".5" />
                <stop offset="1" stopColor="#A78BFA" stopOpacity="0" />
              </linearGradient>
            </defs>
            <polygon points={`0,100 ${spark} 300,100`} fill="url(#ah-sg)" />
            <polyline points={spark} />
          </svg>
        ) : (
          <small className="ah-muted">
            {t(loading || statsLoading ? 'Loading…' : hasError ? 'Some numbers could not be loaded.' : 'Publish a flow to see its results here.')}
          </small>
        )}
      </div>
    </section>
  )
})

const FlowBreakdownPanel = memo(function FlowBreakdownPanel({
  flows,
  totals,
  totalSent,
  loading,
  statsLoading,
  error,
}: {
  flows: FlowRow[] | null
  totals: FlowTotals
  totalSent: number
  loading: boolean
  statsLoading: boolean
  error: boolean
}) {
  const ranked = useMemo(() => {
    return (flows ?? [])
      .map(flow => {
        const entry = totals[flow.id]
        const sent = entry?.sent ?? 0
        const completed = entry?.completed ?? 0
        return {
          id: flow.id,
          name: flow.name,
          sent,
          completed,
          rate: completionRate(completed, sent),
        }
      })
      .filter(row => row.sent > 0)
      .sort((a, b) => b.sent - a.sent)
      .slice(0, 6)
  }, [flows, totals])

  const peak = ranked.length > 0 ? Math.max(1, ranked[0].sent) : 1

  return (
    <aside className="ah-card ah-panel ah-cockpit-side" aria-label={t('Flow Performance')}>
      <div className="ah-panel-head">
        <h3>{t('Flow Performance')}</h3>
        {!loading && !statsLoading && !error && (
          <span className="ah-panel-meta tabular-nums">
            {num(totalSent)} {t('Messages Sent')}
          </span>
        )}
      </div>
      {loading || statsLoading ? (
        <div className="ah-skeleton-stack" aria-hidden="true">
          <div className="ah-skeleton-row" />
          <div className="ah-skeleton-row" />
          <div className="ah-skeleton-row" />
        </div>
      ) : error ? (
        <p className="ah-side-empty">{t('Some numbers could not be loaded.')}</p>
      ) : ranked.length === 0 ? (
        <div className="ah-side-empty-state">
          <span className="ah-side-empty-ic" aria-hidden="true"><Send size={18} /></span>
          <p>{t('No flow results yet.')}</p>
          <small>{t('Publish a flow to see its results here.')}</small>
        </div>
      ) : (
        <ul className="ah-breakdown-list">
          {ranked.map(row => (
            <li key={row.id} className="ah-breakdown-item">
              <div className="ah-breakdown-row">
                <b dir="auto" title={row.name}>{row.name}</b>
                <span className="tabular-nums">
                  {num(row.sent)} · {row.rate}%
                </span>
              </div>
              <div className="ah-breakdown-track" dir="ltr" role="presentation">
                <i style={{ width: `${Math.max(4, Math.round((row.sent / peak) * 100))}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </aside>
  )
})

export function AutomationHub({ onOpen }: { onOpen: (target: HubTarget, action?: 'new') => void }) {
  useUILanguage()
  const { isViewer, canWrite } = useWorkspaceAccess()
  const readOnly = isViewer || !canWrite('follow-up')
  const scopeKey = useSelector((s: RootState) => {
    const uid = s.auth.user?.id ?? ''
    const tenantId = s.auth.tenant?.id ?? ''
    return uid && tenantId ? `${uid}:${tenantId}` : ''
  })
  const [selectedChannel, setSelectedChannel] = useState<ChannelKey>('flows')
  const [flows, setFlows] = useState<FlowRow[] | null>(() => readWarmFlows(scopeKey))
  const [draftCount, setDraftCount] = useState(() => listFlowDrafts().filter(draft => !draft.flowId).length)
  const [error, setError] = useState('')
  const [params, setParams] = useSearchParams()
  const demo = params.get('showcase')
  const closeDemo = useCallback(
    () =>
      setParams(
        previous => {
          const next = new URLSearchParams(previous)
          next.delete('showcase')
          return next
        },
        { replace: true },
      ),
    [setParams],
  )
  const savedWorkflows = useMemo(() => readSavedWorkflows(), [])
  const loadedScopeRef = useRef('')

  const load = useCallback(
    (forceReset = false) => {
      let active = true
      setError('')
      const cached = readWarmFlows(scopeKey)
      if (forceReset && !cached) {
        setFlows(null)
      } else if (cached) {
        setFlows(prev => (loadedScopeRef.current !== scopeKey ? cached : (prev ?? cached)))
      }
      loadedScopeRef.current = scopeKey
      setDraftCount(listFlowDrafts().filter(draft => !draft.flowId).length)

      const lastLoaded = scopeKey ? (lastFlowsLoadByScope.get(scopeKey) ?? 0) : 0
      if (!forceReset && cached && Date.now() - lastLoaded < FLOWS_FRESH_SKIP_MS) {
        return () => { active = false }
      }

      flowApi
        .list()
        .then(rows => {
          if (!active) return
          if (scopeKey) lastFlowsLoadByScope.set(scopeKey, Date.now())
          setFlows(rows)
        })
        .catch(() => {
          if (!active) return
          setFlows(prev => prev ?? [])
          if (!cached) setError(t('Some numbers could not be loaded.'))
        })
      return () => { active = false }
    },
    [scopeKey],
  )
  useEffect(() => load(false), [load])

  const live = useMemo(() => flows?.filter(f => f.status === 'live').length ?? 0, [flows])
  const statistics = useFlowStatistics(flows)
  const loading = flows === null
  const totalFlowsCount = (flows?.length ?? 0) + draftCount
  const showStats = (value: string) => (error || statistics.error ? '—' : statistics.loading ? '…' : value)

  const recentFlows = useMemo(
    () =>
      [...(flows ?? [])]
        .sort((a, b) => String(b.updated_at ?? '').localeCompare(String(a.updated_at ?? '')))
        .slice(0, 8),
    [flows],
  )

  const series = useMemo(
    () =>
      [...(flows ?? [])]
        .sort((a, b) => String(a.updated_at ?? '').localeCompare(String(b.updated_at ?? '')))
        .map(flow => statistics.totals[flow.id]?.sent ?? 0)
        .slice(-12),
    [flows, statistics.totals],
  )
  const sparkPeak = Math.max(1, ...series)
  const spark = series.length > 1
    ? series.map((v, i) => `${(i / (series.length - 1)) * 300},${96 - (v / sparkPeak) * 86}`).join(' ')
    : ''

  const handleOpenShowcase = useCallback(() => {
    setParams(previous => {
      const next = new URLSearchParams(previous)
      next.set('showcase', 'flows')
      next.delete('tab')
      return next
    })
  }, [setParams])

  if (demo === 'flows' || demo === 'follow' || demo === 'wa') {
    return (
      <React.Suspense fallback={null}>
        <AutomationShowcase
          initial={demo}
          onBack={closeDemo}
          onOpen={(target, action) => {
            closeDemo()
            onOpen(target, action)
          }}
        />
      </React.Suspense>
    )
  }

  return (
    <div className="ah-root">
      <header className="ah-head">
        <div className="ak-title">
          <span className="ak-title-ic" aria-hidden="true"><Zap size={34} strokeWidth={1.8} /></span>
          <div>
            <h2>{t('Automation')}</h2>
            <p>{t('Automate your marketing, follow-up, and communication in one place.')}</p>
          </div>
        </div>
        <div className="ah-head-actions">
          <button type="button" className="ah-btn ah-btn-ghost" onClick={handleOpenShowcase}>
            <PlayCircle size={16} aria-hidden="true" />
            <span>{t('Watch demo')}</span>
          </button>
          {!readOnly && (
            <button type="button" className="ah-btn" onClick={() => onOpen('Flow Builder', 'new')}>
              <Plus size={16} aria-hidden="true" />
              <span>{t('Create Automation')}</span>
            </button>
          )}
        </div>
      </header>

      <ChannelRail
        selected={selectedChannel}
        onSelect={setSelectedChannel}
        onOpen={onOpen}
      />

      {(error || statistics.error) && (
        <p className="ah-error" role="alert">
          {error || t('Some numbers could not be loaded.')}{' '}
          <button type="button" className="ah-link" onClick={() => load(true)}>{t('Retry')}</button>
        </p>
      )}

      <KpiStrip
        sentValue={showStats(num(statistics.sent))}
        rateValue={showStats(`${statistics.rate}%`)}
        totalFlowsValue={loading ? '…' : error ? '—' : num(totalFlowsCount)}
        liveCount={live}
        spark={spark}
        loading={loading}
        statsLoading={statistics.loading}
        hasError={Boolean(error || statistics.error)}
      />

      <p className="ah-foot ah-muted">
        <Clock size={13} aria-hidden="true" />
        <span>{t('Conversions, Email and SMS are coming soon.')}</span>
      </p>

      <section className="ah-cockpit" aria-label={t('Automation areas')}>
        <div className="ah-card ah-panel ah-cockpit-main" role="tabpanel">
          {selectedChannel === 'flows' && (
            <>
              <div className="ah-panel-head">
                <div className="ah-panel-title">
                  <h3>{t('Automation Flows')}</h3>
                  <span className="ah-count-pill tabular-nums">{loading ? '…' : num(totalFlowsCount)}</span>
                </div>
                <div className="ah-panel-actions">
                  <button type="button" className="ah-link" onClick={() => onOpen('Flow Builder')}>
                    <Settings2 size={13} aria-hidden="true" />
                    <span>{t('Open')}</span>
                  </button>
                </div>
              </div>
              {loading ? (
                <div className="ah-skeleton-stack" aria-hidden="true">
                  <div className="ah-skeleton-row" />
                  <div className="ah-skeleton-row" />
                  <div className="ah-skeleton-row" />
                </div>
              ) : recentFlows.length === 0 ? (
                <div className="ah-empty">
                  <span className="ah-side-empty-ic" aria-hidden="true"><Zap size={18} /></span>
                  <b>{t('No automations yet')}</b>
                  <small>{t('Create automated workflows to engage, follow up and convert leads.')}</small>
                  <div className="ah-empty-actions">
                    {!readOnly && (
                      <button type="button" className="ah-btn" onClick={() => onOpen('Flow Builder', 'new')}>
                        <Plus size={14} aria-hidden="true" />
                        <span>{t('Create Flow')}</span>
                      </button>
                    )}
                    <button type="button" className="ah-btn ah-btn-ghost" onClick={handleOpenShowcase}>
                      <PlayCircle size={14} aria-hidden="true" />
                      <span>{t('Watch demo')}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <ul className="ah-list">
                  {recentFlows.map(flow => {
                    const stats = statistics.totals[flow.id]
                    const sent = stats?.sent ?? 0
                    const rate = completionRate(stats?.completed ?? 0, sent)
                    const isLive = flow.status === 'live'
                    return (
                      <li key={flow.id}>
                        <button type="button" className="ah-row" onClick={() => onOpen('Flow Builder')}>
                          <span className="ah-row-ic" aria-hidden="true"><Zap size={14} /></span>
                          <span className="ah-row-main">
                            <b dir="auto">{flow.name}</b>
                            <small className="ah-muted tabular-nums">
                              {sent > 0
                                ? `${num(sent)} ${t('Messages Sent')} · ${rate}%`
                                : flow.has_unpublished_changes
                                  ? t('Draft')
                                  : isLive
                                    ? t('Active')
                                    : t('Draft')}
                            </small>
                          </span>
                          <span className={`ah-pill ${isLive ? 'is-live' : 'is-draft'}`}>
                            {isLive ? t('Live') : t('Draft')}
                          </span>
                          <ArrowUpRight size={14} className="ah-row-arrow" aria-hidden="true" />
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </>
          )}

          {selectedChannel === 'follow' && (
            <>
              <div className="ah-panel-head">
                <div className="ah-panel-title">
                  <h3>{t('Follow-Up')}</h3>
                  <span className="ah-count-pill tabular-nums">{num(savedWorkflows.length)}</span>
                </div>
                <div className="ah-panel-actions">
                  <button type="button" className="ah-link" onClick={() => onOpen('Automations')}>
                    <Settings2 size={13} aria-hidden="true" />
                    <span>{t('Open')}</span>
                  </button>
                </div>
              </div>
              {savedWorkflows.length === 0 ? (
                <div className="ah-empty">
                  <span className="ah-side-empty-ic" aria-hidden="true"><RefreshCw size={18} /></span>
                  <b>{t('No follow-ups yet.')}</b>
                  <small>{t('Automate your lead and customer follow-up to get more responses and sales.')}</small>
                  <div className="ah-empty-actions">
                    <button type="button" className="ah-btn" onClick={() => onOpen('Automations')}>
                      <Plus size={14} aria-hidden="true" />
                      <span>{t('Create Follow-Up')}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <ul className="ah-list">
                  {savedWorkflows.slice(0, 8).map(wf => (
                    <li key={wf.id}>
                      <button type="button" className="ah-row" onClick={() => onOpen('Automations')}>
                        <span className="ah-row-ic" aria-hidden="true"><RefreshCw size={14} /></span>
                        <span className="ah-row-main">
                          <b dir="auto">{wf.name}</b>
                          <small className="ah-muted tabular-nums">
                            {num(wf.sequenceSteps.length)} {t('Total steps')}
                          </small>
                        </span>
                        <span className={`ah-pill ${wf.active ? 'is-live' : 'is-draft'}`}>
                          {wf.active ? t('Active') : t('Paused')}
                        </span>
                        <ArrowUpRight size={14} className="ah-row-arrow" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}

          {selectedChannel === 'wa' && (
            <>
              <div className="ah-panel-head">
                <div className="ah-panel-title">
                  <h3>{t('WhatsApp')}</h3>
                  <span className="ah-pill is-live">{t('Active')}</span>
                </div>
                <div className="ah-panel-actions">
                  <button type="button" className="ah-link" onClick={() => onOpen('Campaign')}>
                    <Settings2 size={13} aria-hidden="true" />
                    <span>{t('Open')}</span>
                  </button>
                </div>
              </div>
              <p className="ah-panel-desc">{t('Manage WhatsApp templates, send messages and automate conversations.')}</p>
              <div className="ah-quick-grid">
                <button type="button" className="ah-quick-card" onClick={() => onOpen('Campaign', readOnly ? undefined : 'new')}>
                  <span className="ah-kpi-ic" aria-hidden="true"><Send size={15} /></span>
                  <span>
                    <b>{t('Create Campaign')}</b>
                    <small>{t('Send campaigns with approved WhatsApp templates.')}</small>
                  </span>
                  <ArrowUpRight size={14} className="ah-row-arrow" aria-hidden="true" />
                </button>
                <button type="button" className="ah-quick-card" onClick={() => onOpen('Campaign')}>
                  <span className="ah-kpi-ic" aria-hidden="true"><WhatsAppLogo size={16} /></span>
                  <span>
                    <b>{t('Manage WhatsApp templates and messages.')}</b>
                    <small>{t('Send Message')}</small>
                  </span>
                  <ArrowUpRight size={14} className="ah-row-arrow" aria-hidden="true" />
                </button>
              </div>
            </>
          )}

          {(selectedChannel === 'email' || selectedChannel === 'sms') && (
            <>
              <div className="ah-panel-head">
                <div className="ah-panel-title">
                  <h3>{t(selectedChannel === 'email' ? 'Email Marketing' : 'SMS')}</h3>
                  <span className="ah-pill is-draft">{t('Coming soon')}</span>
                </div>
              </div>
              <div className="ah-empty">
                <span className="ah-side-empty-ic" aria-hidden="true">
                  {selectedChannel === 'email' ? <Mail size={18} /> : <MessageSquareText size={18} />}
                </span>
                <b>{t(selectedChannel === 'email' ? 'Email Marketing' : 'SMS')}</b>
                <small>
                  {t(
                    selectedChannel === 'email'
                      ? 'Email sending is coming soon. Numbers will appear here once it is connected.'
                      : 'SMS sending is coming soon. Numbers will appear here once it is connected.',
                  )}
                </small>
                <div className="ah-empty-actions">
                  <button
                    type="button"
                    className="ah-btn ah-btn-ghost"
                    onClick={() => onOpen(selectedChannel === 'email' ? 'Email' : 'SMS')}
                  >
                    <span>{t('Open')}</span>
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        <FlowBreakdownPanel
          flows={flows}
          totals={statistics.totals}
          totalSent={statistics.sent}
          loading={loading}
          statsLoading={statistics.loading}
          error={Boolean(error || statistics.error)}
        />
      </section>
    </div>
  )
}
