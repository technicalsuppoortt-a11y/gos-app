import React from 'react'
import { Check, Pause, Play, Send, X } from 'lucide-react'
import { translateText as t } from '../../i18n/display'
import { RobotArt } from '../ads/art'
import { Switch, formatAgo } from '../ads/shared'
import { contentApi } from './api'
import { postStatus } from './logic'
import { useContent } from './context'
import { Confirm, Cover, LoadError, Loading, Reason, StatusTag, fill, showDate, showTime, useAction, useLoad } from './ui'
import type { AgentMode, AgentPermission, AgentState, Post } from './types'

export const MODES: { value: AgentMode; title: string; text: string }[] = [
  { value: 'manual', title: 'Manual', text: 'You write and publish. The agent helps only when you ask.' },
  { value: 'assisted', title: 'AI-assisted', text: 'The agent prepares posts and replies. Nothing goes out before you approve it.' },
  { value: 'automatic', title: 'Automatic', text: 'The agent works by itself inside the permissions you turn on.' },
]
const PERMISSIONS: { key: AgentPermission; label: string }[] = [
  { key: 'write', label: 'Write posts and ideas' }, { key: 'schedule', label: 'Choose and change times' },
  { key: 'publish', label: 'Publish without asking each time' }, { key: 'reply', label: 'Reply to comments without asking each time' },
]

export function PauseDialog({ onClose }: { onClose: () => void }) {
  const { agent, setAgent, posts, reloadPosts } = useContent()
  const [hold, setHold] = React.useState(false)
  const planned = posts.filter(p => p.stage === 'scheduled').length
  const held = posts.filter(p => p.stage === 'on_hold').length
  const save = () => contentApi.setAgent({ ...agent, paused: !agent.paused }, !agent.paused && hold).then(s => { setAgent(s); reloadPosts() })
  if (agent.paused) return (
    <Confirm title="Resume the agent?" action="Resume the agent" onClose={onClose} onConfirm={save}>
      <p>{t('It goes back to the mode and permissions it had before.')}</p>
      {held > 0 && <p className="ad-note ad-note-warn">{fill('Posts still on hold: {0}. Put each one back on the schedule yourself.', held)}</p>}
    </Confirm>
  )
  return (
    <Confirm title="Pause the agent?" action="Pause the agent" danger onClose={onClose} onConfirm={save}>
      <p>{t('It stops writing, publishing and replying at once. You can resume it at any time.')}</p>
      {planned > 0 && (
        <>
          <p>{fill('Scheduled posts: {0}. They stay on their time unless you stop them too.', planned)}</p>
          <label className="ad-check"><input type="checkbox" checked={hold} onChange={e => setHold(e.target.checked)} />{t('Also put the scheduled posts on hold')}</label>
        </>
      )}
      <p className="ad-muted ad-small">{t('Automatic reply rules are separate. Stop them from Automation.')}</p>
    </Confirm>
  )
}

const PANES = [['chat', 'Chat'], ['approvals', 'Approvals'], ['log', 'Activity'], ['settings', 'Mode and permissions']] as const
type Pane = typeof PANES[number][0]

