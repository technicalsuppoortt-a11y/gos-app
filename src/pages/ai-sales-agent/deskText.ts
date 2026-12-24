import { backendError } from '../../backend/firebase';
import type { CallRecord, Outcome } from './desk';
import { refusal } from './liveApi';
import { mediaProblem } from './media';
import type { Copy } from './copy';

/** Why the server or the browser refused, in the person's language. */
export function deskError(error: unknown, t: Copy): string {
  switch (refusal(error).reason) {
    case 'taken': return t('Someone else has just answered this call.', 'رد شخص آخر على هذه المكالمة للتو.');
    case 'moved': return t('This call has moved to someone else.', 'انتقلت هذه المكالمة إلى شخص آخر.');
    case 'gone': return t('This visitor has left.', 'غادر هذا الزائر.');
    case 'on-call': return t('Finish your current call first.', 'أنهِ مكالمتك الحالية أولًا.');
    case 'join': return t('Open the AI Sales Agent page first.', 'افتح صفحة AI Sales Agent أولًا.');
    case 'slug-taken': return t('This address is already used. Choose another one.', 'هذا العنوان مستخدم بالفعل. اختر عنوانًا آخر.');
    case 'slug': return t('Use 3 to 60 letters, numbers or dashes in the address.', 'استخدم في العنوان من 3 إلى 60 حرفًا أو رقمًا أو شرطة.');
    case 'logo': return t('The logo must be a link that starts with https.', 'يجب أن يبدأ رابط الشعار بـ https.');
    case 'link': return t('Add the file, or a link that starts with https.', 'أضف الملف أو رابطًا يبدأ بـ https.');
    case 'video': return t('Add the video, or a link that starts with https.', 'أضف الفيديو أو رابطًا يبدأ بـ https.');
    case 'booking': return t('Choose a booking calendar first.', 'اختر تقويم حجز أولًا.');
    case 'title': return t('Add a name.', 'أضف اسمًا.');
    case 'hours': return t('Choose the working days and hours.', 'اختر أيام وساعات العمل.');
    case 'countryCode': return t('Enter a country code, such as 20.', 'اكتب كود الدولة، مثل 20.');
    case 'value': return t('Enter the amount as a number.', 'اكتب المبلغ كرقم.');
    case 'share': return t('Enter a share from 1 to 100.', 'اكتب نسبة من 1 إلى 100.');
    case 'email': return t('This email address is not complete.', 'البريد الإلكتروني غير مكتمل.');
    case 'phone': return t('This phone number is not correct.', 'رقم الهاتف غير صحيح.');
    case 'rep-limit': return t('This account has no more salesperson places. Turn someone off first.', 'لا توجد أماكن أخرى لموظفي المبيعات في هذا الحساب. أوقف شخصًا أولًا.');
    case 'agentName': return t('Give the AI assistant a name.', 'اكتب اسمًا للمساعد الذكي.');
    case 'business': return t('Describe your business first. The AI only knows what you write.', 'اكتب وصفًا لنشاطك أولًا. المساعد لا يعرف إلا ما تكتبه.');
    case 'knowledge': return t('This text could not be copied.', 'تعذر نسخ هذا النص.');
    case 'voice': return t('Google did not answer. Try again in a minute.', 'لم يرد Google. حاول مرة أخرى بعد دقيقة.');
    case 'voice-off': return t('The platform has not turned on the AI voice yet.', 'لم تفعّل المنصة صوت الذكاء الاصطناعي بعد.');
    case 'too-many': return t('You reached today\'s limit of tests. Try again tomorrow.', 'وصلت إلى الحد الأقصى للتجارب اليوم. حاول غدًا.');
    case 'offline': return t('No connection. Check your internet, then try again.', 'لا يوجد اتصال. تحقق من الإنترنت ثم حاول مرة أخرى.');
    default: return backendError(error);
  }
}

/** Who the visitor talked to: a person, the AI assistant, or first one and then the other. */
export const whoAnswered = (call: Pick<CallRecord, 'repName' | 'agent' | 'agentName'>, t: Copy) => [call.agent && t('{name} (AI)', '{name} (ذكاء اصطناعي)', { name: call.agentName ?? '' }), call.repName].filter(Boolean).join(t(', then ', '، ثم '));

/** Why a change on the control pages was refused. */
export function controlError(error: unknown, t: Copy): string {
  switch (refusal(error).reason) {
    case 'reps': return t('Enter a whole number of salespeople, from 1 to 1,000.', 'اكتب عدد موظفي المبيعات كرقم صحيح من 1 إلى 1000.');
    case 'minutes': return t('Enter a whole number of minutes, from 1 to 1,000,000.', 'اكتب عدد الدقائق كرقم صحيح من 1 إلى 1000000.');
    case 'longestCall': return t('Enter 5 to 120 minutes.', 'اكتب من 5 إلى 120 دقيقة.');
    case 'aiMinutes': return t('Enter a whole number of AI minutes, from 0 to 1,000,000.', 'اكتب عدد دقائق الذكاء الاصطناعي كرقم صحيح من 0 إلى 1000000.');
    case 'longestAi': return t('Enter 2 to 30 minutes.', 'اكتب من 2 إلى 30 دقيقة.');
    case 'key': return t('This does not look like a Google key. Copy it again from Google AI Studio.', 'هذا لا يبدو مفتاح Google. انسخه مرة أخرى من Google AI Studio.');
    case 'key-refused': return t('Google did not accept this key. Check that it is active, then try again.', 'لم يقبل Google هذا المفتاح. تأكد أنه مفعّل ثم حاول مرة أخرى.');
    case 'google': return t('Google did not answer. Try again in a minute.', 'لم يرد Google. حاول مرة أخرى بعد دقيقة.');
    case 'price': return t('Enter a price from 0 to 100.', 'اكتب سعرًا من 0 إلى 100.');
    case 'not-allowed': return t('You do not have access to change this.', 'ليست لديك صلاحية لتغيير هذا.');
    default: return deskError(error, t);
  }
}

