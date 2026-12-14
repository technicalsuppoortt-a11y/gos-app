import React from 'react'
import { OctagonX, Play, Plus, Save, Trash2 } from 'lucide-react'
import { translateText as t } from '../../i18n/display'
import { showToast } from '../../utils/toast'
import { adsApi, type Account, type ActionKind, type AutomationRule, type Mode, type Rules } from './api'
import { ErrorNote, errorText } from './shared'

const MODES: { value: Mode; title: string; text: string; tag?: string }[] = [
  { value: 'analysis_only', title: 'Assistant only', text: 'Analysis and recommendations · executes nothing' },
  { value: 'approval_required', title: 'Run with set permissions', text: 'Executes on its own within the rules and permissions below', tag: 'Recommended' },
  { value: 'autonomous', title: 'Fully autonomous', text: 'Full management within the budget limits' },
]
const RISKS = [
  { value: 'low', title: 'Low', text: 'Careful and conservative' },
  { value: 'medium', title: 'Medium', text: 'Balanced · recommended' },
  { value: 'high', title: 'High', text: 'Faster growth, more risk' },
] as const
const KINDS: { value: ActionKind; label: string }[] = [
  { value: 'pause_ad', label: 'Pause ads' }, { value: 'pause_adset', label: 'Pause ad sets' }, { value: 'pause_campaign', label: 'Pause campaigns' },
  { value: 'activate', label: 'Turn on' }, { value: 'update_budget', label: 'Change budgets' }, { value: 'update_settings', label: 'Change settings' },
  { value: 'audience_edit', label: 'Edit audiences' }, { value: 'duplicate', label: 'Duplicate (A/B tests)' }, { value: 'create', label: 'Create campaigns and ads' },
  { value: 'add_rule', label: 'Add rules' },
]
const RULE_KINDS = [
  { value: 'scale', label: 'Scale' }, { value: 'increase', label: 'Increase budget' }, { value: 'decrease', label: 'Decrease budget' },
  { value: 'stop_loss', label: 'Stop loss (pause)' }, { value: 'crm_quality', label: 'CRM lead quality' },
] as const
const METRICS = ['cost_per_result', 'roas', 'ctr', 'cpm', 'frequency', 'spend', 'results', 'cost_per_qualified_lead', 'qualified_rate', 'actual_roas', 'cost_per_customer']
const METRIC_LABEL: Record<string, string> = {
  cost_per_result: 'Cost per result', roas: 'ROAS', ctr: 'CTR', cpm: 'CPM', frequency: 'Frequency', spend: 'Spend', results: 'Results',
  cost_per_qualified_lead: 'Cost per qualified lead', qualified_rate: 'Qualified rate', actual_roas: 'Real ROAS', cost_per_customer: 'Cost per customer',
}
const CRM_METRICS = new Set(['cost_per_qualified_lead', 'qualified_rate', 'actual_roas', 'cost_per_customer'])

const num = (s: string) => (s === '' ? null : Number(s))

