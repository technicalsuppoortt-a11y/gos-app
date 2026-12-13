import React from 'react'
import { Bot, Check, History, Undo2, Paperclip, Pencil, Plus, Send, Trash2, X } from 'lucide-react'
import { translateText as t } from '../../i18n/display'
import { showToast } from '../../utils/toast'
import { adsApi, type Account, type ChatMessage, type Conversation, type ExecutionLog, type Media, type Recommendation, type RevertPreview } from './api'
import { GosApiError } from '../../backend/gosTransport'
import { EmptyState, ErrorNote, KpiGrid, Modal, errorText, formatDate, formatMoney, formatNumber, type PeriodState } from './shared'
import { AgentImpactSection, useAgentImpact } from './AgentImpact'

const ACTION_LABEL: Record<string, string> = {
  set_status: 'Status change', update_budget: 'Budget change', rename: 'Rename', update_settings: 'Settings change', duplicate: 'Duplicate',
  pause_ad: 'Pause', activate: 'Activate', create_campaign: 'New campaign', create_ad_set: 'New ad set', create_ad: 'New ad',
  create_creative: 'New creative', create_message_campaign: 'New message campaign', send_message: 'Paid message', add_rule: 'New rule',
}
const STATUS_PILL: Record<string, string> = { pending: 'ad-pill-warn', executed: 'ad-pill-ok', failed: 'ad-pill-bad', rejected: 'ad-pill-muted', blocked: 'ad-pill-bad', expired: 'ad-pill-muted', approved: 'ad-pill-ok', executing: 'ad-pill-warn' }

