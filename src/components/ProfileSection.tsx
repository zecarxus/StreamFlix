import { signOut } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  ArrowLeft,
  Camera,
  Check,
  ChevronRight,
  Copy,
  Download,
  Eye,
  EyeOff,
  Film,
  Flame,
  Heart,
  Link2,
  LogIn,
  LogOut,
  Moon,
  Pencil,
  Sparkles,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { FormEvent, useCallback, useMemo, useState } from 'react';
import {
  BLUEPRINT_LIMITS,
  OperationType,
  auth,
  db,
  handleFirestoreError,
} from '../firebase';
import type { HistoryEntry, MatchPredictionEntry, UserProfile } from '../types';
import { computeWatchStreakAndBadges, countCorrectPredictions } from '../utils/watchExtras';
import { AvatarUploader, UserAvatar } from './UserAvatar';

interface ProfileSectionProps {
  profile: UserProfile | null;
  needsUsernameSetup: boolean;
  activePartyInvites: number;
  unreadFriendsCount: number;
  history: HistoryEntry[];
  favoriteTeamsCount?: number;
  myPredictions?: Record<string, MatchPredictionEntry>;
  onProfileChange: (next: UserProfile | null) => void;
  onOpenAuth: () => void;
  onOpenParty: () => void;
  onOpenExtractor: () => void;
  onOpenFriends: () => void;
  onOpenHistory: () => void;
  onOpenSupport: () => void;
  onOpenInstallGuide: () => void;
  onBack?: () => void;
}

