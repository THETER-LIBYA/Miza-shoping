import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { checkRateLimit, logSecurityEvent, requireAuthenticatedUser } from '@/lib/security/guards';

const schema = z.object({
  order_item_id: z.string().uuid(),
});

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if (auth instanceof NextResponse) return auth;

  const rl = await checkRateLimit(auth.supabase, `delivery_url:${auth.userId}`, 20, 60, 180);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'تم تجاوز حد طلبات التنزيل المؤقت. انتظر دقيقة.' },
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
    return NextResponse.json({ error: 'معرّف عنصر الطلب غير صالح.' }, { status: 400 });
  }

  const { data: item, error } = await auth.supabase
    .from('order_items')
    .select('id, storage_file_path, delivery_status, orders!inner(user_id)')
    .eq('id', parsed.data.order_item_id)
    .single();

  if (error || !item) {
    return NextResponse.json({ error: 'لم يتم العثور على عنصر الطلب.' }, { status: 404 });
  }

  const ownerId = (item.orders as unknown as { user_id: string }).user_id;
  if (ownerId !== auth.userId) {
    await logSecurityEvent(auth.supabase, req, {
      user_id: auth.userId,
      event_type: 'delivery_unauthorized_attempt',
      severity: 'critical',
      metadata: { order_item_id: parsed.data.order_item_id },
    });
    return NextResponse.json({ error: 'غير مصرح لك بتنزيل هذا الملف.' }, { status: 403 });
  }

  const filePath = item.storage_file_path?.trim();
  if (!['ready_for_delivery', 'delivered'].includes(item.delivery_status) || !filePath) {
    return NextResponse.json({ error: 'الملفات غير جاهزة للتنزيل بعد.' }, { status: 409 });
  }

  if (filePath.includes('..') || filePath.startsWith('/') || filePath.includes('\\')) {
    await logSecurityEvent(auth.supabase, req, {
      user_id: auth.userId,
      event_type: 'delivery_path_traversal_blocked',
      severity: 'critical',
      metadata: { order_item_id: item.id },
    });
    return NextResponse.json({ error: 'مسار الملف غير صالح.' }, { status: 400 });
  }

  const { data: signed, error: signErr } = await auth.supabase.storage
    .from('product-deliverables')
    .createSignedUrl(filePath, 300);

  if (signErr || !signed?.signedUrl) {
    return NextResponse.json({ error: 'تعذر توليد رابط التنزيل المؤقت.' }, { status: 500 });
  }

  await logSecurityEvent(auth.supabase, req, {
    user_id: auth.userId,
    event_type: 'delivery_signed_url_issued',
    severity: 'info',
    metadata: { order_item_id: item.id },
  });

  return NextResponse.json({ signed_url: signed.signedUrl, expires_in: 300 });
}
