# ZarnixStore

متجر الحلول والمنتجات الرقمية والتطبيقات والمواقع الإلكترونية ومنظومات ERP وPOS — مبني باستخدام **Next.js App Router + TypeScript + Tailwind CSS + Supabase (PostgreSQL, Auth, Storage, Edge Functions, Realtime)**.

> لا يستخدم هذا المشروع Firebase نهائياً.

## 1. إعداد Supabase

1. أنشئ مشروعاً جديداً على [Supabase](https://supabase.com/).
2. نفّذ ملفات الترحيل بالترتيب عبر SQL Editor أو Supabase CLI:
   - `supabase/migrations/0001_zarnix_schema.sql`
   - `supabase/migrations/0002_rls_and_security.sql`
   - `supabase/migrations/0003_atomic_rpcs.sql`
   - `supabase/migrations/0004_seed_catalog.sql`
3. انشر Edge Functions:
   - `supabase/functions/resala-send-sms-hook`
   - `supabase/functions/mypay-create-payment`
   - `supabase/functions/mypay-webhook`
   - `supabase/functions/signed-delivery-url`
4. لإضافة أول مدير للنظام (لا يوجد تسجيل مدير عبر الواجهة العامة):
   ```sql
   insert into public.user_roles (user_id, role)
   values ('<AUTH_USER_UUID>', 'super_admin')
   on conflict (user_id, role) do nothing;
   ```

## 2. إعداد Resala OTP (Send SMS Hook)

1. في لوحة Resala، اعتمد قالب SMS يحتوي متغير الرمز (`$1` افتراضياً).
2. أضف الأسرار في Supabase Edge Functions Secrets وبيئة الخادم:
   - `RESALA_API_BASE_URL` (`https://dev.resala.ly/api/v1`)
   - `RESALA_API_KEY`
   - `RESALA_SMS_TEMPLATE_ID`
   - `RESALA_SENDER_NAME` (اختياري — يُرسل في معامل الرابط `sender`)
   - `RESALA_OTP_VAR` (اختياري — الافتراضي `$1`)
   - `SEND_SMS_HOOK_SECRET`
3. في Supabase Auth → Hooks → Send SMS Hook: اربط الدالة `resala-send-sms-hook` بنفس سر التوقيع `SEND_SMS_HOOK_SECRET`.
4. تستخدم الدالة نقطة `POST /messages/send-template?sms_template_id=...` مع مصفوفة `records` ولا تستخدم `/pins` حتى يتطابق الرمز مع Supabase Auth.

## 3. إعداد MyPay (LYD)

1. ابدأ ببيئة Sandbox (`https://mypay.ly/pay/sandbox/api/v1`) ثم انتقل إلى Production (`https://mypay.ly/pay/api/v1`) وأضف الأسرار على الخادم فقط:
   - `MYPAY_BASE_URL`
   - `MYPAY_CLIENT_ID`
   - `MYPAY_CLIENT_SECRET` (يُرسل كـ `secret_id` في `/authentication/token` وBasic Auth في `/payment/status`)
   - `MYPAY_WEBHOOK_SECRET`
   - `MYPAY_ENABLED_METHODS` (`yasr-pay,sadad,edfali,sahary-pay,masrafi-pay,moamalat,mobicash` — فقط الوسائل المفعلة فعلياً لدى حساب التاجر).
2. وجّه Webhook في لوحة MyPay إلى:
   - `https://<PROJECT_REF>.supabase.co/functions/v1/mypay-webhook`
   - أو `/api/payments/mypay/webhook` على خادم Next.js.
3. لا يُضاف أي رصيد للمحفظة بناءً على عودة المستخدم من صفحة الدفع؛ يُضاف فقط بعد التحقق من `X-MyPay-Signature` (HMAC-SHA256) أو عبر نقطة المطابقة الرسمية `GET /payment/status` (`/api/payments/mypay/reconcile`) مع مطابقة المبلغ والعملة `LYD` بشكل Idempotent.

## 4. التشغيل المحلي

راجع `.env.example` وأضف متغيرات البيئة في `.env.local` ثم:
```bash
npm install
npm run build
npm run start
```
