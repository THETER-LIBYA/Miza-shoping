import crypto from 'node:crypto';
import * as webpush from 'web-push';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { isSafeRelativeOrHttpUrl } from '@/lib/security/guards';
import {
  ensureVapid,
  type NotificationCategory,
  type PushDispatchResult,
} from '@/lib/web-push';

export const ADMIN_PUSH_SETTINGS_KEY = 'admin_push_subscriptions';
const MAX_ADMIN_PUSH_DEVICES = 25;

export interface AdminPushDevice {
  endpoint: string;
  p256dh: string;
  auth_secret: string;
  device_label: string;
  user_agent: string;
  origin?: string | null;
  is_active: boolean;
  failure_count: number;
  created_at: string;
  updated_at: string;
  last_success_at?: string | null;
}

function normalizeDevice(raw: unknown): AdminPushDevice | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const endpoint = typeof o.endpoint === 'string' ? o.endpoint.trim() : '';
  const p256dh = typeof o.p256dh === 'string' ? o.p256dh.trim() : '';
  const authSecret = typeof o.auth_secret === 'string' ? o.auth_secret.trim() : '';
  if (!endpoint || !p256dh || !authSecret) return null;
  try {
    if (new URL(endpoint).protocol !== 'https:') return null;
  } catch {
    return null;
  }
  const now = new Date().toISOString();
  return {
    endpoint,
    p256dh,
    auth_secret: authSecret,
    device_label: typeof o.device_label === 'string' ? o.device_label.trim().slice(0, 64) : 'جهاز إدارة',
    user_agent: typeof o.user_agent === 'string' ? o.user_agent.trim().slice(0, 200) : '',
    origin: typeof o.origin === 'string' ? o.origin.trim().slice(0, 120) : null,
    is_active: o.is_active !== false,
    failure_count: Number.isFinite(Number(o.failure_count)) ? Math.max(0, Number(o.failure_count)) : 0,
    created_at: typeof o.created_at === 'string' ? o.created_at : now,
    updated_at: typeof o.updated_at === 'string' ? o.updated_at : now,
    last_success_at: typeof o.last_success_at === 'string' ? o.last_success_at : null,
  };
}

export async function loadAdminPushDevices(supabase: SupabaseClient): Promise<AdminPushDevice[]> {
  const db = getSupabaseAdminClient() ?? supabase;
  try {
    const { data } = await db
      .from('app_settings')
      .select('value')
      .eq('key', ADMIN_PUSH_SETTINGS_KEY)
      .maybeSingle();
    const list = (data?.value as { devices?: unknown[] } | null)?.devices;
    if (!Array.isArray(list)) return [];
    return list
      .map((d) => normalizeDevice(d))
      .filter((d): d is AdminPushDevice => Boolean(d));
  } catch {
    return [];
  }
}

async function saveAdminPushDevices(
  supabase: SupabaseClient,
  devices: AdminPushDevice[]
): Promise<{ error: string | null }> {
  const db = getSupabaseAdminClient() ?? supabase;
  const trimmed = devices
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .slice(0, MAX_ADMIN_PUSH_DEVICES);

  const { error } = await db.from('app_settings').upsert(
    {
      key: ADMIN_PUSH_SETTINGS_KEY,
      value: {
        devices: trimmed,
        updated_at: new Date().toISOString(),
      },
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'key' }
  );
  return { error: error ? error.message : null };
}

