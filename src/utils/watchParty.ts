import {
  deleteDoc,
  doc,
  getDoc,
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

export const WATCH_INVITE_TTL_MS = 30_000;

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

export async function createWatchRoom(opts: {
  profile: UserProfile;
  seed: WatchPartySeed;
  privacy: 'invite' | 'code';
  controlMode: 'host' | 'everyone';
  invitedUids: string[];
}): Promise<WatchRoom> {
  const { profile, seed, privacy, controlMode } = opts;
  const cleanInvites = Array.from(
    new Set(opts.invitedUids.filter((uid) => uid && uid !== profile.uid)),
  ).slice(0, 50);

  // Try up to 4 times to avoid a random code collision
  let roomId = generateWatchRoomCode();
  for (let i = 0; i < 4; i++) {
    try {
      const snap = await getDoc(doc(db, 'watchRooms', roomId));
      if (!snap.exists()) break;
      roomId = generateWatchRoomCode();
    } catch {
      // Permission-denied on an existing private room means collision — regenerate
      roomId = generateWatchRoomCode();
    }
  }

  const inviteExpiresAt = Date.now() + WATCH_INVITE_TTL_MS;
  const inviteExpiresMap: Record<string, number> = {};
  for (const invUid of cleanInvites) {
    inviteExpiresMap[invUid] = inviteExpiresAt;
  }

  const cleanTitle = seed.title.trim().slice(0, 200) || 'Watch Party';
  const cleanStreamUrl = seed.streamUrl.trim().slice(0, 1500);
  const payload: Record<string, unknown> = {
    id: roomId,
    hostId: profile.uid,
    hostUsername: profile.username,
    hostDisplayName: (profile.displayName || profile.username).slice(0, 48),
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

  if (seed.pageUrl && seed.pageUrl.trim()) {
    payload.pageUrl = seed.pageUrl.trim().slice(0, 1200);
  }
  if (seed.posterUrl && seed.posterUrl.trim()) {
    payload.posterUrl = seed.posterUrl.trim().slice(0, 1200);
  }

  await setDoc(doc(db, 'watchRooms', roomId), payload);
  await joinWatchRoom(roomId, profile, 'host');
  await sendRoomSystemMessage(
    roomId,
    profile,
    `${profile.displayName} started the Watch Party`,
  );

  return {
    id: roomId,
    hostId: profile.uid,
    hostUsername: profile.username,
    hostDisplayName: (profile.displayName || profile.username).slice(0, 48),
    title: cleanTitle,
    streamUrl: cleanStreamUrl,
    pageUrl: seed.pageUrl?.trim().slice(0, 1200),
    posterUrl: seed.posterUrl?.trim().slice(0, 1200),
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
): Promise<void> {
  const memberPayload: Record<string, unknown> = {
    uid: profile.uid,
    username: profile.username,
    displayName: (profile.displayName || profile.username).slice(0, 48),
    role,
    state: 'ready',
    currentTime: 0,
    joinedAt: serverTimestamp(),
    lastSeenAt: serverTimestamp(),
  };
  if (profile.avatarData && profile.avatarData.length <= 24000) {
    memberPayload.avatarData = profile.avatarData;
  }
  await setDoc(doc(db, 'watchRooms', roomId, 'members', profile.uid), memberPayload);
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
    currentTime: Math.round(safeTime * 10) / 10,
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
    syncVersion: number;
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
    playbackTime: Math.round(safeTime * 10) / 10,
    playbackRate: safeRate,
    syncVersion: patch.syncVersion,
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

export async function addQueueItemToRoom(
  roomId: string,
  currentQueue: WatchQueueItem[],
  item: WatchQueueItem,
): Promise<void> {
  const next = [...currentQueue, item].slice(0, 20);
  await updateDoc(doc(db, 'watchRooms', roomId), {
    queue: next,
    updatedAt: serverTimestamp(),
  });
}

export async function removeQueueItemFromRoom(
  roomId: string,
  currentQueue: WatchQueueItem[],
  itemId: string,
): Promise<void> {
  const next = currentQueue.filter((q) => q.id !== itemId);
  await updateDoc(doc(db, 'watchRooms', roomId), {
    queue: next,
    updatedAt: serverTimestamp(),
  });
}

export async function playQueueItemInRoom(
  roomId: string,
  currentQueue: WatchQueueItem[],
  item: WatchQueueItem,
  syncVersion: number,
): Promise<void> {
  const nextQueue = currentQueue.filter((q) => q.id !== item.id);
  const payload: Record<string, unknown> = {
    title: item.title.slice(0, 200),
    streamUrl: item.streamUrl.slice(0, 1500),
    source: item.source,
    playbackKind: item.playbackKind,
    format: item.format,
    isPlaying: false,
    playbackTime: 0,
    syncVersion: syncVersion + 1,
    queue: nextQueue,
    updatedAt: serverTimestamp(),
  };
  if (item.pageUrl) payload.pageUrl = item.pageUrl.slice(0, 1200);
  if (item.posterUrl) payload.posterUrl = item.posterUrl.slice(0, 1200);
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
  const msgId = makeId('msg');
  const payload: Record<string, unknown> = {
    id: msgId,
    roomId,
    senderId: profile.uid,
    senderUsername: profile.username,
    senderDisplayName: (profile.displayName || profile.username).slice(0, 48),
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
  const msgId = makeId('sys');
  await setDoc(doc(db, 'watchRooms', roomId, 'messages', msgId), {
    id: msgId,
    roomId,
    senderId: profile.uid,
    senderUsername: profile.username,
    senderDisplayName: (profile.displayName || profile.username).slice(0, 48),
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
  const msgId = makeId('poll');
  await setDoc(doc(db, 'watchRooms', roomId, 'messages', msgId), {
    id: msgId,
    roomId,
    senderId: profile.uid,
    senderUsername: profile.username,
    senderDisplayName: (profile.displayName || profile.username).slice(0, 48),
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