export function AgentTab({ account, period, seed, onSeedUsed }: { account: Account; period: PeriodState; seed: string; onSeedUsed: () => void }) {
  const { impact, error: impactError, reload: reloadImpact } = useAgentImpact(account, period)
  const [recs, setRecs] = React.useState<Recommendation[] | null>(null)
  const [logs, setLogs] = React.useState<ExecutionLog[]>([])
  const [error, setError] = React.useState('')
  const [explain, setExplain] = React.useState<Recommendation | null>(null)
  const [showLog, setShowLog] = React.useState(false)
  const [pane, setPane] = React.useState<'chat' | 'recs' | 'log'>('chat')

  const refresh = () => { loadRecs(); reloadImpact() }
  const loadRecs = React.useCallback(() => {
    adsApi.recommendations({ account_id: account.id }).then(setRecs).catch(e => { setRecs([]); setError(errorText(e)) })
    adsApi.logs(account.id).then(setLogs).catch(() => undefined)
  }, [account.id])
  React.useEffect(() => { loadRecs() }, [loadRecs])

  const decide = async (rec: Recommendation, decision: 'approve' | 'reject', params?: Record<string, unknown>) => {
    try {
      const updated = await adsApi.decideWithParams(rec.id, decision, params)
      setRecs(list => (list ?? []).map(r => (r.id === updated.id ? updated : r)))
      showToast.success(t(decision === 'approve' ? 'Approved.' : 'Rejected.'))
      loadRecs()
    } catch (e) { setError(errorText(e)) }
  }

  const previews = useRevertPreviews(logs)
  const weekAgo = Date.now() - 7 * 864e5
  const recent = logs.filter(l => l.created_at && new Date(l.created_at).getTime() > weekAgo)
  const pending = (recs ?? []).filter(r => r.status === 'pending')
  return (
    <div className="ad-stack">
      <KpiGrid items={[
        { label: 'Agent actions', value: formatNumber(impact?.totals.agent_actions ?? null), hint: impact ? `${formatNumber(impact.totals.auto_executed)} ${t('automatic')} · ${formatNumber(impact.totals.approved)} ${t('approved')}` : undefined },
        { label: 'Estimated spend saved', value: formatMoney(impact?.totals.estimated_spend_saved ?? null, account.currency), hint: impact?.totals.estimated_extra_spend ? `+${formatMoney(impact.totals.estimated_extra_spend, account.currency)} ${t('extra spend on winners')}` : t('estimate') },
        { label: 'Opportunities found', value: formatNumber(pending.length), hint: t('need a decision') },
        { label: 'Failed changes', value: formatNumber(recent.filter(l => l.status === 'failed').length), hint: t('last 7 days') },
      ]} />
      <ErrorNote error={error} />
      <div className="ad-tabs ad-tabs-sm ad-mobile-only" role="tablist" aria-label={t('Agent sections')}>
        {([['chat', 'Chat'], ['recs', 'Recommendations'], ['log', 'Activity']] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" className="ad-tab" aria-selected={pane === k} onClick={() => setPane(k)}>
            {t(l)}{k === 'recs' && pending.length ? ` (${pending.length})` : ''}
          </button>
        ))}
      </div>
      <div className={`ad-agent-grid ad-pane-${pane}`}>
        <Chat account={account} seed={seed} onSeedUsed={onSeedUsed} onExplain={setExplain} onChanged={loadRecs} />
        <div className="ad-stack">
          <section className="ad-card ad-stack-sm ad-p-recs">
            <div className="ad-row ad-row-between"><h3>{t('Top recommendations')}</h3><span className="ad-pill ad-pill-warn">{pending.length} {t('new')}</span></div>
            {recs === null && <p className="ad-muted">{t('Loading…')}</p>}
            {recs && pending.length === 0 && <p className="ad-muted ad-small">{t('No open recommendations. The agent checks your account every day.')}</p>}
            {pending.slice(0, 6).map(r => <RecCard key={r.id} rec={r} onDecide={decide} onExplain={() => setExplain(r)} />)}
          </section>
          <section className="ad-card ad-stack-sm ad-p-log">
            <div className="ad-row ad-row-between"><h3>{t('Latest actions')}</h3><button className="ad-link" onClick={() => setShowLog(true)}><History size={14} /> {t('Full log')}</button></div>
            {logs.length === 0 && <p className="ad-muted ad-small">{t('Nothing has been changed yet.')}</p>}
            <ul className="ad-timeline">
              {logs.slice(0, 6).map(l => (
                <li key={l.id}>
                  <span className={`ad-pill ${l.status === 'succeeded' ? 'ad-pill-ok' : l.status === 'failed' ? 'ad-pill-bad' : 'ad-pill-warn'}`}>{t(l.status)}</span>
                  <span className="ad-grow">{t(ACTION_LABEL[l.action] ?? l.action)} · {l.target_meta_id ?? ''}<span className="ad-block ad-muted ad-small">{t(l.source === 'auto' ? 'Automatic' : l.source === 'approval' ? 'Approved by you' : 'By a person')} · {formatDate(l.created_at)}{logNote(l)}</span></span>
                  <UndoButton log={l} preview={previews[l.id]} onDone={refresh} />
                </li>
              ))}
            </ul>
          </section>
          <AgentImpactSection impact={impact} error={impactError} currency={account.currency} className="ad-p-recs" />
        </div>
      </div>
      {explain && <ExplainDialog rec={explain} onClose={() => setExplain(null)} />}
      {showLog && <LogDialog logs={logs} previews={previews} onClose={() => setShowLog(false)} onChanged={refresh} />}
    </div>
  )
}