export function RulesTab({ account, onRulesChanged }: { account: Account; onRulesChanged?: (r: Rules) => void }) {
  const [rules, setRules] = React.useState<Rules | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [dirty, setDirty] = React.useState(false)
  const [error, setError] = React.useState('')
  const [open, setOpen] = React.useState<number | null>(null)

  React.useEffect(() => { adsApi.rules(account.id).then(setRules).catch(e => setError(errorText(e))) }, [account.id])
  if (!rules) return error ? <ErrorNote error={error} /> : <p className="ad-muted">{t('Loading…')}</p>

  const set = (patch: Partial<Rules>) => { setRules(r => (r ? { ...r, ...patch } : r)); setDirty(true) }
  const autoRules = rules.automation_rules ?? []
  const setRule = (i: number, patch: Partial<AutomationRule>) => set({ automation_rules: autoRules.map((r, j) => (j === i ? { ...r, ...patch } : r)) })
  const crm = rules.crm_quality ?? {}

  const save = async () => {
    setBusy(true)
    setError('')
    try {
      const { kill_switch: _k, ...body } = rules
      const saved = await adsApi.saveRules(account.id, body)
      setRules(saved)
      setDirty(false)
      onRulesChanged?.(saved)
      showToast.success(t('Rules saved.'))
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }
  const kill = async (on: boolean) => {
    if (on && !window.confirm(t('Stop all automatic optimization for this account now?'))) return
    setBusy(true)
    try { const r = await adsApi.killSwitch(account.id, on); setRules(r); onRulesChanged?.(r) } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }

  return (
    <div className="ad-stack">
      <div className={`ad-banner ${rules.kill_switch ? 'ad-banner-bad' : 'ad-banner-ok'}`}>
        <span>{rules.kill_switch ? t('Automatic optimization is stopped (kill switch on). The agent only recommends.') : rules.mode === 'analysis_only' ? t('The agent is in assistant mode: it analyses and recommends only.') : t('Automatic optimization is running within your rules.')}</span>
        {rules.kill_switch
          ? <button className="ad-btn" disabled={busy} onClick={() => kill(false)}><Play size={15} /> {t('Resume automatic optimization')}</button>
          : <button className="ad-btn ad-btn-danger" disabled={busy} onClick={() => kill(true)}><OctagonX size={15} /> {t('Stop automatic optimization now')}</button>}
      </div>

      <section className="ad-card ad-stack-sm">
        <h3>{t('Agent mode')}</h3>
        <p className="ad-muted ad-small">{t('Choose how independent the agent is in managing your ads.')}</p>
        <div className="ad-modes" role="radiogroup">
          {MODES.map(m => (
            <button key={m.value} type="button" role="radio" aria-checked={rules.mode === m.value} className={`ad-mode ${rules.mode === m.value ? 'is-active' : ''}`} onClick={() => set({ mode: m.value })}>
              <b>{t(m.title)} {m.tag && <span className="ad-pill ad-pill-ok">{t(m.tag)}</span>}</b>
              <span className="ad-muted ad-small">{t(m.text)}</span>
            </button>
          ))}
        </div>
      </section>

      <div className="ad-two-col">
        <section className="ad-card ad-stack-sm">
          <h3>{t('Risk level')}</h3>
          <div className="ad-modes" role="radiogroup">
            {RISKS.map(r => (
              <button key={r.value} type="button" role="radio" aria-checked={(rules.risk_level ?? 'medium') === r.value} className={`ad-mode ad-mode-sm ${(rules.risk_level ?? 'medium') === r.value ? 'is-active' : ''}`} onClick={() => set({ risk_level: r.value })}>
                <b>{t(r.title)}</b><span className="ad-muted ad-small">{t(r.text)}</span>
              </button>
            ))}
          </div>
        </section>
        <section className="ad-card ad-stack-sm">
          <h3>{t('Budget and spend limits')}</h3>
          <div className="ad-grid">
            <label className="ad-field"><span>{t('Daily cap')} ({account.currency})</span><input type="number" min={0} value={rules.max_daily_budget ?? ''} onChange={e => set({ max_daily_budget: num(e.target.value) })} /></label>
            <label className="ad-field"><span>{t('Monthly cap')} ({account.currency})</span><input type="number" min={0} value={rules.monthly_budget_cap ?? ''} onChange={e => set({ monthly_budget_cap: num(e.target.value) })} /></label>
            <label className="ad-field"><span>{t('Max cost per result')} ({account.currency})</span><input type="number" min={0} value={rules.max_cost_per_result ?? ''} onChange={e => set({ max_cost_per_result: num(e.target.value) })} /></label>
          </div>
        </section>
      </div>

      <section className="ad-card ad-stack-sm">
        <div className="ad-row ad-row-between">
          <h3>{t('Performance and campaign rules')}</h3>
          <button className="ad-btn" onClick={() => { set({ automation_rules: [...autoRules, { name: t('New rule'), kind: 'stop_loss', level: 'ad', metric: 'cost_per_result', operator: '>=', threshold: 0, window_days: 3, enabled: true }] }); setOpen(autoRules.length) }}><Plus size={15} /> {t('New rule')}</button>
        </div>
        {autoRules.length === 0 && <p className="ad-muted ad-small">{t('No rules yet. Add one to scale winners or stop losers automatically.')}</p>}
        {autoRules.map((r, i) => (
          <div key={r.id ?? i} className="ad-rule">
            <div className="ad-row ad-wrap ad-row-between">
              <label className="ad-check"><input type="checkbox" checked={r.enabled !== false} onChange={e => setRule(i, { enabled: e.target.checked })} /> <b>{r.name}</b></label>
              <span className="ad-muted ad-small">{t(METRIC_LABEL[r.metric] ?? r.metric)} {r.operator} {r.threshold} · {r.window_days ?? 7} {t('days')} · {t(RULE_KINDS.find(k => k.value === r.kind)?.label ?? r.kind)}{r.change_percent ? ` ${r.change_percent}%` : ''}{r.source === 'ai' ? ` · ${t('suggested by AI')}` : ''}</span>
              <div className="ad-row">
                <button className="ad-link" onClick={() => setOpen(open === i ? null : i)}>{t(open === i ? 'Hide details' : 'Edit details')}</button>
                <button className="ad-icon-btn" aria-label={t('Delete')} onClick={() => set({ automation_rules: autoRules.filter((_, j) => j !== i) })}><Trash2 size={14} /></button>
              </div>
            </div>
            {open === i && (
              <div className="ad-grid">
                <label className="ad-field"><span>{t('Name')}</span><input value={r.name} maxLength={120} onChange={e => setRule(i, { name: e.target.value })} /></label>
                <label className="ad-field"><span>{t('Action')}</span><select value={r.kind} onChange={e => setRule(i, { kind: e.target.value as AutomationRule['kind'] })}>{RULE_KINDS.map(k => <option key={k.value} value={k.value}>{t(k.label)}</option>)}</select></label>
                <label className="ad-field"><span>{t('Applies to')}</span><select value={r.level} onChange={e => setRule(i, { level: e.target.value as AutomationRule['level'] })}><option value="campaign">{t('Campaigns')}</option><option value="adset">{t('Ad sets')}</option><option value="ad">{t('Ads')}</option></select></label>
                <label className="ad-field"><span>{t('If')}</span><select value={r.metric} onChange={e => setRule(i, { metric: e.target.value })}>{METRICS.map(m => <option key={m} value={m}>{t(METRIC_LABEL[m])}{CRM_METRICS.has(m) ? ' (CRM)' : ''}</option>)}</select></label>
                <label className="ad-field"><span>{t('Operator')}</span><select value={r.operator} onChange={e => setRule(i, { operator: e.target.value as AutomationRule['operator'] })}>{['>', '>=', '<', '<='].map(o => <option key={o} value={o}>{o}</option>)}</select></label>
                <label className="ad-field"><span>{t('Value')}</span><input type="number" value={r.threshold} onChange={e => setRule(i, { threshold: Number(e.target.value) })} /></label>
                <label className="ad-field"><span>{t('For (days)')}</span><input type="number" min={1} max={90} value={r.window_days ?? 7} onChange={e => setRule(i, { window_days: Number(e.target.value) })} /></label>
                {r.kind !== 'stop_loss' && <label className="ad-field"><span>{t('Change %')}</span><input type="number" min={1} max={100} value={r.change_percent ?? ''} onChange={e => setRule(i, { change_percent: num(e.target.value) })} /></label>}
                <label className="ad-field"><span>{t('Minimum spend')}</span><input type="number" min={0} value={r.min_spend ?? ''} onChange={e => setRule(i, { min_spend: e.target.value === '' ? undefined : Number(e.target.value) })} /></label>
              </div>
            )}
          </div>
        ))}
      </section>

      <div className="ad-two-col">
        <section className="ad-card ad-stack-sm">
          <h3>{t('Lead quality and sales')} <span className="ad-src ad-src-crm">CRM</span></h3>
          <p className="ad-muted ad-small">{t('Tie ad performance to what your sales team sees in the CRM.')}</p>
          <label className="ad-check"><input type="checkbox" checked={!!rules.crm_quality} onChange={e => set({ crm_quality: e.target.checked ? { min_qualified_rate: 30, min_leads: 10, budget_cut_percent: 20, window_days: 7 } : null })} /> {t('Cut spend when leads do not turn into qualified leads')}</label>
          {rules.crm_quality && (
            <div className="ad-grid">
              <label className="ad-field"><span>{t('Minimum qualified rate %')}</span><input type="number" min={0} max={100} value={crm.min_qualified_rate ?? ''} onChange={e => set({ crm_quality: { ...crm, min_qualified_rate: Number(e.target.value) } })} /></label>
              <label className="ad-field"><span>{t('After at least (leads)')}</span><input type="number" min={1} value={crm.min_leads ?? ''} onChange={e => set({ crm_quality: { ...crm, min_leads: Number(e.target.value) } })} /></label>
              <label className="ad-field"><span>{t('Budget cut %')}</span><input type="number" min={1} max={100} value={crm.budget_cut_percent ?? ''} onChange={e => set({ crm_quality: { ...crm, budget_cut_percent: Number(e.target.value) } })} /></label>
              <label className="ad-field"><span>{t('Window (days)')}</span><input type="number" min={3} max={90} value={crm.window_days ?? ''} onChange={e => set({ crm_quality: { ...crm, window_days: Number(e.target.value) } })} /></label>
            </div>
          )}
        </section>
        <section className="ad-card ad-stack-sm">
          <h3>{t('Agent permissions')}</h3>
          <p className="ad-muted ad-small">{t('Choose what the agent may do automatically · everything else needs your approval.')}</p>
          <div className="ad-perm-grid">
            {KINDS.map(k => (
              <label key={k.value} className="ad-check">
                <input type="checkbox" checked={rules.auto_actions.includes(k.value)} onChange={e => set({ auto_actions: e.target.checked ? [...rules.auto_actions, k.value] : rules.auto_actions.filter(x => x !== k.value) })} />
                {t(k.label)}
              </label>
            ))}
          </div>
          <label className="ad-check"><input type="checkbox" checked={!!rules.allow_create_campaigns} onChange={e => set({ allow_create_campaigns: e.target.checked })} /> {t('Allow the agent to create campaigns (always paused)')}</label>
        </section>
      </div>

      <details className="ad-card ad-details">
        <summary>{t('Advanced rules')}</summary>
        <div className="ad-grid ad-pad-top">
          <label className="ad-field"><span>{t('Minimum results before deciding')}</span><input type="number" min={0} value={rules.min_results_for_decision} onChange={e => set({ min_results_for_decision: Number(e.target.value) })} /></label>
          <label className="ad-field"><span>{t('Minimum impressions before deciding')}</span><input type="number" min={0} value={rules.min_impressions_for_decision} onChange={e => set({ min_impressions_for_decision: Number(e.target.value) })} /></label>
          <label className="ad-field"><span>{t('Wait between changes (hours)')}</span><input type="number" min={0} max={720} value={rules.cooldown_hours} onChange={e => set({ cooldown_hours: Number(e.target.value) })} /></label>
          <label className="ad-field"><span>{t('Learning phase (days)')}</span><input type="number" min={0} max={30} value={rules.learning_phase_days} onChange={e => set({ learning_phase_days: Number(e.target.value) })} /></label>
          <label className="ad-field"><span>{t('Max budget increase per step %')}</span><input type="number" min={0} max={100} value={rules.max_budget_increase_percent} onChange={e => set({ max_budget_increase_percent: Number(e.target.value) })} /></label>
          <label className="ad-field"><span>{t('Max budget decrease per step %')}</span><input type="number" min={0} max={100} value={rules.max_budget_decrease_percent} onChange={e => set({ max_budget_decrease_percent: Number(e.target.value) })} /></label>
          <label className="ad-field"><span>{t('Minimum spend before pausing')}</span><input type="number" min={0} value={rules.min_spend_before_pause ?? ''} onChange={e => set({ min_spend_before_pause: num(e.target.value) })} /></label>
          <label className="ad-field"><span>{t('Target cost per result')}</span><input type="number" min={0} value={rules.target_cost_per_result ?? ''} onChange={e => set({ target_cost_per_result: num(e.target.value) })} /></label>
        </div>
      </details>

      <ErrorNote error={error} />
      <div className="ad-savebar">
        <span className="ad-muted ad-small">{dirty ? t('You have unsaved changes.') : t('All changes saved.')}</span>
        <button className="ad-btn ad-btn-primary" onClick={save} disabled={busy || !dirty}><Save size={15} /> {busy ? t('Saving…') : t('Save rules')}</button>
      </div>
    </div>
  )
}
