import {
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db } from '../firebase';
import type {
  UserProfile,
  WatchPartyEmoji,
  WatchPartySeed,
  WatchQueueItem,
  WatchRoom,
  WatchRoomMember,
} from '../types';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const WATCH_INVITE_TTL_MS = 5 * 60_000;

export function formatInviteRemaining(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins > 0) return `${mins}m ${String(secs).padStart(2, '0')}s`;
  return `${secs}s`;
}

export function getWatchInviteExpiryMs(room: WatchRoom, uid: string): number {
  const perUser = room.inviteExpiresMap?.[uid];
  if (typeof perUser === 'number' && Number.isFinite(perUser) && perUser > 0) {
    return perUser;
  }
  if (
    typeof room.inviteExpiresAt === 'number' &&
    Number.isFinite(room.inviteExpiresAt) &&
    room.inviteExpiresAt > 0
  ) {
    return room.inviteExpiresAt;
  }
  // Legacy rooms without expiry timestamp fall back to createdAt + 30s
  const rawCreated = (room as unknown as { createdAt?: { toMillis?: () => number; seconds?: number } }).createdAt;
  if (rawCreated && typeof rawCreated.toMillis === 'function') {
    return rawCreated.toMillis() + WATCH_INVITE_TTL_MS;
  }
  if (rawCreated && typeof rawCreated.seconds === 'number') {
    return rawCreated.seconds * 1000 + WATCH_INVITE_TTL_MS;
  }
  return 0;
}

export function isWatchInviteActive(room: WatchRoom, uid: string, nowMs = Date.now()): boolean {
  if (room.status !== 'active') return false;
  if (!room.invitedUids.includes(uid)) return false;
  const expiry = getWatchInviteExpiryMs(room, uid);
  return expiry > nowMs;
}

export function generateWatchRoomCode(): string {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 6; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
  }
  return code;
}

export function normalizeRoomCode(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^A-Z2-9]/g, '')
    .slice(0, 6);
}

export function isValidWatchRoomCode(code: string): boolean {
  return /^[A-Z2-9]{6}$/.test(code);
}

