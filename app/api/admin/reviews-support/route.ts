import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireStaff, writeAuditLog } from '@/lib/admin-auth';

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin', 'support']);
  if (auth instanceof NextResponse) return auth;

  const [reviewsRes, ticketsRes] = await Promise.all([
    auth.supabase
      .from('reviews')
      .select('*, products(title_ar), profiles(full_name)')
      .order('created_at', { ascending: false })
      .limit(120),
    auth.supabase
      .from('support_tickets')
      .select('*, profiles(full_name, phone), support_messages(*)')
      .order('created_at', { ascending: false })
      .limit(120),
  ]);

  if (reviewsRes.error || ticketsRes.error) {
    return NextResponse.json(
      { error: reviewsRes.error?.message || ticketsRes.error?.message || 'تعذر جلب البيانات.' },
      { status: 500 }
    );
  }

  const tickets = (ticketsRes.data ?? []).map((t) => ({
    ...t,
    support_messages: [...((t.support_messages as Array<{ created_at: string }>) ?? [])].sort((a, b) =>
      a.created_at.localeCompare(b.created_at)
    ),
  }));

  return NextResponse.json({
    reviews: reviewsRes.data ?? [],
    tickets,
  });
}

const patchSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('review_visibility'),
    review_id: z.string().uuid(),
    is_visible: z.boolean(),
  }),
  z.object({
    kind: z.literal('ticket_status'),
    ticket_id: z.string().uuid(),
    status: z.enum(['open', 'in_progress', 'resolved', 'closed']),
  }),
  z.object({
    kind: z.literal('ticket_reply'),
    ticket_id: z.string().uuid(),
    message_body: z.string().min(2).max(2000),
    status: z.enum(['open', 'in_progress', 'resolved', 'closed']).optional(),
  }),
]);

export async function PATCH(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin', 'support']);
  if (auth instanceof NextResponse) return auth;
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'بيانات غير صالحة.' }, { status: 400 });

  if (parsed.data.kind === 'review_visibility') {
    const { error } = await auth.supabase
      .from('reviews')
      .update({ is_visible: parsed.data.is_visible })
      .eq('id', parsed.data.review_id);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    await writeAuditLog(auth.supabase, {
      actor_id: auth.userId,
      action: parsed.data.is_visible ? 'review_shown' : 'review_hidden',
      target_table: 'reviews',
      target_id: parsed.data.review_id,
    });
    return NextResponse.json({ ok: true });
  }

  if (parsed.data.kind === 'ticket_status') {
    const { error } = await auth.supabase
      .from('support_tickets')
      .update({ status: parsed.data.status, updated_at: new Date().toISOString() })
      .eq('id', parsed.data.ticket_id);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    await writeAuditLog(auth.supabase, {
      actor_id: auth.userId,
      action: 'ticket_status_updated',
      target_table: 'support_tickets',
      target_id: parsed.data.ticket_id,
      after_state: { status: parsed.data.status },
    });
    return NextResponse.json({ ok: true });
  }

  if (!auth.userId) {
    return NextResponse.json(
      { error: 'لإرسال رد على تذاكر الدعم، يرجى تعيين مدير واحد على الأقل في قسم الأدوار والصلاحيات.' },
      { status: 400 }
    );
  }

  const { error: msgErr } = await auth.supabase.from('support_messages').insert({
    ticket_id: parsed.data.ticket_id,
    sender_id: auth.userId,
    is_staff_reply: true,
    message_body: parsed.data.message_body,
  });
  if (msgErr) return NextResponse.json({ error: msgErr.message }, { status: 400 });

  if (parsed.data.status) {
    await auth.supabase
      .from('support_tickets')
      .update({ status: parsed.data.status, updated_at: new Date().toISOString() })
      .eq('id', parsed.data.ticket_id);
  }

  await writeAuditLog(auth.supabase, {
    actor_id: auth.userId,
    action: 'ticket_reply',
    target_table: 'support_tickets',
    target_id: parsed.data.ticket_id,
  });

  const { data: ticket } = await auth.supabase
    .from('support_tickets')
    .select('user_id, ticket_number')
    .eq('id', parsed.data.ticket_id)
    .single();
  if (ticket) {
    await auth.supabase.from('notifications').insert({
      user_id: ticket.user_id,
      title_ar: 'رد جديد من الدعم الفني',
      body_ar: `تم الرد على تذكرتك رقم ${ticket.ticket_number}.`,
      category: 'support',
      action_href: '/?tab=account&section=support',
    });
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;
  const reviewId = req.nextUrl.searchParams.get('review_id');
  if (!reviewId) return NextResponse.json({ error: 'معرّف التقييم مطلوب.' }, { status: 400 });
  const { error } = await auth.supabase.from('reviews').delete().eq('id', reviewId);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await writeAuditLog(auth.supabase, {
    actor_id: auth.userId,
    action: 'review_deleted',
    target_table: 'reviews',
    target_id: reviewId,
  });
  return NextResponse.json({ ok: true });
}