export function AgentDrawer({ seed, onPause, onClose }: { seed: string; onPause: () => void; onClose: () => void }) {
  const { agent, posts } = useContent()
  const [pane, setPane] = React.useState<Pane>('chat')
  const box = React.useRef<HTMLDivElement>(null)
  const waiting = posts.filter(p => p.stage === 'needs_approval')
  React.useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    box.current?.focus()
    return () => before?.focus?.()
  }, [])
  // A dialog opened from here closes first.
  const onKey = (e: React.KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.cn-root .ad-modal')) onClose() }
  return (
    <div className="ad-drawer cn-drawer" role="dialog" aria-label={t('AI agent')} ref={box} tabIndex={-1} onKeyDown={onKey}>
      <header className="ad-row">
        <RobotArt size={46} />
        <div className="ad-grow"><b className="cn-name">{t('AI agent')}</b><small className={agent.paused ? 'ad-danger' : 'ad-muted'}>{t(agent.paused ? 'Paused' : MODES.find(m => m.value === agent.mode)!.title)}</small></div>
        <button type="button" className={`ad-btn ad-btn-sm ${agent.paused ? 'ad-btn-primary' : ''}`} onClick={onPause}>{agent.paused ? <Play size={15} /> : <Pause size={15} />}{t(agent.paused ? 'Resume' : 'Pause')}</button>
        <button type="button" className="ad-icon-btn" onClick={onClose} aria-label={t('Close')}><X size={17} /></button>
      </header>
      <div className="ad-seg cn-panes" role="tablist" aria-label={t('AI agent')}>
        {PANES.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={pane === id} aria-pressed={pane === id} onClick={() => setPane(id)}>{t(label)}{id === 'approvals' && waiting.length > 0 && <i className="cn-count">{waiting.length}</i>}</button>)}
      </div>
      {pane === 'chat' && <Chat seed={seed} />}
      {pane === 'approvals' && (
        <div className="cn-scroll ad-stack-sm">
          {waiting.length === 0 && <p className="ad-muted ad-center">{t('Nothing is waiting for you.')}</p>}
          {waiting.map(p => <Waiting key={p.id} post={p} />)}
        </div>
      )}
      {pane === 'log' && <Log />}
      {pane === 'settings' && <Settings />}
    </div>
  )
}

function Waiting({ post: p }: { post: Post }) {
  const { openPost, timeZone, reloadPosts } = useContent()
  const { busy, run } = useAction()
  const status = postStatus(p)
  const late = !p.scheduled_at || Date.parse(p.scheduled_at) <= Date.now()
  return (
    <article className="ad-rec">
      <button type="button" className="cn-on-post" onClick={() => openPost(p.id)}><Cover post={p} /><span><b dir="auto">{p.caption}</b><small className="ad-muted">{p.scheduled_at ? `${showDate(p.scheduled_at, timeZone, true)} · ${showTime(p.scheduled_at, timeZone)}` : t('No date yet')}</small></span></button>
      {p.reason && <Reason text={p.reason} evidence={p.evidence} />}
      {status === 'needs_approval' ? (
        <div className="ad-row ad-wrap">
          {/* A passed time needs a new one, which the post window asks for. */}
          <button type="button" className="ad-btn ad-btn-primary" disabled={busy} onClick={() => (late ? openPost(p.id) : void run(() => contentApi.decide(p.id, 'approve').then(reloadPosts), 'Approved. It will be published at its time.'))}><Check size={16} />{t('Approve and schedule')}</button>
          <button type="button" className="ad-btn" disabled={busy} onClick={() => void run(() => contentApi.decide(p.id, 'reject').then(reloadPosts), 'Declined. It is kept as a draft.')}>{t('Decline')}</button>
        </div>
      ) : <StatusTag status={status} />}
    </article>
  )
}

function Chat({ seed }: { seed: string }) {
  const { posts, reloadPosts } = useContent()
  const { data, setData, error, reload } = useLoad(contentApi.messages)
  const [text, setText] = React.useState(seed)
  const [asked, setAsked] = React.useState('')
  const { busy, run } = useAction()
  const box = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight }) }, [data, busy])
  const send = () => {
    const body = text.trim()
    if (!body || busy) return
    setAsked(body)
    setText('')
    void run(() => contentApi.ask(body).then(m => { setData(m); reloadPosts() })).then(ok => { if (!ok) setText(body); setAsked('') })
  }
  if (error) return <LoadError error={error} onRetry={reload} />
  return (
    <>
      <div className="cn-scroll ad-chat" ref={box} aria-live="polite">
        {data?.length === 0 && !busy && <div className="ad-chat-empty"><RobotArt size={84} /><b>{t('What shall we post?')}</b><p className="ad-muted ad-small">{t('Example: a post about our new course for beginners')}</p></div>}
        {(data ?? []).map(m => {
          const post = posts.find(p => p.id === m.post_id)
          return <div key={m.id} className={`ad-msg ad-msg-${m.role === 'user' ? 'user' : 'assistant'}`}><div className={`ad-bubble ${m.role === 'user' ? 'ad-bubble-user' : 'ad-bubble-ai'}`}><span dir="auto">{m.text}</span>{post && <Waiting post={post} />}</div></div>
        })}
        {busy && <><div className="ad-msg ad-msg-user"><div className="ad-bubble ad-bubble-user" dir="auto">{asked}</div></div><div className="ad-msg ad-msg-assistant"><div className="ad-bubble ad-bubble-ai ad-muted">{t('The agent is thinking…')}</div></div></>}
      </div>
      <form className="ad-composer" onSubmit={e => { e.preventDefault(); send() }}>
        <textarea rows={2} value={text} onChange={e => setText(e.target.value)} placeholder={t('Write your request here…')} aria-label={t('Message')} dir="auto" onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }} />
        <button type="submit" className="ad-btn ad-btn-primary" disabled={busy || !text.trim()} aria-label={t('Send')}><Send size={18} /></button>
      </form>
    </>
  )
}