function RecCard({ rec, onDecide, onExplain, compact }: { rec: Recommendation; onDecide: (r: Recommendation, d: 'approve' | 'reject', p?: Record<string, unknown>) => Promise<void> | void; onExplain: () => void; compact?: boolean }) {
  const [editing, setEditing] = React.useState(false)
  const [params, setParams] = React.useState<Record<string, unknown>>(rec.params ?? {})
  const [busy, setBusy] = React.useState(false)
  const act = async (d: 'approve' | 'reject', p?: Record<string, unknown>) => { setBusy(true); try { await onDecide(rec, d, p) } finally { setBusy(false); setEditing(false) } }
  const editable = Object.entries(params).filter(([, val]) => ['string', 'number', 'boolean'].includes(typeof val))
  return (
    <article className={`ad-rec ${compact ? 'ad-rec-compact' : ''}`}>
      <div className="ad-row ad-row-between ad-wrap">
        <b>{rec.proposal || t(ACTION_LABEL[rec.action] ?? rec.action)}</b>
        <span className={`ad-pill ${STATUS_PILL[rec.status] ?? 'ad-pill-muted'}`}>{t(rec.status)}</span>
      </div>
      <ul className="ad-rec-facts">
        <li><span>{t('Noticed')}:</span> {rec.observation || rec.reason}</li>
        {rec.expected_impact && <li><span>{t('Impact')}:</span> {rec.expected_impact}</li>}
        <li><span>{t('Approval')}:</span> {rec.needs_approval === false ? t('No (within your rules)') : t('Yes')}{rec.confidence ? ` · ${t('confidence')}: ${t(rec.confidence)}` : ''}</li>
      </ul>
      {editing && (
        <div className="ad-grid">
          {editable.length === 0 && <p className="ad-muted ad-small">{t('This proposal has nothing to edit.')}</p>}
          {editable.map(([key, val]) => (
            <label className="ad-field" key={key}>
              <span>{key}</span>
              {typeof val === 'boolean'
                ? <input type="checkbox" checked={Boolean(params[key])} onChange={e => setParams(p => ({ ...p, [key]: e.target.checked }))} />
                : <input type={typeof val === 'number' ? 'number' : 'text'} value={String(params[key] ?? '')} onChange={e => setParams(p => ({ ...p, [key]: typeof val === 'number' ? Number(e.target.value) : e.target.value }))} />}
            </label>
          ))}
        </div>
      )}
      {rec.status === 'pending' && (
        <div className="ad-row ad-wrap">
          {editing
            ? <button className="ad-btn ad-btn-primary" disabled={busy} onClick={() => act('approve', params)}><Check size={15} /> {t('Approve with changes')}</button>
            : <button className="ad-btn ad-btn-primary" disabled={busy} onClick={() => act('approve')}><Check size={15} /> {t('Approve')}</button>}
          <button className="ad-btn" disabled={busy} onClick={() => setEditing(v => !v)}><Pencil size={15} /> {t(editing ? 'Cancel edit' : 'Edit')}</button>
          <button className="ad-btn ad-btn-quiet" disabled={busy} onClick={() => act('reject')}><X size={15} /> {t('Reject')}</button>
          <button className="ad-link" onClick={onExplain}>{t('Full explanation')}</button>
        </div>
      )}
      {rec.status !== 'pending' && <button className="ad-link" onClick={onExplain}>{t('Full explanation')}</button>}
    </article>
  )
}

function ExplainDialog({ rec, onClose }: { rec: Recommendation; onClose: () => void }) {
  const violations = Array.isArray(rec.guardrail_violations) ? rec.guardrail_violations : rec.guardrail_violations ? Object.values(rec.guardrail_violations).map(String) : []
  return (
    <Modal title="Why the agent suggests this" onClose={onClose} wide>
      <h4 className="ad-h4">{rec.proposal || t(ACTION_LABEL[rec.action] ?? rec.action)}</h4>
      <ul className="ad-kv ad-kv-1">
        <li><span>{t('What it noticed')}</span><b>{rec.observation || '—'}</b></li>
        <li><span>{t('Reason')}</span><b>{rec.reason}</b></li>
        <li><span>{t('Expected impact')}</span><b>{rec.expected_impact || '—'}</b></li>
        <li><span>{t('Confidence')}</span><b>{rec.confidence ? t(rec.confidence) : '—'}</b></li>
        <li><span>{t('Needs your approval')}</span><b>{rec.needs_approval === false ? t('No') : t('Yes')}</b></li>
        <li><span>{t('Target')}</span><b>{rec.target_level} · {rec.target_meta_id}</b></li>
        <li><span>{t('Created')}</span><b>{formatDate(rec.created_at)}</b></li>
      </ul>
      {rec.evidence && (
        <>
          <b>{t('Data used')}</b>
          <ul className="ad-kv">{Object.entries(rec.evidence).map(([k, val]) => <li key={k}><span>{k}</span><b>{typeof val === 'object' ? JSON.stringify(val) : String(val)}</b></li>)}</ul>
        </>
      )}
      {rec.params && Object.keys(rec.params).length > 0 && (
        <>
          <b>{t('The change')}</b>
          <ul className="ad-kv">{Object.entries(rec.params).map(([k, val]) => <li key={k}><span>{k}</span><b>{typeof val === 'object' ? JSON.stringify(val) : String(val)}</b></li>)}</ul>
        </>
      )}
      {violations.length > 0 && <p className="ad-note ad-note-warn">{t('Blocked by your rules')}: {violations.join(' · ')}</p>}
      {rec.outcome && <p className="ad-note">{t('Outcome')}: {JSON.stringify(rec.outcome)}</p>}
    </Modal>
  )
}

