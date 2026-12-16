import React from 'react'
import { ArrowDownRight, ArrowUp, BarChart3, CalendarDays, Check, CirclePause, Clock, Coins, Copy, Layers, OctagonX, Pause, Pencil, Play, Plus, Save, Settings2, ShieldCheck, SlidersHorizontal, Target, Trash2, Users, UsersRound, Zap, type LucideIcon } from 'lucide-react'
import { RobotArt } from './art'
import { translateText as t } from '../../i18n/display'
import { showToast } from '../../utils/toast'
import { adsApi, type Account, type ActionKind, type AutomationRule, type Mode, type Rules } from './api'
import { ErrorNote, Modal, Switch, errorText, formatMoney, formatNumber } from './shared'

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
const KINDS: { value: ActionKind; label: string; icon: LucideIcon }[] = [
  { value: 'pause_ad', icon: Pause, label: 'Pause ads' }, { value: 'pause_adset', icon: Pause, label: 'Pause ad sets' }, { value: 'pause_campaign', icon: Pause, label: 'Pause campaigns' },
  { value: 'activate', icon: Play, label: 'Turn on' }, { value: 'update_budget', icon: SlidersHorizontal, label: 'Change budgets' }, { value: 'update_settings', icon: Settings2, label: 'Change settings' },
  { value: 'audience_edit', icon: Users, label: 'Edit audiences' }, { value: 'duplicate', icon: Copy, label: 'Duplicate (A/B tests)' }, { value: 'create', icon: Plus, label: 'Create campaigns and ads' },
  { value: 'add_rule', icon: Zap, label: 'Add rules' },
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

const LOOK: Record<AutomationRule['kind'], { icon: LucideIcon; tone: string; title: string; lead: string }> = {
  scale: { icon: Layers, tone: 'ok', title: 'Scale campaigns', lead: 'Scale the winning campaign when:' },
  increase: { icon: ArrowUp, tone: 'ok', title: 'Increase budget', lead: 'Raise the budget when:' },
  decrease: { icon: ArrowDownRight, tone: 'warn', title: 'Decrease budget', lead: 'Lower the budget when:' },
  stop_loss: { icon: CirclePause, tone: 'bad', title: 'Stop loss', lead: 'Stop the ad when:' },
  crm_quality: { icon: UsersRound, tone: 'ok', title: 'CRM lead quality', lead: 'Lower the budget when:' },
}
const MAIN_KINDS = ['scale', 'increase', 'decrease', 'stop_loss'] as const
const MONEY_METRICS = new Set(['cost_per_result', 'cpm', 'spend', 'cost_per_qualified_lead', 'cost_per_customer'])
const SIGN: Record<string, string> = { '>': 'more than', '>=': 'at least', '<': 'less than', '<=': 'at most' }

/** A rule the workspace has not added yet. Amounts come from its own limits; without one the value stays 0 and the rule stays off. */
function suggested(kind: (typeof MAIN_KINDS)[number], rules: Rules): AutomationRule {
  const cap = rules.max_cost_per_result ?? rules.target_cost_per_result ?? 0
  const base = { window_days: 3, enabled: false, source: 'user' as const, name: LOOK[kind].title, kind }
  if (kind === 'scale') return { ...base, level: 'campaign', metric: 'cost_per_result', operator: '<=', threshold: rules.target_cost_per_result ?? cap, change_percent: 20 }
  if (kind === 'increase') return { ...base, level: 'adset', metric: 'roas', operator: '>=', threshold: 3, change_percent: 20 }
  if (kind === 'decrease') return { ...base, level: 'adset', metric: 'cost_per_result', operator: '>=', threshold: cap, change_percent: 20 }
  return { ...base, level: 'ad', metric: 'cost_per_result', operator: '>=', threshold: Math.round(cap * 1.3) }
}

const num = (s: string) => (s === '' ? null : Number(s))

export function RulesTab({ account, onRulesChanged }: { account: Account; onRulesChanged?: (r: Rules) => void }) {
  const [rules, setRules] = React.useState<Rules | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [dirty, setDirty] = React.useState(false)
  const [error, setError] = React.useState('')
  const [editing, setEditing] = React.useState<{ index: number | null; rule: AutomationRule } | null>(null)
  const [limits, setLimits] = React.useState<Rules | null>(null)

  React.useEffect(() => { adsApi.rules(account.id).then(setRules).catch(e => setError(errorText(e))) }, [account.id])
  if (!rules) return error ? <ErrorNote error={error} /> : <p className="ad-muted">{t('Loading…')}</p>

  const set = (patch: Partial<Rules>) => { setRules(r => (r ? { ...r, ...patch } : r)); setDirty(true) }
  const autoRules = rules.automation_rules ?? []
  const setRule = (i: number, patch: Partial<AutomationRule>) => set({ automation_rules: autoRules.map((r, j) => (j === i ? { ...r, ...patch } : r)) })
  const crm = rules.crm_quality ?? {}

  /** Saves every rule setting at once; the dialogs pass the page's rules with their own edits on top. */
  const save = async (next: Rules) => {
    setBusy(true)
    setError('')
    try {
      const { kill_switch: _k, ...body } = next
      const saved = await adsApi.saveRules(account.id, body)
      setRules(saved)
      setDirty(false)
      onRulesChanged?.(saved)
      setEditing(null)
      setLimits(null)
      showToast.success(t('Rules saved.'))
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }
  const kill = async (on: boolean) => {
    if (on && !window.confirm(t('Stop all automatic optimization for this account now?'))) return
    setBusy(true)
    try { const r = await adsApi.killSwitch(account.id, on); setRules(r); onRulesChanged?.(r) } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }

  const edit = (index: number | null, rule: AutomationRule) => { setError(''); setEditing({ index, rule }) }
  const turnOn = (i: number, on: boolean) => {
    if (on && !(autoRules[i].threshold > 0)) { edit(i, autoRules[i]); showToast.error(t('Set the value of this rule before turning it on.')); return }
    setRule(i, { enabled: on })
  }
  const addRule = (rule: AutomationRule, on: boolean) => {
    if (on && rule.threshold > 0) set({ automation_rules: [...autoRules, { ...rule, enabled: true }] })
    else edit(null, { ...rule, enabled: false })
  }
  const setDraft = (patch: Partial<AutomationRule>) => setEditing(e => e && { ...e, rule: { ...e.rule, ...patch } })
  const saveRule = () => editing && save({ ...rules, automation_rules: editing.index === null ? [...autoRules, editing.rule] : autoRules.map((r, j) => (j === editing.index ? editing.rule : r)) })
  const setLimit = (patch: Partial<Rules>) => setLimits(l => l && { ...l, ...patch })
  const cards: { rule: AutomationRule; index: number | null }[] = [
    ...autoRules.map((rule, index) => ({ rule, index })),
    ...MAIN_KINDS.filter(k => !autoRules.some(r => r.kind === k)).map(k => ({ rule: suggested(k, rules), index: null })),
  ].sort((a, b) => Object.keys(LOOK).indexOf(a.rule.kind) - Object.keys(LOOK).indexOf(b.rule.kind))
  const limit = (label: string, Icon: LucideIcon, key: 'max_daily_budget' | 'monthly_budget_cap' | 'max_cost_per_result') => (
    <label className="ad-limit">
      <Icon size={26} aria-hidden="true" /><span>{t(label)}</span>
      <span className="ad-inline-num" dir="ltr">{account.currency}<input type="number" min={0} placeholder="—" aria-label={`${t(label)} (${account.currency})`} value={rules[key] ?? ''} style={{ width: `${Math.max(3, String(rules[key] ?? '').length + 1)}ch` }} onChange={e => set({ [key]: num(e.target.value) })} /><Pencil size={12} aria-hidden="true" /></span>
    </label>
  )
  const advanced = (label: string, Icon: LucideIcon, key: 'min_results_for_decision' | 'cooldown_hours' | 'learning_phase_days', unit: string, max?: number) => (
    <label className="ad-tile">
      <Icon size={22} aria-hidden="true" /><span>{t(label)}</span>
      <span className="ad-inline-num"><input type="number" min={0} max={max} value={rules[key]} style={{ width: `${String(rules[key]).length + 1.5}ch` }} onChange={e => set({ [key]: Number(e.target.value) })} />{t(unit)}</span>
    </label>
  )
  const saveLabel = <><Save size={15} /> {busy ? t('Saving…') : t('Save rules')}</>
  // Shown in the status line on wide screens and as a bar at the bottom on narrow ones; CSS picks one.
  const saveControls = (
    <>
      <span className="ad-muted ad-small">{t('You have unsaved changes.')}</span>
      <button className="ad-btn ad-btn-primary" onClick={() => void save(rules)} disabled={busy}>{saveLabel}</button>
    </>
  )
  const dialogFoot = (onCancel: () => void, onSave: () => void) => (
    <div className="ad-row ad-end-row ad-modal-foot">
      <button className="ad-btn" onClick={onCancel}>{t('Cancel')}</button>
      <button className="ad-btn ad-btn-primary" onClick={onSave} disabled={busy}>{saveLabel}</button>
    </div>
  )

  return (
    <div className="ad-stack">
      <section className="ad-card ad-mode-hero">
        <RobotArt size={132} />
        <div className="ad-mode-title">
          <h2>{t('Agent mode')}</h2>
          <p className="ad-muted">{t('Choose how independent the agent is in managing your ads.')}</p>
        </div>
        <div className="ad-modes" role="radiogroup" aria-label={t('Agent mode')}>
          {MODES.map(m => (
            <button key={m.value} type="button" role="radio" aria-checked={rules.mode === m.value} className={`ad-mode ${rules.mode === m.value ? 'is-active' : ''}`} onClick={() => set({ mode: m.value })}>
              <i className="ad-tick">{rules.mode === m.value && <Check size={13} strokeWidth={3.5} />}</i><b>{t(m.title)}</b><span className="ad-muted ad-small">{t(m.text)}</span>
              {m.tag && <span className="ad-mode-tag">{t(m.tag)}</span>}
            </button>
          ))}
        </div>
      </section>

      <div className={`ad-banner ${rules.kill_switch ? 'ad-banner-bad' : 'ad-banner-ok'}`}>
        <span>{rules.kill_switch ? t('Automatic optimization is stopped (kill switch on). The agent only recommends.') : rules.mode === 'analysis_only' ? t('The agent is in assistant mode: it analyses and recommends only.') : t('Automatic optimization is running within your rules.')}</span>
        {rules.kill_switch
          ? <button className="ad-btn" disabled={busy} onClick={() => kill(false)}><Play size={15} /> {t('Resume automatic optimization')}</button>
          : <button className="ad-btn ad-btn-danger" disabled={busy} onClick={() => kill(true)}><OctagonX size={15} /> {t('Stop automatic optimization now')}</button>}
        {dirty && <div className="ad-savetop">{saveControls}</div>}
      </div>

      <div className="ad-rules-two">
        <section className="ad-card ad-split-card">
          <div className="ad-split-title"><ShieldCheck size={30} aria-hidden="true" /><div><h3>{t('Risk level')}</h3><p className="ad-muted ad-small">{t('How bold the agent is when it decides.')}</p></div></div>
          <div className="ad-modes" role="radiogroup" aria-label={t('Risk level')}>
            {RISKS.map(r => {
              const on = (rules.risk_level ?? 'medium') === r.value
              return <button key={r.value} type="button" role="radio" aria-checked={on} className={`ad-mode ad-mode-sm ${on ? 'is-active' : ''}`} onClick={() => set({ risk_level: r.value })}>{on && <i className="ad-tick"><Check size={13} strokeWidth={3.5} /></i>}<b>{t(r.title)}</b><span className="ad-muted ad-small">{t(r.text)}</span></button>
            })}
          </div>
        </section>
        <section className="ad-card ad-split-card">
          <div className="ad-split-title"><Coins size={30} aria-hidden="true" /><h3>{t('Budget and spend limits')}</h3></div>
          <div className="ad-limits">{limit('Monthly cap', CalendarDays, 'monthly_budget_cap')}{limit('Daily cap', CalendarDays, 'max_daily_budget')}{limit('Max cost per result', Target, 'max_cost_per_result')}</div>
        </section>
      </div>

      <section className="ad-card ad-stack-sm">
        <div className="ad-row ad-row-between ad-wrap">
          <h3 className="ad-h-icon"><BarChart3 size={24} aria-hidden="true" />{t('Performance and campaign rules')}</h3>
          <button className="ad-btn" onClick={() => addRule({ name: t('New rule'), kind: 'stop_loss', level: 'ad', metric: 'cost_per_result', operator: '>=', threshold: 0, window_days: 3 }, false)}><Plus size={15} /> {t('New rule')}</button>
        </div>
        <div className="ad-rule-grid">
          {cards.map(({ rule: r, index }) => {
            const look = LOOK[r.kind] ?? LOOK.stop_loss
            const preset = r.name === look.title || MAIN_KINDS.some(k => LOOK[k].title === r.name)
            const value = MONEY_METRICS.has(r.metric) ? formatMoney(r.threshold, account.currency) : r.metric === 'ctr' || r.metric === 'qualified_rate' ? `${formatNumber(r.threshold, 2)}%` : formatNumber(r.threshold, 2)
            const title = preset ? t(look.title) : r.name
            return (
              <article key={r.id ?? `${r.kind}-${index ?? 'new'}`} className={`ad-rulecard is-${look.tone}`}>
                <div className="ad-rulecard-head"><look.icon size={26} aria-hidden="true" /><b>{title}</b><Switch checked={index !== null && r.enabled !== false} label={title} onChange={v => (index === null ? addRule(r, v) : turnOn(index, v))} /></div>
                <p>{t(look.lead)}</p>
                <ul>
                  <li>{t(METRIC_LABEL[r.metric] ?? r.metric)} {t(SIGN[r.operator])} <bdi>{r.threshold > 0 ? value : '—'}</bdi></li>
                  <li>{t('For')} {r.window_days ?? 7} {t('days')}</li>
                  {!!r.change_percent && r.kind !== 'stop_loss' && <li>{t(r.kind === 'decrease' || r.kind === 'crm_quality' ? 'Lower by' : 'Raise by')} <bdi dir="ltr">{r.change_percent}%</bdi></li>}
                </ul>
                <div className="ad-row ad-row-between">
                  <button className="ad-link" onClick={() => edit(index, r)}>{t('Edit details')}</button>
                  {index !== null && r.source === 'ai' && <small className="ad-muted">{t('suggested by AI')}</small>}
                  {index !== null && <button className="ad-dots" aria-label={`${t('Delete')} ${title}`} onClick={() => set({ automation_rules: autoRules.filter((_, j) => j !== index) })}><Trash2 size={15} /></button>}
                </div>
              </article>
            )
          })}
        </div>
      </section>

      <div className="ad-rules-three">
        <section className="ad-card ad-stack-sm">
          <div className="ad-split-title"><SlidersHorizontal size={28} aria-hidden="true" /><div><h3>{t('Advanced rules')}</h3><p className="ad-muted ad-small">{t('Set the review periods and general limits.')}</p></div></div>
          <div className="ad-tiles">{advanced('Minimum results', BarChart3, 'min_results_for_decision', 'results')}{advanced('Wait between changes', Clock, 'cooldown_hours', 'hours', 720)}{advanced('Learning phase', CalendarDays, 'learning_phase_days', 'days', 30)}</div>
          <button type="button" className="ad-more-btn" aria-haspopup="dialog" onClick={() => { setError(''); setLimits(rules) }}>{t('More limits')} <SlidersHorizontal size={15} aria-hidden="true" /></button>
        </section>

        <section className="ad-card ad-stack-sm">
          <div className="ad-split-title"><ShieldCheck size={28} aria-hidden="true" /><div><h3>{t('Agent permissions')}</h3><p className="ad-muted ad-small">{t('Choose what the agent may do automatically · everything else needs your approval.')}</p></div></div>
          <div className="ad-tiles ad-tiles-5">
            {KINDS.map(k => (
              <div key={k.value} className="ad-tile"><k.icon size={20} aria-hidden="true" /><span>{t(k.label)}</span>
                <Switch label={t(k.label)} checked={rules.auto_actions.includes(k.value)} onChange={v => set({ auto_actions: v ? [...rules.auto_actions, k.value] : rules.auto_actions.filter(x => x !== k.value) })} /></div>
            ))}
          </div>
          <label className="ad-check ad-small"><input type="checkbox" checked={!!rules.allow_create_campaigns} onChange={e => set({ allow_create_campaigns: e.target.checked })} /> {t('Allow the agent to create campaigns (always paused)')}</label>
        </section>

        <section className="ad-card ad-stack-sm">
          <div className="ad-split-title">
            <UsersRound size={28} aria-hidden="true" /><div className="ad-grow"><h3>{t('Lead quality and sales')}</h3><p className="ad-muted ad-small">{t('Tie ad performance to what your sales team sees in the CRM.')}</p></div>
            <Switch label={t('Lead quality and sales')} checked={!!rules.crm_quality} onChange={v => set({ crm_quality: v ? { min_qualified_rate: 30, min_leads: 10, budget_cut_percent: 20, window_days: 7 } : null })} />
          </div>
          <p className="ad-small">{t('Cut spend when leads do not turn into qualified leads')}</p>
          {rules.crm_quality && (
            <div className="ad-wiz-2">
              <label className="ad-field"><span>{t('Minimum qualified rate %')}</span><input type="number" min={0} max={100} value={crm.min_qualified_rate ?? ''} onChange={e => set({ crm_quality: { ...crm, min_qualified_rate: Number(e.target.value) } })} /></label>
              <label className="ad-field"><span>{t('After at least (leads)')}</span><input type="number" min={1} value={crm.min_leads ?? ''} onChange={e => set({ crm_quality: { ...crm, min_leads: Number(e.target.value) } })} /></label>
              <label className="ad-field"><span>{t('Budget cut %')}</span><input type="number" min={1} max={100} value={crm.budget_cut_percent ?? ''} onChange={e => set({ crm_quality: { ...crm, budget_cut_percent: Number(e.target.value) } })} /></label>
              <label className="ad-field"><span>{t('Window (days)')}</span><input type="number" min={3} max={90} value={crm.window_days ?? ''} onChange={e => set({ crm_quality: { ...crm, window_days: Number(e.target.value) } })} /></label>
            </div>
          )}
        </section>
      </div>

      <ErrorNote error={editing || limits ? '' : error} />
      {dirty && (
        <div className="ad-savebar">
          {saveControls}
        </div>
      )}

      {editing && (
        <Modal title={editing.index === null ? 'New rule' : 'Edit the rule'} onClose={() => setEditing(null)} wide>
          <div className="ad-grid">
            <label className="ad-field"><span>{t('Name')}</span><input value={editing.rule.name} maxLength={120} onChange={e => setDraft({ name: e.target.value })} /></label>
            <label className="ad-field"><span>{t('Action')}</span><select value={editing.rule.kind} onChange={e => setDraft({ kind: e.target.value as AutomationRule['kind'] })}>{RULE_KINDS.map(k => <option key={k.value} value={k.value}>{t(k.label)}</option>)}</select></label>
            <label className="ad-field"><span>{t('Applies to')}</span><select value={editing.rule.level} onChange={e => setDraft({ level: e.target.value as AutomationRule['level'] })}><option value="campaign">{t('Campaigns')}</option><option value="adset">{t('Ad sets')}</option><option value="ad">{t('Ads')}</option></select></label>
            <label className="ad-field"><span>{t('If')}</span><select value={editing.rule.metric} onChange={e => setDraft({ metric: e.target.value })}>{METRICS.map(m => <option key={m} value={m}>{t(METRIC_LABEL[m])}{CRM_METRICS.has(m) ? ' (CRM)' : ''}</option>)}</select></label>
            <label className="ad-field"><span>{t('Operator')}</span><select value={editing.rule.operator} onChange={e => setDraft({ operator: e.target.value as AutomationRule['operator'] })}>{['>', '>=', '<', '<='].map(o => <option key={o} value={o}>{t(SIGN[o])}</option>)}</select></label>
            <label className="ad-field"><span>{t('Value')}</span><input type="number" min={0} value={editing.rule.threshold} onChange={e => setDraft({ threshold: Number(e.target.value), ...(Number(e.target.value) > 0 ? {} : { enabled: false }) })} /></label>
            <label className="ad-field"><span>{t('For (days)')}</span><input type="number" min={1} max={90} value={editing.rule.window_days ?? 7} onChange={e => setDraft({ window_days: Number(e.target.value) })} /></label>
            {editing.rule.kind !== 'stop_loss' && <label className="ad-field"><span>{t('Change %')}</span><input type="number" min={1} max={100} value={editing.rule.change_percent ?? ''} onChange={e => setDraft({ change_percent: num(e.target.value) })} /></label>}
            <label className="ad-field"><span>{t('Minimum spend')}</span><input type="number" min={0} value={editing.rule.min_spend ?? ''} onChange={e => setDraft({ min_spend: e.target.value === '' ? undefined : Number(e.target.value) })} /></label>
          </div>
          <ErrorNote error={error} />
          {dialogFoot(() => setEditing(null), saveRule)}
        </Modal>
      )}
      {limits && (
        <Modal title="More limits" onClose={() => setLimits(null)} wide>
          <div className="ad-grid">
            <label className="ad-field"><span>{t('Minimum impressions before deciding')}</span><input type="number" min={0} value={limits.min_impressions_for_decision} onChange={e => setLimit({ min_impressions_for_decision: Number(e.target.value) })} /></label>
            <label className="ad-field"><span>{t('Max budget increase per step %')}</span><input type="number" min={0} max={100} value={limits.max_budget_increase_percent} onChange={e => setLimit({ max_budget_increase_percent: Number(e.target.value) })} /></label>
            <label className="ad-field"><span>{t('Max budget decrease per step %')}</span><input type="number" min={0} max={100} value={limits.max_budget_decrease_percent} onChange={e => setLimit({ max_budget_decrease_percent: Number(e.target.value) })} /></label>
            <label className="ad-field"><span>{t('Minimum spend before pausing')}</span><input type="number" min={0} value={limits.min_spend_before_pause ?? ''} onChange={e => setLimit({ min_spend_before_pause: num(e.target.value) })} /></label>
            <label className="ad-field"><span>{t('Target cost per result')}</span><input type="number" min={0} value={limits.target_cost_per_result ?? ''} onChange={e => setLimit({ target_cost_per_result: num(e.target.value) })} /></label>
          </div>
          <ErrorNote error={error} />
          {dialogFoot(() => setLimits(null), () => void save(limits))}
        </Modal>
      )}
    </div>
  )
}
