/** Copy scoped to the automation UI, without changing the shared translation catalog. */
const copy = {
  online: ['Online now', 'متصلة الآن', 'Nu online', 'Jetzt online'],
  today: ['Today', 'اليوم', 'Vandaag', 'Heute'],
  typing: ['Typing…', 'تكتب الآن…', 'Aan het typen…', 'Schreibt…'],
  demoMessage: ['Message preview', 'معاينة الرسالة', 'Berichtvoorbeeld', 'Nachrichtenvorschau'],
  pricesReply: ['Our team will send you the available packages and prices.', 'سيرسل لك فريقنا الباقات والأسعار المتاحة.', 'Ons team stuurt je de beschikbare pakketten en prijzen.', 'Unser Team sendet dir die verfügbaren Pakete und Preise.'],
  otherReply: ['Of course! Tell us how we can help and our team will follow up.', 'بكل سرور! أخبرنا كيف نساعدك وسيتابع معك فريقنا.', 'Natuurlijk! Vertel ons hoe we kunnen helpen en ons team neemt contact op.', 'Gerne! Sag uns, wie wir helfen können. Unser Team meldet sich.'],
  replayStep: ['Replay this step', 'إعادة عرض هذه الخطوة', 'Deze stap opnieuw afspelen', 'Diesen Schritt erneut abspielen'],
  backToHub: ['Back to automation', 'العودة إلى الأتمتة', 'Terug naar automatisering', 'Zurück zur Automatisierung'],
  showcase: ['Explore automation in action', 'اكتشف الأتمتة أثناء العمل', 'Ontdek automatisering in actie', 'Automatisierung in Aktion entdecken'],
  showcaseHint: ['Choose a channel, explore each step, or play the full preview.', 'اختر قناة واستكشف الخطوات أو شاهد العرض التفاعلي كاملاً.', 'Kies een kanaal, verken elke stap of speel het volledige voorbeeld af.', 'Wähle einen Kanal, erkunde die Schritte oder starte die vollständige Vorschau.'],
  sort: ['Sort by', 'ترتيب حسب', 'Sorteren op', 'Sortieren nach'],
  newest: ['Recently updated', 'الأحدث تحديثاً', 'Recent bijgewerkt', 'Zuletzt aktualisiert'],
  oldest: ['Oldest updated', 'الأقدم تحديثاً', 'Oudst bijgewerkt', 'Älteste Aktualisierung'],
  name: ['Name', 'الاسم', 'Naam', 'Name'],
  status: ['Status', 'الحالة', 'Status', 'Status'],
  updated: ['Last updated', 'آخر تحديث', 'Laatst bijgewerkt', 'Zuletzt aktualisiert'],
  actions: ['Actions', 'الإجراءات', 'Acties', 'Aktionen'],
  rows: ['Rows per page', 'صفوف لكل صفحة', 'Rijen per pagina', 'Zeilen pro Seite'],
  previous: ['Previous', 'السابق', 'Vorige', 'Zurück'],
  next: ['Next', 'التالي', 'Volgende', 'Weiter'],
  page: ['Page', 'صفحة', 'Pagina', 'Seite'],
  pagination: ['Pagination', 'التنقل بين الصفحات', 'Paginanavigatie', 'Seitennavigation'],
  results: ['Results', 'النتائج', 'Resultaten', 'Ergebnisse'],
  planned: ['What’s coming', 'ما الذي ينتظرك', 'Wat komt eraan', 'Das ist geplant'],
  emailCampaigns: ['Campaigns & newsletters', 'الحملات والنشرات البريدية', 'Campagnes en nieuwsbrieven', 'Kampagnen und Newsletter'],
  emailTemplates: ['Reusable email templates', 'قوالب بريد قابلة لإعادة الاستخدام', 'Herbruikbare e-mailsjablonen', 'Wiederverwendbare E-Mail-Vorlagen'],
  emailFlows: ['Automated email sequences', 'سلاسل بريد آلية', 'Geautomatiseerde e-mailreeksen', 'Automatisierte E-Mail-Sequenzen'],
  smsCampaigns: ['Targeted text campaigns', 'حملات نصية موجهة', 'Gerichte sms-campagnes', 'Gezielte SMS-Kampagnen'],
  smsTemplates: ['Reusable message templates', 'قوالب رسائل قابلة لإعادة الاستخدام', 'Herbruikbare berichtsjablonen', 'Wiederverwendbare Nachrichtenvorlagen'],
  smsFlows: ['Automated alerts & follow-up', 'تنبيهات ومتابعة آلية', 'Automatische meldingen en opvolging', 'Automatische Hinweise und Nachfassaktionen'],
} satisfies Record<string, readonly string[]>

export function automationCopy(key: keyof typeof copy, language: string) {
  const locale = language.split('-')[0]
  return copy[key][locale === 'ar' ? 1 : locale === 'nl' ? 2 : locale === 'de' ? 3 : 0]
}
