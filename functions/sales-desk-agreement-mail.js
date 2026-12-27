import { letter } from './sales-desk-mail.js';

/** The emails about an agreement, in the four languages of the product. Each one holds the full text, so it can be kept as a copy. */
const LOCALES = { ar: 'ar-EG-u-nu-latn', en: 'en-GB', nl: 'nl', de: 'de' };

const WORDS = {
  ar: {
    link: ['{company}: الاتفاق جاهز للتوقيع', 'مرحبًا {name}،', 'هذا هو الاتفاق الذي تحدثتم عنه في المكالمة. اقرأه على مهلك، ثم وقّعه من هذه الصفحة حتى {until}:'],
    signed: ['{company}: نسختك من الاتفاق الموقّع', 'مرحبًا {name}،', 'وقّعت هذا الاتفاق في {signed}. احتفظ بهذه الرسالة كنسخة لك.'],
    withdrawn: ['{company}: استلمنا انسحابك من الاتفاق', 'مرحبًا {name}،', 'استلمنا انسحابك من هذا الاتفاق في {withdrawn}. كنت قد وقّعته في {signed}.'],
    teamSigned: ['وقّع {name} على «{title}»', 'خبر جيد،', 'وقّع {name} هذا الاتفاق في {signed}. احتفظ بهذه الرسالة كنسخة لك.'],
    teamWithdrawn: ['انسحب {name} من «{title}»', 'للعلم،', 'انسحب {name} من هذا الاتفاق في {withdrawn}. كان قد وقّعه في {signed}. إذا كان قد دفع، فراجع المبلغ الذي يجب رده. المهلة في الاتحاد الأوروبي 14 يومًا.'],
    withdraw: 'يمكنك الانسحاب من هذا الاتفاق حتى {last} دون ذكر سبب. افتح هذه الصفحة واضغط «الانسحاب من الاتفاق»:', open: 'افتح الاتفاق أو اطبعه من هنا:',
    price: 'السعر', seller: 'مقدم الخدمة', signature: 'وقّعه {name} في {signed}', email: 'البريد الإلكتروني للعميل: {email}', number: 'رقم الاتفاق: {number}',
  },
  en: {
    link: ['{company}: your agreement is ready to sign', 'Hello {name},', 'This is the agreement you talked about on the call. Read it in your own time, and sign it on this page until {until}:'],
    signed: ['{company}: your copy of the signed agreement', 'Hello {name},', 'You signed this agreement on {signed}. Keep this email as your copy.'],
    withdrawn: ['{company}: we received your withdrawal', 'Hello {name},', 'We received your withdrawal from this agreement on {withdrawn}. You had signed it on {signed}.'],
    teamSigned: ['{name} signed "{title}"', 'Good news,', '{name} signed this agreement on {signed}. Keep this email as your copy.'],
    teamWithdrawn: ['{name} withdrew from "{title}"', 'For your information,', '{name} withdrew from this agreement on {withdrawn}. They had signed it on {signed}. If they already paid, check what you have to pay back. In the EU you have 14 days for that.'],
    withdraw: 'You can withdraw from this agreement until {last}, without giving a reason. Open this page and press "Withdraw from contract here":', open: 'Open or print the agreement here:',
    price: 'Price', seller: 'Seller', signature: 'Signed by {name} on {signed}', email: 'Email of the customer: {email}', number: 'Agreement number: {number}',
  },
  nl: {
    link: ['{company}: je overeenkomst staat klaar om te ondertekenen', 'Hallo {name},', 'Dit is de overeenkomst waar we het in het gesprek over hadden. Lees die rustig door en onderteken op deze pagina, tot en met {until}:'],
    signed: ['{company}: je kopie van de ondertekende overeenkomst', 'Hallo {name},', 'Je hebt deze overeenkomst ondertekend op {signed}. Bewaar deze e-mail als je kopie.'],
    withdrawn: ['{company}: we hebben je herroeping ontvangen', 'Hallo {name},', 'We hebben je herroeping van deze overeenkomst ontvangen op {withdrawn}. Je had die ondertekend op {signed}.'],
    teamSigned: ['{name} heeft "{title}" ondertekend', 'Goed nieuws,', '{name} heeft deze overeenkomst ondertekend op {signed}. Bewaar deze e-mail als je kopie.'],
    teamWithdrawn: ['{name} heeft "{title}" herroepen', 'Ter informatie,', '{name} heeft deze overeenkomst herroepen op {withdrawn}. Die was ondertekend op {signed}. Is er al betaald? Kijk dan wat je moet terugbetalen. In de EU heb je daar 14 dagen voor.'],
    withdraw: 'Je kunt deze overeenkomst tot en met {last} herroepen, zonder reden. Open deze pagina en klik op "Herroep de overeenkomst hier":', open: 'Open of print de overeenkomst hier:',
    price: 'Prijs', seller: 'Verkoper', signature: 'Ondertekend door {name} op {signed}', email: 'E-mail van de klant: {email}', number: 'Nummer van de overeenkomst: {number}',
  },
  de: {
    link: ['{company}: Dein Vertrag liegt zur Unterschrift bereit', 'Guten Tag {name},', 'das ist der Vertrag, über den wir im Gespräch geredet haben. Lies ihn in Ruhe und unterschreib auf dieser Seite, bis zum {until}:'],
    signed: ['{company}: Deine Kopie des unterschriebenen Vertrags', 'Guten Tag {name},', 'du hast diesen Vertrag am {signed} unterschrieben. Bewahre diese E-Mail als deine Kopie auf.'],
    withdrawn: ['{company}: Wir haben deinen Widerruf erhalten', 'Guten Tag {name},', 'wir haben deinen Widerruf dieses Vertrags am {withdrawn} erhalten. Du hattest ihn am {signed} unterschrieben.'],
    teamSigned: ['{name} hat „{title}“ unterschrieben', 'Gute Nachrichten,', '{name} hat diesen Vertrag am {signed} unterschrieben. Bewahre diese E-Mail als deine Kopie auf.'],
    teamWithdrawn: ['{name} hat „{title}“ widerrufen', 'Zur Information,', '{name} hat diesen Vertrag am {withdrawn} widerrufen. Unterschrieben war er am {signed}. Wurde schon bezahlt, prüf bitte, was du zurückzahlen musst. In der EU hast du dafür 14 Tage.'],
    withdraw: 'Du kannst diesen Vertrag bis zum {last} ohne Angabe von Gründen widerrufen. Öffne diese Seite und klick auf „Vertrag widerrufen“:', open: 'Vertrag hier öffnen oder drucken:',
    price: 'Preis', seller: 'Verkäufer', signature: 'Unterschrieben von {name} am {signed}', email: 'E-Mail des Kunden: {email}', number: 'Vertragsnummer: {number}',
  },
};

