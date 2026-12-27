import { letter } from './sales-desk-mail.js';

/** The emails about a booked meeting, in the four languages of the product. */
const LOCALES = { ar: 'ar-EG-u-nu-latn', en: 'en-GB', nl: 'nl', de: 'de' };
const WORDS = {
  ar: {
    confirm: ['{company}: تم تأكيد موعدك', 'تم تأكيد موعدك.'], moved: ['{company}: موعدك الجديد', 'تم تغيير موعدك. هذا هو الموعد الجديد.'],
    day: ['تذكير: موعدك مع {company} غدًا', 'نذكرك بموعدك غدًا.'], hour: ['تذكير: موعدك مع {company} بعد ساعة', 'موعدك بعد ساعة.'],
    hello: 'مرحبًا {name}،', hi: 'مرحبًا،', host: 'سيكون معك {host}.', how: 'المكالمة تفتح في المتصفح، ولا تحتاج إلى تثبيت أي شيء. تفتح الغرفة قبل الموعد بعشر دقائق.', join: 'ادخل المكالمة', change: 'غيّر الموعد أو ألغه', zone: 'بتوقيت {zone}',
    team: { confirm: ['موعد جديد: {name}، {when}', 'لديك موعد جديد.'], moved: ['تغيّر الموعد: {name}، {when}', 'غيّر العميل موعده.'], hour: ['بعد ساعة: {name}', 'موعدك مع العميل بعد ساعة. افتح صفحة AI Sales Agent واختر «متاح»، وسترن المكالمة عندك أولًا.'], open: 'افتح صفحة المكالمات' },
  },
  en: {
    confirm: ['{company}: your meeting is booked', 'Your meeting is booked.'], moved: ['{company}: your new meeting time', 'Your meeting was moved. This is the new time.'],
    day: ['Reminder: your meeting with {company} is tomorrow', 'A short reminder: your meeting is tomorrow.'], hour: ['Reminder: your meeting with {company} is in one hour', 'Your meeting is in one hour.'],
    hello: 'Hello {name},', hi: 'Hello,', host: '{host} will be there for you.', how: 'The call opens in your browser. There is nothing to install. The room opens 10 minutes before the time.', join: 'Join the call', change: 'Move or cancel', zone: '{zone} time',
    team: { confirm: ['New meeting: {name}, {when}', 'You have a new meeting.'], moved: ['Meeting moved: {name}, {when}', 'The customer moved the meeting.'], hour: ['In one hour: {name}', 'Your meeting with this customer is in one hour. Open the AI Sales Agent page and choose Available. The call rings for you first.'], open: 'Open the calls page' },
  },
  nl: {
    confirm: ['{company}: je afspraak staat vast', 'Je afspraak staat vast.'], moved: ['{company}: je nieuwe afspraak', 'Je afspraak is verzet. Dit is de nieuwe tijd.'],
    day: ['Herinnering: morgen je afspraak met {company}', 'Een korte herinnering: morgen is je afspraak.'], hour: ['Herinnering: over een uur je afspraak met {company}', 'Over een uur is je afspraak.'],
    hello: 'Hallo {name},', hi: 'Hallo,', host: '{host} is er voor je.', how: 'Het gesprek opent in je browser. Je hoeft niets te installeren. De kamer gaat 10 minuten van tevoren open.', join: 'Naar het gesprek', change: 'Verzetten of annuleren', zone: 'tijdzone {zone}',
    team: { confirm: ['Nieuwe afspraak: {name}, {when}', 'Je hebt een nieuwe afspraak.'], moved: ['Afspraak verzet: {name}, {when}', 'De klant heeft de afspraak verzet.'], hour: ['Over een uur: {name}', 'Over een uur is je afspraak met deze klant. Open de pagina AI Sales Agent en kies Beschikbaar. De oproep gaat eerst bij jou over.'], open: 'Open de pagina met oproepen' },
  },
  de: {
    confirm: ['{company}: Dein Termin steht fest', 'dein Termin steht fest.'], moved: ['{company}: Dein neuer Termin', 'dein Termin wurde verschoben. Das ist die neue Zeit.'],
    day: ['Erinnerung: Morgen ist dein Termin mit {company}', 'eine kurze Erinnerung: Morgen ist dein Termin.'], hour: ['Erinnerung: In einer Stunde ist dein Termin mit {company}', 'in einer Stunde ist dein Termin.'],
    hello: 'Guten Tag {name},', hi: 'Guten Tag,', host: '{host} ist für dich da.', how: 'Das Gespräch öffnet sich in deinem Browser. Du musst nichts installieren. Der Raum öffnet 10 Minuten vorher.', join: 'Zum Gespräch', change: 'Verschieben oder absagen', zone: 'Zeitzone {zone}',
    team: { confirm: ['Neuer Termin: {name}, {when}', 'du hast einen neuen Termin.'], moved: ['Termin verschoben: {name}, {when}', 'der Kunde hat den Termin verschoben.'], hour: ['In einer Stunde: {name}', 'in einer Stunde ist dein Termin mit diesem Kunden. Öffne die Seite AI Sales Agent und wähle Verfügbar. Der Anruf klingelt zuerst bei dir.'], open: 'Anrufseite öffnen' },
  },
};

