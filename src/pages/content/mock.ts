import type { Account, AgentLog, AgentMessage, AgentState, Analytics, Comment, ContentApi, Format, Library, Media, Metric, Post, PostDraft, Recommendation, Reply, ReplyRule, Stage, Target } from './types'
import { addDays, fromZone, inZone } from './logic'
import callPhoto from '../../assets/products/strategy-call.jpg'
import kitPhoto from '../../assets/products/agency-kit.jpg'
import coursePhoto from '../../assets/products/ai-course.jpg'
import socialPhoto from '../../assets/products/social-pack.jpg'
import growthPhoto from '../../assets/products/growth-bundle.jpg'
import funnelPhoto from '../../assets/products/funnel-setup.jpg'

/** Sample data for the demo account and local development. It lives in memory and reaches no platform. */

const ZONE = 'Africa/Cairo'
const today = inZone(new Date(), ZONE).date
const at = (day: number, hour: number, minute = 0) => fromZone(addDays(today, day), hour, minute, ZONE)
const ago = (minutes: number) => new Date(Date.now() - minutes * 6e4).toISOString()
let counter = 0
const uid = (p: string) => `${p}-${++counter}`
const wait = (ms = 350) => new Promise<void>(r => setTimeout(r, ms))
const copy = <T,>(v: T): T => structuredClone(v)
const MB = 1024 * 1024
const EXPIRED = 'The connection has expired. Reconnect the account first.'

const FB_LIMITS = { caption: 63206, hashtags: null, image_types: ['image/jpeg', 'image/png', 'image/webp'], video_types: ['video/mp4', 'video/quicktime'] }
const IG_LIMITS = { caption: 2200, hashtags: 30, image_types: ['image/jpeg'], video_types: ['video/mp4', 'video/quicktime'] }
const ALL = { publish: 'yes', delete: 'yes', comments: 'yes', private_replies: 'yes', messages: 'yes', analytics: 'yes' } as const
const FB_FORMATS: Format[] = ['image', 'video', 'reel', 'text'], IG_FORMATS: Format[] = ['image', 'reel']

let accounts: Account[] = [
  { id: 'fb-academy', platform: 'facebook', name: 'Mohamed Joe Academy', handle: 'mohamedjoe.academy', connection: 'connected', formats: FB_FORMATS, capabilities: { ...ALL }, limits: FB_LIMITS },
  { id: 'ig-academy', platform: 'instagram', name: 'Mohamed Joe Academy', handle: '@mohamedjoe.academy', connection: 'connected', formats: IG_FORMATS, capabilities: { ...ALL }, limits: IG_LIMITS },
  { id: 'fb-store', platform: 'facebook', name: 'Joe Store', handle: 'joestore.eg', connection: 'expired', formats: FB_FORMATS, capabilities: { publish: 'no_permission', delete: 'no_permission', comments: 'no_permission', private_replies: 'no_permission', messages: 'no_permission', analytics: 'no_permission' }, limits: FB_LIMITS },
  { id: 'ig-store', platform: 'instagram', name: 'Joe Store', handle: '@joestore.eg', connection: 'missing_permission', formats: IG_FORMATS, capabilities: { ...ALL, delete: 'no_permission', comments: 'no_permission', private_replies: 'no_permission', analytics: 'no_permission' }, limits: IG_LIMITS },
]

const photo = (id: string, name: string, url: string, mime = 'image/jpeg'): Media => ({ id, name, kind: 'image', mime, size: 2.4 * MB, url })
const clip = (id: string, name: string, poster: string, duration: number): Media => ({ id, name, kind: 'video', mime: 'video/mp4', size: 18 * MB, url: '', poster, duration })
const M = {
  call: photo('m-call', 'strategy-call.jpg', callPhoto),
  kit: photo('m-kit', 'agency-kit.jpg', kitPhoto),
  course: clip('m-course', 'ai-course.mp4', coursePhoto, 45),
  social: photo('m-social', 'social-pack.jpg', socialPhoto),
  growth: photo('m-growth', 'growth-bundle.png', growthPhoto, 'image/png'),
  funnel: clip('m-funnel', 'funnel-setup.mp4', funnelPhoto, 30),
}
const library: Library = { items: Object.values(M), used_bytes: 4.2 * 1024 * MB, limit_bytes: null, max_file_bytes: 100 * MB }

