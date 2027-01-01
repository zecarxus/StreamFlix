import {
  Check,
  Crown,
  Globe2,
  Loader2,
  Lock,
  Search,
  Sparkles,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase';
import type { FriendshipItem, UserProfile, WatchPartySeed, WatchRoom } from '../types';
import { createWatchRoom } from '../utils/watchParty';
import { UserAvatar } from './UserAvatar';

interface CreateWatchPartyModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile: UserProfile;
  seed: WatchPartySeed | null;
  acceptedFriendships: FriendshipItem[];
  onRoomCreated: (room: WatchRoom) => void;
}

export function CreateWatchPartyModal({
  isOpen,
  onClose,
  profile,
  seed,
  acceptedFriendships,
  onRoomCreated,
}: CreateWatchPartyModalProps) {
  const [privacy, setPrivacy] = useState<'invite' | 'code'>('invite');
  const [controlMode, setControlMode] = useState<'host' | 'everyone'>('everyone');
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [avatars, setAvatars] = useState<Record<string, string | undefined>>({});

  const friends = useMemo(
    () =>
      acceptedFriendships.map((f) =>
        f.userA === profile.uid
          ? { uid: f.userB, username: f.userBUsername, displayName: f.userBDisplayName }
          : { uid: f.userA, username: f.userAUsername, displayName: f.userADisplayName },
      ),
    [acceptedFriendships, profile.uid],
  );

  useEffect(() => {
    if (!isOpen || friends.length === 0) return;
    let active = true;
    void Promise.all(
      friends.slice(0, 30).map(async (fr) => {
        try {
          const snap = await getDoc(doc(db, 'avatars', fr.uid));
          if (!snap.exists()) return [fr.uid, undefined] as const;
          const d = snap.data() as { avatarData?: unknown };
          return [fr.uid, typeof d.avatarData === 'string' ? d.avatarData : undefined] as const;
        } catch {
          return [fr.uid, undefined] as const;
        }
      }),
    ).then((rows) => {
      if (!active) return;
      const map: Record<string, string | undefined> = {};
      for (const [uid, url] of rows) if (url) map[uid] = url;
      setAvatars(map);
    });
    return () => {
      active = false;
    };
  }, [isOpen, friends]);

  const filteredFriends = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return friends;
    return friends.filter(
      (f) => f.displayName.toLowerCase().includes(q) || f.username.toLowerCase().includes(q),
    );
  }, [friends, search]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen || !seed) return null;

  const toggleUid = (uid: string) => {
    setSelectedUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid],
    );
  };

  const handleLaunch = async () => {
    if (creating) return;
    setCreating(true);
    setError(null);
    try {
      const room = await createWatchRoom({
        profile,
        seed,
        privacy,
        controlMode,
        invitedUids: selectedUids,
      });
      onRoomCreated(room);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start Watch Party right now.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-watch-party-title"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[var(--sv-border)] bg-[var(--sv-surface)] text-[var(--sv-text)] shadow-2xl"
      >
        {/* Header */}
        <div className="relative overflow-hidden border-b border-[var(--sv-border)] px-5 py-4">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-16 -right-12 h-36 w-36 rounded-full bg-[var(--sv-accent)]/15 blur-2xl"
          />
          <div className="relative flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold tracking-wider text-[var(--sv-accent)] uppercase">
                <Sparkles className="h-3 w-3" />
                <span>Watch Together</span>
              </div>
              <h2
                id="create-watch-party-title"
                className="mt-1 truncate font-display text-lg font-bold text-[var(--sv-text)]"
              >
                {seed.title}
              </h2>
              <p className="mt-0.5 text-xs text-[var(--sv-muted)]">
                {seed.playbackKind === 'embed'
                  ? 'Live sports room — same channel, group chat, reactions & polls.'
                  : 'Direct device sync — zero site bandwidth, live chat & reactions.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="rounded-xl border border-[var(--sv-border)] bg-[var(--sv-bg)] p-2 text-[var(--sv-muted)] transition hover:text-[var(--sv-text)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Privacy */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setPrivacy('invite')}
              className={`rounded-xl border p-3 text-left transition ${
                privacy === 'invite'
                  ? 'border-[var(--sv-accent)] bg-[var(--sv-accent-soft)]'
                  : 'border-[var(--sv-border)] bg-[var(--sv-bg)] hover:border-[var(--sv-muted)]'
              }`}
            >
              <Lock className="h-4 w-4 text-[var(--sv-accent)]" />
              <div className="mt-1.5 text-xs font-semibold text-[var(--sv-text)]">Friends Only</div>
              <div className="text-[11px] text-[var(--sv-muted)]">Invited friends join</div>
            </button>
            <button
              type="button"
              onClick={() => setPrivacy('code')}
              className={`rounded-xl border p-3 text-left transition ${
                privacy === 'code'
                  ? 'border-[var(--sv-accent)] bg-[var(--sv-accent-soft)]'
                  : 'border-[var(--sv-border)] bg-[var(--sv-bg)] hover:border-[var(--sv-muted)]'
              }`}
            >
              <Globe2 className="h-4 w-4 text-[var(--sv-accent)]" />
              <div className="mt-1.5 text-xs font-semibold text-[var(--sv-text)]">Room Code</div>
              <div className="text-[11px] text-[var(--sv-muted)]">Anyone with code</div>
            </button>
          </div>

          {/* Controls mode */}
          {seed.playbackKind === 'video' && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--sv-border)] bg-[var(--sv-bg)] p-3">
              <div className="flex items-center gap-2.5">
                <Crown className="h-4 w-4 shrink-0 text-[var(--sv-accent)]" />
                <div>
                  <div className="text-xs font-semibold text-[var(--sv-text)]">Playback Control</div>
                  <div className="text-[11px] text-[var(--sv-muted)]">
                    {controlMode === 'host'
                      ? 'Only you & co-hosts pause or seek'
                      : 'Everyone can pause or seek'}
                  </div>
                </div>
              </div>
              <div className="inline-flex shrink-0 rounded-lg border border-[var(--sv-border)] bg-[var(--sv-surface)] p-0.5">
                <button
                  type="button"
                  onClick={() => setControlMode('host')}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                    controlMode === 'host'
                      ? 'bg-[var(--sv-accent)] text-[var(--sv-accent-fg)]'
                      : 'text-[var(--sv-muted)]'
                  }`}
                >
                  Host
                </button>
                <button
                  type="button"
                  onClick={() => setControlMode('everyone')}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                    controlMode === 'everyone'
                      ? 'bg-[var(--sv-accent)] text-[var(--sv-accent-fg)]'
                      : 'text-[var(--sv-muted)]'
                  }`}
                >
                  All
                </button>
              </div>
            </div>
          )}

          {/* Invite Friends */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--sv-text)]">
                <UserPlus className="h-3.5 w-3.5 text-[var(--sv-accent)]" />
                <span>Invite Friends <span className="font-normal text-[var(--sv-muted)]">(valid 5m)</span></span>
              </span>
              {friends.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setSelectedUids(
                      selectedUids.length === friends.length ? [] : friends.map((f) => f.uid),
                    )
                  }
                  className="text-[11px] font-medium text-[var(--sv-accent)] hover:underline"
                >
                  {selectedUids.length === friends.length ? 'Clear all' : 'Select all'}
                </button>
              )}
            </div>

            {friends.length > 3 && (
              <div className="relative mb-2">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--sv-muted)]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search friends…"
                  className="w-full rounded-xl border border-[var(--sv-border)] bg-[var(--sv-bg)] py-2 pr-3 pl-9 text-xs text-[var(--sv-text)] focus:border-[var(--sv-accent)] focus:outline-none"
                />
              </div>
            )}

            {friends.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--sv-border)] bg-[var(--sv-bg)] p-4 text-center text-xs text-[var(--sv-muted)]">
                No friends in your circle yet — you can still launch with a Room Code and share it.
              </div>
            ) : (
              <div className="max-h-48 space-y-1.5 overflow-y-auto pr-0.5">
                {filteredFriends.map((fr) => {
                  const checked = selectedUids.includes(fr.uid);
                  return (
                    <button
                      key={fr.uid}
                      type="button"
                      onClick={() => toggleUid(fr.uid)}
                      className={`flex w-full items-center justify-between gap-2.5 rounded-xl border px-3 py-2 text-left transition ${
                        checked
                          ? 'border-[var(--sv-accent)] bg-[var(--sv-accent-soft)]'
                          : 'border-[var(--sv-border)] bg-[var(--sv-bg)] hover:border-[var(--sv-muted)]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <UserAvatar src={avatars[fr.uid]} name={fr.displayName} size="sm" />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-[var(--sv-text)]">
                            {fr.displayName}
                          </div>
                          <div className="font-mono text-[10px] text-[var(--sv-muted)]">
                            @{fr.username}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                          checked
                            ? 'border-[var(--sv-accent)] bg-[var(--sv-accent)] text-[var(--sv-accent-fg)]'
                            : 'border-[var(--sv-border)]'
                        }`}
                      >
                        {checked && <Check className="h-3 w-3" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {error && (
            <p className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {error}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-[var(--sv-border)] bg-[var(--sv-bg)]/50 px-5 py-3.5">
          <span className="flex items-center gap-1.5 font-mono text-xs text-[var(--sv-muted)] tabular-nums">
            <Users className="h-3.5 w-3.5" />
            <span>{selectedUids.length} invited</span>
          </span>
          <button
            type="button"
            disabled={creating}
            onClick={() => void handleLaunch()}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--sv-accent)] px-5 py-2.5 text-xs font-bold text-[var(--sv-accent-fg)] shadow-sm transition hover:bg-[var(--sv-accent-hover)] active:scale-[0.98] disabled:opacity-60"
          >
            {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            <span>{creating ? 'Creating Room…' : 'Launch Party'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
