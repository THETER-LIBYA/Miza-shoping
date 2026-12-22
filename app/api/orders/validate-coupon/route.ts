import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { checkRateLimit, getClientIp, hashForLog, verifySameOrigin } from '@/lib/security/guards';

const schema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .regex(/^[A-Za-z0-9_-]+$/, 'رمز الكوبون يحتوي على أحرف غير صالحة.'),
  subtotal_lyd: z.number().positive(),
});

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: 'مصدر الطلب غير موثوق.' }, { status: 403 });
  }

  const supabaseAdmin = getSupabaseAdminClient();
  if (!supabaseAdmin) {
    return NextResponse.json(
      { error: 'التحقق من الكوبونات يتطلب ربط Supabase أولاً.' },
      { status: 503 }
    );
  }

  const rl = await checkRateLimit(supabaseAdmin, `coupon:${hashForLog(getClientIp(req))}`, 20, 60, 120);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'محاولات متكررة. انتظر قليلاً ثم أعد المحاولة.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'بيانات غير صالحة.' }, { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'أدخل رمز كوبون صحيح.' }, { status: 400 });
  }

  const normalizedCode = parsed.data.code.trim();
  const { data: coupon, error } = await supabaseAdmin
    .from('coupons')
    .select('*')
    .ilike('code', normalizedCode)
    .eq('is_active', true)
    .maybeSingle();

  if (error || !coupon || String(coupon.code).toUpperCase() !== normalizedCode.toUpperCase()) {
    return NextResponse.json({ error: 'الكوبون غير صالح أو منتهي الصلاحية.' }, { status: 404 });
  }

  const now = Date.now();
  if (coupon.starts_at && new Date(coupon.starts_at).getTime() > now) {
    return NextResponse.json({ error: 'هذا الكوبون لم يبدأ بعد.' }, { status: 400 });
  }
  if (coupon.ends_at && new Date(coupon.ends_at).getTime() < now) {
    return NextResponse.json({ error: 'انتهت صلاحية هذا الكوبون.' }, { status: 400 });
  }
  if (coupon.usage_limit && coupon.usage_count >= coupon.usage_limit) {
    return NextResponse.json({ error: 'تم استنفاد عدد استخدامات الكوبون.' }, { status: 400 });
  }
  if (parsed.data.subtotal_lyd < Number(coupon.min_order_lyd ?? 0)) {
    return NextResponse.json(
      { error: `الحد الأدنى لتطبيق الكوبون هو ${coupon.min_order_lyd} د.ل.` },
      { status: 400 }
    );
  }

  let discount =
    coupon.discount_type === 'percent'
      ? Math.round((parsed.data.subtotal_lyd * Number(coupon.discount_value)) / 100)
      : Number(coupon.discount_value);

  if (coupon.max_discount_lyd) {
    discount = Math.min(discount, Number(coupon.max_discount_lyd));
  }
  discount = Math.min(discount, parsed.data.subtotal_lyd);

  return NextResponse.json({
    ok: true,
    code: coupon.code,
    discount_lyd: discount,
  });
}