const num = (value: number, change?: number): Metric => ({ value, change })
const NOT_READY: Metric = { value: null, reason: 'not_ready' }
const NO_ACCESS: Metric = { value: null, reason: 'no_permission' }
const waiting = (...ids: string[]): Target[] => ids.map(account_id => ({ account_id, status: 'waiting' }))
const live = (when: string, rows: [string, number, number][]): Target[] => rows.map(([account_id, views, engagement]) => ({ account_id, status: 'published', published_at: when, metrics: { views: num(views), engagement: num(engagement) } }))
const post = (id: string, caption: string, format: Format, media: Media[], stage: Stage, scheduled_at: string | null, targets: Target[], extra: Partial<Post> = {}): Post => ({ id, caption, hashtags: [], format, media, stage, scheduled_at, targets, created_by: 'person', ...extra })

let posts: Post[] = [
  post('p1', 'احجز مكالمتك الاستراتيجية المجانية وابدأ خطتك التسويقية', 'image', [M.call], 'scheduled', at(1, 10), waiting('ig-academy', 'fb-academy'), { hashtags: ['#تسويق', '#بيزنس'] }),
  post('p2', 'إزاي تستخدم الذكاء الاصطناعي في شغلك كل يوم؟', 'reel', [M.course], 'scheduled', at(2, 18), waiting('ig-academy')),
  post('p3', '٥ أخطاء بتضيّع ميزانية إعلاناتك', 'image', [M.social], 'needs_approval', at(2, 20), waiting('ig-academy', 'fb-academy'), {
    created_by: 'agent', hashtags: ['#إعلانات'], reason: 'منشورات النصائح حققت تفاعلًا أعلى من منشورات العروض خلال آخر 30 يومًا.',
    evidence: [{ label: 'متوسط تفاعل النصائح', value: '412' }, { label: 'متوسط تفاعل العروض', value: '268' }, { label: 'عدد المنشورات', value: '14' }],
  }),
  post('p4', 'باقة النمو: كل اللي محتاجه علشان تكبّر مشروعك', 'image', [M.growth], 'scheduled', at(4, 12, 30), waiting('fb-academy')),
  post('p5', 'من غير فانل واضح، الإعلان بيجيب زيارات مش عملاء', 'video', [M.funnel], 'draft', null, waiting('fb-academy')),
  post('p6', 'أدوات الوكالة في ملف واحد', 'image', [M.kit], 'sent', at(-1, 11), [...live(at(-1, 11), [['fb-academy', 5230, 288]]), { account_id: 'fb-store', status: 'failed', error: { message: EXPIRED, retryable: true } }]),
  post('p7', 'الاستمرارية هي سر النتائج', 'text', [], 'sent', at(-2, 14), live(at(-2, 14), [['fb-academy', 3120, 190]])),
  post('p8', 'شرح كورس الذكاء الاصطناعي في 45 ثانية', 'reel', [M.course], 'sent', at(-3, 19), live(at(-3, 19), [['ig-academy', 18420, 1260], ['fb-academy', 7310, 402]])),
  post('p9', 'عرض نهاية الأسبوع على باقات السوشيال ميديا', 'image', [M.social], 'sent', at(-4, 13), [{ account_id: 'fb-store', status: 'failed', error: { message: EXPIRED, retryable: true } }]),
  post('p10', 'احجز مكالمتك قبل ما المواعيد تخلص', 'image', [M.call], 'sent', at(-6, 10), [{ account_id: 'ig-academy', status: 'published', published_at: at(-6, 10), metrics: { views: num(6940), engagement: NOT_READY } }]),
]

