import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  ArrowLeft,
  AtSign,
  Bookmark,
  BookmarkCheck,
  Check,
  Copy,
  Crosshair,
  EyeOff,
  Film,
  LayoutGrid,
  Link2,
  List,
  Loader2,
  MessageCircle,
  Play,
  RefreshCw,
  Search,
  Send,
  Share2,
  Shield,
  Sparkles,
  Trash2,
  Trophy,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BLUEPRINT_LIMITS,
  OperationType,
  canonicalFriendshipId,
  db,
  handleFirestoreError,
  isValidUsernameFormat,
  normalizeUsername,
} from '../firebase';
import {
  isZecarxusOwnerUsername,
  type CatalogItem,
  type CatalogSourceId,
  type ChatMessageItem,
  type FriendshipItem,
  type HistoryEntry,
  type MatchPredictionEntry,
  type NowWatchingEntry,
  type SharedWatchActivity,
  type UserProfile,
  type WatchLaterEntry,
  type WatchRoom,
} from '../types';
import {
  formatGoalEventBadge,
  sanitizeGoalScorers,
  sanitizeSquadPredictions,
  scorePrediction,
} from '../utils/watchExtras';
import {
  AssistBootIcon,
  FootballGoalIcon,
  FreekickGoalIcon,
  KeeperGloveIcon,
  MissedPenaltyIcon,
  MotmStarIcon,
  OwnGoalIcon,
  PenaltyGoalIcon,
  RedCardIcon,
  SecondYellowIcon,
  SubOffBadgeIcon,
  VarDisallowedIcon,
  YellowCardIcon,
} from './FotMobIcons';
import { getRatingTone } from './MatchPredictionModal';
import { formatFotMobRating, PredictionPitch } from './PredictionPitch';
import { AuthPanel } from './AuthModal';
import { SpoilerText } from './SpoilerText';
import { UserAvatar } from './UserAvatar';

function formatMessageTime(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatMessageDayLabel(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  const target = new Date(ms);
  const now = new Date();
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOfDay(now) - startOfDay(target)) / 86_400_000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return target.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    year: target.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}

function formatRelativeActivityTime(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return 'Recently';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return 'Yesterday';
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(ms).toLocaleDateString();
}

/**
 * Extracts a normalized StreamVault username from plain text, @handle,
 * or a pasted invite URL (e.g. https://.../?addFriend=alex_99).
 */
function parseAddFriendInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    if (trimmed.includes('://') || trimmed.includes('addFriend=')) {
      const url = trimmed.includes('://')
        ? new URL(trimmed)
        : new URL(`https://example.com/?${trimmed.replace(/^\?/, '')}`);
      const param = url.searchParams.get('addFriend');
      if (param) return normalizeUsername(param);
    }
  } catch {
    // Fall back to direct handle normalization
  }
  return normalizeUsername(trimmed);
}

const CHAT_STARTERS = [
  'Watching anything good right now?',
  'Movie night later?',
  'Got a series recommendation?',
] as const;

type SocialTab = 'chat' | 'feed' | 'add';

interface LookupResult {
  uid: string;
  username: string;
  displayName: string;
}

interface FriendsSectionProps {
  firebaseUser: User | null;
  authReady: boolean;
  profile: UserProfile | null;
  needsUsernameSetup: boolean;
  onProfileChange: (next: UserProfile | null) => void;
  onWatchSharedMovie: (
    url: string,
    title: string,
    source: CatalogSourceId | 'extractor',
    posterUrl?: string,
  ) => void;
  pendingShareMovie?: { title: string; url: string } | null;
  onClearPendingShareMovie?: () => void;
  initialFriendshipId?: string | null;
  onClearInitialFriendshipId?: () => void;
  onActiveFriendshipChange?: (friendshipId: string | null) => void;
  invitedRooms?: WatchRoom[];
  onJoinWatchParty?: (roomId: string) => void;
  history?: HistoryEntry[];
  favoriteTeamsCount?: number;
  watchLaterItems?: WatchLaterEntry[];
  watchLaterUrls?: Set<string>;
  onToggleWatchLater?: (
    item: Omit<CatalogItem, 'source'> & { source: CatalogSourceId | 'extractor' },
  ) => void;
  onRemoveWatchLater?: (id: string) => void;
  onShareWatchLater?: (title: string, url: string) => void;
  onOpenSports?: () => void;
  myPredictions?: Record<string, MatchPredictionEntry>;
  onPreviewReviewPrank?: () => void;
}

