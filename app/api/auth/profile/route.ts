import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  checkRateLimit,
  logSecurityEvent,
  requireAuthenticatedUser,
} from '@/lib/security/guards';

const PLACEHOLDER_CUSTOMER_NAME = 'عميل ميزا شوب';
const SYNTHETIC_EMAIL_SUFFIX = '@phone.miza.local';

function sanitizeSingleLineText(raw: string): string {
  // Remove ASCII control characters and collapse repeated whitespace
  return raw.replace(/[\u0000-\u001F\u007F]/g, '').replace(/\s+/g, ' ').trim();
}

const profileUpdateSchema = z
  .object({
    full_name: z
      .string()
      .max(120, 'الاسم طويل جداً (الحد الأقصى 100 حرف).')
      .optional(),
    email: z
      .string()
      .max(160, 'البريد الإلكتروني طويل جداً.')
      .optional(),
  })
  .strict();

export async function PATCH(req: NextRequest) {
  const auth = await requireAuthenticatedUser(req);
  if (auth instanceof NextResponse) return auth;

  const { supabase, userId, phone, email: authEmail } = auth;

  const limit = await checkRateLimit(supabase, `profile_upd:${userId}`, 15, 300, 300);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'تم تجاوز الحد المسموح لتعديل البيانات مؤقتاً. حاول بعد قليل.' },
      { status: 429 }
    );
  }

  const rawBody = await req.json().catch(() => null);
  const parsed = profileUpdateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'البيانات المدخلة غير صالحة.' },
      { status: 400 }
    );
  }

  const updates: { full_name?: string; email?: string | null } = {};

  if (parsed.data.full_name !== undefined) {
    const cleanName = sanitizeSingleLineText(parsed.data.full_name);
    if (cleanName.length > 100) {
      return NextResponse.json(
        { error: 'الاسم الكامل يجب ألا يتجاوز 100 حرف.' },
        { status: 400 }
      );
    }
    updates.full_name = cleanName;
  }

  if (parsed.data.email !== undefined) {
    const cleanEmail = sanitizeSingleLineText(parsed.data.email).toLowerCase();
    if (!cleanEmail) {
      updates.email = null;
    } else if (cleanEmail.endsWith(SYNTHETIC_EMAIL_SUFFIX)) {
      return NextResponse.json(
        { error: 'يرجى إدخال بريد إلكتروني شخصي صحيح.' },
        { status: 400 }
      );
    } else {
      const emailCheck = z.string().email().safeParse(cleanEmail);
      if (!emailCheck.success) {
        return NextResponse.json(
          { error: 'صيغة البريد الإلكتروني غير صحيحة.' },
          { status: 400 }
        );
      }
      updates.email = cleanEmail;
    }
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json(
      { error: 'لا توجد بيانات لتحديثها.' },
      { status: 400 }
    );
  }

  const { data: existingProfile } = await supabase
    .from('profiles')
    .select('id, phone, full_name, email')
    .eq('id', userId)
    .maybeSingle();

  let savedProfile: { id: string; full_name: string | null; phone: string | null; email: string | null } | null = null;

  if (existingProfile) {
    const { data, error } = await supabase
      .from('profiles')
      .update(updates)
      .eq('id', userId)
      .select('id, full_name, phone, email')
      .single();

    if (error) {
      return NextResponse.json(
        { error: 'تعذر حفظ بيانات الحساب حالياً. حاول مجدداً.' },
        { status: 500 }
      );
    }
    savedProfile = data;
  } else {
    const { data, error } = await supabase
      .from('profiles')
      .upsert(
        {
          id: userId,
          phone: phone || null,
          full_name: updates.full_name ?? '',
          email: updates.email !== undefined ? updates.email : null,
        },
        { onConflict: 'id' }
      )
      .select('id, full_name, phone, email')
      .single();

    if (error) {
      return NextResponse.json(
        { error: 'تعذر حفظ بيانات الحساب حالياً. حاول مجدداً.' },
        { status: 500 }
      );
    }
    savedProfile = data;
  }

  const { data: rolesRes } = await supabase
    .from('user_roles')
    .select('role')
    .eq('user_id', userId);

  const rawName = savedProfile?.full_name?.trim() || '';
  const profileIncomplete = !rawName || rawName === PLACEHOLDER_CUSTOMER_NAME;
  const displayEmail =
    savedProfile?.email && !savedProfile.email.endsWith(SYNTHETIC_EMAIL_SUFFIX)
      ? savedProfile.email
      : authEmail && !authEmail.endsWith(SYNTHETIC_EMAIL_SUFFIX)
        ? authEmail
        : undefined;

  await logSecurityEvent(supabase, req, {
    user_id: userId,
    event_type: 'profile_updated',
    severity: 'info',
    metadata: {
      has_name: !profileIncomplete,
      has_email: Boolean(displayEmail),
    },
  });

  return NextResponse.json({
    ok: true,
    user: {
      id: userId,
      full_name: profileIncomplete ? PLACEHOLDER_CUSTOMER_NAME : rawName,
      phone: savedProfile?.phone || phone || '',
      email: displayEmail,
      roles: (rolesRes ?? []).map((r) => r.role),
      profile_incomplete: profileIncomplete,
    },
  });
}
