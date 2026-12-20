import { NextResponse } from 'next/server';
import { getEnabledMyPayMethods, isMyPayConfigured } from '@/lib/mypay';
import { isSupabasePublicConfigured } from '@/lib/supabase/client';
import { isWebPushConfigured } from '@/lib/web-push';

export async function GET() {
  const supabaseConfigured =
    isSupabasePublicConfigured() && Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
  const resalaConfigured = Boolean(
    process.env.RESALA_API_KEY &&
      process.env.RESALA_SMS_TEMPLATE_ID &&
      process.env.SEND_SMS_HOOK_SECRET
  );
  const mypayConfigured = isMyPayConfigured();
  const enabledPaymentMethods = mypayConfigured ? getEnabledMyPayMethods() : [];
  const pushConfigured = isWebPushConfigured();
  const vapidPublicKey = pushConfigured ? process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null : null;
  const webauthnReady = supabaseConfigured;

  const missingEnvVars: string[] = [];
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) missingEnvVars.push('NEXT_PUBLIC_SUPABASE_URL');
  if (!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) missingEnvVars.push('NEXT_PUBLIC_SUPABASE_ANON_KEY');
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) missingEnvVars.push('SUPABASE_SERVICE_ROLE_KEY');
  if (!process.env.RESALA_API_KEY) missingEnvVars.push('RESALA_API_KEY');
  if (!process.env.RESALA_SMS_TEMPLATE_ID) missingEnvVars.push('RESALA_SMS_TEMPLATE_ID');
  if (!process.env.SEND_SMS_HOOK_SECRET) missingEnvVars.push('SEND_SMS_HOOK_SECRET');
  if (!process.env.MYPAY_BASE_URL) missingEnvVars.push('MYPAY_BASE_URL');
  if (!process.env.MYPAY_CLIENT_ID) missingEnvVars.push('MYPAY_CLIENT_ID');
  if (!process.env.MYPAY_CLIENT_SECRET) missingEnvVars.push('MYPAY_CLIENT_SECRET');
  if (!process.env.MYPAY_WEBHOOK_SECRET) missingEnvVars.push('MYPAY_WEBHOOK_SECRET');
  if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) missingEnvVars.push('NEXT_PUBLIC_VAPID_PUBLIC_KEY');
  if (!process.env.VAPID_PRIVATE_KEY) missingEnvVars.push('VAPID_PRIVATE_KEY');
  if (!process.env.VAPID_SUBJECT) missingEnvVars.push('VAPID_SUBJECT');

  return NextResponse.json({
    supabaseConfigured,
    resalaConfigured,
    mypayConfigured,
    enabledPaymentMethods,
    pushConfigured,
    vapidPublicKey,
    webauthnReady,
    missingEnvVars,
  });
}
