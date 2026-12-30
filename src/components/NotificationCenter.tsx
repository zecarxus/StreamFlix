import { Bell, BellOff, BellRing, CheckCheck, MessageSquare, Radio, Trash2, Trophy, Users, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { NotificationItem } from '../types';
import {
  getNativeNotificationPermission,
  hasNativeStreamRelay,
  requestNativeNotificationPermission,
  showNativeNotification,
  type NativeNotificationPayload,
} from '../utils/nativeBridge';
import { BrandLogo } from './BrandLogo';

export type BrowserNotifPermission = 'default' | 'granted' | 'denied' | 'unsupported';

export function getBrowserNotificationPermission(): BrowserNotifPermission {
  if (hasNativeStreamRelay()) {
    return 'default';
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return window.Notification.permission;
}

export async function syncAppNotificationPermission(): Promise<BrowserNotifPermission> {
  if (hasNativeStreamRelay()) {
    return getNativeNotificationPermission();
  }
  return getBrowserNotificationPermission();
}

export async function requestAppNotificationPermission(): Promise<BrowserNotifPermission> {
  if (hasNativeStreamRelay()) {
    return requestNativeNotificationPermission();
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    return await window.Notification.requestPermission();
  } catch {
    return getBrowserNotificationPermission();
  }
}

export function showBrowserNotification(
  title: string,
  body: string,
  options?: {
    tag?: string;
    icon?: string;
    channel?: 'streamvault_matches' | 'streamvault_alerts';
    payload?: NativeNotificationPayload;
    onClick?: () => void;
  },
): void {
  if (hasNativeStreamRelay()) {
    void showNativeNotification({
      key: options?.tag || `${title}_${body}`,
      title,
      body,
      channel: options?.channel || 'streamvault_alerts',
      payload: options?.payload,
    });
    return;
  }

  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (window.Notification.permission !== 'granted') return;

  const icon = options?.icon || '/pwa-192x192.png';
  const badge = '/icon.svg';

  try {
    const notif = new window.Notification(title, {
      body,
      tag: options?.tag,
      icon,
      badge,
    });
    notif.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore focus errors
      }
      options?.onClick?.();
      notif.close();
    };
  } catch {
    // Some mobile browsers require a service worker for Notification constructor
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker.ready
        .then((reg) =>
          reg.showNotification(title, {
            body,
            tag: options?.tag,
            icon,
            badge,
          }),
        )
        .catch(() => {});
    }
  }
}

