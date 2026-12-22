import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  loadOrderOnboardingMaps,
  orderOnboardingKey,
} from '@/lib/delivery-onboarding';
import { checkRateLimit, logSecurityEvent, requireAuthenticatedUser } from '@/lib/security/guards';
import { dispatchPushToUsers } from '@/lib/web-push';

const onboardingSchema = z.object({
  order_id: z.string().uuid(),
  order_item_id: z.string().uuid(),
  dedicated_email: z
    .string()
    .trim()
    .max(160)
    .refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), {
      message: 'يرجى إدخال بريد إلكتروني صحيح أو ترك الحقل فارغاً.',
    })
    .optional(),
  desired_domain: z.string().trim().max(160).optional(),
  notes_ar: z.string().trim().min(5).max(2000),
});

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if (auth instanceof NextResponse) return auth;

  const rl = await checkRateLimit(auth.supabase, `onboarding:${auth.userId}`, 10, 300, 300);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'تم تجاوز عدد محاولات الإرسال المؤقتة. حاول بعد قليل.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } }
    );
  }

  const parsed = onboardingSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'يرجى كتابة تفاصيل التجهيز المطلوبة (5 أحرف على الأقل) والتحقق من صحة البريد إن وُجد.' },
      { status: 400 }
    );
  }

  const { order_id, order_item_id, dedicated_email, desired_domain, notes_ar } = parsed.data;

  // Verify strict order ownership and item membership
  const { data: orderRow, error: ordErr } = await auth.supabase
    .from('orders')
    .select('id, order_number, user_id, status')
    .eq('id', order_id)
    .eq('user_id', auth.userId)
    .maybeSingle();

  if (ordErr || !orderRow) {
    return NextResponse.json({ error: 'الطلب غير موجود أو لا يخص حسابك.' }, { status: 404 });
  }
  if (orderRow.status === 'cancelled' || orderRow.status === 'refunded') {
    return NextResponse.json(
      { error: 'لا يمكن إرسال بيانات تجهيز لطلب ملغي أو مسترد.' },
      { status: 400 }
    );
  }

  const { data: itemRow, error: itemErr } = await auth.supabase
    .from('order_items')
    .select('id, order_id, title_snapshot')
    .eq('id', order_item_id)
    .eq('order_id', order_id)
    .maybeSingle();

  if (itemErr || !itemRow) {
    return NextResponse.json({ error: 'المنتج غير موجود داخل هذا الطلب.' }, { status: 404 });
  }

  const existingByOrder = await loadOrderOnboardingMaps(auth.supabase, [order_id]);
  const existingMap = existingByOrder[order_id] ?? {};
  const previous = existingMap[order_item_id];

  const cleanEmail = dedicated_email?.trim() || undefined;
  const cleanDomain = desired_domain?.trim() || undefined;
  const submittedAt = new Date().toISOString();

  // Mirror cleanly into a linked support ticket so staff can respond directly inside Support too
  let ticketId: string | null = previous?.ticket_id ?? null;
  let ticketNumber: string | null = previous?.ticket_number ?? null;

  const formattedBody = [
    previous ? 'تحديث بيانات تجهيز الطلب:' : 'بيانات تجهيز الطلب الجديدة:',
    `المنتج: ${itemRow.title_snapshot}`,
    cleanEmail ? `البريد المخصص (Gmail): ${cleanEmail}` : null,
    cleanDomain ? `الدومين / اسم المشروع: ${cleanDomain}` : null,
    `التفاصيل والملاحظات:\n${notes_ar}`,
  ]
    .filter(Boolean)
    .join('\n');

  if (!ticketId) {
    const newTicketNum = `TK-${crypto.randomInt(100000, 999999)}`;
    const { data: createdTicket } = await auth.supabase
      .from('support_tickets')
      .insert({
        ticket_number: newTicketNum,
        user_id: auth.userId,
        order_id: orderRow.id,
        subject_ar: `بيانات تجهيز طلب #${orderRow.order_number} — ${itemRow.title_snapshot}`.slice(0, 140),
        status: 'open',
        priority: 'high',
      })
      .select('id, ticket_number')
      .maybeSingle();
    if (createdTicket?.id) {
      ticketId = createdTicket.id;
      ticketNumber = createdTicket.ticket_number;
    }
  } else {
    await auth.supabase
      .from('support_tickets')
      .update({ status: 'open', updated_at: submittedAt })
      .eq('id', ticketId);
  }

  if (ticketId) {
    await auth.supabase.from('support_messages').insert({
      ticket_id: ticketId,
      sender_id: auth.userId,
      is_staff_reply: false,
      message_body: formattedBody,
    });
  }

  const nextSubmission = {
    ...(cleanEmail ? { dedicated_email: cleanEmail } : {}),
    ...(cleanDomain ? { desired_domain: cleanDomain } : {}),
    notes_ar,
    submitted_at: submittedAt,
    ticket_id: ticketId,
    ticket_number: ticketNumber,
  };

  const { error: saveErr } = await auth.supabase.from('app_settings').upsert({
    key: orderOnboardingKey(order_id),
    value: {
      ...existingMap,
      [order_item_id]: nextSubmission,
    },
    updated_by: auth.userId,
    updated_at: submittedAt,
  });

  if (saveErr) {
    return NextResponse.json({ error: 'تعذر حفظ بيانات التجهيز حالياً.' }, { status: 500 });
  }

  // Notify all admins immediately so they never miss a buyer submission
  const { data: adminRoles } = await auth.supabase
    .from('user_roles')
    .select('user_id')
    .in('role', ['super_admin', 'admin']);
  const adminIds = Array.from(
    new Set((adminRoles ?? []).map((r) => r.user_id as string).filter(Boolean))
  );

  if (adminIds.length > 0) {
    const title = previous
      ? `تحديث بيانات تجهيز الطلب #${orderRow.order_number}`
      : `وصلت بيانات تجهيز الطلب #${orderRow.order_number}`;
    const bodyText = `أرسل العميل بيانات تجهيز "${itemRow.title_snapshot}"${cleanEmail ? ` (${cleanEmail})` : ''}.`;
    await Promise.all([
      auth.supabase.from('notifications').insert(
        adminIds.map((uid) => ({
          user_id: uid,
          title_ar: title,
          body_ar: bodyText,
          category: 'order',
          action_href: '/admin',
        }))
      ),
      dispatchPushToUsers(auth.supabase, adminIds, {
        title,
        body: bodyText,
        category: 'order',
        action_href: '/admin',
        tag: `miza-onboarding-${orderRow.id}`,
      }),
    ]);
  }

  await logSecurityEvent(auth.supabase, req, {
    user_id: auth.userId,
    event_type: 'order_onboarding_submitted',
    severity: 'info',
    metadata: {
      order_id: orderRow.id,
      order_item_id,
      has_email: Boolean(cleanEmail),
      has_domain: Boolean(cleanDomain),
    },
  });

  return NextResponse.json({
    ok: true,
    submission: nextSubmission,
  });
}
