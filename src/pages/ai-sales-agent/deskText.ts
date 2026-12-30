import { backendError } from '../../backend/firebase';
import type { CallRecord, Outcome, SentAgreement } from './desk';
import { dateText } from './format';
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
    case 'file-place': return t('Only files from your Media Storage can be read. Write the text yourself.', 'يمكن قراءة الملفات من مكتبة الوسائط فقط. اكتب النص بنفسك.');
    case 'file-type': return t('Only PDF files, pictures and plain text can be read. Write the text yourself.', 'يمكن قراءة ملفات PDF والصور والنصوص فقط. اكتب النص بنفسك.');
    case 'file-size': return t('This file is larger than 10 MB. Write the text yourself.', 'هذا الملف أكبر من 10 ميجابايت. اكتب النص بنفسك.');
    case 'file-gone': return t('This file is not there any more.', 'هذا الملف لم يعد موجودًا.');
    case 'film-place': return t('Only films from your Media Storage and public YouTube films can be read. Write the text yourself.', 'يمكن قراءة الفيديوهات من مكتبة الوسائط وفيديوهات يوتيوب العامة فقط. اكتب النص بنفسك.');
    case 'film-google': return t('Films on YouTube can only be read with a Google AI key. Put the film in Media Storage, or write the text yourself.', 'لا يمكن قراءة فيديوهات يوتيوب إلا بمفتاح Google AI. ضع الفيديو في مكتبة الوسائط أو اكتب النص بنفسك.');
    case 'film-type': return t('This kind of film cannot be read. Use MP4, or write the text yourself.', 'لا يمكن قراءة هذا النوع من الفيديو. استخدم MP4 أو اكتب النص بنفسك.');
    case 'film-size': return t('This film is larger than 500 MB. Write the text yourself.', 'هذا الفيديو أكبر من 500 ميجابايت. اكتب النص بنفسك.');
    case 'film-large': return t('This film is larger than 25 MB. Larger films need a Google AI key. You can also write the text yourself.', 'هذا الفيديو أكبر من 25 ميجابايت. الفيديوهات الأكبر تحتاج إلى مفتاح Google AI. يمكنك أيضًا كتابة النص بنفسك.');
    case 'film-empty': return t('Nothing could be understood in this film. Write the text yourself.', 'تعذر فهم أي شيء في هذا الفيديو. اكتب النص بنفسك.');
    case 'film-failed': return t('The AI could not read this film. Try again later, or write the text yourself.', 'تعذرت قراءة هذا الفيديو. حاول لاحقًا أو اكتب النص بنفسك.');
    case 'film-off': return t('The platform has switched off reading films. Write the text yourself.', 'أوقفت المنصة قراءة الفيديوهات. اكتب النص بنفسك.');
    case 'texts-off': return t('The platform has switched off the text of calls, so the AI cannot read them.', 'أوقفت المنصة كتابة نص المكالمات، لذلك لا يستطيع الذكاء الاصطناعي قراءتها.');
    case 'no-calls': return t('There are no new recorded calls with a text.', 'لا توجد مكالمات مسجلة جديدة لها نص.');
    case 'suggestions-full': return t('Go through the answers that are waiting first.', 'راجع الإجابات المنتظرة أولًا.');
    case 'suggestion-gone': return t('Somebody has already handled this suggestion. Reload the page to see the newest list.', 'تعامل شخص آخر مع هذا الاقتراح بالفعل. أعد تحميل الصفحة لترى أحدث قائمة.');
    case 'suggestion-empty': return t('Write the question and the answer.', 'اكتب السؤال والإجابة.');
    case 'questions-full': return t('The assistant can have up to 40 questions. Remove one first.', 'يمكن للمساعد أن يحمل 40 سؤالًا كحد أقصى. احذف سؤالًا أولًا.');
    case 'file-empty': return t('Nothing could be read in this file. Write the text yourself.', 'تعذرت قراءة أي شيء في هذا الملف. اكتب النص بنفسك.');
    case 'voice': return t('The AI voice did not answer. Try again in a minute.', 'لم يرد صوت الذكاء الاصطناعي. حاول مرة أخرى بعد دقيقة.');
    case 'voice-off': return t('The platform has not turned on the AI voice yet.', 'لم تفعّل المنصة صوت الذكاء الاصطناعي بعد.');
    case 'too-many': return t('You reached today\'s limit. Try again tomorrow.', 'وصلت إلى الحد الأقصى لليوم. حاول غدًا.');
    case 'answers': return t('Write what they say and a short hint. You can keep up to 40 answers.', 'اكتب ما يقوله العميل وتلميحًا قصيرًا. يمكنك حفظ 40 إجابة كحد أقصى.');
    case 'no-texts': return t('Add your script or an offer first. The AI writes only from your own texts.', 'أضف نص المبيعات أو عرضًا أولًا. يكتب الذكاء الاصطناعي من نصوصك فقط.');
    case 'ai-off': return t('The platform has no AI key yet, so the AI cannot write. You can still add answers yourself.', 'لا يوجد مفتاح ذكاء اصطناعي في المنصة بعد، لذلك لا يمكنه الكتابة. ما زال بإمكانك إضافة الإجابات بنفسك.');
    case 'face': return t('Choose how the AI assistant looks.', 'اختر شكل المساعد الذكي.');
    case 'face-about': return t('Describe the person in a few words.', 'صف الشخص في كلمات قليلة.');
    case 'face-refused': return t('OpenAI did not draw this. Describe an invented person, without the name of a real one.', 'لم يرسم OpenAI هذا الوصف. صف شخصًا غير حقيقي، دون اسم شخص معروف.');
    case 'face-used': return t('Visitors see this face now. Choose another one and save first.', 'يرى الزوار هذا الوجه الآن. اختر وجهًا آخر واحفظ أولًا.');
    case 'faces-full': return t('You have the most faces that fit. Delete one first.', 'وصلت إلى الحد الأقصى من الوجوه. احذف وجهًا أولًا.');
    case 'faces-month': return t('You have made the most new faces for now. Try again next month.', 'وصلت إلى الحد الأقصى من الوجوه الجديدة حاليًا. حاول الشهر القادم.');
    case 'faces-off': return t('The platform has not switched this on.', 'لم تفعّل المنصة هذه الميزة.');
    case 'ai-closed': return t('The AI is not open for this account. Ask your admin to open it.', 'المساعد الذكي غير مفتوح لهذا الحساب. اطلب من المسؤول فتحه.');
    case 'ai': return t('The AI did not answer. Try again in a minute.', 'لم يرد الذكاء الاصطناعي. حاول مرة أخرى بعد دقيقة.');
    case 'customer': return t('Enter the customer\'s name.', 'اكتب اسم العميل.');
    case 'terms': return t('Write the text of the agreement.', 'اكتب نص الاتفاق.');
    case 'seller': return t('Enter the name and address of your company.', 'اكتب اسم شركتك وعنوانها.');
    case 'withdrawDays': return t('Enter 14 to 365 days.', 'اكتب من 14 إلى 365 يومًا.');
    case 'agreements': return t('You can keep up to 10 agreements.', 'يمكنك حفظ 10 اتفاقات كحد أقصى.');
    case 'agreement': case 'agreement-gone': return t('This agreement is not available.', 'هذا الاتفاق غير متاح.');
    case 'meetings': return t('Choose the booking pages.', 'اختر صفحات الحجز.');
    case 'meeting': return t('This meeting is not available.', 'هذا الموعد غير متاح.');
    case 'follow-up': return t('Write a subject and a message.', 'اكتب عنوانًا ورسالة.');
    case 'follow-up-limit': return t('You can send 3 emails after one call.', 'يمكنك إرسال 3 رسائل بعد المكالمة الواحدة.');
    case 'no-email': return t('This customer gave no email address.', 'لم يترك هذا العميل بريدًا إلكترونيًا.');
    case 'mail-off': return t('Email is not set up yet. Copy the text and send it from your own email.', 'لم يتم إعداد البريد الإلكتروني بعد. انسخ النص وأرسله من بريدك.');
    case 'mail': return t('The email could not be sent. Check the address, then try again.', 'تعذر إرسال الرسالة. تأكد من العنوان ثم حاول مرة أخرى.');
    case 'confirm': return t('Tick the box first: your team and the law have to allow this.', 'ضع علامة في المربع أولًا: يجب أن يسمح فريقك والقانون بذلك.');
    case 'recording': case 'listening': return t('Reload the page and try again.', 'أعد تحميل الصفحة وحاول مرة أخرى.');
    case 'recordingDays': return t('Enter 1 to 730 days.', 'اكتب من 1 إلى 730 يومًا.');
    case 'no-recording': return t('This recording is not here any more.', 'هذا التسجيل لم يعد موجودًا.');
    case 'text': return t('The text could not be written. Try again later.', 'تعذرت كتابة النص. حاول مرة أخرى لاحقًا.');
    case 'team-busy': return t('Another manager is already on this call.', 'مدير آخر موجود بالفعل في هذه المكالمة.');
    case 'own-call': return t('This is your own call.', 'هذه مكالمتك أنت.');
    case 'no-listening': return t('This visitor was not told that someone may listen, because listening was off when they called. You can join openly.', 'لم يُخبر هذا الزائر بإمكانية الاستماع، لأن الاستماع كان متوقفًا عندما اتصل. يمكنك الانضمام علنًا.');
    case 'note': return t('Write a note first.', 'اكتب ملاحظة أولًا.');
    case 'too-many-notes': return t('You sent many notes on this call. Join it to talk.', 'أرسلت ملاحظات كثيرة في هذه المكالمة. انضم إليها للتحدث.');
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
    case 'key': return t('This does not look like a key for this voice. Copy it again from the page where you made it.', 'هذا لا يبدو مفتاحًا لهذا الصوت. انسخه مرة أخرى من الصفحة التي أنشأته فيها.');
    case 'key-refused': return t('This key was not accepted. Check that it is active, then try again.', 'لم يُقبل هذا المفتاح. تأكد أنه مفعّل ثم حاول مرة أخرى.');
    case 'price': return t('Enter a price from 0 to 100.', 'اكتب سعرًا من 0 إلى 100.');
    case 'ai-closed': return t('The platform has not opened the AI for you yet. Ask support to open it.', 'لم تفتح المنصة الذكاء الاصطناعي لك بعد. اطلب من الدعم فتحه.');
    case 'not-allowed': return t('You do not have access to change this.', 'ليست لديك صلاحية لتغيير هذا.');
    default: return deskError(error, t);
  }
}

