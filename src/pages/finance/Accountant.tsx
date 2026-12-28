import { useEffect, useRef, useState } from 'react'
import {
  CalendarDays,
  ChartColumn,
  FileText,
  History,
  Layers,
  Mic,
  Paperclip,
  RefreshCw,
  Send,
  Sparkles,
  Users,
  X,
} from 'lucide-react'
import { translateText as t, uiDirection } from '../../i18n/display'
import { money } from './money'
import { useList } from './useRead'
import { Facts } from './shared'
import { label, useFinance, type Entry, type Fields } from './api'
import { ExternalApproval } from './Reports'

type ReplyActions = { close: () => void; edit: (draft: string) => void }

function Proposal({ proposal, edit, close }: ReplyActions & { proposal: Entry }) {
  const { currency, writable, write, run, confirm, open } = useFinance()
  const { action, payload, preview, result } = proposal.details
  const email = action === 'scheduled_report' && payload.channel === 'email'
  const previewRef = useRef<HTMLDivElement>(null)
  if (proposal.status === 'approved') {
    const id = result?.id ?? result?.items?.[0]?.id
    return (
      <section className="fn-row">
        {label(proposal.status)}
        {id && <button onClick={() => { close(); open(id) }}>{t('Open entry')}</button>}
      </section>
    )
  }
  const path = 'assistant/proposals/' + proposal.id + '/'
  return (
    <section className="fn-card">
      <h3>
        {label(action)} {label(proposal.status)}
      </h3>
      <div ref={previewRef}>
        <Facts record={preview} currency={payload.currency || currency} />
      </div>
      {writable && proposal.status === 'pending' && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const checked = new FormData(e.currentTarget).has('external_approved')
            if (email && !checked) return
            const description =
              t('Approve this proposal?') +
              '\n' +
              label(action) +
              ' #' +
              proposal.id +
              '\n' +
              previewRef.current?.innerText
            run(async () => {
              if (await confirm(description))
                await write(path + 'approve', email && checked ? { external_approved: true } : {})
            })
          }}
        >
          {email && <ExternalApproval />}
          <div className="fn-row">
            <button className="fn-primary">{t('Approve')}</button>
            <button
              type="button"
              onClick={() => edit(t('Revise proposal') + ' #' + proposal.id + ' ' + label(action) + ' — ')}
            >
              {t('Edit')}
            </button>
            <button type="button" onClick={() => run(() => write(path + 'reject'))}>
              {t('Reject')}
            </button>
          </div>
        </form>
      )}
    </section>
  )
}

function Reply({ details, edit, close }: ReplyActions & { details: Fields }) {
  return (
    <article className={details.role === 'user' ? 'fn-user' : 'fn-tint'}>
      <p dir="auto">{details.text || t('AI Accountant unavailable')}</p>
      {details.proposals?.map((proposal: Entry) => (
        <Proposal proposal={proposal} edit={edit} close={close} key={proposal.id} />
      ))}
      {details.sources?.map((source: Fields, index: number) => (
        <p key={index}>
          {String(source.url).startsWith('https://') && (
            <a href={source.url} target="_blank" rel="noopener noreferrer">
              {source.name}
            </a>
          )}
          <bdi>{money(source.amount, source.currency)}</bdi> <span>{label(source.cycle)}</span>{' '}
          <span>{label(source.status)}</span> <time>{source.date}</time> {source.features}
        </p>
      ))}
    </article>
  )
}

const suggestions = [
  ['Full monthly financial report', ChartColumn],
  ['Analyze expenses and suggest savings', Layers],
  ['Prepare next month’s budget', CalendarDays],
  ['Create a customer invoice', FileText],
  ['Prepare team payroll', Users],
  ['Review subscriptions and cheaper alternatives', RefreshCw],
] as const
const limit = 6000

// Chrome, Edge and Safari provide this under a prefix. Firefox does not have it.
type Recognition = {
  lang: string
  onresult: (event: { results: { transcript: string }[][] }) => void
  onend: () => void
  start: () => void
  stop: () => void
}
function recognizer() {
  if (typeof window === 'undefined') return undefined
  const scope = window as unknown as Record<string, new () => Recognition>
  return scope.SpeechRecognition || scope.webkitSpeechRecognition
}