function Log() {
  const { data, error, reload } = useLoad(contentApi.agentLog)
  if (error) return <LoadError error={error} onRetry={reload} />
  if (!data) return <Loading />
  return (
    <ul className="cn-scroll cn-log">
      {data.length === 0 && <li className="ad-muted">{t('Nothing has been done yet.')}</li>}
      {data.map(l => <li key={l.id}><b>{t(l.action)}</b>{l.detail && <span dir="auto">{l.detail}</span>}<small className="ad-muted">{t(l.by === 'agent' ? 'From the agent' : 'From your team')} · {formatAgo(l.at)}{l.status === 'failed' && ` · ${t('failed')}`}</small></li>)}
    </ul>
  )
}

function Settings() {
  const { agent, setAgent } = useContent()
  const { busy, run } = useAction()
  const [next, setNext] = React.useState<AgentState | null>(null)
  const save = (s: AgentState) => contentApi.setAgent(s).then(setAgent)
  // Automatic mode, and each permission to act alone inside it, needs a clear yes.
  const change = (s: AgentState) => {
    const on = (key: AgentPermission) => s.permissions[key] && !agent.permissions[key]
    const wider = s.mode === 'automatic' && (agent.mode !== 'automatic' || on('publish') || on('reply'))
    if (wider) setNext(s)
    else void run(() => save(s), 'Saved.')
  }
  return (
    <div className="cn-scroll ad-stack-sm">
      <div className="ad-opts" role="radiogroup" aria-label={t('Agent mode')}>
        {MODES.map(m => <button key={m.value} type="button" role="radio" aria-checked={agent.mode === m.value} className={`ad-opt ${agent.mode === m.value ? 'is-active' : ''}`} disabled={busy} onClick={() => { if (m.value !== agent.mode) change({ ...agent, mode: m.value }) }}><i className="ad-radio" /><span><b>{t(m.title)}</b><small>{t(m.text)}</small></span></button>)}
      </div>
      <h4>{t('What the agent may do by itself')}</h4>
      {agent.mode !== 'automatic' && <p className="ad-note">{t('These work only in automatic mode.')}</p>}
      {PERMISSIONS.map(p => <div key={p.key} className="ad-toggle-row"><b>{t(p.label)}</b><Switch label={t(p.label)} checked={agent.permissions[p.key]} disabled={busy || agent.mode !== 'automatic'} onChange={v => change({ ...agent, permissions: { ...agent.permissions, [p.key]: v } })} /></div>)}
      {next && (
        <Confirm title="Let the agent act without asking?" action="Yes, allow it" onClose={() => setNext(null)} onConfirm={() => save(next)}>
          <p>{t('From now on the agent does the following by itself, without your approval each time:')}</p>
          <ul className="ad-issues">{PERMISSIONS.filter(p => next.permissions[p.key]).map(p => <li key={p.key}>{t(p.label)}</li>)}</ul>
          <p className="ad-muted ad-small">{t('Everything it does is kept in the activity list, and you can pause it at any time.')}</p>
        </Confirm>
      )}
    </div>
  )
}
