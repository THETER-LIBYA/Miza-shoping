import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { hashForLog, safeTimingEqual } from '@/lib/security/guards';

const DEFAULT_RESALA_BASE_URL = 'https://dev.resala.ly/api/v1';
const OTP_TTL_SECONDS = 300; // 5 minutes
const FALLBACK_HMAC_KEY = crypto.randomBytes(32).toString('hex');

export const OTP_CHALLENGE_COOKIE = 'zx_otp_cid';

export interface ResalaConfig {
  baseUrl: string;
  apiKey: string;
  templateId: string | null;
  senderName: string | null;
  serviceName: string;
  otpVarKey: string;
  mode: 'send_template' | 'pins';
}

function getOtpSigningSecret(): string {
  const envSecret =
    process.env.OTP_SIGNING_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.RESALA_API_KEY?.trim();
  return envSecret || FALLBACK_HMAC_KEY;
}

export function getResalaBaseUrl(): string {
  const raw = process.env.RESALA_API_BASE_URL?.trim() || DEFAULT_RESALA_BASE_URL;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return DEFAULT_RESALA_BASE_URL;
    }
    return raw.replace(/\/+$/, '');
  } catch {
    return DEFAULT_RESALA_BASE_URL;
  }
}

export function getResalaConfig(): ResalaConfig | null {
  const apiKey = process.env.RESALA_API_KEY?.trim();
  if (!apiKey) return null;

  const templateId = process.env.RESALA_SMS_TEMPLATE_ID?.trim() || null;
  const senderName =
    (
      process.env.RESALA_SENDER_NAME ??
      process.env.RESALA_SENDER ??
      process.env.RESALA_SENDER_ID
    )?.trim() || null;
  const serviceName = process.env.RESALA_SERVICE_NAME?.trim() || 'MIZA';
  const otpVarKey = process.env.RESALA_OTP_VAR?.trim() || '$1';

  return {
    baseUrl: getResalaBaseUrl(),
    apiKey,
    templateId,
    senderName,
    serviceName,
    otpVarKey,
    mode: templateId ? 'send_template' : 'pins',
  };
}

export function isResalaConfigured(): boolean {
  return Boolean(process.env.RESALA_API_KEY?.trim());
}

export function computeOtpDigest(challengeId: string, normalizedPhone: string, pin: string): string {
  return crypto
    .createHmac('sha256', getOtpSigningSecret())
    .update(`miza-otp:${challengeId}:${normalizedPhone}:${pin}`)
    .digest('hex');
}

export function buildOtpChallengeRecord(
  challengeId: string,
  normalizedPhone: string,
  pin: string
): string {
  const digest = computeOtpDigest(challengeId, normalizedPhone, pin);
  return `otp:${challengeId}:${digest}`;
}

export function generateSixDigitOtp(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

export async function sendResalaOtpSms(
  normalizedPhone: string
): Promise<
  | { ok: true; pin: string; mode: 'send_template' | 'pins'; providerId: string | null }
  | { ok: false; error: string; status: number }
> {
  const config = getResalaConfig();
  if (!config) {
    return {
      ok: false,
      status: 503,
      error: 'خدمة الرسائل غير مفعلة بعد. أضف RESALA_API_KEY في متغيرات البيئة.',
    };
  }

  const phoneDigits = normalizedPhone.replace(/\D/g, '');
  if (!/^2189[1-5]\d{7}$/.test(phoneDigits)) {
    return {
      ok: false,
      status: 400,
      error: 'الرجاء إدخال رقم هاتف ليبي صحيح بالصيغة المحلية أو الدولية.',
    };
  }

  if (config.mode === 'send_template' && config.templateId) {
    const pin = generateSixDigitOtp();
    const query = new URLSearchParams({ sms_template_id: config.templateId });
    if (config.senderName) query.set('sender', config.senderName);

    let resalaRes: Response;
    try {
      resalaRes = await fetch(`${config.baseUrl}/messages/send-template?${query.toString()}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          records: [
            {
              phone: phoneDigits,
              [config.otpVarKey]: pin,
            },
          ],
        }),
      });
    } catch {
      return {
        ok: false,
        status: 502,
        error: 'تعذر الاتصال بخادم Resala حالياً. يرجى المحاولة بعد قليل.',
      };
    }

    const resalaJson = (await resalaRes.json().catch(() => ({}))) as {
      request_id?: string;
      succeeded?: number;
      failed?: number;
      failed_numbers?: unknown[];
      invalid_numbers?: unknown[];
    };

    const hasFailures =
      !resalaRes.ok ||
      Number(resalaJson.failed ?? 0) > 0 ||
      (Array.isArray(resalaJson.failed_numbers) && resalaJson.failed_numbers.length > 0) ||
      (Array.isArray(resalaJson.invalid_numbers) && resalaJson.invalid_numbers.length > 0) ||
      (typeof resalaJson.succeeded === 'number' && resalaJson.succeeded < 1);

    if (hasFailures) {
      return {
        ok: false,
        status: resalaRes.status === 429 ? 429 : 502,
        error:
          resalaRes.status === 429
            ? 'تم تجاوز حد إرسال الرسائل مؤقتاً. يرجى المحاولة لاحقاً.'
            : 'تعذر إرسال رمز التحقق عبر Resala. تحقق من مفتاح API ومعرّف القالب ورصيد الحساب.',
      };
    }

    return {
      ok: true,
      pin,
      mode: 'send_template',
      providerId: typeof resalaJson.request_id === 'string' ? resalaJson.request_id : null,
    };
  }

  // Direct /pins endpoint (requires only RESALA_API_KEY + optional sender/service_name)
  const query = new URLSearchParams({
    service_name: config.serviceName,
    len: '6',
  });
  if (config.senderName) query.set('sender', config.senderName);

  let resalaRes: Response;
  try {
    resalaRes = await fetch(`${config.baseUrl}/pins?${query.toString()}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ phone: phoneDigits }),
    });
  } catch {
    return {
      ok: false,
      status: 502,
      error: 'تعذر الاتصال بخادم Resala حالياً. يرجى المحاولة بعد قليل.',
    };
  }

  const resalaJson = (await resalaRes.json().catch(() => ({}))) as {
    id?: string;
    pin?: string | number;
    error?: string;
    message?: string;
  };

  const pinStr = resalaJson.pin != null ? String(resalaJson.pin).trim() : '';
  if (!resalaRes.ok || !/^\d{6}$/.test(pinStr)) {
    return {
      ok: false,
      status: resalaRes.status === 429 ? 429 : 502,
      error:
        resalaRes.status === 429
          ? 'تم تجاوز حد إرسال الرسائل مؤقتاً. يرجى المحاولة لاحقاً.'
          : 'تعذر إرسال رمز التحقق عبر Resala. تحقق من مفتاح API واسم المرسل ورصيد الحساب.',
    };
  }

  return {
    ok: true,
    pin: pinStr,
    mode: 'pins',
    providerId: typeof resalaJson.id === 'string' ? resalaJson.id : null,
  };
}

