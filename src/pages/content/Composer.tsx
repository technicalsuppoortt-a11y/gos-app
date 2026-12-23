import React from 'react'
import { ArrowRight, Bookmark, CalendarClock, Check, Eye, FolderOpen, Heart, Layers, MessageCircle, Pencil, Save, Send, Share2, Sparkles, ThumbsUp, Trash2, Upload, UserRound, Users, Zap } from 'lucide-react'
import { translateText as t } from '../../i18n/display'
import { formatMediaBytes } from '../../backend/mediaStorage'
import { Modal, useIsMobile } from '../ads/shared'
import { contentApi } from './api'
import { captionFor, checkDraft, type Issue, type Section } from './logic'
import { useContent } from './context'
import { LibraryDialog, uploadChecked } from './LibraryDialog'
import { Confirm, Cover, DateTimeFields, FORMATS, PLATFORM_NAME, PlatformMark, fill, showDate, showTime, useAction, useLoad } from './ui'
import type { Account, Media, PostDraft } from './types'

const STEPS: { id: Section | 'review'; label: string }[] = [
  { id: 'accounts', label: 'Choose accounts' }, { id: 'format', label: 'Content type' }, { id: 'media', label: 'Upload the file' },
  { id: 'caption', label: 'Write the text' }, { id: 'schedule', label: 'Time of publishing' }, { id: 'review', label: 'Review and publish' },
]
const TEMPLATES: { name: string; lines: string[] }[] = [
  { name: 'Tip', lines: ['A quick tip about …', '', 'Why it matters: …', 'Try it today: …'] },
  { name: 'Offer', lines: ['Our offer on … until …', '', 'What you get: …', 'To book, send us a message.'] },
  { name: 'Question', lines: ['What is the hardest part of …?', '', 'Tell us in the comments and we will answer you.'] },
]
const EMPTY: PostDraft = { caption: '', hashtags: [], format: null, media: [], accounts: [], captions: {}, scheduled_at: null }

