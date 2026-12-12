import type React from 'react'
import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ArrowRight, ArrowLeft, Phone, Video, MoreHorizontal, Smile, Bot, Camera, Check, CheckCheck, Clock,  MessageCircle, Pause, Play, RefreshCw, RotateCcw, Send, Sparkles, UserPlus, Users, X, Zap } from 'lucide-react'
import { translateText as t, useUILanguage, uiDirection } from '../../i18n/display'
import { automationCopy } from './copy'
import { WhatsAppLogo } from './SectionKit'
import type { HubTarget } from './AutomationHub'
import '../knowledge-demo.css'
import './automationDemo.css'

export type DemoKind = 'flows' | 'follow' | 'wa'

type Msg = { from: 'customer' | 'bot'; text: string; at: number; step?: number }
type Scenario = {
  steps: string[]
  hint: string[]
  pick: { title: string; options: { label: string; sub: string; icon: React.ElementType }[] }
  build: { title: string; blocks: { label: string; sub: string; icon: React.ElementType }[] }
  chat: Msg[]
  channels: { key: string; label: string; icon: React.ElementType }[]
  stats: { label: string; value: number; suffix?: string }[]
  target: HubTarget
  cta: string
}

const scenarios: Record<DemoKind, Scenario> = {
  flows: {
    steps: ['TRIGGER', 'BUILD', 'TEST', 'CONNECT', 'LIVE'],
    hint: [
      'Choose what starts the automation.',
      'Each step of the reply is added automatically.',
      'Watch a customer talk to your automation.',
      'Choose where the automation works.',
      'Your automation now works 24/7 on its own.',
    ],
    pick: { title: 'When should it start?', options: [
      { label: 'New message', sub: 'A customer messages your page', icon: MessageCircle },
      { label: 'New comment', sub: 'Someone comments on a post', icon: Sparkles },
      { label: 'New lead', sub: 'A lead form is submitted', icon: UserPlus },
    ] },
    build: { title: 'Your flow', blocks: [
      { label: 'New message', sub: 'Trigger', icon: Zap },
      { label: 'Welcome message', sub: 'Hi! How can we help?', icon: MessageCircle },
      { label: 'Ask a question', sub: 'Booking · Prices · Other', icon: Bot },
      { label: 'Book appointment', sub: 'Sends available times', icon: Check },
    ] },
    chat: [
      { from: 'customer', text: 'Hi, I want to book a session', at: 400 },
      { from: 'bot', text: 'Hi Sara! 👋 How can we help you today?', at: 1500, step: 1 },
      { from: 'bot', text: 'Booking · Prices · Other', at: 2600, step: 2 },
      { from: 'customer', text: 'Booking', at: 3800 },
      { from: 'bot', text: 'Great! Available: Sat 4 PM or Sun 6 PM ✅', at: 5000, step: 3 },
    ],
    channels: [{ key: 'fb', label: 'Messenger', icon: MessageCircle }, { key: 'ig', label: 'Instagram', icon: Camera }, { key: 'wa', label: 'WhatsApp', icon: WhatsAppLogo }],
    stats: [{ label: 'Conversations handled', value: 248 }, { label: 'Leads captured', value: 61 }, { label: 'Appointments booked', value: 19 }],
    target: 'Flow Builder',
    cta: 'Build my first flow',
  },
  follow: {
    steps: ['LEAD', 'TIMING', 'MESSAGE', 'FOLLOW-UP', 'RESULT'],
    hint: [
      'A customer asked and did not reply again.',
      'Choose when to follow up automatically.',
      'AI writes a friendly follow-up message.',
      'Follow-ups go out on time, without you.',
      'The customer replies and becomes a lead.',
    ],
    pick: { title: 'Sara asked about prices — then went silent', options: [
      { label: 'Sara Ahmed', sub: 'Last message 3h ago · No reply', icon: Users },
    ] },
    build: { title: 'Follow-up timing', blocks: [
      { label: 'After 1 hour', sub: 'Friendly reminder', icon: Clock },
      { label: 'After 1 day', sub: 'Special offer', icon: Clock },
      { label: 'After 3 days', sub: 'Last check-in', icon: Clock },
    ] },
    chat: [
      { from: 'customer', text: 'How much is the package?', at: 300 },
      { from: 'bot', text: 'It is 1,500 EGP and includes 4 sessions.', at: 1200 },
      { from: 'bot', text: 'Hi Sara 😊 did you have any other questions about the package?', at: 2600, step: 0 },
      { from: 'bot', text: 'Good news! 10% off if you book this week 🎉', at: 4000, step: 1 },
      { from: 'customer', text: 'Great, I want to book!', at: 5300 },
    ],
    channels: [],
    stats: [{ label: 'Leads followed up', value: 132 }, { label: 'Replied back', value: 47 }, { label: 'Became customers', value: 18 }],
    target: 'Automations',
    cta: 'Set up follow-up',
  },
  wa: {
    steps: ['TEMPLATE', 'PERSONALIZE', 'PREVIEW', 'AUDIENCE', 'SENT'],
    hint: [
      'Pick a ready WhatsApp template.',
      'Name, date and time fill in for every customer.',
      'See exactly what the customer will see.',
      'Choose who receives the message.',
      'Messages are delivered and read.',
    ],
    pick: { title: 'Choose a template', options: [
      { label: 'Appointment reminder', sub: 'Utility', icon: Clock },
      { label: 'Special offer', sub: 'Marketing', icon: Sparkles },
      { label: 'Thank you', sub: 'Utility', icon: Check },
    ] },
    build: { title: 'Variables', blocks: [
      { label: '{{name}}', sub: 'Sara', icon: Users },
      { label: '{{date}}', sub: 'Saturday', icon: Clock },
      { label: '{{time}}', sub: '4:00 PM', icon: Clock },
    ] },
    chat: [
      { from: 'bot', text: 'Hi Sara 👋 This is a reminder of your appointment on Saturday at 4:00 PM.', at: 500 },
      { from: 'bot', text: 'Reply 1 to confirm or 2 to reschedule.', at: 1800 },
      { from: 'customer', text: '1', at: 3400 },
      { from: 'bot', text: 'Confirmed ✅ See you Saturday!', at: 4400 },
    ],
    channels: [{ key: 'all', label: 'All customers · 1,240', icon: Users }, { key: 'week', label: 'Booked this week · 86', icon: Clock }, { key: 'new', label: 'New leads · 312', icon: UserPlus }],
    stats: [{ label: 'Sent', value: 86 }, { label: 'Delivered', value: 98, suffix: '%' }, { label: 'Read', value: 81, suffix: '%' }],
    target: 'Campaign',
    cta: 'Create WhatsApp campaign',
  },
}

