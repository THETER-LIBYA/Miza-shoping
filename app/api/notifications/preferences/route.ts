import { NextRequest, NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/security/guards';
import type { NotificationPreferences } from '@/types/zarnix';

const DEFAULT_PREFS: NotificationPreferences = {
  push_enabled: true,
  orders_enabled: true,
  wallet_enabled: true,
  security_enabled: true,
  promos_enabled: true,
  sound_enabled: true,
  vibration_enabled: true,
  biometric_lock_enabled: false,
  require_biometric_for_wallet: false,
  require_biometric_for_admin: false,
};

export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req, { requireSameOrigin: false });
  if (auth instanceof NextResponse) return auth;

  const { data, error } = await auth.supabase
    .from('notification_preferences')
    .select(
      'push_enabled, orders_enabled, wallet_enabled, security_enabled, promos_enabled, sound_enabled, vibration_enabled, biometric_lock_enabled, require_biometric_for_wallet, require_biometric_for_admin'
    )
    .eq('user_id', auth.userId)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ preferences: DEFAULT_PREFS, needsMigration: true });
  }

  return NextResponse.json({
    preferences: { ...DEFAULT_PREFS, ...(data ?? {}) },
    needsMigration: false,
  });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if (auth instanceof NextResponse) return auth;

  const body = (await req.json().catch(() => null)) as Partial<NotificationPreferences> | null;
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'بيانات الإعدادات غير صالحة.' }, { status: 400 });
  }

  const wantsBiometric =
    body.biometric_lock_enabled === true ||
    body.require_biometric_for_wallet === true ||
    body.require_biometric_for_admin === true;

  if (wantsBiometric) {
    const { count } = await auth.supabase
      .from('user_passkeys')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', auth.userId)
      .is('revoked_at', null);

    if ((count ?? 0) === 0) {
      return NextResponse.json(
        { error: 'يجب تسجيل جهاز بصمة واحد على الأقل قبل تفعيل الحماية بالبصمة.' },
        { status: 400 }
      );
    }
  }

  const allowedKeys: Array<keyof NotificationPreferences> = [
    'push_enabled',
    'orders_enabled',
    'wallet_enabled',
    'security_enabled',
    'promos_enabled',
    'sound_enabled',
    'vibration_enabled',
    'biometric_lock_enabled',
    'require_biometric_for_wallet',
    'require_biometric_for_admin',
  ];

  const patch: Record<string, unknown> = {
    user_id: auth.userId,
    updated_at: new Date().toISOString(),
  };

  for (const key of allowedKeys) {
    if (typeof body[key] === 'boolean') {
      patch[key] = body[key];
    }
  }

  const { data, error } = await auth.supabase
    .from('notification_preferences')
    .upsert(patch, { onConflict: 'user_id' })
    .select(
      'push_enabled, orders_enabled, wallet_enabled, security_enabled, promos_enabled, sound_enabled, vibration_enabled, biometric_lock_enabled, require_biometric_for_wallet, require_biometric_for_admin'
    )
    .single();

  if (error) {
    return NextResponse.json(
      { error: 'تعذر حفظ الإعدادات. تأكد من تنفيذ الترحيل 0005.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ preferences: { ...DEFAULT_PREFS, ...data } });
}
