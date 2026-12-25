import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import {
  attachAdminGateCookie,
  clearAdminGateCookie,
  hasValidAdminGate,
  isAdminPasscodeConfigured,
  verifyAdminPasscode,
} from '@/lib/security/admin-gate';
import { checkRateLimit, getClientIp, hashForLog, logSecurityEvent, verifySameOrigin } from '@/lib/security/guards';

const unlockSchema = z.object({
  passcode: z.string().min(1, 'أدخل كلمة مرور الإدارة.').max(200),
});

export async function GET(req: NextRequest) {
  const passcodeConfigured = isAdminPasscodeConfigured();
  const unlocked = passcodeConfigured ? hasValidAdminGate(req) : false;
  return NextResponse.json({
    passcodeConfigured,
    unlocked,
  });
}

export async function POST(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json(
      { error: 'تم رفض الطلب لحماية بوابة الإدارة.' },
      { status: 403 }
    );
  }

  const supabase = getSupabaseAdminClient();
  const ipHash = hashForLog(getClientIp(req));
  const rate = await checkRateLimit(supabase, `admin_gate:${ipHash}`, 8, 300, 600);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `محاولات خاطئة متكررة. انتظر ${rate.retryAfter} ثانية ثم أعد المحاولة.` },
      { status: 429 }
    );
  }

  if (!isAdminPasscodeConfigured()) {
    return NextResponse.json(
      { error: 'كلمة مرور الإدارة (ADMIN_PASSCODE) غير مضبوطة في متغيرات البيئة على الخادم.' },
      { status: 503 }
    );
  }

  const parsed = unlockSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'يرجى إدخال كلمة مرور الإدارة.' },
      { status: 400 }
    );
  }

  if (!verifyAdminPasscode(parsed.data.passcode)) {
    await logSecurityEvent(supabase, req, {
      event_type: 'admin_gate_failed',
      severity: 'critical',
      metadata: { path: '/api/admin/gate' },
    });
    return NextResponse.json({ error: 'كلمة مرور الإدارة غير صحيحة.' }, { status: 401 });
  }

  await logSecurityEvent(supabase, req, {
    event_type: 'admin_gate_unlocked',
    severity: 'info',
    metadata: { path: '/api/admin/gate' },
  });

  const res = NextResponse.json({ ok: true, unlocked: true });
  attachAdminGateCookie(res);
  if (req.cookies.get('miza_ignore_analytics')?.value !== '0') {
    const secureAttr = process.env.NODE_ENV === 'production' ? '; Secure' : '';
    res.headers.append(
      'Set-Cookie',
      `miza_ignore_analytics=1; Path=/; Max-Age=31536000; SameSite=Lax${secureAttr}`
    );
  }
  return res;
}

export async function DELETE(req: NextRequest) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: 'مصدر الطلب غير موثوق.' }, { status: 403 });
  }
  const res = NextResponse.json({ ok: true, unlocked: false });
  clearAdminGateCookie(res);
  return res;
}