export function cameraError(error: unknown, t: Copy): string {
  return {
    blocked: t('Your browser blocked the camera or microphone. Allow them for this site, then answer again.', 'المتصفح منع الكاميرا أو الميكروفون. اسمح بهما لهذا الموقع ثم رد مرة أخرى.'),
    missing: t('No camera or microphone was found on this device.', 'لا توجد كاميرا أو ميكروفون على هذا الجهاز.'),
    'in-use': t('Another program is using your camera. Close it, then answer again.', 'برنامج آخر يستخدم الكاميرا. أغلقه ثم رد مرة أخرى.'),
    unsupported: t('This browser cannot make video calls.', 'هذا المتصفح لا يدعم مكالمات الفيديو.'),
  }[mediaProblem(error)];
}
/** A blocked camera and a refusal from the server both stop an answer. Only the server gives a code. */
export const answerError = (error: unknown, t: Copy) => (error instanceof DOMException ? cameraError(error, t) : deskError(error, t));

export const visitorName = (call: Pick<CallRecord, 'visitor'>, t: Copy) => call.visitor.name || call.visitor.phone || call.visitor.email || t('New visitor', 'زائر جديد');

export function sourceName(source: Record<string, string>, t: Copy): string {
  const ad = source.utm_source ? [source.utm_source, source.utm_campaign].filter(Boolean).join(' · ') : source.fbclid ? 'Facebook' : source.gclid ? 'Google' : source.ttclid ? 'TikTok' : '';
  let page = source.title ?? '';
  if (!page && source.page) { try { const url = new URL(source.page); page = url.pathname === '/' ? url.hostname : decodeURIComponent(url.pathname); } catch { page = source.page; } }
  let from = '';
  if (!ad && !page && source.referrer) { try { from = new URL(source.referrer).hostname.replace(/^www\./, ''); } catch { /* Not an address. */ } }
  return [page, ad].filter(Boolean).join(' · ') || from || t('Opened the link', 'فتح الرابط مباشرة');
}

export const outcomeName = (outcome: Outcome, t: Copy) => ({
  won: t('Sale', 'تم البيع'),
  qualified: t('Interested', 'مهتم'),
  'follow-up': t('Follow up', 'متابعة'),
  lost: t('Not interested', 'غير مهتم'),
  'not-connected': t('Could not talk', 'تعذر الحديث'),
}[outcome]);

export function callState(call: CallRecord, t: Copy): { text: string; tone: 'good' | 'wait' | 'bad' | 'plain' } {
  if (call.payment?.status === 'Paid') return { text: t('Paid', 'مدفوع'), tone: 'good' };
  if (call.payment?.status === 'Refunded') return { text: t('Refunded', 'تم رد المبلغ'), tone: 'bad' };
  if (call.payment?.status === 'Pending') return { text: t('Payment to check', 'دفع قيد المراجعة'), tone: 'wait' };
  if (call.booking?.status === 'Booked' && (!call.result || call.result.outcome === 'follow-up')) return { text: t('Booked', 'تم الحجز'), tone: 'good' };
  if (call.result) return { text: outcomeName(call.result.outcome, t), tone: call.result.outcome === 'won' || call.result.outcome === 'qualified' ? 'good' : call.result.outcome === 'follow-up' ? 'wait' : 'bad' };
  if (call.callBack === 'open') return { text: t('Call back', 'معاودة الاتصال'), tone: 'wait' };
  if (call.status === 'missed') return { text: { 'visitor-left': t('Left the line', 'ترك الانتظار'), closed: t('We were away', 'كنا غير متاحين') }[call.reason] ?? t('Not answered', 'لم يُرد عليه'), tone: 'bad' };
  if (call.status === 'ai') return { text: t('With the AI', 'مع المساعد الذكي'), tone: 'good' };
  if (call.status === 'live') return { text: t('On the call', 'في المكالمة'), tone: 'good' };
  if (call.status === 'ended') return { text: t('No result yet', 'بدون نتيجة'), tone: 'plain' };
  return { text: t('Waiting', 'في الانتظار'), tone: 'wait' };
}
export const money = (amount: number, currency: string) => `${Math.round(amount).toLocaleString('en')} ${currency}`;
export const lostReasons = (t: Copy): [string, string][] => [
  ['Price', t('Price', 'السعر')], ['Not the right time', t('Not the right time', 'الوقت غير مناسب')], ['Chose someone else', t('Chose someone else', 'اختار جهة أخرى')],
  ['Not what they need', t('Not what they need', 'ليس ما يحتاجه')], ['Not a customer', t('Not a customer', 'ليس عميلًا')], ['Other', t('Other', 'سبب آخر')],
];
