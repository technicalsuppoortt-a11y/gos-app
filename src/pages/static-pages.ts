import type { BuilderPage, BuilderSection } from './BuilderWorkspace';

export const staticPageKinds = ['privacy', 'terms', 'policy', 'about', 'data-deletion'] as const;
export type StaticPageKind = typeof staticPageKinds[number];
export interface StaticPageContent { id: string; kind: StaticPageKind; title: string; slug: string; body: string; enabled: boolean }
export function sanitizeStaticPageSlug(value: string, finalize = false) {
  let slug = value.trim();
  if (/^https?:\/\//i.test(slug)) {
    try { const url = new URL(slug); slug = url.searchParams.get('page') || url.pathname.split('/').filter(Boolean).at(-1) || ''; } catch { /* Normalize incomplete pasted URLs below. */ }
  } else if (/^\??page=/i.test(slug)) slug = slug.replace(/^\??page=/i, '').split(/[&#]/)[0];
  try { slug = decodeURIComponent(slug); } catch { /* Keep partially typed escapes editable. */ }
  slug = slug.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/^-+/, '');
  return finalize ? slug.replace(/-+$/, '') : slug;
}
const titles = {
  en: ['Privacy Policy', 'Terms & Conditions', 'Policy', 'About Us', 'User Data Deletion Instructions'],
  ar: ['سياسة الخصوصية', 'الشروط والأحكام', 'السياسة', 'من نحن', 'تعليمات حذف بيانات المستخدم'],
  nl: ['Privacybeleid', 'Algemene voorwaarden', 'Beleid', 'Over ons', 'Instructies voor gegevensverwijdering'],
  de: ['Datenschutzerklärung', 'Allgemeine Geschäftsbedingungen', 'Richtlinien', 'Über uns', 'Anleitung zur Datenlöschung'],
};
const starters = {
  en: [
    'Information we collect\nDescribe the information your business collects, why it is needed, and how it is obtained.\n\nHow information is used and protected\nExplain processing purposes, service providers, retention periods, security practices, and any international transfers.\n\nYour choices and contact\nAdd your business contact details and explain how visitors can access, correct, or delete their information and manage cookies.',
    'Using our services\nIntroduce your business and describe the services, eligibility requirements, and acceptable use.\n\nOrders, payments and cancellations\nExplain pricing, payment terms, delivery, cancellation, and refund conditions that apply to your offer.\n\nQuestions and updates\nAdd your business contact details, effective date, and applicable dispute resolution terms.',
    'Our policy\nDescribe the scope of this policy and the products or services it covers.\n\nRequests and eligibility\nExplain applicable conditions, deadlines, exceptions, and the steps customers should follow.\n\nContact and support\nAdd your support contact details and expected response times.',
    'Our story\nIntroduce your business, the people behind it, and the customers you serve.\n\nOur mission\nShare your purpose, values, and the experience customers can expect.\n\nGet in touch\nAdd your business contact details and invite visitors to connect.',
    'Request data deletion\nAdd the email address or support URL where users can request deletion. Explain what identifying information is needed; never ask for a password.\n\nWhat happens next\nDescribe how you verify requests, confirm receipt, and communicate completion within your stated timeline.\n\nScope and retention\nExplain which account and connected service data is deleted, what must be retained, why, and for how long.',
  ],
  ar: [
    'البيانات التي نجمعها\nوضّح البيانات التي يجمعها نشاطك ومصادرها وأسباب جمعها.\n\nاستخدام البيانات وحمايتها\nاشرح أغراض المعالجة ومقدمي الخدمات وفترات الاحتفاظ وإجراءات الحماية ونقل البيانات.\n\nحقوقك والتواصل\nأضف بيانات التواصل وكيفية الوصول إلى البيانات أو تصحيحها أو حذفها وإدارة ملفات الارتباط.',
    'استخدام خدماتنا\nعرّف بنشاطك وخدماتك وشروط الأهلية والاستخدام المقبول.\n\nالطلبات والدفع والإلغاء\nوضّح الأسعار وشروط الدفع والتسليم والإلغاء والاسترداد.\n\nالاستفسارات والتحديثات\nأضف بيانات التواصل وتاريخ السريان وشروط تسوية النزاعات.',
    'سياستنا\nوضّح نطاق السياسة والمنتجات والخدمات التي تشملها.\n\nالطلبات والأهلية\nاشرح الشروط والمواعيد والاستثناءات والخطوات المطلوبة.\n\nالتواصل والدعم\nأضف بيانات الدعم والمدة المتوقعة للرد.',
    'قصتنا\nعرّف بنشاطك وفريقك والعملاء الذين تخدمهم.\n\nرسالتنا\nشارك أهدافك وقيمك والتجربة التي تقدمها للعملاء.\n\nتواصل معنا\nأضف بيانات التواصل وادعُ الزوار للتواصل.',
    'طلب حذف البيانات\nأضف البريد أو رابط الدعم لتقديم الطلب وحدد بيانات التحقق المطلوبة دون طلب كلمة المرور.\n\nالخطوات التالية\nوضّح طريقة التحقق وتأكيد الاستلام وإبلاغ المستخدم بإتمام الحذف والمدة اللازمة.\n\nنطاق الحذف والاحتفاظ\nوضّح بيانات الحساب والخدمات المرتبطة التي تُحذف وما يُحتفظ به وأسبابه ومدته.',
  ],
  nl: [
    'Welke gegevens verzamelen we?\nBeschrijf welke gegevens uw bedrijf verzamelt, uit welke bronnen en voor welke doelen.\n\nGebruik en bescherming\nLicht verwerking, dienstverleners, bewaartermijnen, beveiliging en internationale doorgifte toe.\n\nUw rechten en contact\nVoeg contactgegevens en instructies voor inzage, correctie, verwijdering en cookievoorkeuren toe.',
    'Onze diensten gebruiken\nBeschrijf uw bedrijf, diensten, toelatingseisen en toegestaan gebruik.\n\nBestellingen, betaling en annulering\nLeg prijzen, betaling, levering, annulering en terugbetaling uit.\n\nVragen en wijzigingen\nVoeg contactgegevens, ingangsdatum en voorwaarden voor geschillen toe.',
    'Ons beleid\nBeschrijf de reikwijdte en de betrokken producten of diensten.\n\nVerzoeken en voorwaarden\nLeg voorwaarden, termijnen, uitzonderingen en stappen uit.\n\nContact en ondersteuning\nVoeg contactgegevens en verwachte reactietijden toe.',
    'Ons verhaal\nStel uw bedrijf, team en klanten voor.\n\nOnze missie\nDeel uw doel, waarden en de ervaring die klanten mogen verwachten.\n\nNeem contact op\nVoeg contactgegevens toe en nodig bezoekers uit om contact op te nemen.',
    'Gegevensverwijdering aanvragen\nVoeg het e-mailadres of de supportlink toe. Beschrijf welke identificatie nodig is; vraag nooit om een wachtwoord.\n\nVolgende stappen\nLeg verificatie, ontvangstbevestiging en de termijn voor voltooiing uit.\n\nReikwijdte en bewaring\nBeschrijf welke accountgegevens worden verwijderd en welke gegevens bewaard blijven, waarom en hoe lang.',
  ],
  de: [
    'Welche Daten erfassen wir?\nBeschreiben Sie Datenarten, Quellen und Zwecke der Erhebung.\n\nNutzung und Schutz\nErläutern Sie Verarbeitung, Dienstleister, Aufbewahrung, Sicherheit und internationale Übermittlungen.\n\nIhre Rechte und Kontakt\nErgänzen Sie Kontaktdaten sowie Hinweise zu Auskunft, Berichtigung, Löschung und Cookie-Einstellungen.',
    'Nutzung unserer Dienste\nBeschreiben Sie Unternehmen, Leistungen, Voraussetzungen und zulässige Nutzung.\n\nBestellungen, Zahlung und Stornierung\nErläutern Sie Preise, Zahlung, Lieferung, Stornierung und Erstattung.\n\nFragen und Änderungen\nErgänzen Sie Kontaktdaten, Gültigkeitsdatum und Bedingungen zur Streitbeilegung.',
    'Unsere Richtlinien\nBeschreiben Sie Geltungsbereich und betroffene Produkte oder Dienste.\n\nAnfragen und Voraussetzungen\nErläutern Sie Bedingungen, Fristen, Ausnahmen und Schritte.\n\nKontakt und Unterstützung\nErgänzen Sie Kontaktdaten und erwartete Antwortzeiten.',
    'Unsere Geschichte\nStellen Sie Unternehmen, Team und Zielgruppe vor.\n\nUnsere Mission\nTeilen Sie Ziele, Werte und das Kundenerlebnis.\n\nKontakt aufnehmen\nErgänzen Sie Kontaktdaten und laden Sie Besucher zur Kontaktaufnahme ein.',
    'Datenlöschung beantragen\nErgänzen Sie E-Mail-Adresse oder Supportlink und benötigte Identifikationsdaten. Fragen Sie niemals nach einem Passwort.\n\nNächste Schritte\nErläutern Sie Prüfung, Eingangsbestätigung und Bearbeitungsfrist.\n\nUmfang und Aufbewahrung\nBeschreiben Sie gelöschte Konto- und Dienstdaten sowie verbleibende Daten, Gründe und Aufbewahrungsfristen.',
  ],
};
export function staticPageStarter(kind: StaticPageKind, language = 'en'): StaticPageContent {
  const locale = language.split('-')[0] as keyof typeof titles;
  const index = staticPageKinds.indexOf(kind);
  return { id: crypto.randomUUID(), kind, title: (titles[locale] || titles.en)[index], slug: kind === 'terms' ? 'terms-and-conditions' : kind === 'privacy' ? 'privacy-policy' : kind, body: (starters[locale] || starters.en)[index], enabled: true };
}
export function createStaticBuilderPage(kind: StaticPageKind, language: string, color = '#7c3aed'): BuilderPage {
  const draft = staticPageStarter(kind, language);
  const sections: BuilderSection[] = draft.body.split('\n\n').map(text => {
    const [title, ...body] = text.split('\n');
    return { id: crypto.randomUUID(), type: 'Text', content: { title, body: body.join('\n'), headingTag: 'H2', globalStyle: 'Brand body', maxWidth: '860', width: '100%', marginLeft: 'auto', marginRight: 'auto', lineHeight: '1.8' }, styles: { backgroundColor: 'transparent', padding: '32', textAlign: language.startsWith('ar') ? 'Right' : 'Left', typography: 'Default', customCss: '', visibility: 'All devices', animation: 'None' } };
  });
  sections.unshift({ ...sections[0], id: crypto.randomUUID(), type: 'Heading', content: { ...sections[0].content, title: draft.title, body: '', headingTag: 'H1', globalStyle: 'Brand heading', textColor: color }, styles: { ...sections[0].styles, padding: '48' } });
  return { id: draft.id, staticPageKind: kind, name: draft.title, path: `/${draft.slug}`, seoTitle: draft.title, seoDescription: '', headline: draft.title, subheadline: '', cta: '', showHeader: true, header: 'Header 1', showFooter: true, footer: 'Footer 1', featuredImage: '', sections, status: 'Draft' };
}
export function uniquePagePath(path: string, pages: { path: string }[]) {
  let result = path, suffix = 2;
  while (pages.some(page => page.path === result)) result = `${path}-${suffix++}`;
  return result;
}
