import { supabase } from './supabase';
import type { NotificationRow, NotificationType } from './types';

/**
 * Notifications client helpers (migration 0004 spec shape, with graceful
 * fallback to the 0001 shape — recipient_id/kind/read_at/entity_id — while
 * 0004 has not been applied yet).
 */

const SELECT_EXTENDED =
  'id, user_id, recipient_id, actor_id, type, kind, reference_id, entity_id, title, body, is_read, read_at, created_at, actor:profiles!notifications_actor_id_fkey(id, display_name, username, country_code, avatar_url)';
const SELECT_CORE =
  'id, recipient_id, actor_id, kind, title, entity_id, read_at, created_at, actor:profiles!notifications_actor_id_fkey(id, display_name, username, country_code, avatar_url)';

interface RawNotification {
  id: string;
  user_id?: string | null;
  recipient_id?: string | null;
  actor_id?: string | null;
  type?: string | null;
  kind?: string | null;
  reference_id?: string | null;
  entity_id?: string | null;
  title?: string | null;
  body?: string | null;
  is_read?: boolean | null;
  read_at?: string | null;
  created_at: string;
  actor?: NotificationRow['actor'];
}

function mapKindToType(kind?: string | null): string {
  if (!kind) return 'message';
  if (kind === 'like' || kind === 'comment' || kind === 'follow' || kind === 'voice_room' || kind === 'live_stream' || kind === 'message' || kind === 'call') {
    return kind;
  }
  if (kind.startsWith('moment_')) return 'like';
  if (kind.includes('comment')) return 'comment';
  if (kind.includes('follow')) return 'follow';
  if (kind.includes('voice')) return 'voice_room';
  if (kind.includes('live')) return 'live_stream';
  if (kind.includes('call')) return 'call';
  return 'message';
}

export function normalizeNotification(raw: RawNotification, fallbackUserId: string): NotificationRow {
  return {
    id: raw.id,
    user_id: raw.user_id || raw.recipient_id || fallbackUserId,
    actor_id: raw.actor_id ?? null,
    type: raw.type && raw.type !== '' ? raw.type : mapKindToType(raw.kind),
    reference_id: raw.reference_id || raw.entity_id || null,
    title: raw.title || '',
    body: raw.body || '',
    is_read: Boolean(raw.is_read ?? raw.read_at),
    created_at: raw.created_at,
    actor: raw.actor || null,
  };
}

export async function fetchNotifications(userId: string, limit = 50): Promise<NotificationRow[]> {
  if (!supabase) return [];
  const extended = await supabase
    .from('notifications')
    .select(SELECT_EXTENDED)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (!extended.error && extended.data) {
    return (extended.data as unknown as RawNotification[]).map((r) => normalizeNotification(r, userId));
  }
  const core = await supabase
    .from('notifications')
    .select(SELECT_CORE)
    .eq('recipient_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (core.data) {
    return (core.data as unknown as RawNotification[]).map((r) => normalizeNotification(r, userId));
  }
  return [];
}

export async function markNotificationRead(id: string, userId: string): Promise<void> {
  if (!supabase) return;
  const now = new Date().toISOString();
  const extended = await supabase
    .from('notifications')
    .update({ is_read: true, read_at: now })
    .eq('id', id)
    .eq('user_id', userId);
  if (!extended.error) return;
  await supabase.from('notifications').update({ read_at: now }).eq('id', id).eq('recipient_id', userId);
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  if (!supabase) return;
  const now = new Date().toISOString();
  const extended = await supabase
    .from('notifications')
    .update({ is_read: true, read_at: now })
    .eq('user_id', userId)
    .is('read_at', null);
  if (!extended.error) return;
  await supabase
    .from('notifications')
    .update({ read_at: now })
    .eq('recipient_id', userId)
    .is('read_at', null);
}


export interface CreateNotificationInput {
  userId: string;
  actorId?: string | null;
  type: NotificationType;
  referenceId?: string | null;
  title: string;
  body: string;
}

/**
 * Insert a notification for `userId`. Tries the 0004 spec columns first and
 * falls back to the 0001 columns, so alerts still land before the migration
 * runs. Never throws — notifications are best-effort side effects.
 */
export async function createNotification(input: CreateNotificationInput): Promise<void> {
  if (!supabase) return;
  if (input.actorId && input.actorId === input.userId) return;
  try {
    const extended = await supabase.from('notifications').insert({
      user_id: input.userId,
      actor_id: input.actorId ?? null,
      type: input.type,
      reference_id: input.referenceId ?? null,
      title: input.title,
      body: input.body,
      is_read: false,
    });
    if (!extended.error) return;
    await supabase.from('notifications').insert({
      recipient_id: input.userId,
      actor_id: input.actorId ?? null,
      kind: input.type,
      title: input.title,
      entity_id: input.referenceId ?? null,
    });
  } catch {
    // Best-effort: never break the action that triggered the notification.
  }
}

/** Notify every follower of `hostId` that they just went live (voice room / stream). */
export async function notifyFollowersOfLive(
  hostId: string,
  hostName: string,
  kind: 'voice_room' | 'live_stream',
  referenceId: string,
  title: string
): Promise<void> {
  if (!supabase) return;
  try {
    const { data } = await supabase.from('follows').select('follower_id').eq('followed_id', hostId);
    if (!data || data.length === 0) return;
    const rows = (data as { follower_id: string }[])
      .filter((r) => r.follower_id !== hostId)
      .map((r) => ({
        user_id: r.follower_id,
        recipient_id: r.follower_id,
        actor_id: hostId,
        type: kind,
        kind,
        reference_id: referenceId,
        entity_id: referenceId,
        title: kind === 'voice_room' ? 'Voice room live' : 'Live stream started',
        body: kind === 'voice_room' ? `${hostName} started a voice room: ${title}` : `${hostName} is live: ${title}`,
        is_read: false,
      }));
    if (rows.length === 0) return;
    const extended = await supabase.from('notifications').insert(rows);
    if (extended.error) {
      await supabase.from('notifications').insert(
        rows.map((r) => ({
          recipient_id: r.recipient_id,
          actor_id: r.actor_id,
          kind: r.kind,
          title: r.title,
          entity_id: r.entity_id,
        }))
      );
    }
  } catch {
    // Best-effort fan-out.
  }
}

/** In-app toast text for a fresh notification (also used for the browser notification). */
export function notificationAlertText(n: NotificationRow): string {
  if (n.body) return n.body;
  if (n.title) return n.title;
  return 'You have a new notification';
}

/** Show a Browser Notification (asks for permission first). Safe no-op elsewhere. */
export function showBrowserNotification(title: string, body: string): void {
  try {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    const fire = () => {
      try {
        if (Notification.permission === 'granted') new Notification(title || 'Hello World', { body });
      } catch {
        // Ignore — the in-app toast already covers it.
      }
    };
    if (Notification.permission === 'default') {
      void Notification.requestPermission().then((perm) => {
        if (perm === 'granted') fire();
      });
    } else {
      fire();
    }
  } catch {
    // Ignore.
  }
}

