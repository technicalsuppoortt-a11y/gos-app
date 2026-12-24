import React from 'react'
import { Archive, BarChart3, Bot, ChevronDown, ChevronRight, Copy, Filter, Image as ImageIcon, Layers, LayoutGrid, Megaphone, MoreHorizontal, MousePointer2, Pause, Pencil, Play, Plus, Search, Target, Trash2, Users, Wand2, X, FileText, type LucideIcon } from 'lucide-react'
import { translateText as t } from '../../i18n/display'
import { showToast } from '../../utils/toast'
import { adsApi, type Account, type Insights, type Draft, type Level, type StructureRow, type Structure } from './api'
import {
  BottomSheet, EmptyState, ErrorNote, KpiGrid, Modal, StatusPill, errorText, formatDate, formatDay, formatMoney, formatNumber, formatPercent, formatRoas, objectiveIcon, objectiveLabel, Thumb, useIsMobile, useThumbs,
  type PeriodState,
} from './shared'
import { ColumnsButton, useColumns, type ColumnInfo, type ColumnPreset } from './columns'
import { ManualWizard } from './Wizard'

const LEVELS: { value: Level; label: string; icon: LucideIcon }[] = [
  { value: 'campaign', label: 'Campaigns', icon: Layers },
  { value: 'adset', label: 'Ad sets', icon: LayoutGrid },
  { value: 'ad', label: 'Ads', icon: ImageIcon },
]
const STATUS_FILTERS = [
  { value: '', label: 'All statuses' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'PAUSED,CAMPAIGN_PAUSED,ADSET_PAUSED', label: 'Paused' },
  { value: 'ARCHIVED', label: 'Archived' },
  { value: 'IN_PROCESS,PENDING_REVIEW,WITH_ISSUES,DISAPPROVED', label: 'Needs attention' },
]
type CellContext = { account: Account; currency: string }
type TableColumn = ColumnInfo & {
  sort?: string
  /** Sorting by this key needs the API version that also sends the extra metrics. */
  newSort?: boolean
  start?: boolean
  cell: (row: StructureRow, c: CellContext) => React.ReactNode
}
const ratio = (a: number, b: number) => (b > 0 ? a / b : null)
const COLUMNS: TableColumn[] = [
  { key: 'status', label: 'Status', group: 'Setup', start: true, cell: r => <StatusPill status={r.effective_status ?? r.status} /> },
  { key: 'objective', label: 'Objective', group: 'Setup', start: true, cell: r => <ObjectiveCell value={r.objective ?? r.optimization_goal} /> },
  { key: 'budget', label: 'Budget', group: 'Setup', cell: (r, c) => budgetText(r, c.currency) },
  { key: 'ends', label: 'Ends', group: 'Setup', sort: 'ends_at', newSort: true, cell: (r, c) => formatDay(r.ends_at, c.account.timezone) },
  { key: 'attribution', label: 'Attribution setting', group: 'Setup', cell: r => attributionText(r.attribution_setting) },
  { key: 'spend', label: 'Spend', group: 'Performance', sort: 'spend', cell: (r, c) => formatMoney(r.metrics.spend, c.currency) },
  { key: 'results', label: 'Results', group: 'Performance', sort: 'results', cell: r => formatNumber(r.metrics.results) },
  { key: 'cpr', label: 'Cost per result', group: 'Performance', sort: 'cost_per_result', cell: (r, c) => formatMoney(r.metrics.cost_per_result, c.currency) },
  { key: 'roas', label: 'ROAS', group: 'Performance', sort: 'roas', cell: r => formatRoas(r.metrics.roas) },
  { key: 'impressions', label: 'Impressions', group: 'Ad delivery', sort: 'impressions', cell: r => formatNumber(r.metrics.impressions) },
  { key: 'reach', label: 'Reach', group: 'Ad delivery', sort: 'reach', newSort: true, cell: r => formatNumber(r.metrics.reach) },
  { key: 'frequency', label: 'Frequency', group: 'Ad delivery', sort: 'frequency', newSort: true, cell: r => formatNumber(r.metrics.frequency, 2) },
  { key: 'cpm', label: 'CPM', group: 'Ad delivery', sort: 'cpm', cell: (r, c) => formatMoney(r.metrics.cpm, c.currency) },
  { key: 'link_clicks', label: 'Link clicks', group: 'Clicks', sort: 'link_clicks', newSort: true, cell: r => formatNumber(r.metrics.link_clicks) },
  { key: 'cpc_link', label: 'CPC (link)', group: 'Clicks', sort: 'cost_per_link_click', newSort: true, cell: (r, c) => formatMoney(ratio(r.metrics.spend, r.metrics.link_clicks), c.currency) },
  { key: 'ctr_link', label: 'CTR (link)', group: 'Clicks', sort: 'link_ctr', newSort: true, cell: r => formatPercent(ratio(r.metrics.link_clicks * 100, r.metrics.impressions)) },
  { key: 'clicks', label: 'Clicks (all)', group: 'Clicks', sort: 'clicks', newSort: true, cell: r => formatNumber(r.metrics.clicks) },
  { key: 'ctr', label: 'CTR (all)', group: 'Clicks', sort: 'ctr', cell: r => formatPercent(r.metrics.ctr) },
  { key: 'cpc', label: 'CPC (all)', group: 'Clicks', sort: 'cpc', newSort: true, cell: (r, c) => formatMoney(r.metrics.cpc, c.currency) },
  { key: 'lpv', label: 'Landing page views', group: 'Clicks', sort: 'landing_page_views', newSort: true, cell: r => formatNumber(r.metrics.landing_page_views) },
  { key: 'cost_lpv', label: 'Cost per landing page view', group: 'Clicks', sort: 'cost_per_landing_page_view', newSort: true, cell: (r, c) => formatMoney(r.metrics.cost_per_landing_page_view, c.currency) },
]
const COLUMN = new Map(COLUMNS.map(c => [c.key, c]))
const PRESETS: ColumnPreset[] = [
  { id: 'performance', name: 'Performance', columns: ['status', 'objective', 'budget', 'spend', 'results', 'cpr', 'ctr', 'roas'] },
  { id: 'clicks', name: 'Performance and clicks', columns: ['status', 'budget', 'results', 'reach', 'frequency', 'cpr', 'spend', 'ends', 'attribution', 'impressions', 'cpm', 'link_clicks', 'cpc_link', 'ctr_link', 'clicks', 'ctr', 'cpc', 'lpv', 'cost_lpv'] },
  { id: 'engagement', name: 'Engagement', columns: ['status', 'spend', 'reach', 'impressions', 'clicks', 'ctr', 'link_clicks', 'ctr_link', 'lpv', 'results'] },
  { id: 'delivery', name: 'Ad delivery', columns: ['status', 'spend', 'reach', 'frequency', 'impressions', 'cpm'] },
  { id: 'setup', name: 'Setup', columns: ['status', 'objective', 'budget', 'ends', 'attribution'] },
]

