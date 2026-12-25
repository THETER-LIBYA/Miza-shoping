import crypto from 'node:crypto';
import * as webpush from 'web-push';
import type { SupabaseClient } from '@supabase/supabase-js';
import { isSafeRelativeOrHttpUrl } from '@/lib/security/guards';

let vapidInitializedKey = '';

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

export function ensureVapid(): boolean {
  const { publicKey, privateKey, subject } = getCleanVapidConfig();
  if (!publicKey || !privateKey || !subject) return false;
  const fingerprint = `${subject}|${publicKey}|${privateKey}`;
  if (vapidInitializedKey !== fingerprint) {
    try {
      webpush.setVapidDetails(subject, publicKey, privateKey);
      vapidInitializedKey = fingerprint;
    } catch {
      return false;
    }
  }
  return true;
}

export type NotificationCategory =
  | 'general'
  | 'order'
  | 'wallet'
  | 'security'
  | 'promo'
  | 'support';

export interface PushPayload {
  title: string;
  body: string;
  category?: NotificationCategory;
  action_href?: string | null;
  tag?: string;
  requireInteraction?: boolean;
  forcePush?: boolean;
}

export interface PushDispatchResult {
  sent: number;
  failed: number;
  skipped: number;
  totalDevices: number;
  configured: boolean;
  deliveredEndpoints?: string[];
}

const PREF_KEY_MAP: Record<string, string> = {
  order: 'orders_enabled',
  wallet: 'wallet_enabled',
  security: 'security_enabled',
  promo: 'promos_enabled',
  support: 'orders_enabled',
};

const HIGH_PRIORITY_CATEGORIES = new Set<NotificationCategory>([
  'order',
  'wallet',
  'security',
  'support',
]);

export async function dispatchPushToUsers(
  supabase: SupabaseClient,
  userIds: string[],
  payload: PushPayload
): Promise<PushDispatchResult> {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  const configured = ensureVapid();
  if (!configured || uniqueIds.length === 0) {
    return {
      sent: 0,
      failed: 0,
      skipped: uniqueIds.length,
      totalDevices: 0,
      configured,
    };
  }

  const category: NotificationCategory = payload.category ?? 'general';
  const safeHref = isSafeRelativeOrHttpUrl(payload.action_href)
    ? payload.action_href!
    : '/?tab=account&section=notifications';
  const prefColumn = PREF_KEY_MAP[category] ?? null;
  const isHighPriority = HIGH_PRIORITY_CATEGORIES.has(category);

  const [subsRes, prefsRes] = await Promise.all([
    supabase
      .from('push_subscriptions')
      .select('id, user_id, endpoint, p256dh, auth_secret, failure_count')
      .in('user_id', uniqueIds)
      .eq('is_active', true),
    supabase
      .from('notification_preferences')
      .select(
        'user_id, push_enabled, orders_enabled, wallet_enabled, security_enabled, promos_enabled, vibration_enabled'
      )
      .in('user_id', uniqueIds),
  ]);

  const subs = subsRes.data ?? [];
  if (subs.length === 0) {
    return {
      sent: 0,
      failed: 0,
      skipped: uniqueIds.length,
      totalDevices: 0,
      configured: true,
    };
  }

  const prefsMap = new Map<string, Record<string, unknown>>();
  for (const row of prefsRes.data ?? []) {
    prefsMap.set(row.user_id, row as Record<string, unknown>);
  }

  const eventTag = payload.tag?.trim() || `miza-${category}-${crypto.randomUUID()}`;
  const requireInteraction =
    payload.requireInteraction ?? (isHighPriority && category !== 'general');

  let sent = 0;
  let failed = 0;
  let skipped = 0;
  const deliveredEndpoints: string[] = [];

  await Promise.all(
    subs.map(async (sub) => {
      const pref = prefsMap.get(sub.user_id);
      if (!payload.forcePush && category !== 'security' && pref) {
        if (pref.push_enabled === false) {
          skipped += 1;
          return;
        }
        if (prefColumn && pref[prefColumn] === false) {
          skipped += 1;
          return;
        }
      }

      const message = JSON.stringify({
        title: payload.title,
        body: payload.body,
        category,
        action_href: safeHref,
        tag: eventTag,
        requireInteraction,
        vibrate: pref?.vibration_enabled === false ? [] : [140, 70, 140],
        timestamp: Date.now(),
      });

      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth_secret } },
          message,
          {
            TTL: 86400,
            urgency: isHighPriority ? 'high' : 'normal',
          }
        );
        sent += 1;
        deliveredEndpoints.push(sub.endpoint);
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
        const nextFailureCount = (sub.failure_count ?? 0) + 1;
        const shouldDeactivate = statusCode === 404 || statusCode === 410 || nextFailureCount >= 6;
        await supabase
          .from('push_subscriptions')
          .update({
            ...(shouldDeactivate ? { is_active: false } : {}),
            failure_count: nextFailureCount,
          })
          .eq('id', sub.id);
      }
    })
  );

  return {
    sent,
    failed,
    skipped,
    totalDevices: subs.length,
    configured: true,
    deliveredEndpoints,
  };
}
