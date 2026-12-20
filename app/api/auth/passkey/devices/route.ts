import { NextRequest, NextResponse } from 'next/server';
import { logSecurityEvent, requireAuthenticatedUser } from '@/lib/security/guards';

export async function GET(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req, { requireSameOrigin: false });
  if (auth instanceof NextResponse) return auth;

  const { data, error } = await auth.supabase
    .from('user_passkeys')
    .select('id, device_name, device_type, backed_up, transports, created_at, last_used_at')
    .eq('user_id', auth.userId)
    .is('revoked_at', null)
    .order('created_at', { ascending: false });

  if (error) {
    return NextResponse.json({ devices: [], needsMigration: true });
  }

  return NextResponse.json({ devices: data ?? [], needsMigration: false });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if (auth instanceof NextResponse) return auth;

  const body = (await req.json().catch(() => null)) as { id?: string; device_name?: string } | null;
  if (!body?.id || !body?.device_name?.trim()) {
    return NextResponse.json({ error: 'اسم الجهاز ومعرّفه مطلوبان.' }, { status: 400 });
  }

  const cleanName = body.device_name.trim().slice(0, 64);
  const { data, error } = await auth.supabase
    .from('user_passkeys')
    .update({ device_name: cleanName })
    .eq('id', body.id)
    .eq('user_id', auth.userId)
    .is('revoked_at', null)
    .select('id, device_name, device_type, backed_up, transports, created_at, last_used_at')
    .single();

  if (error || !data) {
    return NextResponse.json({ error: 'تعذر تحديث اسم الجهاز.' }, { status: 404 });
  }

  return NextResponse.json({ device: data });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if (auth instanceof NextResponse) return auth;

  const id = req.nextUrl.searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'معرّف الجهاز مطلوب.' }, { status: 400 });
  }

  const { error } = await auth.supabase
    .from('user_passkeys')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', auth.userId)
    .is('revoked_at', null);

  if (error) {
    return NextResponse.json({ error: 'تعذر إلغاء الجهاز.' }, { status: 500 });
  }

  const { count } = await auth.supabase
    .from('user_passkeys')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', auth.userId)
    .is('revoked_at', null);

  if ((count ?? 0) === 0) {
    await auth.supabase
      .from('notification_preferences')
      .upsert(
        {
          user_id: auth.userId,
          biometric_lock_enabled: false,
          require_biometric_for_wallet: false,
          require_biometric_for_admin: false,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      );
  }

  await logSecurityEvent(auth.supabase, req, {
    user_id: auth.userId,
    event_type: 'passkey_revoked',
    severity: 'warning',
    metadata: { passkey_id: id, remaining: count ?? 0 },
  });

  return NextResponse.json({ ok: true, remaining: count ?? 0 });
}
