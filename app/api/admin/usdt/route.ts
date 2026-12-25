import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireStaff, writeAuditLog } from '@/lib/admin-auth';
import { notifyUsers } from '@/lib/notifications-hub';
import {
  USDT_CONFIG_KEY,
  USDT_REQUEST_PREFIX,
  isValidBep20Address,
  isValidTrc20Address,
  loadUsdtConfig,
  normalizeUsdtRequest,
  usdtRequestKey,
  type UsdtTopupConfig,
  type UsdtTopupRequestRecord,
} from '@/lib/usdt-topup';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;

  const [config, reqRowsRes] = await Promise.all([
    loadUsdtConfig(auth.supabase),
    auth.supabase
      .from('app_settings')
      .select('key, value, updated_at')
      .like('key', `${USDT_REQUEST_PREFIX}%`)
      .order('updated_at', { ascending: false })
      .limit(200),
  ]);

  const rawRequests = (reqRowsRes.data ?? [])
    .map((r) => normalizeUsdtRequest(r.value))
    .filter((r): r is UsdtTopupRequestRecord => Boolean(r))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  const userIds = Array.from(new Set(rawRequests.map((r) => r.user_id).filter(Boolean)));
  const profileMap = new Map<string, { full_name?: string; phone?: string }>();

  if (userIds.length > 0) {
    const { data: profiles } = await auth.supabase
      .from('profiles')
      .select('id, full_name, phone')
      .in('id', userIds);
    for (const p of profiles ?? []) {
      profileMap.set(String(p.id), {
        full_name: p.full_name as string | undefined,
        phone: p.phone as string | undefined,
      });
    }
  }

  const requests = rawRequests.map((r) => ({
    ...r,
    profiles: profileMap.get(r.user_id) ?? null,
  }));

  const stats = requests.reduce(
    (acc, r) => {
      if (r.status === 'pending' || r.status === 'processing') {
        acc.pendingCount += 1;
        acc.pendingUsdt += r.amount_usdt;
      } else if (r.status === 'approved') {
        acc.approvedCount += 1;
        acc.approvedUsdt += r.amount_usdt;
        acc.approvedLyd += Number(r.credited_lyd ?? r.estimated_lyd ?? 0);
      } else if (r.status === 'rejected') {
        acc.rejectedCount += 1;
      }
      return acc;
    },
    {
      pendingCount: 0,
      pendingUsdt: 0,
      approvedCount: 0,
      approvedUsdt: 0,
      approvedLyd: 0,
      rejectedCount: 0,
    }
  );

  return NextResponse.json(
    { config, requests, stats },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

const configSchema = z.object({
  enabled: z.boolean(),
  trc20_address: z.string().trim().max(120),
  bep20_address: z.string().trim().max(120),
  rate_lyd_per_usdt: z.number().positive().max(100),
  min_usdt: z.number().min(1).max(50000),
  max_usdt: z.number().min(1).max(500000),
  instructions_ar: z.string().trim().min(5).max(600),
});

export async function PUT(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin']);
  if (auth instanceof NextResponse) return auth;

  const parsed = configSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'تأكد من صحة جميع الحقول وسعر الصرف والحد الأدنى والأقصى.' },
      { status: 400 }
    );
  }

  const { trc20_address, bep20_address, min_usdt, max_usdt, enabled } = parsed.data;

  if (trc20_address && !isValidTrc20Address(trc20_address)) {
    return NextResponse.json(
      { error: 'عنوان محفظة TRON (TRC20) غير صالح. يجب أن يبدأ بحرف T ويتكون من 34 خانة.' },
      { status: 400 }
    );
  }

  if (bep20_address && !isValidBep20Address(bep20_address)) {
    return NextResponse.json(
      { error: 'عنوان محفظة BNB (BEP20) غير صالح. يجب أن يبدأ بـ 0x ويتكون من 42 خانة.' },
      { status: 400 }
    );
  }

  if (enabled && !trc20_address && !bep20_address) {
    return NextResponse.json(
      { error: 'أدخل عنوان محفظة TRC20 أو BEP20 واحد على الأقل قبل تفعيل خدمة USDT.' },
      { status: 400 }
    );
  }

  if (max_usdt < min_usdt) {
    return NextResponse.json(
      { error: 'الحد الأقصى لمبلغ USDT يجب أن يكون أكبر من أو يساوي الحد الأدنى.' },
      { status: 400 }
    );
  }

  const nowIso = new Date().toISOString();
  const nextConfig: UsdtTopupConfig = {
    enabled,
    trc20_address,
    bep20_address,
    rate_lyd_per_usdt: Number(parsed.data.rate_lyd_per_usdt.toFixed(4)),
    min_usdt: Number(min_usdt.toFixed(2)),
    max_usdt: Number(max_usdt.toFixed(2)),
    instructions_ar: parsed.data.instructions_ar,
    updated_at: nowIso,
  };

  const { error } = await auth.supabase.from('app_settings').upsert(
    {
      key: USDT_CONFIG_KEY,
      value: nextConfig,
      updated_at: nowIso,
    },
    { onConflict: 'key' }
  );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await writeAuditLog(auth.supabase, {
    actor_id: auth.userId,
    action: 'usdt_settings_updated',
    target_table: 'app_settings',
    target_id: USDT_CONFIG_KEY,
    after_state: nextConfig,
  });

  return NextResponse.json({ ok: true, config: nextConfig });
}

