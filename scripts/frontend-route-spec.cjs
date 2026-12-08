module.exports=function(pages,table,note,list){
const route=s=>`<bdi dir="ltr" style="font-family:Consolas,monospace;font-size:10.5px;overflow-wrap:anywhere">${s}</bdi>`;
const info=(who,where,status)=>`<div style="border:1px solid #cddfeb;background:#f3f8fc;padding:8px 12px;font-size:10.5px;line-height:1.8;margin-bottom:12px"><b>لمن؟</b> ${who}<br><b>Route:</b> ${where} <span style="color:#527286"> • ${status}</span></div>`;
const user='صاحب النشاط وفريقه داخل مساحة USER؛ الإجراءات حسب العضوية والصلاحيات.';
const metadata={
4:[user,route('/dashboard'),'مسار حالي؛ تطوير نفس لوحة العميل'],
5:[user,route('/dashboard/business-setup'),'مسار جديد مقترح'],
6:[user,route('/dashboard/agents'),'مسار جديد مقترح'],
7:[user,route('/dashboard/agents/:agentId')+' / '+route('/dashboard/ai-tasks/new'),'مساران جديدان مقترحان'],
8:[user,route('/dashboard/ai-tasks/:taskId'),'مسار جديد مقترح'],
9:['المراجع أو المعتمد المخول داخل نشاط USER.',route('/dashboard/approvals/:approvalId'),'مسار جديد مقترح؛ القائمة /dashboard/approvals'],
10:[user,route('/dashboard/ai-artifacts')+' / '+route('/dashboard/business-manager'),'مسارات جديدة مقترحة'],
11:[user,'مسارات الأدوات الحالية؛ الجدول التفصيلي في دليل Routes بآخر الملف.','تطوير شاشات حالية'],
12:['مالك النشاط أو مسؤول الفوترة؛ عرض محدود لبقية الفريق.',route('/dashboard/agent-store')+' / '+route('/dashboard/usage'),'جديدان؛ الفوترة الحالية /dashboard/settings/billing'],
13:['العميل لإعداد نشاطه؛ Admin لعملائه؛ Super Admin لإدارة المنصة.','فصل كامل حسب البادئات '+route('/dashboard')+' / '+route('/admin')+' / '+route('/super-admin'),'تفاصيل المسارات في الدليل']};
for(const [i,args] of Object.entries(metadata))pages[Number(i)].html=info(...args)+pages[Number(i)].html;
pages[4].t='رئيسية العميل صاحب النشاط';pages[4].s='E01 • User Dashboard • تطوير /dashboard داخل UserLayout.';
pages[4].html=pages[4].html.replace('نظرة عامة','لوحة صاحب النشاط');
pages[1].html+=`<p class="small">جميع واجهات التشغيل اليومية في الأمثلة تخص مساحة USER. أُضيف دليل Routes والأدوار في الصفحات الأخيرة؛ Admin وSuper Admin لهما واجهات إدارة منفصلة.</p>`;
const add=(k,t,s,html)=>pages.push({k,t,s,html});
add('17 / WHO USES WHAT','كل Dashboard بتاعة مين؟','تمييز الأدوار وفق Router الحالي قبل إضافة مسارات جديدة.',
table(['المستخدم / المساحة','المسار الحالي','ما الذي يديره؟'],[
['صاحب النشاط - USER',route('/dashboard'),'نشاطه: العملاء والأصول والحجوزات والمهام وموظفو AI. هذه هي الداشبورد المرسومة في الملف.'],
['Admin / مسؤول إدارة عملاء',route('/admin/dashboard'),'متابعة العملاء أو المستخدمين التابعين له وأصولهم وخدماتهم واستهلاكهم حسب النطاق المصرح. /admin يحول إلى هذا المسار.'],
['Super Admin / إدارة المنصة',route('/super-admin'),'المنصة ككل: المسؤولون والباقات والمزودون والإيرادات والسجلات. أدوار الدعم والمالية لها وصول محدد.'],
['مشتري منتج - CUSTOMER',route('/portal'),'المشتريات والمحتوى أو الخدمة التي حصل عليها. هذا ليس مستخدم إدارة النشاط.']
])+note('صاحب النشاط هنا عميل منصة GOS ودوره USER، وليس CUSTOMER الذي يشتري منتجًا من نشاطه. الفريق داخل النشاط يحتاج عضوية وصلاحيات تفصيلية، ولا نفترض أن كل عضو يملك حقوق المالك.')+
list(['الكود الحالي يحمي /dashboard بدور USER. Admin وSuper Admin لا يدخلانه تلقائيًا لمجرد أن دورهما أعلى.','إذا كان هناك انتقال لحساب مستخدم، يُستخدم المسار المعتمد لتبديل الحساب وسجل التدقيق، وليس تجاوز الحماية.','تصميم الموظفين والمهام والموافقات داخل UserLayout؛ مراقبة عملاء Admin وإدارة تعريفات النظام في Layouts منفصلة.'])+
`<p class="small">مصدر التحقق: src/router/index.tsx وProtectedRoute.tsx وplatformAccess.ts. الصلاحيات الدقيقة داخل النشاط مقترح تطوير، وليست ضمانًا بأن جميعها منفذ حاليًا.</p>`);
add('18 / USER ROUTES','مسارات الشاشات الجديدة للعميل','جميع المسارات التالية مقترحة، وتحتاج إضافتها إلى Router وخدمات Backend.',
table(['الرمز / الشاشة','Route المقترح','الوصول المقترح'],[
['N01 تجهيز النشاط',route('/dashboard/business-setup'),'مالك أو مسؤول نشاط مخول؛ ?mode=new أو ?mode=connect.'],
['N02 مكتب الموظفين',route('/dashboard/agents'),'أعضاء النشاط بصلاحية عرض الموظفين.'],
['N03 تفاصيل موظف',route('/dashboard/agents/:agentId'),'العرض حسب النطاق؛ تغيير التفويض للمالك أو مسؤول مخول.'],
['N04 مهمة جديدة',route('/dashboard/ai-tasks/new'),'صلاحية إنشاء مهمة + استحقاق الأدوات.'],
['N05 المهام والتفاصيل',route('/dashboard/ai-tasks')+'<br>'+route('/dashboard/ai-tasks/:taskId'),'عرض المهام المصرح بها؛ الإلغاء أو الاستكمال بصلاحية منفصلة.'],
['N06 الموافقات والتفاصيل',route('/dashboard/approvals')+'<br>'+route('/dashboard/approvals/:approvalId'),'العرض حسب النطاق؛ القرار لمراجع مخول.'],
['N07 المخرجات والمعاينة',route('/dashboard/ai-artifacts')+'<br>'+route('/dashboard/ai-artifacts/:artifactId'),'عضوية + حق الوصول للمخرج والأصل المرتبط.'],
['N08 الكتالوج والتفاصيل',route('/dashboard/agent-store')+'<br>'+route('/dashboard/agent-store/:packageId'),'تصفح حسب الاشتراك؛ الشراء لمسؤول فوترة مخول.'],
['N09 مدير الأعمال',route('/dashboard/business-manager'),'عرض الخطة؛ تعديل الأهداف والتفويض بصلاحيات.'],
['E08 الاستخدام الجديد',route('/dashboard/usage'),'المالك أو مسؤول فوترة؛ مشاهدات محدودة للفريق.']
])+note('نستخدم ai-tasks لفصل مهام فريق AI عن /dashboard/crm/tasks الحالية. :taskId و:agentId و:artifactId معاملات ديناميكية وليست نصوصًا ثابتة.')+
`<p class="small">تفاصيل الموظف يمكن أن تستخدم ?tab=tasks أو results أو permissions بدل إنشاء Route لكل تبويب. هذه اقتراحات تنظيم وليست مسارات منفذة.</p>`);
add('19 / EXISTING USER ROUTES','مسارات الأدوات الحالية والتعديلات','مسارات راجعتها من Router وإعدادات Settings؛ نطور محتواها داخل مساحة USER.',
table(['الرمز / الشاشة','المسار الحالي','موضع الإضافة'],[
['E01 الرئيسية',route('/dashboard'),'الملخص وطلبات الموافقة والعمل الجاري.'],
['E02 Builder',route('/dashboard/funnels/*')+'<br>'+route('/dashboard/websites/*')+'<br>'+route('/dashboard/forms/*'),'مساعدة AI ومعاينة المسودة داخل الأداة الحالية؛ * مساراتها الفرعية.'],
['E03 CRM',route('/dashboard/crm')+'<br>'+route('/dashboard/contacts'),'ملخص العميل وإجراء مقترح وربط المهمة.'],
['E04 Inbox',route('/dashboard/inbox'),'اقتراح رد وتسلم بشري وحالة AI.'],
['E05 Automation / Follow-Up',route('/dashboard/automation')+'<br>'+route('/dashboard/follow-up'),'تطوير واجهة الحملات داخل المساحة الحالية؛ مسار مستقل للحملات لم يثبت في Router المفحوص.'],
['E06 الحجوزات والمنتجات',route('/dashboard/booking')+'<br>'+route('/dashboard/products-payments'),'مساعدة الإعداد ومراجعة التغييرات داخل محرراتها الحالية.'],
['E07 Analytics',route('/dashboard/analytics'),'عرض أداء المهمة والحملة بتعريفات واضحة.'],
['E08 الاشتراك والفوترة',route('/dashboard/settings/billing'),'الباقات والأرصدة؛ /dashboard/usage صفحة مقترحة للتفاصيل.'],
['E09 إعدادات النشاط',route('/dashboard/settings/business'),'إضافة الأسواق واللغة والجدولة دون خلط بلد المالك بالسوق.'],
['E09 الاتصالات والفريق',route('/dashboard/settings/integrations')+'<br>'+route('/dashboard/settings/team'),'اتصالات وصلاحيات؛ /dashboard/settings/ai-permissions مقترح للتفويض.']
])+`<p class="small">Copilot الحالي على ${route('/dashboard/copilot')}، ويمكنه فتح إنشاء المهمة أو تفاصيلها. /onboarding الحالي يعيد التوجيه إلى /dashboard؛ رحلة N01 الجديدة لا تُوصف بأنها Onboarding مفعلة حاليًا.</p>`);
add('20 / ADMIN & ACCESS','مسارات الإدارة وقواعد التنقل','إدارة عملاء ومراقبة منصة؛ لا نخلطهما بتشغيل نشاط العميل.',
table(['الجهة','مسارات حالية تبنى عليها E10','إضافات جديدة مقترحة'],[
['Admin',route('/admin/dashboard')+'<br>'+route('/admin/users')+'<br>'+route('/admin/ai-usage')+'<br>'+route('/admin/plans'),route('/admin/agent-entitlements')+'<br>إدارة موظفي وخدمات العملاء المسموح بهم.'],
['Super Admin',route('/super-admin')+'<br>'+route('/super-admin/analytics')+'<br>'+route('/super-admin/settings')+'<br>'+route('/super-admin/logs'),route('/super-admin/agent-definitions')+'<br>'+route('/super-admin/agent-definitions/:definitionId')+'<br>'+route('/super-admin/agent-operations')+'<br>N10: تعريفات ومراقبة تشغيل النظام.']
])+list(['المسار الحالي لا يعني أن تطويرات AI المذكورة داخله موجودة بالفعل. الإضافات المقترحة تحتاج صلاحيات Backend وعقود بيانات.','مساحة /super-admin تتضمن أدوار PLATFORM_SUPPORT وPLATFORM_FINANCE وفق التبويبات المسموحة؛ لا يُمنح لهما تعديل تعريفات الموظفين تلقائيًا.','في صفحات العميل، اختيار النشاط يحدد سياق البيانات الحالي. رابط المهمة يحل عضويتها وسياقها خادميًا؛ لا نعتمد على اسم Route أو القيمة المخزنة بالمتصفح كإذن.','فتح رابط من إشعار ينقل إلى التفاصيل بعد التحقق؛ عند غياب العضوية تظهر حالة رفض أو عدم توفر دون كشف بيانات.','معاملات الفلاتر مثل ?status=waiting_approval لا تنشئ شاشات جديدة. صفحة المخرج تفتح الأداة الأصلية بالمعرف الصحيح مع رابط عودة.'])+
note('القرار المقترح الآن: الإبقاء على بادئات /dashboard و/admin و/super-admin القائمة. لو اعتمد الفريق لاحقًا Business ID في عنوان URL، يُصمم الانتقال وإعادة التوجيه بشكل موحد؛ لم نغير Router التطبيق في هذه المهمة.')+
`<p class="small">تمييز الحالة: «حالي» = معرف في Router/Settings وقت المراجعة. «مقترح» = تسمية تصميمية وخطة تنفيذ. مصدر المسارات: src/router/index.tsx وsrc/pages/settings/navigation.ts. تمت مراجعة الصفحات الناتجة بصريًا، دون تنفيذ المسارات الجديدة.</p>`);
};