let comments: Comment[] = [
  { id: 'c1', account_id: 'ig-academy', post_id: 'p8', author: 'Sarah Ahmed', handle: '@sarah.ahmed', text: 'السعر كام؟ وهل فيه تقسيط؟', at: ago(5), replies: [], suggestion: { text: 'أهلًا سارة، الكورس بـ 1,499 جنيه ومتاح تقسيط على 3 دفعات. تحبي أبعتلك رابط الحجز؟', reason: 'السعر والتقسيط من صفحة منتج «كورس الذكاء الاصطناعي» في معرفة نشاطك.' } },
  { id: 'c2', account_id: 'fb-academy', post_id: 'p8', author: 'Khaled Mostafa', handle: 'khaled.mostafa', text: 'الشرح ممتاز 👏', at: ago(12), replies: [] },
  { id: 'c3', account_id: 'fb-academy', post_id: 'p6', author: 'Mona Hassan', handle: 'mona.hassan', text: 'ممكن تفاصيل أكتر؟', at: ago(64), replies: [{ id: 'r1', text: 'أهلًا منى، بعتنالك التفاصيل في رسالة خاصة.', source: 'automation', rule: 'كلمة «تفاصيل»', private: false, status: 'sent', at: ago(63) }] },
  { id: 'c4', account_id: 'ig-academy', post_id: 'p10', author: 'Ahmed Samir', handle: '@ahmed.samir', text: 'المواعيد المتاحة إمتى؟', at: ago(180), replies: [{ id: 'r2', text: 'متاح الأحد والثلاثاء من 4 لـ 8 مساءً.', source: 'person', private: false, status: 'sent', at: ago(150) }] },
  { id: 'c5', account_id: 'ig-academy', post_id: 'p8', author: 'Nourhan Ali', handle: '@nourhan.ali', text: 'الكورس مناسب للمبتدئين؟', at: ago(1500), replies: [{ id: 'r3', text: 'أيوه، بيبدأ من الأساسيات خطوة بخطوة.', source: 'agent', private: false, status: 'sent', at: ago(1490) }] },
]
const rules: ReplyRule[] = [
  { id: 'rule-1', name: 'كلمة «تفاصيل»', trigger: 'تفاصيل، معلومات', enabled: true, account_ids: ['fb-academy', 'ig-academy'], replies: 38 },
  { id: 'rule-2', name: 'سؤال السعر', trigger: 'السعر، بكام', enabled: false, account_ids: ['ig-academy'], replies: 0 },
]

let agent: AgentState = { mode: 'assisted', paused: false, permissions: { write: true, schedule: true, publish: false, reply: false } }
const messages: AgentMessage[] = []
const log: AgentLog[] = [
  { id: 'l1', at: ago(35), action: 'Prepared a post for approval', detail: '٥ أخطاء بتضيّع ميزانية إعلاناتك', by: 'agent', status: 'done' },
  { id: 'l2', at: ago(1490), action: 'Replied to a comment', detail: 'Nourhan Ali', by: 'agent', status: 'done' },
]
const note = (action: string, detail: string, by: AgentLog['by'] = 'person') => log.unshift({ id: uid('l'), at: new Date().toISOString(), action, detail, by, status: 'done' })

const find = (id: string) => {
  const p = posts.find(x => x.id === id)
  if (!p) throw new Error('This post no longer exists.')
  return p
}
/** The platform answers a little later, so the screens show "publishing" until it confirms. */
function send(p: Post, only?: string) {
  p.stage = 'sent'
  for (const target of p.targets) {
    if (only ? target.account_id !== only : target.status === 'published') continue
    target.status = 'publishing'
    target.error = undefined
    setTimeout(() => {
      const ok = accounts.find(a => a.id === target.account_id)?.capabilities.publish === 'yes'
      if (ok) Object.assign(target, { status: 'published', published_at: new Date().toISOString(), metrics: { views: NOT_READY, engagement: NOT_READY } })
      else Object.assign(target, { status: 'failed', error: { message: EXPIRED, retryable: true } })
    }, 2600)
  }
}