export function FriendsSection({
  firebaseUser,
  authReady,
  profile,
  needsUsernameSetup,
  onProfileChange,
  onWatchSharedMovie,
  pendingShareMovie,
  onClearPendingShareMovie,
  initialFriendshipId,
  onClearInitialFriendshipId,
  onActiveFriendshipChange,
  invitedRooms = [],
  onJoinWatchParty,
  watchLaterUrls,
  onToggleWatchLater,
  onOpenSports,
  myPredictions = {},
  onPreviewReviewPrank,
}: FriendsSectionProps) {
  const [activeTab, setActiveTab] = useState<SocialTab>('chat');

  // Add Friend & Live Lookup state
  const [friendInput, setFriendInput] = useState('');
  const [lookupState, setLookupState] = useState<'idle' | 'searching' | 'found' | 'not-found' | 'invalid' | 'self' | 'error'>('idle');
  const [lookupUser, setLookupUser] = useState<LookupResult | null>(null);
  const [lookupAvatar, setLookupAvatar] = useState<string | undefined>(undefined);
  const [addingFriend, setAddingFriend] = useState(false);
  const [friendActionMsg, setFriendActionMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<'handle' | 'link' | null>(null);

  // Friendships & selection
  const [friendshipsA, setFriendshipsA] = useState<FriendshipItem[]>([]);
  const [friendshipsB, setFriendshipsB] = useState<FriendshipItem[]>([]);
  const [selectedFriendshipId, setSelectedFriendshipId] = useState<string | null>(null);
  const [friendSearch, setFriendSearch] = useState('');
  const [confirmUnfriendId, setConfirmUnfriendId] = useState<string | null>(null);

  // Metadata caches
  const [friendAvatars, setFriendAvatars] = useState<Record<string, string | undefined>>({});
  const [brokenPosters, setBrokenPosters] = useState<Record<string, boolean>>({});
  const [sectionError, setSectionError] = useState<string | null>(null);

  // Chat state
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [holdMenuMsg, setHoldMenuMsg] = useState<ChatMessageItem | null>(null);
  const [pressingMsgId, setPressingMsgId] = useState<string | null>(null);
  const [deletingMsgId, setDeletingMsgId] = useState<string | null>(null);

  // Feed / presence / predictions
  const [activityFeed, setActivityFeed] = useState<SharedWatchActivity[]>([]);
  const [activityLoading, setActivityLoading] = useState(false);
  const [lastFeedSyncMs, setLastFeedSyncMs] = useState<number>(0);
  const [feedFilter, setFeedFilter] = useState<'all' | 'live' | 'watches' | 'predictions'>('all');
  const [feedFriendUid, setFeedFriendUid] = useState<string>('all');
  const [replyTarget, setReplyTarget] = useState<{
    key: string;
    friendUid: string;
    friendName: string;
    friendUsername: string;
    movieTitle?: string;
    movieUrl?: string;
    matchLabel?: string;
  } | null>(null);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [sentReplyKeys, setSentReplyKeys] = useState<Record<string, boolean>>({});
  const [friendPresence, setFriendPresence] = useState<Record<string, NowWatchingEntry>>({});
  const [presenceNowMs, setPresenceNowMs] = useState(() => Date.now());
  const [friendPredictions, setFriendPredictions] = useState<MatchPredictionEntry[]>([]);
  const [viewingPred, setViewingPred] = useState<MatchPredictionEntry | null>(null);
  const [viewingPredTeam, setViewingPredTeam] = useState<'home' | 'away'>('home');
  const [viewingPredMode, setViewingPredMode] = useState<'pitch' | 'list'>('pitch');

  // Owner-only review prank state
  const [prankModalTarget, setPrankModalTarget] = useState<{
    uid: string;
    username: string;
    displayName: string;
  } | null>(null);
  const [prankPrompt, setPrankPrompt] = useState("How's StreamFlix looking?");
  const [sendingPrank, setSendingPrank] = useState(false);
  const [prankNotice, setPrankNotice] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const addInputRef = useRef<HTMLInputElement | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const holdStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const lookupSeqRef = useRef(0);
  const urlInviteHandledRef = useRef(false);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current !== null) window.clearTimeout(holdTimerRef.current);
    };
  }, []);

  // Auto-handle ?addFriend=<username> invite link once signed in
  useEffect(() => {
    if (!authReady || !firebaseUser || !profile || urlInviteHandledRef.current) return;
    try {
      const params = new URLSearchParams(window.location.search);
      const rawInvite = params.get('addFriend');
      if (rawInvite) {
        urlInviteHandledRef.current = true;
        const clean = normalizeUsername(rawInvite);
        if (clean) {
          setFriendInput(`@${clean}`);
          setActiveTab('add');
        }
        params.delete('addFriend');
        const nextQs = params.toString();
        const nextUrl = `${window.location.pathname}${nextQs ? `?${nextQs}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
      }
    } catch {
      // Ignore URL parse errors
    }
  }, [authReady, firebaseUser, profile]);

  const cancelHoldTimer = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    holdStartPosRef.current = null;
    setPressingMsgId(null);
  }, []);

  const startHoldOnMsg = useCallback(
    (msg: ChatMessageItem, x: number, y: number) => {
      cancelHoldTimer();
      holdStartPosRef.current = { x, y };
      setPressingMsgId(msg.id);
      holdTimerRef.current = window.setTimeout(() => {
        setHoldMenuMsg(msg);
        setPressingMsgId(null);
        holdTimerRef.current = null;
        try {
          navigator.vibrate?.(18);
        } catch {
          // Optional haptics
        }
      }, 460);
    },
    [cancelHoldTimer],
  );

  const moveHoldOnMsg = useCallback(
    (x: number, y: number) => {
      const start = holdStartPosRef.current;
      if (!start) return;
      if (Math.hypot(x - start.x, y - start.y) > 10) {
        cancelHoldTimer();
      }
    },
    [cancelHoldTimer],
  );

  const handleCopyFriendMsg = useCallback(async (text: string) => {
    setHoldMenuMsg(null);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Optional clipboard
    }
  }, []);

  const handleDeleteFriendMsg = useCallback(
    async (msg: ChatMessageItem) => {
      if (!firebaseUser || msg.senderId !== firebaseUser.uid) return;
      setDeletingMsgId(msg.id);
      setHoldMenuMsg(null);
      const path = `friendships/${msg.friendshipId}/messages/${msg.id}`;
      try {
        await deleteDoc(doc(db, 'friendships', msg.friendshipId, 'messages', msg.id));
        setMessages((prev) => prev.filter((item) => item.id !== msg.id));
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.DELETE, path);
        } catch {
          setSectionError('Could not delete that message right now.');
        }
      } finally {
        setDeletingMsgId(null);
      }
    },
    [firebaseUser],
  );

  // Merge userA & userB friendship listeners cleanly
  useEffect(() => {
    if (!authReady || !firebaseUser || !profile) {
      setFriendshipsA([]);
      setFriendshipsB([]);
      return;
    }
    const uid = firebaseUser.uid;
    const qA = query(collection(db, 'friendships'), where('userA', '==', uid), limit(50));
    const qB = query(collection(db, 'friendships'), where('userB', '==', uid), limit(50));

    const unsubA = onSnapshot(
      qA,
      (snap) => {
        setFriendshipsA(snap.docs.map((d) => d.data() as FriendshipItem));
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'friendships');
        } catch {
          setSectionError('Unable to sync your friends list right now.');
        }
      },
    );

    const unsubB = onSnapshot(
      qB,
      (snap) => {
        setFriendshipsB(snap.docs.map((d) => d.data() as FriendshipItem));
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'friendships');
        } catch {
          setSectionError('Unable to sync incoming friend requests right now.');
        }
      },
    );

    return () => {
      unsubA();
      unsubB();
    };
  }, [authReady, firebaseUser, profile]);

  const allFriendships = useMemo(() => {
    const map = new Map<string, FriendshipItem>();
    for (const f of [...friendshipsA, ...friendshipsB]) {
      map.set(f.id, f);
    }
    return Array.from(map.values());
  }, [friendshipsA, friendshipsB]);

  const acceptedFriends = useMemo(
    () => allFriendships.filter((f) => f.status === 'accepted'),
    [allFriendships],
  );

  const incomingRequests = useMemo(
    () =>
      allFriendships.filter(
        (f) => f.status === 'pending' && profile && f.requesterId !== profile.uid,
      ),
    [allFriendships, profile],
  );

  const outgoingRequests = useMemo(
    () =>
      allFriendships.filter(
        (f) => f.status === 'pending' && profile && f.requesterId === profile.uid,
      ),
    [allFriendships, profile],
  );

  // Instant live username lookup as the user types (respects firestore.rules `allow get`)
  useEffect(() => {
    if (!authReady || !firebaseUser || !profile) return;
    const raw = friendInput.trim();
    if (!raw) {
      setLookupState('idle');
      setLookupUser(null);
      return;
    }

    const parsed = parseAddFriendInput(raw);
    if (!isValidUsernameFormat(parsed)) {
      setLookupState(parsed.length >= 3 ? 'invalid' : 'idle');
      setLookupUser(null);
      return;
    }
    if (parsed === profile.username) {
      setLookupState('self');
      setLookupUser(null);
      return;
    }

    const seq = ++lookupSeqRef.current;
    setLookupState('searching');
    const timer = window.setTimeout(async () => {
      try {
        const snap = await getDoc(doc(db, 'usernames', parsed));
        if (lookupSeqRef.current !== seq) return;
        if (!snap.exists()) {
          setLookupState('not-found');
          setLookupUser(null);
          setLookupAvatar(undefined);
          return;
        }
        const data = snap.data() as LookupResult;
        setLookupUser({
          uid: data.uid,
          username: data.username || parsed,
          displayName: data.displayName || data.username || parsed,
        });
        setLookupAvatar(undefined);
        setLookupState('found');
        if (data.uid) {
          getDoc(doc(db, 'avatars', data.uid))
            .then((avSnap) => {
              if (lookupSeqRef.current !== seq || !avSnap.exists()) return;
              const raw = (avSnap.data() as { avatarData?: unknown }).avatarData;
              if (typeof raw === 'string') setLookupAvatar(raw);
            })
            .catch(() => {
              // Optional avatar lookup
            });
        }
      } catch {
        if (lookupSeqRef.current !== seq) return;
        setLookupState('error');
        setLookupUser(null);
        setLookupAvatar(undefined);
      }
    }, 320);

    return () => {
      window.clearTimeout(timer);
    };
  }, [authReady, firebaseUser, profile, friendInput]);

  // Jump straight to a conversation when opened via a message notification
  useEffect(() => {
    if (!initialFriendshipId) return;
    if (acceptedFriends.some((f) => f.id === initialFriendshipId)) {
      setSelectedFriendshipId(initialFriendshipId);
      setActiveTab('chat');
      onClearInitialFriendshipId?.();
    }
  }, [initialFriendshipId, acceptedFriends, onClearInitialFriendshipId]);

  useEffect(() => {
    if (pendingShareMovie) {
      setActiveTab('chat');
    }
  }, [pendingShareMovie]);

  useEffect(() => {
    if (selectedFriendshipId && !acceptedFriends.some((f) => f.id === selectedFriendshipId)) {
      setSelectedFriendshipId(null);
    }
  }, [acceptedFriends, selectedFriendshipId]);

  useEffect(() => {
    onActiveFriendshipChange?.(selectedFriendshipId);
    return () => {
      onActiveFriendshipChange?.(null);
    };
  }, [selectedFriendshipId, onActiveFriendshipChange]);

  const activeFriendship = useMemo(
    () => acceptedFriends.find((f) => f.id === selectedFriendshipId) || null,
    [acceptedFriends, selectedFriendshipId],
  );

  const getFriendMeta = useCallback(
    (f: FriendshipItem) => {
      if (!profile) {
        return { uid: f.userB, username: f.userBUsername, displayName: f.userBDisplayName };
      }
      if (f.userA === profile.uid) {
        return { uid: f.userB, username: f.userBUsername, displayName: f.userBDisplayName };
      }
      return { uid: f.userA, username: f.userAUsername, displayName: f.userADisplayName };
    },
    [profile],
  );

  // Hydrate custom avatars for accepted friends + pending requests
  useEffect(() => {
    const allRel = [...acceptedFriends, ...incomingRequests, ...outgoingRequests];
    if (!authReady || !firebaseUser || !profile || allRel.length === 0) {
      setFriendAvatars({});
      return;
    }

    let cancelled = false;
    const uniqueUids = Array.from(new Set(allRel.map((f) => getFriendMeta(f).uid))).slice(0, 40);

    void Promise.all(
      uniqueUids.map(async (uid) => {
        try {
          const snap = await getDoc(doc(db, 'avatars', uid));
          if (!snap.exists()) return [uid, undefined] as const;
          const data = snap.data() as { avatarData?: unknown };
          return [
            uid,
            typeof data.avatarData === 'string' ? data.avatarData : undefined,
          ] as const;
        } catch {
          return [uid, undefined] as const;
        }
      }),
    ).then((entries) => {
      if (cancelled) return;
      const next: Record<string, string | undefined> = {};
      for (const [uid, avatarData] of entries) {
        if (avatarData) next[uid] = avatarData;
      }
      setFriendAvatars(next);
    });

    return () => {
      cancelled = true;
    };
  }, [authReady, firebaseUser, profile, acceptedFriends, incomingRequests, outgoingRequests, getFriendMeta]);

  // Live listener for active 1-on-1 chat messages
  useEffect(() => {
    if (!authReady || !firebaseUser || !activeFriendship) {
      setMessages([]);
      return;
    }
    const fid = activeFriendship.id;
    const msgPath = `friendships/${fid}/messages`;
    const q = query(
      collection(db, 'friendships', fid, 'messages'),
      where('friendshipId', '==', fid),
      limit(100),
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: ChatMessageItem[] = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          const ts = data.createdAt as { toMillis?: () => number } | undefined;
          return {
            id: String(data.id || d.id),
            friendshipId: String(data.friendshipId || fid),
            senderId: String(data.senderId || ''),
            senderUsername: String(data.senderUsername || ''),
            text: String(data.text || ''),
            sharedMovieTitle:
              typeof data.sharedMovieTitle === 'string' ? data.sharedMovieTitle : undefined,
            sharedMovieUrl:
              typeof data.sharedMovieUrl === 'string' ? data.sharedMovieUrl : undefined,
            createdAtMs: ts?.toMillis ? ts.toMillis() : Date.now(),
          };
        });
        list.sort((a, b) => a.createdAtMs - b.createdAtMs);
        setMessages(list);
        setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, msgPath);
        } catch {
          setSectionError('Unable to load chat messages right now.');
        }
      },
    );

    return unsub;
  }, [authReady, firebaseUser, activeFriendship]);

  // Refresh friends activity feed + presence + predictions
  const refreshFriendActivity = useCallback(async () => {
    if (!authReady || !firebaseUser || !profile || acceptedFriends.length === 0) {
      setActivityFeed([]);
      return;
    }

    setActivityLoading(true);
    try {
      const targetFriends = acceptedFriends.slice(0, 15);
      const allItems: SharedWatchActivity[] = [];

      await Promise.all(
        targetFriends.map(async (f) => {
          const friend = getFriendMeta(f);
          const colPath = `users/${friend.uid}/sharedWatches`;
          try {
            const snap = await getDocs(
              query(
                collection(db, 'users', friend.uid, 'sharedWatches'),
                where('ownerId', '==', friend.uid),
                limit(8),
              ),
            );
            for (const d of snap.docs) {
              const data = d.data() as Record<string, unknown>;
              const ts = data.watchedAt as { toMillis?: () => number } | undefined;
              allItems.push({
                id: `${friend.uid}_${d.id}`,
                ownerId: friend.uid,
                ownerUsername: String(data.ownerUsername || friend.username),
                ownerDisplayName: friend.displayName,
                title: String(data.title || 'Untitled'),
                siteName: String(data.siteName || 'StreamFlix'),
                source:
                  data.source === 'horizon' || data.source === 'sodium' || data.source === 'rust'
                    ? data.source
                    : 'extractor',
                pageUrl: String(data.pageUrl || ''),
                posterUrl: typeof data.posterUrl === 'string' ? data.posterUrl : undefined,
                watchedAtMs: ts?.toMillis ? ts.toMillis() : 0,
              });
            }
          } catch (err) {
            try {
              handleFirestoreError(err, OperationType.LIST, colPath);
            } catch {
              // Skip individual friend feeds if sharing was toggled off
            }
          }
        }),
      );

      allItems.sort((a, b) => b.watchedAtMs - a.watchedAtMs);
      setActivityFeed(allItems.slice(0, 24));
      setBrokenPosters({});

      const collectedPreds: MatchPredictionEntry[] = [];
      await Promise.all(
        targetFriends.map(async (f) => {
          const friend = getFriendMeta(f);
          try {
            const snap = await getDocs(
              query(
                collection(db, 'users', friend.uid, 'predictions'),
                where('ownerId', '==', friend.uid),
                limit(20),
              ),
            );
            for (const d of snap.docs) {
              const data = d.data() as Record<string, unknown>;
              const ts = data.updatedAt as { toMillis?: () => number } | undefined;
              const homeScore = Number(data.homeScore || 0);
              const awayScore = Number(data.awayScore || 0);
              const actualHome =
                typeof data.actualHomeScore === 'number' ? data.actualHomeScore : undefined;
              const actualAway =
                typeof data.actualAwayScore === 'number' ? data.actualAwayScore : undefined;
              const scorers = sanitizeGoalScorers(data.goalScorers);
              const squadPreds = sanitizeSquadPredictions(data.squadPredictions);
              const resolvedHit =
                typeof data.isHit === 'boolean'
                  ? data.isHit
                  : typeof actualHome === 'number' && typeof actualAway === 'number'
                    ? homeScore === actualHome && awayScore === actualAway
                    : undefined;
              collectedPreds.push({
                matchId: String(data.matchId || d.id),
                rawMatchId: typeof data.rawMatchId === 'string' ? data.rawMatchId : undefined,
                ownerId: friend.uid,
                ownerUsername: String(data.ownerUsername || friend.username),
                homeTeam: String(data.homeTeam || ''),
                awayTeam: String(data.awayTeam || ''),
                competition: typeof data.competition === 'string' ? data.competition : undefined,
                homeScore,
                awayScore,
                goalScorers: scorers.length > 0 ? scorers : undefined,
                squadPredictions: squadPreds.length > 0 ? squadPreds : undefined,
                homeFormation:
                  typeof data.homeFormation === 'string' ? data.homeFormation : undefined,
                awayFormation:
                  typeof data.awayFormation === 'string' ? data.awayFormation : undefined,
                actualHomeScore: actualHome,
                actualAwayScore: actualAway,
                isHit: resolvedHit,
                startTime: typeof data.startTime === 'string' ? data.startTime : undefined,
                updatedAtMs: ts?.toMillis ? ts.toMillis() : 0,
              });
            }
          } catch {
            // Optional friend predictions
          }
        }),
      );
      setFriendPredictions(collectedPreds);
      setLastFeedSyncMs(Date.now());
    } finally {
      setActivityLoading(false);
    }
  }, [authReady, firebaseUser, profile, acceptedFriends, getFriendMeta]);

  useEffect(() => {
    void refreshFriendActivity();
  }, [refreshFriendActivity]);

  // Refresh feed silently if user switches to Feed tab after >= 25s
  useEffect(() => {
    if (activeTab !== 'feed') return;
    if (activityLoading) return;
    if (Date.now() - lastFeedSyncMs > 25_000) {
      void refreshFriendActivity();
    }
  }, [activeTab, activityLoading, lastFeedSyncMs, refreshFriendActivity]);

  // Periodically tick local clock so stale "Watching" entries expire cleanly
  useEffect(() => {
    const id = window.setInterval(() => setPresenceNowMs(Date.now()), 20_000);
    return () => window.clearInterval(id);
  }, []);

  // Real-time listeners for accepted friends' live Now Watching presence
  useEffect(() => {
    if (!authReady || !firebaseUser || !profile || acceptedFriends.length === 0) {
      setFriendPresence({});
      return;
    }
    const target = acceptedFriends.slice(0, 15);
    const unsubs = target.map((f) => {
      const friend = getFriendMeta(f);
      return onSnapshot(
        doc(db, 'users', friend.uid, 'presence', 'now'),
        (pSnap) => {
          setFriendPresence((prev) => {
            if (!pSnap.exists()) {
              if (!(friend.uid in prev)) return prev;
              const next = { ...prev };
              delete next[friend.uid];
              return next;
            }
            const d = pSnap.data() as Record<string, unknown>;
            const ts = d.updatedAt as { toMillis?: () => number } | undefined;
            const entry: NowWatchingEntry = {
              ownerId: friend.uid,
              title: String(d.title || 'Watching'),
              source:
                d.source === 'horizon' || d.source === 'sodium' || d.source === 'rust'
                  ? d.source
                  : 'extractor',
              pageUrl: String(d.pageUrl || ''),
              posterUrl: typeof d.posterUrl === 'string' ? d.posterUrl : undefined,
              isPlaying: Boolean(d.isPlaying),
              updatedAtMs: ts?.toMillis ? ts.toMillis() : Date.now(),
            };
            return { ...prev, [friend.uid]: entry };
          });
        },
        () => {
          // Ignore transient permission errors if unfriended
        },
      );
    });
    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, firebaseUser, profile, acceptedFriends, getFriendMeta]);

  const sendRequestToUser = async (targetData: LookupResult) => {
    if (!profile) return;
    setFriendActionMsg(null);
    const fid = canonicalFriendshipId(profile.uid, targetData.uid);
    const existingLocal = allFriendships.find((f) => f.id === fid);
    if (existingLocal) {
      setFriendActionMsg({
        type: 'err',
        text:
          existingLocal.status === 'accepted'
            ? `You and @${targetData.username} are already friends.`
            : `A friend request with @${targetData.username} is already pending.`,
      });
      return;
    }

    setAddingFriend(true);
    try {
      const isUserA = profile.uid < targetData.uid;
      const userA = isUserA ? profile.uid : targetData.uid;
      const userB = isUserA ? targetData.uid : profile.uid;
      const userAUsername = isUserA ? profile.username : targetData.username;
      const userBUsername = isUserA ? targetData.username : profile.username;
      const rawA = isUserA ? profile.displayName : targetData.displayName;
      const rawB = isUserA ? targetData.displayName : profile.displayName;
      const userADisplayName = (rawA?.trim() || userAUsername).slice(
        0,
        BLUEPRINT_LIMITS.displayNameMax,
      );
      const userBDisplayName = (rawB?.trim() || userBUsername).slice(
        0,
        BLUEPRINT_LIMITS.displayNameMax,
      );

      await setDoc(doc(db, 'friendships', fid), {
        id: fid,
        userA,
        userB,
        userAUsername,
        userBUsername,
        userADisplayName,
        userBDisplayName,
        requesterId: profile.uid,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setFriendInput('');
      setLookupState('idle');
      setLookupUser(null);
      setFriendActionMsg({
        type: 'ok',
        text: `Friend request sent to @${targetData.username}!`,
      });
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, `friendships/${fid}`);
      } catch {
        setFriendActionMsg({
          type: 'err',
          text: 'Could not send friend request right now. Please try again.',
        });
      }
    } finally {
      setAddingFriend(false);
    }
  };

  const handleAddFriendSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (lookupState === 'found' && lookupUser) {
      await sendRequestToUser(lookupUser);
      return;
    }

    const parsed = parseAddFriendInput(friendInput);
    if (!isValidUsernameFormat(parsed)) {
      setFriendActionMsg({
        type: 'err',
        text: 'Enter a valid @username or paste a StreamFlix invite link.',
      });
      return;
    }
    if (parsed === profile.username) {
      setFriendActionMsg({ type: 'err', text: 'You cannot add yourself!' });
      return;
    }

    setAddingFriend(true);
    setFriendActionMsg(null);
    try {
      const snap = await getDoc(doc(db, 'usernames', parsed));
      if (!snap.exists()) {
        setFriendActionMsg({
          type: 'err',
          text: `No account found for "@${parsed}". Double-check the spelling.`,
        });
        return;
      }
      const data = snap.data() as LookupResult;
      await sendRequestToUser({
        uid: data.uid,
        username: data.username || parsed,
        displayName: data.displayName || data.username || parsed,
      });
    } catch {
      setFriendActionMsg({
        type: 'err',
        text: 'Could not look up that username right now.',
      });
    } finally {
      setAddingFriend(false);
    }
  };

  const handleAcceptRequest = async (friendshipId: string) => {
    setSectionError(null);
    try {
      await updateDoc(doc(db, 'friendships', friendshipId), {
        status: 'accepted',
        updatedAt: serverTimestamp(),
      });
      setSelectedFriendshipId(friendshipId);
      setActiveTab('chat');
      setFriendActionMsg({ type: 'ok', text: 'Friend added! Say hi.' });
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `friendships/${friendshipId}`);
      } catch {
        setSectionError('Could not accept friend request right now.');
      }
    }
  };

  const handleDeleteFriendship = async (friendshipId: string) => {
    setSectionError(null);
    setConfirmUnfriendId(null);
    try {
      await deleteDoc(doc(db, 'friendships', friendshipId));
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, `friendships/${friendshipId}`);
      } catch {
        setSectionError('Could not update friendship right now.');
      }
    }
  };

  const handleCopyInvite = async (kind: 'handle' | 'link') => {
    if (!profile) return;
    const inviteUrl = `${window.location.origin}/?addFriend=${encodeURIComponent(profile.username)}`;
    if (kind === 'link' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Add me on StreamFlix',
          text: `Add @${profile.username} on StreamFlix to chat and watch together!`,
          url: inviteUrl,
        });
        return;
      } catch {
        // User cancelled or share unsupported — fall through to copy
      }
    }
    try {
      await navigator.clipboard.writeText(kind === 'handle' ? `@${profile.username}` : inviteUrl);
      setCopiedKey(kind);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Clipboard optional
    }
  };

  const handleSendChatMessage = async (e: FormEvent | null, quickText?: string) => {
    e?.preventDefault();
    if (!profile || !activeFriendship) return;
    const text = (quickText ?? chatInput).trim().slice(0, BLUEPRINT_LIMITS.messageMax);
    if (!text && !pendingShareMovie) return;

    setSendingChat(true);
    setSectionError(null);
    const fid = activeFriendship.id;
    const msgId = `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const msgPath = `friendships/${fid}/messages/${msgId}`;

    try {
      const payload: Record<string, unknown> = {
        id: msgId,
        friendshipId: fid,
        senderId: profile.uid,
        senderUsername: profile.username,
        text: text || `Check out "${pendingShareMovie?.title}"`,
        createdAt: serverTimestamp(),
      };
      if (pendingShareMovie) {
        payload.sharedMovieTitle = pendingShareMovie.title.slice(0, BLUEPRINT_LIMITS.titleMax);
        payload.sharedMovieUrl = pendingShareMovie.url.slice(0, BLUEPRINT_LIMITS.urlMax);
      }
      await setDoc(doc(db, 'friendships', fid, 'messages', msgId), payload);
      if (!quickText) setChatInput('');
      onClearPendingShareMovie?.();
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, msgPath);
      } catch {
        setSectionError('Could not send message. Please try again.');
      }
    } finally {
      setSendingChat(false);
    }
  };

  const handleInsertSpoiler = () => {
    const input = chatInputRef.current;
    const start = input?.selectionStart ?? chatInput.length;
    const end = input?.selectionEnd ?? chatInput.length;
    if (end > start) {
      const selected = chatInput.slice(start, end);
      const next = `${chatInput.slice(0, start)}||${selected}||${chatInput.slice(end)}`;
      const caret = end + 4;
      setChatInput(next);
      window.requestAnimationFrame(() => {
        if (!chatInputRef.current) return;
        chatInputRef.current.focus();
        chatInputRef.current.setSelectionRange(caret, caret);
      });
      return;
    }
    const next = `${chatInput.slice(0, start)}||||${chatInput.slice(end)}`;
    const caret = start + 2;
    setChatInput(next);
    window.requestAnimationFrame(() => {
      if (!chatInputRef.current) return;
      chatInputRef.current.focus();
      chatInputRef.current.setSelectionRange(caret, caret);
    });
  };

  const canSendReviewPrank = Boolean(profile && isZecarxusOwnerUsername(profile.username));

  const handleSendReviewPrank = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile || !prankModalTarget || !canSendReviewPrank || sendingPrank) return;
    const cleanPrompt = (prankPrompt.trim() || "How's StreamFlix looking?").slice(0, 200);
    const prankId = `prank_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    setSendingPrank(true);
    setSectionError(null);
    try {
      await setDoc(doc(db, 'reviewPranks', prankId), {
        id: prankId,
        senderId: profile.uid,
        senderUsername: profile.username.trim().toLowerCase(),
        recipientUid: prankModalTarget.uid,
        recipientUsername: prankModalTarget.username.trim().toLowerCase(),
        prompt: cleanPrompt,
        status: 'pending',
        createdAt: serverTimestamp(),
      });
      const targetName = prankModalTarget.username;
      setPrankModalTarget(null);
      setPrankPrompt("How's StreamFlix looking?");
      setPrankNotice(`Review popup sent to @${targetName}!`);
      window.setTimeout(() => setPrankNotice(null), 3500);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, `reviewPranks/${prankId}`);
      } catch {
        setSectionError('Could not send review popup right now.');
      }
    } finally {
      setSendingPrank(false);
    }
  };

  const { predictionsLeaderboard, recentCirclePredictions } = useMemo(() => {
    const byUser = new Map<
      string,
      {
        uid: string;
        username: string;
        count: number;
        hits: number;
        points: number;
        latest?: MatchPredictionEntry;
      }
    >();
    const allEntries: MatchPredictionEntry[] = [];
    const seenKeys = new Set<string>();

    const addEntry = (entry: MatchPredictionEntry) => {
      const dedupe = `${entry.ownerId}_${entry.matchId}`;
      if (seenKeys.has(dedupe)) return;
      seenKeys.add(dedupe);
      allEntries.push(entry);

      const resolved =
        typeof entry.actualHomeScore === 'number' && typeof entry.actualAwayScore === 'number';
      const hit =
        entry.isHit === true ||
        (resolved &&
          entry.homeScore === entry.actualHomeScore &&
          entry.awayScore === entry.actualAwayScore);
      const pts = resolved
        ? scorePrediction(entry, entry.actualHomeScore!, entry.actualAwayScore!)
        : hit
          ? 3
          : 0;

      const existing = byUser.get(entry.ownerId);
      if (!existing) {
        byUser.set(entry.ownerId, {
          uid: entry.ownerId,
          username: entry.ownerUsername,
          count: 1,
          hits: hit ? 1 : 0,
          points: pts,
          latest: entry,
        });
      } else {
        existing.count += 1;
        if (hit) existing.hits += 1;
        existing.points += pts;
        if (!existing.latest || entry.updatedAtMs > existing.latest.updatedAtMs) {
          existing.latest = entry;
        }
      }
    };

    Object.values(myPredictions).forEach(addEntry);
    friendPredictions.forEach(addEntry);

    return {
      predictionsLeaderboard: Array.from(byUser.values()).sort(
        (a, b) => b.hits - a.hits || b.points - a.points || b.count - a.count,
      ),
      recentCirclePredictions: allEntries
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
        .slice(0, 12),
    };
  }, [myPredictions, friendPredictions]);

  const isLivePresence = (uid: string): NowWatchingEntry | null => {
    const entry = friendPresence[uid];
    if (!entry || !entry.isPlaying) return null;
    if (!entry.updatedAtMs || presenceNowMs - entry.updatedAtMs > 2 * 60_000) return null;
    return entry;
  };

  const liveFriends = acceptedFriends
    .map((f) => {
      const meta = getFriendMeta(f);
      const live = isLivePresence(meta.uid);
      return live ? { friendship: f, meta, live } : null;
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const filteredAcceptedFriends = useMemo(() => {
    const q = friendSearch.trim().toLowerCase();
    if (!q) return acceptedFriends;
    return acceptedFriends.filter((f) => {
      const meta = getFriendMeta(f);
      return (
        meta.displayName.toLowerCase().includes(q) ||
        meta.username.toLowerCase().includes(q)
      );
    });
  }, [acceptedFriends, friendSearch, getFriendMeta]);

  const jumpToFriendChat = (friendUid: string) => {
    const match = acceptedFriends.find((f) => f.userA === friendUid || f.userB === friendUid);
    if (!match) return;
    setSelectedFriendshipId(match.id);
    setActiveTab('chat');
    setTimeout(() => chatInputRef.current?.focus(), 80);
  };

  const friendByUid = useMemo(() => {
    const map = new Map<string, { uid: string; username: string; displayName: string; friendshipId: string }>();
    for (const f of acceptedFriends) {
      const meta = getFriendMeta(f);
      map.set(meta.uid, { ...meta, friendshipId: f.id });
    }
    return map;
  }, [acceptedFriends, getFriendMeta]);

  const sendQuickFeedReply = async (e: FormEvent | null, customText?: string) => {
    e?.preventDefault();
    if (!profile || !replyTarget || sendingReply) return;
    const friendRel = acceptedFriends.find(
      (f) => f.userA === replyTarget.friendUid || f.userB === replyTarget.friendUid,
    );
    if (!friendRel) return;

    const text = (customText ?? replyText).trim().slice(0, BLUEPRINT_LIMITS.messageMax);
    if (!text) return;

    setSendingReply(true);
    setSectionError(null);
    const fid = friendRel.id;
    const msgId = `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const msgPath = `friendships/${fid}/messages/${msgId}`;

    try {
      const payload: Record<string, unknown> = {
        id: msgId,
        friendshipId: fid,
        senderId: profile.uid,
        senderUsername: profile.username,
        text,
        createdAt: serverTimestamp(),
      };
      if (replyTarget.movieTitle && replyTarget.movieUrl) {
        payload.sharedMovieTitle = replyTarget.movieTitle.slice(0, BLUEPRINT_LIMITS.titleMax);
        payload.sharedMovieUrl = replyTarget.movieUrl.slice(0, BLUEPRINT_LIMITS.urlMax);
      }
      await setDoc(doc(db, 'friendships', fid, 'messages', msgId), payload);
      const sentKey = replyTarget.key;
      setSentReplyKeys((prev) => ({ ...prev, [sentKey]: true }));
      setReplyText('');
      setReplyTarget(null);
      window.setTimeout(() => {
        setSentReplyKeys((prev) => {
          const next = { ...prev };
          delete next[sentKey];
          return next;
        });
      }, 3200);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, msgPath);
      } catch {
        setSectionError('Could not send your reply right now.');
      }
    } finally {
      setSendingReply(false);
    }
  };

  const lookupExistingFriendship =
    lookupUser && profile
      ? allFriendships.find((f) => f.id === canonicalFriendshipId(profile.uid, lookupUser.uid)) ||
        null
      : null;

  if (!authReady) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-[var(--sv-border)] bg-[var(--sv-surface)] py-20 text-sm text-[var(--sv-muted)]">
        <Loader2 className="mr-2.5 h-4 w-4 animate-spin text-[var(--sv-accent)]" />
        <span>Loading friends…</span>
      </div>
    );
  }

  if (!firebaseUser || !profile || needsUsernameSetup) {
    return (
      <div className="py-4">
        <AuthPanel
          firebaseUser={firebaseUser}
          profile={profile}
          needsUsernameSetup={needsUsernameSetup}
          onProfileReady={(next) => onProfileChange(next)}
        />
      </div>
    );
  }

  const activeFriendMeta = activeFriendship ? getFriendMeta(activeFriendship) : null;
  const activeFriendLive = activeFriendMeta ? isLivePresence(activeFriendMeta.uid) : null;

  const renderChatRoom = () => {
    if (!activeFriendship || !activeFriendMeta) {
      return (
        <div className="flex h-[460px] flex-col items-center justify-center rounded-3xl border border-white/10 bg-[#0E1015] px-6 text-center lg:h-[580px]">
          <div className="flex h-16 w-16 items-center justify-center rounded-3xl border border-amber-400/25 bg-amber-500/10 text-amber-400">
            <MessageCircle className="h-8 w-8" />
          </div>
          <h3 className="mt-4 font-display text-lg font-extrabold text-white">
            {acceptedFriends.length === 0 ? 'Start your watch circle' : 'Pick a conversation'}
          </h3>
          <p className="mt-1.5 max-w-xs text-xs text-white/55">
            {acceptedFriends.length === 0
              ? 'Add friends by @username or share your invite link to chat, share movies, and see what they watch.'
              : 'Tap any friend from the list to chat, share movies, or drop spoiler-tagged reactions.'}
          </p>
          {acceptedFriends.length === 0 && (
            <button
              type="button"
              onClick={() => {
                setActiveTab('add');
                setTimeout(() => addInputRef.current?.focus(), 60);
              }}
              className="mt-5 inline-flex h-10 items-center gap-2 rounded-full bg-amber-500 px-5 text-xs font-bold text-black transition hover:bg-amber-400 active:scale-[0.97]"
            >
              <UserPlus className="h-4 w-4" />
              <span>Add Your First Friend</span>
            </button>
          )}
        </div>
      );
    }

    return (
      <section className="flex h-[calc(100dvh-230px)] min-h-[440px] max-h-[680px] flex-col overflow-hidden rounded-3xl border border-white/10 bg-[#0E1015] lg:h-[600px]">
        {/* Chat Top Bar */}
        <header className="flex items-center justify-between gap-3 border-b border-white/10 bg-black/40 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSelectedFriendshipId(null)}
              aria-label="Back to conversations"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white transition hover:border-amber-400 lg:hidden"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="relative shrink-0">
              <UserAvatar
                name={activeFriendMeta.displayName}
                src={friendAvatars[activeFriendMeta.uid]}
                size="sm"
              />
              {activeFriendLive && (
                <span className="absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full border-2 border-[#0E1015] bg-emerald-400" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="truncate font-display text-sm font-bold text-white">
                {activeFriendMeta.displayName}
              </h3>
              <p className="truncate text-[11px] text-white/55">
                {activeFriendLive ? (
                  <span className="font-medium text-emerald-400">
                    Watching {activeFriendLive.title}
                  </span>
                ) : (
                  <span className="font-mono">@{activeFriendMeta.username}</span>
                )}
              </p>
            </div>
          </div>

          {activeFriendLive?.pageUrl && (
            <button
              type="button"
              onClick={() =>
                onWatchSharedMovie(
                  activeFriendLive.pageUrl,
                  activeFriendLive.title,
                  activeFriendLive.source,
                  activeFriendLive.posterUrl,
                )
              }
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 text-[11px] font-bold text-emerald-300 ring-1 ring-emerald-400/35 transition hover:bg-emerald-500 hover:text-black"
            >
              <Play className="h-3 w-3 fill-current" />
              <span>Join</span>
            </button>
          )}
        </header>

        {/* Queued Movie Share Card */}
        {pendingShareMovie && (
          <div className="flex items-center justify-between gap-3 border-b border-amber-400/25 bg-amber-500/10 px-4 py-2.5">
            <div className="flex min-w-0 items-center gap-2 text-xs text-amber-200">
              <Film className="h-4 w-4 shrink-0 text-amber-400" />
              <span className="truncate">
                Sharing <strong className="text-white">{pendingShareMovie.title}</strong>
              </span>
            </div>
            <button
              type="button"
              onClick={() => onClearPendingShareMovie?.()}
              className="rounded-full p-1 text-white/60 hover:text-white"
              aria-label="Cancel movie share"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Messages Stream */}
        <div className="flex-1 space-y-2.5 overflow-y-auto px-4 py-4">
          {messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <Sparkles className="h-6 w-6 text-amber-400/65" />
              <p className="mt-2.5 text-sm font-semibold text-white">
                Say hello to {activeFriendMeta.displayName}
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {CHAT_STARTERS.map((starter) => (
                  <button
                    key={starter}
                    type="button"
                    onClick={() => void handleSendChatMessage(null, starter)}
                    className="rounded-full border border-white/12 bg-white/5 px-3.5 py-1.5 text-xs text-white/80 transition hover:border-amber-400 hover:text-amber-200"
                  >
                    {starter}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg, idx) => {
              const isMine = msg.senderId === profile.uid;
              const prevMsg = idx > 0 ? messages[idx - 1] : null;
              const dayLabel = formatMessageDayLabel(msg.createdAtMs);
              const showDayDivider =
                !prevMsg || formatMessageDayLabel(prevMsg.createdAtMs) !== dayLabel;

              return (
                <div key={msg.id}>
                  {showDayDivider && dayLabel && (
                    <div className="my-3 flex items-center justify-center">
                      <span className="rounded-full border border-white/10 bg-black/55 px-3 py-0.5 text-[10px] font-semibold text-white/45">
                        {dayLabel}
                      </span>
                    </div>
                  )}

                  <div className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                    <div
                      onPointerDown={(e) => startHoldOnMsg(msg, e.clientX, e.clientY)}
                      onPointerMove={(e) => moveHoldOnMsg(e.clientX, e.clientY)}
                      onPointerUp={cancelHoldTimer}
                      onPointerCancel={cancelHoldTimer}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setHoldMenuMsg(msg);
                      }}
                      className={`max-w-[82%] select-none rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed transition sm:max-w-[70%] sm:text-[13px] ${
                        pressingMsgId === msg.id ? 'scale-[0.97]' : ''
                      } ${deletingMsgId === msg.id ? 'opacity-40' : ''} ${
                        isMine
                          ? 'rounded-br-md bg-amber-500 text-black font-medium'
                          : 'rounded-bl-md border border-white/10 bg-[#181B24] text-white'
                      }`}
                    >
                      {msg.sharedMovieTitle && msg.sharedMovieUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            onWatchSharedMovie(
                              msg.sharedMovieUrl!,
                              msg.sharedMovieTitle!,
                              'horizon',
                            )
                          }
                          className={`mb-2 flex w-full items-center gap-2.5 rounded-xl border p-2 text-left transition ${
                            isMine
                              ? 'border-black/20 bg-black/15 hover:bg-black/25'
                              : 'border-amber-400/35 bg-black/45 hover:border-amber-400'
                          }`}
                        >
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                              isMine ? 'bg-black text-amber-400' : 'bg-amber-500 text-black'
                            }`}
                          >
                            <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-bold">
                              {msg.sharedMovieTitle}
                            </span>
                            <span
                              className={`block text-[10px] ${
                                isMine ? 'text-black/70' : 'text-amber-300'
                              }`}
                            >
                              Tap to watch
                            </span>
                          </span>
                        </button>
                      )}

                      <p className="whitespace-pre-wrap break-words">
                        <SpoilerText text={msg.text} />
                      </p>
                      <div
                        className={`mt-1 text-right font-mono text-[10px] ${
                          isMine ? 'text-black/60' : 'text-white/40'
                        }`}
                      >
                        {formatMessageTime(msg.createdAtMs)}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
          <div ref={chatEndRef} />
        </div>

        {/* Composer */}
        <form
          onSubmit={(e) => void handleSendChatMessage(e)}
          className="flex items-center gap-2 border-t border-white/10 bg-black/45 p-3"
        >
          <button
            type="button"
            onClick={handleInsertSpoiler}
            title="Wrap selection in ||spoiler|| tags"
            aria-label="Insert spoiler tags"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/12 bg-white/5 text-white/65 transition hover:border-amber-400 hover:text-amber-300"
          >
            <EyeOff className="h-4 w-4" />
          </button>

          <input
            ref={chatInputRef}
            type="text"
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            placeholder={`Message ${activeFriendMeta.displayName}…`}
            maxLength={BLUEPRINT_LIMITS.messageMax}
            className="h-10 min-w-0 flex-1 rounded-full border border-white/12 bg-[#141720] px-4 text-xs text-white placeholder:text-white/40 focus:border-amber-400 focus:outline-none sm:text-sm"
          />

          <button
            type="submit"
            disabled={sendingChat || (!chatInput.trim() && !pendingShareMovie)}
            aria-label="Send message"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-500 text-black transition hover:bg-amber-400 disabled:opacity-40 active:scale-[0.95]"
          >
            {sendingChat ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </button>
        </form>
      </section>
    );
  };

  const renderConversationList = () => (
    <div className="space-y-3">
      {/* Search conversations */}
      {acceptedFriends.length > 0 && (
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-white/40" />
          <input
            type="text"
            value={friendSearch}
            onChange={(e) => setFriendSearch(e.target.value)}
            placeholder="Search friends…"
            className="h-10 w-full rounded-full border border-white/10 bg-[#0E1015] pr-9 pl-10 text-xs text-white placeholder:text-white/40 focus:border-amber-400 focus:outline-none"
          />
          {friendSearch && (
            <button
              type="button"
              onClick={() => setFriendSearch('')}
              aria-label="Clear search"
              className="absolute top-1/2 right-3 -translate-y-1/2 text-white/45 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Horizontal Active Now strip */}
      {acceptedFriends.length > 0 && (
        <div className="sv-scroll-x flex gap-3 pb-1">
          {acceptedFriends.map((f) => {
            const meta = getFriendMeta(f);
            const live = isLivePresence(meta.uid);
            const isSelected = selectedFriendshipId === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setSelectedFriendshipId(f.id)}
                className="flex w-16 shrink-0 flex-col items-center gap-1.5 text-center"
              >
                <div className="relative h-11 w-11 shrink-0">
                  <div
                    className={`relative aspect-square h-11 w-11 overflow-hidden rounded-full p-0 transition ${
                      live
                        ? 'ring-2 ring-emerald-400'
                        : isSelected
                          ? 'ring-2 ring-amber-400'
                          : 'ring-1 ring-white/20'
                    }`}
                  >
                    <UserAvatar
                      name={meta.displayName}
                      src={friendAvatars[meta.uid]}
                      size="md"
                      className="!h-full !w-full border-0"
                    />
                  </div>
                  {live && (
                    <span className="absolute -right-0.5 -bottom-0.5 z-10 h-3 w-3 rounded-full border-2 border-[#08090C] bg-emerald-400" />
                  )}
                </div>
                <span className="w-full truncate text-[11px] font-medium text-white/80">
                  {meta.displayName.split(' ')[0]}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* DM Rows */}
      <div className="space-y-1.5">
        {acceptedFriends.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-white/12 bg-[#0E1015] px-5 py-8 text-center">
            <Users className="mx-auto h-7 w-7 text-amber-400/60" />
            <p className="mt-2.5 text-sm font-bold text-white">No friends yet</p>
            <p className="mt-1 text-xs text-white/55">
              Add someone by @username or share your invite link.
            </p>
            <button
              type="button"
              onClick={() => setActiveTab('add')}
              className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-full bg-amber-500 px-4 text-xs font-bold text-black hover:bg-amber-400"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>Add Friend</span>
            </button>
          </div>
        ) : filteredAcceptedFriends.length === 0 ? (
          <p className="py-6 text-center text-xs text-white/50">
            No friends matched &ldquo;{friendSearch}&rdquo;.
          </p>
        ) : (
          filteredAcceptedFriends.map((f) => {
            const meta = getFriendMeta(f);
            const live = isLivePresence(meta.uid);
            const isSelected = selectedFriendshipId === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setSelectedFriendshipId(f.id)}
                className={`flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition active:scale-[0.99] ${
                  isSelected
                    ? 'border-amber-400/60 bg-amber-500/12'
                    : 'border-white/8 bg-[#0E1015] hover:border-white/20 hover:bg-[#141720]'
                }`}
              >
                <div className="relative shrink-0">
                  <UserAvatar
                    name={meta.displayName}
                    src={friendAvatars[meta.uid]}
                    size="md"
                  />
                  {live && (
                    <span className="absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full border-2 border-[#0E1015] bg-emerald-400" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-bold text-white">
                      {meta.displayName}
                    </span>
                    {live && (
                      <span className="shrink-0 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[9px] font-bold text-emerald-300 uppercase">
                        Live
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-white/55">
                    {live ? (
                      <span className="text-emerald-300/90">Watching {live.title}</span>
                    ) : (
                      <span className="font-mono">@{meta.username} · Tap to chat</span>
                    )}
                  </p>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );

  const renderFeedView = () => {
    const inferKind = (title: string): 'movie' | 'series' =>
      /\b(season|episode|s\d{1,2}e\d{1,2}|series)\b/i.test(title) ? 'series' : 'movie';

    const sourceLabel = (src: SharedWatchActivity['source']) => {
      if (src === 'horizon') return 'SFlix';
      if (src === 'sodium') return 'Vault';
      if (src === 'rust') return 'Sports';
      return 'Web';
    };

    const matchesFriend = (uid: string) => feedFriendUid === 'all' || uid === feedFriendUid;

    const filteredLive = liveFriends.filter(({ meta }) => matchesFriend(meta.uid));

    type TimelineItem =
      | { kind: 'watch'; timestampMs: number; watch: SharedWatchActivity }
      | { kind: 'prediction'; timestampMs: number; pred: MatchPredictionEntry };

    const timelineItems: TimelineItem[] = [];

    if (feedFilter === 'all' || feedFilter === 'watches') {
      for (const watch of activityFeed) {
        if (!matchesFriend(watch.ownerId)) continue;
        timelineItems.push({
          kind: 'watch',
          timestampMs: watch.watchedAtMs || 0,
          watch,
        });
      }
    }

    if (feedFilter === 'all' || feedFilter === 'predictions') {
      const predSource =
        feedFilter === 'predictions'
          ? recentCirclePredictions
          : friendPredictions;
      const seenPreds = new Set<string>();
      for (const pred of predSource) {
        if (!matchesFriend(pred.ownerId)) continue;
        const dedupeKey = `${pred.ownerId}_${pred.matchId}`;
        if (seenPreds.has(dedupeKey)) continue;
        seenPreds.add(dedupeKey);
        timelineItems.push({
          kind: 'prediction',
          timestampMs: pred.updatedAtMs || 0,
          pred,
        });
      }
    }

    timelineItems.sort((a, b) => b.timestampMs - a.timestampMs);

    const activeFilterFriend =
      feedFriendUid !== 'all' ? friendByUid.get(feedFriendUid) || null : null;

    const renderWatchItem = (item: SharedWatchActivity) => {
      const showImg = Boolean(item.posterUrl && !brokenPosters[item.id]);
      const isSaved = Boolean(item.pageUrl && watchLaterUrls?.has(item.pageUrl));
      const replyKey = `watch_${item.id}`;
      const isReplying = replyTarget?.key === replyKey;
      const wasSent = Boolean(sentReplyKeys[replyKey]);
      const liveMatch = isLivePresence(item.ownerId);
      const isSameLiveTitle =
        Boolean(liveMatch) &&
        liveMatch!.title.trim().toLowerCase() === item.title.trim().toLowerCase();

      return (
        <article key={item.id} className="py-5 first:pt-2 last:pb-2">
          {/* Friend Attribution */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() =>
                  setFeedFriendUid((prev) => (prev === item.ownerId ? 'all' : item.ownerId))
                }
                className="shrink-0 rounded-full focus:outline-none"
                title={`Filter by ${item.ownerDisplayName}`}
              >
                <UserAvatar
                  name={item.ownerDisplayName}
                  src={friendAvatars[item.ownerId]}
                  size="sm"
                />
              </button>
              <div className="min-w-0 text-xs leading-tight">
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      setFeedFriendUid((prev) => (prev === item.ownerId ? 'all' : item.ownerId))
                    }
                    className="font-semibold text-[var(--sv-text)] hover:underline"
                  >
                    {item.ownerDisplayName}
                  </button>
                  <span className="text-[var(--sv-muted)]">watched</span>
                  {isSameLiveTitle && (
                    <span className="font-mono text-[10px] font-semibold tracking-wider text-emerald-400 uppercase">
                      · Live now
                    </span>
                  )}
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-[var(--sv-muted)]">
                  @{item.ownerUsername} · {sourceLabel(item.source)} ·{' '}
                  {formatRelativeActivityTime(item.watchedAtMs)}
                </div>
              </div>
            </div>
          </div>

          {/* Media Row */}
          <div className="mt-3 flex gap-3.5 sm:gap-4">
            <button
              type="button"
              onClick={() =>
                item.pageUrl &&
                onWatchSharedMovie(item.pageUrl, item.title, item.source, item.posterUrl)
              }
              className="group relative aspect-[2/3] w-20 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-[var(--sv-surface-2)] sm:w-24"
            >
              {showImg ? (
                <img
                  src={item.posterUrl}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  loading="lazy"
                  onError={() =>
                    setBrokenPosters((prev) => ({ ...prev, [item.id]: true }))
                  }
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-[var(--sv-muted)]">
                  <Film className="h-5 w-5" />
                </div>
              )}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 transition group-hover:bg-black/45">
                <Play className="h-6 w-6 fill-white text-white opacity-0 transition group-hover:opacity-100" />
              </div>
            </button>

            <div className="flex min-w-0 flex-1 flex-col justify-between py-0.5">
              <div>
                <button
                  type="button"
                  onClick={() =>
                    item.pageUrl &&
                    onWatchSharedMovie(item.pageUrl, item.title, item.source, item.posterUrl)
                  }
                  className="text-left"
                >
                  <h3 className="line-clamp-2 font-display text-base font-bold leading-snug text-[var(--sv-text)] transition hover:text-white sm:text-lg">
                    {item.title}
                  </h3>
                </button>
                <p className="mt-1 text-xs text-[var(--sv-muted)]">
                  {inferKind(item.title) === 'series' ? 'Series' : 'Movie'} · {item.siteName || sourceLabel(item.source)}
                </p>
              </div>

              {/* Actions (>=44px mobile touch friendly) */}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {item.pageUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      onWatchSharedMovie(item.pageUrl, item.title, item.source, item.posterUrl)
                    }
                    className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--sv-accent)] px-4 text-xs font-bold whitespace-nowrap text-[var(--sv-accent-fg)] transition hover:bg-[var(--sv-accent-hover)] active:scale-[0.98]"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    <span>Watch</span>
                  </button>
                )}

                {onToggleWatchLater && item.pageUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      onToggleWatchLater({
                        id: item.id,
                        title: item.title,
                        subtitle: `${item.ownerDisplayName} watched`,
                        languages: [],
                        kind: inferKind(item.title),
                        posterUrl: item.posterUrl,
                        pageUrl: item.pageUrl,
                        source: item.source,
                      })
                    }
                    aria-pressed={isSaved}
                    className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border px-3.5 text-xs font-semibold whitespace-nowrap transition active:scale-[0.98] ${
                      isSaved
                        ? 'border-[var(--sv-accent)] bg-[var(--sv-accent-soft)] text-[var(--sv-text)]'
                        : 'border-[var(--sv-border)] bg-[var(--sv-surface)] text-[var(--sv-muted)] hover:border-white/35 hover:text-[var(--sv-text)]'
                    }`}
                  >
                    {isSaved ? (
                      <BookmarkCheck className="h-3.5 w-3.5" />
                    ) : (
                      <Bookmark className="h-3.5 w-3.5" />
                    )}
                    <span>{isSaved ? 'Saved' : 'Watch Later'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (isReplying) {
                      setReplyTarget(null);
                      setReplyText('');
                    } else {
                      setReplyTarget({
                        key: replyKey,
                        friendUid: item.ownerId,
                        friendName: item.ownerDisplayName,
                        friendUsername: item.ownerUsername,
                        movieTitle: item.title,
                        movieUrl: item.pageUrl,
                      });
                      setReplyText('');
                    }
                  }}
                  className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border px-3.5 text-xs font-semibold whitespace-nowrap transition ${
                    isReplying || wasSent
                      ? 'border-white/35 bg-[var(--sv-surface-2)] text-[var(--sv-text)]'
                      : 'border-[var(--sv-border)] bg-transparent text-[var(--sv-muted)] hover:border-white/35 hover:text-[var(--sv-text)]'
                  }`}
                >
                  {wasSent ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span className="text-emerald-300">Sent</span>
                    </>
                  ) : (
                    <>
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>Reply</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Inline Quick Reply Drawer */}
          {isReplying && replyTarget && (
            <div className="sv-fade-up mt-3.5 rounded-xl border border-[var(--sv-border)] bg-[var(--sv-surface)] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-[var(--sv-muted)]">
                  Send to <strong className="text-[var(--sv-text)]">@{replyTarget.friendUsername}</strong> with movie link
                </span>
                <button
                  type="button"
                  onClick={() => jumpToFriendChat(item.ownerId)}
                  className="text-[11px] font-semibold text-[var(--sv-text)] underline-offset-2 hover:underline"
                >
                  Open full chat
                </button>
              </div>
              <div className="sv-scroll-x mt-2.5 flex gap-1.5 pb-1">
                {['Worth watching?', 'Adding to my list', 'Watch Party later?', 'Fire pick'].map(
                  (preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={sendingReply}
                      onClick={() => void sendQuickFeedReply(null, preset)}
                      className="h-8 shrink-0 rounded-md border border-white/12 bg-[var(--sv-surface-2)] px-2.5 text-[11px] font-medium whitespace-nowrap text-[var(--sv-text)] transition hover:border-white/35 disabled:opacity-50"
                    >
                      {preset}
                    </button>
                  ),
                )}
              </div>
              <form
                onSubmit={(e) => void sendQuickFeedReply(e)}
                className="mt-2 flex items-center gap-2"
              >
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={`Ask @${replyTarget.friendUsername} about ${item.title}…`}
                  maxLength={BLUEPRINT_LIMITS.messageMax}
                  autoFocus
                  className="h-10 min-w-0 flex-1 rounded-lg border border-[var(--sv-border)] bg-[var(--sv-bg)] px-3 text-xs text-[var(--sv-text)] placeholder:text-[var(--sv-muted)] focus:border-white/50 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sendingReply || !replyText.trim()}
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--sv-accent)] px-3.5 text-xs font-bold text-[var(--sv-accent-fg)] transition hover:bg-[var(--sv-accent-hover)] disabled:opacity-40"
                >
                  {sendingReply ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  <span>Send</span>
                </button>
              </form>
            </div>
          )}
        </article>
      );
    };

    const renderPredictionItem = (pred: MatchPredictionEntry) => {
      const isMine = Boolean(profile && pred.ownerId === profile.uid);
      const friendMeta = friendByUid.get(pred.ownerId);
      const displayName = isMine
        ? profile?.displayName || 'You'
        : friendMeta?.displayName || `@${pred.ownerUsername}`;
      const myCall = !isMine ? myPredictions[pred.matchId] : undefined;
      const resolved =
        typeof pred.actualHomeScore === 'number' && typeof pred.actualAwayScore === 'number';
      const isExactHit =
        pred.isHit === true ||
        (resolved &&
          pred.homeScore === pred.actualHomeScore &&
          pred.awayScore === pred.actualAwayScore);
      const replyKey = `pred_${pred.ownerId}_${pred.matchId}`;
      const isReplying = replyTarget?.key === replyKey;
      const wasSent = Boolean(sentReplyKeys[replyKey]);

      return (
        <article key={`${pred.ownerId}_${pred.matchId}`} className="py-5 first:pt-2 last:pb-2">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <UserAvatar
                name={displayName}
                src={isMine ? profile?.avatarData : friendAvatars[pred.ownerId]}
                size="sm"
              />
              <div className="min-w-0 text-xs leading-tight">
                <div className="flex flex-wrap items-center gap-x-1.5">
                  <span className="font-semibold text-[var(--sv-text)]">
                    {isMine ? 'You' : displayName}
                  </span>
                  <span className="text-[var(--sv-muted)]">predicted a match</span>
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-[var(--sv-muted)]">
                  @{pred.ownerUsername}
                  {pred.competition ? ` · ${pred.competition}` : ''}
                  {pred.updatedAtMs ? ` · ${formatRelativeActivityTime(pred.updatedAtMs)}` : ''}
                </div>
              </div>
            </div>

            {resolved && (
              <span
                className={`shrink-0 font-mono text-[11px] font-bold ${
                  isExactHit ? 'text-emerald-400' : 'text-[var(--sv-muted)]'
                }`}
              >
                {isExactHit
                  ? 'Exact Hit'
                  : `FT ${pred.actualHomeScore}–${pred.actualAwayScore}`}
              </span>
            )}
          </div>

          {/* Scoreboard row */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[var(--sv-surface)] px-4 py-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2.5 font-display text-sm font-bold text-[var(--sv-text)] sm:text-base">
                <span className="truncate">{pred.homeTeam}</span>
                <span className="shrink-0 font-mono text-base font-extrabold tracking-tight text-white tabular-nums">
                  {pred.homeScore} – {pred.awayScore}
                </span>
                <span className="truncate">{pred.awayTeam}</span>
              </div>
              {pred.goalScorers && pred.goalScorers.length > 0 && (
                <p className="mt-1 truncate text-[11px] text-[var(--sv-muted)]">
                  {pred.goalScorers.map((ev) => formatGoalEventBadge(ev)).join(' · ')}
                </p>
              )}
              {myCall && (
                <p className="mt-1 font-mono text-[11px] text-[var(--sv-muted)]">
                  Your call: <strong className="text-[var(--sv-text)]">{myCall.homeScore}–{myCall.awayScore}</strong>
                </p>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {pred.squadPredictions && pred.squadPredictions.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setViewingPred(pred);
                    setViewingPredTeam('home');
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--sv-border)] bg-[var(--sv-surface-2)] px-3 text-xs font-semibold whitespace-nowrap text-[var(--sv-text)] transition hover:border-white/40"
                >
                  <Shield className="h-3.5 w-3.5" />
                  <span>Lineup ({pred.squadPredictions.length})</span>
                </button>
              )}
              {!isMine && (
                <button
                  type="button"
                  onClick={() => {
                    if (isReplying) {
                      setReplyTarget(null);
                      setReplyText('');
                    } else {
                      setReplyTarget({
                        key: replyKey,
                        friendUid: pred.ownerId,
                        friendName: displayName,
                        friendUsername: pred.ownerUsername,
                        matchLabel: `${pred.homeTeam} ${pred.homeScore}–${pred.awayScore} ${pred.awayTeam}`,
                      });
                      setReplyText('');
                    }
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--sv-border)] px-3 text-xs font-semibold whitespace-nowrap text-[var(--sv-muted)] transition hover:border-white/35 hover:text-[var(--sv-text)]"
                >
                  {wasSent ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span className="text-emerald-300">Sent</span>
                    </>
                  ) : (
                    <>
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>React</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {isReplying && replyTarget && (
            <div className="sv-fade-up mt-3 rounded-xl border border-[var(--sv-border)] bg-[var(--sv-surface)] p-3">
              <div className="sv-scroll-x flex gap-1.5 pb-1">
                {[
                  `${pred.homeTeam} ${pred.homeScore}–${pred.awayScore} ${pred.awayTeam} is a bold call`,
                  'Exact score incoming',
                  'No chance that hits',
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={sendingReply}
                    onClick={() => void sendQuickFeedReply(null, preset)}
                    className="h-8 shrink-0 rounded-md border border-white/12 bg-[var(--sv-surface-2)] px-2.5 text-[11px] font-medium whitespace-nowrap text-[var(--sv-text)] transition hover:border-white/35 disabled:opacity-50"
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <form
                onSubmit={(e) => void sendQuickFeedReply(e)}
                className="mt-2 flex items-center gap-2"
              >
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={`Reply to @${replyTarget.friendUsername}…`}
                  maxLength={BLUEPRINT_LIMITS.messageMax}
                  autoFocus
                  className="h-10 min-w-0 flex-1 rounded-lg border border-[var(--sv-border)] bg-[var(--sv-bg)] px-3 text-xs text-[var(--sv-text)] placeholder:text-[var(--sv-muted)] focus:border-white/50 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sendingReply || !replyText.trim()}
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--sv-accent)] px-3.5 text-xs font-bold text-[var(--sv-accent-fg)] transition hover:bg-[var(--sv-accent-hover)] disabled:opacity-40"
                >
                  {sendingReply ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  <span>Send</span>
                </button>
              </form>
            </div>
          )}
        </article>
      );
    };

    const renderLiveRail = () => (
      <section className="space-y-3">
        <div className="flex items-baseline justify-between border-b border-white/10 pb-2">
          <h3 className="font-display text-sm font-bold tracking-tight text-[var(--sv-text)]">
            Watching Now
          </h3>
          <span className="font-mono text-[11px] text-emerald-400 tabular-nums">
            {filteredLive.length} active
          </span>
        </div>

        {filteredLive.length === 0 ? (
          <p className="py-2 text-xs text-[var(--sv-muted)]">
            {activeFilterFriend
              ? `${activeFilterFriend.displayName} isn’t streaming right now.`
              : 'No friends streaming at this moment.'}
          </p>
        ) : (
          <div className="divide-y divide-white/8">
            {filteredLive.map(({ friendship, meta, live }) => (
              <div
                key={friendship.id}
                className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="relative shrink-0">
                    <UserAvatar
                      name={meta.displayName}
                      src={friendAvatars[meta.uid]}
                      size="sm"
                    />
                    <span className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--sv-bg)] bg-emerald-400" />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold text-[var(--sv-text)]">
                      {meta.displayName}
                    </div>
                    <div className="truncate text-xs text-emerald-300">{live.title}</div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => jumpToFriendChat(meta.uid)}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--sv-border)] bg-[var(--sv-surface)] text-[var(--sv-muted)] transition hover:border-white/35 hover:text-[var(--sv-text)]"
                    title={`Message ${meta.displayName}`}
                    aria-label={`Message ${meta.displayName}`}
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                  </button>
                  {live.pageUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        onWatchSharedMovie(live.pageUrl, live.title, live.source, live.posterUrl)
                      }
                      className="inline-flex h-9 items-center gap-1 rounded-lg bg-[var(--sv-accent)] px-3 text-xs font-bold whitespace-nowrap text-[var(--sv-accent-fg)] transition hover:bg-[var(--sv-accent-hover)]"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      <span>Join</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    );

    const renderStandingsRail = () => (
      <section className="space-y-3">
        <div className="flex items-baseline justify-between border-b border-white/10 pb-2">
          <h3 className="flex items-center gap-1.5 font-display text-sm font-bold tracking-tight text-[var(--sv-text)]">
            <Trophy className="h-3.5 w-3.5 text-[var(--sv-muted)]" />
            <span>Prediction Table</span>
          </h3>
          {onOpenSports && (
            <button
              type="button"
              onClick={onOpenSports}
              className="text-[11px] font-semibold text-[var(--sv-muted)] hover:text-[var(--sv-text)] hover:underline"
            >
              Sports Hub
            </button>
          )}
        </div>

        {predictionsLeaderboard.length === 0 ? (
          <div className="py-2 text-xs text-[var(--sv-muted)]">
            No match calls yet. Predict scores in Sports to compete with friends.
          </div>
        ) : (
          <div className="divide-y divide-white/8">
            {predictionsLeaderboard.slice(0, 6).map((row, idx) => {
              const isSelf = Boolean(profile && row.uid === profile.uid);
              const isSelectedFriend = feedFriendUid === row.uid;
              return (
                <button
                  key={row.uid}
                  type="button"
                  onClick={() => {
                    if (isSelf) {
                      setFeedFilter('predictions');
                      setFeedFriendUid('all');
                    } else {
                      setFeedFriendUid((prev) => (prev === row.uid ? 'all' : row.uid));
                    }
                  }}
                  className={`flex w-full items-center justify-between gap-2 py-2.5 text-left text-xs transition ${
                    isSelectedFriend ? 'text-white' : 'hover:opacity-90'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="w-4 font-mono text-[11px] font-bold text-[var(--sv-muted)] tabular-nums">
                      {idx + 1}
                    </span>
                    <span className="truncate font-semibold text-[var(--sv-text)]">
                      @{row.username}
                      {isSelf ? ' (you)' : ''}
                    </span>
                    <span className="font-mono text-[10px] text-[var(--sv-muted)] tabular-nums">
                      {row.count}
                    </span>
                  </div>
                  <div className="shrink-0 font-mono text-[11px] tabular-nums">
                    <span className="text-emerald-400">{row.hits} exact</span>
                    <span className="mx-1.5 text-[var(--sv-muted)]">·</span>
                    <span className="font-bold text-[var(--sv-text)]">{row.points} pts</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    );

    return (
      <div className="space-y-5">
        {/* Feed Filter Bar & Sync Control */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3.5">
          <div className="sv-scroll-x flex items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'live', label: `Live${liveFriends.length > 0 ? ` (${liveFriends.length})` : ''}` },
                { id: 'watches', label: 'Watched' },
                { id: 'predictions', label: 'Match Calls' },
              ] as const
            ).map((opt) => {
              const active = feedFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFeedFilter(opt.id)}
                  className={`inline-flex h-9 shrink-0 items-center rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap transition ${
                    active
                      ? 'bg-[var(--sv-accent)] text-[var(--sv-accent-fg)]'
                      : 'bg-[var(--sv-surface)] text-[var(--sv-muted)] hover:bg-[var(--sv-surface-2)] hover:text-[var(--sv-text)]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3">
            {lastFeedSyncMs > 0 && (
              <span className="hidden font-mono text-[11px] text-[var(--sv-muted)] sm:inline">
                Synced {formatRelativeActivityTime(lastFeedSyncMs).toLowerCase()}
              </span>
            )}
            <button
              type="button"
              disabled={activityLoading}
              onClick={() => void refreshFriendActivity()}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-[var(--sv-border)] bg-[var(--sv-surface)] px-3 text-xs font-semibold whitespace-nowrap text-[var(--sv-text)] transition hover:border-white/35 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${activityLoading ? 'animate-spin' : ''}`} />
              <span>Sync</span>
            </button>
          </div>
        </div>

        {/* Friend Filter Strip */}
        {acceptedFriends.length > 0 && (
          <div className="sv-scroll-x flex items-center gap-2 pb-1">
            <button
              type="button"
              onClick={() => setFeedFriendUid('all')}
              className={`inline-flex h-9 shrink-0 items-center rounded-lg border px-3 text-xs font-semibold whitespace-nowrap transition ${
                feedFriendUid === 'all'
                  ? 'border-white/40 bg-[var(--sv-surface-2)] text-[var(--sv-text)]'
                  : 'border-white/10 bg-transparent text-[var(--sv-muted)] hover:text-[var(--sv-text)]'
              }`}
            >
              All Friends
            </button>
            {acceptedFriends.map((f) => {
              const meta = getFriendMeta(f);
              const live = isLivePresence(meta.uid);
              const active = feedFriendUid === meta.uid;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() =>
                    setFeedFriendUid((prev) => (prev === meta.uid ? 'all' : meta.uid))
                  }
                  className={`inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border pr-3 pl-1.5 text-xs font-semibold whitespace-nowrap transition ${
                    active
                      ? 'border-white/45 bg-[var(--sv-surface-2)] text-[var(--sv-text)]'
                      : 'border-white/10 bg-transparent text-[var(--sv-muted)] hover:border-white/25 hover:text-[var(--sv-text)]'
                  }`}
                >
                  <span className="relative shrink-0">
                    <UserAvatar
                      name={meta.displayName}
                      src={friendAvatars[meta.uid]}
                      size="sm"
                      className="!h-6 !w-6 text-[10px]"
                    />
                    {live && (
                      <span className="absolute -right-0.5 -bottom-0.5 h-2 w-2 rounded-full border border-[var(--sv-bg)] bg-emerald-400" />
                    )}
                  </span>
                  <span>{meta.displayName.split(' ')[0]}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Active filter notice */}
        {activeFilterFriend && (
          <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2 text-xs text-[var(--sv-muted)]">
            <span>
              Showing activity from{' '}
              <strong className="text-[var(--sv-text)]">{activeFilterFriend.displayName}</strong>
            </span>
            <button
              type="button"
              onClick={() => setFeedFriendUid('all')}
              className="font-semibold text-[var(--sv-text)] hover:underline"
            >
              Show everyone
            </button>
          </div>
        )}

        {/* Desktop 2-column Editorial Layout / Mobile Stacked */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Main Timeline */}
          <div className="min-w-0 lg:col-span-8">
            {/* Mobile Watching Now spotlight when All or Live filter active */}
            {feedFilter === 'live' ? (
              <section className="space-y-2">
                {filteredLive.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/12 py-12 text-center">
                    <p className="text-sm font-semibold text-[var(--sv-text)]">
                      No one is streaming right now
                    </p>
                    <p className="mx-auto mt-1 max-w-xs text-xs text-[var(--sv-muted)]">
                      Live streams appear here automatically whenever a friend starts playing a movie or match.
                    </p>
                    <button
                      type="button"
                      onClick={() => setFeedFilter('all')}
                      className="mt-4 inline-flex h-9 items-center rounded-lg border border-[var(--sv-border)] px-4 text-xs font-semibold text-[var(--sv-text)] hover:border-white/35"
                    >
                      View all recent activity
                    </button>
                  </div>
                ) : (
                  <div className="divide-y divide-white/10">
                    {filteredLive.map(({ friendship, meta, live }) => {
                      const isSaved = Boolean(live.pageUrl && watchLaterUrls?.has(live.pageUrl));
                      return (
                        <div
                          key={friendship.id}
                          className="flex flex-wrap items-center justify-between gap-3 py-4 first:pt-1"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <div className="relative shrink-0">
                              <UserAvatar
                                name={meta.displayName}
                                src={friendAvatars[meta.uid]}
                                size="md"
                              />
                              <span className="absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full border-2 border-[var(--sv-bg)] bg-emerald-400" />
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 text-xs">
                                <span className="font-bold text-[var(--sv-text)]">
                                  {meta.displayName}
                                </span>
                                <span className="font-mono text-[11px] text-emerald-400">
                                  · Live
                                </span>
                              </div>
                              <div className="mt-0.5 truncate font-display text-base font-bold text-white">
                                {live.title}
                              </div>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            {live.pageUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  onWatchSharedMovie(
                                    live.pageUrl,
                                    live.title,
                                    live.source,
                                    live.posterUrl,
                                  )
                                }
                                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[var(--sv-accent)] px-4 text-xs font-bold text-[var(--sv-accent-fg)] hover:bg-[var(--sv-accent-hover)]"
                              >
                                <Play className="h-3.5 w-3.5 fill-current" />
                                <span>Join Stream</span>
                              </button>
                            )}
                            {onToggleWatchLater && live.pageUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  onToggleWatchLater({
                                    id: `live_${meta.uid}`,
                                    title: live.title,
                                    subtitle: `${meta.displayName} watching live`,
                                    languages: [],
                                    kind: inferKind(live.title),
                                    posterUrl: live.posterUrl,
                                    pageUrl: live.pageUrl,
                                    source: live.source,
                                  })
                                }
                                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[var(--sv-border)] px-3 text-xs font-semibold text-[var(--sv-text)] hover:border-white/35"
                              >
                                {isSaved ? (
                                  <BookmarkCheck className="h-3.5 w-3.5" />
                                ) : (
                                  <Bookmark className="h-3.5 w-3.5" />
                                )}
                                <span>{isSaved ? 'Saved' : 'Save'}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => jumpToFriendChat(meta.uid)}
                              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--sv-border)] text-[var(--sv-muted)] hover:border-white/35 hover:text-[var(--sv-text)]"
                              title={`Message ${meta.displayName}`}
                            >
                              <MessageCircle className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            ) : (
              <>
                {/* Mobile-only compact live strip when friends are live */}
                {filteredLive.length > 0 && (
                  <div className="mb-5 lg:hidden">{renderLiveRail()}</div>
                )}

                {activityLoading && timelineItems.length === 0 ? (
                  <div className="divide-y divide-white/8">
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="flex gap-4 py-5">
                        <div className="aspect-[2/3] w-20 shrink-0 rounded-lg bg-[var(--sv-surface)]" />
                        <div className="flex-1 space-y-2.5 py-1">
                          <div className="h-3 w-36 rounded bg-[var(--sv-surface)]" />
                          <div className="h-5 w-3/4 rounded bg-[var(--sv-surface-2)]" />
                          <div className="h-9 w-40 rounded-lg bg-[var(--sv-surface)]" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : timelineItems.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/12 px-6 py-12 text-center">
                    <Film className="mx-auto h-7 w-7 text-[var(--sv-muted)]" />
                    <p className="mt-3 font-display text-base font-bold text-[var(--sv-text)]">
                      {acceptedFriends.length === 0
                        ? 'Your circle is empty'
                        : activeFilterFriend
                          ? `No recent posts from ${activeFilterFriend.displayName}`
                          : 'Nothing in this feed yet'}
                    </p>
                    <p className="mx-auto mt-1 max-w-xs text-xs text-[var(--sv-muted)]">
                      {acceptedFriends.length === 0
                        ? 'Add friends by @username or share your link to see what they watch and predict.'
                        : 'Watches and match score predictions from your friends appear here as they happen.'}
                    </p>
                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      {acceptedFriends.length === 0 ? (
                        <button
                          type="button"
                          onClick={() => setActiveTab('add')}
                          className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[var(--sv-accent)] px-4 text-xs font-bold text-[var(--sv-accent-fg)] hover:bg-[var(--sv-accent-hover)]"
                        >
                          <UserPlus className="h-4 w-4" />
                          <span>Add Friends</span>
                        </button>
                      ) : activeFilterFriend || feedFilter !== 'all' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setFeedFilter('all');
                            setFeedFriendUid('all');
                          }}
                          className="inline-flex h-10 items-center rounded-lg border border-[var(--sv-border)] px-4 text-xs font-semibold text-[var(--sv-text)] hover:border-white/35"
                        >
                          Reset filters
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : (
                  <div className="divide-y divide-white/10">
                    {timelineItems.map((entry) =>
                      entry.kind === 'watch'
                        ? renderWatchItem(entry.watch)
                        : renderPredictionItem(entry.pred),
                    )}
                  </div>
                )}

                {/* Mobile-only standings section below timeline */}
                {(predictionsLeaderboard.length > 0 || recentCirclePredictions.length > 0) && (
                  <div className="mt-8 border-t border-white/10 pt-6 lg:hidden">
                    {renderStandingsRail()}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Desktop Right Context Rail */}
          <aside className="hidden space-y-8 lg:col-span-4 lg:block">
            <div className="space-y-8 lg:sticky lg:top-20">
              {renderLiveRail()}
              {renderStandingsRail()}
              {!profile.shareWatchHistory && (
                <p className="border-t border-white/10 pt-4 text-[11px] leading-relaxed text-[var(--sv-muted)]">
                  Your own watch sharing is currently turned off in Profile. Friends won&rsquo;t see what you play until you enable it.
                </p>
              )}
            </div>
          </aside>
        </div>
      </div>
    );
  };

  const renderAddFriendView = () => (
    <div className="space-y-5">
      {/* Instant Search / Add Hero Card */}
      <section className="relative overflow-hidden rounded-3xl border border-amber-500/30 bg-[#101218] p-5 sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-amber-500/15 blur-3xl"
        />
        <div className="relative space-y-4">
          <div>
            <h2 className="font-display text-xl font-extrabold tracking-tight text-white">
              Add Friends
            </h2>
            <p className="mt-1 text-xs text-white/60">
              Type a friend&rsquo;s <span className="font-mono text-[var(--sv-accent)]">@username</span> or paste their StreamFlix invite link. Results appear instantly.
            </p>
          </div>

          <form onSubmit={(e) => void handleAddFriendSubmit(e)} className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <AtSign className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-amber-400" />
              <input
                ref={addInputRef}
                type="text"
                value={friendInput}
                onChange={(e) => {
                  setFriendInput(e.target.value);
                  setFriendActionMsg(null);
                }}
                placeholder="username or paste invite link…"
                className="h-12 w-full rounded-full border border-white/15 bg-black/60 pr-10 pl-11 text-sm text-white placeholder:text-white/40 focus:border-amber-400 focus:outline-none"
              />
              {friendInput && (
                <button
                  type="button"
                  onClick={() => {
                    setFriendInput('');
                    setLookupState('idle');
                    setLookupUser(null);
                    setFriendActionMsg(null);
                  }}
                  aria-label="Clear input"
                  className="absolute top-1/2 right-3.5 -translate-y-1/2 text-white/45 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={addingFriend || !friendInput.trim()}
              className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-full bg-amber-500 px-6 text-xs font-extrabold text-black transition hover:bg-amber-400 disabled:opacity-45 active:scale-[0.97]"
            >
              {addingFriend ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <UserPlus className="h-4 w-4" />
              )}
              <span>{lookupState === 'found' ? 'Send Request' : 'Find & Add'}</span>
            </button>
          </form>

          {/* Live Instant Lookup Preview Card */}
          {lookupState === 'searching' && (
            <div className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-black/45 px-4 py-3 text-xs text-white/65">
              <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
              <span>Looking up @{parseAddFriendInput(friendInput)}…</span>
            </div>
          )}

          {lookupState === 'found' && lookupUser && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/45 bg-amber-500/10 p-3.5">
              <div className="flex min-w-0 items-center gap-3">
                <UserAvatar name={lookupUser.displayName} src={lookupAvatar} size="md" />
                <div className="min-w-0">
                  <div className="truncate font-display text-sm font-bold text-white">
                    {lookupUser.displayName}
                  </div>
                  <div className="font-mono text-xs text-amber-300">@{lookupUser.username}</div>
                </div>
              </div>

              {lookupExistingFriendship?.status === 'accepted' ? (
                <button
                  type="button"
                  onClick={() => jumpToFriendChat(lookupUser.uid)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-emerald-500 px-4 text-xs font-bold text-black hover:bg-emerald-400"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  <span>Message</span>
                </button>
              ) : lookupExistingFriendship?.status === 'pending' ? (
                lookupExistingFriendship.requesterId !== profile.uid ? (
                  <button
                    type="button"
                    onClick={() => void handleAcceptRequest(lookupExistingFriendship.id)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-emerald-500 px-4 text-xs font-bold text-black hover:bg-emerald-400"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Accept Request</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleDeleteFriendship(lookupExistingFriendship.id)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/20 bg-black/40 px-4 text-xs font-semibold text-white/80 hover:border-rose-400 hover:text-rose-300"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Pending · Cancel</span>
                  </button>
                )
              ) : (
                <button
                  type="button"
                  disabled={addingFriend}
                  onClick={() => void sendRequestToUser(lookupUser)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-amber-500 px-4 text-xs font-bold text-black hover:bg-amber-400 disabled:opacity-50"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>Add Friend</span>
                </button>
              )}
            </div>
          )}

          {lookupState === 'not-found' && (
            <div className="rounded-2xl border border-white/10 bg-black/45 px-4 py-3 text-xs text-white/60">
              No StreamFlix account found for{' '}
              <span className="font-mono text-white">@{parseAddFriendInput(friendInput)}</span>.
              Ask them for their exact handle or send them your invite link below!
            </div>
          )}

          {lookupState === 'self' && (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
              That&rsquo;s you! Share your invite link below so friends can add you.
            </div>
          )}

          {lookupState === 'invalid' && (
            <div className="rounded-2xl border border-white/10 bg-black/45 px-4 py-3 text-xs text-white/60">
              Usernames are 3–24 lowercase letters, numbers, or underscores.
            </div>
          )}

          {friendActionMsg && (
            <div
              className={`rounded-2xl border px-4 py-3 text-xs font-medium ${
                friendActionMsg.type === 'ok'
                  ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                  : 'border-rose-400/40 bg-rose-500/12 text-rose-200'
              }`}
            >
              {friendActionMsg.text}
            </div>
          )}

          {/* Your Shareable Invite Link Card */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/45 p-3.5">
            <div className="min-w-0">
              <div className="text-[10px] font-semibold tracking-wider text-white/45 uppercase">
                Your Invite Link
              </div>
              <div className="mt-0.5 truncate font-mono text-xs font-bold text-white">
                @{profile.username}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyInvite('handle')}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3.5 text-xs font-semibold text-white transition hover:border-amber-400"
              >
                {copiedKey === 'handle' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedKey === 'handle' ? 'Copied' : 'Copy @'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopyInvite('link')}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3.5 text-xs font-bold text-black transition hover:bg-amber-400"
              >
                {copiedKey === 'link' ? (
                  <Check className="h-3.5 w-3.5" />
                ) : typeof navigator.share === 'function' ? (
                  <Share2 className="h-3.5 w-3.5" />
                ) : (
                  <Link2 className="h-3.5 w-3.5" />
                )}
                <span>{copiedKey === 'link' ? 'Link Copied' : 'Share Link'}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Incoming Friend Requests */}
      {incomingRequests.length > 0 && (
        <section className="space-y-2.5">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-white">
            <span>Requests Waiting for You</span>
            <span className="rounded-full bg-amber-500 px-2 py-0.5 font-mono text-[10px] font-bold text-black">
              {incomingRequests.length}
            </span>
          </h3>
          <div className="space-y-2">
            {incomingRequests.map((f) => {
              const meta = getFriendMeta(f);
              return (
                <div
                  key={f.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/35 bg-amber-500/8 p-3.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <UserAvatar
                      name={meta.displayName}
                      src={friendAvatars[meta.uid]}
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold text-white">
                        {meta.displayName}
                      </div>
                      <div className="font-mono text-xs text-amber-300">@{meta.username}</div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleAcceptRequest(f.id)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full bg-amber-500 px-4 text-xs font-bold text-black hover:bg-amber-400"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Accept</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteFriendship(f.id)}
                      className="inline-flex h-9 items-center rounded-full border border-white/15 bg-black/40 px-3.5 text-xs font-semibold text-white/75 hover:border-rose-400 hover:text-rose-300"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Sent Requests */}
      {outgoingRequests.length > 0 && (
        <section className="space-y-2.5">
          <h3 className="font-display text-sm font-bold text-white/75">
            Sent Requests ({outgoingRequests.length})
          </h3>
          <div className="space-y-2">
            {outgoingRequests.map((f) => {
              const meta = getFriendMeta(f);
              return (
                <div
                  key={f.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0E1015] p-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <UserAvatar
                      name={meta.displayName}
                      src={friendAvatars[meta.uid]}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-white">
                        {meta.displayName}
                      </div>
                      <div className="font-mono text-[11px] text-white/45">
                        @{meta.username} · Pending
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteFriendship(f.id)}
                    className="rounded-full border border-white/15 px-3 py-1 text-[11px] font-semibold text-white/65 hover:border-rose-400 hover:text-rose-300"
                  >
                    Cancel
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Your Friends List */}
      <section className="space-y-2.5">
        <h3 className="flex items-center gap-2 font-display text-base font-bold text-white">
          <UserCheck className="h-4 w-4 text-emerald-400" />
          <span>Your Friends ({acceptedFriends.length})</span>
        </h3>
        {acceptedFriends.length === 0 ? (
          <div className="rounded-2xl border border-white/8 bg-[#0E1015] px-5 py-6 text-center text-xs text-white/50">
            Friends you add will show up here for instant messaging and Watch Parties.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {acceptedFriends.map((f) => {
              const meta = getFriendMeta(f);
              const live = isLivePresence(meta.uid);
              return (
                <div
                  key={f.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#0E1015] p-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="relative shrink-0">
                      <UserAvatar
                        name={meta.displayName}
                        src={friendAvatars[meta.uid]}
                        size="md"
                      />
                      {live && (
                        <span className="absolute -right-0.5 -bottom-0.5 h-3 w-3 rounded-full border-2 border-[#0E1015] bg-emerald-400" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold text-white">
                        {meta.displayName}
                      </div>
                      <div className="truncate font-mono text-[11px] text-white/50">
                        @{meta.username}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => jumpToFriendChat(meta.uid)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white hover:border-amber-400 hover:text-amber-300"
                      title="Message"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                    </button>
                    {confirmUnfriendId === f.id ? (
                      <button
                        type="button"
                        onClick={() => void handleDeleteFriendship(f.id)}
                        className="rounded-full bg-rose-500 px-2.5 py-1 text-[10px] font-bold text-white"
                      >
                        Remove
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmUnfriendId(f.id)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/10 text-white/45 hover:border-rose-400/50 hover:text-rose-300"
                        title="Unfriend"
                      >
                        <UserMinus className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Compact Social Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-[var(--sv-text)] sm:text-3xl">
            Friends
          </h1>
          <p className="mt-0.5 text-xs text-[var(--sv-muted)]">
            {acceptedFriends.length} {acceptedFriends.length === 1 ? 'friend' : 'friends'}
            {liveFriends.length > 0 && (
              <span className="text-emerald-400"> · {liveFriends.length} watching live</span>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {canSendReviewPrank && (
            <button
              type="button"
              onClick={() => {
                const first = acceptedFriends[0];
                if (first) setPrankModalTarget(getFriendMeta(first));
                else setPrankModalTarget({ uid: '', username: '', displayName: '' });
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/12 px-3 text-xs font-semibold text-rose-300 transition hover:bg-rose-500 hover:text-white"
            >
              <Crosshair className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Prank</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setActiveTab('add');
              setTimeout(() => addInputRef.current?.focus(), 60);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--sv-accent)] px-3.5 text-xs font-bold text-[var(--sv-accent-fg)] transition hover:bg-[var(--sv-accent-hover)] active:scale-[0.97]"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Add Friend</span>
            {incomingRequests.length > 0 && (
              <span className="ml-0.5 rounded px-1.5 py-0.5 font-mono text-[10px] leading-none bg-black/20 text-[var(--sv-accent-fg)]">
                {incomingRequests.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Active Watch Party Invites Banner */}
      {invitedRooms.length > 0 && onJoinWatchParty && (
        <div className="divide-y divide-white/10 rounded-xl border border-[var(--sv-border)] bg-[var(--sv-surface)]">
          {invitedRooms.slice(0, 2).map((room) => (
            <div
              key={room.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-[var(--sv-muted)]">
                  Watch Party Invite
                </div>
                <div className="truncate text-sm font-bold text-[var(--sv-text)]">
                  {room.hostDisplayName} invited you to {room.title}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onJoinWatchParty(room.id)}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--sv-accent)] px-3.5 text-xs font-bold text-[var(--sv-accent-fg)] hover:bg-[var(--sv-accent-hover)]"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Join Room</span>
              </button>
            </div>
          ))}
        </div>
      )}

      {sectionError && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-400/40 bg-rose-500/12 px-4 py-2.5 text-xs text-rose-200">
          <span>{sectionError}</span>
          <button type="button" onClick={() => setSectionError(null)} className="text-white/60 hover:text-white">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Clean 3-Tab Switcher: Chat · Feed · Add */}
      <div className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--sv-border)] bg-[var(--sv-surface)] p-1">
        <button
          type="button"
          onClick={() => setActiveTab('chat')}
          className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition ${
            activeTab === 'chat'
              ? 'bg-[var(--sv-accent)] text-[var(--sv-accent-fg)] shadow-sm'
              : 'text-[var(--sv-muted)] hover:text-[var(--sv-text)]'
          }`}
        >
          <MessageCircle className="h-3.5 w-3.5" />
          <span>Chat</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('feed')}
          className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition ${
            activeTab === 'feed'
              ? 'bg-[var(--sv-accent)] text-[var(--sv-accent-fg)] shadow-sm'
              : 'text-[var(--sv-muted)] hover:text-[var(--sv-text)]'
          }`}
        >
          <Film className="h-3.5 w-3.5" />
          <span>Feed</span>
          {activityFeed.length > 0 && (
            <span
              className={`font-mono text-[10px] tabular-nums ${
                activeTab === 'feed' ? 'opacity-75' : 'text-[var(--sv-muted)]'
              }`}
            >
              {activityFeed.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('add')}
          className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-lg text-xs font-bold transition ${
            activeTab === 'add'
              ? 'bg-[var(--sv-accent)] text-[var(--sv-accent-fg)] shadow-sm'
              : 'text-[var(--sv-muted)] hover:text-[var(--sv-text)]'
          }`}
        >
          <UserPlus className="h-3.5 w-3.5" />
          <span>Add</span>
          {incomingRequests.length > 0 && (
            <span
              className={`rounded px-1.5 py-0.5 font-mono text-[10px] leading-none ${
                activeTab === 'add'
                  ? 'bg-black/20 text-[var(--sv-accent-fg)]'
                  : 'bg-[var(--sv-accent)] text-[var(--sv-accent-fg)]'
              }`}
            >
              {incomingRequests.length}
            </span>
          )}
        </button>
      </div>

      {/* Main Content */}
      {activeTab === 'chat' && (
        <>
          {/* Mobile: show list OR full-screen chat room */}
          <div className="lg:hidden">
            {activeFriendship ? renderChatRoom() : renderConversationList()}
          </div>
          {/* Desktop: clean split WhatsApp/Discord layout */}
          <div className="hidden grid-cols-12 gap-5 lg:grid">
            <div className="col-span-4">{renderConversationList()}</div>
            <div className="col-span-8">{renderChatRoom()}</div>
          </div>
        </>
      )}

      {activeTab === 'feed' && renderFeedView()}
      {activeTab === 'add' && renderAddFriendView()}

      {/* Hold-to-Copy / Delete Message Sheet */}
      {holdMenuMsg && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 backdrop-blur-xs sm:items-center"
          onClick={() => setHoldMenuMsg(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="sv-sheet-up w-full max-w-sm rounded-3xl border border-white/15 bg-[#101218] p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="line-clamp-2 rounded-2xl bg-black/50 px-3.5 py-2.5 text-xs text-white/75">
              {holdMenuMsg.text}
            </p>
            <div className="mt-3 space-y-2">
              <button
                type="button"
                onClick={() => void handleCopyFriendMsg(holdMenuMsg.text)}
                className="flex w-full items-center justify-center gap-2 rounded-full border border-white/15 bg-white/5 py-2.5 text-xs font-semibold text-white transition hover:border-amber-400"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Copy Message</span>
              </button>
              {holdMenuMsg.senderId === profile.uid && (
                <button
                  type="button"
                  onClick={() => void handleDeleteFriendMsg(holdMenuMsg)}
                  className="flex w-full items-center justify-center gap-2 rounded-full bg-rose-500/15 py-2.5 text-xs font-semibold text-rose-400 transition hover:bg-rose-500 hover:text-white"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete Message</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setHoldMenuMsg(null)}
                className="w-full rounded-full py-2 text-xs font-medium text-white/50 hover:text-white"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Owner-Only Review Prank Composer Modal */}
      {canSendReviewPrank && prankModalTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          onClick={() => !sendingPrank && setPrankModalTarget(null)}
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => void handleSendReviewPrank(e)}
            onClick={(e) => e.stopPropagation()}
            className="sv-sheet-up w-full max-w-sm rounded-3xl border border-rose-500/40 bg-[#0d0d12] p-5 text-white shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-500/20 text-rose-400">
                  <Crosshair className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="font-display text-sm font-bold">Send Review Popup</h3>
                  <p className="font-mono text-[10px] text-zinc-400">
                    {prankModalTarget.username
                      ? `To @${prankModalTarget.username}`
                      : 'Select a friend or preview locally'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPrankModalTarget(null)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {acceptedFriends.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {acceptedFriends.map((f) => {
                  const meta = getFriendMeta(f);
                  const selected = prankModalTarget.uid === meta.uid;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setPrankModalTarget(meta)}
                      className={`rounded-full border px-2.5 py-1 font-mono text-[11px] transition ${
                        selected
                          ? 'border-rose-500 bg-rose-500/20 text-rose-200'
                          : 'border-white/15 bg-black/50 text-zinc-300 hover:border-white/35'
                      }`}
                    >
                      @{meta.username}
                    </button>
                  );
                })}
              </div>
            )}

            <input
              type="text"
              maxLength={200}
              value={prankPrompt}
              onChange={(e) => setPrankPrompt(e.target.value)}
              placeholder="How's StreamFlix looking?"
              className="mt-4 w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-rose-400 focus:outline-none"
            />
            <div className="mt-4 flex flex-col gap-2">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPrankModalTarget(null)}
                  className="flex-1 rounded-full border border-white/15 py-2.5 text-xs font-medium text-zinc-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={sendingPrank || !prankModalTarget.uid}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-rose-500 py-2.5 text-xs font-bold text-white disabled:opacity-50"
                >
                  {sendingPrank ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  <span>Send</span>
                </button>
              </div>
              {onPreviewReviewPrank && (
                <button
                  type="button"
                  onClick={() => {
                    setPrankModalTarget(null);
                    onPreviewReviewPrank();
                  }}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-rose-500/35 bg-rose-500/10 py-2 text-xs font-semibold text-rose-200"
                >
                  <Crosshair className="h-3.5 w-3.5" />
                  <span>Preview Blaster Popup Now</span>
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {viewingPred && viewingPred.squadPredictions && viewingPred.squadPredictions.length > 0 && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-4 backdrop-blur-sm sm:items-center"
          onClick={() => setViewingPred(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Predicted squad and ratings"
        >
          <div
            className="sv-sheet-up flex max-h-[82dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-white/15 bg-[#0E1015] text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="flex items-start justify-between gap-3 border-b border-white/10 px-5 py-4">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-amber-400 uppercase">
                  <Shield className="h-3.5 w-3.5" />
                  <span>Predicted Squad &amp; Ratings</span>
                </div>
                <h3 className="mt-1 truncate font-display text-base font-extrabold text-white">
                  {viewingPred.homeTeam} {viewingPred.homeScore} – {viewingPred.awayScore}{' '}
                  {viewingPred.awayTeam}
                </h3>
                <p className="mt-0.5 font-mono text-[11px] text-white/55">
                  @{viewingPred.ownerUsername}
                  {viewingPred.competition ? ` · ${viewingPred.competition}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingPred(null)}
                aria-label="Close squad prediction"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white/75 transition hover:border-amber-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </header>

            <div className="flex items-center gap-2 border-b border-white/10 px-5 py-2.5">
              <div className="grid flex-1 grid-cols-2 gap-1 rounded-full border border-white/10 bg-black/50 p-1">
                <button
                  type="button"
                  onClick={() => setViewingPredTeam('home')}
                  className={`truncate rounded-full px-3 py-1.5 text-xs font-bold transition ${
                    viewingPredTeam === 'home'
                      ? 'bg-[var(--sv-accent)] text-[var(--sv-accent-fg)]'
                      : 'text-white/65 hover:text-white'
                  }`}
                >
                  {viewingPred.homeTeam}
                  {viewingPred.homeFormation ? ` (${viewingPred.homeFormation})` : ''}
                </button>
                <button
                  type="button"
                  onClick={() => setViewingPredTeam('away')}
                  className={`truncate rounded-full px-3 py-1.5 text-xs font-bold transition ${
                    viewingPredTeam === 'away'
                      ? 'bg-sky-500 text-white'
                      : 'text-white/65 hover:text-white'
                  }`}
                >
                  {viewingPred.awayTeam}
                  {viewingPred.awayFormation ? ` (${viewingPred.awayFormation})` : ''}
                </button>
              </div>
              <div className="flex shrink-0 items-center rounded-full border border-white/10 bg-black/50 p-0.5">
                <button
                  type="button"
                  onClick={() => setViewingPredMode('pitch')}
                  title="Pitch view"
                  aria-label="Pitch view"
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-full transition ${
                    viewingPredMode === 'pitch'
                      ? 'bg-white text-black'
                      : 'text-white/55 hover:text-white'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewingPredMode('list')}
                  title="List view"
                  aria-label="List view"
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-full transition ${
                    viewingPredMode === 'list'
                      ? 'bg-white text-black'
                      : 'text-white/55 hover:text-white'
                  }`}
                >
                  <List className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-3 sm:px-5">
              {(() => {
                const teamPlayers = (viewingPred.squadPredictions || []).filter(
                  (p) => p.team === viewingPredTeam,
                );
                if (teamPlayers.length === 0) {
                  return (
                    <p className="py-8 text-center text-xs text-white/50">
                      No ratings saved for this team.
                    </p>
                  );
                }
                if (viewingPredMode === 'pitch') {
                  return (
                    <PredictionPitch
                      players={teamPlayers}
                      teamName={
                        viewingPredTeam === 'home' ? viewingPred.homeTeam : viewingPred.awayTeam
                      }
                      formation={
                        viewingPredTeam === 'home'
                          ? viewingPred.homeFormation
                          : viewingPred.awayFormation
                      }
                    />
                  );
                }
                return (
                  <div className="space-y-1.5">
                    {teamPlayers.map((p) => (
                      <div
                        key={`${p.team}_${p.id}`}
                        className={`flex items-center justify-between gap-2 rounded-2xl border px-3 py-2.5 ${
                          p.motm
                            ? 'border-amber-400/55 bg-amber-500/12'
                            : 'border-white/8 bg-[#141720]'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="relative flex aspect-square h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-black/50 font-mono text-[11px] font-bold text-white/75">
                            {p.photo ? (
                              <img
                                src={p.photo}
                                alt={p.name}
                                referrerPolicy="no-referrer"
                                className="absolute inset-0 h-full w-full object-cover object-top"
                              />
                            ) : (
                              p.number || '·'
                            )}
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-xs font-bold text-white">{p.name}</div>
                            {p.position && (
                              <div className="font-mono text-[10px] text-white/45">{p.position}</div>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                          {p.motm && (
                            <span
                              title="Man of the Match"
                              className="inline-flex items-center gap-0.5 rounded-full bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300"
                            >
                              <MotmStarIcon className="h-3 w-3" />
                              MOTM
                            </span>
                          )}
                          {(p.goals || 0) > 0 && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                              <FootballGoalIcon className="h-3.5 w-3.5" />
                              {p.goals! > 1 ? p.goals : ''}
                            </span>
                          )}
                          {(p.freekicks || 0) > 0 && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-teal-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-teal-300">
                              <FreekickGoalIcon className="h-3.5 w-3.5" />
                              {p.freekicks! > 1 ? p.freekicks : ''}
                            </span>
                          )}
                          {(p.ownGoals || 0) > 0 && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-rose-300">
                              <OwnGoalIcon className="h-3.5 w-3.5" />
                              {p.ownGoals! > 1 ? p.ownGoals : ''}
                            </span>
                          )}
                          {(p.penalties || 0) > 0 && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-sky-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-sky-300">
                              <PenaltyGoalIcon className="h-3.5 w-3.5" />
                              {p.penalties! > 1 ? p.penalties : ''}
                            </span>
                          )}
                          {(p.penMissed || 0) > 0 && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-orange-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-orange-300">
                              <MissedPenaltyIcon className="h-3.5 w-3.5" />
                              {p.penMissed! > 1 ? p.penMissed : ''}
                            </span>
                          )}
                          {(p.varDisallowed || 0) > 0 && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-red-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-red-300">
                              <VarDisallowedIcon className="h-3.5 w-3.5" />
                              {p.varDisallowed! > 1 ? p.varDisallowed : ''}
                            </span>
                          )}
                          {(p.assists || 0) > 0 && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-purple-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-purple-300">
                              <AssistBootIcon className="h-3.5 w-3.5" />
                              {p.assists! > 1 ? p.assists : ''}
                            </span>
                          )}
                          {(p.saves || 0) > 0 && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-cyan-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-300">
                              <KeeperGloveIcon className="h-3.5 w-3.5" />
                              {p.saves}
                            </span>
                          )}
                          {p.yellow && !p.secondYellow && (
                            <YellowCardIcon className="h-3.5 w-3.5" />
                          )}
                          {p.secondYellow && (
                            <SecondYellowIcon className="h-3.5 w-5" />
                          )}
                          {p.red && !p.secondYellow && (
                            <RedCardIcon className="h-3.5 w-3.5" />
                          )}
                          {p.subbedOff && (
                            <SubOffBadgeIcon className="h-3.5 w-3.5" />
                          )}
                          <span
                            className={`inline-flex min-w-[42px] items-center justify-center gap-0.5 rounded-full px-2 py-0.5 text-center font-mono text-xs font-extrabold tabular-nums ${getRatingTone(
                              p.rating,
                            )}`}
                          >
                            {formatFotMobRating(p.rating)}
                            {(p.motm || p.rating >= 9.0) && <MotmStarIcon className="h-2.5 w-2.5" />}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {prankNotice && (
        <div className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full border border-rose-500/45 bg-black/90 px-4 py-2 text-xs font-semibold text-rose-200 shadow-2xl backdrop-blur-md">
          {prankNotice}
        </div>
      )}
    </div>
  );
}
