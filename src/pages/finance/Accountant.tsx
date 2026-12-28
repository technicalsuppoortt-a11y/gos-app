import { useEffect, useRef, useState } from 'react'
import { Send, Sparkles, X } from 'lucide-react'
import { translateText as t } from '../../i18n/display'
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
  'Monthly financial summary',
  'How can I reduce expenses?',
  'Plan next month’s budget',
  'Draft a customer invoice',
]
export function Accountant() {
  const { writable, write, run, demo, currency } = useFinance()
  const [visible, show] = useState(false)
  const [thread, select] = useState('')
  const [text, set] = useState('')
  const input = useRef<HTMLTextAreaElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const history = useRef<HTMLDivElement>(null)
  const conversations = useList('assistant/conversations')
  const messages = useList(
    thread ? 'assistant/conversations/' + thread + '/messages' + (demo ? '?currency=' + currency : '') : ''
  )
  useEffect(() => {
    if (history.current) history.current.scrollTop = history.current.scrollHeight
  }, [messages.record])
  function edit(draft: string) {
    set(draft)
    input.current?.focus()
  }
  function close() {
    show(false)
    trigger.current?.focus()
  }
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
        <h2>
          <Sparkles />
          {t('AI Accountant')}
          <small className="fn-badge">
            {demo
              ? t('Demo')
              : writable
                ? messages.record?.items[0]?.details.unavailable
                  ? t('AI Accountant unavailable')
                  : t('Assistant')
                : t('Read only')}
          </small>
          <button ref={closeButton} className="fn-close" aria-label={t('Close')} onClick={close}>
            <X />
          </button>
        </h2>
        {conversations.notice}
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
        <div className="fn-messages" ref={history} aria-live="polite">
          {!thread && (
            <>
              <article className="fn-tint">{t('How can I help with your finances today?')}</article>
              {(writable || demo) &&
                (demo
                  ? ['Which invoices are overdue?', 'Monthly financial summary', 'Expenses', 'Payroll']
                  : suggestions
                ).map((prompt, index) => (
                  <button key={prompt} onClick={() => (demo ? select(String(index + 1)) : edit(t(prompt)))}>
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
            onSubmit={(e) => {
              e.preventDefault()
              if (!text.trim()) return
              run(async () => {
                const reply = await write('assistant/messages', {
                  text,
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
              placeholder={t('Ask the accountant')}
              required
              maxLength={6000}
              value={text}
              onChange={(e) => set(e.target.value)}
            />
            <button className="fn-primary" aria-label={t('Send')}>
              <Send />
            </button>
          </form>
        ) : (
          <p>{t('Read only')}</p>
        )}
      </aside>
    </>
  )
}