const reviewSchema = z.object({
  id: z.string().uuid(),
  action: z.enum(['approve', 'reject']),
  credit_lyd: z.number().positive().max(500000).optional(),
  admin_note: z.string().trim().max(400).optional().nullable(),
});

export async function PATCH(req: NextRequest) {
  const auth = await requireStaff(req, ['super_admin', 'admin'], {
    requireBiometricIfEnabled: true,
  });
  if (auth instanceof NextResponse) return auth;

  const parsed = reviewSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'بيانات المراجعة غير صالحة.' }, { status: 400 });
  }

  if (parsed.data.action === 'approve' && !auth.userId) {
    return NextResponse.json(
      {
        error:
          'يتطلب اعتماد شحن USDT وشحن المحفظة وجود مدير واحد على الأقل في قائمة الأدوار والصلاحيات لتوثيق القيد المالي.',
      },
      { status: 400 }
    );
  }

  const key = usdtRequestKey(parsed.data.id);
  const { data: currentRow } = await auth.supabase
    .from('app_settings')
    .select('value')
    .eq('key', key)
    .maybeSingle();

  const current = normalizeUsdtRequest(currentRow?.value);
  if (!current) {
    return NextResponse.json({ error: 'طلب الشحن غير موجود.' }, { status: 404 });
  }

  if (current.status !== 'pending') {
    return NextResponse.json(
      { error: 'تمت معالجة هذا الطلب مسبقاً ولا يمكن تكرار العملية.' },
      { status: 409 }
    );
  }

  const nowIso = new Date().toISOString();

  if (parsed.data.action === 'reject') {
    const rejectNote = parsed.data.admin_note?.trim();
    if (!rejectNote || rejectNote.length < 3) {
      return NextResponse.json({ error: 'يرجى كتابة سبب واضح لرفض الطلب.' }, { status: 400 });
    }

    const updatedRejected: UsdtTopupRequestRecord = {
      ...current,
      status: 'rejected',
      admin_note: rejectNote,
      reviewed_by: auth.userId,
      reviewed_at: nowIso,
      updated_at: nowIso,
    };

    const { data: lockedRows, error: updErr } = await auth.supabase
      .from('app_settings')
      .update({ value: updatedRejected, updated_at: nowIso })
      .eq('key', key)
      .filter('value->>status', 'eq', 'pending')
      .select('key');

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 });
    }
    if (!lockedRows || lockedRows.length === 0) {
      return NextResponse.json({ error: 'تمت معالجة هذا الطلب بالفعل.' }, { status: 409 });
    }

    await Promise.allSettled([
      writeAuditLog(auth.supabase, {
        actor_id: auth.userId,
        action: 'usdt_topup_rejected',
        target_table: 'app_settings',
        target_id: parsed.data.id,
        reason: rejectNote,
        after_state: { amount_usdt: current.amount_usdt, network: current.network, tx_hash: current.tx_hash },
      }),
      notifyUsers(auth.supabase, [current.user_id], {
        title: `تعذر اعتماد طلب شحن USDT (${current.amount_usdt} ${current.network})`,
        body: `السبب: ${rejectNote}. يمكنك التواصل مع الدعم إذا كان لديك استفسار.`,
        category: 'wallet',
        actionHref: '/?tab=account&section=wallet',
        tag: `miza-usdt-rej-${current.id}`,
        insertInApp: true,
        sendPush: true,
      }),
    ]);

    return NextResponse.json({ ok: true, request: updatedRejected });
  }

  // Approve flow with atomic conditional lock so a request can NEVER be double-credited
  const processingRecord: UsdtTopupRequestRecord = {
    ...current,
    status: 'processing',
    updated_at: nowIso,
  };

  const { data: locked, error: lockErr } = await auth.supabase
    .from('app_settings')
    .update({ value: processingRecord, updated_at: nowIso })
    .eq('key', key)
    .filter('value->>status', 'eq', 'pending')
    .select('key');

  if (lockErr) {
    return NextResponse.json({ error: lockErr.message }, { status: 500 });
  }
  if (!locked || locked.length === 0) {
    return NextResponse.json(
      { error: 'هذا الطلب قيد المعالجة أو تم اعتماده مسبقاً.' },
      { status: 409 }
    );
  }

  const finalLyd = Number(
    (parsed.data.credit_lyd !== undefined ? parsed.data.credit_lyd : current.estimated_lyd).toFixed(2)
  );
  const reason = `شحن كبير USDT (${current.amount_usdt} ${current.network}) · Tx: ${current.tx_hash.slice(0, 18)}${
    parsed.data.admin_note?.trim() ? ` — ${parsed.data.admin_note.trim()}` : ''
  }`;

  const { data: rpcData, error: rpcErr } = await auth.supabase.rpc('atomic_admin_wallet_adjust', {
    p_actor_id: auth.userId,
    p_target_user_id: current.user_id,
    p_direction: 'credit',
    p_amount: finalLyd,
    p_reason: reason,
  });

  if (rpcErr) {
    // Revert lock back to pending so admin can safely retry
    await auth.supabase
      .from('app_settings')
      .update({ value: { ...current, status: 'pending', updated_at: new Date().toISOString() } })
      .eq('key', key);
    return NextResponse.json({ error: rpcErr.message || 'تعذر شحن المحفظة.' }, { status: 400 });
  }

  const adjustResult = (rpcData ?? {}) as { new_balance?: number; reference?: string };
  const finishedAt = new Date().toISOString();
  const approvedRecord: UsdtTopupRequestRecord = {
    ...current,
    status: 'approved',
    credited_lyd: finalLyd,
    admin_note: parsed.data.admin_note?.trim() || null,
    reviewed_by: auth.userId,
    reviewed_at: finishedAt,
    credited_at: finishedAt,
    ledger_ref: adjustResult.reference ?? null,
    updated_at: finishedAt,
  };

  await auth.supabase
    .from('app_settings')
    .update({ value: approvedRecord, updated_at: finishedAt })
    .eq('key', key);

  const newBalanceText =
    adjustResult.new_balance !== undefined
      ? ` رصيدك الحالي: ${Number(adjustResult.new_balance).toFixed(2)} د.ل.`
      : '';

  await Promise.allSettled([
    writeAuditLog(auth.supabase, {
      actor_id: auth.userId,
      action: 'usdt_topup_approved',
      target_table: 'app_settings',
      target_id: parsed.data.id,
      reason: parsed.data.admin_note?.trim() || undefined,
      after_state: {
        amount_usdt: current.amount_usdt,
        network: current.network,
        credited_lyd: finalLyd,
        tx_hash: current.tx_hash,
        ledger_ref: adjustResult.reference ?? null,
      },
    }),
    notifyUsers(auth.supabase, [current.user_id], {
      title: `تم اعتماد شحن USDT وإضافة ${finalLyd.toFixed(2)} د.ل`,
      body: `تمت مراجعة تحويلك (${current.amount_usdt} ${current.network}) وشحن محفظتك بنجاح.${newBalanceText}`,
      category: 'wallet',
      actionHref: '/?tab=account&section=wallet',
      tag: `miza-usdt-ok-${current.id}`,
      insertInApp: true,
      sendPush: true,
    }),
  ]);

  return NextResponse.json({
    ok: true,
    request: approvedRecord,
    newBalance: adjustResult.new_balance ?? null,
  });
}