function LogDialog({ logs, previews, onClose, onChanged }: { logs: ExecutionLog[]; previews: Record<number, RevertPreview>; onClose: () => void; onChanged: () => void }) {
  return (
    <Modal title="Agent log" onClose={onClose} wide>
      <div className="ad-table-wrap">
        <table className="ad-table">
          <thead><tr><th>{t('When')}</th><th>{t('Action')}</th><th>{t('Target')}</th><th>{t('Source')}</th><th>{t('Status')}</th><th><span className="ad-sr-only">{t('Undo')}</span></th></tr></thead>
          <tbody>
            {logs.map(l => (
              <tr key={l.id}>
                <td>{formatDate(l.created_at)}</td><td>{t(ACTION_LABEL[l.action] ?? l.action)}</td><td>{l.target_level} {l.target_meta_id}</td>
                <td>{t(l.source === 'auto' ? 'Automatic' : l.source === 'approval' ? 'Approved by you' : 'By a person')}{l.actor ? ` · ${l.actor}` : ''}</td>
                <td>{t(l.status)}{logNote(l)}{l.error ? <span className="ad-block ad-danger ad-small">{l.error}</span> : null}</td>
                <td><UndoButton log={l} preview={previews[l.id]} onDone={onChanged} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Modal>
  )
}

function Chat({ account, seed, onSeedUsed, onExplain, onChanged }: { account: Account; seed: string; onSeedUsed: () => void; onExplain: (r: Recommendation) => void; onChanged: () => void }) {
  const [list, setList] = React.useState<Conversation[] | null>(null)
  const [active, setActive] = React.useState<number | null>(null)
  const [messages, setMessages] = React.useState<ChatMessage[]>([])
  const [recs, setRecs] = React.useState<Record<number, Recommendation>>({})
  const [media, setMedia] = React.useState<Media[]>([])
  const [attached, setAttached] = React.useState<Media[]>([])
  const [text, setText] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  const end = React.useRef<HTMLDivElement>(null)

  React.useEffect(() => {
    adsApi.conversations(account.id).then(cs => { setList(cs); setActive(a => a ?? cs[0]?.id ?? null) }).catch(e => { setList([]); setError(errorText(e)) })
    adsApi.media(account.id).then(setMedia).catch(() => undefined)
  }, [account.id])
  React.useEffect(() => {
    if (!active) { setMessages([]); return }
    adsApi.conversation(active).then(r => {
      setMessages(r.messages)
      setRecs(Object.fromEntries(r.recommendations.map(x => [x.id, x])))
    }).catch(e => setError(errorText(e)))
  }, [active])
  React.useEffect(() => { if (seed) { setText(seed); setActive(null); onSeedUsed() } }, [seed, onSeedUsed])
  React.useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [messages])

  const send = async () => {
    const body = text.trim()
    if (!body || busy) return
    setBusy(true)
    setError('')
    try {
      let id = active
      if (!id) {
        const c = await adsApi.createConversation(account.id)
        setList(l => [c, ...(l ?? [])])
        id = c.id
        setActive(c.id)
      }
      const r = await adsApi.sendMessage(id, body, attached.map(m => m.id))
      setMessages(m => [...m, ...r.messages])
      setRecs(x => ({ ...x, ...Object.fromEntries(r.recommendations.map(rec => [rec.id, rec])) }))
      setText('')
      setAttached([])
      adsApi.conversations(account.id).then(setList).catch(() => undefined)
      if (r.recommendations.length) onChanged()
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }

  const upload = async (files: FileList | null) => {
    if (!files) return
    setBusy(true)
    try {
      for (const f of Array.from(files).slice(0, 4 - attached.length)) {
        const m = await adsApi.uploadMedia(account.id, f)
        setMedia(l => [m, ...l])
        setAttached(a => [...a, m])
      }
    } catch (e) { setError(errorText(e)) } finally { setBusy(false) }
  }

  const decide = async (rec: Recommendation, d: 'approve' | 'reject', p?: Record<string, unknown>) => {
    if (!active) return
    try {
      const r = await adsApi.decideInChat(active, rec.id, d, p)
      setRecs(x => ({ ...x, [r.recommendation.id]: r.recommendation }))
      setMessages(m => [...m, r.message])
      onChanged()
    } catch (e) { setError(errorText(e)) }
  }

  const remove = async (id: number) => {
    if (!window.confirm(t('Delete this conversation?'))) return
    await adsApi.deleteConversation(id).catch(e => setError(errorText(e)))
    setList(l => (l ?? []).filter(c => c.id !== id))
    if (active === id) setActive(null)
  }

  const byId = Object.fromEntries(media.map(m => [m.id, m]))
  return (
    <section className="ad-card ad-chat-card ad-p-chat" aria-label={t('Chat with the marketing agent')}>
      <div className="ad-chat-side">
        <button className="ad-btn ad-btn-primary" onClick={() => { setActive(null); setMessages([]) }}><Plus size={15} /> {t('New chat')}</button>
        {list === null && <p className="ad-muted ad-small">{t('Loading…')}</p>}
        <ul className="ad-conv-list">
          {(list ?? []).map(c => (
            <li key={c.id} className={c.id === active ? 'is-active' : ''}>
              <button type="button" className="ad-conv" onClick={() => setActive(c.id)}>
                <span>{c.title || t('New conversation')}</span><small className="ad-muted">{formatDate(c.last_message_at)}</small>
              </button>
              <button type="button" className="ad-icon-btn" aria-label={t('Delete')} onClick={() => remove(c.id)}><Trash2 size={14} /></button>
            </li>
          ))}
        </ul>
      </div>
      <div className="ad-chat-main">
        <div className="ad-row"><span className="ad-icon-badge"><Bot size={18} /></span><div><b>{t('Chat with the marketing agent')}</b><p className="ad-muted ad-small">{t('Ask, upload creatives, and approve proposals here.')}</p></div></div>
        <div className="ad-chat" aria-live="polite">
          {messages.length === 0 && <EmptyState title="Start a conversation" text="Example: Create a leads campaign for the new course, 600 a day for a week." />}
          {messages.map(m => (
            <div key={m.id} className={`ad-bubble ${m.role === 'user' ? 'ad-bubble-user' : m.role === 'event' ? 'ad-bubble-event' : 'ad-bubble-ai'}`}>
              {m.content}
              {(m.media_ids ?? []).length > 0 && <div className="ad-attach-row">{(m.media_ids ?? []).map(id => <span key={id} className="ad-chip">{byId[id]?.original_name ?? `#${id}`}</span>)}</div>}
              {(m.recommendation_ids ?? []).map(id => recs[id] && <RecCard key={id} rec={recs[id]} compact onDecide={decide} onExplain={() => onExplain(recs[id])} />)}
              {(m.draft_ids ?? []).length > 0 && <p className="ad-small ad-muted">{t('Draft prepared')}: #{(m.draft_ids ?? []).join(', #')}</p>}
              <small className="ad-bubble-time">{formatDate(m.created_at)}</small>
            </div>
          ))}
          {busy && <div className="ad-bubble ad-bubble-ai ad-muted">{t('The agent is thinking…')}</div>}
          <div ref={end} />
        </div>
        <ErrorNote error={error} />
        {attached.length > 0 && <div className="ad-attach-row">{attached.map(m => <span key={m.id} className="ad-chip">{m.original_name}<button className="ad-icon-x" aria-label={t('Remove')} onClick={() => setAttached(a => a.filter(x => x.id !== m.id))}><X size={12} /></button></span>)}</div>}
        <form className="ad-composer" onSubmit={e => { e.preventDefault(); void send() }}>
          <label className="ad-icon-btn ad-upload" aria-label={t('Attach a video or design')}>
            <Paperclip size={16} />
            <input type="file" multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime" onChange={e => void upload(e.target.files)} />
          </label>
          <textarea rows={2} value={text} maxLength={4000} onChange={e => setText(e.target.value)} placeholder={t('Write your request… e.g. make the audience 25–40 only')}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send() } }} aria-label={t('Message')} />
          <button className="ad-btn ad-btn-primary" type="submit" disabled={busy || !text.trim()} aria-label={t('Send')}><Send size={16} /></button>
        </form>
      </div>
    </section>
  )
}

const UNDOABLE = new Set(['set_status', 'update_budget', 'rename', 'update_settings', 'duplicate', 'create_campaign', 'create_ad_set', 'create_ad', 'pause_ad', 'activate'])
const undoCandidate = (l: ExecutionLog) => l.status === 'succeeded' && !l.reverted_at && !l.revert_of_id && UNDOABLE.has(l.action)
const logNote = (l: ExecutionLog) => (l.reverted_at ? ` · ${t('Undone')} ${formatDate(l.reverted_at)}` : l.revert_of_id ? ` · ${t('Undo of an earlier change')}` : '')

/** Asks the backend which of the recent changes can be undone; the Undo button only shows where it says yes. */
function useRevertPreviews(logs: ExecutionLog[]) {
  const [map, setMap] = React.useState<Record<number, RevertPreview>>({})
  const ids = logs.filter(undoCandidate).slice(0, 30).map(l => l.id).join(',')
  React.useEffect(() => {
    if (!ids) { setMap({}); return }
    let live = true
    Promise.all(ids.split(',').map(Number).map(id => adsApi.revertPreview(id).then(p => [id, p] as const).catch(() => null)))
      .then(list => { if (live) setMap(Object.fromEntries(list.filter((x): x is readonly [number, RevertPreview] => !!x))) })
    return () => { live = false }
  }, [ids])
  return map
}

function UndoButton({ log, preview, onDone }: { log: ExecutionLog; preview?: RevertPreview; onDone: () => void }) {
  const [busy, setBusy] = React.useState(false)
  if (!undoCandidate(log) || !preview?.revertible) return null
  const go = async () => {
    const skipped = preview.skipped.length ? `\n${t('These settings will stay as they are')}: ${preview.skipped.join(', ')}` : ''
    if (!window.confirm(`${t('Undo this change on Meta?')}${skipped}`)) return
    setBusy(true)
    try {
      try { await adsApi.revert(log.id) } catch (e) {
        if (e instanceof GosApiError && e.code === 'ads_revert_conflict') {
          if (!window.confirm(t('This item changed on Meta after this action. Undo anyway and overwrite the newer change?'))) return
          await adsApi.revert(log.id, true)
        } else throw e
      }
      showToast.success(t('Change undone.'))
      onDone()
    } catch (e) { showToast.error(errorText(e)) } finally { setBusy(false) }
  }
  return <button type="button" className="ad-btn ad-btn-sm" onClick={() => void go()} disabled={busy}><Undo2 size={14} /> {t('Undo')}</button>
}
