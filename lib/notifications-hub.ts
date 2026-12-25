import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { isSafeRelativeOrHttpUrl } from '@/lib/security/guards';
import {
  dispatchPushToUsers,
  type NotificationCategory,
  type PushDispatchResult,
} from '@/lib/web-push';

export interface UnifiedNotificationPayload {
  title: string;
  body: string;
  category: NotificationCategory;
  actionHref?: string | null;
  tag?: string;
  insertInApp?: boolean;
  sendPush?: boolean;
  requireInteraction?: boolean;
  forcePush?: boolean;
}

export interface UnifiedNotifyResult {
  notifiedCount: number;
  inAppError?: string | null;
  push: PushDispatchResult;
}

function emptyPushResult(): PushDispatchResult {
  return {
    sent: 0,
    failed: 0,
    skipped: 0,
    totalDevices: 0,
    configured: false,
  };
}

export async function notifyUsers(
  supabase: SupabaseClient,
  userIds: string[],
  payload: UnifiedNotificationPayload
): Promise<UnifiedNotifyResult> {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) {
    return {
      notifiedCount: 0,
      push: emptyPushResult(),
    };
  }

  const db = getSupabaseAdminClient() ?? supabase;
  const cleanTitle = payload.title.trim().slice(0, 140);
  const cleanBody = payload.body.trim().slice(0, 600);
  const safeHref =
    payload.actionHref && isSafeRelativeOrHttpUrl(payload.actionHref)
      ? payload.actionHref.trim()
      : null;

  let inAppError: string | null = null;
  if (payload.insertInApp !== false) {
    const rows = uniqueIds.map((uid) => ({
      user_id: uid,
      title_ar: cleanTitle,
      body_ar: cleanBody,
      category: payload.category,
      action_href: safeHref,
    }));
    const { error } = await db.from('notifications').insert(rows);
    if (error) {
      inAppError = error.message;
    }
  }

  const push =
    payload.sendPush === false
      ? {
          sent: 0,
          failed: 0,
          skipped: uniqueIds.length,
          totalDevices: 0,
          configured: false,
        }
      : await dispatchPushToUsers(db, uniqueIds, {
          title: cleanTitle,
          body: cleanBody,
          category: payload.category,
          action_href: safeHref,
          tag: payload.tag,
          requireInteraction: payload.requireInteraction,
          forcePush: payload.forcePush,
        });

  return {
    notifiedCount: uniqueIds.length,
    inAppError,
    push,
  };
}

export async function getActiveStaffIds(
  supabase: SupabaseClient,
  roles: Array<'super_admin' | 'admin' | 'support'> = ['super_admin', 'admin']
): Promise<string[]> {
  const db = getSupabaseAdminClient() ?? supabase;
  const { data } = await db
    .from('user_roles')
    .select('user_id')
    .in('role', roles)
    .limit(200);
  const ids = Array.from(
    new Set((data ?? []).map((r) => String(r.user_id ?? '')).filter(Boolean))
  );
  if (ids.length === 0 && !roles.includes('support')) {
    const { data: fallbackRows } = await db
      .from('user_roles')
      .select('user_id')
      .in('role', ['super_admin', 'admin', 'support'])
      .limit(200);
    return Array.from(
      new Set((fallbackRows ?? []).map((r) => String(r.user_id ?? '')).filter(Boolean))
    );
  }
  return ids;
}

export async function notifyStaff(
  supabase: SupabaseClient,
  payload: UnifiedNotificationPayload,
  roles: Array<'super_admin' | 'admin' | 'support'> = ['super_admin', 'admin']
): Promise<UnifiedNotifyResult> {
  const staffIds = await getActiveStaffIds(supabase, roles);
  if (staffIds.length === 0) {
    return { notifiedCount: 0, push: emptyPushResult() };
  }
  return notifyUsers(supabase, staffIds, {
    ...payload,
    actionHref: payload.actionHref ?? '/admin',
  });
}
