import React from 'react'
import { ChevronDown, Info, TrendingDown, TrendingUp } from 'lucide-react'
import { translateText as t } from '../../i18n/display'
import { adsApi, type Account, type AgentImpact } from './api'
import { Legend, TrendChart } from './charts'
import { ErrorNote, changeText, errorText, formatDate, formatMoney, formatNumber, type PeriodState } from './shared'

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

/** Change in results between the equal periods before and after the agent's first action. */
export const resultsLift = (impact: AgentImpact | null) => {
  const b = Number(impact?.before_after?.before.results ?? 0), a = impact?.before_after?.after.results
  return b > 0 && a !== null && a !== undefined ? ((Number(a) - b) / b) * 100 : null
}

const definitionsText = (d: AgentImpact['definitions']) =>
  !d ? '' : typeof d === 'string' ? d : Array.isArray(d) ? d.join('\n') : Object.entries(d).map(([k, v]) => `${k}: ${v}`).join('\n')

/** Spend per day with the days the agent acted marked, plus the before/after windows and each counted action. */
export function AgentImpactSection({ impact, error, currency, className = '' }: { impact: AgentImpact | null; error: string; currency: string; className?: string }) {
  const defs = definitionsText(impact?.definitions)
  const lift = resultsLift(impact)
  const days = impact?.series ?? []
  const first = impact?.before_after ? days.findIndex(d => d.date.slice(0, 10) >= impact.before_after!.first_action_date.slice(0, 10)) : -1
  // The "before" line runs up to the first action day, where the "after" line takes over.
  const before = days.map((d, i) => (first < 0 || i <= first ? d.results : null)), after = days.map((d, i) => (first >= 0 && i >= first ? d.results : null))
  return (
    <section className={`ad-card ad-stack-sm ${className}`} aria-label={t('Agent impact')}>
      <div className="ad-row ad-row-between">
        <h3>{t('Agent impact on performance')}</h3>
        <Legend items={[{ label: t('After the agent'), tone: 'strong' }, { label: t('Before the agent'), tone: 'soft' }]} />
        {defs && <span className="ad-muted ad-small ad-row" title={defs}><Info size={14} /> {t('How it is calculated')}</span>}
      </div>
      <ErrorNote error={error} />
      {!impact && !error && <p className="ad-muted">{t('Loading…')}</p>}
      {impact && (
        <>
          <div className="ad-impact-row">
            {lift !== null && <div className="ad-impact-tile">{lift >= 0 ? <TrendingUp size={30} /> : <TrendingDown size={30} />}<b dir="ltr">{changeText(lift)}</b><span>{t('change in results after the agent started')}</span></div>}
            <TrendChart sharedScale height={180} dates={days.map(d => d.date)} marks={days.flatMap((d, i) => (d.agent_actions > 0 ? [i] : []))} series={[
              { key: 'after', label: t('Results after the agent'), tone: 'strong', values: after, format: v => formatNumber(v) },
              { key: 'before', label: t('Results before the agent'), tone: 'soft', values: before, format: v => formatNumber(v) },
            ]} />
          </div>
          <details className="ad-wiz-more"><summary>{t('Comparison and savings details')} <ChevronDown size={16} /></summary><div className="ad-stack-sm">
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
          </div></details>
        </>
      )}
    </section>
  )
}
