import React from 'react'
import { Info } from 'lucide-react'
import { translateText as t } from '../../i18n/display'
import { adsApi, type Account, type AgentImpact } from './api'
import { ErrorNote, errorText, formatDate, formatMoney, formatNumber, type PeriodState } from './shared'

const ACTION_LABEL: Record<string, string> = {
  set_status: 'Status change', update_budget: 'Budget change', rename: 'Rename', update_settings: 'Settings change', duplicate: 'Duplicate',
  pause_ad: 'Pause', activate: 'Activate', create_campaign: 'New campaign', create_ad_set: 'New ad set', create_ad: 'New ad',
}
const COMPARE: { key: string; label: string; money?: boolean; lowerIsBetter?: boolean }[] = [
  { key: 'spend', label: 'Spend', money: true, lowerIsBetter: true },
  { key: 'results', label: 'Results' },
  { key: 'cost_per_result', label: 'Cost per result', money: true, lowerIsBetter: true },
]

export function useAgentImpact(account: Account, period: PeriodState) {
  const [impact, setImpact] = React.useState<AgentImpact | null>(null)
  const [error, setError] = React.useState('')
  const load = React.useCallback(() => {
    setError('')
    adsApi.agentImpact(account.id, period).then(setImpact).catch(e => { setImpact(null); setError(errorText(e)) })
  }, [account.id, period])
  React.useEffect(() => { load() }, [load])
  return { impact, error, reload: load }
}

const definitionsText = (d: AgentImpact['definitions']) =>
  !d ? '' : typeof d === 'string' ? d : Array.isArray(d) ? d.join('\n') : Object.entries(d).map(([k, v]) => `${k}: ${v}`).join('\n')

/** Spend per day with the days the agent acted marked, plus the before/after windows and each counted action. */
export function AgentImpactSection({ impact, error, currency, className = '' }: { impact: AgentImpact | null; error: string; currency: string; className?: string }) {
  const defs = definitionsText(impact?.definitions)
  return (
    <section className={`ad-card ad-stack-sm ${className}`} aria-label={t('Agent impact')}>
      <div className="ad-row ad-row-between">
        <h3>{t('Agent impact')}</h3>
        {defs && <span className="ad-muted ad-small ad-row" title={defs}><Info size={14} /> {t('How it is calculated')}</span>}
      </div>
      <ErrorNote error={error} />
      {!impact && !error && <p className="ad-muted">{t('Loading…')}</p>}
      {impact && (
        <>
          <ImpactChart series={impact.series} currency={currency} />
          {impact.before_after ? (
            <div className="ad-impact-compare">
              <p className="ad-muted ad-small">{t('Equal periods before and after the first agent action')} ({formatDate(impact.before_after.first_action_date)})</p>
              <div className="ad-table-wrap"><table className="ad-table ad-table-compact">
                <thead><tr><th>{t('Metric')}</th><th className="ad-end">{t('Before')}</th><th className="ad-end">{t('After')}</th></tr></thead>
                <tbody>
                  {COMPARE.map(c => {
                    const b = impact.before_after!.before[c.key] as number | null | undefined, a = impact.before_after!.after[c.key] as number | null | undefined
                    const fmt = (v: number | null | undefined) => (c.money ? formatMoney(v ?? null, currency) : formatNumber(v ?? null))
                    const better = a != null && b != null && a !== b ? (c.lowerIsBetter ? a < b : a > b) : null
                    return <tr key={c.key}><td>{t(c.label)}</td><td className="ad-end">{fmt(b)}</td><td className={`ad-end ${better === null ? '' : better ? 'ad-good' : 'ad-bad'}`}>{fmt(a)}</td></tr>
                  })}
                </tbody>
              </table></div>
            </div>
          ) : <p className="ad-muted ad-small">{t('No agent actions yet in this period, so there is nothing to compare.')}</p>}
          {impact.actions.length > 0 && (
            <ul className="ad-timeline">
              {impact.actions.slice(0, 8).map(a => (
                <li key={a.execution_id}>
                  <span className={`ad-pill ${a.source === 'auto' ? 'ad-pill-warn' : 'ad-pill-ok'}`}>{t(a.source === 'auto' ? 'Automatic' : 'Approved by you')}</span>
                  <span className="ad-grow">{t(ACTION_LABEL[a.action] ?? a.action)} · {a.target_id ?? ''}
                    <span className="ad-block ad-muted ad-small">
                      {formatDate(a.date)} · {formatNumber(a.days_in_effect)} {t('days in effect')}
                      {a.spend_saved ? ` · ${t('Saved about')} ${formatMoney(a.spend_saved, currency)}` : ''}
                      {a.extra_spend ? ` · ${t('Extra spend')} ${formatMoney(a.extra_spend, currency)}` : ''}
                      {a.reverted ? ` · ${t('Undone')}` : ''}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="ad-muted ad-small">{t('Savings are estimates from daily spend before each change, not measured spend.')}</p>
        </>
      )}
    </section>
  )
}

function ImpactChart({ series, currency }: { series: AgentImpact['series']; currency: string }) {
  if (!series.length) return null
  const W = 600, H = 160, P = 10
  const vals = series.map(d => Number(d.spend ?? 0))
  const max = Math.max(1, ...vals), min = Math.min(...vals) * 0.9
  const x = (i: number) => P + (i * (W - 2 * P)) / Math.max(1, series.length - 1)
  const y = (v: number) => H - P - ((v - min) / Math.max(1, max - min)) * (H - 2 * P)
  const path = vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="ad-line" role="img" aria-label={t('Daily spend with agent actions')}>
        <path d={path} className="ad-line-stroke" />
        {series.map((d, i) => d.agent_actions > 0 && (
          <g key={d.date}>
            <line x1={x(i)} x2={x(i)} y1={P} y2={H - P} className="ad-impact-mark" />
            <circle cx={x(i)} cy={y(vals[i])} r={5} className="ad-impact-dot"><title>{`${d.date}: ${d.agent_actions} ${t('agent actions')} · ${formatMoney(d.spend, currency)}`}</title></circle>
          </g>
        ))}
      </svg>
      <div dir="ltr" className="ad-row ad-row-between ad-muted ad-small"><span>{series[0].date}</span><span className="ad-row"><span className="ad-impact-key" /> {t('Agent action')}</span><span>{series[series.length - 1].date}</span></div>
    </div>
  )
}
