import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { checkRateLimit, requireAuthenticatedUser } from '@/lib/security/guards';
import { notifyStaff } from '@/lib/notifications-hub';

const createTicketSchema = z.object({
  subject_ar: z.string().trim().min(3, 'يرجى كتابة عنوان واضح للتذكرة.').max(140),
  message_body: z.string().trim().min(4, 'يرجى كتابة تفاصيل رسالتك.').max(2000),
  order_id: z.string().uuid().nullable().optional(),
});

const replyTicketSchema = z.object({
  ticket_id: z.string().uuid(),
  message_body: z.string().trim().min(1, 'يرجى كتابة نص الرد.').max(2000),
});

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if (auth instanceof NextResponse) return auth;

  const rl = await checkRateLimit(auth.supabase, `ticket_create:${auth.userId}`, 8, 300, 300);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'تم تجاوز الحد المسموح به لفتح التذاكر مؤقتاً. انتظر قليلاً.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } }
    );
  }

  const parsed = createTicketSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'بيانات التذكرة غير صالحة.' },
      { status: 400 }
    );
  }

  let validatedOrderId: string | null = null;
  if (parsed.data.order_id) {
    const { data: ord } = await auth.supabase
      .from('orders')
      .select('id')
      .eq('id', parsed.data.order_id)
      .eq('user_id', auth.userId)
      .maybeSingle();
    if (ord?.id) validatedOrderId = ord.id;
  }

  const ticketNumber = `TK-${crypto.randomInt(100000, 999999)}`;
  const { data: ticket, error: ticketErr } = await auth.supabase
    .from('support_tickets')
    .insert({
      ticket_number: ticketNumber,
      user_id: auth.userId,
      order_id: validatedOrderId,
      subject_ar: parsed.data.subject_ar,
      status: 'open',
    })
    .select('id, ticket_number, subject_ar, status, priority, created_at')
    .single();

  if (ticketErr || !ticket) {
    return NextResponse.json({ error: 'تعذر فتح التذكرة حالياً.' }, { status: 500 });
  }

  const { error: msgErr } = await auth.supabase.from('support_messages').insert({
    ticket_id: ticket.id,
    sender_id: auth.userId,
    is_staff_reply: false,
    message_body: parsed.data.message_body,
  });

  if (msgErr) {
    return NextResponse.json({ error: 'تم فتح التذكرة لكن تعذر حفظ الرسالة.' }, { status: 500 });
  }

  const snippet = parsed.data.message_body.slice(0, 110);
  await notifyStaff(
    auth.supabase,
    {
      title: `تذكرة دعم جديدة #${ticket.ticket_number}`,
      body: `${parsed.data.subject_ar} — ${snippet}${parsed.data.message_body.length > 110 ? '...' : ''}`,
      category: 'support',
      actionHref: '/admin?tab=reviews',
      tag: `miza-staff-ticket-${ticket.id}`,
      insertInApp: true,
      sendPush: true,
    },
    ['super_admin', 'admin', 'support']
  );

  return NextResponse.json({ ok: true, ticket }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if (auth instanceof NextResponse) return auth;

  const rl = await checkRateLimit(auth.supabase, `ticket_reply:${auth.userId}`, 20, 120, 120);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'تم إرسال ردود متكررة بسرعة. يرجى الانتظار لحظات.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } }
    );
  }

  const parsed = replyTicketSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'بيانات الرد غير صالحة.' },
      { status: 400 }
    );
  }

  const { data: ticket } = await auth.supabase
    .from('support_tickets')
    .select('id, ticket_number, subject_ar, user_id, status')
    .eq('id', parsed.data.ticket_id)
    .eq('user_id', auth.userId)
    .maybeSingle();

  if (!ticket) {
    return NextResponse.json({ error: 'التذكرة غير موجودة أو لا تخص حسابك.' }, { status: 404 });
  }

  const { error: msgErr } = await auth.supabase.from('support_messages').insert({
    ticket_id: ticket.id,
    sender_id: auth.userId,
    is_staff_reply: false,
    message_body: parsed.data.message_body,
  });

  if (msgErr) {
    return NextResponse.json({ error: 'تعذر إرسال الرد حالياً.' }, { status: 500 });
  }

  const nowIso = new Date().toISOString();
  await auth.supabase
    .from('support_tickets')
    .update({
      ...(ticket.status === 'resolved' || ticket.status === 'closed' ? { status: 'open' } : {}),
      updated_at: nowIso,
    })
    .eq('id', ticket.id);

  const snippet = parsed.data.message_body.slice(0, 110);
  await notifyStaff(
    auth.supabase,
    {
      title: `رد عميل جديد على تذكرة #${ticket.ticket_number}`,
      body: `${ticket.subject_ar}: ${snippet}${parsed.data.message_body.length > 110 ? '...' : ''}`,
      category: 'support',
      actionHref: '/admin?tab=reviews',
      tag: `miza-staff-ticket-reply-${ticket.id}-${Date.now()}`,
      insertInApp: true,
      sendPush: true,
    },
    ['super_admin', 'admin', 'support']
  );

  return NextResponse.json({ ok: true });
}