export async function upsertAdminPushDevice(
  supabase: SupabaseClient,
  input: {
    endpoint: string;
    p256dh: string;
    auth_secret: string;
    device_label: string;
    user_agent: string;
    origin?: string | null;
  }
): Promise<{ error: string | null; totalActive: number }> {
  const existing = await loadAdminPushDevices(supabase);
  const now = new Date().toISOString();
  const idx = existing.findIndex((d) => d.endpoint === input.endpoint);

  if (idx >= 0) {
    existing[idx] = {
      ...existing[idx],
      p256dh: input.p256dh,
      auth_secret: input.auth_secret,
      device_label: input.device_label || existing[idx].device_label,
      user_agent: input.user_agent || existing[idx].user_agent,
      origin: input.origin ?? existing[idx].origin ?? null,
      is_active: true,
      failure_count: 0,
      updated_at: now,
    };
  } else {
    existing.unshift({
      endpoint: input.endpoint,
      p256dh: input.p256dh,
      auth_secret: input.auth_secret,
      device_label: input.device_label || 'جهاز إدارة',
      user_agent: input.user_agent,
      origin: input.origin ?? null,
      is_active: true,
      failure_count: 0,
      created_at: now,
      updated_at: now,
      last_success_at: null,
    });
  }

  const saved = await saveAdminPushDevices(supabase, existing);
  const totalActive = existing.filter((d) => d.is_active).length;
  return { error: saved.error, totalActive };
}

export async function deactivateAdminPushDevice(
  supabase: SupabaseClient,
  endpoint: string
): Promise<void> {
  const existing = await loadAdminPushDevices(supabase);
  const idx = existing.findIndex((d) => d.endpoint === endpoint);
  if (idx < 0) return;
  existing[idx] = {
    ...existing[idx],
    is_active: false,
    updated_at: new Date().toISOString(),
  };
  await saveAdminPushDevices(supabase, existing);
}

export async function dispatchPushToAdminDevices(
  supabase: SupabaseClient,
  payload: {
    title: string;
    body: string;
    category?: NotificationCategory;
    action_href?: string | null;
    tag?: string;
    requireInteraction?: boolean;
  },
  excludeEndpoints?: Set<string>
): Promise<PushDispatchResult> {
  const configured = ensureVapid();
  if (!configured) {
    return { sent: 0, failed: 0, skipped: 0, totalDevices: 0, configured: false };
  }

  const allDevices = await loadAdminPushDevices(supabase);
  const activeDevices = allDevices.filter((d) => d.is_active);
  if (activeDevices.length === 0) {
    return { sent: 0, failed: 0, skipped: 0, totalDevices: 0, configured: true };
  }

  const targets = activeDevices.filter((d) => !excludeEndpoints?.has(d.endpoint));
  if (targets.length === 0) {
    return {
      sent: 0,
      failed: 0,
      skipped: activeDevices.length,
      totalDevices: 0,
      configured: true,
    };
  }

  const category: NotificationCategory = payload.category ?? 'order';
  const safeHref = isSafeRelativeOrHttpUrl(payload.action_href)
    ? payload.action_href!
    : '/admin';
  const eventTag = payload.tag?.trim() || `miza-admin-${category}-${crypto.randomUUID()}`;
  const message = JSON.stringify({
    title: payload.title,
    body: payload.body,
    category,
    action_href: safeHref,
    tag: eventTag,
    requireInteraction: payload.requireInteraction ?? true,
    vibrate: [180, 70, 180],
    timestamp: Date.now(),
  });

  let sent = 0;
  let failed = 0;
  let mutated = false;
  const now = new Date().toISOString();

  await Promise.all(
    targets.map(async (dev) => {
      try {
        await webpush.sendNotification(
          { endpoint: dev.endpoint, keys: { p256dh: dev.p256dh, auth: dev.auth_secret } },
          message,
          { TTL: 86400, urgency: 'high' }
        );
        sent += 1;
        dev.last_success_at = now;
        dev.failure_count = 0;
        dev.updated_at = now;
        mutated = true;
      } catch (err: unknown) {
        failed += 1;
        const statusCode =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        const nextFailure = (dev.failure_count ?? 0) + 1;
        dev.failure_count = nextFailure;
        if (statusCode === 404 || statusCode === 410 || nextFailure >= 6) {
          dev.is_active = false;
        }
        dev.updated_at = now;
        mutated = true;
      }
    })
  );

  if (mutated) {
    await saveAdminPushDevices(supabase, allDevices);
  }

  return {
    sent,
    failed,
    skipped: activeDevices.length - targets.length,
    totalDevices: targets.length,
    configured: true,
  };
}
