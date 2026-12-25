import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import {
  checkRateLimit,
  requireAuthenticatedUser,
} from '@/lib/security/guards';
import { notifyStaff } from '@/lib/notifications-hub';
import {
  DEFAULT_USDT_CONFIG,
  USDT_REQUEST_PREFIX,
  getUsdtAddressForNetwork,
  loadUsdtConfig,
  normalizeUsdtRequest,
  usdtRequestKey,
  type UsdtTopupRequestRecord,
} from '@/lib/usdt-topup';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json(
      {
        config: DEFAULT_USDT_CONFIG,
        requests: [],
        configured: false,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const config = await loadUsdtConfig(supabase);

  // Only return the authenticated user's own requests if logged in
  const userAuth = await requireAuthenticatedUser(req);
  let myRequests: UsdtTopupRequestRecord[] = [];

  if (!(userAuth instanceof NextResponse) && userAuth.userId) {
    const { data: reqRows } = await supabase
      .from('app_settings')
      .select('value, updated_at')
      .like('key', `${USDT_REQUEST_PREFIX}%`)
      .filter('value->>user_id', 'eq', userAuth.userId)
      .order('updated_at', { ascending: false })
      .limit(20);

    myRequests = (reqRows ?? [])
      .map((r) => normalizeUsdtRequest(r.value))
      .filter((r): r is UsdtTopupRequestRecord => Boolean(r))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  return NextResponse.json(
    {
      configured: true,
      config: {
        enabled:
          config.enabled && (Boolean(config.trc20_address) || Boolean(config.bep20_address)),
        trc20_address: config.trc20_address,
        bep20_address: config.bep20_address,
        rate_lyd_per_usdt: config.rate_lyd_per_usdt,
        min_usdt: config.min_usdt,
        max_usdt: config.max_usdt,
        instructions_ar: config.instructions_ar,
      },
      requests: myRequests,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

const createRequestSchema = z.object({
  network: z.enum(['TRC20', 'BEP20']),
  amount_usdt: z.number().positive().max(500000),
  tx_hash: z
    .string()
    .trim()
    .min(12, 'يرجى إدخال معرّف التحويل (TxID) الصحيح.')
    .max(140)
    .regex(/^[a-zA-Z0-9_-]+$/, 'معرّف التحويل (TxID) يجب أن يحتوي على أحرف وأرقام فقط.'),
  sender_wallet: z.string().trim().max(120).optional().nullable(),
  note: z.string().trim().max(350).optional().nullable(),
});

export async function POST(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if (auth instanceof NextResponse) return auth;

  const rl = await checkRateLimit(auth.supabase, `usdt_req:${auth.userId}`, 6, 600, 600);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'تم إرسال عدة طلبات مؤخراً. يرجى الانتظار قليلاً قبل المحاولة مجدداً.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfter) } }
    );
  }

  const parsed = createRequestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'بيانات طلب الشحن غير مكتملة.' },
      { status: 400 }
    );
  }

  const config = await loadUsdtConfig(auth.supabase);
  const walletAddress = getUsdtAddressForNetwork(config, parsed.data.network);

  if (!config.enabled || !walletAddress) {
    return NextResponse.json(
      { error: 'خدمة شحن USDT عبر هذه الشبكة غير مفعّلة حالياً.' },
      { status: 400 }
    );
  }

  if (parsed.data.amount_usdt < config.min_usdt || parsed.data.amount_usdt > config.max_usdt) {
    return NextResponse.json(
      {
        error: `مبلغ الشحن يجب أن يكون بين ${config.min_usdt} و ${config.max_usdt} USDT.`,
      },
      { status: 400 }
    );
  }

  const cleanTxHash = parsed.data.tx_hash.trim();

  // Prevent duplicate submission of the exact same transaction hash
  const { data: existingRows } = await auth.supabase
    .from('app_settings')
    .select('key, value')
    .like('key', `${USDT_REQUEST_PREFIX}%`)
    .limit(500);

  const duplicate = (existingRows ?? []).some((row) => {
    const rec = normalizeUsdtRequest(row.value);
    return (
      rec &&
      rec.status !== 'rejected' &&
      rec.tx_hash.toLowerCase() === cleanTxHash.toLowerCase()
    );
  });

  if (duplicate) {
    return NextResponse.json(
      { error: 'معرّف التحويل (TxID) هذا مسجّل بالفعل في طلب سابق قيد المراجعة أو معتمد.' },
      { status: 409 }
    );
  }

  const nowIso = new Date().toISOString();
  const id = crypto.randomUUID();
  const amountUsdt = Number(parsed.data.amount_usdt.toFixed(2));
  const estimatedLyd = Number((amountUsdt * config.rate_lyd_per_usdt).toFixed(2));

  const record: UsdtTopupRequestRecord = {
    id,
    user_id: auth.userId,
    network: parsed.data.network,
    amount_usdt: amountUsdt,
    rate_lyd_per_usdt: config.rate_lyd_per_usdt,
    estimated_lyd: estimatedLyd,
    credited_lyd: null,
    wallet_address_used: walletAddress,
    tx_hash: cleanTxHash,
    sender_wallet: parsed.data.sender_wallet?.trim() || null,
    note: parsed.data.note?.trim() || null,
    status: 'pending',
    admin_note: null,
    reviewed_by: null,
    reviewed_at: null,
    credited_at: null,
    ledger_ref: null,
    created_at: nowIso,
    updated_at: nowIso,
  };

  const { error: insertErr } = await auth.supabase.from('app_settings').insert({
    key: usdtRequestKey(id),
    value: record,
    updated_at: nowIso,
  });

  if (insertErr) {
    return NextResponse.json({ error: 'تعذر حفظ طلب الشحن حالياً.' }, { status: 500 });
  }

  // Notify staff (in-app + Web Push) so admin reviews promptly
  const { data: profile } = await auth.supabase
    .from('profiles')
    .select('full_name, phone')
    .eq('id', auth.userId)
    .maybeSingle();
  const buyerLabel = profile?.full_name?.trim() || profile?.phone?.trim() || 'عميل';

  await notifyStaff(auth.supabase, {
    title: `طلب شحن كبير USDT (${amountUsdt} ${parsed.data.network})`,
    body: `${buyerLabel} · المعادل التقديري: ${estimatedLyd.toFixed(2)} د.ل — بانتظار مراجعة التحويل وشحن المحفظة.`,
    category: 'wallet',
    actionHref: '/admin?tab=usdt',
    tag: `miza-usdt-req-${id}`,
    insertInApp: true,
    sendPush: true,
    requireInteraction: true,
  }).catch(() => undefined);

  return NextResponse.json({ ok: true, request: record }, { status: 201 });
}