/** A mobile card already shows these beside the name. */
const CARD_HEAD = ['status', 'objective']
const ATTRIBUTION: Record<string, string> = { click: 'click', engaged_view: 'engaged view', view: 'view' }
/** "7d_click_1d_view" as Meta words it: 7-day click, 1-day view. */
function attributionText(value?: string | null) {
  if (!value) return '—'
  if (value === 'mixed') return t('Multiple attribution settings')
  const parts = [...value.matchAll(/(\d+)d_(click|engaged_view|view)/g)]
  return parts.length ? parts.map(([, days, kind]) => t(`${days}-day ${ATTRIBUTION[kind]}`)).join(' · ') : value
}
function budgetText(row: StructureRow, currency: string) {
  const budget = row.daily_budget ?? row.lifetime_budget
  return budget === null || budget === undefined ? '—' : `${formatMoney(budget, currency)}${row.daily_budget !== null ? ` / ${t('day')}` : ''}`
}

export function CampaignsTab({ account, period, onAskAgent }: { account: Account; period: PeriodState; onAskAgent: (prompt: string) => void }) {
  const [level, setLevel] = React.useState<Level>('campaign')
  const [parent, setParent] = React.useState<{ campaign_id?: string; ad_set_id?: string; label?: string }>({})
  const [q, setQ] = React.useState('')
  const [search, setSearch] = React.useState('')
  const [status, setStatus] = React.useState('')
  const [sort, setSort] = React.useState<{ key: string; dir: 'asc' | 'desc' }>({ key: 'spend', dir: 'desc' })
  const control = useColumns('campaigns', COLUMNS, PRESETS)
  const columns = control.columns.flatMap(k => COLUMN.get(k) ?? [])
  const [page, setPage] = React.useState(1)
  const [data, setData] = React.useState<Structure | null>(null)
  const [insights, setInsights] = React.useState<Insights | null>(null)
  const [selected, setSelected] = React.useState<string[]>([])
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  const [editing, setEditing] = React.useState<StructureRow | null>(null)
  const [menu, setMenu] = React.useState(false)
  const [wizard, setWizard] = React.useState(false)
  const [wizardDraft, setWizardDraft] = React.useState<Draft | null>(null)
  const [showDrafts, setShowDrafts] = React.useState(false)
  const [drafts, setDrafts] = React.useState<Draft[] | null>(null)
  const loadDrafts = React.useCallback(() => { adsApi.drafts(account.id, 'blueprint').then(list => setDrafts(list.filter(d => d.status !== 'published'))).catch(() => setDrafts([])) }, [account.id])
  React.useEffect(() => { loadDrafts() }, [loadDrafts])
  const [copying, setCopying] = React.useState(false)
  const mobile = useIsMobile()
  const thumbs = useThumbs(account)
  const [more, setMore] = React.useState<{ row: StructureRow; top: number; left: number } | null>(null)
  React.useEffect(() => {
    if (!more) return
    const close = () => setMore(null)
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    window.addEventListener('click', close)
    window.addEventListener('scroll', close, true)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('click', close); window.removeEventListener('scroll', close, true); window.removeEventListener('keydown', onKey) }
  }, [more])

  React.useEffect(() => { const id = setTimeout(() => setSearch(q.trim()), 300); return () => clearTimeout(id) }, [q])

  const load = React.useCallback(() => {
    setError('')
    return adsApi.structurePage(account.id, level, period, {
      q: search || undefined, status: status || undefined, sort: sort.key, direction: sort.dir, page, per_page: 50, ...parent,
    }).then(setData).catch(e => { setData(null); setError(errorText(e)) })
  }, [account.id, account.synced_at, level, period, search, status, sort, page, parent]) // eslint-disable-line react-hooks/exhaustive-deps -- a finished sync reloads the list
  React.useEffect(() => { setSelected([]); void load() }, [load])

  React.useEffect(() => {
    adsApi.insights(account.id, period).then(setInsights).catch(() => setInsights(null))
  }, [account.id, account.insights_synced_at, period])

  const rows = data?.rows ?? []
  const currency = data?.currency ?? account.currency
  const allChecked = rows.length > 0 && rows.every(r => selected.includes(r.id))
  const cells: CellContext = { account, currency }
  // An API without the extra metrics also refuses to sort by them.
  const newSorts = rows.some(r => r.metrics.link_ctr !== undefined)

  const run = async (action: 'set_status' | 'duplicate', params: Record<string, unknown>, ids = selected) => {
    if (!ids.length) return
    setBusy(true)
    setError('')
    try {
      const r = await adsApi.bulk(account.id, { action, level, target_ids: ids, params })
      if (r.failed) setError(r.results.filter(x => !x.ok).map(x => `${x.target_id}: ${x.message ?? x.error}`).join(' · '))
      if (r.succeeded) showToast.success(`${t('Done')}: ${r.succeeded}`)
      setSelected([])
      await load()
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }

  const drill = (row: StructureRow) => {
    if (level === 'campaign') { setParent({ campaign_id: row.id, label: row.name }); setLevel('adset') }
    else if (level === 'adset') { setParent({ ad_set_id: row.id, label: row.name }); setLevel('ad') }
    setPage(1)
  }

  const toggle = (id: string) => setSelected(list => list.includes(id) ? list.filter(x => x !== id) : [...list, id])
  const pick = (kind: 'ai' | 'manual' | 'copy' | 'drafts') => {
    setMenu(false)
    if (kind === 'drafts') setShowDrafts(true)
    else if (kind === 'ai') onAskAgent(t('I want to create a new campaign. Ask me what you need, then prepare a full proposal for my review.'))
    else if (kind === 'manual') { setWizardDraft(null); setWizard(true) }
    else setCopying(true)
  }
  const createOptions = (
    <>
      <button type="button" role="menuitem" onClick={() => pick('ai')}>
        <Bot size={18} /><span><b>{t('Create with AI')}</b><small>{t('Upload the video or design and the agent prepares the whole campaign for your review.')}</small></span>
      </button>
      <button type="button" role="menuitem" onClick={() => pick('manual')}>
        <Wand2 size={18} /><span><b>{t('Create manually')}</b><small>{t('Step by step: objective → campaign → ad set → ad → publish.')}</small></span>
      </button>
      <button type="button" role="menuitem" onClick={() => pick('copy')}>
        <Copy size={18} /><span><b>{t('Copy an existing campaign')}</b><small>{t('Start from a campaign that works and edit it.')}</small></span>
      </button>
      {!!drafts?.length && (
        <button type="button" role="menuitem" onClick={() => pick('drafts')}>
          <FileText size={18} /><span><b>{t('Continue a draft')} ({drafts.length})</b><small>{t('Open a campaign you saved before publishing.')}</small></span>
        </button>
      )}
    </>
  )

  const c = insights?.comparison
  return (
    <div className="ad-stack">
      <KpiGrid items={[
        { label: 'Spend', icon: Megaphone, value: formatMoney(c?.current.spend, currency), change: c?.change.spend, goodWhenUp: false, source: 'meta' },
        { label: 'Results', icon: Users, value: formatNumber(c?.current.results), change: c?.change.results, source: 'meta' },
        { label: 'Cost per result', icon: Target, value: formatMoney(c?.current.cost_per_result, currency), change: c?.change.cost_per_result, goodWhenUp: false, source: 'meta' },
        { label: 'CTR', icon: MousePointer2, value: formatPercent(c?.current.ctr), change: c?.change.ctr, source: 'meta' },
        { label: 'ROAS', icon: BarChart3, value: formatRoas(c?.current.roas), change: c?.change.roas, source: 'meta' },
      ]} />

      <div className="ad-card ad-stack-sm">
        <div className="ad-row ad-wrap ad-row-between">
          <div className="ad-tabs ad-tabs-sm" role="tablist" aria-label={t('Level')}>
            {LEVELS.map(l => (
              <button key={l.value} type="button" role="tab" className="ad-tab" aria-selected={level === l.value}
                onClick={() => { setLevel(l.value); setParent({}); setPage(1) }}><l.icon size={17} aria-hidden="true" />{t(l.label)}</button>
            ))}
          </div>
          <div className="ad-row ad-wrap">
            <label className="ad-search">
              <Search size={17} aria-hidden="true" />
              <span className="ad-sr-only">{t('Search')}</span>
              <input value={q} onChange={e => { setQ(e.target.value); setPage(1) }} placeholder={t('Search by name or ID…')} />
            </label>
            <label className="ad-select">
              <Filter size={16} aria-hidden="true" />
              <select aria-label={t('Filter')} value={status} onChange={e => { setStatus(e.target.value); setPage(1) }}>
                {STATUS_FILTERS.map(f => <option key={f.value} value={f.value}>{t(f.label)}</option>)}
              </select>
            </label>
            <ColumnsButton control={control} />
          </div>
        </div>

        {!mobile && <div className="ad-bulk" aria-live="polite">
          <div className="ad-split">
            <button type="button" className="ad-btn ad-btn-primary" onClick={() => setMenu(v => !v)} aria-expanded={menu} aria-haspopup="menu">
              <Plus size={17} /> {t('Create campaign')} <span className="ad-split-line" /><ChevronDown size={16} />
            </button>
            {menu && <div className="ad-pop ad-pop-menu ad-pop-start" role="menu">{createOptions}</div>}
          </div>
          <button className="ad-btn" disabled={busy || selected.length !== 1} onClick={() => setEditing(rows.find(r => r.id === selected[0]) ?? null)}><Pencil size={15} /> {t('Edit')}</button>
          <button className="ad-btn" disabled={busy || !selected.length} onClick={() => run('duplicate', { deep_copy: true })}><Copy size={15} /> {t('Duplicate')}</button>
          <button className="ad-btn" disabled={busy || !selected.length} onClick={() => run('set_status', { status: 'ACTIVE' })}><Play size={15} /> {t('Turn on')}</button>
          <button className="ad-btn" disabled={busy || !selected.length} onClick={() => run('set_status', { status: 'PAUSED' })}><Pause size={15} /> {t('Pause')}</button>
          <button className="ad-btn" disabled={busy || !selected.length} onClick={() => { if (window.confirm(t('Archive the selected items on Meta?'))) void run('set_status', { status: 'ARCHIVED' }) }}><Archive size={15} /> {t('Archive')}</button>
          <span className="ad-muted ad-small">{selected.length ? `${selected.length} ${t('selected')}` : t('Select one or more rows to enable actions')}</span>
        </div>}

        {parent.label && (
          <p className="ad-row ad-small">
            <button type="button" className="ad-link" onClick={() => { setParent({}); setLevel('campaign') }}>{t('All campaigns')}</button>
            <ChevronRight size={14} className="ad-flip" /> <b>{parent.label}</b>
          </p>
        )}

        <ErrorNote error={error} />

        {data === null && !error && <p className="ad-muted">{t('Loading…')}</p>}
        {data && rows.length === 0 && <EmptyState title="Nothing here yet" text="No items match this view. Try another filter, or create a campaign." />}
        {rows.length > 0 && mobile && (
          <ul className="ad-mcards">
            {rows.map(row => {
              const active = (row.status ?? '').toUpperCase() === 'ACTIVE'
              const isSel = selected.includes(row.id)
              return (
                <li key={row.id} className={`ad-card ad-mcard ${isSel ? 'is-selected' : ''}`}>
                  <div className="ad-mcard-head">
                    <input type="checkbox" aria-label={`${t('Select')} ${row.name}`} checked={isSel} onChange={() => toggle(row.id)} />
                    <div className="ad-mcard-title">
                      <button type="button" className="ad-link" disabled={level === 'ad'} onClick={() => drill(row)}>{row.name}</button>
                      <span className="ad-row ad-small">{level === 'campaign' && (row.objective ?? row.optimization_goal) && <span className="ad-muted">{objectiveLabel(row.objective ?? row.optimization_goal)}</span>}<StatusPill status={row.effective_status ?? row.status} /></span>
                    </div>
                    <button type="button" role="switch" aria-checked={active} className="ad-switch" disabled={busy}
                      aria-label={`${active ? t('Pause') : t('Turn on')} ${row.name}`}
                      onClick={() => run('set_status', { status: active ? 'PAUSED' : 'ACTIVE' }, [row.id])} />
                  </div>
                  <dl className="ad-mcard-metrics ad-mcard-cols">
                    {columns.filter(col => !CARD_HEAD.includes(col.key)).map(col => <div key={col.key}><dt>{t(col.label)}</dt><dd>{col.cell(row, cells)}</dd></div>)}
                  </dl>
                </li>
              )
            })}
          </ul>
        )}
        {mobile && <p className="ad-muted ad-small">{t('Last sync with Meta')}: <bdi>{formatDate(account.synced_at)}</bdi></p>}
        {rows.length > 0 && !mobile && (
          <div className="ad-table-wrap ad-table-scroll">
            <table className="ad-table ad-table-campaigns">
              <thead>
                <tr>
                  <th><input type="checkbox" aria-label={t('Select all')} checked={allChecked} onChange={e => setSelected(e.target.checked ? rows.map(r => r.id) : [])} /></th>
                  <th><span className="ad-sr-only">{t('On/Off')}</span></th>
                  <th className="ad-name-fixed">{t(LEVELS.find(l => l.value === level)!.label)}</th>
                  {columns.map(col => (
                    <th key={col.key} className={col.start ? '' : 'ad-end'} aria-sort={col.sort && sort.key === col.sort ? (sort.dir === 'desc' ? 'descending' : 'ascending') : undefined}>
                      {col.sort && (newSorts || !col.newSort) ? (
                        <button type="button" className="ad-th-sort" onClick={() => setSort(s => ({ key: col.sort!, dir: s.key === col.sort && s.dir === 'desc' ? 'asc' : 'desc' }))}>
                          {t(col.label)}{sort.key === col.sort ? (sort.dir === 'desc' ? ' ↓' : ' ↑') : ''}
                        </button>
                      ) : t(col.label)}
                    </th>
                  ))}
                  <th><span className="ad-sr-only">{t('More actions')}</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map(row => {
                  const active = (row.status ?? '').toUpperCase() === 'ACTIVE'
                  return (
                    <tr key={row.id} className={selected.includes(row.id) ? 'is-selected' : ''}>
                      <td><input type="checkbox" aria-label={`${t('Select')} ${row.name}`} checked={selected.includes(row.id)} onChange={e => setSelected(list => e.target.checked ? [...list, row.id] : list.filter(x => x !== row.id))} /></td>
                      <td>
                        <button type="button" role="switch" aria-checked={active} className="ad-switch" disabled={busy}
                          aria-label={`${active ? t('Pause') : t('Turn on')} ${row.name}`}
                          onClick={() => run('set_status', { status: active ? 'PAUSED' : 'ACTIVE' }, [row.id])} />
                      </td>
                      <td className="ad-name-fixed">
                        <div className="ad-namecell">
                          <Thumb src={thumbs[row.id]} icon={objectiveIcon(row.objective ?? row.optimization_goal)} />
                          <div><button type="button" className="ad-link" disabled={level === 'ad'} onClick={() => drill(row)}><bdi>{row.name}</bdi></button><span className="ad-block ad-muted ad-small">ID: {row.id}</span></div>
                        </div>
                      </td>
                      {columns.map(col => <td key={col.key} className={col.start ? '' : 'ad-end'}>{col.cell(row, cells)}</td>)}
                      <td>
                        <button type="button" className="ad-dots" aria-haspopup="menu" aria-expanded={more?.row.id === row.id} aria-label={`${t('More actions')}: ${row.name}`}
                          onClick={e => {
                            e.stopPropagation()
                            const r = e.currentTarget.getBoundingClientRect()
                            setMore(m => (m?.row.id === row.id ? null : { row, top: Math.min(r.bottom + 4, window.innerHeight - 200), left: Math.max(8, Math.min(r.left, window.innerWidth - 208)) }))
                          }}><MoreHorizontal size={18} /></button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        {more && (
          <div className="ad-pop ad-pop-menu ad-pop-row" role="menu" style={{ top: more.top, left: more.left }}>
            <button type="button" role="menuitem" disabled={busy} onClick={() => setEditing(more.row)}><Pencil size={16} />{t('Edit')}</button>
            <button type="button" role="menuitem" disabled={busy} onClick={() => run('duplicate', { deep_copy: true }, [more.row.id])}><Copy size={16} />{t('Duplicate')}</button>
            <button type="button" role="menuitem" onClick={() => onAskAgent(`${t('Analyse this and tell me what to change:')} ${more.row.name}`)}><Bot size={16} />{t('Ask the agent')}</button>
            <button type="button" role="menuitem" disabled={busy} onClick={() => { if (window.confirm(t('Archive the selected items on Meta?'))) void run('set_status', { status: 'ARCHIVED' }, [more.row.id]) }}><Archive size={16} />{t('Archive')}</button>
          </div>
        )}
        {data?.pagination && data.pagination.pages > 1 && (
          <div className="ad-row ad-pager">
            <button className="ad-btn" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>{t('Previous')}</button>
            <span className="ad-muted ad-small">{page} / {data.pagination.pages} · {formatNumber(data.pagination.total)}</span>
            <button className="ad-btn" disabled={page >= data.pagination.pages} onClick={() => setPage(p => p + 1)}>{t('Next')}</button>
          </div>
        )}
        <p className="ad-muted ad-small">{t('Figures come straight from Meta. ROAS here is Meta purchase value; CRM revenue ROAS is in Analytics.')}{!mobile && <> · {t('Last sync with Meta')}: <bdi>{formatDate(account.synced_at)}</bdi></>}</p>
      </div>

      {mobile && selected.length === 0 && (
        <button type="button" className="ad-btn ad-btn-primary ad-fab" onClick={() => setMenu(true)}><Plus size={18} /> {t('Create campaign')}</button>
      )}
      {mobile && menu && (
        <BottomSheet title="Create a new campaign" onClose={() => setMenu(false)}>
          <div className="ad-sheet-menu" role="menu">{createOptions}</div>
        </BottomSheet>
      )}
      {mobile && selected.length > 0 && (
        <div className="ad-mbulk" role="toolbar" aria-label={t('Bulk actions')}>
          <div className="ad-row ad-row-between">
            <b>{selected.length} {t('selected')}</b>
            <button type="button" className="ad-link" onClick={() => setSelected([])}><X size={14} /> {t('Cancel')}</button>
          </div>
          <div className="ad-mbulk-actions">
            <button disabled={busy || selected.length !== 1} onClick={() => setEditing(rows.find(r => r.id === selected[0]) ?? null)}><Pencil size={18} />{t('Edit')}</button>
            <button disabled={busy} onClick={() => run('duplicate', { deep_copy: true })}><Copy size={18} />{t('Duplicate')}</button>
            <button disabled={busy} onClick={() => run('set_status', { status: 'ACTIVE' })}><Play size={18} />{t('Turn on')}</button>
            <button disabled={busy} onClick={() => run('set_status', { status: 'PAUSED' })}><Pause size={18} />{t('Pause')}</button>
            <button disabled={busy} onClick={() => { if (window.confirm(t('Archive the selected items on Meta?'))) void run('set_status', { status: 'ARCHIVED' }) }}><Archive size={18} />{t('Archive')}</button>
          </div>
        </div>
      )}
      {editing && <EditDialog account={account} level={level} row={editing} currency={currency} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void load() }} />}
      {wizard && <ManualWizard key={wizardDraft?.id ?? 'new'} account={account} draft={wizardDraft} onClose={() => setWizard(false)} onDraftSaved={loadDrafts} onPublished={() => { setWizard(false); loadDrafts(); void load() }} />}
      {showDrafts && (
        <DraftsDialog drafts={drafts ?? []} onClose={() => setShowDrafts(false)} onChanged={loadDrafts}
          onOpen={d => { setShowDrafts(false); setWizardDraft(d); setWizard(true) }} />
      )}
      {copying && <CopyDialog account={account} period={period} onClose={() => setCopying(false)} onDone={() => { setCopying(false); void load() }} />}
    </div>
  )
}

function ObjectiveCell({ value }: { value?: string | null }) {
  if (!value) return <>—</>
  const Icon = objectiveIcon(value)
  return <span className="ad-objective"><Icon size={17} aria-hidden="true" />{objectiveLabel(value)}</span>
}

function EditDialog({ account, level, row, currency, onClose, onSaved }: { account: Account; level: Level; row: StructureRow; currency: string; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = React.useState(row.name)
  const [budget, setBudget] = React.useState(row.daily_budget !== null ? String(row.daily_budget) : '')
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  const hasBudget = level !== 'ad' && (row.daily_budget !== null || row.lifetime_budget === null)

  const save = async () => {
    setBusy(true)
    setError('')
    try {
      if (name.trim() && name.trim() !== row.name) await adsApi.act(account.id, { action: 'rename', level, target_id: row.id, params: { name: name.trim() } })
      if (hasBudget && budget !== '' && Number(budget) !== row.daily_budget) {
        await adsApi.act(account.id, { action: 'update_budget', level, target_id: row.id, params: { daily_budget: Number(budget) } })
      }
      showToast.success(t('Saved on Meta.'))
      onSaved()
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }

  return (
    <Modal title="Edit" onClose={onClose}>
      <label className="ad-field"><span>{t('Name')}</span><input value={name} onChange={e => setName(e.target.value)} maxLength={400} /></label>
      {hasBudget && (
        <label className="ad-field">
          <span>{t('Daily budget')} ({currency})</span>
          <input type="number" min={1} step="0.01" value={budget} onChange={e => setBudget(e.target.value)} />
          <small className="ad-muted">{t('Budget changes go through your rules: caps and the maximum change per step still apply.')}</small>
        </label>
      )}
      <ErrorNote error={error} />
      <div className="ad-row ad-end-row">
        <button className="ad-btn" onClick={onClose}>{t('Cancel')}</button>
        <button className="ad-btn ad-btn-primary" onClick={save} disabled={busy}>{busy ? t('Saving…') : t('Save')}</button>
      </div>
    </Modal>
  )
}

function CopyDialog({ account, period, onClose, onDone }: { account: Account; period: PeriodState; onClose: () => void; onDone: () => void }) {
  const [rows, setRows] = React.useState<StructureRow[] | null>(null)
  const [q, setQ] = React.useState('')
  const [picked, setPicked] = React.useState<StructureRow | null>(null)
  const [deep, setDeep] = React.useState(true)
  const [suffix, setSuffix] = React.useState(' (Copy)')
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')

  React.useEffect(() => {
    adsApi.structurePage(account.id, 'campaign', period, { sort: 'roas', direction: 'desc', per_page: 100 })
      .then(r => setRows(r.rows)).catch(e => { setRows([]); setError(errorText(e)) })
  }, [account.id, period])

  const copy = async () => {
    if (!picked) return
    setBusy(true)
    setError('')
    try {
      const r = await adsApi.bulk(account.id, { action: 'duplicate', level: 'campaign', target_ids: [picked.id], params: { deep_copy: deep, rename_suffix: suffix } })
      if (r.failed) throw new Error(r.results[0]?.message ?? r.results[0]?.error ?? 'failed')
      showToast.success(t('Campaign copied. It starts paused.'))
      onDone()
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }

  const list = (rows ?? []).filter(r => !q || r.name.toLowerCase().includes(q.toLowerCase()) || r.id.includes(q))
  return (
    <Modal title="Copy an existing campaign" onClose={onClose} wide>
      <label className="ad-search"><Search size={15} aria-hidden="true" /><input value={q} onChange={e => setQ(e.target.value)} placeholder={t('Search your campaigns…')} aria-label={t('Search')} /></label>
      {rows === null && <p className="ad-muted">{t('Loading…')}</p>}
      <ul className="ad-pick-list">
        {list.map(r => (
          <li key={r.id} className={picked?.id === r.id ? 'is-active' : ''}>
            <label className="ad-check">
              <input type="radio" name="copy-src" checked={picked?.id === r.id} onChange={() => setPicked(r)} />
              <span className="ad-grow"><b>{r.name}</b><span className="ad-block ad-muted ad-small">ROAS {formatRoas(r.metrics.roas)} · {formatNumber(r.metrics.results)} {t('results')}</span></span>
              <StatusPill status={r.effective_status ?? r.status} />
            </label>
          </li>
        ))}
      </ul>
      <label className="ad-check"><input type="checkbox" checked={deep} onChange={e => setDeep(e.target.checked)} /> {t('Copy its ad sets and ads too')}</label>
      <label className="ad-field"><span>{t('Name suffix')}</span><input value={suffix} onChange={e => setSuffix(e.target.value)} maxLength={60} /></label>
      <p className="ad-note">{t('The copy starts paused. You can then edit it, or ask the agent to suggest changes to the audience and copy.')}</p>
      <ErrorNote error={error} />
      <div className="ad-row ad-end-row">
        <button className="ad-btn" onClick={onClose}>{t('Cancel')}</button>
        <button className="ad-btn ad-btn-primary" onClick={copy} disabled={busy || !picked}><Copy size={15} /> {busy ? t('Copying…') : t('Copy campaign')}</button>
      </div>
    </Modal>
  )
}

function DraftsDialog({ drafts, onClose, onOpen, onChanged }: { drafts: Draft[]; onClose: () => void; onOpen: (d: Draft) => void; onChanged: () => void }) {
  const [busy, setBusy] = React.useState<number | null>(null)
  const [error, setError] = React.useState('')
  const remove = async (d: Draft) => {
    if (!window.confirm(t('Delete this draft?'))) return
    setBusy(d.id)
    setError('')
    try { await adsApi.deleteDraft(d.id); showToast.success(t('Draft deleted.')); onChanged() } catch (e) { setError(errorText(e)) } finally { setBusy(null) }
  }
  return (
    <Modal title="Campaign drafts" onClose={onClose}>
      <ErrorNote error={error} />
      {drafts.length === 0 && <p className="ad-muted">{t('No drafts yet.')}</p>}
      <ul className="ad-draft-list">
        {drafts.map(d => (
          <li key={d.id}>
            <div>
              <b>{d.title || t('Untitled campaign')}</b>
              <span className="ad-muted ad-small">{t('Last saved')}: {formatDate(d.updated_at)}{d.status === 'failed' ? ` · ${t('Publishing failed')}` : ''}</span>
            </div>
            <button className="ad-btn" onClick={() => onOpen(d)} disabled={busy === d.id || d.status === 'publishing'}><Pencil size={15} /> {t('Open')}</button>
            <button className="ad-icon-btn" onClick={() => void remove(d)} disabled={busy === d.id} aria-label={`${t('Delete')} ${d.title ?? ''}`}><Trash2 size={15} /></button>
          </li>
        ))}
      </ul>
    </Modal>
  )
}