export const agreementNumber = id => id.slice(0, 8).toUpperCase();

/** `what`: link, signed or withdrawn. With `team` it is the account's copy, without the customer's own link. */
export function agreementMail(what, saved, { language, link = '', team = false, canWithdraw = false }) {
  const words = WORDS[language] ?? WORDS.en, locale = LOCALES[language] ?? LOCALES.en;
  const moment = at => (at ? `${new Date(at).toLocaleString(locale, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: saved.zone })} (${saved.zone})` : '');
  const day = value => new Date(value).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: saved.zone });
  const values = {
    company: saved.seller.split('\n')[0].trim(), title: saved.title, name: saved.signedName || saved.name, email: saved.email, number: agreementNumber(saved.id),
    signed: moment(saved.signedAt), withdrawn: moment(saved.withdrawnAt), until: day(saved.expiresAt), last: saved.lastDay ? new Date(`${saved.lastDay}T12:00:00Z`).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '',
  };
  const fill = text => text.replace(/\{(\w+)\}/g, (_, key) => values[key] ?? '');
  const [subject, hello, first] = words[team ? { signed: 'teamSigned', withdrawn: 'teamWithdrawn' }[what] : what].map(fill);
  const linkText = team || what === 'link' ? '' : fill(canWithdraw ? words.withdraw : words.open);
  const parts = [
    { text: hello }, { text: first }, ...(linkText ? [{ text: linkText }] : []), ...(team ? [] : [{ link }]), { line: true },
    { title: saved.title }, ...(saved.price ? [{ text: `${words.price}: ${saved.price}` }] : []), { text: saved.terms }, { text: `${words.seller}:\n${saved.seller}` },
    ...(saved.signedAt ? [{ text: fill(words.signature) }] : []), ...(team && saved.email ? [{ text: fill(words.email) }] : []), { text: fill(words.number) },
  ];
  return {
    subject: subject.replace(/\s+/g, ' ').slice(0, 200), ...letter(language, parts),
    ...(!team && saved.rep.email ? { replyTo: saved.rep.email } : {}),
  };
}
