# تشغيل Stripe Connect في Upklick

هذا التكامل يستخدم Stripe Connect Standard OAuth لربط حساب قائم بصلاحية read_write. تحقّق من توفر OAuth للحساب من إعدادات Connect. إذا كان غير متاح، يلزم مسار onboarding آخر. لا يضمن Stripe إمكانية ربط حساب تديره منصة أخرى. لا تجمع مفاتيح التجار. لا توجد عمولة تطبيق في هذا الإصدار.

## تجهيز بيئة الاختبار

1. من Stripe Dashboard اختر حساب المنصة وبيئة الاختبار. فعّل OAuth للحسابات Standard عند توفره، ثم سجّل رابط العودة التالي حرفيًا.

   https://app.upklick.net/stripe/connect/return

2. أنشئ وجهة أحداث للحسابات المتصلة (Connected accounts، أحداث v1 كاملة) على رابط الوظيفة الظاهر في Super Admin → Payment Methods → Stripe Connect Settings. الصيغة هي `https://us-central1-<project-id>.cloudfunctions.net/stripeConnectWebhook`. لا تغيّر وجهة Stripe القديمة.

   اختر الأحداث التالية

   ```text
   account.updated
   account.application.deauthorized
   checkout.session.completed
   checkout.session.async_payment_succeeded
   checkout.session.async_payment_failed
   checkout.session.expired
   payment_intent.payment_failed
   charge.refunded
   charge.dispute.created
   charge.dispute.closed
   ```

3. في مشروع Firebase الصحيح، أدخل مفتاح المنصة التجريبي وسر توقيع الوجهة من الطرفية التفاعلية. لا ترسلهما في المحادثة أو تضفهما في الواجهة أو Git.

   ```sh
   firebase functions:secrets:set UPKLICK_STRIPE_TEST_KEY
   firebase functions:secrets:set UPKLICK_STRIPE_TEST_WEBHOOK
   ```

4. اضبط في بيئة وظائف Firebase الخاصة بالمشروع قيمة `UPKLICK_STRIPE_TEST_CLIENT_ID` على معرّف OAuth التجريبي الذي يبدأ بـ ca_. اضبط `ENABLE_STRIPE_TEST=true` عند استكشاف الوظائف أثناء النشر وكذلك في بيئة التشغيل. في PowerShell يمكن تعيين `$env:ENABLE_STRIPE_TEST='true'` قبل النشر. حافظ على هذه الإعدادات مع كل إعادة نشر. لا تعرض مفاتيح سرية في متغيرات VITE.

5. انشر التغييرات بعد مراجعة المشروع المستهدف. تشمل الوظائف stripeConnect وstripeConnectWebhook وstripeGateway وstripeWebhook وproductCheckout وقواعد Firestore وواجهة التطبيق مع إعادة توجيه مسارات SPA. يلزم تفعيل وظائف تسليم الطلبات الأصلية للمشروع. يمكن تفعيل TTL للحقل expires في stripeConnectStates لتقليل التخزين. انتهاء صلاحية الربط يتم التحقق منه أيضًا على الخادم بعد 15 دقيقة.

6. من إعدادات الدفع في Super Admin اختر Test ثم فعّل Connect. هذا إعداد عام، استخدم مشروعًا معزولًا أو حسابات اختبار مخصصة. افتح app.upklick.net بنفس المتصفح وسجل دخول حساب التاجر، واضغط Connect with Stripe. بعد الموافقة تحقق من حالة Payments وPayouts. اختبر تاجرين منفصلين، رفض الموافقة، إلغاء الدفع، نجاح الدفع، تكرار الإشعار، ثم الفصل. تأكد من حالة test_paid في سجل الجلسة وعدم تفعيل طلب أو رصيد فعلي. اختبر أيضًا حسابًا يستخدم الإعداد اليدوي السابق.

## التحويل إلى التشغيل الفعلي

استخدم وجهة منفصلة ومفاتيح Live بإبدال TEST بـ LIVE في أسماء المتغيرات والأسرار. أعد نشر الوظائف بالإعدادات الصحيحة. بعد موافقة Stripe ونجاح التجارب، أوقف Connect مؤقتًا ثم اختر Live وفعّله. قد تعود إعدادات الدفع اليدوية عند إيقاف Connect. كل تاجر يربط حسابه في Live بشكل مستقل. الجلسات المفتوحة تظل مرتبطة بحسابها وبيئتها الأصليين. فصل التاجر يوقف الدفع الجديد حتى يعيد الربط أو يختار استعادة الإعداد اليدوي.

المدفوعات المباشرة تتم عبر Checkout دفعة واحدة. اشتراكات المنصة نفسها تستمر على بوابة Super Admin. يدعم المسار الباقات والإضافات المسعّرة على الخادم وشحن المحفظة ومنتجات التاجر. وحدات الرصيد ذات التسعير الحر غير متاحة عبر Connect. يسجّل النظام أحداث الاسترجاع والنزاعات للمراجعة دون سحب رصيد أو إلغاء وصول تلقائي.

[مرجع OAuth](https://docs.stripe.com/connect/oauth-reference) · [المدفوعات المباشرة](https://docs.stripe.com/connect/direct-charges) · [أحداث الحسابات المتصلة](https://docs.stripe.com/connect/webhooks)
