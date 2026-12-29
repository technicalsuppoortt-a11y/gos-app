/**
 * What the platform is, in the platform's own words: the knowledge file of the AI Sales Agent's assistant.
 * Written from the app itself and from its public pages (landing page, prices, refund policy). Change a fact here when it changes there.
 *
 * {P} is the platform's name. A row with `own` is about the company UpKlick itself (its price, its white-label plan, its address), so it
 * is never used for a partner that sells the platform under its own brand. Keep each text under 700 letters: the assistant hears it whole.
 * Prices of published plans are not written here. The server adds them as they are at that moment.
 */
export const PLATFORM_KNOWLEDGE = [
  {
    id: 'what', title: { en: 'What the platform is', ar: 'ما هي المنصة' },
    en: '{P} is one online system to run and grow a business with AI. It brings together everything a business normally needs many separate tools for: an inbox for customer messages, an AI that answers and follows up, customers and deals, websites and sales funnels, bookings, products and payments, marketing, reports, and live video sales calls. It works in the browser on a computer, a tablet and a phone. Nothing is installed or shipped: an account works online as soon as it is active.',
    ar: '{P} نظام واحد على الإنترنت لإدارة نشاطك وتنميته بالذكاء الاصطناعي. يجمع ما يحتاج عادةً إلى أدوات كثيرة منفصلة: صندوق رسائل العملاء، وذكاء اصطناعي يرد ويتابع، والعملاء والصفقات، والمواقع ومسارات البيع، والحجوزات، والمنتجات والمدفوعات، والتسويق، والتقارير، ومكالمات بيع مباشرة بالفيديو. يعمل من المتصفح على الكمبيوتر والتابلت والموبايل. لا يوجد تثبيت ولا شحن: الحساب يعمل على الإنترنت بمجرد تفعيله.',
  },
  {
    id: 'who', title: { en: 'Who it is for', ar: 'لمن هذه المنصة' },
    en: 'It is made for coaches and consultants, service businesses, marketing agencies, online stores, local businesses, clinics, schools and course creators, and real estate companies. It helps most when a business already gets questions from customers but loses some of them because replies are slow, nobody follows up, or messages are spread over WhatsApp, Instagram and spreadsheets.',
    ar: 'مناسبة للمدربين والمستشارين، والأنشطة الخدمية، ووكالات التسويق، والمتاجر الإلكترونية، والأنشطة المحلية، والعيادات، والمدارس وصناع الدورات، وشركات العقارات. تفيد أكثر عندما تصلك أسئلة من العملاء وتخسر بعضهم لأن الرد متأخر، أو لا أحد يتابع، أو لأن الرسائل موزعة بين واتساب وإنستجرام وجداول.',
  },
  {
    id: 'tools', title: { en: 'All tools, services and features in one list', ar: 'كل الأدوات والخدمات والمميزات في قائمة واحدة' },
    en: 'The tools are: Ask {P} (an AI assistant for the owner), Inbox, CRM & Leads, Contacts, Automation, AI Follow-Up, AI Sales Agent (live video sales calls), Funnels, Websites & Forms, Booking & Calendar, Products & Payments with a customer portal, Marketing (posts and Meta ads), Analytics, Media Storage, own domains, and team access with roles. They share the same customers, so a message, a booking and a payment of one person are seen together.',
    ar: 'الأدوات هي: Ask {P} (مساعد ذكي لصاحب النشاط)، وصندوق الوارد، وإدارة العملاء والصفقات CRM، وجهات الاتصال، والأتمتة، والمتابعة الذكية، ووكيل المبيعات الذكي (مكالمات بيع مباشرة بالفيديو)، ومسارات البيع والمواقع والنماذج، والحجز والتقويم، والمنتجات والمدفوعات مع بوابة للعملاء، والتسويق (المنشورات وإعلانات ميتا)، والتحليلات، ومكتبة الوسائط، والنطاقات الخاصة، وصلاحيات الفريق. كلها تشترك في نفس العملاء، فتظهر رسالة الشخص وحجزه ودفعه معًا.',
  },
  {
    id: 'ask', title: { en: 'Ask, the AI assistant for the owner (AI Copilot)', ar: 'المساعد الذكي لصاحب النشاط Ask (AI Copilot)' },
    en: 'Ask {P} is a chat with an AI that knows the data of the account. You can ask it about leads, sales and bookings, let it search the web or do deeper research, send it a voice note, a picture or a document, and let it write a first version of a website, a funnel, a form, a booking page, a product or a message. What it makes stays a draft until you check and confirm it. It uses AI credits, and the number depends on the action.',
    ar: 'Ask {P} محادثة مع ذكاء اصطناعي يعرف بيانات حسابك. اسأله عن العملاء والمبيعات والحجوزات، أو اطلب منه البحث على الإنترنت أو بحثًا أعمق، أو أرسل له رسالة صوتية أو صورة أو ملفًا، ودعه يكتب نسخة أولى من موقع أو مسار بيع أو نموذج أو صفحة حجز أو منتج أو رسالة. ما ينشئه يبقى مسودة حتى تراجعه وتؤكده. يستخدم رصيد الذكاء الاصطناعي، ويختلف العدد حسب العملية.',
  },
  {
    id: 'follow-up', title: { en: 'AI Follow-Up: the AI employee that answers customers', ar: 'المتابعة الذكية: موظف ذكي يرد على العملاء' },
    en: 'AI Follow-Up answers customers who write to the business, at any hour. It answers from the business\'s own information, asks questions to see who is serious, offers a booking and follows up when somebody goes quiet. You choose its name, photo, tone, language and working hours, and give it instructions. You can test it in a playground before it goes live, and teach it in the chat by writing "Remember: ...". It does not replace the team: a person can take over any conversation with one press.',
    ar: 'المتابعة الذكية ترد على العملاء الذين يراسلون النشاط في أي وقت. تجيب من معلومات النشاط نفسه، وتسأل لتعرف الجاد، وتعرض الحجز، وتتابع من توقف عن الرد. تختار اسمها وصورتها وأسلوبها ولغتها وساعات عملها وتعطيها التعليمات. يمكنك تجربتها قبل التشغيل، وتعليمها داخل المحادثة بكتابة "تذكر: ...". لا تستبدل الفريق: يستطيع أي شخص استلام أي محادثة بضغطة واحدة.',
  },
  {
    id: 'knowledge', title: { en: 'Knowledge Base: teaching the AI about your business', ar: 'قاعدة المعرفة: تعليم الذكاء الاصطناعي عن نشاطك' },
    en: 'The AI answers from the Knowledge Base, so it does not guess. You add written text, questions with answers, a voice note, the address of a web page, or files: PDF, Word, PowerPoint, CSV, TXT and JSON, up to 20 MB each. Services, prices, policies and common questions work best. When nothing in it answers a question, the AI says so or passes the chat to the team. Adding a source uses a few AI credits.',
    ar: 'الذكاء الاصطناعي يجيب من قاعدة المعرفة فلا يخمّن. تضيف نصًا مكتوبًا، أو أسئلة وإجابات، أو رسالة صوتية، أو رابط صفحة ويب، أو ملفات PDF وWord وPowerPoint وCSV وTXT وJSON حتى 20 ميجابايت للملف. أفضل ما تضيفه: الخدمات والأسعار والسياسات والأسئلة المتكررة. عندما لا يجد إجابة يقول ذلك أو يحوّل المحادثة للفريق. إضافة مصدر تستخدم قليلًا من رصيد الذكاء الاصطناعي.',
  },
  {
    id: 'inbox', title: { en: 'Inbox: all messages in one place', ar: 'صندوق الوارد: كل الرسائل في مكان واحد' },
    en: 'The Inbox shows the messages from WhatsApp, Instagram and Facebook Messenger in one screen. The AI can answer, and the team can pause it for one conversation or for all of them, answer themselves, and give the conversation back to the AI. You can send pictures, files, voice messages and buttons, add notes, and see the customer\'s record next to the chat. Meta\'s rule applies: outside the time window after a customer\'s last message, WhatsApp only allows approved templates.',
    ar: 'صندوق الوارد يعرض رسائل واتساب وإنستجرام وفيسبوك ماسنجر في شاشة واحدة. يمكن للذكاء الاصطناعي أن يرد، ويمكن للفريق إيقافه لمحادثة واحدة أو لكل المحادثات والرد بنفسه ثم إعادتها له. ترسل صورًا وملفات ورسائل صوتية وأزرارًا، وتضيف ملاحظات، وترى بيانات العميل بجانب المحادثة. قاعدة ميتا تسري: بعد انتهاء المهلة من آخر رسالة للعميل يسمح واتساب بالقوالب المعتمدة فقط.',
  },
  {
    id: 'channels', title: { en: 'Connecting WhatsApp, Instagram and Messenger', ar: 'ربط واتساب وإنستجرام وماسنجر' },
    en: 'You connect the channels in Settings, Integrations, by signing in with your own Facebook account and choosing the Page, the Instagram professional account or the WhatsApp Business number. You need to be an administrator of them. No programmer and no own developer account at Meta is needed. The business follows Meta\'s rules for messages. Gmail is not connected yet: that is coming soon.',
    ar: 'تربط القنوات من الإعدادات ثم التكاملات، بتسجيل الدخول بحساب فيسبوك الخاص بك واختيار الصفحة أو حساب إنستجرام الاحترافي أو رقم واتساب للأعمال. يجب أن تكون مسؤولًا عنها. لا تحتاج إلى مبرمج ولا إلى حساب مطور عند ميتا. يلتزم النشاط بقواعد ميتا للرسائل. ربط Gmail غير متاح بعد وسيأتي قريبًا.',
  },
  {
    id: 'crm', title: { en: 'CRM & Leads: customers, deals and tasks', ar: 'إدارة العملاء CRM: العملاء والصفقات والمهام' },
    en: 'The CRM shows every possible customer as a card on a board with stages, from new to won. There are ready boards for different kinds of business, and you can make your own stages. Each customer has a page with messages, notes, tasks, bookings, orders and calls. New people come in by themselves from the Inbox, forms, bookings, ads and live sales calls. You can also import a list, search, and choose people for a WhatsApp campaign.',
    ar: 'يعرض CRM كل عميل محتمل كبطاقة على لوحة بمراحل من جديد إلى تم البيع. توجد لوحات جاهزة لأنواع مختلفة من الأنشطة، ويمكنك إنشاء مراحلك. لكل عميل صفحة فيها رسائله وملاحظاته ومهامه وحجوزاته وطلباته ومكالماته. يدخل العملاء الجدد تلقائيًا من صندوق الوارد والنماذج والحجوزات والإعلانات ومكالمات البيع المباشرة. يمكنك أيضًا استيراد قائمة والبحث واختيار أشخاص لحملة واتساب.',
  },
  {
    id: 'sales-team', title: { en: 'Sales team: shifts and sharing out new customers', ar: 'فريق المبيعات: الورديات وتوزيع العملاء الجدد' },
    en: 'In Settings, Sales Team, you add salespeople, set the days and hours of each one, and choose what share of the new customers each person gets. New leads and taken-over chats go by themselves to somebody who is on shift. When nobody is on shift they go to the owner. You see for each person the leads, the open conversations and the sales that came from them.',
    ar: 'من الإعدادات ثم فريق المبيعات تضيف مندوبي البيع، وتحدد أيام وساعات كل واحد، ونسبة العملاء الجدد التي يحصل عليها. يذهب العملاء الجدد والمحادثات المحوّلة تلقائيًا إلى شخص في ورديته. إذا لم يوجد أحد تذهب إلى صاحب الحساب. ترى لكل شخص عملاءه ومحادثاته المفتوحة والمبيعات التي جاءت منه.',
  },
  {
    id: 'automation', title: { en: 'Automation: message flows without programming', ar: 'الأتمتة: ردود تلقائية بدون برمجة' },
    en: 'With Automation you draw a conversation as steps on a canvas. A flow starts from a keyword, a comment, a new message or a change in a contact. It can send texts, buttons and files, ask questions and save the answers, add tags, wait, split by a condition, tell the team, call another system by webhook, and hand the chat to the AI. There are ready templates, the AI can write a first flow, and you can test it before you publish it.',
    ar: 'في الأتمتة ترسم المحادثة كخطوات على لوحة. يبدأ المسار بكلمة أو تعليق أو رسالة جديدة أو تغيير في بيانات جهة اتصال. يمكنه إرسال نصوص وأزرار وملفات، وطرح أسئلة وحفظ الإجابات، وإضافة وسوم، والانتظار، والتفرع حسب شرط، وتنبيه الفريق، والاتصال بنظام آخر عبر webhook، وتسليم المحادثة للذكاء الاصطناعي. توجد قوالب جاهزة، ويمكن للذكاء الاصطناعي كتابة مسار أول، وتجربه قبل النشر.',
  },
  {
    id: 'campaigns', title: { en: 'WhatsApp campaigns to many people', ar: 'حملات واتساب لعدد كبير من الأشخاص' },
    en: 'A WhatsApp campaign sends an approved template to many contacts at once, now or at a time you choose. You choose people from the CRM or upload a file with names and numbers. Afterwards you see how many messages were sent, delivered, read and answered, and you can send again to the ones that failed. You need a connected WhatsApp Business number, and Meta approves each template first. Meta\'s fee for each message is paid from the Communication Wallet.',
    ar: 'ترسل حملة واتساب قالبًا معتمدًا إلى جهات اتصال كثيرة مرة واحدة، الآن أو في وقت تختاره. تختار الأشخاص من CRM أو ترفع ملفًا بالأسماء والأرقام. بعدها ترى كم رسالة أُرسلت ووصلت وقُرئت ورُدّ عليها، ويمكنك إعادة الإرسال لمن فشل. تحتاج إلى رقم واتساب للأعمال مربوط، وتعتمد ميتا كل قالب أولًا. رسوم ميتا لكل رسالة تُدفع من محفظة الاتصالات.',
  },
  {
    id: 'sales-agent', title: { en: 'AI Sales Agent: live video sales calls', ar: 'وكيل المبيعات الذكي: مكالمات بيع مباشرة بالفيديو' },
    en: 'The AI Sales Agent puts a button on your website, funnel or link. A visitor presses it and talks to your sales team by video or only by voice, in seconds, without an app or an account. When nobody is free, an AI assistant can answer by voice, day and night. It says that it is an AI, answers questions, shows offers and calls a person when one is needed. Visitor and salesperson both choose camera and microphone on or off. The call we are in now works this way.',
    ar: 'وكيل المبيعات الذكي يضع زرًا في موقعك أو مسار البيع أو رابط. يضغط الزائر ويتحدث مع فريق المبيعات بالفيديو أو بالصوت فقط خلال ثوانٍ، بدون تطبيق أو حساب. عندما لا يوجد أحد متاح يرد مساعد ذكي بالصوت ليلًا ونهارًا. يقول إنه ذكاء اصطناعي، ويجيب، ويعرض العروض، ويطلب شخصًا عند الحاجة. يختار الزائر والمندوب تشغيل الكاميرا والميكروفون أو إيقافهما. المكالمة التي نجريها الآن تعمل بهذه الطريقة.',
  },
  {
    id: 'sales-agent-call', title: { en: 'AI Sales Agent: what happens during a sales call', ar: 'وكيل المبيعات الذكي: ماذا يحدث أثناء مكالمة البيع' },
    en: 'During a call the salesperson can share the screen, show pictures, PDFs, videos and offers from a Sales folder, send a pay button or a calendar, chat with translation, use a sales script and ready answers, and ask a colleague or manager to join. After the call the result goes to the CRM and a follow-up email can be sent. Calls can be recorded when the account turns it on: only the sound, or sound and video. Visitors always see that a call is recorded, and the account chooses whether they are asked first or read it before they start. The recording can also be written out as text. A manager sees results per person and page.',
    ar: 'أثناء المكالمة يستطيع المندوب مشاركة الشاشة، وعرض صور وملفات PDF وفيديوهات وعروض من مجلد المبيعات، وإرسال زر دفع أو تقويم، والدردشة مع الترجمة، واستخدام نص المبيعات والإجابات الجاهزة، وطلب انضمام زميل أو مدير. بعد المكالمة تُحفظ النتيجة في CRM ويمكن إرسال بريد متابعة. يمكن تسجيل المكالمات إذا فعّل الحساب ذلك: الصوت فقط أو الصوت والفيديو. يرى الزائر دائمًا أن المكالمة تُسجَّل، ويختار الحساب هل يُسأل أولًا أم يقرأ ذلك قبل البدء. ويمكن أيضًا تحويل التسجيل إلى نص. يرى المدير النتائج لكل شخص وصفحة.',
  },
  {
    id: 'websites', title: { en: 'Websites, landing pages and sales funnels', ar: 'المواقع وصفحات الهبوط ومسارات البيع' },
    en: 'You build websites, landing pages and funnels by moving parts with the mouse, without programming. You start from a ready template, from an empty page, or from a description that the AI turns into a first version. A funnel leads a visitor step by step, for example from a page to a form to a booking or a payment. You can compare two versions of a page (A/B test), add your own code, connect your own domain, and see visitors and results for each step.',
    ar: 'تبني المواقع وصفحات الهبوط ومسارات البيع بالسحب والإفلات بدون برمجة. تبدأ من قالب جاهز أو صفحة فارغة أو وصف يحوّله الذكاء الاصطناعي إلى نسخة أولى. يقود مسار البيع الزائر خطوة بخطوة، مثلًا من صفحة إلى نموذج إلى حجز أو دفع. يمكنك مقارنة نسختين من الصفحة (اختبار A/B)، وإضافة كود خاص، وربط نطاقك، ورؤية الزوار والنتائج لكل خطوة.',
  },
  {
    id: 'forms', title: { en: 'Forms that collect customer details', ar: 'النماذج التي تجمع بيانات العملاء' },
    en: 'Forms collect names, phone numbers, emails and answers. You choose the fields and the look, start from a template or let the AI suggest a form, and put it in a page or share it as a link. Every answer becomes a lead in the CRM. After a form, a visitor can be offered to talk to the sales team right away, when that is switched on.',
    ar: 'تجمع النماذج الأسماء وأرقام الهواتف والبريد والإجابات. تختار الحقول والشكل، وتبدأ من قالب أو تطلب من الذكاء الاصطناعي اقتراح نموذج، وتضعه في صفحة أو تشاركه كرابط. تصبح كل إجابة عميلًا محتملًا في CRM. بعد النموذج يمكن أن يُعرض على الزائر التحدث مع فريق المبيعات فورًا عند تفعيل ذلك.',
  },
  {
    id: 'booking', title: { en: 'Booking & Calendar: customers choose their own time', ar: 'الحجز والتقويم: العميل يختار موعده بنفسه' },
    en: 'You make a booking page with a link, choose the days, hours, length, breaks and the most bookings per day, and customers choose a free time in their own time zone. You can ask questions before the booking so that only suitable people get through, send reminders, let several team members share the bookings, and put the calendar inside a website or funnel. Bookings show up in the CRM. The connection with Google Calendar is not open yet: that is coming soon.',
    ar: 'تنشئ صفحة حجز لها رابط، وتحدد الأيام والساعات والمدة والاستراحات وأقصى عدد يومي، ويختار العميل وقتًا متاحًا بتوقيته. يمكنك طرح أسئلة قبل الحجز ليمر المناسب فقط، وإرسال تذكيرات، وتوزيع الحجوزات على عدة أعضاء، ووضع التقويم داخل موقع أو مسار بيع. تظهر الحجوزات في CRM. الربط مع تقويم جوجل غير متاح بعد وسيأتي قريبًا.',
  },
  {
    id: 'products', title: { en: 'Products: downloads, courses, services and memberships', ar: 'المنتجات: ملفات ودورات وخدمات وعضويات' },
    en: 'You can sell digital files, online courses with modules and lessons, services such as a consultation with a booked time, and memberships. Each product gets its own sales page and checkout. You choose one payment, a payment plan or a subscription, add a trial, a compare price, an extra offer, reviews and discount codes. Course lessons can open little by little over time. There are ready templates to start from.',
    ar: 'يمكنك بيع ملفات رقمية، ودورات أونلاين بوحدات ودروس، وخدمات مثل استشارة بموعد، وعضويات. لكل منتج صفحة بيع وصفحة دفع. تختار دفعة واحدة أو أقساطًا أو اشتراكًا، وتضيف فترة تجربة وسعرًا للمقارنة وعرضًا إضافيًا وتقييمات وأكواد خصم. يمكن فتح دروس الدورة تدريجيًا مع الوقت. توجد قوالب جاهزة للبدء.',
  },
  {
    id: 'portal', title: { en: 'Customer portal: where buyers find what they bought', ar: 'بوابة العملاء: مكان مشتريات العميل' },
    en: 'Customers who buy get their own page, the customer portal. There they find their courses, files and services, continue a lesson where they stopped, and see their orders. The business sees its students, their progress and their access, and can give or take back access by hand.',
    ar: 'يحصل من يشتري على صفحة خاصة به هي بوابة العملاء. يجد فيها دوراته وملفاته وخدماته، ويكمل الدرس من حيث توقف، ويرى طلباته. ويرى صاحب النشاط الطلاب وتقدمهم وصلاحياتهم، ويمكنه منح الوصول أو سحبه يدويًا.',
  },
  {
    id: 'payments', title: { en: 'How your own customers can pay you', ar: 'كيف يدفع لك عملاؤك' },
    en: 'You connect your own payment account, so your customers\' money goes to you. Cards work through Stripe and through Paymob, and Paymob also takes mobile wallets in Egypt and the Middle East. By hand, with a receipt that you check, customers can pay with Vodafone Cash, InstaPay, Etisalat Cash, Orange Cash, STC Pay or a bank transfer. Paddle, Fawry and Kashier are not open yet: they are coming soon.',
    ar: 'تربط حساب الدفع الخاص بك فتصل أموال عملائك إليك. تعمل البطاقات من خلال Stripe ومن خلال Paymob، ويقبل Paymob أيضًا المحافظ الإلكترونية في مصر والشرق الأوسط. ويمكن للعميل الدفع يدويًا مع إيصال تراجعه: فودافون كاش، إنستاباي، اتصالات كاش، أورنج كاش، STC Pay أو تحويل بنكي. Paddle وفوري وKashier غير متاحة بعد وستأتي قريبًا.',
  },
  {
    id: 'posts', title: { en: 'Marketing: planning posts for social media', ar: 'التسويق: جدولة منشورات السوشيال ميديا' },
    en: 'In Marketing you write posts, plan them in a calendar and publish them on Facebook and Instagram. You can let the AI help with the text, answer comments in one place, and see how posts did. TikTok, LinkedIn, YouTube and Pinterest are coming soon.',
    ar: 'في التسويق تكتب المنشورات وتجدولها في تقويم وتنشرها على فيسبوك وإنستجرام. يمكن للذكاء الاصطناعي مساعدتك في النص، وترد على التعليقات من مكان واحد، وترى أداء المنشورات. TikTok وLinkedIn وYouTube وPinterest ستأتي قريبًا.',
  },
  {
    id: 'ads', title: { en: 'Marketing: Facebook and Instagram ads with AI', ar: 'التسويق: إعلانات فيسبوك وإنستجرام بالذكاء الاصطناعي' },
    en: 'You connect your Meta ad account, see all campaigns, make new ones, and see which ads bring real customers in the CRM. A marketing AI checks the account every day and gives advice. You choose how free it is: advice only, asking you first, or acting by itself inside the spending limits you set, and you can stop it at any moment. You pay for the ads directly to Meta. Google Ads and TikTok Ads are coming soon.',
    ar: 'تربط حسابك الإعلاني في ميتا، وترى كل الحملات، وتنشئ حملات جديدة، وتعرف أي إعلان يجلب عملاء حقيقيين في CRM. يراجع ذكاء اصطناعي تسويقي الحساب كل يوم ويقدم توصيات. تختار مدى حريته: توصيات فقط، أو يسألك أولًا، أو يتصرف وحده داخل حدود الإنفاق التي تضعها، ويمكنك إيقافه في أي لحظة. تدفع ثمن الإعلانات لميتا مباشرة. إعلانات جوجل وTikTok ستأتي قريبًا.',
  },
  {
    id: 'analytics', title: { en: 'Analytics and reports', ar: 'التحليلات والتقارير' },
    en: 'Analytics shows visitors, new leads, conversations, reply times, bookings, sales and revenue for any period, and a live view of who is on your pages now. Ready reports cover a monthly summary, funnels, where leads come from, bookings, product sales, returning customers, conversation quality, and revenue and tax. Reports can be saved as PDF. You can also add a Meta Pixel and Google Analytics to your pages.',
    ar: 'تعرض التحليلات الزوار والعملاء الجدد والمحادثات وأوقات الرد والحجوزات والمبيعات والإيرادات لأي فترة، وعرضًا مباشرًا لمن في صفحاتك الآن. تشمل التقارير الجاهزة ملخصًا شهريًا، ومسارات البيع، ومصادر العملاء، والحجوزات، ومبيعات المنتجات، والعملاء العائدين، وجودة المحادثات، والإيرادات والضرائب. يمكن حفظ التقارير PDF. ويمكنك إضافة Meta Pixel وGoogle Analytics إلى صفحاتك.',
  },
  {
    id: 'media', title: { en: 'Media Storage: pictures, videos and files', ar: 'مكتبة الوسائط: الصور والفيديوهات والملفات' },
    en: 'Media Storage keeps your pictures, videos, sound and documents in one library. You upload a file once and use it in websites, funnels, forms, products, booking pages and the Sales folder. You can search and put tags on files.',
    ar: 'تحفظ مكتبة الوسائط صورك وفيديوهاتك وملفاتك الصوتية ومستنداتك في مكان واحد. ترفع الملف مرة واحدة وتستخدمه في المواقع ومسارات البيع والنماذج والمنتجات وصفحات الحجز ومجلد المبيعات. يمكنك البحث ووضع وسوم للملفات.',
  },
  {
    id: 'domains', title: { en: 'Your own web address (domain)', ar: 'عنوان الموقع الخاص بك (النطاق)' },
    en: 'Pages work at once on an address of the platform. You can connect a domain that you own already, or register a new one in the platform. The security certificate (https) is set up by itself and costs nothing extra. Changes at a domain company can take some hours before they work everywhere. A registered domain cannot be given back.',
    ar: 'تعمل الصفحات فورًا على عنوان من المنصة. يمكنك ربط نطاق تملكه بالفعل أو تسجيل نطاق جديد من داخل المنصة. تُجهَّز شهادة الأمان (https) تلقائيًا بدون تكلفة إضافية. قد تحتاج التغييرات لدى شركة النطاق إلى بضع ساعات حتى تعمل في كل مكان. لا يمكن إرجاع نطاق تم تسجيله.',
  },
  {
    id: 'team', title: { en: 'Team members and what each may see', ar: 'أعضاء الفريق وصلاحيات كل عضو' },
    en: 'You invite team members by email and give each a role and access to only the tools they need, for example a salesperson who sees calls and the CRM but not the payments. Access can be changed or taken away at any time. How many team members are included depends on the plan, and extra seats can be added when the plan offers them.',
    ar: 'تدعو أعضاء الفريق بالبريد الإلكتروني وتعطي كل واحد دورًا ووصولًا إلى الأدوات التي يحتاجها فقط، مثل مندوب يرى المكالمات وCRM ولا يرى المدفوعات. يمكن تغيير الصلاحيات أو سحبها في أي وقت. عدد الأعضاء المشمول يعتمد على الباقة، ويمكن إضافة مقاعد إذا كانت الباقة تتيح ذلك.',
  },
  {
    id: 'language', title: { en: 'Languages, phone and appearance', ar: 'اللغات والموبايل والشكل' },
    en: 'The platform itself is in Arabic, English, Dutch and German, with a light and a dark look, and the text runs from right to left in Arabic. The AI answers customers in Arabic and English and can follow the language the customer writes in. There is no app store download: on a phone you open it in the browser and add it to the home screen, and then it opens like an app.',
    ar: 'المنصة نفسها بالعربية والإنجليزية والهولندية والألمانية، بمظهر فاتح وداكن، والنص من اليمين إلى اليسار في العربية. يرد الذكاء الاصطناعي على العملاء بالعربية والإنجليزية ويمكنه اتباع لغة العميل. لا يوجد تحميل من متجر التطبيقات: تفتحها على الموبايل من المتصفح وتضيفها إلى الشاشة الرئيسية فتعمل مثل التطبيق.',
  },
  {
    id: 'credits', title: { en: 'AI credits: what they are and what uses them', ar: 'رصيد الذكاء الاصطناعي: ما هو وفيم يُستخدم' },
    en: 'A plan comes with AI credits. Each AI action takes some of them, for example a chat question a few and a whole website more. The number for each action is shown in the account. When the credits run out, the AI actions stop until the next period or until you buy more. Everything that is not AI keeps working. You do not need your own key or contract with an AI company.',
    ar: 'تأتي الباقة برصيد للذكاء الاصطناعي. تستهلك كل عملية جزءًا منه، مثلًا سؤال في المحادثة يستهلك القليل وإنشاء موقع كامل يستهلك أكثر. يظهر عدد كل عملية في الحساب. عند انتهاء الرصيد تتوقف عمليات الذكاء الاصطناعي حتى الفترة التالية أو حتى تشتري رصيدًا إضافيًا. كل ما ليس ذكاءً اصطناعيًا يستمر. لا تحتاج إلى مفتاح أو عقد مع شركة ذكاء اصطناعي.',
  },
  {
    id: 'wallet', title: { en: 'Communication Wallet: money for messages and calls', ar: 'محفظة الاتصالات: رصيد الرسائل والمكالمات' },
    en: 'The Communication Wallet is money in euros, paid in advance, for things that other networks charge for, such as Meta\'s fee for a WhatsApp campaign message. It is separate from the plan and from the AI credits. You add money by card, or by a transfer such as Vodafone Cash, InstaPay or a bank with a picture of the receipt, which the team checks. The smallest amount is 5 euros. When it is empty, paid messages wait until you add money; incoming messages still arrive.',
    ar: 'محفظة الاتصالات رصيد مدفوع مقدمًا باليورو لما تطلب شبكات أخرى رسومًا عليه، مثل رسوم ميتا على رسالة حملة واتساب. هي منفصلة عن الباقة وعن رصيد الذكاء الاصطناعي. تشحنها بالبطاقة، أو بتحويل مثل فودافون كاش أو إنستاباي أو البنك مع صورة الإيصال ليراجعها الفريق. أقل مبلغ 5 يورو. عندما تنتهي تنتظر الرسائل المدفوعة حتى تشحن، وتستمر الرسائل الواردة في الوصول.',
  },
  {
    id: 'data', title: { en: 'Safety of data and privacy', ar: 'أمان البيانات والخصوصية' },
    en: 'Data is encrypted while it travels and while it is stored, each account\'s data is kept apart, and people only see what their role allows. A customer\'s card number is entered on the payment company\'s page and is never seen by the business or by the platform. A person can ask for their data to be deleted through the page Data Deletion. The privacy policy and the terms stand at the bottom of the website.',
    ar: 'تُشفَّر البيانات أثناء النقل والتخزين، وبيانات كل حساب منفصلة، ولا يرى الشخص إلا ما يسمح به دوره. يُدخل العميل رقم بطاقته في صفحة شركة الدفع ولا يراه النشاط ولا المنصة. يمكن لأي شخص طلب حذف بياناته من صفحة حذف البيانات. توجد سياسة الخصوصية والشروط أسفل الموقع.',
  },
  {
    id: 'help', title: { en: 'Help and support', ar: 'المساعدة والدعم' },
    en: 'Inside the account there is a Support page with a chat to the support team, where you can also send pictures and files. The tools explain themselves step by step, and ready templates mean that nobody starts with an empty page. No programming knowledge is needed.',
    ar: 'داخل الحساب توجد صفحة الدعم وفيها محادثة مع فريق الدعم يمكنك إرسال الصور والملفات من خلالها. تشرح الأدوات نفسها خطوة بخطوة، والقوالب الجاهزة تعني أنك لا تبدأ من صفحة فارغة. لا تحتاج إلى معرفة بالبرمجة.',
  },
  {
    id: 'start', title: { en: 'How to begin', ar: 'كيف أبدأ' },
    en: 'Beginning takes four steps. 1: create the account. 2: connect the channels, such as WhatsApp and Instagram, and write down your services, prices and common questions for the AI. 3: test the AI yourself, and make a page, a booking page or a product. 4: turn it on and watch the results. You do not have to stop your old tools first: you can move over little by little.',
    ar: 'البدء في أربع خطوات. 1: أنشئ الحساب. 2: اربط القنوات مثل واتساب وإنستجرام، واكتب خدماتك وأسعارك والأسئلة المتكررة للذكاء الاصطناعي. 3: جرّب الذكاء الاصطناعي بنفسك، وأنشئ صفحة أو صفحة حجز أو منتجًا. 4: شغّله وتابع النتائج. لا يلزم إيقاف أدواتك القديمة أولًا، يمكنك الانتقال تدريجيًا.',
  },
  {
    id: 'soon', title: { en: 'What is not ready yet (coming soon)', ar: 'ما ليس جاهزًا بعد (قريبًا)' },
    en: 'These are announced but cannot be used yet, and there is no date for them: SMS messages, email campaigns, connecting Gmail, syncing with Google Calendar, Google Ads, TikTok Ads, posting to TikTok, LinkedIn, YouTube and Pinterest, and payments through Paddle, Fawry and Kashier. Never promise a date. Offer what works today instead, for example WhatsApp campaigns, the booking page, Meta ads, Stripe or Paymob.',
    ar: 'هذه الأشياء معلن عنها ولا يمكن استخدامها بعد ولا يوجد موعد لها: رسائل SMS، وحملات البريد الإلكتروني، وربط Gmail، والمزامنة مع تقويم جوجل، وإعلانات جوجل، وإعلانات TikTok، والنشر على TikTok وLinkedIn وYouTube وPinterest، والدفع عبر Paddle وفوري وKashier. لا تعد بموعد أبدًا. اعرض ما يعمل اليوم مثل حملات واتساب وصفحة الحجز وإعلانات ميتا وStripe أو Paymob.',
  },
  {
    id: 'doubts', title: { en: 'Doubts: does the AI replace my team, will it say something wrong, is it difficult?', ar: 'مخاوف شائعة: هل يستبدل الذكاء الاصطناعي فريقي؟ هل يخطئ؟ هل هو صعب؟' },
    en: 'The AI does not replace the team. It takes the first replies, the same questions and the reminders, and people do the important conversations. It answers from what the business wrote, and you can test it, correct it, pause it or take over at any moment. Like every AI it can make a mistake, so prices and policies should be written clearly. It is made for people without technical knowledge.',
    ar: 'الذكاء الاصطناعي لا يستبدل الفريق. يتولى الردود الأولى والأسئلة المتكررة والتذكيرات، ويقوم الناس بالمحادثات المهمة. يجيب مما كتبه النشاط، ويمكنك تجربته وتصحيحه وإيقافه أو استلام المحادثة في أي لحظة. مثل كل ذكاء اصطناعي قد يخطئ، لذلك اكتب الأسعار والسياسات بوضوح. وهو مصمم لمن ليست لديهم خبرة تقنية.',
  },
  {
    id: 'price', own: true, title: { en: 'Price: what UpKlick costs', ar: 'السعر: كم تكلفة UpKlick' },
    en: 'The Super Admin & White-Label Plan of UpKlick costs 99 US dollars a month. It includes all the tools, an unlimited number of client accounts, your own brand on the platform, your own domain, and UpKlick takes no commission on what you sell. Prices are in US dollars. Paying through Paymob or from the wallet shows the amount in the other currency before you confirm. Meta\'s message fees, ads and extra credits are not part of the 99 dollars.',
    ar: 'باقة المدير الشاملة والعلامة البيضاء من UpKlick سعرها 99 دولارًا أمريكيًا شهريًا. تشمل كل الأدوات، وعددًا غير محدود من حسابات العملاء، وعلامتك التجارية على المنصة، ونطاقك الخاص، ولا تأخذ UpKlick أي عمولة على مبيعاتك. الأسعار بالدولار الأمريكي. عند الدفع عبر Paymob أو من المحفظة يظهر المبلغ بالعملة الأخرى قبل التأكيد. رسوم رسائل ميتا والإعلانات والرصيد الإضافي ليست ضمن الـ 99 دولارًا.',
  },
  {
    id: 'trial', own: true, title: { en: 'Free trial', ar: 'التجربة المجانية' },
    en: 'A new Admin account gets a free trial of 14 days with all tools and some AI credits to start with. You pay nothing on the first day and need no bank card. Nothing is charged by itself when the trial ends: if you do not choose a plan, the tools simply stop until you do. One trial per company. When you subscribe during or after the trial, your brand, domain, pages and customers stay.',
    ar: 'يحصل حساب المدير الجديد على تجربة مجانية لمدة 14 يومًا بكل الأدوات وبعض رصيد الذكاء الاصطناعي للبداية. لا تدفع شيئًا في اليوم الأول ولا تحتاج إلى بطاقة بنكية. لا يُخصم شيء تلقائيًا عند انتهاء التجربة: إذا لم تختر باقة تتوقف الأدوات حتى تختار. تجربة واحدة لكل شركة. عند الاشتراك أثناء التجربة أو بعدها تبقى علامتك ونطاقك وصفحاتك وعملاؤك.',
  },
  {
    id: 'renew', own: true, title: { en: 'Renewing and cancelling the subscription', ar: 'تجديد الاشتراك وإلغاؤه' },
    en: 'The plan runs for a month from the moment the payment is confirmed. A card is not charged again by itself: each month is paid separately, unless you switch on renewal from the wallet. You can cancel at any time, without a fee, in the dashboard under Plans & Subscriptions, My platform subscription, or by asking support. You keep full access until the end of the month you paid for. After that the tools pause and your data stays stored until you renew or ask for it to be deleted.',
    ar: 'تعمل الباقة شهرًا من لحظة تأكيد الدفع. لا تُخصم البطاقة مرة أخرى تلقائيًا: يُدفع كل شهر على حدة إلا إذا فعّلت التجديد من المحفظة. يمكنك الإلغاء في أي وقت بدون رسوم من لوحة التحكم، الباقات والاشتراكات، اشتراكي مع المنصة، أو بطلب ذلك من الدعم. يبقى وصولك كاملًا حتى نهاية الشهر المدفوع. بعدها تتوقف الأدوات وتبقى بياناتك محفوظة حتى تجدد أو تطلب حذفها.',
  },
  {
    id: 'refund', own: true, title: { en: 'Refunds: can I get my money back?', ar: 'الاسترداد: هل يمكن استرجاع المبلغ؟' },
    en: 'There is no refund once a subscription, credits or a domain are active, because the service is digital and works at once. That is why the free trial exists: try everything first. If the same payment was taken twice by a technical mistake, write to support within 48 hours with the receipt, and the double payment is checked and put right.',
    ar: 'لا يوجد استرداد بعد تفعيل الاشتراك أو الرصيد أو النطاق، لأن الخدمة رقمية وتعمل فورًا. لهذا توجد التجربة المجانية: جرّب كل شيء أولًا. إذا خُصم نفس المبلغ مرتين بسبب خطأ تقني، راسل الدعم خلال 48 ساعة مع الإيصال لتُراجع الدفعة المكررة وتُعالج.',
  },
  {
    id: 'white-label', own: true, title: { en: 'White-label: the platform under your own name', ar: 'العلامة البيضاء: المنصة باسمك أنت' },
    en: 'White-label means that you run the platform as your own software company. Your clients see your name, logo and colours, your own domain, your login page and emails, and your icon on their phone. The name UpKlick is not shown to them. UpKlick runs the technology behind it: the official Meta channels, the AI, email and domains. It suits marketing agencies, coaches and software companies that want a monthly income from their clients.',
    ar: 'العلامة البيضاء تعني أن تدير المنصة كأنها شركة برمجيات خاصة بك. يرى عملاؤك اسمك وشعارك وألوانك ونطاقك وصفحة الدخول والرسائل الخاصة بك وأيقونتك على هواتفهم. لا يظهر لهم اسم UpKlick. تدير UpKlick التقنية في الخلفية: قنوات ميتا الرسمية والذكاء الاصطناعي والبريد والنطاقات. تناسب وكالات التسويق والمدربين وشركات البرمجيات التي تريد دخلًا شهريًا من عملائها.',
  },
  {
    id: 'white-label-money', own: true, title: { en: 'White-label: how you earn from your clients', ar: 'العلامة البيضاء: كيف تربح من عملائك' },
    en: 'You make your own plans and choose their prices, monthly, yearly, for a fixed time or for life, and in dollars, euros, Saudi riyals, dirhams or Egyptian pounds. You can also sell extra AI credits, team seats and discount codes. Clients pay into your own payment account, and UpKlick takes no commission. How much you earn depends on your prices and the number of clients, so nobody can promise you an amount.',
    ar: 'تصنع باقاتك وتحدد أسعارها: شهرية أو سنوية أو لمدة محددة أو مدى الحياة، وبالدولار أو اليورو أو الريال السعودي أو الدرهم أو الجنيه المصري. يمكنك أيضًا بيع رصيد ذكاء اصطناعي إضافي ومقاعد للفريق وأكواد خصم. يدفع العملاء إلى حساب الدفع الخاص بك ولا تأخذ UpKlick عمولة. ما تربحه يعتمد على أسعارك وعدد عملائك، لذلك لا يمكن لأحد أن يعدك بمبلغ.',
  },
  {
    id: 'white-label-start', own: true, title: { en: 'White-label: from the account to the first paying client', ar: 'العلامة البيضاء: من الحساب إلى أول عميل يدفع' },
    en: 'Four steps. 1: put in your logo, colours and domain. 2: make your plans and connect your payment account. 3: show clients the ready demo account and create their accounts. 4: follow the income, and help clients by opening their account with one press. There is a support chat in your name. You need no developers and no own contracts with Meta or an AI company.',
    ar: 'أربع خطوات. 1: ضع شعارك وألوانك ونطاقك. 2: أنشئ باقاتك واربط حساب الدفع. 3: اعرض على العملاء الحساب التجريبي الجاهز وأنشئ حساباتهم. 4: تابع الدخل، وساعد العملاء بفتح حساباتهم بضغطة واحدة. توجد محادثة دعم باسمك. لا تحتاج إلى مبرمجين ولا إلى عقود خاصة مع ميتا أو شركة ذكاء اصطناعي.',
  },
  {
    id: 'partner', own: true, title: { en: 'Affiliate programme: earning by recommending UpKlick', ar: 'برنامج الشركاء: الربح بترشيح UpKlick' },
    en: 'People who recommend UpKlick to others can become an affiliate partner. They apply on the partner page, the team checks the application, and then they get their own link and a QR code. They see clicks, trial accounts and paid subscriptions live. Commission is paid out by Vodafone Cash, InstaPay, Etisalat Cash, Orange Cash, bank transfer or STC Pay. The percentage is told to the partner when the application is approved.',
    ar: 'من يرشح UpKlick للآخرين يمكنه أن يصبح شريكًا بالعمولة. يقدم طلبًا من صفحة الشركاء، ويراجعه الفريق، ثم يحصل على رابط خاص ورمز QR. يرى النقرات والحسابات التجريبية والاشتراكات المدفوعة مباشرة. تُدفع العمولة عبر فودافون كاش أو إنستاباي أو اتصالات كاش أو أورنج كاش أو تحويل بنكي أو STC Pay. تُبلَّغ النسبة للشريك عند قبول الطلب.',
  },
  {
    id: 'contact', own: true, title: { en: 'Contact: address, phone and email of UpKlick', ar: 'التواصل: عنوان وهاتف وبريد UpKlick' },
    en: 'UpKlick can be reached by email at support@upklick.net and by phone in Egypt at +20 103 897 9275. The address is 14 Makram Ebeid Street, Nasr City, Cairo, Egypt. Clients with an account can also use the Support chat inside the account.',
    ar: 'يمكن التواصل مع UpKlick بالبريد support@upklick.net وبالهاتف داخل مصر 01038979275. العنوان: 14 شارع مكرم عبيد، مدينة نصر، القاهرة، مصر. ويمكن للعملاء الذين لديهم حساب استخدام محادثة الدعم داخل الحساب.',
  },
];