export function Composer({ initial, onClose }: { initial: Partial<PostDraft>; onClose: () => void }) {
  const { accounts, timeZone, reloadPosts, upsertPost, openPost } = useContent()
  const mobile = useIsMobile()
  const [draft, setDraft] = React.useState<PostDraft>(() => ({ ...EMPTY, ...initial }))
  const [later, setLater] = React.useState(initial.id ? !!initial.scheduled_at : true)
  const [step, setStep] = React.useState(0)
  const [tried, setTried] = React.useState(false)
  const [leaving, setLeaving] = React.useState(false)
  const { busy, run } = useAction()
  const body = React.useRef<HTMLDivElement>(null)
  const first = React.useRef(draft)
  const set = (patch: Partial<PostDraft>) => setDraft(d => ({ ...d, ...patch }))
  const review = step === 5
  const { data: library } = useLoad(contentApi.library)

  const issues = checkDraft({ ...draft, scheduled_at: later ? draft.scheduled_at : null }, accounts)
  if (later && !draft.scheduled_at) issues.push({ section: 'schedule', text: 'Choose the day and time.' })
  const done = (id: Section | 'review') => id !== 'review' && !issues.some(i => i.section === id) && (id !== 'caption' || !!(draft.caption.trim() || Object.values(draft.captions).some(c => c.trim())))
  // On the single working screen the stepper points at the first section still missing something.
  const open = STEPS.findIndex(s => !done(s.id))
  const current = mobile || review ? step : open
  const go = (n: number) => {
    if (n === 5 && issues.length) {
      setTried(true)
      n = STEPS.findIndex(s => s.id === issues[0].section)
    }
    setStep(n)
    if (n < 5) requestAnimationFrame(() => body.current?.querySelector(`[data-step="${STEPS[n].id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
  }
  const close = () => { if (draft === first.current) onClose(); else setLeaving(true) }
  const save = (as: 'draft' | 'schedule' | 'now') => void run(async () => {
    const saved = await contentApi.savePost(draft, as)
    upsertPost?.(saved)
    await Promise.resolve(reloadPosts())
    onClose()
    if (as === 'now') openPost(saved.id)
  }, as === 'draft' ? 'Saved as a draft.' : as === 'schedule' ? 'Scheduled. It will be published at its time.' : undefined)

  // What is wrong shows next to its own section once the client tries to continue; limits show right away.
  const notes = (id: Section) => issues.filter(i => i.section === id && (tried || i.account_id))
  const show = (id: Section) => !mobile || STEPS[step].id === id
  const props = { draft, set, accounts, notes }
  if (leaving) return <Confirm title="Leave without saving?" action="Leave" danger onClose={() => setLeaving(false)} onConfirm={async () => onClose()}><p>{t('What you wrote in this post will be lost. You can go back and save it as a draft.')}</p></Confirm>
  return (
    <Modal title={draft.id ? 'Edit post' : 'Create a new post'} onClose={close} wide className="cn-composer">
      <ol className="cn-steps">
        {STEPS.map((s, i) => (
          <li key={s.id} className={`${i === current ? 'is-current' : ''} ${done(s.id) ? 'is-done' : ''}`}>
            <button type="button" aria-current={i === current ? 'step' : undefined} onClick={() => go(i)}><i>{done(s.id) ? <Check size={14} strokeWidth={3} /> : i + 1}</i><span>{t(s.label)}</span></button>
          </li>
        ))}
      </ol>
      <div className="cn-composer-body" ref={body}>
        {review ? <Review draft={draft} accounts={accounts} later={later} /> : (
          <div className="cn-work">
            {show('accounts') && <AccountsSection {...props} />}
            <div className="cn-work-a">
              {show('format') && <FormatSection {...props} />}
              {show('media') && draft.format !== 'text' && <MediaSection {...props} limit={library?.max_file_bytes} />}
              {mobile && STEPS[step].id === 'media' && draft.format === 'text' && <p className="ad-note">{t('A text post needs no file. Continue to the next step.')}</p>}
            </div>
            {show('caption') && <CaptionSection {...props} />}
            {(!mobile || STEPS[step].id === 'caption') && <Preview draft={draft} accounts={accounts} />}
            {show('schedule') && (
              <section className="ad-box cn-sec cn-sec-wide" data-step="schedule">
                <div className="cn-timing"><h4><CalendarClock size={18} aria-hidden="true" />{t('Time of publishing')}</h4>
                  <div className="ad-pillset" role="radiogroup" aria-label={t('Time of publishing')}>
                    <button type="button" role="radio" aria-checked={later} onClick={() => setLater(true)}><CalendarClock size={17} />{t('Schedule for later')}</button>
                    <button type="button" role="radio" aria-checked={!later} onClick={() => setLater(false)}><Zap size={17} />{t('Publish now')}</button>
                  </div>
                  {later ? <DateTimeFields value={draft.scheduled_at} timeZone={timeZone} onChange={scheduled_at => set({ scheduled_at })} /> : <p className="ad-muted">{t('It is sent only after you confirm in the review step.')}</p>}
                </div>
                <Notes issues={notes('schedule')} accounts={accounts} />
              </section>
            )}
          </div>
        )}
      </div>
      <footer className="cn-composer-foot">
        <button type="button" className="ad-btn" disabled={busy} onClick={() => save('draft')}><Save size={17} />{t('Save as draft')}</button>
        <span className="ad-grow" />
        {step > 0 && (mobile || review) && <button type="button" className="ad-btn" onClick={() => setStep(step - 1)}>{t('Back')}</button>}
        {review
          ? <button type="button" className="ad-btn ad-btn-primary" disabled={busy} onClick={() => save(later ? 'schedule' : 'now')}>{later ? <CalendarClock size={17} /> : <Send size={17} />}{t(later ? 'Confirm the schedule' : 'Publish now')}</button>
          : <button type="button" className="ad-btn ad-btn-primary" onClick={() => go(mobile ? step + 1 : 5)}>{t(mobile && step < 4 ? 'Next' : 'Next: review and publish')}<ArrowRight size={17} /></button>}
      </footer>
    </Modal>
  )
}

type SectionProps = { draft: PostDraft; set: (patch: Partial<PostDraft>) => void; accounts: Account[]; notes: (id: Section) => Issue[] }

function Notes({ issues, accounts }: { issues: Issue[]; accounts: Account[] }) {
  if (!issues.length) return null
  return (
    <ul className="cn-notes" role="alert">
      {issues.map((i, n) => { const a = accounts.find(x => x.id === i.account_id); return <li key={n}>{a && <><PlatformMark platform={a.platform} size={15} /> <bdi>{a.name}</bdi>: </>}{t(i.text)}</li> })}
    </ul>
  )
}

function AccountsSection({ draft, set, accounts, notes }: SectionProps) {
  const { goTo } = useContent()
  return (
    <section className="ad-box cn-sec cn-sec-wide" data-step="accounts">
      <h4><Users size={18} aria-hidden="true" />{t('Choose accounts')}</h4>
      {accounts.length === 0 && <p className="ad-note">{t('No accounts linked yet')} <button type="button" className="ad-link" onClick={() => goTo('accounts')}>{t('Accounts')}</button></p>}
      <div className="cn-pick">
        {accounts.map(a => {
          const on = draft.accounts.includes(a.id), off = a.capabilities.publish !== 'yes'
          return (
            <label key={a.id} className={`${on ? 'is-on' : ''} ${off ? 'is-off' : ''}`}>
              <input type="checkbox" checked={on} disabled={off && !on} onChange={() => set({ accounts: on ? draft.accounts.filter(x => x !== a.id) : [...draft.accounts, a.id] })} />
              <PlatformMark platform={a.platform} size={26} />
              <span><b><bdi>{a.name}</bdi></b><small>{off ? t(a.connection === 'expired' ? 'Connection expired' : 'Missing permission') : <bdi>{a.handle}</bdi>}</small></span>
            </label>
          )
        })}
      </div>
      <Notes issues={notes('accounts')} accounts={accounts} />
    </section>
  )
}

function FormatSection({ draft, set, accounts, notes }: SectionProps) {
  const chosen = accounts.filter(a => draft.accounts.includes(a.id))
  return (
    <section className="ad-box cn-sec" data-step="format">
      <h4><Layers size={18} aria-hidden="true" />{t('Content type')}</h4>
      <div className="cn-formats-pick" role="radiogroup" aria-label={t('Content type')}>
        {FORMATS.map(f => {
          const missing = chosen.filter(a => !a.formats.includes(f.value))
          return (
            <button key={f.value} type="button" role="radio" aria-checked={draft.format === f.value} onClick={() => set({ format: f.value, media: draft.media.filter(m => (f.value === 'image' ? m.kind === 'image' : f.value === 'text' || m.kind === 'video')) })}>
              <f.icon size={22} aria-hidden="true" />{t(f.label)}
              {missing.length > 0 && <small>{fill('Not on {0}', [...new Set(missing.map(a => t(PLATFORM_NAME[a.platform])))].join(' · '))}</small>}
            </button>
          )
        })}
      </div>
      <Notes issues={notes('format')} accounts={accounts} />
    </section>
  )
}

function MediaSection({ draft, set, accounts, notes, limit }: SectionProps & { limit?: number }) {
  const { busy, run } = useAction()
  const [open, setOpen] = React.useState(false)
  const [over, setOver] = React.useState(false)
  const kind = !draft.format ? 'all' : draft.format === 'image' ? 'image' : 'video'
  const accept = kind === 'all' ? 'image/*,video/*' : `${kind}/*`
  // Before a type is chosen, the file decides it; the client can still change it.
  const use = (m: Media) => set({ media: [m], ...(draft.format ? {} : { format: m.kind === 'image' ? 'image' as const : 'reel' as const }) })
  const file = draft.media[0]
  const upload = (f?: File) => {
    if (f && limit) void run(async () => {
      if (kind !== 'all' && !f.type.startsWith(`${kind}/`)) throw new Error(kind === 'image' ? 'This content type needs a photo.' : 'This content type needs a video.')
      use(await uploadChecked(f, limit))
    })
  }
  return (
    <section className="ad-box cn-sec" data-step="media">
      <h4><Upload size={18} aria-hidden="true" />{t('Upload the file')}</h4>
      {file ? (
        <div className="cn-chosen">
          <Cover media={file} className="is-wide" />
          <div className="ad-row"><span className="ad-grow"><b dir="ltr">{file.name}</b><small className="ad-muted">{formatMediaBytes(file.size)}</small></span>
            <button type="button" className="ad-icon-btn" onClick={() => set({ media: [] })} aria-label={t('Remove')} title={t('Remove')}><Trash2 size={16} /></button></div>
        </div>
      ) : (
        <label className={`cn-drop ${over ? 'is-over' : ''}`} onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); upload(e.dataTransfer.files[0]) }}>
          <Upload size={26} aria-hidden="true" /><b>{t(busy ? 'Uploading…' : 'Drop the file here or choose it from your device')}</b>
          {limit && <small>{fill('Largest file: {0}', formatMediaBytes(limit))}</small>}
          <input type="file" accept={accept} disabled={busy || !limit} onChange={e => { upload(e.target.files?.[0]); e.target.value = '' }} />
        </label>
      )}
      <button type="button" className="ad-btn" onClick={() => setOpen(true)}><FolderOpen size={16} />{t('Choose from the library')}</button>
      <Notes issues={notes('media')} accounts={accounts} />
      {open && <LibraryDialog kind={kind} onClose={() => setOpen(false)} onPick={m => { use(m); setOpen(false) }} />}
    </section>
  )
}

function CaptionSection({ draft, set, accounts, notes }: SectionProps) {
  const [way, setWay] = React.useState<'ai' | 'template' | 'manual'>(draft.caption ? 'manual' : 'ai')
  const [prompt, setPrompt] = React.useState('')
  const [only, setOnly] = React.useState('')
  const [tag, setTag] = React.useState('')
  const { busy, run } = useAction()
  const chosen = accounts.filter(a => draft.accounts.includes(a.id))
  const account = chosen.find(a => a.id === only)
  const custom = account ? draft.captions[account.id] : undefined
  const write = (caption: string) => set(account ? { captions: { ...draft.captions, [account.id]: caption } } : { caption })
  const limit = account?.limits.caption ?? (chosen.length ? Math.min(...chosen.map(a => a.limits.caption)) : null)
  const length = Math.max(0, ...(account ? [account] : chosen).map(a => [...captionFor(draft, a.id)].length), chosen.length ? 0 : [...draft.caption].length)
  const addTag = () => {
    const clean = tag.trim().replace(/^#+/, '').replace(/\s+/g, '_')
    if (clean && !draft.hashtags.includes(`#${clean}`)) set({ hashtags: [...draft.hashtags, `#${clean}`] })
    setTag('')
  }
  return (
    <section className="ad-box cn-sec cn-work-b" data-step="caption">
      <div className="cn-sec-head"><h4><Pencil size={18} aria-hidden="true" />{t('Write the text')}</h4>
      <div className="cn-ways" role="radiogroup" aria-label={t('How to write')}>
        {([['ai', 'AI assistant', Sparkles], ['template', 'Ready templates', Layers], ['manual', 'Write it myself', Pencil]] as const).map(([id, label, Icon]) => <button key={id} type="button" role="radio" aria-checked={way === id} onClick={() => setWay(id)}><Icon size={15} />{t(label)}</button>)}
      </div></div>
      {way === 'ai' && (
        <div className="cn-ai">
          <label htmlFor="cn-prompt">{t('Tell the assistant what the post is about')}</label>
          <textarea id="cn-prompt" rows={1} value={prompt} onChange={e => setPrompt(e.target.value)} placeholder={t('Example: a post about our new course for beginners')} dir="auto" />
          <button type="button" className="ad-btn ad-btn-primary" disabled={busy || !prompt.trim()} onClick={() => void run(async () => { const r = await contentApi.writeCaption(prompt); write(r.caption); set({ hashtags: [...new Set([...draft.hashtags, ...r.hashtags])] }) }, 'The text is ready. Review it before publishing.')}><Sparkles size={16} className={busy ? 'ad-spin' : ''} />{t(busy ? 'Writing…' : draft.caption ? 'Write again' : 'Write the text')}</button>
        </div>
      )}
      {way === 'template' && <div className="ad-row ad-wrap">{TEMPLATES.map(x => <button key={x.name} type="button" className="ad-chip" onClick={() => write(x.lines.map(l => t(l)).join('\n'))}>{t(x.name)}</button>)}</div>}
      {chosen.length > 1 && (
        <div className="cn-only" role="group" aria-label={t('Text for')}>
          <button type="button" aria-pressed={!account} onClick={() => setOnly('')}>{t('All accounts')}</button>
          {chosen.map(a => <button key={a.id} type="button" aria-pressed={only === a.id} onClick={() => setOnly(a.id)}><PlatformMark platform={a.platform} size={16} /><bdi>{a.name}</bdi>{draft.captions[a.id] !== undefined && <i aria-label={t('Has its own text')} />}</button>)}
        </div>
      )}
      <textarea className="cn-text" rows={3} value={custom ?? draft.caption} onChange={e => write(e.target.value)} placeholder={t('Write your post here…')} aria-label={t('Post text')} dir="auto" />
      <div className="ad-row ad-row-between ad-small">
        {custom !== undefined ? <button type="button" className="ad-link" onClick={() => { const { [account!.id]: _, ...rest } = draft.captions; set({ captions: rest }) }}>{t('Use the shared text again')}</button> : <span className="ad-muted">{account ? t('Typing here changes the text for this account only.') : ''}</span>}
        {limit !== null && <span className={`ad-count ${length > limit ? 'is-over' : ''}`} dir="ltr">{length} / {limit}</span>}
      </div>
      <div className="ad-chipbox">
        {draft.hashtags.map(h => <span key={h} className="ad-tagchip"><bdi>{h}</bdi><button type="button" aria-label={`${t('Remove')} ${h}`} onClick={() => set({ hashtags: draft.hashtags.filter(x => x !== h) })}>×</button></span>)}
        <input value={tag} onChange={e => setTag(e.target.value)} onBlur={addTag} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addTag() } }} placeholder={t('Add a hashtag')} aria-label={t('Add a hashtag')} dir="auto" />
      </div>
      <Notes issues={notes('caption')} accounts={accounts} />
    </section>
  )
}

function Preview({ draft, accounts }: { draft: PostDraft; accounts: Account[] }) {
  const chosen = accounts.filter(a => draft.accounts.includes(a.id))
  const [id, setId] = React.useState('')
  const a = chosen.find(x => x.id === id) ?? chosen[0]
  const caption = a ? captionFor(draft, a.id) : [draft.caption, draft.hashtags.join(' ')].filter(Boolean).join('\n\n')
  const text = caption && <p dir="auto">{caption}</p>
  return (
    <section className="ad-box cn-sec cn-preview">
      <div className="cn-sec-head"><h4><Eye size={18} aria-hidden="true" />{t('Preview')}</h4>
      {chosen.length > 1 && <div className="cn-only">{chosen.map(x => <button key={x.id} type="button" aria-pressed={a?.id === x.id} onClick={() => setId(x.id)} aria-label={`${t(PLATFORM_NAME[x.platform])} · ${x.name}`} title={x.name}><PlatformMark platform={x.platform} size={18} /></button>)}</div>}</div>
      <div className="cn-phone" title={t('An approximate preview. The platform may crop or shorten it differently.')}>
        <div className="ad-row"><span className="cn-avatar" aria-hidden="true"><UserRound size={16} /></span><b className="ad-grow"><bdi>{a?.name ?? t('Your account')}</bdi></b>{a && <PlatformMark platform={a.platform} size={18} />}</div>
        {a?.platform === 'facebook' && text}
        {draft.format !== 'text' && <Cover media={draft.media[0]} className={draft.format === 'reel' ? 'is-reel' : 'is-square'} />}
        <div className="cn-phone-acts" aria-hidden="true">{a?.platform === 'facebook' ? <><ThumbsUp size={17} /><MessageCircle size={17} /><Share2 size={17} /></> : <><Heart size={18} /><MessageCircle size={18} /><Send size={18} /><Bookmark size={18} /></>}</div>
        {a?.platform !== 'facebook' && text}
      </div>
      <small className="ad-muted cn-approx">{t('An approximate preview. The platform may crop or shorten it differently.')}</small>
    </section>
  )
}

function Review({ draft, accounts, later }: { draft: PostDraft; accounts: Account[]; later: boolean }) {
  const { timeZone } = useContent()
  const chosen = accounts.filter(a => draft.accounts.includes(a.id))
  return (
    <div className="cn-review">
      <div className="ad-stack-sm">
        <div className="ad-ready"><Check size={24} aria-hidden="true" /><div><b>{t('Everything is ready. Review it once more.')}</b><p>{t('Nothing is sent before you press the confirm button.')}</p></div></div>
        <ul className="ad-review">
          <li><span>{t('Content type')}</span><b>{t(FORMATS.find(f => f.value === draft.format)?.label ?? 'Choose the content type.')}</b></li>
          <li><span>{t('Time of publishing')}</span><b>{later && draft.scheduled_at ? `${showDate(draft.scheduled_at, timeZone, true)} · ${showTime(draft.scheduled_at, timeZone)}` : t('Right after you confirm')}</b></li>
          {later && <li><span>{t('Workspace time zone')}</span><b><bdi>{timeZone}</bdi></b></li>}
        </ul>
        <h4>{t('It will be published to')}</h4>
        <ul className="cn-targets">
          {chosen.map(a => <li key={a.id}><div className="ad-row"><PlatformMark platform={a.platform} size={24} /><b className="ad-grow"><bdi>{a.name}</bdi></b>{draft.captions[a.id] !== undefined && <span className="ad-pill ad-pill-brand">{t('Has its own text')}</span>}</div><p dir="auto" className="cn-caption">{captionFor(draft, a.id) || t('No text yet')}</p></li>)}
        </ul>
        {!draft.caption.trim() && <p className="ad-note ad-note-warn">{t('This post has no text. You can still publish it.')}</p>}
        <p className="ad-muted ad-small">{t('It shows as published only after each platform confirms it.')}</p>
      </div>
      <Preview draft={draft} accounts={accounts} />
    </div>
  )
}
