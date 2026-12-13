import React, { useState, useRef, useEffect, useMemo } from 'react';
import { 
  ShieldCheck, 
  Calendar, 
  Share2, 
  Database, 
  Trash2, 
  CheckCircle2, 
  ExternalLink, 
  Mail, 
  Copy, 
  Check, 
  Printer, 
  Search, 
  ChevronUp, 
  Lock, 
  FileText, 
  Globe, 
  Layers, 
  Laptop, 
  MessageSquare, 
  UserRound, 
  AlertTriangle,
  X 
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { flushSync } from 'react-dom';
import { useUILanguage, uiDirection, translateText, localizeNode } from '../../i18n/display';
import { showToast } from '../../utils/toast';
import './privacy-policy.css';

interface PrivacyPolicyPanelProps {
  mode?: 'panel' | 'standalone';
}

export function PrivacyPolicyPanel({ mode = 'panel' }: PrivacyPolicyPanelProps) {
  const uiLanguage = useUILanguage();
  const isRtl = uiDirection() === 'rtl';
  const lang = String(uiLanguage || 'en').toLowerCase().slice(0, 2);

  // Environment variables with solid fallbacks
  const appName = import.meta.env.VITE_APP_NAME || 'Upklick Platform';
  const supportEmail = 'technicalsuppoortt@gmail.com';
  const appUrl = 'https://app.upklick.net/';
  const fallbackWebUrl = 'https://app.upklick.net/';

  const [searchQuery, setSearchQuery] = useState('');
  const [activeSection, setActiveSection] = useState<string>('intro');
  const [scrollProgress, setScrollProgress] = useState(0);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const scrollPaneRef = useRef<HTMLDivElement>(null);

  // Bilingual content dictionaries
  const content = useMemo(() => {
    if (isRtl) {
      return {
        title: `سياسة الخصوصية لمنصة ${appName}`,
        effectiveDateLabel: 'تاريخ السريان:',
        effectiveDateValue: '15 أكتوبر 2026',
        badgeCompliance: 'متوافق مع معايير Meta',
        badgeSecurity: 'تشفير سحابي متقدم',
        searchPlaceholder: 'البحث في بنود سياسة الخصوصية...',
        actions: {
          copyLink: 'نسخ الرابط',
          copied: 'تم النسخ!',
          print: 'طباعة / PDF',
          requestDeletion: 'طلب حذف البيانات',
          backToTop: 'العودة للأعلى',
          openMetaSettings: 'فتح إعدادات عمليات دمج Meta',
          sendEmail: 'إرسال بريد طلب الحذف',
          copyEmail: 'نسخ عنوان البريد',
        },
        toc: [
          { id: 'section-1', label: '1. المعلومات التي نجمعها' },
          { id: 'section-2', label: '2. كيفية استخدام المعلومات' },
          { id: 'section-3', label: '3. تخزين البيانات وحمايتها' },
          { id: 'section-4', label: '4. مشاركة المعلومات' },
          { id: 'section-5', label: '5. تعليمات حذف البيانات', highlight: true },
          { id: 'section-6', label: '6. التغييرات على السياسة' },
          { id: 'section-7', label: '7. اتصل بنا' },
        ],
        welcome: {
          heading: `أهلاً بك في ${appName}`,
          text: `نحن ملتزمون بحماية خصوصيتك وضمان التعامل مع بياناتك الشخصية بأمان تام وشفافية مطلقة. توضح سياسة الخصوصية هذه كيفية جمع معلوماتك واستخدامها وحمايتها عند استخدام منصتنا لربط حسابات Meta الخاصة بك (Facebook وInstagram وWhatsApp).`,
          tags: ['حماية البيانات', 'تكامل آمن مع Meta', 'عزل مشدد للبيانات'],
        },
        section1: {
          title: '1. المعلومات التي نجمعها',
          lead: `عند استخدامك لخدمتنا لربط أصول Meta الخاصة بك، فإننا نطلب البيانات التالية عبر واجهات برمجة تطبيقات Meta الرسمية (Meta API):`,
          cards: [
            {
              title: 'معلومات الحساب',
              desc: 'الاسم، عنوان البريد الإلكتروني، وتفاصيل الملف الشخصي.',
              icon: UserRound,
            },
            {
              title: 'بيانات تطبيقات Meta',
              desc: 'رموز الوصول للصفحات (Page access tokens)، وبيانات إدارة واتساب للأعمال (WhatsApp Business)، ومعلومات العرض الأساسية لإنستغرام.',
              icon: Share2,
            },
            {
              title: 'بيانات المراسلة',
              desc: 'البيانات المطلوبة لتسهيل إرسال واستقبال الرسائل أو قوالب الحملات عبر واجهة برمجة تطبيقات واتساب للأعمال نيابة عنك.',
              icon: MessageSquare,
            },
            {
              title: 'بيانات الجهاز والاستخدام',
              desc: 'عناوين بروتوكول الإنترنت (IP)، أنواع المتصفحات، وسجلات التفاعل داخل منصتنا السحابية.',
              icon: Laptop,
            },
          ],
        },
        section2: {
          title: '2. كيفية استخدام المعلومات',
          lead: 'نستخدم المعلومات التي تم جمعها حصرياً لتقديم خدماتنا إليك، وتحديداً للأغراض التالية:',
          items: [
            'لربط وإدارة صفحاتك على Facebook، وحسابات Instagram، وملفات WhatsApp Business الخاصة بك.',
            'لتنفيذ الحملات التسويقية وإدارة الرسائل وفقاً لتعليماتك عبر لوحة التحكم الخاصة بنا.',
            'لاستقبال إشعارات الويب الفورية (Webhooks) من Meta بشأن حالات تسليم الرسائل بدقة وموثوقية.',
            'لتقديم الدعم الفني للعملاء وتطوير أداء المنصة وتحسين استقرار وظائفها باستمرار.',
          ],
        },
        section3: {
          title: '3. تخزين البيانات وحمايتها',
          lead: `يتم تخزين بياناتك، بما في ذلك رموز الوصول الخاصة بـ Meta (Meta Access Tokens)، بأمان تام على خوادم المنصة السحابية المشفرة.`,
          boxTitle: 'تشفير متقدم وعزل تام للبيانات متعدد المستأجرين',
          boxDesc: `نحن نطبق قواعد أمان مشددة (Strict Security Rules) وتشفيرًا متقدمًا لضمان عزل رموزك وبيانات عملك عزلًا تامًا، بحيث لا يمكن الوصول إليها من قِبل أي مستخدمين غير مصرح لهم أو أي عملاء آخرين على المنصة.`,
        },
        section4: {
          title: '4. مشاركة معلوماتك',
          lead: 'خصوصيتك خط أحمر لا نتهاون فيه:',
          guaranteeTitle: 'لا نقوم إطلاقاً ببيع أو تأجير بياناتك الشخصية',
          guaranteeText: `نحن لا نبيع، ولا نؤجر، ولا نشارك بياناتك الشخصية مع أي أطراف ثالثة لأغراض إعلانية أو تجارية. تتم مشاركة بياناتك حصرياً مع واجهات برمجة التطبيقات الرسمية لـ Meta لتنفيذ الوظائف الأساسية للخدمة (مثل إرسال رسائل WhatsApp نيابة عنك).`,
        },
        section5: {
          badge: 'متطلب رسمي للامتثال لسياسات Meta',
          title: '5. تعليمات حذف البيانات (الامتثال لمتطلبات Meta)',
          lead: `يحق لك طلب الحذف الكامل لبياناتك من خوادمنا. بالإضافة إلى ذلك، يمكنك إلغاء وصول منصتنا إلى حسابات Meta الخاصة بك في أي وقت.`,
          stepMetaTitle: 'لإلغاء وصول تطبيقنا من حساب Meta الخاص بك:',
          stepMeta: [
            'انتقل إلى إعدادات ملفك الشخصي على Facebook (Facebook Profile Settings).',
            'توجّه إلى: الإعدادات والخصوصية > الإعدادات > عمليات الدمج الخاصة بالأعمال (Business Integrations).',
            `ابحث عن "${appName}" في القائمة واضغط على إزالة (Remove).`,
          ],
          stepSaaSTitle: 'لحذف بياناتك بالكامل نهائياً من خوادم المنصة:',
          stepSaaSLead: `يرجى إرسال رسالة بريد إلكتروني إلى ${supportEmail} مع كتابة سطر الموضوع:`,
          subjectExample: 'Data Deletion Request (طلب حذف البيانات)',
          slaText: 'ضمان الحذف: سيتم حذف حسابك ورموز الوصول وكافة البيانات المرتبطة به نهائياً من خوادم المنصة خلال 48 ساعة من استلام الطلب.',
        },
        section6: {
          title: '6. التغييرات على سياسة الخصوصية',
          text: `قد نقوم بتحديث سياسة الخصوصية هذه من حين لآخر لتعكس التحديثات التقنية أو التنظيمية. سنخطرك بأي تغييرات جوهرية عن طريق نشر السياسة المعدلة على هذه الصفحة مع تحديث تاريخ السريان أعلاه.`,
        },
        section7: {
          title: '7. اتصل بنا',
          lead: 'إذا كانت لديك أي أسئلة أو استفسارات حول سياسة الخصوصية أو معالجة بياناتك، يرجى التواصل معنا عبر القنوات التالية:',
          emailLabel: 'البريد الإلكتروني المباشر لحماية البيانات',
          websiteLabel: 'الموقع الرسمي للمنصة',
        },
      };
    }

    if (lang === 'nl') {
      return {
        title: `Privacybeleid van ${appName}`,
        effectiveDateLabel: 'Ingangsdatum:',
        effectiveDateValue: '15 oktober 2026',
        badgeCompliance: 'Conform Meta-platformbeleid',
        badgeSecurity: 'Versleutelde cloudopslag',
        searchPlaceholder: 'Zoek in het privacybeleid...',
        actions: {
          copyLink: 'Link kopiëren',
          copied: 'Gekopieerd!',
          print: 'Afdrukken / PDF',
          requestDeletion: 'Verwijdering aanvragen',
          backToTop: 'Terug naar boven',
          openMetaSettings: 'Facebook-bedrijfsintegraties openen',
          sendEmail: 'Verwijderingsverzoek e-mailen',
          copyEmail: 'Support-e-mail kopiëren',
        },
        toc: [
          { id: 'section-1', label: '1. Gegevens die we verzamelen' },
          { id: 'section-2', label: '2. Hoe we gegevens gebruiken' },
          { id: 'section-3', label: '3. Opslag en beveiliging' },
          { id: 'section-4', label: '4. Delen van gegevens' },
          { id: 'section-5', label: '5. Instructies voor verwijdering', highlight: true },
          { id: 'section-6', label: '6. Wijzigingen in dit beleid' },
          { id: 'section-7', label: '7. Contact' },
        ],
        welcome: {
          heading: `Welkom bij ${appName}`,
          text: `We zetten ons in om je privacy te beschermen en je persoonsgegevens veilig te verwerken. Dit privacybeleid legt uit hoe we je gegevens verzamelen, gebruiken en beschermen wanneer je ons platform gebruikt om je Meta-accounts (Facebook, Instagram en WhatsApp) te koppelen.`,
          tags: ['Gegevensbescherming', 'Geverifieerde Meta-integratie', 'Strikte gegevensisolatie'],
        },
        section1: {
          title: '1. Gegevens die we verzamelen',
          lead: 'Wanneer je onze dienst gebruikt om je Meta-assets te koppelen, vragen we via de officiële Meta API de volgende gegevens op:',
          cards: [
            { title: 'Accountgegevens', desc: 'Naam, e-mailadres en profielgegevens.', icon: UserRound },
            { title: 'Meta-appgegevens', desc: 'Toegangstokens voor pagina’s, beheergegevens van WhatsApp Business en basisgegevens van Instagram.', icon: Share2 },
            { title: 'Berichtgegevens', desc: 'Gegevens die nodig zijn om namens jou berichten of campagnesjablonen te verzenden en ontvangen via de WhatsApp Business API.', icon: MessageSquare },
            { title: 'Apparaat- en gebruiksgegevens', desc: 'IP-adressen, browsertypen en interactielogs binnen ons platform.', icon: Laptop },
          ],
        },
        section2: {
          title: '2. Hoe we je gegevens gebruiken',
          lead: 'We gebruiken de verzamelde gegevens uitsluitend om onze diensten aan jou te leveren, namelijk:',
          items: [
            'Om je Facebook-pagina’s, Instagram-accounts en WhatsApp Business-profielen te koppelen en te beheren.',
            'Om marketingcampagnes uit te voeren en berichten te beheren volgens jouw instructies in het dashboard.',
            'Om realtime webhooks van Meta over de bezorgstatus van berichten te ontvangen.',
            'Om klantenondersteuning te bieden en de werking van het platform te verbeteren.',
          ],
        },
        section3: {
          title: '3. Gegevensopslag en beveiliging',
          lead: 'Je gegevens, inclusief Meta-toegangstokens, worden veilig opgeslagen op versleutelde cloudinfrastructuur.',
          boxTitle: 'Isolatie en versleuteling op bedrijfsniveau',
          boxDesc: 'We passen strikte beveiligingsregels en versleuteling toe, zodat je tokens en bedrijfsgegevens geïsoleerd zijn en niet toegankelijk zijn voor onbevoegde gebruikers of andere klanten op ons platform.',
        },
        section4: {
          title: '4. Delen van je gegevens',
          lead: 'Garantie: geen verkoop van gegevens:',
          guaranteeTitle: 'We verkopen, verhuren of delen je persoonsgegevens NIET met derden.',
          guaranteeText: 'Je gegevens worden alleen gedeeld met de officiële API’s van Meta om de kernfunctionaliteit van de dienst te leveren (bijv. het verzenden van een WhatsApp-bericht).',
        },
        section5: {
          badge: 'Meta App Review-naleving',
          title: '5. Instructies voor gegevensverwijdering (Meta-naleving)',
          lead: 'Je hebt het recht om volledige verwijdering van je gegevens van onze servers aan te vragen. Daarnaast kun je de toegang van ons platform tot je Meta-accounts op elk moment intrekken.',
          stepMetaTitle: 'Toegang van onze app tot je Meta-account intrekken:',
          stepMeta: [
            'Ga naar de instellingen van je Facebook-profiel.',
            'Navigeer naar Instellingen en privacy > Instellingen > Bedrijfsintegraties.',
            `Zoek ${appName} in de lijst en klik op Verwijderen.`,
          ],
          stepSaaSTitle: 'Je gegevens volledig van ons platform verwijderen:',
          stepSaaSLead: `Stuur een e-mail naar ${supportEmail} met als onderwerp:`,
          subjectExample: 'Data Deletion Request',
          slaText: 'Gegarandeerd: we verwijderen je account, tokens en bijbehorende gegevens binnen 48 uur na je verzoek definitief van onze servers.',
        },
        section6: {
          title: '6. Wijzigingen in dit privacybeleid',
          text: 'We kunnen dit privacybeleid van tijd tot tijd bijwerken. Belangrijke wijzigingen maken we bekend door het nieuwe beleid op deze pagina te publiceren.',
        },
        section7: {
          title: '7. Contact',
          lead: 'Heb je vragen of zorgen over dit privacybeleid? Neem dan contact met ons op via:',
          emailLabel: 'E-mail voor privacy en support',
          websiteLabel: 'Officiële website en webapplicatie',
        },
      };
    }

    if (lang === 'de') {
      return {
        title: `Datenschutzerklärung für ${appName}`,
        effectiveDateLabel: 'Gültig ab:',
        effectiveDateValue: '15. Oktober 2026',
        badgeCompliance: 'Meta-Plattform-konform',
        badgeSecurity: 'Verschlüsselte Cloud-Speicherung',
        searchPlaceholder: 'Datenschutzerklärung durchsuchen...',
        actions: {
          copyLink: 'Link kopieren',
          copied: 'Kopiert!',
          print: 'Drucken / PDF',
          requestDeletion: 'Datenlöschung anfordern',
          backToTop: 'Nach oben',
          openMetaSettings: 'Facebook-Unternehmensintegrationen öffnen',
          sendEmail: 'Löschanfrage per E-Mail senden',
          copyEmail: 'Support-E-Mail kopieren',
        },
        toc: [
          { id: 'section-1', label: '1. Erhobene Daten' },
          { id: 'section-2', label: '2. Verwendung der Daten' },
          { id: 'section-3', label: '3. Speicherung & Sicherheit' },
          { id: 'section-4', label: '4. Weitergabe von Daten' },
          { id: 'section-5', label: '5. Anleitung zur Datenlöschung', highlight: true },
          { id: 'section-6', label: '6. Änderungen dieser Erklärung' },
          { id: 'section-7', label: '7. Kontakt' },
        ],
        welcome: {
          heading: `Willkommen bei ${appName}`,
          text: `Wir schützen Ihre Privatsphäre und verarbeiten Ihre personenbezogenen Daten sicher. Diese Datenschutzerklärung erläutert, wie wir Ihre Daten erheben, verwenden und schützen, wenn Sie unsere Plattform nutzen, um Ihre Meta-Konten (Facebook, Instagram und WhatsApp) zu verbinden.`,
          tags: ['Datenschutz', 'Verifizierte Meta-Integration', 'Strikte Datenisolierung'],
        },
        section1: {
          title: '1. Erhobene Daten',
          lead: 'Wenn Sie unseren Dienst nutzen, um Ihre Meta-Assets zu verbinden, fragen wir über die offizielle Meta-API folgende Daten an:',
          cards: [
            { title: 'Kontoinformationen', desc: 'Name, E-Mail-Adresse und Profildetails.', icon: UserRound },
            { title: 'Meta-App-Daten', desc: 'Seiten-Zugriffstokens, Verwaltungsdaten für WhatsApp Business und grundlegende Instagram-Informationen.', icon: Share2 },
            { title: 'Nachrichtendaten', desc: 'Daten, die erforderlich sind, um in Ihrem Namen Nachrichten oder Kampagnenvorlagen über die WhatsApp Business API zu senden und zu empfangen.', icon: MessageSquare },
            { title: 'Geräte- & Nutzungsdaten', desc: 'IP-Adressen, Browsertypen und Interaktionsprotokolle innerhalb unserer Plattform.', icon: Laptop },
          ],
        },
        section2: {
          title: '2. Verwendung Ihrer Daten',
          lead: 'Wir verwenden die erhobenen Daten ausschließlich zur Bereitstellung unserer Dienste, insbesondere:',
          items: [
            'Um Ihre Facebook-Seiten, Instagram-Konten und WhatsApp-Business-Profile zu verbinden und zu verwalten.',
            'Um Marketingkampagnen durchzuführen und Nachrichten gemäß Ihren Anweisungen im Dashboard zu verwalten.',
            'Um Echtzeit-Webhooks von Meta zum Zustellstatus von Nachrichten zu empfangen.',
            'Um Kundensupport zu leisten und die Funktionen unserer Plattform zu verbessern.',
          ],
        },
        section3: {
          title: '3. Datenspeicherung und Sicherheit',
          lead: 'Ihre Daten, einschließlich Meta-Zugriffstokens, werden sicher auf verschlüsselter Cloud-Infrastruktur gespeichert.',
          boxTitle: 'Isolierung und Verschlüsselung auf Unternehmensniveau',
          boxDesc: 'Wir setzen strenge Sicherheitsregeln und Verschlüsselung ein, damit Ihre Tokens und Geschäftsdaten isoliert sind und weder unbefugten Nutzern noch anderen Kunden unserer Plattform zugänglich sind.',
        },
        section4: {
          title: '4. Weitergabe Ihrer Daten',
          lead: 'Garantie: keine Monetarisierung von Daten:',
          guaranteeTitle: 'Wir verkaufen, vermieten oder teilen Ihre personenbezogenen Daten NICHT mit Dritten.',
          guaranteeText: 'Ihre Daten werden ausschließlich mit den offiziellen Meta-APIs geteilt, um die Kernfunktionen des Dienstes bereitzustellen (z. B. das Senden einer WhatsApp-Nachricht).',
        },
        section5: {
          badge: 'Meta-App-Review-Konformität',
          title: '5. Anleitung zur Datenlöschung (Meta-Konformität)',
          lead: 'Sie haben das Recht, die vollständige Löschung Ihrer Daten von unseren Servern zu verlangen. Zusätzlich können Sie den Zugriff unserer Plattform auf Ihre Meta-Konten jederzeit widerrufen.',
          stepMetaTitle: 'So entfernen Sie den Zugriff unserer App auf Ihr Meta-Konto:',
          stepMeta: [
            'Öffnen Sie die Einstellungen Ihres Facebook-Profils.',
            'Navigieren Sie zu Einstellungen und Privatsphäre > Einstellungen > Unternehmensintegrationen.',
            `Suchen Sie ${appName} in der Liste und klicken Sie auf Entfernen.`,
          ],
          stepSaaSTitle: 'So löschen Sie Ihre Daten vollständig von unserer Plattform:',
          stepSaaSLead: `Senden Sie bitte eine E-Mail an ${supportEmail} mit dem Betreff:`,
          subjectExample: 'Data Deletion Request',
          slaText: 'Garantiert: Wir löschen Ihr Konto, Ihre Tokens und alle zugehörigen Daten innerhalb von 48 Stunden nach Ihrer Anfrage dauerhaft von unseren Servern.',
        },
        section6: {
          title: '6. Änderungen dieser Datenschutzerklärung',
          text: 'Wir können diese Datenschutzerklärung von Zeit zu Zeit aktualisieren. Über wesentliche Änderungen informieren wir, indem wir die neue Fassung auf dieser Seite veröffentlichen.',
        },
        section7: {
          title: '7. Kontakt',
          lead: 'Bei Fragen oder Anliegen zu dieser Datenschutzerklärung kontaktieren Sie uns bitte unter:',
          emailLabel: 'E-Mail für Datenschutz & Support',
          websiteLabel: 'Offizielle Website & Webanwendung',
        },
      };
    }

    return {
      title: `Privacy Policy for ${appName}`,
      effectiveDateLabel: 'Effective Date:',
      effectiveDateValue: 'October 15, 2026',
      badgeCompliance: 'Meta Platform Compliant',
      badgeSecurity: 'Enterprise Cloud Encrypted',
      searchPlaceholder: 'Search policy clauses...',
      actions: {
        copyLink: 'Copy Link',
        copied: 'Copied!',
        print: 'Print / PDF',
        requestDeletion: 'Request Data Deletion',
        backToTop: 'Back to Top',
        openMetaSettings: 'Open Facebook Business Integrations',
        sendEmail: 'Send Deletion Request Email',
        copyEmail: 'Copy Support Email',
      },
      toc: [
        { id: 'section-1', label: '1. Information We Collect' },
        { id: 'section-2', label: '2. How We Use Information' },
        { id: 'section-3', label: '3. Data Storage & Security' },
        { id: 'section-4', label: '4. Sharing Your Information' },
        { id: 'section-5', label: '5. Data Deletion Instructions', highlight: true },
        { id: 'section-6', label: '6. Changes to This Policy' },
        { id: 'section-7', label: '7. Contact Us' },
      ],
      welcome: {
        heading: `Welcome to ${appName}`,
        text: `Welcome to ${appName}. We are committed to protecting your privacy and ensuring that your personal data is handled securely. This Privacy Policy explains how we collect, use, and protect your information when you use our platform to connect your Meta accounts (Facebook, Instagram, and WhatsApp).`,
        tags: ['Data Protection', 'Meta Verified Integration', 'Multi-tenant Isolation'],
      },
      section1: {
        title: '1. Information We Collect',
        lead: `When you use our service to connect your Meta assets, we request the following data via Meta's API:`,
        cards: [
          {
            title: 'Account Information',
            desc: 'Name, email address, and profile details.',
            icon: UserRound,
          },
          {
            title: 'Meta App Data',
            desc: 'Page access tokens, WhatsApp Business management data, and Instagram basic display information.',
            icon: Share2,
          },
          {
            title: 'Messaging Data',
            desc: 'Required data to facilitate sending and receiving messages or campaign templates via the WhatsApp Business API on your behalf.',
            icon: MessageSquare,
          },
          {
            title: 'Device & Usage Data',
            desc: 'IP addresses, browser types, and interaction logs within our SaaS platform.',
            icon: Laptop,
          },
        ],
      },
      section2: {
        title: '2. How We Use Your Information',
        lead: 'We use the collected information exclusively to provide our services to you, specifically:',
        items: [
          'To connect and manage your Facebook Pages, Instagram Accounts, and WhatsApp Business profiles.',
          'To execute marketing campaigns and manage messages as instructed by you through our dashboard.',
          'To receive real-time webhooks from Meta regarding message delivery statuses.',
          'To provide customer support and improve our platform’s functionality.',
        ],
      },
      section3: {
        title: '3. Data Storage and Security',
        lead: 'Your data, including Meta Access Tokens, is securely stored on encrypted cloud infrastructure.',
        boxTitle: 'Enterprise-grade isolation and encryption',
        boxDesc: 'We implement strict security rules and encryption to ensure that your tokens and business data are isolated and cannot be accessed by unauthorized users or other clients on our platform.',
      },
      section4: {
        title: '4. Sharing Your Information',
        lead: 'Zero data monetization guarantee:',
        guaranteeTitle: 'We DO NOT sell, rent, or share your personal data with third parties.',
        guaranteeText: "Your data is only shared with Meta's official APIs to fulfill the service's core functionality (e.g., sending a WhatsApp message).",
      },
      section5: {
        badge: 'Meta App Review Compliance',
        title: '5. Data Deletion Instructions (Meta Compliance)',
        lead: 'You have the right to request the complete deletion of your data from our servers. Additionally, you can revoke our platform’s access to your Meta accounts at any time.',
        stepMetaTitle: 'To remove our application’s access from your Meta Account:',
        stepMeta: [
          'Go to your Facebook profile settings.',
          'Navigate to Settings & Privacy > Settings > Business Integrations.',
          `Locate ${appName} in the list and click Remove.`,
        ],
        stepSaaSTitle: 'To completely delete your data from our SaaS platform:',
        stepSaaSLead: `Please send an email to ${supportEmail} with the subject line:`,
        subjectExample: 'Data Deletion Request',
        slaText: 'Guaranteed SLA: We will permanently delete your account, tokens, and associated data from our cloud servers within 48 hours of your request.',
      },
      section6: {
        title: '6. Changes to This Privacy Policy',
        text: 'We may update this Privacy Policy from time to time. We will notify you of any significant changes by posting the new policy on this page.',
      },
      section7: {
        title: '7. Contact Us',
        lead: 'If you have any questions or concerns about this Privacy Policy, please contact us at:',
        emailLabel: 'Data Privacy & Support Email',
        websiteLabel: 'Official Website & Web Application',
      },
    };
  }, [appName, supportEmail, isRtl, lang]);

  // Handle scroll events: reading progress, active TOC spy, back-to-top visibility
  const updateScrollState = React.useCallback(() => {
    const pane = scrollPaneRef.current;
    if (!pane) return;
    const { scrollTop, scrollHeight, clientHeight } = pane;
    const maxScroll = scrollHeight - clientHeight;
    const progress = maxScroll > 0 ? (scrollTop / maxScroll) * 100 : 0;
    setScrollProgress(progress);
    setShowBackToTop(scrollTop > 260);

    // Section spy (scoped to this pane so a second policy instance never interferes)
    const paneTop = pane.getBoundingClientRect().top;
    let current = 'section-1';
    pane.querySelectorAll<HTMLElement>('section[id^="section-"]').forEach(el => {
      if (el.getBoundingClientRect().top <= paneTop + 140) current = el.id;
    });
    // At the very bottom the last visible section is the active one.
    if (maxScroll > 0 && scrollTop >= maxScroll - 2) {
      const all = pane.querySelectorAll<HTMLElement>('section[id^="section-"]');
      if (all.length) current = all[all.length - 1].id;
    }
    setActiveSection(current);
  }, []);

  useEffect(() => {
    const pane = scrollPaneRef.current;
    if (!pane) return;
    let frame = 0;
    const handleScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => { frame = 0; updateScrollState(); });
    };
    pane.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      pane.removeEventListener('scroll', handleScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [updateScrollState]);

  const scrollToSection = (id: string) => {
    let el = scrollPaneRef.current?.querySelector<HTMLElement>(`#${id}`);
    if (!el && searchQuery) {
      // Hidden by the search filter: clear it synchronously so the section exists, then scroll.
      flushSync(() => setSearchQuery(''));
      el = scrollPaneRef.current?.querySelector<HTMLElement>(`#${id}`);
    }
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setActiveSection(id);
    }
  };

  // Recompute progress / active chip when filtering changes the content height.
  useEffect(() => { updateScrollState(); }, [searchQuery, lang, updateScrollState]);

  const scrollToTop = () => {
    scrollPaneRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Clipboard API is unavailable on insecure origins / some embedded browsers: fall back safely.
  const copyText = async (text: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      /* fall through to legacy copy */
    }
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(area);
      return ok;
    } catch {
      return false;
    }
  };

  const handleCopyLink = async () => {
    const url = window.location.origin + '/privacy';
    if (await copyText(url)) {
      setCopiedLink(true);
      showToast.success(isRtl ? 'تم نسخ رابط سياسة الخصوصية إلى الحافظة' : translateText('Privacy policy link copied to clipboard'));
      setTimeout(() => setCopiedLink(false), 2000);
    } else {
      showToast.error(isRtl ? 'تعذر نسخ الرابط' : translateText('Could not copy link'));
    }
  };

  const handleCopyEmail = async () => {
    if (await copyText(supportEmail)) {
      setCopiedEmail(true);
      showToast.success(isRtl ? `تم نسخ ${supportEmail}` : `${translateText('Copied')} ${supportEmail}`);
      setTimeout(() => setCopiedEmail(false), 2000);
    } else {
      showToast.error(isRtl ? 'تعذر نسخ البريد الإلكتروني' : translateText('Could not copy email'));
    }
  };

  const handlePrint = () => {
    // Print styles (privacy-policy.css) isolate the full, un-clipped policy from the app shell.
    window.print();
  };

  // Filter content if search query is provided
  const query = searchQuery.trim().toLowerCase();
  const matches = (text: string) => !query || text.toLowerCase().includes(query);
  const section5Matches = matches(content.section5.title) || matches(content.section5.lead) || matches(content.section5.stepMetaTitle)
    || content.section5.stepMeta.some(matches) || matches(content.section5.stepSaaSTitle) || matches(content.section5.stepSaaSLead)
    || matches(content.section5.subjectExample) || matches(content.section5.slaText);
  const anyMatch = !query
    || matches(content.welcome.heading) || matches(content.welcome.text)
    || matches(content.section1.title) || matches(content.section1.lead) || content.section1.cards.some(c => matches(c.title) || matches(c.desc))
    || matches(content.section2.title) || matches(content.section2.lead) || content.section2.items.some(matches)
    || matches(content.section3.title) || matches(content.section3.lead) || matches(content.section3.boxDesc)
    || matches(content.section4.title) || matches(content.section4.guaranteeTitle) || matches(content.section4.guaranteeText)
    || section5Matches
    || matches(content.section6.title) || matches(content.section6.text)
    || matches(content.section7.title) || matches(content.section7.lead) || matches(supportEmail);

  const mailtoUrl = `mailto:${supportEmail}?subject=${encodeURIComponent('Data Deletion Request')}&body=${encodeURIComponent(
    `Hello ${appName} Privacy Team,\n\nI am requesting the permanent deletion of my account, authentication tokens, and all associated personal data from ${appName} systems in accordance with your Privacy Policy.\n\nAccount Email: \nReason (Optional): \n\nThank you.`
  )}`;

  return (
    <div className={`st-privacy-container ${mode === 'standalone' ? 'is-standalone-view' : ''}`} dir={isRtl ? 'rtl' : 'ltr'}>
      {/* Container Header */}
      <header className="st-privacy-header">
        <div className="st-privacy-header-top">
          <div className="st-privacy-title-area">
            <div className="st-privacy-icon-box" aria-hidden="true">
              <ShieldCheck size={26} strokeWidth={2} />
            </div>
            <div className="st-privacy-title-group">
              <h1>
                <span>{localizeNode(content.title)}</span>
                <span className="st-privacy-meta-badge">
                  <CheckCircle2 size={12} />
                  {localizeNode(content.badgeCompliance)}
                </span>
              </h1>
              <div className="st-privacy-effective-row">
                <span className="st-privacy-effective-date">
                  <Calendar size={13} />
                  <span>{localizeNode(content.effectiveDateLabel)}</span>
                  <b>{localizeNode(content.effectiveDateValue)}</b>
                </span>
                <span>•</span>
                <span>{localizeNode(content.badgeSecurity)}</span>
              </div>
            </div>
          </div>

          {/* Quick Action Toolbar */}
          <div className="st-privacy-actions">
            <motion.button 
              type="button" 
              whileHover={{ scale: 1.02, y: -1 }}
              whileTap={{ scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 400, damping: 25 }}
              className="st-privacy-btn deletion-jump"
              onClick={() => scrollToSection('section-5')}
              title={localizeNode(content.actions.requestDeletion)}
            >
              <Trash2 size={13} />
              <span>{localizeNode(content.actions.requestDeletion)}</span>
            </motion.button>

            <motion.button 
              type="button" 
              whileHover={{ scale: 1.02, y: -1 }}
              whileTap={{ scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 400, damping: 25 }}
              className="st-privacy-btn secondary"
              onClick={handleCopyLink}
              title={localizeNode(content.actions.copyLink)}
            >
              {copiedLink ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
              <span>{copiedLink ? localizeNode(content.actions.copied) : localizeNode(content.actions.copyLink)}</span>
            </motion.button>

            <motion.button 
              type="button" 
              whileHover={{ scale: 1.02, y: -1 }}
              whileTap={{ scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 400, damping: 25 }}
              className="st-privacy-btn secondary"
              onClick={handlePrint}
              title={localizeNode(content.actions.print)}
            >
              <Printer size={13} />
              <span>{localizeNode(content.actions.print)}</span>
            </motion.button>
          </div>
        </div>

        {/* Secondary Bar: Real-time search + TOC chips */}
        <div className="st-privacy-toolbar-row">
          <div className="st-privacy-search">
            <Search size={14} className="st-privacy-search-icon" aria-hidden="true" />
            <input 
              type="text" 
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder={translateText(content.searchPlaceholder)}
              aria-label={translateText("Search Privacy Policy clauses")}
            />
            <AnimatePresence>
              {searchQuery && (
                <motion.button 
                  type="button" 
                  initial={{ opacity: 0, scale: 0.7 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.7 }}
                  whileHover={{ scale: 1.15 }}
                  whileTap={{ scale: 0.9 }}
                  transition={{ duration: 0.15 }}
                  onClick={() => setSearchQuery('')}
                  className="st-privacy-search-clear"
                  aria-label={translateText("Clear search")}
                  title={translateText("Clear search")}
                >
                  <X size={12} strokeWidth={2.5} />
                </motion.button>
              )}
            </AnimatePresence>
          </div>

          <nav className="st-privacy-toc-bar" aria-label={translateText("Privacy policy table of contents")}>
            {content.toc.map(item => (
              <motion.button
                key={item.id}
                type="button"
                whileHover={{ scale: 1.03, y: -1 }}
                whileTap={{ scale: 0.96 }}
                transition={{ type: 'spring', stiffness: 400, damping: 25 }}
                className={`st-privacy-toc-chip${activeSection === item.id ? ' active' : ''}${item.highlight ? ' compliance' : ''}`}
                onClick={() => scrollToSection(item.id)}
              >
                <span>{localizeNode(item.label)}</span>
              </motion.button>
            ))}
          </nav>
        </div>
      </header>

      {/* Reading Progress Line */}
      <div className="st-privacy-progress-line" role="progressbar" aria-valuenow={Math.round(scrollProgress)} aria-valuemin={0} aria-valuemax={100}>
        <div className="st-privacy-progress-fill" style={{ width: `${scrollProgress}%` }} />
      </div>

      {/* Internal Scrollable Body (Zero-Scroll Architecture) */}
      <div ref={scrollPaneRef} className="st-privacy-scroll-pane">
        <main className="st-privacy-content">
          {!anyMatch && (
            <div className="st-privacy-empty" role="status">
              <Search size={18} aria-hidden="true" />
              <p>
                {lang === 'ar'
                  ? `لا توجد بنود مطابقة لـ "${searchQuery.trim()}".`
                  : lang === 'nl'
                    ? `Geen passende passages voor "${searchQuery.trim()}".`
                    : lang === 'de'
                      ? `Keine passenden Abschnitte für "${searchQuery.trim()}".`
                      : `No policy clauses match "${searchQuery.trim()}".`}
              </p>
              <button type="button" className="st-privacy-btn secondary" onClick={() => setSearchQuery('')}>
                <X size={12} />
                <span>{lang === 'ar' ? 'مسح البحث' : lang === 'nl' ? 'Zoekopdracht wissen' : lang === 'de' ? 'Suche löschen' : 'Clear search'}</span>
              </button>
            </div>
          )}
          {/* Welcome / Overview Card */}
          {(matches(content.welcome.heading) || matches(content.welcome.text)) && (
            <section className="st-privacy-welcome-card" id="intro">
              <h2>{localizeNode(content.welcome.heading)}</h2>
              <p>{localizeNode(content.welcome.text)}</p>
              <div className="st-privacy-welcome-tags">
                {content.welcome.tags.map(tag => (
                  <span key={tag} className="st-privacy-tag">
                    <CheckCircle2 size={11} />
                    <span>{localizeNode(tag)}</span>
                  </span>
                ))}
              </div>
            </section>
          )}

          {/* Section 1: Information We Collect */}
          {(matches(content.section1.title) || matches(content.section1.lead) || content.section1.cards.some(c => matches(c.title) || matches(c.desc))) && (
            <section className="st-privacy-section" id="section-1">
              <header className="st-privacy-section-header">
                <span className="st-privacy-num-badge">1</span>
                <h3>{localizeNode(content.section1.title)}</h3>
              </header>
              <p className="st-privacy-lead-text">{localizeNode(content.section1.lead)}</p>
              <div className="st-privacy-grid">
                {content.section1.cards.map(card => {
                  const Icon = card.icon;
                  return (
                    <article key={card.title} className="st-privacy-subcard">
                      <div className="st-privacy-subcard-icon">
                        <Icon size={17} />
                      </div>
                      <div className="st-privacy-subcard-body">
                        <h4>{localizeNode(card.title)}</h4>
                        <p>{localizeNode(card.desc)}</p>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* Section 2: How We Use Your Information */}
          {(matches(content.section2.title) || matches(content.section2.lead) || content.section2.items.some(matches)) && (
            <section className="st-privacy-section" id="section-2">
              <header className="st-privacy-section-header">
                <span className="st-privacy-num-badge">2</span>
                <h3>{localizeNode(content.section2.title)}</h3>
              </header>
              <p className="st-privacy-lead-text">{localizeNode(content.section2.lead)}</p>
              <div className="st-privacy-bullet-list">
                {content.section2.items.map((item, index) => (
                  <div key={index} className="st-privacy-bullet-item">
                    <CheckCircle2 size={16} className="st-privacy-bullet-icon" />
                    <span>{localizeNode(item)}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Section 3: Data Storage and Security */}
          {(matches(content.section3.title) || matches(content.section3.lead) || matches(content.section3.boxDesc)) && (
            <section className="st-privacy-section" id="section-3">
              <header className="st-privacy-section-header">
                <span className="st-privacy-num-badge">3</span>
                <h3>{localizeNode(content.section3.title)}</h3>
              </header>
              <p className="st-privacy-lead-text">{localizeNode(content.section3.lead)}</p>
              <div className="st-privacy-security-box">
                <div className="st-privacy-security-icon">
                  <Lock size={20} />
                </div>
                <div className="st-privacy-security-content">
                  <h4>{localizeNode(content.section3.boxTitle)}</h4>
                  <p>{localizeNode(content.section3.boxDesc)}</p>
                </div>
              </div>
            </section>
          )}

          {/* Section 4: Sharing Your Information */}
          {(matches(content.section4.title) || matches(content.section4.guaranteeTitle) || matches(content.section4.guaranteeText)) && (
            <section className="st-privacy-section" id="section-4">
              <header className="st-privacy-section-header">
                <span className="st-privacy-num-badge">4</span>
                <h3>{localizeNode(content.section4.title)}</h3>
              </header>
              <div className="st-privacy-banner-green">
                <ShieldCheck size={22} className="flex-shrink-0 text-blue-600 dark:text-blue-400" />
                <div>
                  <strong className="block text-[13px] font-bold mb-1">{localizeNode(content.section4.guaranteeTitle)}</strong>
                  <p className="text-[11px] leading-relaxed m-0 text-slate-600 dark:text-slate-300">{localizeNode(content.section4.guaranteeText)}</p>
                </div>
              </div>
            </section>
          )}

          {/* Section 5: Data Deletion Instructions (Meta Compliance - Highlighted Card) */}
          {section5Matches && (
            <section className="st-privacy-section compliance-highlight" id="section-5">
              <span className="st-compliance-badge-top">
                <ShieldCheck size={12} />
                <span>{localizeNode(content.section5.badge)}</span>
              </span>

              <header className="st-privacy-section-header">
                <span className="st-privacy-num-badge" style={{ background: '#7C3AED', color: '#fff' }}>5</span>
                <h3>{localizeNode(content.section5.title)}</h3>
              </header>

              <p className="st-privacy-lead-text">{localizeNode(content.section5.lead)}</p>

              <div className="st-deletion-columns">
                {/* Part A: Remove access from Facebook Profile */}
                <div className="st-deletion-card">
                  <div>
                    <div className="st-deletion-card-header">
                      <div className="st-deletion-icon meta">
                        <Share2 size={16} />
                      </div>
                      <h4>{localizeNode(content.section5.stepMetaTitle)}</h4>
                    </div>

                    <ol className="st-deletion-steps mt-3">
                      {content.section5.stepMeta.map((step, idx) => (
                        <li key={idx}>
                          <span className="st-step-circle">{idx + 1}</span>
                          <span>{localizeNode(step)}</span>
                        </li>
                      ))}
                    </ol>
                  </div>

                  <a 
                    href="https://www.facebook.com/settings?tab=business_tools" 
                    target="_blank" 
                    rel="noopener noreferrer"
                    className="st-privacy-btn secondary mt-2 text-center flex items-center justify-center gap-1.5"
                  >
                    <span>{localizeNode(content.actions.openMetaSettings)}</span>
                    <ExternalLink size={12} />
                  </a>
                </div>

                {/* Part B: Completely delete data from SaaS Platform */}
                <div className="st-deletion-card">
                  <div>
                    <div className="st-deletion-card-header">
                      <div className="st-deletion-icon platform">
                        <Trash2 size={16} />
                      </div>
                      <h4>{localizeNode(content.section5.stepSaaSTitle)}</h4>
                    </div>

                    <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300 mt-3 mb-2">
                      {localizeNode(content.section5.stepSaaSLead)}{' '}
                      <button 
                        type="button" 
                        onClick={handleCopyEmail}
                        className="inline-flex items-center gap-1 font-semibold text-purple-600 dark:text-purple-400 hover:underline cursor-pointer"
                        title={translateText("Copy email")}
                      >
                        {supportEmail}
                        <Copy size={11} />
                      </button>
                    </p>

                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 mb-3 text-[11px]">
                      <span className="text-slate-400 dark:text-slate-500 block text-[10px] uppercase font-bold tracking-wider mb-1">
                        {translateText("Email Subject:")}
                      </span>
                      <code className="text-purple-700 dark:text-purple-300 font-mono font-medium">
                        "{content.section5.subjectExample}"
                      </code>
                    </div>

                    <div className="st-deletion-sla-badge">
                      <CheckCircle2 size={12} />
                      <span>{localizeNode(content.section5.slaText)}</span>
                    </div>
                  </div>

                  <div className="flex gap-2 mt-2">
                    <a 
                      href={mailtoUrl}
                      className="st-privacy-btn primary flex-1 text-center flex items-center justify-center gap-1.5"
                    >
                      <Mail size={12} />
                      <span>{localizeNode(content.actions.sendEmail)}</span>
                    </a>
                    <button 
                      type="button" 
                      onClick={handleCopyEmail}
                      className="st-privacy-btn secondary"
                      title={localizeNode(content.actions.copyEmail)}
                    >
                      {copiedEmail ? <Check size={12} className="text-emerald-500" /> : <Copy size={12} />}
                    </button>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Section 6: Changes to This Privacy Policy */}
          {(matches(content.section6.title) || matches(content.section6.text)) && (
            <section className="st-privacy-section" id="section-6">
              <header className="st-privacy-section-header">
                <span className="st-privacy-num-badge">6</span>
                <h3>{localizeNode(content.section6.title)}</h3>
              </header>
              <p className="st-privacy-lead-text mb-0">{localizeNode(content.section6.text)}</p>
            </section>
          )}

          {/* Section 7: Contact Us */}
          {(matches(content.section7.title) || matches(content.section7.lead) || matches(supportEmail)) && (
            <section className="st-privacy-section" id="section-7">
              <header className="st-privacy-section-header">
                <span className="st-privacy-num-badge">7</span>
                <h3>{localizeNode(content.section7.title)}</h3>
              </header>
              <p className="st-privacy-lead-text">{localizeNode(content.section7.lead)}</p>

              <div className="st-contact-grid">
                <a href={`mailto:${supportEmail}`} className="st-contact-card">
                  <div className="st-contact-card-icon">
                    <Mail size={18} />
                  </div>
                  <div className="st-contact-card-info">
                    <b>{localizeNode(content.section7.emailLabel)}</b>
                    <span>{supportEmail}</span>
                  </div>
                </a>

                <a 
                  href={appUrl || fallbackWebUrl} 
                  target="_blank" 
                  rel="noopener noreferrer" 
                  className="st-contact-card"
                >
                  <div className="st-contact-card-icon">
                    <Globe size={18} />
                  </div>
                  <div className="st-contact-card-info">
                    <b>{localizeNode(content.section7.websiteLabel)}</b>
                    <span>{appUrl}</span>
                  </div>
                </a>
              </div>
            </section>
          )}
        </main>
      </div>

      {/* Floating Back to Top Button */}
      <AnimatePresence>
        {showBackToTop && (
          <motion.button
            type="button"
            className="st-privacy-back-to-top"
            onClick={scrollToTop}
            initial={{ opacity: 0, scale: 0.6, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.6, y: 16 }}
            whileHover={{ scale: 1.1, y: -2 }}
            whileTap={{ scale: 0.92 }}
            transition={{ type: 'spring', stiffness: 350, damping: 22 }}
            aria-label={translateText(content.actions.backToTop)}
            title={localizeNode(content.actions.backToTop)}
          >
            <ChevronUp size={18} />
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}