const tabs: { key: DemoKind; label: string; icon: React.ElementType }[] = [
  { key: 'flows', label: 'Automation', icon: Zap },
  { key: 'follow', label: 'Follow-Up', icon: RefreshCw },
  { key: 'wa', label: 'WhatsApp', icon: WhatsAppLogo },
]

const starts = [0, 4000, 9000, 16000, 21000]
const end = 28000

/** Frontend-only preview: no API calls, all state is local. */
export function AutomationCycleDemo({ initial = 'flows', onExit, onOpen }: { initial?: DemoKind; onExit: () => void; onOpen: (target: HubTarget, action?: 'new') => void }) {
  const [kind, setKind] = useState<DemoKind>(initial)
  const [elapsed, setElapsed] = useState(0)
  const [running, setRunning] = useState(true)
  const [picked, setPicked] = useState(0)
  const [channels, setChannels] = useState<Record<string, boolean>>({})
  const reduced = !!useReducedMotion()
  const s = scenarios[kind]
  const step = starts.reduce((cur, start, i) => (elapsed >= start ? i : cur), 0)
  const time = Math.max(0, elapsed - starts[step])
  const complete = elapsed >= end

  useEffect(() => {
    if (!running) return
    let prev = performance.now()
    const id = setInterval(() => { const now = performance.now(); setElapsed(v => Math.min(end, v + now - prev)); prev = now }, 80)
    return () => clearInterval(id)
  }, [running])
  useEffect(() => { if (complete) setRunning(false) }, [complete])
  // Auto-pick during playback so the story moves on its own.
  useEffect(() => { if (step === 3 && time > 1500 && !Object.keys(channels).length) setChannels({ [s.channels[0]?.key ?? 'x']: true }) }, [step, time, channels, s])

  function restart() { setElapsed(0); setPicked(0); setChannels({}); setRunning(true) }
  function switchKind(next: DemoKind) { setKind(next); restart() }
  const go = (i: number) => { setElapsed(starts[i]); setRunning(true) }
  const seekChat = (at: number) => { setElapsed(starts[2] + at); setRunning(true) }

  return <div className="kd-scene ad-scene" data-playing={running}>
    <div className="kd-ambient" aria-hidden="true" />
    <div className="ad-tabs" role="tablist" aria-label={t('Demo type')}>
      {tabs.map(tab => <button key={tab.key} type="button" role="tab" aria-selected={kind === tab.key} className={kind === tab.key ? 'active' : ''} onClick={() => switchKind(tab.key)}><tab.icon size={15} />{t(tab.label)}</button>)}
    </div>
    <div className="kd-stage">
      <div className="kd-playback-dock" role="group" aria-label={t('Demo playback controls')}>
        <button type="button" className="kd-dock-secondary" onClick={restart} aria-label={t('Restart')} title={t('Restart')}><RotateCcw size={16} /></button>
        <button type="button" className="kd-dock-main" onClick={() => (complete ? restart() : setRunning(v => !v))} aria-label={t(running ? 'Pause demo' : 'Play demo')}>{running ? <Pause size={22} fill="currentColor" strokeWidth={0} /> : <Play size={22} fill="currentColor" strokeWidth={0} />}</button>
        <button type="button" className="kd-dock-secondary" onClick={onExit} aria-label={t('Exit')} title={t('Exit')}><X size={17} /></button>
      </div>
      <nav className="kd-stepper" aria-label={t('Demo cycle steps')}>{s.steps.map((label, i) => <button type="button" key={label} aria-current={i === step ? 'step' : undefined} className={`${i === step ? 'active' : ''} ${i < step ? 'completed' : ''}`} onClick={() => go(i)}><span>{i + 1}</span><b>{t(label)}</b></button>)}</nav>
      <p className="ad-hint"><Sparkles size={14} />{t(s.hint[step])}</p>
      <div className="kd-stage-body">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={`${kind}-${step}`} className="kd-view ad-view" initial={reduced ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={reduced ? { opacity: 0 } : { opacity: 0, y: -6 }} transition={{ duration: reduced ? 0 : 0.32 }}>
            {step === 0 && <PickScene s={s} time={time} picked={picked} setPicked={setPicked} />}
            {step === 1 && <BuildScene s={s} time={time} />}
            {step === 2 && (kind === 'flows' ? <ChatWithFlow s={s} time={time} onSeek={seekChat} /> : <Chat s={s} time={time} wa={kind === 'wa'} />)}
            {step === 3 && (kind === 'follow' ? <Timeline time={time} /> : <ConnectScene s={s} channels={channels} toggle={k => setChannels(c => ({ ...c, [k]: !c[k] }))} />)}
            {step === 4 && <LiveScene s={s} time={time} onCta={() => onOpen(s.target, kind === 'flows' || kind === 'wa' ? 'new' : undefined)} />}
          </motion.div>
        </AnimatePresence>
      </div>
      <div className="kd-playback-track" role="progressbar" aria-label={t('Demo cycle progress')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((elapsed / end) * 100)}><i style={{ width: `${(elapsed / end) * 100}%` }} /></div>
    </div>
    <footer className="kd-preview-footer"><span><i />{t('FRONTEND DEMO')} · {t('No live data changes')}</span><span role="status">{t(complete ? 'Cycle complete' : running ? 'Playing' : 'Paused')} · {t(s.steps[step])}</span></footer>
  </div>
}

function PickScene({ s, time, picked, setPicked }: { s: Scenario; time: number; picked: number; setPicked: (i: number) => void }) {
  const auto = time > 1800
  return <section className="ad-pick">
    <h3>{t(s.pick.title)}</h3>
    <div className="ad-options">{s.pick.options.map((o, i) => <button type="button" key={o.label} className={`ad-option ${(auto || picked !== 0) && picked === i ? 'selected' : ''}`} onClick={() => setPicked(i)}>
      <span className="ad-ic"><o.icon size={20} /></span><span><b>{t(o.label)}</b><small>{t(o.sub)}</small></span>{(auto || picked !== 0) && picked === i && <Check size={16} className="ad-check" />}
    </button>)}</div>
  </section>
}

function BuildScene({ s, time }: { s: Scenario; time: number }) {
  return <section className="ad-build"><h3>{t(s.build.title)}</h3>
    <div className="ad-flow">{s.build.blocks.map((b, i) => <motion.div key={b.label} className="ad-block-wrap" initial={false} animate={{ opacity: time >= i * 900 ? 1 : 0, y: time >= i * 900 ? 0 : 6 }} aria-hidden={time < i * 900}>
      {i > 0 && <span className="ad-arrow" aria-hidden="true" />}
      <div className="ad-block"><span className="ad-ic"><b.icon size={18} /></span><span><b>{t(b.label)}</b><small>{t(b.sub)}</small></span></div>
    </motion.div>)}</div>
  </section>
}

function Chat({ s, time, wa, onSeek, onReply, selectedReply }: { s: Scenario; time: number; wa?: boolean; onSeek?: (at: number) => void; onReply?: (reply: string) => void; selectedReply?: string }) {
  const language = useUILanguage()
  const reduced = useReducedMotion()
  const thread = useRef<HTMLDivElement>(null)
  const [localReply, setReply] = useState('')
  const reply = selectedReply ?? localReply
  const shown = s.chat.filter(m => time >= m.at)
  const typing = s.chat.find(m => time < m.at && time >= m.at - 700)
  const isTyping = Boolean(typing)
  const choices = ['Booking', 'Prices', 'Other']
  const text = (key: Parameters<typeof automationCopy>[0]) => automationCopy(key, language)
  useEffect(() => {
    const element = thread.current
    element?.scrollTo({ top: element.scrollHeight, behavior: reduced ? 'instant' : 'smooth' })
  }, [shown.length, isTyping, reduced])
  return <section className={'ad-phone ad-chat-app ' + (wa ? 'wa' : 'instagram')} dir={uiDirection()} aria-label={t(wa ? 'WhatsApp' : 'Instagram')}>
    <header className="ad-chat-header">
      <ArrowLeft className="ad-chat-back" size={19} aria-hidden="true" />
      <span className="ad-avatar" aria-hidden="true"><span>S</span><i /></span>
      <div className="ad-chat-identity"><b>Sara Ahmed</b><small><i />{text('online')}</small></div>
      <span className="ad-chat-channel" aria-hidden="true">{wa ? <WhatsAppLogo size={20} /> : <Camera size={20} />}</span>
      <div className="ad-chat-tools" aria-hidden="true"><Phone size={17} /><Video size={19} /><MoreHorizontal size={18} /></div>
    </header>
    <div className="ad-msgs ad-chat-thread" ref={thread}>
      <span className="ad-chat-day">{text('today')}</span>
      {shown.map((m, i) => <motion.div key={i} className={'ad-msg ' + m.from}
        initial={reduced ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduced ? 0 : .2 }}>
        {onSeek && i === 2 ? <div className="ad-quick-replies">{choices.map(choice => <button type="button" key={choice} aria-pressed={reply === choice} onClick={() => { setReply(choice); onReply?.(choice); onSeek(3800) }}>{t(choice)}</button>)}</div>
          : <p dir="auto">{onSeek && i === 3 && reply ? t(reply) : onSeek && i === 4 && reply === 'Prices' ? text('pricesReply') : onSeek && i === 4 && reply === 'Other' ? text('otherReply') : t(m.text)}</p>}
        <span className="ad-message-meta" dir="ltr"><time>{'10:' + String(24 + i).padStart(2, '0')}</time>{m.from === 'bot' && <CheckCheck size={14} aria-hidden="true" />}</span>
      </motion.div>)}
      <div className="ad-typing-slot">{typing && <div className={'ad-msg ad-typing ' + typing.from} role="status" aria-label={text('typing')}><i /><i /><i /></div>}</div>
    </div>
    <div className="ad-chat-composer" aria-hidden="true"><Smile size={20} /><span>{text('demoMessage')}</span><span className="ad-composer-send"><Send size={17} /></span></div>
  </section>
}

