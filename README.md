# MIZA - ميزا شوب (MIZA Shop)

متجر **MIZA - ميزا شوب** للحلول والمنتجات الرقمية والتطبيقات والمواقع الإلكترونية ومنظومات ERP وPOS — مبني باستخدام **Next.js App Router + TypeScript + Tailwind CSS + Supabase (PostgreSQL, Auth, Storage, Edge Functions, Realtime)**.

> لا يستخدم هذا المشروع Firebase نهائياً؛ جميع قواعد البيانات والجلسات والملفات تعمل عبر Supabase وخادم Next.js.

---

## 1. إعداد قاعدة البيانات (Supabase)

1. أنشئ مشروعاً جديداً على [Supabase](https://supabase.com/).
2. نفّذ ملفات الترحيل (Migrations) الخمسة بالترتيب عبر **SQL Editor** أو Supabase CLI:
   - `supabase/migrations/0001_zarnix_schema.sql`
   - `supabase/migrations/0002_rls_and_security.sql`
   - `supabase/migrations/0003_atomic_rpcs.sql`
   - `supabase/migrations/0004_seed_catalog.sql`
   - `supabase/migrations/0005_security_pwa_notifications.sql`
3. انشر Edge Functions (اختياري عند الحاجة لتنفيذها عبر Supabase Edge):
   - `supabase/functions/resala-send-sms-hook`
   - `supabase/functions/mypay-create-payment`
   - `supabase/functions/mypay-webhook`
   - `supabase/functions/signed-delivery-url`

---

## 2. بوابة إدارة MIZA Control (`/admin`) وكلمة المرور

لوحة التحكم معزولة على المسار `/admin` خلف بوابة تحقق على الخادم:

1. أضف متغير البيئة السري على الخادم (في Vercel أو `.env.local`) دون وضعه في الشيفرة المصدرية:
   ```env
   ADMIN_PASSCODE=<كلمة_مرور_الإدارة_الخاصة_بك>
   ```
2. عند فتح `/admin` تظهر شاشة **بوابة إدارة MIZA Control**، وبعد إدخال كلمة المرور تُصدر جلسة `HttpOnly` محمية وتفتح مركز التحكم الكامل.
3. يمكنك أيضاً ربط حسابات الموظفين بصلاحيات محددة (`super_admin`، `admin`، `support`) من داخل تبويب **الأدوار والصلاحيات** في اللوحة أو عبر SQL:
   ```sql
   insert into public.user_roles (user_id, role)
   values ('<AUTH_USER_UUID>', 'super_admin')
   on conflict (user_id, role) do nothing;
   ```
   > لإتمام العمليات الحساسة كالتعديلات المالية للمحافظ أو الرد باسم الدعم الفني على التذاكر، يُنصح بوجود مدير عام واحد على الأقل في `user_roles`.

---

## 3. إعداد رسائل التحقق (Resala SMS OTP)

1. في لوحة **Resala**، اعتمد قالب SMS يحتوي متغير الرمز (`$1` افتراضياً).
2. أضف الأسرار التالية في بيئة الخادم (وSupabase Edge Functions Secrets عند نشرها):
   - `RESALA_API_BASE_URL` (`https://dev.resala.ly/api/v1`)
   - `RESALA_API_KEY`
   - `RESALA_SMS_TEMPLATE_ID`
   - `RESALA_SENDER_NAME` (اختياري — يُمرّر في معامل الرابط `sender` بحالة الأحرف المطابقة)
   - `RESALA_OTP_VAR` (اختياري — الافتراضي `$1`)
   - `SEND_SMS_HOOK_SECRET` (من إعدادات Send SMS Hook في Supabase)
3. في **Supabase Auth → Hooks → Send SMS Hook**: فعّل الـ Hook واربطه بعنوان `/api/auth/...` أو دالة `resala-send-sms-hook` بنفس سر التوقيع `SEND_SMS_HOOK_SECRET`.
4. يعتمد الإرسال على نقطة `POST /messages/send-template?sms_template_id=...` مع مصفوفة `records` لضمان تطابق الرمز مع Supabase Auth.

---

## 4. إعداد بوابة الدفع MyPay (LYD)

1. ابدأ ببيئة Sandbox (`https://mypay.ly/pay/sandbox/api/v1`) ثم انتقل إلى Production (`https://mypay.ly/pay/api/v1`) وأضف الأسرار على الخادم فقط:
   - `MYPAY_BASE_URL`
   - `MYPAY_CLIENT_ID`
   - `MYPAY_CLIENT_SECRET` (يُرسل كـ `secret_id` في `/authentication/token` وBasic Auth في `/payment/status`)
   - `MYPAY_WEBHOOK_SECRET`
   - `MYPAY_ENABLED_METHODS` (`yasr-pay,sadad,edfali,sahary-pay,masrafi-pay,moamalat,mobicash` — الوسائل المفعلة فعلياً لدى حساب التاجر فقط)
2. وجّه Webhook في لوحة MyPay إلى:
   - `https://<YOUR_DOMAIN>/api/payments/mypay/webhook`
   - أو `https://<PROJECT_REF>.supabase.co/functions/v1/mypay-webhook`
3. لا يُضاف أي رصيد للمحفظة عند عودة المستخدم من صفحة الدفع؛ يُعتمد الإيداع فقط بعد التحقق من توقيع `X-MyPay-Signature` (HMAC-SHA256) أو عبر نقطة المطابقة `GET /payment/status` (`/api/payments/mypay/reconcile`) مع مطابقة المبلغ والعملة `LYD` بشكل Idempotent.

---

## 5. إعداد البصمة (Passkeys) والإشعارات الفورية (PWA Web Push)

- **WebAuthn / البصمة:** اضبط `WEBAUTHN_RP_NAME=MIZA`، و`WEBAUTHN_RP_ID` (النطاق دون `https://` مثل `mizastore.vercel.app`)، و`WEBAUTHN_ORIGIN` (الرابط الكامل مثل `https://mizastore.vercel.app`).
- **Web Push:** ولّد المفاتيح عبر الأمر `npx web-push generate-vapid-keys` وأضف `NEXT_PUBLIC_VAPID_PUBLIC_KEY` و`VAPID_PRIVATE_KEY` و`VAPID_SUBJECT`.

---

## 6. متغيرات البيئة والنشر على Vercel

راجع ملف `.env.example` لمعرفة القائمة الكاملة للمتغيرات:
- **Supabase:** `NEXT_PUBLIC_SUPABASE_URL`، `NEXT_PUBLIC_SUPABASE_ANON_KEY`، `SUPABASE_SERVICE_ROLE_KEY`
- **الرابط العام:** `APP_BASE_URL`، `APP_URL`
- **بوابة الإدارة:** `ADMIN_PASSCODE`
- **Resala وMyPay وVAPID وWebAuthn** كما هو موضح أعلاه.

### النشر على Vercel
1. ارفع المشروع إلى مستودع GitHub واربطه بمشروع جديد على [Vercel](https://vercel.com/).
2. أضف جميع متغيرات البيئة المطلوبة في **Project Settings → Environment Variables** (لـ Production وPreview).
3. اضغط **Deploy** (أمر البناء الافتراضي `npm run build` متوافق مباشرة مع Next.js App Router).

### التشغيل المحلي
```bash
npm install
npm run dev
```
أو للإنتاج المحلي:
```bash
npm install
npm run build
npm run start
```
