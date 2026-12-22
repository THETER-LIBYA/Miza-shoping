import * as webpush from 'web-push';
import type { SupabaseClient } from '@supabase/supabase-js';
import { isSafeRelativeOrHttpUrl } from '@/lib/security/guards';

let vapidInitialized = false;

export function sanitizeVapidValue(raw?: string | null): string {
  if (!raw) return '';
  return raw.trim().replace(/^["']+|["']+$/g, '').trim();
}

export function getCleanVapidConfig(): {
  publicKey: string;
  privateKey: string;
  subject: string;
} {
  return {
    publicKey: sanitizeVapidValue(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY),
    privateKey: sanitizeVapidValue(process.env.VAPID_PRIVATE_KEY),
    subject: sanitizeVapidValue(process.env.VAPID_SUBJECT),
  };
}

export function isWebPushConfigured(): boolean {
  const { publicKey, privateKey, subject } = getCleanVapidConfig();
  return Boolean(publicKey && privateKey && subject);
}

function ensureVapid(): boolean {
  const { publicKey, privateKey, subject } = getCleanVapidConfig();
  if (!publicKey || !privateKey || !subject) return false;
  if (!vapidInitialized) {
    try {
      webpush.setVapidDetails(subject, publicKey, privateKey);
      vapidInitialized = true;
    } catch {
      return false;
    }
  }
  return true;
}

export interface PushPayload {
  title: string;
  body: string;
  category?: 'general' | 'order' | 'wallet' | 'security' | 'promo' | 'support';
  action_href?: string | null;
  tag?: string;
}

const PREF_KEY_MAP: Record<string, string> = {
  order: 'orders_enabled',
  wallet: 'wallet_enabled',
  security: 'security_enabled',
  promo: 'promos_enabled',
};

export async function dispatchPushToUsers(
  supabase: SupabaseClient,
  userIds: string[],
  payload: PushPayload
): Promise<{ sent: number; failed: number; skipped: number }> {
  if (!ensureVapid() || userIds.length === 0) {
    return { sent: 0, failed: 0, skipped: userIds.length };
  }

  const safeHref = isSafeRelativeOrHttpUrl(payload.action_href)
    ? payload.action_href!
    : '/?tab=account&section=notifications';
  const prefColumn = payload.category ? PREF_KEY_MAP[payload.category] : null;

  const [subsRes, prefsRes] = await Promise.all([
    supabase
      .from('push_subscriptions')
      .select('id, user_id, endpoint, p256dh, auth_secret, failure_count')
      .in('user_id', userIds)
      .eq('is_active', true),
    supabase
      .from('notification_preferences')
      .select('user_id, push_enabled, orders_enabled, wallet_enabled, security_enabled, promos_enabled, vibration_enabled')
      .in('user_id', userIds),
  ]);

  const subs = subsRes.data ?? [];
  if (subs.length === 0) return { sent: 0, failed: 0, skipped: userIds.length };

  const prefsMap = new Map<string, Record<string, unknown>>();
  for (const row of prefsRes.data ?? []) {
    prefsMap.set(row.user_id, row as Record<string, unknown>);
  }

  let sent = 0;
  let failed = 0;
  let skipped = 0;

  await Promise.all(
    subs.map(async (sub) => {
      const pref = prefsMap.get(sub.user_id);
      if (pref) {
        if (pref.push_enabled === false) {
          skipped += 1;
          return;
        }
        if (prefColumn && payload.category !== 'security' && pref[prefColumn] === false) {
          skipped += 1;
          return;
        }
      }

      const message = JSON.stringify({
        title: payload.title,
        body: payload.body,
        category: payload.category ?? 'general',
        action_href: safeHref,
        tag: payload.tag ?? `zarnix-${payload.category ?? 'general'}`,
        vibrate: pref?.vibration_enabled === false ? [] : [120, 60, 120],
        timestamp: Date.now(),
      });

      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth_secret } },
          message,
          { TTL: 86400 }
        );
        sent += 1;
        await supabase
          .from('push_subscriptions')
          .update({ last_success_at: new Date().toISOString(), failure_count: 0 })
          .eq('id', sub.id);
      } catch (err: unknown) {
        failed += 1;
        const statusCode =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        await supabase
          .from('push_subscriptions')
          .update({
            ...(statusCode === 404 || statusCode === 410 ? { is_active: false } : {}),
            failure_count: (sub.failure_count ?? 0) + 1,
          })
          .eq('id', sub.id);
      }
    })
  );

  return { sent, failed, skipped };
}