/** The same moment in a customer's own calendar. */
export function calendarFile(meeting, title, link) {
  const stamp = at => new Date(at).toISOString().replace(/[-:]|\.\d{3}/g, ''), plain = value => String(value).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/[,;]/g, '\\$&');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Upklick//AI Sales Agent//EN', 'METHOD:PUBLISH', 'BEGIN:VEVENT', `UID:${meeting.id}@upklick`, `DTSTAMP:${stamp(meeting.since)}`, `SEQUENCE:${Math.floor(meeting.since / 1000) % 1e9}`,
    `DTSTART:${stamp(meeting.startsAt)}`, `DTEND:${stamp(meeting.startsAt + meeting.duration * 60_000)}`, `SUMMARY:${plain(title)}`, `LOCATION:${plain(link)}`, `URL:${link}`, 'END:VEVENT', 'END:VCALENDAR'];
  // A calendar file may hold at most 75 bytes on a line; longer ones go on after a space.
  const fold = line => { const bytes = [...line], rows = []; let row = '', size = 0; for (const letter of bytes) { const more = Buffer.byteLength(letter); if (size + more > 73) { rows.push(row); row = ' '; size = 1; } row += letter; size += more; } return [...rows, row].join('\r\n'); };
  return { filename: 'meeting.ics', content: Buffer.from(lines.map(fold).join('\r\n') + '\r\n').toString('base64') };
}

/** `what`: confirm, moved, day or hour. With `team` it is for the salesperson, with the way to the calls page instead of the customer's link. */
export function meetingMail(what, meeting, { company, link, language, zone = meeting.timezone, team = false, replyTo }) {
  const words = WORDS[language] ?? WORDS.en, locale = LOCALES[language] ?? LOCALES.en;
  const when = new Date(meeting.startsAt).toLocaleString(locale, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: zone });
  const values = { company, name: meeting.name, host: meeting.repName ?? '', when, zone: zone.replaceAll('_', ' ') }, fill = text => text.replace(/\{(\w+)\}/g, (_, key) => values[key] ?? '');
  const [subject, first] = (team ? words.team : words)[what].map(fill);
  const parts = [
    { text: team || !meeting.name ? words.hi : fill(words.hello) }, { text: first }, { title: meeting.service || company }, { text: `${when} (${fill(words.zone)})` },
    ...(team ? [{ text: [meeting.name, meeting.phone, meeting.email].filter(Boolean).join('\n') }, { button: words.team.open, link }]
      : [...(meeting.repName ? [{ text: fill(words.host) }] : []), { button: words.join, link }, { text: words.how, small: true }, ...(meeting.canChange ? [{ button: words.change, link: `${link}&change=1`, quiet: true }] : []), { line: true }, { text: company, small: true }]),
  ];
  return {
    subject: subject.replace(/\s+/g, ' ').slice(0, 200), ...letter(language, parts), ...(replyTo ? { replyTo } : {}),
    ...(what === 'confirm' || what === 'moved' ? { attachments: [calendarFile(meeting, `${meeting.service || company}`, link)] } : {}),
  };
}
