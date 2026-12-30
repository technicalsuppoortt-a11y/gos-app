import type { FlowNode, Graph, Limits, Trigger } from '../types'
import { withCoordinates } from '../canvas/tree'

export type Lang = 'en' | 'ar'
export type FlowTemplate = {
  templatePurchase?: import('../../../backend/templatePricing').PurchasableTemplate;
  id: string
  category: string
  name: Record<Lang, string>
  description: Record<Lang, string>
  graph: Record<Lang, Graph>
  /** Where it came from: shipped with the app, the platform library, or the user's admin. */
  source: 'built-in' | 'catalog' | 'admin'
}

const graph = (triggers: Trigger[], rootId: string, nodes: Record<string, FlowNode>, limits: Limits | null = null): Graph =>
  withCoordinates({ triggers, rootId, nodes, coordinates: {}, limits })

/** Both languages share one shape; only the words differ. */
type Copy = Record<string, string>
type Build = (c: Copy) => Graph

function bilingual(id: string, category: string, en: Copy, ar: Copy, build: Build): FlowTemplate {
  return { id, category, source: 'built-in', name: { en: en.name, ar: ar.name }, description: { en: en.description, ar: ar.description }, graph: { en: build(en), ar: build(ar) } }
}

const kw = (list: string) => list.split('|')