export function formatPartyTimestamp(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function formatWatchPartyError(err: unknown, fallback: string): string {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
  if (code === 'permission-denied') {
    return 'Permission denied while starting Watch Party. Please sign out and back in, or check your connection.';
  }
  if (code === 'unavailable' || code === 'deadline-exceeded') {
    return 'Network is slow or offline. Please try again in a moment.';
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}

export async function createWatchRoom(opts: {
  profile: UserProfile;
  seed: WatchPartySeed;
  privacy: 'invite' | 'code';
  controlMode: 'host' | 'everyone';
  invitedUids: string[];
}): Promise<WatchRoom> {
  const { profile, seed, privacy, controlMode } = opts;
  const cleanStreamUrl = (seed.streamUrl || '').trim().slice(0, 1500);
  if (!cleanStreamUrl) {
    throw new Error('This video stream is not ready yet. Wait a second for it to load and try again.');
  }
  if (!profile.uid || !profile.username) {
    throw new Error('Please sign in again before starting a Watch Party.');
  }

  const cleanInvites = Array.from(
    new Set(opts.invitedUids.filter((uid) => uid && uid !== profile.uid)),
  ).slice(0, 50);

  const inviteExpiresAt = Date.now() + WATCH_INVITE_TTL_MS;
  const inviteExpiresMap: Record<string, number> = {};
  for (const invUid of cleanInvites) {
    inviteExpiresMap[invUid] = inviteExpiresAt;
  }

  const cleanTitle = (seed.title || '').trim().slice(0, 200) || 'Watch Party';
  const cleanDisplayName = (profile.displayName || profile.username).trim().slice(0, 48) || profile.username;
  const cleanPageUrl = seed.pageUrl?.trim().slice(0, 1200) || undefined;
  const cleanPosterUrl = seed.posterUrl?.trim().slice(0, 1200) || undefined;

  let roomId = generateWatchRoomCode();
  let created = false;
  let lastError: unknown = null;

  // Create directly without failing getDoc probes (private rooms reject get on missing docs).
  // Retry once with a fresh 6-char code only if a rare collision triggers permission-denied.
  for (let attempt = 0; attempt < 2; attempt++) {
    const payload: Record<string, unknown> = {
      id: roomId,
      hostId: profile.uid,
      hostUsername: profile.username,
      hostDisplayName: cleanDisplayName,
      title: cleanTitle,
      streamUrl: cleanStreamUrl,
      source: seed.source,
      playbackKind: seed.playbackKind,
      format: seed.format,
      privacy,
      controlMode,
      status: 'active',
      isPlaying: false,
      playbackTime: 0,
      playbackRate: 1,
      syncVersion: 1,
      invitedUids: cleanInvites,
      inviteExpiresAt: cleanInvites.length > 0 ? inviteExpiresAt : 0,
      inviteExpiresMap,
      coHostUids: [],
      queue: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (cleanPageUrl) payload.pageUrl = cleanPageUrl;
    if (cleanPosterUrl) payload.posterUrl = cleanPosterUrl;

    try {
      await withTimeout(
        setDoc(doc(db, 'watchRooms', roomId), payload),
        12_000,
        'Starting the Watch Party timed out. Check your connection and try again.',
      );
      created = true;
      break;
    } catch (err) {
      lastError = err;
      const code =
        err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
      if (code === 'permission-denied' && attempt === 0) {
        roomId = generateWatchRoomCode();
        continue;
      }
      throw new Error(formatWatchPartyError(err, 'Could not start Watch Party right now.'));
    }
  }

  if (!created) {
    throw new Error(formatWatchPartyError(lastError, 'Could not start Watch Party right now.'));
  }

  // Add host member immediately (don't block launching the room if system message lags)
  await withTimeout(
    joinWatchRoom(roomId, profile, 'host', { isNewHost: true }),
    10_000,
    'Room created, but joining member list timed out.',
  ).catch(() => {});

  void sendRoomSystemMessage(
    roomId,
    profile,
    `${cleanDisplayName} started the Watch Party`,
  );

  return {
    id: roomId,
    hostId: profile.uid,
    hostUsername: profile.username,
    hostDisplayName: cleanDisplayName,
    title: cleanTitle,
    streamUrl: cleanStreamUrl,
    pageUrl: cleanPageUrl,
    posterUrl: cleanPosterUrl,
    source: seed.source,
    playbackKind: seed.playbackKind,
    format: seed.format,
    privacy,
    controlMode,
    status: 'active',
    isPlaying: false,
    playbackTime: 0,
    playbackRate: 1,
    syncVersion: 1,
    invitedUids: cleanInvites,
    inviteExpiresAt: cleanInvites.length > 0 ? inviteExpiresAt : 0,
    inviteExpiresMap,
    coHostUids: [],
    queue: [],
  };
}

export async function joinWatchRoom(
  roomId: string,
  profile: UserProfile,
  role: 'host' | 'cohost' | 'guest' = 'guest',
  opts?: { isNewHost?: boolean },
): Promise<{ joinedNew: boolean }> {
  const memberRef = doc(db, 'watchRooms', roomId, 'members', profile.uid);
  const cleanDisplayName = (profile.displayName || profile.username).trim().slice(0, 48) || profile.username;
  const safeAvatar =
    profile.avatarData && profile.avatarData.length <= 24000 ? profile.avatarData : undefined;

  if (!opts?.isNewHost) {
    try {
      const existing = await getDoc(memberRef);
      if (existing.exists()) {
        const data = existing.data() as { lastSeenAt?: { toMillis?: () => number } };
        const lastSeenMs = data.lastSeenAt?.toMillis ? data.lastSeenAt.toMillis() : 0;
        const staleRejoin = !lastSeenMs || Date.now() - lastSeenMs > 120_000;
        // Preserve immutable joinedAt field required by Firestore rules on update
        const updatePayload: Record<string, unknown> = {
          displayName: cleanDisplayName,
          state: 'ready',
          lastSeenAt: serverTimestamp(),
        };
        if (safeAvatar) {
          updatePayload.avatarData = safeAvatar;
        }
        await updateDoc(memberRef, updatePayload);
        return { joinedNew: staleRejoin };
      }
    } catch {
      // Fall through to create attempt
    }
  }

  const memberPayload: Record<string, unknown> = {
    uid: profile.uid,
    username: profile.username,
    displayName: cleanDisplayName,
    role,
    state: 'ready',
    currentTime: 0,
    joinedAt: serverTimestamp(),
    lastSeenAt: serverTimestamp(),
  };
  if (safeAvatar) {
    memberPayload.avatarData = safeAvatar;
  }
  await setDoc(memberRef, memberPayload);
  return { joinedNew: !opts?.isNewHost };
}

export async function updateMemberStatus(
  roomId: string,
  uid: string,
  state: WatchRoomMember['state'],
  currentTime: number,
): Promise<void> {
  const safeTime = Number.isFinite(currentTime) && currentTime >= 0 ? Math.min(86400, currentTime) : 0;
  await updateDoc(doc(db, 'watchRooms', roomId, 'members', uid), {
    state,
    currentTime: Math.round(safeTime * 100) / 100,
    lastSeenAt: serverTimestamp(),
  });
}

export async function leaveWatchRoom(roomId: string, uid: string): Promise<void> {
  await deleteDoc(doc(db, 'watchRooms', roomId, 'members', uid)).catch(() => {});
}

export async function endWatchRoom(roomId: string): Promise<void> {
  await updateDoc(doc(db, 'watchRooms', roomId), {
    status: 'ended',
    isPlaying: false,
    updatedAt: serverTimestamp(),
  });
}

export async function updateRoomPlayback(
  roomId: string,
  patch: {
    isPlaying: boolean;
    playbackTime: number;
    playbackRate?: number;
    syncVersion?: number;
  },
): Promise<void> {
  const safeTime =
    Number.isFinite(patch.playbackTime) && patch.playbackTime >= 0
      ? Math.min(86400, patch.playbackTime)
      : 0;
  const safeRate =
    typeof patch.playbackRate === 'number' && Number.isFinite(patch.playbackRate)
      ? Math.max(0.5, Math.min(2.5, patch.playbackRate))
      : 1;
  await updateDoc(doc(db, 'watchRooms', roomId), {
    isPlaying: patch.isPlaying,
    playbackTime: Math.round(safeTime * 100) / 100,
    playbackRate: safeRate,
    syncVersion: increment(1),
    updatedAt: serverTimestamp(),
  });
}

export async function inviteFriendsToRoom(
  roomId: string,
  currentInvited: string[],
  addUids: string[],
  currentInviteExpiresMap?: Record<string, number>,
): Promise<void> {
  const next = Array.from(new Set([...currentInvited, ...addUids])).slice(0, 50);
  const expiresAt = Date.now() + WATCH_INVITE_TTL_MS;
  const nextMap: Record<string, number> = { ...(currentInviteExpiresMap || {}) };
  for (const uid of addUids) {
    if (uid) nextMap[uid] = expiresAt;
  }
  await updateDoc(doc(db, 'watchRooms', roomId), {
    invitedUids: next,
    inviteExpiresAt: expiresAt,
    inviteExpiresMap: nextMap,
    updatedAt: serverTimestamp(),
  });
}

export async function updateRoomControlSettings(
  roomId: string,
  patch: { privacy?: 'invite' | 'code'; controlMode?: 'host' | 'everyone' },
): Promise<void> {
  await updateDoc(doc(db, 'watchRooms', roomId), {
    ...patch,
    updatedAt: serverTimestamp(),
  });
}

export async function transferRoomHost(
  roomId: string,
  newHost: { uid: string; username: string; displayName: string },
  currentCoHosts: string[],
): Promise<void> {
  const nextCoHosts = currentCoHosts.filter((id) => id !== newHost.uid);
  await updateDoc(doc(db, 'watchRooms', roomId), {
    hostId: newHost.uid,
    hostUsername: newHost.username,
    hostDisplayName: newHost.displayName.slice(0, 48),
    coHostUids: nextCoHosts,
    updatedAt: serverTimestamp(),
  });
}

export async function toggleRoomCoHost(
  roomId: string,
  targetUid: string,
  currentCoHosts: string[],
): Promise<void> {
  const isAlready = currentCoHosts.includes(targetUid);
  const next = isAlready
    ? currentCoHosts.filter((id) => id !== targetUid)
    : [...currentCoHosts, targetUid].slice(0, 10);
  await updateDoc(doc(db, 'watchRooms', roomId), {
    coHostUids: next,
    updatedAt: serverTimestamp(),
  });
  await updateDoc(doc(db, 'watchRooms', roomId, 'members', targetUid), {
    role: isAlready ? 'guest' : 'cohost',
    lastSeenAt: serverTimestamp(),
  }).catch(() => {});
}

export async function kickRoomMember(roomId: string, targetUid: string): Promise<void> {
  await deleteDoc(doc(db, 'watchRooms', roomId, 'members', targetUid));
}

export async function setQueueItemInRoom(
  roomId: string,
  item: WatchQueueItem,
): Promise<void> {
  const cleanItem: Record<string, unknown> = {
    id: item.id,
    title: item.title.trim().slice(0, 200) || 'Up Next',
    streamUrl: item.streamUrl.trim().slice(0, 1500),
    source: item.source,
    playbackKind: item.playbackKind,
    format: item.format,
    addedBy: item.addedBy.trim().toLowerCase(),
  };
  if (item.pageUrl?.trim()) cleanItem.pageUrl = item.pageUrl.trim().slice(0, 1200);
  if (item.posterUrl?.trim()) cleanItem.posterUrl = item.posterUrl.trim().slice(0, 1200);
  await updateDoc(doc(db, 'watchRooms', roomId), {
    queue: [cleanItem],
    updatedAt: serverTimestamp(),
  });
}

export async function clearQueueInRoom(roomId: string): Promise<void> {
  await updateDoc(doc(db, 'watchRooms', roomId), {
    queue: [],
    updatedAt: serverTimestamp(),
  });
}

export async function playQueueItemInRoom(
  roomId: string,
  item: WatchQueueItem,
  syncVersion: number,
): Promise<void> {
  const payload: Record<string, unknown> = {
    title: item.title.trim().slice(0, 200) || 'Watch Party',
    streamUrl: item.streamUrl.trim().slice(0, 1500),
    source: item.source,
    playbackKind: item.playbackKind,
    format: item.format,
    isPlaying: false,
    playbackTime: 0,
    syncVersion: syncVersion + 1,
    queue: [],
    pageUrl: item.pageUrl?.trim() ? item.pageUrl.trim().slice(0, 1200) : deleteField(),
    posterUrl: item.posterUrl?.trim() ? item.posterUrl.trim().slice(0, 1200) : deleteField(),
    updatedAt: serverTimestamp(),
  };
  await updateDoc(doc(db, 'watchRooms', roomId), payload);
}

export async function sendRoomChatMessage(
  roomId: string,
  profile: UserProfile,
  text: string,
  opts?: { kind?: 'chat' | 'timestamp'; timestampSec?: number },
): Promise<void> {
  const cleanText = text.trim().slice(0, 800);
  if (!cleanText) return;
  const cleanUsername = profile.username.trim().toLowerCase();
  const cleanDisplayName =
    (profile.displayName || '').trim().slice(0, 48) || cleanUsername;
  const msgId = makeId('msg');
  const payload: Record<string, unknown> = {
    id: msgId,
    roomId,
    senderId: profile.uid,
    senderUsername: cleanUsername,
    senderDisplayName: cleanDisplayName,
    kind: opts?.kind || 'chat',
    text: cleanText,
    createdAt: serverTimestamp(),
  };
  if (typeof opts?.timestampSec === 'number' && Number.isFinite(opts.timestampSec)) {
    payload.timestampSec = Math.max(0, Math.min(86400, Math.round(opts.timestampSec)));
  }
  await setDoc(doc(db, 'watchRooms', roomId, 'messages', msgId), payload);
}

export async function sendRoomSystemMessage(
  roomId: string,
  profile: UserProfile,
  text: string,
): Promise<void> {
  const cleanUsername = profile.username.trim().toLowerCase();
  const cleanDisplayName =
    (profile.displayName || '').trim().slice(0, 48) || cleanUsername;
  const msgId = makeId('sys');
  await setDoc(doc(db, 'watchRooms', roomId, 'messages', msgId), {
    id: msgId,
    roomId,
    senderId: profile.uid,
    senderUsername: cleanUsername,
    senderDisplayName: cleanDisplayName,
    kind: 'system',
    text: text.trim().slice(0, 800),
    createdAt: serverTimestamp(),
  }).catch(() => {});
}

export async function sendRoomPoll(
  roomId: string,
  profile: UserProfile,
  question: string,
  options: string[],
): Promise<void> {
  const cleanQ = question.trim().slice(0, 200);
  const cleanOpts = options.map((o) => o.trim().slice(0, 80)).filter(Boolean).slice(0, 4);
  if (!cleanQ || cleanOpts.length < 2) {
    throw new Error('Enter a question and at least 2 options.');
  }
  const cleanUsername = profile.username.trim().toLowerCase();
  const cleanDisplayName =
    (profile.displayName || '').trim().slice(0, 48) || cleanUsername;
  const msgId = makeId('poll');
  await setDoc(doc(db, 'watchRooms', roomId, 'messages', msgId), {
    id: msgId,
    roomId,
    senderId: profile.uid,
    senderUsername: cleanUsername,
    senderDisplayName: cleanDisplayName,
    kind: 'poll',
    text: cleanQ,
    pollOptions: cleanOpts,
    pollVotes: {},
    createdAt: serverTimestamp(),
  });
}

export async function voteOnRoomPoll(
  roomId: string,
  msgId: string,
  uid: string,
  optionIndex: number,
  _currentVotes?: Record<string, number>,
): Promise<void> {
  await updateDoc(doc(db, 'watchRooms', roomId, 'messages', msgId), {
    [`pollVotes.${uid}`]: optionIndex,
  });
}

export async function sendRoomMovieSuggestion(
  roomId: string,
  profile: UserProfile,
  item: WatchQueueItem,
): Promise<void> {
  const cleanUsername = profile.username.trim().toLowerCase();
  const cleanDisplayName =
    (profile.displayName || '').trim().slice(0, 48) || cleanUsername;
  const cleanTitle = item.title.trim().slice(0, 200) || 'Movie Suggestion';
  const cleanItem: Record<string, unknown> = {
    id: item.id || makeId('q'),
    title: cleanTitle,
    streamUrl: item.streamUrl.trim().slice(0, 1500),
    source: item.source,
    playbackKind: item.playbackKind,
    format: item.format,
    addedBy: cleanUsername,
  };
  if (item.pageUrl?.trim()) cleanItem.pageUrl = item.pageUrl.trim().slice(0, 1200);
  if (item.posterUrl?.trim()) cleanItem.posterUrl = item.posterUrl.trim().slice(0, 1200);

  const msgId = makeId('sug');
  await setDoc(doc(db, 'watchRooms', roomId, 'messages', msgId), {
    id: msgId,
    roomId,
    senderId: profile.uid,
    senderUsername: cleanUsername,
    senderDisplayName: cleanDisplayName,
    kind: 'suggestion',
    text: cleanTitle,
    suggestedItem: cleanItem,
    pollVotes: { [profile.uid]: 1 },
    createdAt: serverTimestamp(),
  });
}

export async function toggleSuggestionVote(
  roomId: string,
  msgId: string,
  uid: string,
  vote: 1 | -1,
  currentVote?: number,
): Promise<void> {
  await updateDoc(doc(db, 'watchRooms', roomId, 'messages', msgId), {
    [`pollVotes.${uid}`]: currentVote === vote ? deleteField() : vote,
  });
}

export async function sendRoomReaction(
  roomId: string,
  uid: string,
  emoji: WatchPartyEmoji,
): Promise<void> {
  const reactionId = makeId('rx');
  await setDoc(doc(db, 'watchRooms', roomId, 'reactions', reactionId), {
    id: reactionId,
    roomId,
    senderId: uid,
    emoji,
    createdAt: serverTimestamp(),
  });
}

export async function setRoomReadyCheck(roomId: string, active: boolean): Promise<void> {
  await updateDoc(doc(db, 'watchRooms', roomId), {
    readyCheckActive: active,
    countdownAt: active ? 0 : 0,
    updatedAt: serverTimestamp(),
  });
}

export async function toggleMemberReadyForCheck(
  roomId: string,
  uid: string,
  readyForCheck: boolean,
): Promise<void> {
  await updateDoc(doc(db, 'watchRooms', roomId, 'members', uid), {
    readyForCheck,
    lastSeenAt: serverTimestamp(),
  });
}

export async function triggerRoomCountdown(
  roomId: string,
  countdownAtMs: number,
): Promise<void> {
  await updateDoc(doc(db, 'watchRooms', roomId), {
    readyCheckActive: false,
    countdownAt: countdownAtMs,
    updatedAt: serverTimestamp(),
  });
}

