'use client';

import { BellRing, Check, X } from 'lucide-react';
import { getCountryInfo, timeAgo } from '../lib/helpers';
import type { NotificationRow } from '../lib/types';
import Avatar from './Avatar';

interface NotificationsPanelProps {
  open: boolean;
  notifications: NotificationRow[];
  onClose: () => void;
  onMarkAllRead: () => void;
  onOpenNotification: (n: NotificationRow) => void;
}

function typeLabel(type: string): string {
  switch (type) {
    case 'like':
      return '👍';
    case 'comment':
      return '💬';
    case 'follow':
      return '👤';
    case 'voice_room':
      return '🎙️';
    case 'live_stream':
      return '📹';
    case 'call':
      return '📞';
    default:
      return '💬';
  }
}

/**
 * Clean slide-over list of real notifications (actor avatar w/ flag badge,
 * message, timestamp, unread dot). Tap navigates via `onOpenNotification`
 * (Moment / Voice Room / Live Stream / Chat decided by the caller).
 */
export default function NotificationsPanel({
  open,
  notifications,
  onClose,
  onMarkAllRead,
  onOpenNotification,
}: NotificationsPanelProps) {
  if (!open) return null;
  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <div className="fixed inset-0 z-[70] flex justify-end" role="dialog" aria-modal="true" aria-label="Notifications">
      <button type="button" aria-label="Close notifications" className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative flex h-full w-full max-w-sm flex-col bg-[#14141b] text-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <div className="flex items-center gap-2">
            <BellRing size={18} className="text-indigo-300" />
            <h2 className="text-base font-extrabold">Notifications</h2>
            {unreadCount > 0 ? (
              <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-bold tabular-nums">{unreadCount} new</span>
            ) : null}
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onMarkAllRead}
              className="inline-flex items-center gap-1 rounded-full bg-white/5 px-2.5 py-1.5 text-[12px] font-bold text-zinc-300 transition hover:bg-white/10 hover:text-white"
            >
              <Check size={13} /> Mark all read
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/5 text-zinc-300 transition hover:bg-white/10 hover:text-white"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {notifications.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <div className="text-3xl" aria-hidden="true">🔔</div>
              <p className="mt-3 text-sm font-semibold text-white">No notifications yet</p>
              <p className="mt-1 text-xs leading-relaxed text-zinc-500">
                Likes, comments, new followers, live rooms and messages will show up here.
              </p>
            </div>
          ) : (
            notifications.map((n) => {
              const actorName = n.actor?.display_name || 'Hello World';
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => onOpenNotification(n)}
                  className={`flex w-full items-start gap-3 border-b border-white/5 px-4 py-3 text-left transition hover:bg-white/5 ${
                    n.is_read ? 'opacity-75' : 'bg-indigo-500/5'
                  }`}
                >
                  <Avatar
                    name={actorName}
                    avatarUrl={n.actor?.avatar_url || null}
                    countryFlag={getCountryInfo(n.actor?.country_code).flag}
                    size={44}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-[13px] font-bold text-white">
                      <span aria-hidden="true">{typeLabel(String(n.type))}</span>
                      <span className="truncate">{n.title || actorName}</span>
                      {!n.is_read ? <span className="ml-auto h-2 w-2 shrink-0 rounded-full bg-rose-500" aria-label="Unread" /> : null}
                    </span>
                    <span className="mt-0.5 block text-[13px] leading-snug text-zinc-300">{n.body}</span>
                    <span className="mt-1 block text-[11px] text-zinc-500">{timeAgo(n.created_at)}</span>
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