export function Accountant() {
  const { writable, write, run, demo, currency, rates, name, settings } = useFinance()
  const [visible, show] = useState(false)
  const [thread, select] = useState('')
  const [text, set] = useState('')
  const [listening, listen] = useState(false)
  const speech = useRef<Recognition>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const history = useRef<HTMLDivElement>(null)
  const conversations = useList('assistant/conversations')
  const messages = useList(
    thread ? 'assistant/conversations/' + thread + '/messages' + (demo ? '?currency=' + currency : '') : ''
  )
  useEffect(() => {
    if (history.current) history.current.scrollTop = thread ? history.current.scrollHeight : 0
  }, [messages.record, thread])
  function edit(draft: string) {
    set(draft)
    input.current?.focus()
  }
  function dictate() {
    if (speech.current) return speech.current.stop()
    const Recognizer = recognizer()!
    const session = new Recognizer()
    session.lang = document.documentElement.lang || 'en'
    session.onresult = ({ results }) =>
      set((draft) => (draft + ' ' + results[0][0].transcript).trim().slice(0, limit))
    session.onend = () => {
      speech.current = null
      listen(false)
    }
    speech.current = session
    listen(true)
    session.start()
  }
  function attach(file?: File) {
    if (!file) return
    run(async () => {
      const content = await file.text()
      if (text.length + content.length + file.name.length + 2 > limit) throw Error('File is too long for one message')
      edit((text + '\n' + file.name + '\n' + content).trim())
    })
  }
  function close() {
    show(false)
    trigger.current?.focus()
  }
  const past = !demo && !!conversations.record?.items.length && (
    <span className="fn-history fn-icon" title={t('Conversations')}>
      <History size={20} />
      <select
        aria-label={t('Conversations')}
        value={thread}
        onChange={(e) => {
          select(e.target.value)
          set('')
        }}
      >
        <option value="">{t('New conversation')}</option>
        {conversations.record?.items.map((row) => (
          <option key={row.id} value={row.id}>
            {row.details.title}
          </option>
        ))}
      </select>
    </span>
  )
  return (
    <>
      <button
        ref={trigger}
        className="fn-mobile fn-primary"
        aria-expanded={visible}
        onClick={() => {
          show(true)
          requestAnimationFrame(() => (input.current || closeButton.current)?.focus())
        }}
      >
        <Sparkles />
        {t('AI Accountant')}
      </button>
      <aside
        className={'fn-chat fn-card ' + (visible ? 'fn-show' : '')}
        role={visible ? 'dialog' : undefined}
        aria-modal={visible || undefined}
        aria-label={t('AI Accountant')}
        onKeyDown={(e) => {
          if (!visible) return
          if (e.key === 'Escape') close()
          if (e.key !== 'Tab') return
          const controls = e.currentTarget.querySelectorAll<HTMLElement>(
            'button:not(:disabled),select,textarea,input:not(:disabled),a[href]'
          )
          const first = controls[0],
            last = controls[controls.length - 1]
          if (e.shiftKey && e.target === first) {
            e.preventDefault()
            last.focus()
          }
          if (!e.shiftKey && e.target === last) {
            e.preventDefault()
            first.focus()
          }
        }}
      >
        <div className="fn-chat-head">
          <Sparkles size={34} />
          <h2>
            {t('AI Accountant')}
            {uiDirection() === 'rtl' && <small lang="en">AI Accountant</small>}
          </h2>
          {!demo && !writable ? (
            <span className="fn-badge">{t('Read only')}</span>
          ) : settings?.assistant_ready === false ? (
            <span className="fn-badge fn-out">{t('Not set up')}</span>
          ) : messages.record?.items[0]?.details.unavailable ? (
            <span className="fn-badge fn-out">{t('AI Accountant unavailable')}</span>
          ) : (
            <span className="fn-badge fn-in">
              <i /> {t('Connected')}
            </span>
          )}
          <button ref={closeButton} className="fn-close" aria-label={t('Close')} onClick={close}>
            <X />
          </button>
        </div>
        {conversations.notice}
        <div className="fn-messages" ref={history} aria-live="polite">
          {!thread && (
            <>
              <article className="fn-tint fn-hello">
                <strong>
                  {t('Hello')} {name && <bdi>{name}</bdi>} 👋
                </strong>
                <p>{t('I am your AI accountant. How can I help with your finances today?')}</p>
              </article>
              {(writable || demo) &&
                suggestions.map(([prompt, Icon], index) => (
                  <button key={prompt} onClick={() => (demo ? select(String(index + 1)) : edit(t(prompt)))}>
                    <Icon size={22} />
                    {t(prompt)}
                  </button>
                ))}
            </>
          )}
          {messages.notice}
          {messages.record?.items
            .slice()
            .reverse()
            .map((row) => (
              <Reply key={row.id} details={row.details} edit={edit} close={close} />
            ))}
        </div>
        {writable ? (
          <form
            className="fn-composer"
            onSubmit={(e) => {
              e.preventDefault()
              if (!text.trim()) return
              run(async () => {
                const reply = await write('assistant/messages', {
                  text,
                  currency,
                  rates,
                  conversation_id: thread ? Number(thread) : undefined,
                })
                select(String(reply.conversation_id))
                set('')
              })
            }}
          >
            <textarea
              ref={input}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  e.currentTarget.form?.requestSubmit()
                }
              }}
              aria-label={t('Ask the accountant')}
              placeholder={t('Write your request here…')}
              required
              maxLength={limit}
              value={text}
              onChange={(e) => set(e.target.value)}
            />
            <label className="fn-icon" title={t('Attach a text or CSV file')}>
              <Paperclip size={20} />
              <input
                type="file"
                accept=".txt,.csv,text/plain,text/csv"
                aria-label={t('Attach a text or CSV file')}
                onChange={(e) => {
                  attach(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
            </label>
            {recognizer() && (
              <button
                type="button"
                className="fn-icon"
                aria-label={t('Dictate')}
                title={t('Dictate')}
                aria-pressed={listening}
                onClick={dictate}
              >
                <Mic size={20} />
              </button>
            )}
            {past}
            <button className="fn-primary" aria-label={t('Send')}>
              <Send size={20} />
            </button>
          </form>
        ) : demo ? (
          <div className="fn-composer" aria-hidden="true">
            <p>{t('Write your request here…')}</p>
            <span className="fn-icon">
              <Paperclip size={20} />
            </span>
            <span className="fn-icon">
              <Mic size={20} />
            </span>
            <span className="fn-primary">
              <Send size={20} />
            </span>
          </div>
        ) : (
          <div className="fn-row">
            {t('Read only')} {past}
          </div>
        )}
      </aside>
    </>
  )
}