export function ProfileSection({
  profile,
  needsUsernameSetup,
  activePartyInvites,
  unreadFriendsCount,
  history,
  favoriteTeamsCount = 0,
  myPredictions = {},
  onProfileChange,
  onOpenAuth,
  onOpenParty,
  onOpenExtractor,
  onOpenFriends,
  onOpenHistory,
  onOpenSupport,
  onOpenInstallGuide,
  onBack,
}: ProfileSectionProps) {
  const isSignedIn = Boolean(profile && !needsUsernameSetup);

  const [showAvatarEditor, setShowAvatarEditor] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [displayNameDraft, setDisplayNameDraft] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [copiedHandle, setCopiedHandle] = useState(false);
  const [sharingToggleBusy, setSharingToggleBusy] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const correctPredictionsCount = useMemo(
    () => countCorrectPredictions(Object.values(myPredictions)),
    [myPredictions],
  );

  const streakAndBadges = useMemo(
    () =>
      computeWatchStreakAndBadges({
        history,
        hostedPartiesCount: activePartyInvites,
        favoriteTeamsCount,
        predictionsCount: Object.keys(myPredictions).length,
        correctPredictionsCount,
      }),
    [history, activePartyInvites, favoriteTeamsCount, myPredictions, correctPredictionsCount],
  );

  const handleCopyHandle = useCallback(async () => {
    if (!profile) return;
    try {
      await navigator.clipboard.writeText(profile.username);
      setCopiedHandle(true);
      window.setTimeout(() => setCopiedHandle(false), 1800);
    } catch {
      // Clipboard unavailable in restricted contexts
    }
  }, [profile]);

  const handleSaveDisplayName = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile || savingName) return;
    const trimmed = displayNameDraft.trim().slice(0, BLUEPRINT_LIMITS.displayNameMax);
    if (!trimmed) {
      setProfileError('Display name cannot be empty.');
      return;
    }
    if (trimmed === profile.displayName) {
      setEditingName(false);
      return;
    }

    setSavingName(true);
    setProfileError(null);
    try {
      await updateDoc(doc(db, 'users', profile.uid), {
        displayName: trimmed,
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'usernames', profile.username), {
        displayName: trimmed,
      }).catch(() => {});
      onProfileChange({ ...profile, displayName: trimmed });
      setEditingName(false);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `users/${profile.uid}`);
      } catch {
        setProfileError('Could not update your display name right now.');
      }
    } finally {
      setSavingName(false);
    }
  };

  const handleToggleShareWatchHistory = async () => {
    if (!profile || sharingToggleBusy) return;
    const nextShare = !profile.shareWatchHistory;
    setSharingToggleBusy(true);
    setProfileError(null);
    const userPath = `users/${profile.uid}`;
    try {
      await updateDoc(doc(db, 'users', profile.uid), {
        shareWatchHistory: nextShare,
        updatedAt: serverTimestamp(),
      });

      if (!nextShare) {
        const snap = await getDocs(
          query(
            collection(db, 'users', profile.uid, 'sharedWatches'),
            where('ownerId', '==', profile.uid),
            limit(50),
          ),
        );
        await Promise.all(
          snap.docs.map((d) =>
            deleteDoc(doc(db, 'users', profile.uid, 'sharedWatches', d.id)).catch(() => {}),
          ),
        );
      }

      onProfileChange({ ...profile, shareWatchHistory: nextShare });
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, userPath);
      } catch {
        setProfileError('Could not update sharing privacy right now.');
      }
    } finally {
      setSharingToggleBusy(false);
    }
  };

  const toolRows = [
    {
      label: 'Watch Party',
      description: 'Join with a room code or start a synced room',
      mobileDesc: 'Synced rooms & invites',
      icon: Users,
      badge: activePartyInvites > 0 ? activePartyInvites : undefined,
      onClick: onOpenParty,
    },
    {
      label: 'Link Extractor',
      description: 'Paste any video or webpage link to play',
      mobileDesc: 'Play any video URL',
      icon: Link2,
      onClick: onOpenExtractor,
    },
    {
      label: 'Install App',
      description: 'Add StreamFlix to your home screen',
      mobileDesc: 'Home screen shortcut',
      icon: Download,
      onClick: onOpenInstallGuide,
    },
    {
      label: 'Support StreamFlix',
      description: 'A quick note from the creator',
      mobileDesc: 'Creator note & QR',
      icon: Heart,
      accent: 'text-rose-400',
      onClick: onOpenSupport,
    },
  ];

  const getBadgeIcon = (icon: string) =>
    icon === 'eye'
      ? Eye
      : icon === 'flame'
        ? Flame
        : icon === 'moon'
          ? Moon
          : icon === 'trophy'
            ? Trophy
            : icon === 'sparkles'
              ? Sparkles
              : Film;

  return (
    <>
      {/* ================================================================ */}
      {/* MOBILE-ONLY CINEMATIC PROFILE LAYOUT (matches attached reference) */}
      {/* ================================================================ */}
      <div className="space-y-4 pb-6 md:hidden">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/10 bg-[var(--sv-surface)] px-3.5 text-xs font-semibold text-[var(--sv-text)] active:scale-[0.97]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>
        )}

        {profileError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-2xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-300"
          >
            <span>{profileError}</span>
            <button
              type="button"
              onClick={() => setProfileError(null)}
              className="text-red-300"
              aria-label="Dismiss error"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Cinematic Hero Profile Card */}
        <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#101218] p-5">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-16 -right-12 h-48 w-48 rounded-full bg-[var(--sv-accent)]/20 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-16 -left-10 h-44 w-44 rounded-full bg-[var(--sv-accent)]/10 blur-3xl"
          />

          <div className="relative flex flex-col items-center text-center">
            <div className="flex w-full items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] font-semibold tracking-[0.22em] text-[var(--sv-accent)] uppercase">
                  Profile
                </span>
                <span className="h-px w-8 bg-[var(--sv-accent)]/60" aria-hidden="true" />
              </div>

              {isSignedIn && profile ? (
                <button
                  type="button"
                  onClick={() => {
                    void signOut(auth);
                    onProfileChange(null);
                  }}
                  className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/45 px-3 py-1.5 text-[11px] font-semibold text-white/80 active:scale-[0.96]"
                >
                  <LogOut className="h-3 w-3" />
                  <span>Sign Out</span>
                </button>
              ) : null}
            </div>

            <div className="mt-4">
              {isSignedIn && profile ? (
                <button
                  type="button"
                  onClick={() => setShowAvatarEditor((v) => !v)}
                  className="relative inline-flex aspect-square h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full p-0 ring-2 ring-[var(--sv-accent)] active:scale-[0.96]"
                  title="Change profile photo"
                >
                  <UserAvatar
                    src={profile.avatarData}
                    name={profile.displayName}
                    size="lg"
                    className="!h-full !w-full border-0"
                  />
                  <span className="absolute right-0 bottom-0 z-10 inline-flex h-6.5 w-6.5 items-center justify-center rounded-full border-2 border-[#101218] bg-[var(--sv-accent)] text-[var(--sv-accent-fg)] shadow-md">
                    <Camera className="h-3 w-3" />
                  </span>
                </button>
              ) : (
                <div className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-[var(--sv-accent)] bg-white/5 text-[var(--sv-accent)]">
                  <LogIn className="h-8 w-8" />
                </div>
              )}
            </div>

            {isSignedIn && profile && editingName ? (
              <form
                onSubmit={(e) => void handleSaveDisplayName(e)}
                className="mt-3 flex w-full max-w-xs flex-col items-center gap-2"
              >
                <input
                  type="text"
                  value={displayNameDraft}
                  onChange={(e) => setDisplayNameDraft(e.target.value)}
                  maxLength={BLUEPRINT_LIMITS.displayNameMax}
                  autoFocus
                  aria-label="Edit display name"
                  className="w-full rounded-full border border-[var(--sv-accent)] bg-black/60 px-4 py-2 text-center text-sm font-semibold text-white focus:outline-none"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={savingName}
                    className="rounded-full bg-[var(--sv-accent)] px-4 py-1.5 text-xs font-bold text-[var(--sv-accent-fg)] disabled:opacity-60"
                  >
                    {savingName ? 'Saving…' : 'Save'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingName(false)}
                    className="rounded-full border border-white/15 px-3.5 py-1.5 text-xs text-white/75"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <div className="mt-3 flex items-center justify-center gap-1.5">
                <h1 className="max-w-[240px] truncate font-display text-2xl font-extrabold tracking-tight text-white">
                  {isSignedIn && profile ? profile.displayName : 'Your Account'}
                </h1>
                {isSignedIn && profile && (
                  <button
                    type="button"
                    onClick={() => {
                      setDisplayNameDraft(profile.displayName);
                      setEditingName(true);
                    }}
                    aria-label="Edit display name"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-white/75 active:scale-[0.94]"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}

            {isSignedIn && profile ? (
              <button
                type="button"
                onClick={() => void handleCopyHandle()}
                className="mt-1.5 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/45 px-3 py-1 font-mono text-[11px] text-white/80 active:scale-[0.96]"
              >
                <span>@{profile.username}</span>
                {copiedHandle ? (
                  <Check className="h-3 w-3 text-emerald-400" />
                ) : (
                  <Copy className="h-3 w-3 opacity-70" />
                )}
              </button>
            ) : (
              <>
                <p className="mt-1 text-xs text-white/70">
                  Sign in for friends, chat &amp; Watch Party sync
                </p>
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="mt-4 inline-flex h-11 items-center justify-center rounded-full bg-[var(--sv-accent)] px-7 text-sm font-bold text-[var(--sv-accent-fg)] shadow-lg shadow-black/40 active:scale-[0.97]"
                >
                  Sign In
                </button>
              </>
            )}

            {/* Embedded 3-Card Stat Strip */}
            <div className="mt-5 grid w-full grid-cols-3 gap-2">
              <button
                type="button"
                onClick={onOpenHistory}
                className="flex flex-col items-center rounded-2xl border border-white/10 bg-black/45 px-2 py-3 active:scale-[0.96]"
              >
                <span className="font-display text-xl font-extrabold text-[var(--sv-accent)] tabular-nums">
                  {history.length}
                </span>
                <span className="mt-0.5 text-[10px] font-semibold tracking-wide text-white/70 uppercase">
                  Watched
                </span>
              </button>
              <button
                type="button"
                onClick={onOpenFriends}
                className="flex flex-col items-center rounded-2xl border border-white/10 bg-black/45 px-2 py-3 active:scale-[0.96]"
              >
                <span className="font-display text-xl font-extrabold text-white tabular-nums">
                  {unreadFriendsCount}
                </span>
                <span className="mt-0.5 text-[10px] font-semibold tracking-wide text-white/70 uppercase">
                  Unread
                </span>
              </button>
              <button
                type="button"
                onClick={onOpenParty}
                className="flex flex-col items-center rounded-2xl border border-white/10 bg-black/45 px-2 py-3 active:scale-[0.96]"
              >
                <span
                  className={`font-display text-xl font-extrabold tabular-nums ${
                    activePartyInvites > 0 ? 'text-rose-400' : 'text-white'
                  }`}
                >
                  {activePartyInvites}
                </span>
                <span className="mt-0.5 text-[10px] font-semibold tracking-wide text-white/70 uppercase">
                  Invites
                </span>
              </button>
            </div>
          </div>

          {isSignedIn && profile && showAvatarEditor && (
            <div className="relative mt-5 border-t border-white/10 pt-5">
              <AvatarUploader
                uid={profile.uid}
                displayName={profile.displayName}
                currentAvatar={profile.avatarData}
                onAvatarUpdated={(nextAvatar) =>
                  onProfileChange({ ...profile, avatarData: nextAvatar })
                }
              />
            </div>
          )}
        </section>

        {/* Share Watch Activity Toggle Card */}
        {isSignedIn && profile && (
          <section className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[var(--sv-surface)] px-4 py-3.5">
            <div className="flex min-w-0 items-center gap-3">
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  profile.shareWatchHistory
                    ? 'bg-emerald-500/15 text-emerald-400'
                    : 'bg-[var(--sv-surface-2)] text-[var(--sv-muted)]'
                }`}
              >
                {profile.shareWatchHistory ? (
                  <Eye className="h-4.5 w-4.5" />
                ) : (
                  <EyeOff className="h-4.5 w-4.5" />
                )}
              </span>
              <div className="min-w-0">
                <div className="text-sm font-bold text-[var(--sv-text)]">
                  Share Watch Activity
                </div>
                <div className="truncate text-[11px] text-[var(--sv-muted)]">
                  {profile.shareWatchHistory
                    ? 'Visible to your friends'
                    : 'Private — hidden from friends'}
                </div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={profile.shareWatchHistory}
              disabled={sharingToggleBusy}
              onClick={() => void handleToggleShareWatchHistory()}
              aria-label="Toggle sharing watch history with friends"
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition active:scale-[0.95] disabled:opacity-60 ${
                profile.shareWatchHistory
                  ? 'border-[var(--sv-accent)] bg-[var(--sv-accent)]'
                  : 'border-[var(--sv-border)] bg-[var(--sv-surface-2)]'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full transition ${
                  profile.shareWatchHistory
                    ? 'translate-x-5.5 bg-[var(--sv-accent-fg)]'
                    : 'translate-x-0.5 bg-[var(--sv-muted)]'
                }`}
              />
            </button>
          </section>
        )}

        {/* Horizontal Streak & Badges Showcase Rail */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="font-display text-base font-bold text-[var(--sv-text)]">
              Streak &amp; Badges
            </h2>
            <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-[var(--sv-accent)] tabular-nums">
              <Flame className="h-3.5 w-3.5" />
              <span>{streakAndBadges.streakDays}d</span>
            </span>
          </div>

          <div className="flex snap-x snap-mandatory gap-2.5 overflow-x-auto pb-1">
            {streakAndBadges.badges.map((badge) => {
              const BadgeIcon = getBadgeIcon(badge.icon);
              return (
                <div
                  key={badge.id}
                  title={badge.hint}
                  className={`flex w-[112px] shrink-0 snap-start flex-col items-center gap-1.5 rounded-2xl border px-3 py-3 text-center ${
                    badge.unlocked
                      ? 'border-[var(--sv-accent)]/50 bg-[var(--sv-accent-soft)] text-[var(--sv-text)]'
                      : 'border-white/8 bg-[var(--sv-surface)] text-[var(--sv-muted)]/60'
                  }`}
                >
                  <span
                    className={`flex h-9 w-9 items-center justify-center rounded-full ${
                      badge.unlocked
                        ? 'bg-[var(--sv-accent)] text-[var(--sv-accent-fg)]'
                        : 'bg-[var(--sv-surface-2)] text-[var(--sv-muted)]/60'
                    }`}
                  >
                    <BadgeIcon className="h-4 w-4" />
                  </span>
                  <span className="line-clamp-1 text-[11px] font-bold">{badge.label}</span>
                </div>
              );
            })}
          </div>
        </section>

        {/* 2x2 Quick Action Grid (Settings stays in header bar) */}
        <section className="space-y-2.5">
          <h2 className="px-0.5 font-display text-base font-bold text-[var(--sv-text)]">
            Quick Tools
          </h2>
          <div className="grid grid-cols-2 gap-2.5">
            {toolRows.map((row) => {
              const Icon = row.icon;
              return (
                <button
                  key={row.label}
                  type="button"
                  onClick={row.onClick}
                  className="relative flex flex-col items-start gap-2.5 rounded-2xl border border-white/10 bg-[var(--sv-surface)] p-4 text-left transition active:scale-[0.97]"
                >
                  {typeof row.badge === 'number' && row.badge > 0 && (
                    <span className="absolute top-3 right-3 inline-flex min-w-[20px] items-center justify-center rounded-full bg-rose-500 px-1.5 font-mono text-[10px] leading-5 font-bold text-white tabular-nums">
                      {row.badge > 99 ? '99+' : row.badge}
                    </span>
                  )}
                  <span
                    className={`flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--sv-surface-2)] ${
                      row.accent || 'text-[var(--sv-accent)]'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-[var(--sv-text)]">
                      {row.label}
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-[var(--sv-muted)]">
                      {row.mobileDesc}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* ================================================================ */}
      {/* DESKTOP PROFILE LAYOUT (unchanged)                               */}
      {/* ================================================================ */}
      <div className="mx-auto hidden max-w-2xl space-y-5 pb-6 md:block">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--sv-border)] bg-[var(--sv-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--sv-text)] transition hover:border-[var(--sv-accent)] hover:text-[var(--sv-accent)] active:scale-[0.97]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>
        )}

        {profileError && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-2xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-300"
          >
            <span>{profileError}</span>
            <button
              type="button"
              onClick={() => setProfileError(null)}
              className="text-red-300 hover:text-white"
              aria-label="Dismiss error"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <section className="relative overflow-hidden rounded-2xl border border-[var(--sv-border)] bg-[var(--sv-surface)] p-5">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-20 -right-20 h-52 w-52 rounded-full bg-[var(--sv-accent)]/12 blur-3xl"
          />

          <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-4">
              {isSignedIn && profile ? (
                <button
                  type="button"
                  onClick={() => setShowAvatarEditor((v) => !v)}
                  className="group relative inline-flex aspect-square h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full p-0 ring-2 ring-[var(--sv-accent)]/80 ring-offset-2 ring-offset-[var(--sv-surface)] transition hover:ring-[var(--sv-accent)] active:scale-[0.96]"
                  title="Change profile photo"
                >
                  <UserAvatar
                    src={profile.avatarData}
                    name={profile.displayName}
                    size="lg"
                    className="!h-full !w-full border-0"
                  />
                  <span className="absolute -right-0.5 -bottom-0.5 z-10 inline-flex h-6 w-6 items-center justify-center rounded-full border-2 border-[var(--sv-surface)] bg-[var(--sv-accent)] text-[var(--sv-accent-fg)] shadow-sm">
                    <Camera className="h-3 w-3" />
                  </span>
                </button>
              ) : (
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-2 border-[var(--sv-accent)]/70 bg-[var(--sv-surface-2)] text-[var(--sv-accent)]">
                  <LogIn className="h-6 w-6" />
                </div>
              )}

              <div className="min-w-0 flex-1 space-y-1">
                {isSignedIn && profile && editingName ? (
                  <form
                    onSubmit={(e) => void handleSaveDisplayName(e)}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <input
                      type="text"
                      value={displayNameDraft}
                      onChange={(e) => setDisplayNameDraft(e.target.value)}
                      maxLength={BLUEPRINT_LIMITS.displayNameMax}
                      autoFocus
                      aria-label="Edit display name"
                      className="w-40 rounded-xl border border-[var(--sv-accent)] bg-[var(--sv-bg)] px-3 py-1.5 text-sm font-semibold text-[var(--sv-text)] focus:outline-none sm:w-48"
                    />
                    <button
                      type="submit"
                      disabled={savingName}
                      className="rounded-xl bg-[var(--sv-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--sv-accent-fg)] disabled:opacity-60"
                    >
                      {savingName ? 'Saving…' : 'Save'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingName(false)}
                      className="rounded-xl border border-[var(--sv-border)] px-2.5 py-1.5 text-xs text-[var(--sv-muted)] hover:text-[var(--sv-text)]"
                    >
                      Cancel
                    </button>
                  </form>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="truncate font-display text-xl font-bold text-[var(--sv-text)]">
                      {isSignedIn && profile ? profile.displayName : 'Your Account'}
                    </h1>
                    {isSignedIn && profile && (
                      <button
                        type="button"
                        onClick={() => {
                          setDisplayNameDraft(profile.displayName);
                          setEditingName(true);
                        }}
                        className="rounded-lg p-1 text-[var(--sv-muted)] transition hover:bg-[var(--sv-surface-2)] hover:text-[var(--sv-accent)]"
                        title="Edit display name"
                        aria-label="Edit display name"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}

                {isSignedIn && profile ? (
                  <button
                    type="button"
                    onClick={() => void handleCopyHandle()}
                    title="Copy username"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--sv-muted)] transition hover:text-[var(--sv-accent)]"
                  >
                    <span className="font-mono">@{profile.username}</span>
                    {copiedHandle ? (
                      <span className="inline-flex items-center gap-0.5 text-[11px] text-emerald-400">
                        <Check className="h-3 w-3" />
                        Copied
                      </span>
                    ) : (
                      <Copy className="h-3 w-3 opacity-75" />
                    )}
                  </button>
                ) : (
                  <p className="truncate text-xs text-[var(--sv-muted)]">
                    Sign in for friends, chat &amp; Watch Party
                  </p>
                )}
              </div>
            </div>

            {isSignedIn && profile ? (
              <button
                type="button"
                onClick={() => {
                  void signOut(auth);
                  onProfileChange(null);
                }}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border border-[var(--sv-border)] bg-[var(--sv-bg)]/80 px-4 py-2 text-xs font-semibold whitespace-nowrap text-[var(--sv-muted)] transition hover:border-red-500/50 hover:text-red-400 active:scale-[0.97]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="shrink-0 rounded-full bg-[var(--sv-accent)] px-5 py-2 text-xs font-semibold whitespace-nowrap text-[var(--sv-accent-fg)] transition hover:bg-[var(--sv-accent-hover)] active:scale-[0.97]"
              >
                Sign In
              </button>
            )}
          </div>

          {isSignedIn && profile && showAvatarEditor && (
            <div className="relative mt-5 border-t border-[var(--sv-border)] pt-5">
              <AvatarUploader
                uid={profile.uid}
                displayName={profile.displayName}
                currentAvatar={profile.avatarData}
                onAvatarUpdated={(nextAvatar) =>
                  onProfileChange({ ...profile, avatarData: nextAvatar })
                }
              />
            </div>
          )}

          {isSignedIn && profile && (
            <div className="relative mt-4 flex items-center justify-between gap-3 border-t border-[var(--sv-border)]/70 pt-4">
              <div className="flex min-w-0 items-center gap-2.5">
                {profile.shareWatchHistory ? (
                  <Eye className="h-4 w-4 shrink-0 text-emerald-400" />
                ) : (
                  <EyeOff className="h-4 w-4 shrink-0 text-[var(--sv-muted)]" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[var(--sv-text)]">
                    Share Watch Activity
                  </div>
                  <div className="truncate text-[11px] text-[var(--sv-muted)]">
                    {profile.shareWatchHistory
                      ? 'Friends can see what you watch'
                      : 'Private — hidden from friends'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={profile.shareWatchHistory}
                disabled={sharingToggleBusy}
                onClick={() => void handleToggleShareWatchHistory()}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition active:scale-[0.96] disabled:opacity-60 ${
                  profile.shareWatchHistory
                    ? 'border-[var(--sv-accent)] bg-[var(--sv-accent)]'
                    : 'border-[var(--sv-border)] bg-[var(--sv-surface-2)]'
                }`}
                aria-label="Toggle sharing watch history with friends"
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full transition ${
                    profile.shareWatchHistory
                      ? 'translate-x-5.5 bg-[var(--sv-accent-fg)]'
                      : 'translate-x-0.5 bg-[var(--sv-muted)]'
                  }`}
                />
              </button>
            </div>
          )}

          <div className="relative mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--sv-border)]/70 pt-3.5">
            <span className="inline-flex items-center gap-1 rounded-md border border-amber-500/35 bg-amber-500/12 px-2 py-1 font-mono text-[11px] font-bold text-amber-300 tabular-nums">
              <Flame className="h-3.5 w-3.5" />
              <span>{streakAndBadges.streakDays}d streak</span>
            </span>
            {streakAndBadges.badges.map((badge) => {
              const BadgeIcon = getBadgeIcon(badge.icon);
              return (
                <span
                  key={badge.id}
                  title={badge.hint}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold transition ${
                    badge.unlocked
                      ? 'border-[var(--sv-accent)]/45 bg-[var(--sv-accent-soft)] text-[var(--sv-text)]'
                      : 'border-[var(--sv-border)]/60 bg-[var(--sv-bg)]/40 text-[var(--sv-muted)]/60'
                  }`}
                >
                  <BadgeIcon className={`h-3 w-3 ${badge.unlocked ? 'text-[var(--sv-accent)]' : ''}`} />
                  <span>{badge.label}</span>
                </span>
              );
            })}
          </div>
        </section>

        <section className="grid grid-cols-3 divide-x divide-[var(--sv-border)] rounded-2xl border border-[var(--sv-border)] bg-[var(--sv-surface)]">
          <button
            type="button"
            onClick={onOpenHistory}
            className="flex flex-col items-center gap-0.5 px-3 py-3.5 transition hover:bg-[var(--sv-surface-2)]/60"
          >
            <span className="font-display text-lg font-bold text-[var(--sv-text)] tabular-nums">
              {history.length}
            </span>
            <span className="text-[11px] text-[var(--sv-muted)]">Watched</span>
          </button>
          <button
            type="button"
            onClick={onOpenFriends}
            className="flex flex-col items-center gap-0.5 px-3 py-3.5 transition hover:bg-[var(--sv-surface-2)]/60"
          >
            <span className="font-display text-lg font-bold text-[var(--sv-text)] tabular-nums">
              {unreadFriendsCount}
            </span>
            <span className="text-[11px] text-[var(--sv-muted)]">Unread</span>
          </button>
          <button
            type="button"
            onClick={onOpenParty}
            className="flex flex-col items-center gap-0.5 px-3 py-3.5 transition hover:bg-[var(--sv-surface-2)]/60"
          >
            <span className="font-display text-lg font-bold text-[var(--sv-text)] tabular-nums">
              {activePartyInvites}
            </span>
            <span className="text-[11px] text-[var(--sv-muted)]">Invites</span>
          </button>
        </section>

        <section className="divide-y divide-[var(--sv-border)] overflow-hidden rounded-2xl border border-[var(--sv-border)] bg-[var(--sv-surface)]">
          {toolRows.map((row) => {
            const Icon = row.icon;
            return (
              <button
                key={row.label}
                type="button"
                onClick={row.onClick}
                className="flex w-full items-center gap-3.5 px-4 py-3.5 text-left transition hover:bg-[var(--sv-surface-2)]/70 active:scale-[0.99]"
              >
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--sv-surface-2)] ${row.accent || 'text-[var(--sv-text)]'}`}
                >
                  <Icon className="h-4.5 w-4.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold text-[var(--sv-text)]">
                      {row.label}
                    </span>
                    {typeof row.badge === 'number' && row.badge > 0 && (
                      <span className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-rose-500 px-1.5 font-mono text-[10px] leading-4 font-bold text-white tabular-nums">
                        {row.badge > 99 ? '99+' : row.badge}
                      </span>
                    )}
                  </div>
                  <p className="truncate text-xs text-[var(--sv-muted)]">{row.description}</p>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[var(--sv-muted)]" />
              </button>
            );
          })}
        </section>
      </div>
    </>
  );
}