const RECS: Recommendation[] = [
  { id: 'rec1', title: 'أعد استخدام فكرة شرح الكورس', text: 'حوّل الريل لصورة فيها أهم 3 نقاط وانشرها على فيسبوك.', reason: 'الريل حقق أعلى مشاهدات بين منشوراتك في الفترة دي.', period: 'آخر 30 يومًا', evidence: [{ label: 'مشاهدات الريل', value: '18,420' }, { label: 'متوسط منشوراتك', value: '6,180' }], prompt: 'اكتب منشور صورة بأهم 3 نقاط من ريل شرح كورس الذكاء الاصطناعي' },
  { id: 'rec2', title: 'انشر بين 6 و8 مساءً', text: 'خلّي منشوراتك الجاية في الفترة دي وراقب النتيجة أسبوعين.', reason: 'المنشورات في الفترة دي جابت تفاعل أعلى من باقي اليوم.', period: 'آخر 30 يومًا', evidence: [{ label: 'متوسط التفاعل 6–8 م', value: '831' }, { label: 'متوسط باقي اليوم', value: '289' }, { label: 'عدد المنشورات', value: '9' }], prompt: 'اقترح منشورين للأسبوع الجاي بين 6 و8 مساءً' },
]

export const mockApi: ContentApi = {
  async workspace() { return { timezone: ZONE } },
  async accounts() { await wait(); return copy(accounts) },
  async reconnect(id) {
    await wait(900)
    const a = accounts.find(x => x.id === id)
    if (!a) throw new Error('This account is no longer linked.')
    Object.assign(a, { connection: 'connected', capabilities: { ...ALL } })
    return copy(a)
  },
  async disconnect(id) { await wait(); accounts = accounts.filter(a => a.id !== id) },
  async posts() { await wait(200); return copy(posts) },
  async savePost(d: PostDraft, as) {
    await wait()
    const old = d.id ? posts.find(p => p.id === d.id) : undefined
    const saved: Post = {
      ...(old ?? { id: uid('new'), created_by: 'person' as const }),
      caption: d.caption, hashtags: d.hashtags, format: d.format, media: d.format === 'text' ? [] : d.media,
      stage: as === 'draft' ? 'draft' : 'scheduled',
      scheduled_at: as === 'now' ? new Date().toISOString() : d.scheduled_at,
      targets: d.accounts.map(account_id => ({ account_id, status: 'waiting', ...(d.captions[account_id] !== undefined ? { caption: d.captions[account_id] } : {}) })),
    }
    posts = old ? posts.map(p => (p.id === saved.id ? saved : p)) : [saved, ...posts]
    if (as === 'now') send(saved)
    return copy(saved)
  },
  async reschedule(id, when) {
    await wait()
    const p = find(id)
    p.scheduled_at = when
    if (p.stage === 'on_hold') p.stage = 'scheduled'
    return copy(p)
  },
  async decide(id, decision, when) {
    await wait()
    const p = find(id)
    p.stage = decision === 'approve' ? 'scheduled' : 'draft'
    if (when) p.scheduled_at = when
    note(decision === 'approve' ? 'Approved a post' : 'Declined a post', p.caption)
    return copy(p)
  },
  async retry(id, accountId) { await wait(); const p = find(id); send(p, accountId); return copy(p) },
  async deletePost(id) { await wait(); posts = posts.filter(p => p.id !== id) },
  async library() { await wait(); return copy(library) },
  async upload(file) {
    await wait(600)
    const m: Media = { id: uid('m'), name: file.name, kind: file.type.startsWith('video') ? 'video' : 'image', mime: file.type, size: file.size, url: URL.createObjectURL(file) }
    library.items.unshift(m)
    library.used_bytes += file.size
    return copy(m)
  },
  async writeCaption(prompt) {
    await wait(1100)
    return { caption: `${prompt.trim()}\n\nابدأ بخطوة صغيرة النهارده، وقولنا في التعليقات إيه أكتر حاجة محتاج مساعدة فيها.`, hashtags: ['#تسويق', '#نصائح'] }
  },
  async comments() { await wait(); return copy(comments) },
  async reply(id, text, isPrivate) {
    await wait(500)
    const r: Reply = { id: uid('r'), text, source: 'person', private: isPrivate, status: 'sent', at: new Date().toISOString() }
    comments = comments.map(c => (c.id === id ? { ...c, suggestion: undefined, replies: [...c.replies, r] } : c))
    const saved = comments.find(c => c.id === id)
    if (!saved) throw new Error('This comment no longer exists.')
    return copy(saved)
  },
  async replyRules() { await wait(); return copy(rules) },
  async agent() { return copy(agent) },
  async setAgent(next, hold) {
    await wait(250)
    if (next.paused !== agent.paused) note(next.paused ? 'Paused the agent' : 'Resumed the agent', '')
    if (next.mode !== agent.mode) note('Changed the agent mode', '')
    agent = copy(next)
    if (hold) posts.forEach(p => { if (p.stage === 'scheduled') p.stage = 'on_hold' })
    return copy(agent)
  },
  async messages() { return copy(messages) },
  async ask(text) {
    messages.push({ id: uid('msg'), role: 'user', text, at: new Date().toISOString() })
    await wait(1200)
    const answer = (reply: string, post_id?: string) => messages.push({ id: uid('msg'), role: 'agent', text: reply, at: new Date().toISOString(), post_id })
    if (agent.paused) answer('أنا متوقف دلوقتي. شغّلني تاني علشان أجهّز منشورات.')
    else {
      const manual = agent.mode === 'manual'
      const p = post(uid('new'), text, 'image', [M.kit], manual ? 'draft' : 'needs_approval', manual ? null : at(3, 19), waiting('ig-academy', 'fb-academy'), { created_by: 'agent', reason: 'جهزته بناءً على طلبك في المحادثة.' })
      posts = [p, ...posts]
      note('Prepared a post for approval', text, 'agent')
      answer(manual ? 'جهزت المنشور كمسودة تقدر تعدّلها.' : 'جهزت المنشور ده ومستني مراجعتك. مش هينزل قبل موافقتك.', p.id)
    }
    return copy(messages)
  },
  async agentLog() { return copy(log) },
  async analytics(days, accountId): Promise<Analytics> {
    await wait(450)
    const share: Record<string, number> = { 'ig-academy': 0.64, 'fb-academy': 0.36 }
    const part = accountId ? share[accountId] ?? 0 : 1
    const blocked = !part
    const whole = Array.from({ length: days }, (_, i) => Math.round(1500 + i * (1400 / days) + Math.sin(i / 2.1) * 520 + Math.cos(i / 0.9) * 210))
    // The platform has not finished counting the last day.
    const daily = whole.map((v, i) => ({ date: addDays(today, i - days + 1), views: blocked || i === days - 1 ? null : Math.round(v * part) }))
    const all = whole.slice(0, -1).reduce((s, v) => s + v, 0)
    const views = Math.round(all * part)
    const m = (value: number, change: number): Metric => (blocked ? NO_ACCESS : { value, change: days === 90 ? null : change })
    return {
      since: daily[0].date, until: today, daily,
      totals: {
        views: m(views, 18.4), reach: m(Math.round(views * 0.61), 12.1), engagement: m(Math.round(views * 0.071), 9.6), engagement_rate: m(7.1, -0.8),
        followers: blocked ? NO_ACCESS : accountId === 'fb-academy' ? NOT_READY : m(Math.round(days * 11.4), 5.2),
      },
      accounts: accounts.map(a => ({ account_id: a.id, views: share[a.id] ? num(Math.round(all * share[a.id])) : NO_ACCESS })),
      top: posts.flatMap(p => p.targets.filter(x => x.status === 'published' && (!accountId || x.account_id === accountId)).map(x => ({ post_id: p.id, account_id: x.account_id, views: x.metrics?.views ?? NOT_READY, engagement: x.metrics?.engagement ?? NOT_READY })))
        .sort((a, b) => (b.views.value ?? -1) - (a.views.value ?? -1)).slice(0, 5),
      insights: blocked ? [] : [
        { title: 'Best time to post', value: '18:00 – 20:00', text: 'Based on 9 posts in this period' },
        { title: 'Best content type', value: 'Reel', text: 'Based on 9 posts in this period' },
        { title: 'Best day', value: null, text: 'Needs more posts to tell' },
      ],
      recommendations: blocked ? [] : RECS,
    }
  },
}