/** `inCall` is for a camera turned on later, when there is nothing left to answer. */
export function cameraError(error: unknown, t: Copy, inCall = false): string {
  return {
    blocked: inCall ? t('Your browser blocked the camera or microphone. Allow them for this site, then try again.', 'المتصفح منع الكاميرا أو الميكروفون. اسمح بهما لهذا الموقع ثم حاول مرة أخرى.') : t('Your browser blocked the camera or microphone. Allow them for this site, then answer again.', 'المتصفح منع الكاميرا أو الميكروفون. اسمح بهما لهذا الموقع ثم رد مرة أخرى.'),
    missing: t('No camera or microphone was found on this device.', 'لا توجد كاميرا أو ميكروفون على هذا الجهاز.'),
    'in-use': inCall ? t('Another program is using your camera. Close it, then try again.', 'برنامج آخر يستخدم الكاميرا. أغلقه ثم حاول مرة أخرى.') : t('Another program is using your camera. Close it, then answer again.', 'برنامج آخر يستخدم الكاميرا. أغلقه ثم رد مرة أخرى.'),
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

type Tone = 'good' | 'wait' | 'bad' | 'plain';
/** As long as a customer has to sign, set by the server. */
const SIGN_MS = 30 * 86400_000;
export const agreementsOf = (call: Pick<CallRecord, 'agreements'>) => Object.entries(call.agreements ?? {}).map(([id, row]) => ({ ...row, id })).sort((a, b) => b.at - a.at);
export function agreementState({ status, at }: SentAgreement, t: Copy, language: string): { text: string; tone: Tone } {
  if (status === 'signed') return { text: t('Signed {date}', 'وُقّع في {date}', { date: dateText(at, language) }), tone: 'good' };
  if (status === 'withdrawn') return { text: t('Withdrawn {date}', 'تم الانسحاب في {date}', { date: dateText(at, language) }), tone: 'bad' };
  return Date.now() - at > SIGN_MS ? { text: t('Not signed', 'لم يُوقّع'), tone: 'plain' } : { text: t('Waiting for a signature', 'في انتظار التوقيع'), tone: 'wait' };
}

export function callState(call: CallRecord, t: Copy): { text: string; tone: Tone } {
  const agreements = agreementsOf(call), signed = agreements.some(row => row.status === 'signed');
  // This comes first, because money that already came in may have to go back.
  if (!signed && agreements[0]?.status === 'withdrawn') return { text: t('Withdrawn', 'تم الانسحاب'), tone: 'bad' };
  if (call.payment?.status === 'Paid') return { text: t('Paid', 'مدفوع'), tone: 'good' };
  if (call.payment?.status === 'Refunded') return { text: t('Refunded', 'تم رد المبلغ'), tone: 'bad' };
  if (call.payment?.status === 'Pending') return { text: t('Payment to check', 'دفع قيد المراجعة'), tone: 'wait' };
  if (signed && (!call.result || call.result.outcome === 'follow-up' || call.result.outcome === 'qualified')) return { text: t('Signed', 'تم التوقيع'), tone: 'good' };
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
/** Also the reason that the server writes by itself. Nobody has to choose that one. */
export const everyLostReason = (t: Copy): [string, string][] => [...lostReasons(t), ['Withdrew', t('Withdrew from the agreement', 'انسحب من الاتفاق')]];