function formatNotifTime(ms: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function getNotifMeta(kind: NotificationItem['kind']): {
  label: string;
  badgeTone: string;
  ringTone: string;
  toastBorder: string;
} {
  switch (kind) {
    case 'message':
      return {
        label: 'Message',
        badgeTone: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
        ringTone: 'border-sky-500/35 bg-sky-500/15 text-sky-300',
        toastBorder: 'border-sky-500/35 bg-[#0B121D]/95',
      };
    case 'party':
      return {
        label: 'Watch Party',
        badgeTone: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/30',
        ringTone: 'border-fuchsia-500/40 bg-fuchsia-500/15 text-fuchsia-300',
        toastBorder: 'border-fuchsia-500/40 bg-[#150C1F]/95',
      };
    case 'match-live':
      return {
        label: 'Live',
        badgeTone: 'bg-rose-500/20 text-rose-300 border-rose-500/35',
        ringTone: 'border-rose-500/45 bg-rose-500/15 text-rose-300',
        toastBorder: 'border-rose-500/45 bg-[#190B10]/95',
      };
    case 'system':
      return {
        label: 'SFlix',
        badgeTone: 'bg-white/10 text-zinc-200 border-white/15',
        ringTone: 'border-white/20 bg-zinc-900 text-white',
        toastBorder: 'border-white/20 bg-[#101114]/95',
      };
    default:
      return {
        label: 'Kickoff',
        badgeTone: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
        ringTone: 'border-amber-500/35 bg-amber-500/15 text-amber-300',
        toastBorder: 'border-amber-500/35 bg-[#15120B]/95',
      };
  }
}

interface NotificationBellProps {
  notifications: NotificationItem[];
  unreadCount: number;
  browserPermission: BrowserNotifPermission;
  favoriteTeamsCount: number;
  onRequestBrowserPermission: () => void;
  onSyncPermission?: () => void;
  onSelectNotification: (item: NotificationItem) => void;
  onDismissNotification?: (id: string) => void;
  onMarkAllRead: () => void;
  onClearAll: () => void;
}

export function NotificationBell({
  notifications,
  unreadCount,
  browserPermission,
  favoriteTeamsCount,
  onRequestBrowserPermission,
  onSyncPermission,
  onSelectNotification,
  onDismissNotification,
  onMarkAllRead,
  onClearAll,
}: NotificationBellProps) {
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      onSyncPermission?.();
    }
  }, [open, onSyncPermission]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className="relative" ref={panelRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`relative inline-flex h-9 w-9 items-center justify-center rounded-full border bg-[var(--sv-surface)] text-xs font-medium transition active:scale-[0.95] sm:h-10 sm:w-10 ${
          unreadCount > 0
            ? 'border-[var(--sv-accent)]/65 text-[var(--sv-accent)]'
            : 'border-[var(--sv-border)] text-[var(--sv-text)] hover:border-[var(--sv-accent)]'
        }`}
        aria-label={`StreamFlix alerts${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        title="StreamFlix alerts"
      >
        {unreadCount > 0 ? (
          <BellRing className="h-4 w-4" />
        ) : (
          <Bell className="h-4 w-4 text-[var(--sv-muted)]" />
        )}
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 inline-flex min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[9px] font-bold leading-4 text-white ring-2 ring-[var(--sv-bg)] tabular-nums">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed top-16 right-3 z-50 w-[calc(100vw-24px)] max-w-sm overflow-hidden rounded-2xl border border-[var(--sv-border)] bg-[var(--sv-surface)] shadow-2xl sm:absolute sm:top-full sm:right-0 sm:mt-2 sm:w-88">
          <div className="flex items-center justify-between border-b border-[var(--sv-border)] px-4 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-[#0B0C0F]">
                <BrandLogo size={18} />
              </span>
              <div className="min-w-0">
                <h3 className="font-display text-sm font-bold text-[var(--sv-text)]">
                  StreamFlix Alerts
                </h3>
                <p className="truncate text-[11px] text-[var(--sv-muted)]">
                  {favoriteTeamsCount > 0
                    ? `Following ${favoriteTeamsCount} ${favoriteTeamsCount === 1 ? 'team' : 'teams'} · Messages & kickoffs`
                    : 'Messages, watch parties & match kickoffs'}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="rounded-lg p-1.5 text-[var(--sv-muted)] transition hover:bg-[var(--sv-bg)] hover:text-[var(--sv-text)]"
                  title="Mark all as read"
                  aria-label="Mark all alerts as read"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                </button>
              )}
              {notifications.length > 0 && (
                <button
                  type="button"
                  onClick={onClearAll}
                  className="rounded-lg p-1.5 text-[var(--sv-muted)] transition hover:bg-[var(--sv-bg)] hover:text-rose-400"
                  title="Clear all alerts"
                  aria-label="Clear all alerts"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {browserPermission !== 'granted' && browserPermission !== 'unsupported' && (
            <div className="flex items-center justify-between gap-2 border-b border-[var(--sv-border)] bg-[var(--sv-bg)]/65 px-4 py-2.5">
              <div className="flex min-w-0 items-center gap-2 text-[11px] text-[var(--sv-muted)]">
                {browserPermission === 'denied' ? (
                  <BellOff className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                ) : (
                  <BellRing className="h-3.5 w-3.5 shrink-0 text-[var(--sv-accent)]" />
                )}
                <span className="truncate">
                  {browserPermission === 'denied'
                    ? 'Notifications blocked in device settings'
                    : 'Turn on alerts for kickoffs & chats'}
                </span>
              </div>
              {browserPermission === 'default' && (
                <button
                  type="button"
                  onClick={onRequestBrowserPermission}
                  className="shrink-0 rounded-full bg-[var(--sv-accent)] px-3 py-1 text-[11px] font-semibold text-[var(--sv-accent-fg)] transition hover:opacity-90"
                >
                  Enable
                </button>
              )}
            </div>
          )}

          <div className="max-h-80 overflow-y-auto overscroll-contain">
            {notifications.length === 0 ? (
              <div className="px-5 py-9 text-center">
                <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 bg-[#0B0C0F]">
                  <BrandLogo size={22} />
                </div>
                <p className="mt-2.5 text-xs font-semibold text-[var(--sv-text)]">
                  All caught up
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-[var(--sv-muted)]">
                  Friend messages, watch party invites, and favorite match kickoffs show up here.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-[var(--sv-border)]/70">
                {notifications.map((item) => {
                  const meta = getNotifMeta(item.kind);
                  const isMessage = item.kind === 'message';
                  const isParty = item.kind === 'party';
                  const isLive = item.kind === 'match-live';
                  const isSystem = item.kind === 'system';
                  return (
                    <li key={item.id} className="group relative flex items-stretch">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectNotification(item);
                          setOpen(false);
                        }}
                        className={`flex min-w-0 flex-1 items-start gap-3 px-4 py-3 text-left transition hover:bg-[var(--sv-bg)]/80 ${
                          item.read ? 'opacity-70' : 'bg-[var(--sv-accent-soft)]/25'
                        }`}
                      >
                        <div
                          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border ${meta.ringTone}`}
                        >
                          {item.iconUrl ? (
                            <img
                              src={item.iconUrl}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="h-5 w-5 rounded-full object-contain"
                            />
                          ) : isMessage ? (
                            <MessageSquare className="h-4 w-4" />
                          ) : isParty ? (
                            <Users className="h-4 w-4" />
                          ) : isLive ? (
                            <Radio className="h-4 w-4" />
                          ) : isSystem ? (
                            <BrandLogo size={20} />
                          ) : (
                            <Trophy className="h-4 w-4" />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`inline-flex items-center rounded-md border px-1.5 py-[1px] font-mono text-[9px] font-bold tracking-wide uppercase ${meta.badgeTone}`}
                            >
                              {meta.label}
                            </span>
                            <span className="shrink-0 font-mono text-[10px] text-[var(--sv-muted)]">
                              {formatNotifTime(item.createdAtMs)}
                            </span>
                          </div>
                          <p className="mt-1 truncate text-xs font-semibold text-[var(--sv-text)]">
                            {item.title}
                          </p>
                          <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-[var(--sv-muted)]">
                            {item.body}
                          </p>
                        </div>

                        {!item.read && (
                          <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-[var(--sv-accent)]" />
                        )}
                      </button>

                      {onDismissNotification && (
                        <button
                          type="button"
                          onClick={() => onDismissNotification(item.id)}
                          aria-label="Remove notification"
                          className="flex shrink-0 items-center px-2 text-[var(--sv-muted)] opacity-60 transition hover:text-[var(--sv-text)] hover:opacity-100"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

interface NotificationToastsProps {
  toasts: NotificationItem[];
  onOpen: (item: NotificationItem) => void;
  onDismiss: (id: string) => void;
}

export function NotificationToasts({ toasts, onOpen, onDismiss }: NotificationToastsProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed right-3 bottom-[max(5.5rem,calc(env(safe-area-inset-bottom)+4.75rem))] z-50 flex w-[calc(100vw-24px)] max-w-sm flex-col gap-2 sm:right-5 md:bottom-5"
      aria-live="polite"
    >
      {toasts.slice(0, 3).map((item) => {
        const meta = getNotifMeta(item.kind);
        const isMessage = item.kind === 'message';
        const isParty = item.kind === 'party';
        const isLive = item.kind === 'match-live';
        const isSystem = item.kind === 'system';
        return (
          <div
            key={item.id}
            className={`pointer-events-auto flex items-start gap-3 rounded-2xl border p-3.5 shadow-2xl backdrop-blur-md transition ${meta.toastBorder}`}
          >
            <button
              type="button"
              onClick={() => onOpen(item)}
              className="flex min-w-0 flex-1 items-start gap-3 text-left"
            >
              <span
                className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border ${meta.ringTone}`}
              >
                {item.iconUrl ? (
                  <img
                    src={item.iconUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="h-5 w-5 rounded-full object-contain"
                  />
                ) : isMessage ? (
                  <MessageSquare className="h-4 w-4" />
                ) : isParty ? (
                  <Users className="h-4 w-4" />
                ) : isLive ? (
                  <Radio className="h-4 w-4" />
                ) : isSystem ? (
                  <BrandLogo size={20} />
                ) : (
                  <Trophy className="h-4 w-4" />
                )}
              </span>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[9.5px] font-bold tracking-wider text-zinc-400 uppercase">
                    SFlix · {meta.label}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-xs font-bold text-white">{item.title}</p>
                <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-zinc-300">
                  {item.body}
                </p>
                <span className="mt-1.5 inline-block text-[10px] font-semibold text-[var(--sv-accent)]">
                  {isMessage
                    ? 'Open chat →'
                    : isParty
                      ? 'Join watch party →'
                      : isSystem
                        ? 'Dismiss'
                        : 'Watch live →'}
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDismiss(item.id);
              }}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-zinc-400 transition hover:bg-white/10 hover:text-white active:scale-95"
              aria-label="Dismiss notification"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