export async function storeOtpChallenge(
  supabaseAdmin: SupabaseClient,
  normalizedPhone: string,
  pin: string
): Promise<{ ok: true; challengeId: string; expiresIn: number } | { ok: false; error: string }> {
  const phoneHash = hashForLog(normalizedPhone);
  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + OTP_TTL_SECONDS * 1000).toISOString();
  const challengeId = crypto.randomBytes(16).toString('hex');
  const challenge = buildOtpChallengeRecord(challengeId, normalizedPhone, pin);

  // Invalidate any previous unused OTP challenge for this phone number
  await supabaseAdmin
    .from('auth_challenges')
    .update({ consumed_at: nowIso })
    .eq('purpose', 'login')
    .eq('ip_hash', phoneHash)
    .like('challenge', 'otp:%')
    .is('consumed_at', null);

  const { error } = await supabaseAdmin.from('auth_challenges').insert({
    user_id: null,
    challenge,
    purpose: 'login',
    ip_hash: phoneHash,
    expires_at: expiresAt,
    consumed_at: null,
  });

  if (error) {
    return {
      ok: false,
      error: 'تعذر حفظ جلسة التحقق مؤقتاً. تأكد من تشغيل جداول قاعدة البيانات في Supabase.',
    };
  }

  return { ok: true, challengeId, expiresIn: OTP_TTL_SECONDS };
}

export async function verifyAndConsumeOtpChallenge(
  supabaseAdmin: SupabaseClient,
  normalizedPhone: string,
  submittedPin: string,
  challengeIdHint?: string | null
): Promise<{ ok: true } | { ok: false; reason: 'not_found' | 'mismatch' | 'expired' }> {
  const phoneHash = hashForLog(normalizedPhone);

  let query = supabaseAdmin
    .from('auth_challenges')
    .select('id, challenge, expires_at')
    .eq('purpose', 'login')
    .eq('ip_hash', phoneHash)
    .is('consumed_at', null)
    .order('created_at', { ascending: false })
    .limit(1);

  if (challengeIdHint && /^[a-f0-9]{32}$/.test(challengeIdHint)) {
    query = query.like('challenge', `otp:${challengeIdHint}:%`);
  } else {
    query = query.like('challenge', 'otp:%');
  }

  const { data: row, error } = await query.maybeSingle();
  if (error || !row || typeof row.challenge !== 'string') {
    return { ok: false, reason: 'not_found' };
  }

  const expiresMs = new Date(row.expires_at).getTime();
  if (!Number.isFinite(expiresMs) || expiresMs <= Date.now()) {
    await supabaseAdmin
      .from('auth_challenges')
      .update({ consumed_at: new Date().toISOString() })
      .eq('id', row.id)
      .is('consumed_at', null);
    return { ok: false, reason: 'expired' };
  }

  const parts = row.challenge.split(':');
  if (parts.length !== 3 || parts[0] !== 'otp') {
    return { ok: false, reason: 'not_found' };
  }
  const [, challengeId, storedDigest] = parts;
  if (!challengeId || !storedDigest) {
    return { ok: false, reason: 'not_found' };
  }

  const expectedDigest = computeOtpDigest(challengeId, normalizedPhone, submittedPin);
  if (!safeTimingEqual(storedDigest, expectedDigest)) {
    return { ok: false, reason: 'mismatch' };
  }

  // Atomic single-use consumption prevents concurrent replay
  const { data: consumed, error: consumeErr } = await supabaseAdmin
    .from('auth_challenges')
    .update({ consumed_at: new Date().toISOString() })
    .eq('id', row.id)
    .is('consumed_at', null)
    .select('id')
    .maybeSingle();

  if (consumeErr || !consumed) {
    return { ok: false, reason: 'not_found' };
  }

  return { ok: true };
}
