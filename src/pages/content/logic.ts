import type { Account, Post, PostDraft, PostStatus } from './types'

/** One status for the whole post, worked out from what each platform answered. */
export function postStatus(post: Pick<Post, 'stage' | 'targets'>): PostStatus {
  if (post.stage !== 'sent') return post.stage
  const count = (s: string) => post.targets.filter(x => x.status === s).length
  if (count('publishing') || count('waiting')) return 'publishing'
  if (count('published') === post.targets.length) return 'published'
  return count('published') ? 'partial' : 'failed'
}

/** Only posts that have not been sent can change their time. */
export const canMove = (post: Post) => post.stage === 'scheduled' || post.stage === 'needs_approval' || post.stage === 'on_hold'

/* ---- dates in the workspace time zone ---- */
export type Zoned = { date: string; hour: number; minute: number }
export function inZone(value: string | Date, timeZone: string): Zoned {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(value)).map(p => [p.type, p.value]))
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour), minute: Number(parts.minute) }
}
const asUtc = (date: string, hour: number, minute: number) => Date.parse(`${date}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00Z`)
/** The instant when the clock in `timeZone` shows this day and time. */
export function fromZone(date: string, hour: number, minute: number, timeZone: string): string {
  const wanted = asUtc(date, hour, minute)
  const offsetAt = (ms: number) => { const z = inZone(new Date(ms), timeZone); return asUtc(z.date, z.hour, z.minute) - ms }
  // Twice, because the offset can change between the first guess and the answer (summer time).
  return new Date(wanted - offsetAt(wanted - offsetAt(wanted))).toISOString()
}
export const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 864e5).toISOString().slice(0, 10)
/** Weeks start on Monday, as in the booking calendar. */
export const weekStart = (date: string) => addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7))
export function addMonths(date: string, months: number) {
  const [y, m] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 + months, 1)).toISOString().slice(0, 10)
}

/* ---- checks before publishing ---- */
export type Section = 'accounts' | 'format' | 'media' | 'caption' | 'schedule'
export type Issue = { section: Section; account_id?: string; text: string }
export const captionFor = (draft: Pick<PostDraft, 'caption' | 'captions' | 'hashtags'>, accountId: string) =>
  [draft.captions[accountId] ?? draft.caption, draft.hashtags.join(' ')].filter(x => x.trim()).join('\n\n')

export function checkDraft(draft: PostDraft, accounts: Account[], now = Date.now()): Issue[] {
  const issues: Issue[] = []
  const chosen = accounts.filter(a => draft.accounts.includes(a.id))
  const text = draft.format === 'text'
  if (!chosen.length) issues.push({ section: 'accounts', text: 'Choose at least one account.' })
  if (!draft.format) issues.push({ section: 'format', text: 'Choose the content type.' })
  if (!text && !draft.media.length) issues.push({ section: 'media', text: 'Add a photo or video.' })
  for (const a of chosen) {
    const add = (section: Section, message: string) => issues.push({ section, account_id: a.id, text: message })
    const caption = captionFor(draft, a.id)
    if (a.capabilities.publish !== 'yes') add('accounts', a.connection === 'expired' ? 'The connection has expired. Reconnect the account first.' : 'The account is missing the publishing permission.')
    if (draft.format && !a.formats.includes(draft.format)) add('format', 'This account does not support this content type.')
    for (const m of text ? [] : draft.media) {
      if (!(m.kind === 'image' ? a.limits.image_types : a.limits.video_types).includes(m.mime)) add('media', m.kind === 'image' && a.platform === 'instagram' ? 'Instagram accepts JPEG images only.' : 'This account does not accept this file type.')
    }
    if (text && !caption) add('caption', 'Write the post text.')
    if ([...caption].length > a.limits.caption) add('caption', 'The text is longer than this account allows.')
    if (a.limits.hashtags !== null && (caption.match(/#[^\s#]+/g) ?? []).length > a.limits.hashtags) add('caption', 'Too many hashtags for this account.')
  }
  if (draft.scheduled_at && Date.parse(draft.scheduled_at) <= now) issues.push({ section: 'schedule', text: 'Choose a time in the future.' })
  return issues
}