function ChatWithFlow({ s, time, onSeek }: { s: Scenario; time: number; onSeek: (at: number) => void }) {
  const language = useUILanguage()
  const [route, setRoute] = useState('')
  const reached = [...s.chat].reverse().find(m => time >= m.at && m.step !== undefined)?.step ?? 0
  const active = reached === 3 && route && route !== 'Booking' ? 2 : reached
  return <div className="ad-split"><Chat s={s} time={time} onSeek={onSeek} onReply={setRoute} selectedReply={route} />
    <div className="ad-mini-flow" role="group" aria-label={t('Your flow')}>{s.build.blocks.map((b, i) => <button type="button" key={b.label}
      aria-pressed={i === active} title={automationCopy('replayStep', language)} onClick={() => { setRoute(i === 3 ? 'Booking' : ''); onSeek(Math.max(0, (s.chat.find(m => m.step === i)?.at ?? 400) - 700)) }}
      className={'ad-block small ' + (i === active ? 'lit' : '') + (i < active ? ' done' : '')}>
      <span className="ad-ic"><b.icon size={16} aria-hidden="true" /></span><span><b>{t(b.label)}</b><small>{t(b.sub)}</small></span><span className="ad-flow-marker" aria-hidden="true">{i < active ? <Check size={14} /> : i + 1}</span>
    </button>)}</div>
  </div>
}

