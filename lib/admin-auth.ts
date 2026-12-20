import { NextRequest, NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { AppRole } from '@/types/zarnix';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { extractBearerOrCookieToken } from '@/lib/security/session-cookies';
import { logSecurityEvent, verifySameOrigin } from '@/lib/security/guards';
import { hasValidStepUp } from '@/lib/security/step-up';
import { hasValidAdminGate, isAdminPasscodeConfigured } from '@/lib/security/admin-gate';

export interface StaffAuthResult {
  supabase: SupabaseClient;
  userId: string | null;
  roles: AppRole[];
  authMode: 'staff_user' | 'passcode_gate';
}

export async function requireStaff(
  req: NextRequest,
  allowedRoles: AppRole[] = ['super_admin', 'admin', 'support'],
  opts?: { requireBiometricIfEnabled?: boolean }
): Promise<StaffAuthResult | NextResponse> {
  if (!verifySameOrigin(req)) {
    return NextResponse.json(
      { error: 'تم رفض الطلب لحماية لوحة التحكم (مصدر الطلب غير موثوق).' },
      { status: 403 }
    );
  }

  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return NextResponse.json(
      { configured: false, error: 'قاعدة البيانات Supabase غير متصلة بعد. أضف متغيرات البيئة أولاً.' },
      { status: 503 }
    );
  }

  const gateConfigured = isAdminPasscodeConfigured();
  const gateValid = gateConfigured ? hasValidAdminGate(req) : false;

  if (gateConfigured && !gateValid) {
    return NextResponse.json(
      { error: 'مطلوب فتح بوابة الإدارة بكلمة المرور أولاً.', code: 'ADMIN_GATE_LOCKED' },
      { status: 401 }
    );
  }

  const { token } = extractBearerOrCookieToken(req);
  if (token) {
    const { data: userData, error: userErr } = await supabase.auth.getUser(token);
    if (!userErr && userData.user) {
      const [profileRes, roleRes] = await Promise.all([
        supabase.from('profiles').select('is_blocked').eq('id', userData.user.id).maybeSingle(),
        supabase.from('user_roles').select('role').eq('user_id', userData.user.id),
      ]);

      if (profileRes.data?.is_blocked) {
        await logSecurityEvent(supabase, req, {
          user_id: userData.user.id,
          event_type: 'admin_blocked_user_attempt',
          severity: 'critical',
          metadata: { path: req.nextUrl.pathname },
        });
        return NextResponse.json({ error: 'هذا الحساب الإداري موقوف.' }, { status: 403 });
      }

      const roles = (roleRes.data ?? []).map((r) => r.role as AppRole);
      const authorized = roles.some((r) => allowedRoles.includes(r));
      if (authorized) {
        if (opts?.requireBiometricIfEnabled) {
          const { data: prefs } = await supabase
            .from('notification_preferences')
            .select('require_biometric_for_admin')
            .eq('user_id', userData.user.id)
            .maybeSingle();
          if (prefs?.require_biometric_for_admin && !hasValidStepUp(req, userData.user.id, 'admin')) {
            return NextResponse.json(
              {
                error: 'تتطلب هذه العملية الإدارية الحساسة التحقق بالبصمة أولاً.',
                code: 'BIOMETRIC_STEP_UP_REQUIRED',
                purpose: 'admin',
              },
              { status: 428 }
            );
          }
        }
        return { supabase, userId: userData.user.id, roles, authMode: 'staff_user' };
      }

      if (!gateValid) {
        await logSecurityEvent(supabase, req, {
          user_id: userData.user.id,
          event_type: 'admin_unauthorized_access',
          severity: 'critical',
          metadata: { path: req.nextUrl.pathname, roles },
        });
        return NextResponse.json({ error: 'ليس لديك صلاحية تنفيذ هذه العملية.' }, { status: 403 });
      }
    } else if (!gateValid) {
      await logSecurityEvent(supabase, req, {
        event_type: 'admin_invalid_token',
        severity: 'warning',
        metadata: { path: req.nextUrl.pathname },
      });
      return NextResponse.json({ error: 'جلسة الدخول غير صالحة أو منتهية.' }, { status: 401 });
    }
  }

  if (gateValid) {
    const { data: primaryStaff } = await supabase
      .from('user_roles')
      .select('user_id, role')
      .in('role', ['super_admin', 'admin'])
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    return {
      supabase,
      userId: primaryStaff?.user_id ?? null,
      roles: ['super_admin'],
      authMode: 'passcode_gate',
    };
  }

  return NextResponse.json({ error: 'مطلوب تسجيل دخول إداري.' }, { status: 401 });
}

export async function writeAuditLog(
  supabase: SupabaseClient,
  entry: {
    actor_id: string | null;
    action: string;
    target_table: string;
    target_id?: string | null;
    reason?: string | null;
    before_state?: unknown;
    after_state?: unknown;
  }
) {
  await supabase.from('admin_audit_logs').insert({
    actor_id: entry.actor_id ?? null,
    action: entry.action,
    target_table: entry.target_table,
    target_id: entry.target_id ?? null,
    reason: entry.reason ?? null,
    before_state: entry.before_state ?? null,
    after_state: entry.after_state ?? null,
  });
}