export const BUILT_IN_TEMPLATES: FlowTemplate[] = [
  bilingual('booking-confirmation-reminders', 'Bookings', {
    name: 'Appointment confirmation and reminders', description: 'When an appointment is confirmed: a WhatsApp template goes out, then reminders one day and one hour before. Choose your approved templates first.',
    title: 'Confirmation not delivered', text: '{{fields.lead_name}} did not get the WhatsApp confirmation for {{fields.booking_date}} {{fields.booking_time}}.',
  }, {
    name: 'تأكيد الموعد والتذكير', description: 'أول ما الموعد يتأكد: قالب واتساب يوصل للعميل، وبعدها تذكير قبلها بيوم وقبلها بساعة. اختار قوالبك المعتمدة الأول.',
    title: 'رسالة التأكيد ما وصلتش', text: '{{fields.lead_name}} ما وصلتوش رسالة تأكيد موعد {{fields.booking_date}} {{fields.booking_time}}.',
  }, c => graph([{ type: 'booking', event: 'confirmed' }], 'c1', {
    c1: { type: 'send_template', templateName: '', language: '', mapping: {}, targetId: 'c2', failId: 'c6' },
    c2: { type: 'wait_until', field: 'booking_at', value: 24, unit: 'hours', direction: 'before', ifPassed: 'skip', targetId: 'c3', pastId: 'c4' },
    c3: { type: 'send_template', templateName: '', language: '', mapping: {}, targetId: 'c4', failId: 'c4' },
    c4: { type: 'wait_until', field: 'booking_at', value: 1, unit: 'hours', direction: 'before', ifPassed: 'skip', targetId: 'c5' },
    c5: { type: 'send_template', templateName: '', language: '', mapping: {} },
    c6: { type: 'notify_team', recipients: 'all', title: c.title, text: c.text, link: '/dashboard/booking', targetId: 'c2' },
  })),

  bilingual('qualified-booking', 'Bookings', {
    name: 'Confirm qualified bookings', description: 'When the booking answers match the conditions set in the calendar: confirm the appointment, tag the lead and email the customer.',
    subject: 'Your appointment is confirmed', body: 'Hi {{first_name}},\n\nYour appointment is confirmed for {{fields.booking_date}} at {{fields.booking_time}}.',
    title: 'Booking needs a review', text: 'The appointment of {{fields.lead_name}} could not be confirmed: {{fields.booking_error}}',
  }, {
    name: 'تأكيد الحجوزات المؤهلة', description: 'لما إجابات الحجز تطابق شروط الكالندر: يتأكد الموعد، يتحط تصنيف للعميل ويوصله إيميل.',
    subject: 'تم تأكيد موعدك', body: 'أهلاً {{first_name}}،\n\nتم تأكيد موعدك يوم {{fields.booking_date}} الساعة {{fields.booking_time}}.',
    title: 'حجز محتاج مراجعة', text: 'موعد {{fields.lead_name}} ما اتأكدش: {{fields.booking_error}}',
  }, c => graph([{ type: 'booking_answers', result: 'passed' }], 'q1', {
    q1: { type: 'booking_action', action: 'confirm', bookingRef: 'run', targetId: 'q2', failId: 'q4' },
    q2: { type: 'crm_action', action: 'add_tag', tag: 'qualified', targetId: 'q3', failId: 'q3' },
    q3: { type: 'send_email', to: 'contact', subject: c.subject, body: c.body },
    q4: { type: 'notify_team', recipients: 'all', title: c.title, text: c.text, link: '/dashboard/booking' },
  })),

  bilingual('canceled-booking-winback', 'Bookings', {
    name: 'Win back canceled appointments', description: 'When an appointment is canceled: note it in the CRM, tell your team, and send a WhatsApp template an hour later to book again.',
    note: 'Canceled the appointment of {{fields.booking_date}} {{fields.booking_time}}.', title: 'Appointment canceled', text: '{{fields.lead_name}} canceled {{fields.booking_service}} on {{fields.booking_date}} {{fields.booking_time}}.',
  }, {
    name: 'استرجاع المواعيد الملغية', description: 'لما موعد يتلغي: يتسجل في الـCRM، فريقك يعرف، وبعد ساعة يوصل للعميل قالب واتساب يحجز تاني.',
    note: 'ألغى موعد {{fields.booking_date}} {{fields.booking_time}}.', title: 'موعد اتلغى', text: '{{fields.lead_name}} ألغى {{fields.booking_service}} يوم {{fields.booking_date}} {{fields.booking_time}}.',
  }, c => graph([{ type: 'booking', event: 'canceled' }], 'x1', {
    x1: { type: 'crm_action', action: 'add_note', note: c.note, targetId: 'x2', failId: 'x2' },
    x2: { type: 'notify_team', recipients: 'all', title: c.title, text: c.text, link: '/dashboard/booking', targetId: 'x3', failId: 'x3' },
    x3: { type: 'smart_delay', value: 1, unit: 'hours', targetId: 'x4' },
    x4: { type: 'send_template', templateName: '', language: '', mapping: {} },
  })),

  bilingual('new-crm-lead', 'Lead capture', {
    name: 'New CRM lead', description: 'When a lead is added to the CRM: tell the team, email the lead, and send a WhatsApp template.',
    title: 'New lead', text: '{{fields.lead_name}} was added to the CRM.', subject: 'Thanks for your interest', body: 'Hi {{first_name}},\n\nThanks for reaching out. We will contact you shortly.',
  }, {
    name: 'عميل جديد في الـCRM', description: 'لما عميل يتضاف في الـCRM: الفريق يعرف، ويوصل للعميل إيميل وقالب واتساب.',
    title: 'عميل جديد', text: '{{fields.lead_name}} اتضاف في الـCRM.', subject: 'شكراً لاهتمامك', body: 'أهلاً {{first_name}}،\n\nشكراً لتواصلك معانا، هنكلمك قريب.',
  }, c => graph([{ type: 'crm', event: 'lead_created' }], 'l1', {
    l1: { type: 'notify_team', recipients: 'all', title: c.title, text: c.text, link: '/dashboard/crm', targetId: 'l2', failId: 'l2' },
    l2: { type: 'send_email', to: 'contact', subject: c.subject, body: c.body, targetId: 'l3', failId: 'l3' },
    l3: { type: 'send_template', templateName: '', language: '', mapping: {} },
  }, { maxRuns: 1 })),

  bilingual('welcome-new-leads', 'Lead capture', {
    name: 'Welcome new leads', description: 'Greets the first message, asks for a phone number, labels the contact and tells your team.',
    welcome: 'Hi {{first_name}}! Thanks for reaching out. We usually reply within a few minutes.',
    ask: 'What is the best phone number to reach you on?', retry: 'Please send a valid phone number.',
    notify: 'New lead: {{first_name}} ({{fields.phone}})',
  }, {
    name: 'الترحيب بالعملاء الجدد', description: 'يرحّب بأول رسالة، يطلب رقم الموبايل، يضيف تصنيف للعميل ويبلّغ فريقك.',
    welcome: 'أهلاً {{first_name}}! شكراً لتواصلك معانا، عادةً بنرد خلال دقايق.',
    ask: 'إيه أفضل رقم موبايل نتواصل معاك عليه؟', retry: 'من فضلك ابعت رقم موبايل صحيح.',
    notify: 'عميل جديد: {{first_name}} ({{fields.phone}})',
  }, c => graph([{ type: 'keyword', match: 'any_message', keywords: [] }], 'w1', {
    w1: { type: 'send_message', text: c.welcome, buttons: [], targetId: 'w2' },
    w2: { type: 'question', text: c.ask, replyType: 'phone', field: 'phone', retryText: c.retry, targetId: 'w3' },
    w3: { type: 'actions', items: [{ type: 'add_tag', tag: 'lead' }, { type: 'notify_admin', text: c.notify }] },
  }, { maxRuns: 1 })),

  bilingual('booking-reminders', 'Bookings', {
    name: 'Booking reminders', description: 'Reminds the contact one day and one hour before the booking time saved on the contact.',
    day: 'Hi {{first_name}}, a reminder that your booking is tomorrow at {{fields.booking_at|time}}.',
    hour: 'See you in an hour! Reply here if you need to change the time.',
  }, {
    name: 'تذكير بالحجز', description: 'يفكّر العميل بميعاد الحجز قبلها بيوم وقبلها بساعة.',
    day: 'أهلاً {{first_name}}، بنفكّرك إن ميعاد حجزك بكرة الساعة {{fields.booking_at|time}}.',
    hour: 'مستنيينك بعد ساعة! لو محتاج تغيّر الميعاد ابعتلنا هنا.',
  }, c => graph([{ type: 'contact_updated', rules: [{ op: 'is_set', key: 'booking_at' }] }], 'b1', {
    b1: { type: 'wait_until', field: 'booking_at', value: 24, unit: 'hours', direction: 'before', ifPassed: 'skip', targetId: 'b2', pastId: 'b3' },
    b2: { type: 'send_message', text: c.day, buttons: [], targetId: 'b3' },
    b3: { type: 'wait_until', field: 'booking_at', value: 1, unit: 'hours', direction: 'before', ifPassed: 'skip', targetId: 'b4' },
    b4: { type: 'send_message', text: c.hour, buttons: [] },
  })),

  bilingual('qualify-price-questions', 'Sales', {
    name: 'Qualify price questions', description: 'When someone asks about prices: returning customers reach your team, new ones are asked for a budget first.',
    keywords: 'price|prices|how much|cost',
    back: 'Welcome back, {{first_name}}! A team member will send you the prices shortly.',
    notifyBack: '{{first_name}} (customer) asked about prices.',
    ask: 'Happy to help! What budget do you have in mind?', retry: 'Please type your budget.',
    notifyNew: 'Qualified lead {{first_name}}, budget: {{fields.budget}}',
  }, {
    name: 'تأهيل أسئلة الأسعار', description: 'لما حد يسأل عن الأسعار: العميل الحالي يوصل لفريقك، والجديد نسأله عن ميزانيته الأول.',
    keywords: 'سعر|الأسعار|بكام|تكلفة',
    back: 'أهلاً بيك تاني يا {{first_name}}! حد من الفريق هيبعتلك الأسعار حالاً.',
    notifyBack: '{{first_name}} (عميل حالي) سأل عن الأسعار.',
    ask: 'تحت أمرك! ميزانيتك في حدود كام؟', retry: 'من فضلك اكتب ميزانيتك.',
    notifyNew: 'عميل مؤهَّل {{first_name}}، الميزانية: {{fields.budget}}',
  }, c => graph([{ type: 'keyword', match: 'contains', keywords: kw(c.keywords) }], 'q1', {
    q1: { type: 'condition', match: 'all', rules: [{ op: 'has_tag', key: 'customer' }], trueId: 'q2', falseId: 'q4' },
    q2: { type: 'send_message', text: c.back, buttons: [], targetId: 'q3' },
    q3: { type: 'actions', items: [{ type: 'notify_admin', text: c.notifyBack }] },
    q4: { type: 'question', text: c.ask, replyType: 'text', field: 'budget', retryText: c.retry, targetId: 'q5' },
    q5: { type: 'actions', items: [{ type: 'add_tag', tag: 'qualified' }, { type: 'notify_admin', text: c.notifyNew }] },
  }, { minIntervalHours: 24 })),

  bilingual('follow-up-no-reply', 'Retention', {
    name: 'Follow up when no reply', description: 'Waits a day after you label a chat “awaiting-reply”; if the label is still there, sends a follow-up and a last nudge.',
    first: 'Hi {{first_name}}, just checking in. Did you get a chance to look at our last message?',
    last: 'Last nudge from us: reply anytime and we will pick it up from here.',
  }, {
    name: 'متابعة لو مفيش رد', description: 'بعد ما تحط تصنيف «awaiting-reply» على المحادثة بيستنى يوم؛ لو التصنيف لسه موجود بيبعت متابعة وبعدها تذكير أخير.',
    first: 'أهلاً {{first_name}}، بنطمّن عليك. لحقت تشوف رسالتنا الأخيرة؟',
    last: 'تذكير أخير مننا: ابعتلنا في أي وقت وهنكمّل معاك من هنا.',
  }, c => graph([{ type: 'contact_updated', rules: [{ op: 'has_tag', key: 'awaiting-reply' }] }], 'f1', {
    f1: { type: 'smart_delay', value: 1, unit: 'days', targetId: 'f2' },
    f2: { type: 'condition', match: 'all', rules: [{ op: 'has_tag', key: 'awaiting-reply' }], trueId: 'f3', falseId: null },
    f3: { type: 'send_message', text: c.first, buttons: [], targetId: 'f4' },
    f4: { type: 'smart_delay', value: 2, unit: 'days', targetId: 'f5' },
    f5: { type: 'condition', match: 'all', rules: [{ op: 'has_tag', key: 'awaiting-reply' }], trueId: 'f6', falseId: null },
    f6: { type: 'send_message', text: c.last, buttons: [], targetId: 'f7' },
    f7: { type: 'actions', items: [{ type: 'remove_tag', tag: 'awaiting-reply' }, { type: 'add_tag', tag: 'cold' }] },
  })),

  bilingual('ask-for-review', 'Retention', {
    name: 'Ask for a review', description: 'Two hours after a visit, asks how it went. Happy contacts get your review link; others reach your team.',
    ask: 'Thanks for visiting, {{first_name}}! How was your experience?', great: 'Great', better: 'Could be better',
    review: 'So glad to hear it! Would you leave us a quick review? [YOUR REVIEW LINK]',
    notify: '{{first_name}} was not happy with the visit. Please follow up.',
    sorry: 'Sorry to hear that. A team member will reach out to make it right.',
  }, {
    name: 'طلب تقييم', description: 'بعد الزيارة بساعتين بيسأل التجربة كانت إزاي. الراضي ياخد لينك التقييم، والباقي يوصل لفريقك.',
    ask: 'شكراً لزيارتك يا {{first_name}}! التجربة كانت عاملة إزاي؟', great: 'ممتازة', better: 'محتاجة تتحسن',
    review: 'مبسوطين إنها عجبتك! ممكن تكتبلنا تقييم سريع؟ [لينك التقييم]',
    notify: '{{first_name}} مكانش راضي عن الزيارة. من فضلك تابع معاه.',
    sorry: 'آسفين جداً. حد من الفريق هيتواصل معاك يحلّ الموضوع.',
  }, c => graph([{ type: 'contact_updated', rules: [{ op: 'has_tag', key: 'visit-completed' }] }], 'r1', {
    r1: { type: 'smart_delay', value: 2, unit: 'hours', targetId: 'r2' },
    r2: { type: 'send_message', text: c.ask, buttons: [{ id: 'great', title: c.great, type: 'node', targetId: 'r3' }, { id: 'better', title: c.better, type: 'node', targetId: 'r4' }] },
    r3: { type: 'send_message', text: c.review, buttons: [] },
    r4: { type: 'actions', items: [{ type: 'add_tag', tag: 'unhappy' }, { type: 'notify_admin', text: c.notify }], targetId: 'r5' },
    r5: { type: 'send_message', text: c.sorry, buttons: [] },
  }, { maxRuns: 1 })),

  bilingual('capture-leads-with-ai', 'Lead capture', {
    name: 'Capture leads with AI', description: 'Hands questions about your services to the AI agent; when it hands off, your team gets notified.',
    keywords: 'info|details|services',
    instructions: 'Answer questions about our services from the knowledge base. Ask for the contact’s name and what they need.',
    notify: '{{first_name}} needs a person to reply.', handoff: 'A team member will reply shortly.',
  }, {
    name: 'جمع العملاء بالذكاء الاصطناعي', description: 'يسيب أسئلة الخدمات للـ AI agent، ولما يحوّل المحادثة فريقك بيوصله تنبيه.',
    keywords: 'معلومات|تفاصيل|خدمات',
    instructions: 'جاوب على الأسئلة عن خدماتنا من قاعدة المعرفة. اسأل العميل عن اسمه واحتياجه.',
    notify: '{{first_name}} محتاج حد من الفريق يرد عليه.', handoff: 'حد من الفريق هيرد عليك حالاً.',
  }, c => graph([{ type: 'keyword', match: 'contains', keywords: kw(c.keywords) }], 'a1', {
    a1: { type: 'ai_agent', endpoint: '', instructions: c.instructions, maxTurns: 10, exits: { done: 'a2', handoff: 'a3' } },
    a2: { type: 'actions', items: [{ type: 'add_tag', tag: 'lead' }] },
    a3: { type: 'actions', items: [{ type: 'notify_admin', text: c.notify }], targetId: 'a4' },
    a4: { type: 'send_message', text: c.handoff, buttons: [] },
  })),
]

export const TEMPLATE_CATEGORIES = ['Lead capture', 'Bookings', 'Sales', 'Retention']