function Timeline({ time }: { time: number }) {
  const items = [
    { at: 0, label: 'Sara asked about prices', sub: '10:00 AM' },
    { at: 1000, label: 'Follow-up 1 sent automatically', sub: '11:00 AM · after 1 hour' },
    { at: 2200, label: 'Follow-up 2 with offer', sub: 'Next day · 10:00 AM' },
    { at: 3400, label: 'Sara replied: “I want to book!”', sub: 'Next day · 10:12 AM' },
  ]
  return <section className="ad-timeline">{items.map((it, i) => time >= it.at && <motion.div key={i} className={`ad-tl-item ${i === 3 ? 'win' : ''}`} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }}>
    <span className="ad-dot">{i === 3 ? <Check size={12} /> : <Send size={11} />}</span><span><b>{t(it.label)}</b><small>{t(it.sub)}</small></span>
  </motion.div>)}</section>
}

function ConnectScene({ s, channels, toggle }: { s: Scenario; channels: Record<string, boolean>; toggle: (k: string) => void }) {
  return <section className="ad-pick"><div className="ad-options">{s.channels.map(c => <button type="button" key={c.key} className={`ad-option ${channels[c.key] ? 'selected' : ''}`} onClick={() => toggle(c.key)}>
    <span className="ad-ic"><c.icon size={20} /></span><span><b>{t(c.label)}</b><small>{t(channels[c.key] ? 'Connected' : 'Tap to connect')}</small></span>{channels[c.key] && <Check size={16} className="ad-check" />}
  </button>)}</div></section>
}

function LiveScene({ s, time, onCta }: { s: Scenario; time: number; onCta: () => void }) {
  const p = Math.min(1, time / 3500)
  return <section className="ad-live">
    <span className="ad-live-pill"><i />{t('Live')}</span>
    <div className="ad-stats">{s.stats.map(st => <div key={st.label} className="ad-stat"><b>{Math.round(st.value * p).toLocaleString('en-US')}{st.suffix ?? ''}</b><small>{t(st.label)}</small></div>)}</div>
    <p className="ad-note">{t('Example numbers for one week')}</p>
    <button type="button" className="ad-cta" onClick={onCta}>{t(s.cta)}<ArrowRight size={15} /></button>
  </section>
}
