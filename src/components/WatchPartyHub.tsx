import { ArrowLeft, Compass, KeyRound, Play, Radio, Timer, UserCircle2, Users } from 'lucide-react';
import { useState } from 'react';
import type { UserProfile, WatchRoom } from '../types';
import {
  WATCH_INVITE_TTL_MS,
  formatInviteRemaining,
  getWatchInviteExpiryMs,
  isValidWatchRoomCode,
  normalizeRoomCode,
} from '../utils/watchParty';

interface WatchPartyHubProps {
  profile: UserProfile | null;
  needsUsernameSetup: boolean;
  invitedRooms: WatchRoom[];
  nowMs: number;
  onJoinWatchParty: (roomId: string) => void;
  onOpenAuth: () => void;
  onGoToBrowse: () => void;
  onBack?: () => void;
}

export function WatchPartyHub({
  profile,
  needsUsernameSetup,
  invitedRooms,
  nowMs,
  onJoinWatchParty,
  onOpenAuth,
  onGoToBrowse,
  onBack,
}: WatchPartyHubProps) {
  const [partyCodeInput, setPartyCodeInput] = useState('');
  const [partyJoinError, setPartyJoinError] = useState<string | null>(null);

  const isSignedIn = Boolean(profile && !needsUsernameSetup);

  const handleCodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeRoomCode(partyCodeInput);
    if (!isValidWatchRoomCode(cleaned)) {
      setPartyJoinError('Enter a 6-character room code (e.g. SV7K4P).');
      return;
    }
    setPartyJoinError(null);
    setPartyCodeInput('');
    onJoinWatchParty(cleaned);
  };

  return (
    <div className="space-y-4">
      {/* Back navigation */}
      <button
        type="button"
        onClick={onBack || onGoToBrowse}
        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--sv-border)] bg-[var(--sv-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--sv-text)] transition hover:border-[var(--sv-accent)] hover:text-[var(--sv-accent)] active:scale-[0.97]"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>Back</span>
      </button>

      {/* Header Banner */}
      <section className="sv-glass relative overflow-hidden rounded-2xl border border-[var(--sv-border)] p-5 sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-16 h-56 w-56 rounded-full bg-[var(--sv-accent)]/14 blur-3xl"
        />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[var(--sv-accent)]/40 bg-[var(--sv-accent-soft)]">
              <Users className="h-5.5 w-5.5 text-[var(--sv-accent)]" />
            </span>
            <div>
              <h1 className="font-display text-xl font-bold tracking-tight text-[var(--sv-text)] sm:text-2xl">
                Watch Party
              </h1>
              <p className="mt-0.5 text-xs text-[var(--sv-muted)] sm:text-sm">
                Watch movies, shows, and live matches in sync with friends.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onGoToBrowse}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[var(--sv-accent)] px-4 py-2.5 text-xs font-semibold text-[var(--sv-accent-fg)] transition hover:bg-[var(--sv-accent-hover)] active:scale-[0.97]"
          >
            <Compass className="h-4 w-4" />
            <span>Pick Something to Watch</span>
          </button>
        </div>
      </section>

      {/* Main 2-Column Layout */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Live Invites (30s expiry) */}
        <section className="sv-glass flex flex-col rounded-2xl border border-[var(--sv-border)] p-5 lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Radio className="h-4 w-4 text-[var(--sv-accent)]" />
              <h2 className="font-display text-base font-bold text-[var(--sv-text)]">
                Live Invites
              </h2>
            </div>
            <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold tracking-wider text-[var(--sv-muted)] uppercase">
              <Timer className="h-3 w-3 text-[var(--sv-accent)]" />
              <span>Valid 5m</span>
            </span>
          </div>

          {!isSignedIn ? (
            <div className="mt-5 flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-[var(--sv-border)] bg-[var(--sv-bg)]/45 px-6 py-10 text-center">
              <UserCircle2 className="h-8 w-8 text-[var(--sv-muted)]" />
              <p className="mt-3 text-sm font-semibold text-[var(--sv-text)]">
                Sign in to receive Watch Party invites
              </p>
              <p className="mt-1 max-w-xs text-xs text-[var(--sv-muted)]">
                Friends can invite you directly, and you can jump in before the 5-minute timer runs out.
              </p>
              <button
                type="button"
                onClick={onOpenAuth}
                className="mt-4 rounded-xl bg-[var(--sv-accent)] px-4 py-2 text-xs font-semibold text-[var(--sv-accent-fg)] transition hover:bg-[var(--sv-accent-hover)] active:scale-[0.97]"
              >
                Sign In
              </button>
            </div>
          ) : invitedRooms.length === 0 ? (
            <div className="mt-5 flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-[var(--sv-border)] bg-[var(--sv-bg)]/45 px-6 py-10 text-center">
              <Users className="h-8 w-8 text-[var(--sv-muted)]/70" />
              <p className="mt-3 text-sm font-semibold text-[var(--sv-text)]">
                No active invites right now
              </p>
              <p className="mt-1 max-w-xs text-xs text-[var(--sv-muted)]">
                Invites stay active for 5 minutes. Ask your friend to resend or enter their 6-letter code.
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {invitedRooms.map((room) => {
                const uid = profile?.uid || '';
                const expiryMs = getWatchInviteExpiryMs(room, uid);
                const remainingMs = Math.max(0, expiryMs - nowMs);
                const remainingSec = Math.ceil(remainingMs / 1000);
                const pct = Math.max(0, Math.min(100, (remainingMs / WATCH_INVITE_TTL_MS) * 100));

                return (
                  <div
                    key={room.id}
                    className="overflow-hidden rounded-2xl border border-[var(--sv-accent)]/45 bg-[var(--sv-bg)]/75"
                  >
                    <div className="flex items-center justify-between gap-3 p-4">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Radio className="h-3.5 w-3.5 shrink-0 text-[var(--sv-accent)]" />
                          <span className="truncate font-display text-sm font-bold text-[var(--sv-text)]">
                            {room.title}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[var(--sv-muted)]">
                          <span>
                            From{' '}
                            <strong className="font-semibold text-[var(--sv-text)]">
                              {room.hostDisplayName || `@${room.hostUsername}`}
                            </strong>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-[10px] tracking-wider uppercase">
                            {room.id}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-mono font-bold tabular-nums ${
                              remainingSec <= 30 ? 'text-rose-400' : 'text-[var(--sv-accent)]'
                            }`}
                          >
                            {formatInviteRemaining(remainingMs)} left
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onJoinWatchParty(room.id)}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[var(--sv-accent)] px-4 py-2 text-xs font-bold text-[var(--sv-accent-fg)] transition hover:bg-[var(--sv-accent-hover)] active:scale-[0.97]"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        <span>Join</span>
                      </button>
                    </div>
                    <div className="h-1 w-full bg-[var(--sv-border)]/70">
                      <div
                        className={`h-full transition-[width] duration-300 ${
                          remainingSec <= 30 ? 'bg-rose-500' : 'bg-[var(--sv-accent)]'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Join by 6-Character Code */}
        <section className="sv-glass flex flex-col justify-between rounded-2xl border border-[var(--sv-border)] p-5 lg:col-span-5">
          <div>
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[var(--sv-accent)]" />
              <h2 className="font-display text-base font-bold text-[var(--sv-text)]">
                Join with Code
              </h2>
            </div>
            <p className="mt-1.5 text-xs text-[var(--sv-muted)]">
              Enter a 6-character room code to hop into a friend&apos;s Watch Party anytime while the room is open.
            </p>

            <form onSubmit={handleCodeSubmit} className="mt-5 space-y-3">
              <input
                type="text"
                value={partyCodeInput}
                onChange={(e) => {
                  setPartyCodeInput(normalizeRoomCode(e.target.value));
                  setPartyJoinError(null);
                }}
                maxLength={6}
                placeholder="SV7K4P"
                aria-label="Watch Party room code"
                className="w-full rounded-xl border border-[var(--sv-border)] bg-[var(--sv-bg)]/90 px-4 py-3 text-center font-mono text-lg font-bold tracking-[0.28em] text-[var(--sv-text)] uppercase placeholder:text-[var(--sv-muted)]/45 focus:border-[var(--sv-accent)] focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--sv-accent)] px-4 py-2.5 text-xs font-bold text-[var(--sv-accent-fg)] transition hover:bg-[var(--sv-accent-hover)] active:scale-[0.97]"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Join Room</span>
              </button>
            </form>

            {partyJoinError && (
              <p className="mt-2.5 text-xs text-red-400">{partyJoinError}</p>
            )}
          </div>

          <div className="mt-6 rounded-xl border border-[var(--sv-border)]/70 bg-[var(--sv-bg)]/45 p-3.5 text-[11px] leading-relaxed text-[var(--sv-muted)]">
            <strong className="font-semibold text-[var(--sv-text)]">Tip:</strong> To host a party, open any movie, episode, or live match in Browse and tap{' '}
            <strong className="font-semibold text-[var(--sv-text)]">Watch Party</strong>.
          </div>
        </section>
      </div>
    </div>
  );
}
