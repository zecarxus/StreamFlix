import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  ArrowLeft,
  BarChart3,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  Eye,
  EyeOff,
  Film,
  Globe2,
  ListVideo,
  Loader2,
  Lock,
  LogOut,
  MessageSquare,
  PanelRightClose,
  PanelRightOpen,
  Play,
  Plus,
  Search,
  Send,
  Share2,
  Shield,
  Smile,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { db } from '../firebase';
import {
  WATCH_PARTY_EMOJIS,
  type CatalogCategory,
  type CatalogItem,
  type CatalogResponse,
  type ExtractedVideo,
  type FriendshipItem,
  type InspectResult,
  type SeriesEpisodeLink,
  type SeriesSeasonLink,
  type UserProfile,
  type WatchPartyEmoji,
  type WatchQueueItem,
  type WatchRoom,
  type WatchRoomMember,
  type WatchRoomMessage,
  type WatchRoomReaction,
} from '../types';
import { playCountdownBeep, unlockSoundAudio } from '../utils/funSounds';
import { safeFetchJson } from '../utils/safeFetchJson';
import { sortEpisodes, sortSeasonsAsc } from '../utils/seriesHelpers';
import { tryFetchStaticCatalog } from '../utils/staticCatalog';
import {
  clearQueueInRoom,
  endWatchRoom,
  formatInviteRemaining,
  formatPartyTimestamp,
  getWatchInviteExpiryMs,
  inviteFriendsToRoom,
  isWatchInviteActive,
  joinWatchRoom,
  kickRoomMember,
  leaveWatchRoom,
  makeId,
  playQueueItemInRoom,
  sendRoomChatMessage,
  sendRoomMovieSuggestion,
  sendRoomPoll,
  sendRoomReaction,
  sendRoomSystemMessage,
  setQueueItemInRoom,
  setRoomReadyCheck,
  toggleMemberReadyForCheck,
  toggleRoomCoHost,
  toggleSuggestionVote,
  transferRoomHost,
  triggerRoomCountdown,
  updateMemberStatus,
  updateRoomControlSettings,
  updateRoomPlayback,
  voteOnRoomPoll,
} from '../utils/watchParty';
import { RustEmbedPlayer } from './RustEmbedPlayer';
import { SpoilerText } from './SpoilerText';
import { UserAvatar } from './UserAvatar';
import { VideoTheater } from './VideoTheater';

interface FloatingReaction {
  id: string;
  emoji: WatchPartyEmoji;
  leftPct: number;
}

interface WatchPartyViewProps {
  roomId: string;
  initialRoom?: WatchRoom | null;
  profile: UserProfile;
  acceptedFriendships: FriendshipItem[];
  useRelay: boolean;
  theaterGlow: boolean;
  defaultPlaybackRate: number;
  onToggleRelay: (videoUrl?: string) => void;
  onRelaySessionBind?: (videoUrl: string) => void;
  onRelaySessionEnd?: (videoUrl: string) => void;
  onOpenCast: (video: ExtractedVideo, el?: HTMLVideoElement | null) => void;
  onVideoElementReady?: (videoEl: HTMLVideoElement | null) => void;
  onNowWatchingChange?: (
    entry: {
      title: string;
      source: 'horizon' | 'sodium' | 'rust' | 'extractor';
      pageUrl: string;
      posterUrl?: string;
      isPlaying: boolean;
    } | null,
  ) => void;
  onLeave: () => void;
}

type SideTab = 'chat' | 'members' | 'queue';

function formatMsgTime(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function WatchPartyView({
  roomId,
  initialRoom,
  profile,
  acceptedFriendships,
  useRelay,
  theaterGlow,
  defaultPlaybackRate,
  onToggleRelay,
  onRelaySessionBind,
  onRelaySessionEnd,
  onOpenCast,
  onVideoElementReady,
  onNowWatchingChange,
  onLeave,
}: WatchPartyViewProps) {
  const [room, setRoom] = useState<WatchRoom | null>(
    initialRoom && initialRoom.id === roomId ? initialRoom : null,
  );
  const [roomError, setRoomError] = useState<string | null>(null);
  const [members, setMembers] = useState<WatchRoomMember[]>([]);
  const [messages, setMessages] = useState<WatchRoomMessage[]>([]);
  const [floatingReactions, setFloatingReactions] = useState<FloatingReaction[]>([]);
  const [showReactions, setShowReactions] = useState(true);
  const [copiedCode, setCopiedCode] = useState(false);

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [showChatPopups, setShowChatPopups] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('sv_wp_show_chat_popups_v2') === '1';
    } catch {
      return false;
    }
  });
  const [sideTab, setSideTab] = useState<SideTab>('chat');
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [incomingToast, setIncomingToast] = useState<{ sender: string; text: string } | null>(null);
  const [joinToast, setJoinToast] = useState<string | null>(null);
  const [holdMenuMsg, setHoldMenuMsg] = useState<WatchRoomMessage | null>(null);
  const [pressingMsgId, setPressingMsgId] = useState<string | null>(null);
  const [chatInput, setChatInput] = useState('');
  const [localTime, setLocalTime] = useState(0);
  const [seekCommand, setSeekCommand] = useState<{ time: number; nonce: number } | null>(null);
  const [cooldownKey, setCooldownKey] = useState(0);
  const [countdownLabel, setCountdownLabel] = useState<'3' | '2' | '1' | 'GO!' | null>(null);
  const [fullscreenPortalEl, setFullscreenPortalEl] = useState<Element | null>(null);

  // Poll composer
  const [pollOpen, setPollOpen] = useState(false);
  const [reactionsOpen, setReactionsOpen] = useState(false);
  const [drawerViewportStyle, setDrawerViewportStyle] = useState<{
    top: number;
    height: number;
  } | null>(null);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOpt1, setPollOpt1] = useState('');
  const [pollOpt2, setPollOpt2] = useState('');

  // Invite drawer inside Members tab
  const [showInvitePicker, setShowInvitePicker] = useState(false);
  const [inviteFriendSearch, setInviteFriendSearch] = useState('');
  const [invitingBusy, setInvitingBusy] = useState<string | null>(null);
  const [invitingAll, setInvitingAll] = useState(false);
  const [sharedLinkCopied, setSharedLinkCopied] = useState(false);

  // 1-item Queue, Suggestions & Direct Movie Directory state
  const [queueSource, setQueueSource] = useState<'horizon' | 'sodium'>(
    initialRoom?.source === 'sodium' ? 'sodium' : 'horizon',
  );
  const [queueCategory, setQueueCategory] = useState<CatalogCategory>('all');
  const [queueSearchInput, setQueueSearchInput] = useState('');
  const [queueSearchQuery, setQueueSearchQuery] = useState('');
  const [queueCatalog, setQueueCatalog] = useState<CatalogItem[]>([]);
  const [queueCatalogLoading, setQueueCatalogLoading] = useState(false);
  const [queueCatalogError, setQueueCatalogError] = useState<string | null>(null);
  const [pickingItemUrl, setPickingItemUrl] = useState<string | null>(null);
  const [pickedQueueCandidate, setPickedQueueCandidate] = useState<WatchQueueItem | null>(null);
  const [suggestingBusy, setSuggestingBusy] = useState(false);
  const [seriesPicker, setSeriesPicker] = useState<{
    title: string;
    posterUrl?: string;
    source: 'horizon' | 'sodium';
    seasons: SeriesSeasonLink[];
    selectedSeasonUrl: string;
    episodes: SeriesEpisodeLink[];
    loadingEpisodes: boolean;
  } | null>(null);
  const [customLinkOpen, setCustomLinkOpen] = useState(false);
  const [queueTitle, setQueueTitle] = useState('');
  const [queueUrl, setQueueUrl] = useState('');
  const [panelNotice, setPanelNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [sendingPoll, setSendingPoll] = useState(false);
  const [addingQueue, setAddingQueue] = useState(false);
  const [countdownBusy, setCountdownBusy] = useState(false);
  const [sidebarHovered, setSidebarHovered] = useState(false);
  const [sidebarFocused, setSidebarFocused] = useState(false);

  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const sidebarRef = useRef<HTMLElement | null>(null);
  const queueDirSeqRef = useRef(0);
  const queueDirCacheRef = useRef<Map<string, { items: CatalogItem[]; cachedAt: number }>>(
    new Map(),
  );
  const seenReactionsRef = useRef<Set<string>>(new Set());
  const reactionInitRef = useRef(false);
  const seenMsgIdsRef = useRef<Set<string>>(new Set());
  const pendingMsgTimesRef = useRef<Map<string, number>>(new Map());
  const msgInitRef = useRef(false);
  const seenMemberUidsRef = useRef<Set<string>>(new Set());
  const memberInitRef = useRef(false);
  const sidebarOpenRef = useRef(sidebarOpen);
  const sideTabRef = useRef(sideTab);
  const showReactionsRef = useRef(showReactions);
  const toastTimerRef = useRef<number | null>(null);
  const joinToastTimerRef = useRef<number | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const holdStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const autoHideTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const edgeSwipeStartXRef = useRef<number | null>(null);
  const drawerSwipeStartRef = useRef<{ x: number; y: number; ignore: boolean } | null>(null);
  const lastStatusWriteRef = useRef(0);
  const lastMemberStateRef = useRef<WatchRoomMember['state'] | null>(null);
  const playbackDebounceRef = useRef<number | null>(null);
  const pendingPlaybackRef = useRef<{ isPlaying: boolean; playbackTime: number } | null>(null);
  const autoBufferTimerRef = useRef<number | null>(null);
  const autoBufferResumeTimerRef = useRef<number | null>(null);
  const autoBufferPausedRef = useRef(false);
  const manualActionCooldownUntilRef = useRef(0);
  const lastBroadcastPlayingRef = useRef<boolean | null>(null);
  const didLateJoinSyncRef = useRef<string | null>(null);
  const hostSampleRef = useRef<{ time: number; receivedAt: number }>({ time: 0, receivedAt: 0 });
  const serverOffsetMsRef = useRef<number | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState<number | null>(null);
  const pendingClockWriteRef = useRef<{ sentAt: number; ackAt: number | null } | null>(null);
  const roomAnchorRef = useRef<{
    playbackTime: number;
    isPlaying: boolean;
    playbackRate: number;
    updatedAtMs: number;
    localReceivedAt: number;
    hasServerTime: boolean;
    syncVersion: number;
  }>({
    playbackTime: initialRoom?.playbackTime ?? 0,
    isPlaying: initialRoom?.isPlaying ?? false,
    playbackRate: initialRoom?.playbackRate ?? 1,
    updatedAtMs: 0,
    localReceivedAt: Date.now(),
    hasServerTime: false,
    syncVersion: initialRoom?.syncVersion ?? 0,
  });
  const [roomAnchorState, setRoomAnchorState] = useState({
    updatedAtMs: 0,
    localReceivedAt: Date.now(),
    hasServerTime: false,
  });
  const driftConfirmTimerRef = useRef<number | null>(null);
  const [jumpToHostReady, setJumpToHostReady] = useState(false);
  const [groupBufferActive, setGroupBufferActive] = useState(false);
  const [partyBarChatVisible, setPartyBarChatVisible] = useState(true);
  const lastCountdownAtRef = useRef<number>(0);
  const countdownTimersRef = useRef<number[]>([]);
  const localTimeRef = useRef(0);
  const joinedRef = useRef<string | null>(
    initialRoom && initialRoom.id === roomId && initialRoom.hostId === profile.uid
      ? roomId
      : null,
  );
  const roomRef = useRef<WatchRoom | null>(null);
  const isHostRef = useRef(false);
  const defaultRateRef = useRef(defaultPlaybackRate);

  const AUTO_HIDE_COOLDOWN_MS = 14000;

  useEffect(() => {
    localTimeRef.current = localTime;
  }, [localTime]);

  useEffect(() => {
    showReactionsRef.current = showReactions;
  }, [showReactions]);

  useEffect(() => {
    roomRef.current = room;
    isHostRef.current = Boolean(room && room.hostId === profile.uid);
    if (room) {
      lastBroadcastPlayingRef.current = room.isPlaying;
    }
  }, [room, profile.uid]);

  useEffect(() => {
    defaultRateRef.current = defaultPlaybackRate;
  }, [defaultPlaybackRate]);

  const showNotice = useCallback((type: 'ok' | 'err', text: string) => {
    setPanelNotice({ type, text });
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    if (type === 'ok') {
      noticeTimerRef.current = window.setTimeout(() => setPanelNotice(null), 3200);
    }
  }, []);

  const bumpDrawerCooldown = useCallback(() => {
    setCooldownKey((k) => k + 1);
  }, []);

  const scrollChatToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const el = chatScrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
  }, []);

  useEffect(() => {
    sidebarOpenRef.current = sidebarOpen;
    sideTabRef.current = sideTab;
    if (sidebarOpen && sideTab === 'chat') {
      setUnreadChatCount(0);
      setIncomingToast(null);
    }
  }, [sidebarOpen, sideTab]);

  // Auto-hide the transparent drawer only when idle on the Chat tab
  const pauseAutoHide =
    sideTab !== 'chat' ||
    sidebarHovered ||
    sidebarFocused ||
    chatInput.trim().length > 0 ||
    pollOpen ||
    reactionsOpen ||
    pollQuestion.trim().length > 0 ||
    pollOpt1.trim().length > 0 ||
    pollOpt2.trim().length > 0 ||
    queueTitle.trim().length > 0 ||
    queueUrl.trim().length > 0 ||
    showInvitePicker ||
    Boolean(pickedQueueCandidate) ||
    Boolean(holdMenuMsg);

  useEffect(() => {
    if (autoHideTimerRef.current !== null) {
      window.clearTimeout(autoHideTimerRef.current);
      autoHideTimerRef.current = null;
    }
    if (!sidebarOpen || pauseAutoHide) return;
    autoHideTimerRef.current = window.setTimeout(() => {
      setSidebarOpen(false);
    }, AUTO_HIDE_COOLDOWN_MS);
    return () => {
      if (autoHideTimerRef.current !== null) {
        window.clearTimeout(autoHideTimerRef.current);
        autoHideTimerRef.current = null;
      }
    };
  }, [sidebarOpen, pauseAutoHide, cooldownKey, sideTab]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (joinToastTimerRef.current !== null) window.clearTimeout(joinToastTimerRef.current);
      if (holdTimerRef.current !== null) window.clearTimeout(holdTimerRef.current);
      if (autoHideTimerRef.current !== null) window.clearTimeout(autoHideTimerRef.current);
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
      if (playbackDebounceRef.current !== null) window.clearTimeout(playbackDebounceRef.current);
      if (autoBufferTimerRef.current !== null) window.clearTimeout(autoBufferTimerRef.current);
      if (autoBufferResumeTimerRef.current !== null) {
        window.clearTimeout(autoBufferResumeTimerRef.current);
      }
      if (driftConfirmTimerRef.current !== null) {
        window.clearTimeout(driftConfirmTimerRef.current);
      }
      countdownTimersRef.current.forEach((id) => window.clearTimeout(id));
      countdownTimersRef.current = [];
      onNowWatchingChange?.(null);
    };
  }, [onNowWatchingChange]);

  // Keep the Watch Party sidebar tightly synced to visualViewport so it sits
  // cleanly above the keyboard (even in fullscreen with overlays-content) and
  // never hangs at the old height after closing the mobile keyboard.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const syncViewport = () => {
      const top = Math.max(0, Math.round(vv.offsetTop));
      const height = Math.max(120, Math.round(vv.height));
      if (height >= window.innerHeight - 60 && top === 0) {
        setDrawerViewportStyle(null);
      } else {
        setDrawerViewportStyle({ top, height });
        if (sidebarOpenRef.current && sideTabRef.current === 'chat') {
          window.requestAnimationFrame(() => scrollChatToBottom('auto'));
        }
      }
    };
    syncViewport();
    vv.addEventListener('resize', syncViewport);
    vv.addEventListener('scroll', syncViewport);
    return () => {
      vv.removeEventListener('resize', syncViewport);
      vv.removeEventListener('scroll', syncViewport);
    };
  }, [scrollChatToBottom]);

  // Portal Watch Party overlays into active fullscreen element so opening Chat
  // in fullscreen keeps the movie playing in fullscreen without exiting!
  useEffect(() => {
    const syncFullscreenHost = () => {
      const fsEl =
        document.fullscreenElement ||
        (document as Document & { webkitFullscreenElement?: Element | null })
          .webkitFullscreenElement ||
        null;
      setFullscreenPortalEl(fsEl && fsEl.tagName !== 'VIDEO' ? fsEl : null);
    };
    syncFullscreenHost();
    document.addEventListener('fullscreenchange', syncFullscreenHost);
    document.addEventListener('webkitfullscreenchange', syncFullscreenHost);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreenHost);
      document.removeEventListener('webkitfullscreenchange', syncFullscreenHost);
    };
  }, []);

  // Load movie directory automatically when opening the Queue tab
  const loadQueueDirectory = useCallback(
    async (
      src: 'horizon' | 'sodium',
      cat: CatalogCategory,
      searchQ: string,
      bypassCache = false,
    ) => {
      const reqId = ++queueDirSeqRef.current;
      const params = new URLSearchParams({
        source: src,
        category: cat,
        page: '1',
      });
      if (searchQ.trim()) params.set('q', searchQ.trim());
      const url = `/api/catalog?${params.toString()}`;
      const cached = !bypassCache ? queueDirCacheRef.current.get(url) : undefined;
      if (cached && Date.now() - cached.cachedAt < 120_000) {
        setQueueCatalog(cached.items);
        setQueueCatalogError(null);
        setQueueCatalogLoading(false);
        return;
      }

      setQueueCatalogLoading(true);
      setQueueCatalogError(null);
      try {
        let payload: CatalogResponse | null = null;
        if (!bypassCache) {
          payload = await tryFetchStaticCatalog({
            source: src,
            category: cat,
            page: 1,
            query: searchQ.trim(),
          });
        }
        if (!payload) {
          payload = await safeFetchJson<CatalogResponse>(
            url,
            undefined,
            'Could not load movie directory.',
          );
        }
        if (queueDirSeqRef.current !== reqId) return;
        const items = Array.isArray(payload.items) ? payload.items : [];
        queueDirCacheRef.current.set(url, { items, cachedAt: Date.now() });
        setQueueCatalog(items);
      } catch (err) {
        if (queueDirSeqRef.current !== reqId) return;
        setQueueCatalogError(
          err instanceof Error ? err.message : 'Unable to load movies right now.',
        );
      } finally {
        if (queueDirSeqRef.current === reqId) {
          setQueueCatalogLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (!sidebarOpen || sideTab !== 'queue') return;
    void loadQueueDirectory(queueSource, queueCategory, queueSearchQuery);
  }, [sidebarOpen, sideTab, queueSource, queueCategory, queueSearchQuery, loadQueueDirectory]);

  // Subscribe to room document with a timeout guard so joining never spins forever
  useEffect(() => {
    let settled = Boolean(initialRoom && initialRoom.id === roomId);
    const timeoutId = settled
      ? null
      : window.setTimeout(() => {
          if (!settled) {
            setRoomError('Taking too long to connect to this Watch Party. Check your connection and try again.');
          }
        }, 12_000);

    const unsub = onSnapshot(
      doc(db, 'watchRooms', roomId),
      (snap) => {
        settled = true;
        if (timeoutId !== null) window.clearTimeout(timeoutId);
        if (!snap.exists()) {
          setRoomError('This Watch Party no longer exists or has been closed.');
          setRoom(null);
          return;
        }
        const data = snap.data() as WatchRoom & {
          updatedAt?: { toMillis?: () => number; seconds?: number };
        };
        const rawUpdated = data.updatedAt;
        const serverUpdatedAtMs =
          rawUpdated && typeof rawUpdated.toMillis === 'function'
            ? rawUpdated.toMillis()
            : rawUpdated && typeof rawUpdated.seconds === 'number'
              ? rawUpdated.seconds * 1000
              : 0;
        const now = Date.now();
        const isConfirmed = !snap.metadata.hasPendingWrites && serverUpdatedAtMs > 0;
        const prevAnchor = roomAnchorRef.current;
        if (isConfirmed && data.syncVersion >= prevAnchor.syncVersion) {
          roomAnchorRef.current = {
            playbackTime: data.playbackTime,
            isPlaying: data.isPlaying,
            playbackRate: data.playbackRate || 1,
            updatedAtMs: serverUpdatedAtMs,
            localReceivedAt: now,
            hasServerTime: true,
            syncVersion: data.syncVersion,
          };
          setRoomAnchorState({
            updatedAtMs: serverUpdatedAtMs,
            localReceivedAt: now,
            hasServerTime: true,
          });
        } else if (data.syncVersion > prevAnchor.syncVersion) {
          roomAnchorRef.current = {
            playbackTime: data.playbackTime,
            isPlaying: data.isPlaying,
            playbackRate: data.playbackRate || 1,
            updatedAtMs: prevAnchor.updatedAtMs,
            localReceivedAt: now,
            hasServerTime: false,
            syncVersion: data.syncVersion,
          };
          setRoomAnchorState({
            updatedAtMs: prevAnchor.updatedAtMs,
            localReceivedAt: now,
            hasServerTime: false,
          });
        }
        setRoom(data);
        setRoomError(null);
      },
      () => {
        settled = true;
        if (timeoutId !== null) window.clearTimeout(timeoutId);
        setRoomError('You do not have access to this room, or it has been closed.');
      },
    );
    return () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      unsub();
    };
  }, [roomId, initialRoom]);

  const activeRoomId = room?.id ?? null;

  // Report live Watch Party presence to friends while inside the room
  useEffect(() => {
    if (!room || room.status === 'ended') {
      onNowWatchingChange?.(null);
      return;
    }
    onNowWatchingChange?.({
      title: room.title,
      source: room.source,
      pageUrl: room.pageUrl || room.streamUrl,
      posterUrl: room.posterUrl,
      isPlaying: true,
    });
  }, [room?.id, room?.title, room?.status, room?.source, room?.pageUrl, room?.streamUrl, room?.posterUrl, onNowWatchingChange]);

  // Register membership once room loads & post clean join message
  useEffect(() => {
    if (!activeRoomId || !room || room.status === 'ended' || joinedRef.current === activeRoomId) return;
    joinedRef.current = activeRoomId;
    const role: WatchRoomMember['role'] =
      room.hostId === profile.uid
        ? 'host'
        : room.coHostUids.includes(profile.uid)
          ? 'cohost'
          : 'guest';
    void joinWatchRoom(activeRoomId, profile, role)
      .then(({ joinedNew }) => {
        if (joinedNew && room.hostId !== profile.uid) {
          const joinName = (profile.displayName || profile.username).trim() || profile.username;
          void sendRoomSystemMessage(
            activeRoomId,
            profile,
            `${joinName} joined the Watch Party`,
          );
        }
      })
      .catch(() => {
        showNotice('err', 'Could not join party member list. Please try rejoining.');
      });
  }, [activeRoomId, room, profile, showNotice]);

  // Subscribe to members (keyed strictly by roomId so playback updates never tear down listener)
  useEffect(() => {
    if (!activeRoomId) return;
    memberInitRef.current = false;
    seenMemberUidsRef.current.clear();
    const unsub = onSnapshot(
      query(collection(db, 'watchRooms', activeRoomId, 'members'), limit(60)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as WatchRoomMember);
        list.sort((a, b) => {
          const rank = (r: WatchRoomMember['role']) => (r === 'host' ? 0 : r === 'cohost' ? 1 : 2);
          return rank(a.role) - rank(b.role) || a.displayName.localeCompare(b.displayName);
        });
        if (!memberInitRef.current) {
          for (const m of list) seenMemberUidsRef.current.add(m.uid);
          memberInitRef.current = true;
        } else {
          const newlyJoined = list.filter(
            (m) => !seenMemberUidsRef.current.has(m.uid) && m.uid !== profile.uid,
          );
          for (const m of list) seenMemberUidsRef.current.add(m.uid);
          if (newlyJoined.length > 0) {
            const latest = newlyJoined[newlyJoined.length - 1];
            const joinLabel =
              newlyJoined.length === 1
                ? `${latest.displayName || latest.username} joined the Watch Party`
                : `${latest.displayName || latest.username} & ${newlyJoined.length - 1} more joined`;
            setJoinToast(joinLabel);
            if (joinToastTimerRef.current !== null) window.clearTimeout(joinToastTimerRef.current);
            joinToastTimerRef.current = window.setTimeout(() => setJoinToast(null), 3400);
          }
        }
        if (!snap.metadata.hasPendingWrites && pendingClockWriteRef.current) {
          const selfDoc = list.find((m) => m.uid === profile.uid);
          const rawSeen = selfDoc?.lastSeenAt as
            | { toMillis?: () => number; seconds?: number }
            | undefined;
          const serverMs =
            rawSeen && typeof rawSeen.toMillis === 'function'
              ? rawSeen.toMillis()
              : rawSeen && typeof rawSeen.seconds === 'number'
                ? rawSeen.seconds * 1000
                : 0;
          const pending = pendingClockWriteRef.current;
          if (serverMs > 0) {
            const endAt = pending.ackAt ?? Date.now();
            const rtt = endAt - pending.sentAt;
            pendingClockWriteRef.current = null;
            if (rtt >= 0 && rtt < 2500) {
              const sampleOffset = serverMs - (pending.sentAt + rtt / 2);
              const prevOffset = serverOffsetMsRef.current;
              const nextOffset =
                prevOffset === null
                  ? Math.round(sampleOffset)
                  : Math.round(prevOffset * 0.6 + sampleOffset * 0.4);
              serverOffsetMsRef.current = nextOffset;
              if (prevOffset === null || Math.abs(nextOffset - prevOffset) > 25) {
                setServerOffsetMs(nextOffset);
              }
            }
          }
        }
        setMembers(list);
      },
      () => {
        showNotice('err', 'Could not load crew list right now.');
      },
    );
    return unsub;
  }, [activeRoomId, profile.uid, showNotice]);

  // Subscribe to group chat / polls / suggestions / timestamp pins
  useEffect(() => {
    if (!activeRoomId) return;
    msgInitRef.current = false;
    seenMsgIdsRef.current.clear();
    pendingMsgTimesRef.current.clear();
    const unsub = onSnapshot(
      query(
        collection(db, 'watchRooms', activeRoomId, 'messages'),
        where('roomId', '==', activeRoomId),
        limit(300),
      ),
      (snap) => {
        const list: WatchRoomMessage[] = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          const id = String(data.id || d.id);
          const ts = data.createdAt as { toMillis?: () => number } | undefined;
          let createdAtMs: number;
          if (ts?.toMillis) {
            createdAtMs = ts.toMillis();
            pendingMsgTimesRef.current.delete(id);
          } else {
            const cached = pendingMsgTimesRef.current.get(id);
            if (cached !== undefined) {
              createdAtMs = cached;
            } else {
              createdAtMs = Date.now();
              pendingMsgTimesRef.current.set(id, createdAtMs);
            }
          }
          const rawSuggested =
            data.suggestedItem && typeof data.suggestedItem === 'object'
              ? (data.suggestedItem as Record<string, unknown>)
              : null;
          const suggestedItem: WatchQueueItem | undefined =
            rawSuggested && typeof rawSuggested.streamUrl === 'string'
              ? {
                  id: String(rawSuggested.id || id),
                  title: String(rawSuggested.title || data.text || 'Suggestion'),
                  streamUrl: String(rawSuggested.streamUrl),
                  pageUrl:
                    typeof rawSuggested.pageUrl === 'string' ? rawSuggested.pageUrl : undefined,
                  posterUrl:
                    typeof rawSuggested.posterUrl === 'string'
                      ? rawSuggested.posterUrl
                      : undefined,
                  source:
                    rawSuggested.source === 'sodium' ||
                    rawSuggested.source === 'rust' ||
                    rawSuggested.source === 'extractor'
                      ? rawSuggested.source
                      : 'horizon',
                  playbackKind: rawSuggested.playbackKind === 'embed' ? 'embed' : 'video',
                  format:
                    rawSuggested.format === 'mp4' ||
                    rawSuggested.format === 'webm' ||
                    rawSuggested.format === 'embed'
                      ? rawSuggested.format
                      : 'hls',
                  addedBy: String(rawSuggested.addedBy || data.senderUsername || ''),
                }
              : undefined;

          return {
            id,
            roomId: String(data.roomId || activeRoomId),
            senderId: String(data.senderId || ''),
            senderUsername: String(data.senderUsername || ''),
            senderDisplayName: String(data.senderDisplayName || data.senderUsername || 'User'),
            kind:
              data.kind === 'timestamp' ||
              data.kind === 'poll' ||
              data.kind === 'system' ||
              data.kind === 'suggestion'
                ? data.kind
                : 'chat',
            text: String(data.text || ''),
            timestampSec: typeof data.timestampSec === 'number' ? data.timestampSec : undefined,
            pollOptions: Array.isArray(data.pollOptions)
              ? data.pollOptions.map((o) => String(o))
              : undefined,
            pollVotes:
              data.pollVotes && typeof data.pollVotes === 'object'
                ? (data.pollVotes as Record<string, number>)
                : undefined,
            suggestedItem,
            createdAtMs,
          };
        });
        list.sort((a, b) => a.createdAtMs - b.createdAtMs || a.id.localeCompare(b.id));
        if (!msgInitRef.current) {
          for (const m of list) seenMsgIdsRef.current.add(m.id);
          msgInitRef.current = true;
        } else {
          const freshIncoming = list.filter(
            (m) =>
              !seenMsgIdsRef.current.has(m.id) &&
              m.kind !== 'system' &&
              m.senderId !== profile.uid,
          );
          const anyNewMsg = list.some((m) => !seenMsgIdsRef.current.has(m.id) && m.kind !== 'system');
          for (const m of list) seenMsgIdsRef.current.add(m.id);
          if (anyNewMsg && sidebarOpenRef.current) {
            bumpDrawerCooldown();
          }
          if (freshIncoming.length > 0 && (!sidebarOpenRef.current || sideTabRef.current !== 'chat')) {
            setUnreadChatCount((prev) => prev + freshIncoming.length);
            const newest = freshIncoming[freshIncoming.length - 1];
            setIncomingToast({
              sender: newest.senderDisplayName || newest.senderUsername,
              text:
                newest.kind === 'poll'
                  ? `Poll: ${newest.text}`
                  : newest.kind === 'suggestion'
                    ? `Suggested: ${newest.text}`
                    : newest.text,
            });
            if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
            toastTimerRef.current = window.setTimeout(() => setIncomingToast(null), 3600);
          }
        }
        setMessages(list);
        if (sidebarOpenRef.current && sideTabRef.current === 'chat') {
          window.setTimeout(() => scrollChatToBottom('smooth'), 40);
        }
      },
      () => {
        showNotice('err', 'Chat sync interrupted. Check your connection.');
      },
    );
    return unsub;
  }, [activeRoomId, profile.uid, bumpDrawerCooldown, scrollChatToBottom, showNotice]);

  // Subscribe to live floating emoji reactions (never reset on room playback updates)
  useEffect(() => {
    if (!activeRoomId) return;
    reactionInitRef.current = false;
    seenReactionsRef.current.clear();

    const unsub = onSnapshot(
      query(
        collection(db, 'watchRooms', activeRoomId, 'reactions'),
        where('roomId', '==', activeRoomId),
        limit(40),
      ),
      (snap) => {
        if (!reactionInitRef.current) {
          for (const d of snap.docs) seenReactionsRef.current.add(d.id);
          reactionInitRef.current = true;
          return;
        }
        const added: WatchRoomReaction[] = [];
        for (const change of snap.docChanges()) {
          if (change.type === 'added' && !seenReactionsRef.current.has(change.doc.id)) {
            seenReactionsRef.current.add(change.doc.id);
            const data = change.doc.data() as Record<string, unknown>;
            const emoji = data.emoji as WatchPartyEmoji;
            if (WATCH_PARTY_EMOJIS.includes(emoji)) {
              added.push({
                id: change.doc.id,
                roomId: activeRoomId,
                senderId: String(data.senderId || ''),
                emoji,
                createdAtMs: Date.now(),
              });
            }
          }
        }
        if (added.length > 0 && showReactionsRef.current) {
          const fresh = added.map((r) => ({
            id: r.id,
            emoji: r.emoji,
            leftPct: 12 + Math.floor(Math.random() * 74),
          }));
          setFloatingReactions((prev) => [...prev.slice(-14), ...fresh]);
          window.setTimeout(() => {
            const ids = new Set(fresh.map((f) => f.id));
            setFloatingReactions((prev) => prev.filter((item) => !ids.has(item.id)));
          }, 2900);
        }
      },
      () => {
        // Skip silent reaction sync hiccups
      },
    );
    return unsub;
  }, [activeRoomId]);

  const isHost = Boolean(room && room.hostId === profile.uid);
  const isCoHost = Boolean(room && room.coHostUids.includes(profile.uid));
  const canControlPlayback = Boolean(
    room && (isHost || isCoHost || room.controlMode === 'everyone'),
  );
  const canModerate = isHost || isCoHost;

  // Trigger synchronized 3-2-1-GO countdown overlay & audio beeps (strictly keyed on countdownAt + failsafe clear)
  useEffect(() => {
    const targetAt = room?.countdownAt || 0;
    if (!targetAt) {
      countdownTimersRef.current.forEach((id) => window.clearTimeout(id));
      countdownTimersRef.current = [];
      setCountdownLabel(null);
      return;
    }
    if (targetAt === lastCountdownAtRef.current) return;
    const now = Date.now();
    // Ignore old historical countdowns (>15s in the past)
    if (now - targetAt > 15_000) return;
    lastCountdownAtRef.current = targetAt;

    // Clear any prior countdown timers before starting a fresh sequence
    countdownTimersRef.current.forEach((id) => window.clearTimeout(id));
    countdownTimersRef.current = [];

    const rawRemaining = targetAt - now;
    // Clamp gently to tolerate minor clock skew between devices
    const goDelay =
      rawRemaining < 0 ? 3100 : Math.max(300, Math.min(4200, rawRemaining));

    const schedule = (msFromNow: number, fn: () => void) => {
      countdownTimersRef.current.push(window.setTimeout(fn, Math.max(0, msFromNow)));
    };

    const step3 = goDelay - 3000;
    const step2 = goDelay - 2000;
    const step1 = goDelay - 1000;

    if (step3 >= -400) {
      schedule(step3, () => {
        setCountdownLabel('3');
        playCountdownBeep(false);
      });
    }
    if (step2 >= -400) {
      schedule(step2, () => {
        setCountdownLabel('2');
        playCountdownBeep(false);
      });
    }
    if (step1 >= -400) {
      schedule(step1, () => {
        setCountdownLabel('1');
        playCountdownBeep(false);
      });
    }
    schedule(goDelay, () => {
      setCountdownLabel('GO!');
      playCountdownBeep(true);
      const latestRoom = roomRef.current;
      if (isHostRef.current && latestRoom && latestRoom.playbackKind === 'video') {
        void updateRoomPlayback(latestRoom.id, {
          isPlaying: true,
          playbackTime: localTimeRef.current,
          playbackRate: defaultRateRef.current,
          syncVersion: latestRoom.syncVersion + 1,
        }).catch(() => {});
      }
    });
    // Guarantee the overlay clears after GO!
    schedule(goDelay + 900, () => {
      setCountdownLabel(null);
    });
    // Hard failsafe so the countdown overlay can never remain stuck on screen
    schedule(5200, () => {
      setCountdownLabel(null);
    });
  }, [room?.countdownAt]);

  const handleLaunchCountdown = async () => {
    if (!room || !canModerate || countdownBusy) return;
    setCountdownBusy(true);
    try {
      // Unlock audio silently on user gesture so 3-2-1-GO beeps without an extra tap beep
      unlockSoundAudio();
      const targetAt = Date.now() + 3300;
      await triggerRoomCountdown(room.id, targetAt);
    } catch {
      showNotice('err', 'Could not start the countdown. Please try again.');
    } finally {
      setCountdownBusy(false);
    }
  };

  // Number every non-system message (#1, #2, #3...)
  const chatNumberById = useMemo(() => {
    const map = new Map<string, number>();
    let n = 0;
    for (const m of messages) {
      if (m.kind !== 'system') {
        n += 1;
        map.set(m.id, n);
      }
    }
    return map;
  }, [messages]);

  const myMember = useMemo(
    () => members.find((m) => m.uid === profile.uid) || null,
    [members, profile.uid],
  );
  const readyCount = useMemo(
    () => members.filter((m) => Boolean(m.readyForCheck)).length,
    [members],
  );

  const activeVideo = useMemo<ExtractedVideo | null>(() => {
    if (!room || room.playbackKind !== 'video') return null;
    let host = 'streamvault';
    try {
      host = new URL(room.streamUrl).hostname;
    } catch {
      // Keep fallback host label
    }
    const format = room.format === 'mp4' || room.format === 'webm' ? room.format : 'hls';
    let refOrigin: string | undefined;
    if (room.pageUrl) {
      try {
        const parsedPage = new URL(room.pageUrl);
        if (parsedPage.protocol === 'http:' || parsedPage.protocol === 'https:') {
          refOrigin = parsedPage.origin;
        }
      } catch {
        // Ignore malformed pageUrl
      }
    }
    const proxyParams = new URLSearchParams({ url: room.streamUrl });
    if (refOrigin) {
      proxyParams.set('ref', refOrigin);
    }
    if (format === 'hls') {
      proxyParams.set('hls', '1');
    }
    return {
      id: `party_${room.id}_${room.syncVersion > 0 ? room.streamUrl.slice(-10) : '0'}`,
      url: room.streamUrl,
      proxyUrl: `/api/proxy?${proxyParams.toString()}`,
      title: room.title,
      format,
      posterUrl: room.posterUrl,
      sourceKind: 'direct',
      host,
    };
  }, [room?.id, room?.streamUrl, room?.pageUrl, room?.title, room?.format, room?.posterUrl, room?.playbackKind]);

  // Derive live host timestamp from member heartbeat using local receipt time (immune to device clock skew)
  const hostMemberLive = room ? members.find((m) => m.uid === room.hostId) : undefined;
  const hostHeartbeatTime =
    hostMemberLive && Number.isFinite(hostMemberLive.currentTime)
      ? hostMemberLive.currentTime
      : room?.playbackTime ?? 0;

  useEffect(() => {
    if (!room || !hostMemberLive) return;
    if (hostSampleRef.current.time !== hostHeartbeatTime) {
      hostSampleRef.current = { time: hostHeartbeatTime, receivedAt: Date.now() };
    }
  }, [room?.id, hostMemberLive, hostHeartbeatTime]);

  const hostRecentlyActive =
    Boolean(hostMemberLive) &&
    hostSampleRef.current.receivedAt > 0 &&
    Date.now() - hostSampleRef.current.receivedAt < 30_000;
  const hostElapsedSec =
    room?.isPlaying && hostRecentlyActive
      ? Math.min(6, Math.max(0, (Date.now() - hostSampleRef.current.receivedAt) / 1000))
      : 0;
  const hostLiveTime =
    hostMemberLive && Number.isFinite(hostMemberLive.currentTime)
      ? hostHeartbeatTime + hostElapsedSec
      : room?.playbackTime ?? 0;

  // Auto-jump a late-joining guest directly to the host's live time once on entry
  useEffect(() => {
    if (!room || room.playbackKind !== 'video' || isHost) return;
    if (didLateJoinSyncRef.current === room.id) return;
    if (!hostMemberLive || hostLiveTime < 4) return;
    if (localTime > 0.2 && localTime < 3 && Math.abs(hostLiveTime - localTime) > 4) {
      didLateJoinSyncRef.current = room.id;
      setSeekCommand({ time: hostLiveTime, nonce: Date.now() });
    } else if (localTime >= 3 && Math.abs(hostLiveTime - localTime) <= 6) {
      didLateJoinSyncRef.current = room.id;
    }
  }, [room, isHost, hostMemberLive, hostLiveTime, localTime]);

  // Detect any active (non-stale) member currently buffering so everyone stays locked together
  const activeBufferingMember = useMemo(() => {
    if (!room || room.playbackKind !== 'video') return null;
    const now = Date.now();
    return (
      members.find((m) => {
        if (m.state !== 'buffering') return false;
        const ts =
          m.lastSeenAt && typeof (m.lastSeenAt as { toMillis?: () => number }).toMillis === 'function'
            ? (m.lastSeenAt as { toMillis: () => number }).toMillis()
            : now;
        return now - ts < 15_000;
      }) || null
    );
  }, [room, members]);

  const isGroupBuffering = Boolean(
    room &&
      room.playbackKind === 'video' &&
      (groupBufferActive || activeBufferingMember),
  );

  const getAuthoritativeRoomTime = useCallback(() => {
    const anchor = roomAnchorRef.current;
    const baseTime = Number.isFinite(anchor.playbackTime) ? Math.max(0, anchor.playbackTime) : 0;
    if (!anchor.isPlaying) return baseTime;
    const rate = Math.max(0.5, Math.min(2.5, anchor.playbackRate || 1));
    const offset = serverOffsetMsRef.current;
    const elapsedSec =
      anchor.hasServerTime && anchor.updatedAtMs > 0 && offset !== null
        ? Math.max(0, (Date.now() + offset - anchor.updatedAtMs) / 1000)
        : Math.max(0, (Date.now() - anchor.localReceivedAt) / 1000);
    return baseTime + Math.min(elapsedSec, 3600) * rate;
  }, []);

  // Host coordinates "1 buffers → all buffer" silently (never reveals who caused it or pulls time backward)
  useEffect(() => {
    if (!room || room.playbackKind !== 'video' || !isHost) return;

    if (activeBufferingMember && room.isPlaying && !autoBufferPausedRef.current) {
      if (Date.now() < manualActionCooldownUntilRef.current) return;
      if (autoBufferTimerRef.current !== null) return;
      const roomRate = Math.max(0.5, Math.min(2.5, room.playbackRate || 1));
      autoBufferTimerRef.current = window.setTimeout(() => {
        autoBufferTimerRef.current = null;
        autoBufferPausedRef.current = true;
        setGroupBufferActive(true);
        const holdTime = Math.max(getAuthoritativeRoomTime(), localTimeRef.current || 0);
        lastBroadcastPlayingRef.current = false;
        void updateRoomPlayback(room.id, {
          isPlaying: false,
          playbackTime: holdTime,
          playbackRate: roomRate,
        }).catch(() => {});

        if (autoBufferResumeTimerRef.current !== null) {
          window.clearTimeout(autoBufferResumeTimerRef.current);
        }
        // Hold paused briefly so the lagging device fills its buffer, then resume all together at the same frame
        autoBufferResumeTimerRef.current = window.setTimeout(() => {
          autoBufferResumeTimerRef.current = null;
          if (!autoBufferPausedRef.current) return;
          autoBufferPausedRef.current = false;
          setGroupBufferActive(false);
          lastBroadcastPlayingRef.current = true;
          void updateRoomPlayback(room.id, {
            isPlaying: true,
            playbackTime: holdTime,
            playbackRate: roomRate,
          }).catch(() => {});
        }, 2600);
      }, 400);
    } else if (!activeBufferingMember && autoBufferTimerRef.current !== null) {
      window.clearTimeout(autoBufferTimerRef.current);
      autoBufferTimerRef.current = null;
    }
  }, [room, isHost, activeBufferingMember, getAuthoritativeRoomTime]);

  const rawDriftSec =
    room && room.playbackKind === 'video' ? Math.abs(localTime - hostLiveTime) : 0;
  const needsJumpNow = Boolean(
    room &&
      room.playbackKind === 'video' &&
      !isHost &&
      room.isPlaying &&
      !isGroupBuffering &&
      hostRecentlyActive &&
      localTime >= 1 &&
      rawDriftSec > 8,
  );

  // Require 3 full seconds of sustained >8s drift before showing Jump to Host (prevents random flashes when tapping Chat)
  useEffect(() => {
    if (needsJumpNow) {
      if (jumpToHostReady || driftConfirmTimerRef.current !== null) return;
      driftConfirmTimerRef.current = window.setTimeout(() => {
        driftConfirmTimerRef.current = null;
        setJumpToHostReady(true);
      }, 3000);
    } else {
      if (driftConfirmTimerRef.current !== null) {
        window.clearTimeout(driftConfirmTimerRef.current);
        driftConfirmTimerRef.current = null;
      }
      if (jumpToHostReady) setJumpToHostReady(false);
    }
  }, [needsJumpNow, jumpToHostReady]);

  const showJumpToHost = needsJumpNow && jumpToHostReady;

  const handleCopyCode = async () => {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(room.id);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handlePartyEvent = useCallback(
    (evt: {
      isPlaying: boolean;
      currentTime: number;
      state: WatchRoomMember['state'];
      force?: boolean;
      reason?: 'play' | 'pause' | 'seek' | 'heartbeat' | 'waiting';
    }) => {
      if (!room) return;
      setLocalTime(evt.currentTime);

      const now = Date.now();
      const stateChanged = lastMemberStateRef.current !== evt.state;
      // Push state transitions immediately and calibrate Firestore server-clock offset
      if (evt.force || stateChanged || now - lastStatusWriteRef.current > 3000) {
        lastMemberStateRef.current = evt.state;
        lastStatusWriteRef.current = now;
        const sentAt = Date.now();
        pendingClockWriteRef.current = { sentAt, ackAt: null };
        void updateMemberStatus(room.id, profile.uid, evt.state, evt.currentTime)
          .then(() => {
            if (pendingClockWriteRef.current && pendingClockWriteRef.current.sentAt === sentAt) {
              pendingClockWriteRef.current.ackAt = Date.now();
            }
          })
          .catch(() => {
            if (pendingClockWriteRef.current && pendingClockWriteRef.current.sentAt === sentAt) {
              pendingClockWriteRef.current = null;
            }
          });
      }

      if (evt.force && canControlPlayback && room.playbackKind === 'video') {
        // Manual play/pause/seek cancels any pending auto-buffer resume
        manualActionCooldownUntilRef.current = now + 1400;
        if (autoBufferTimerRef.current !== null) {
          window.clearTimeout(autoBufferTimerRef.current);
          autoBufferTimerRef.current = null;
        }
        if (autoBufferResumeTimerRef.current !== null) {
          window.clearTimeout(autoBufferResumeTimerRef.current);
          autoBufferResumeTimerRef.current = null;
        }
        autoBufferPausedRef.current = false;
        setGroupBufferActive(false);

        // On play/pause (not deliberate seek), never let a lagging member drag everyone backward
        let broadcastTime = evt.currentTime;
        if (evt.reason === 'play' || evt.reason === 'pause') {
          const authTime = getAuthoritativeRoomTime();
          if (
            roomAnchorRef.current.hasServerTime &&
            evt.currentTime < authTime &&
            authTime - evt.currentTime < 20
          ) {
            broadcastTime = authTime;
          }
        }

        const roomRate = Math.max(0.5, Math.min(2.5, room.playbackRate || 1));

        // Coalesce spam-taps over 120ms into one crisp atomic Firestore update
        pendingPlaybackRef.current = {
          isPlaying: evt.isPlaying,
          playbackTime: broadcastTime,
        };
        if (playbackDebounceRef.current !== null) {
          window.clearTimeout(playbackDebounceRef.current);
        }
        playbackDebounceRef.current = window.setTimeout(() => {
          playbackDebounceRef.current = null;
          const next = pendingPlaybackRef.current;
          pendingPlaybackRef.current = null;
          if (!next) return;
          const prevPlaying =
            lastBroadcastPlayingRef.current !== null
              ? lastBroadcastPlayingRef.current
              : room.isPlaying;
          lastBroadcastPlayingRef.current = next.isPlaying;
          void updateRoomPlayback(room.id, {
            isPlaying: next.isPlaying,
            playbackTime: next.playbackTime,
            playbackRate: roomRate,
          }).catch(() => {});
          // Post a quiet system line in Chat (no unread badge) only when play/pause actually flips
          if (prevPlaying !== next.isPlaying) {
            const actorName = (profile.displayName || profile.username).trim() || profile.username;
            const action = next.isPlaying ? 'resumed' : 'paused';
            void sendRoomSystemMessage(
              room.id,
              profile,
              `${actorName} ${action} at ${formatPartyTimestamp(next.playbackTime)}`,
            );
          }
        }, 120);
      }
    },
    [room, profile, canControlPlayback, getAuthoritativeRoomTime],
  );

  const handleSendChat = async (e: FormEvent) => {
    e.preventDefault();
    const draft = chatInput.trim();
    if (!room || !draft) return;

    // Clear bar immediately & keep focus so messages never stick or freeze the Send button
    setChatInput('');
    bumpDrawerCooldown();
    window.requestAnimationFrame(() => {
      scrollChatToBottom('smooth');
      chatInputRef.current?.focus();
    });

    try {
      await sendRoomChatMessage(room.id, profile, draft);
    } catch (err) {
      setChatInput((curr) => (curr ? curr : draft));
      const code =
        err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
      showNotice(
        'err',
        code === 'permission-denied'
          ? 'Chat permission denied for this room. Try rejoining or verify your username.'
          : 'Message failed to send. Check your connection.',
      );
    }
  };

  const openChatDrawer = useCallback(() => {
    setSidebarOpen(true);
    setSideTab('chat');
    setUnreadChatCount(0);
    setIncomingToast(null);
    bumpDrawerCooldown();
    window.setTimeout(() => {
      scrollChatToBottom('auto');
    }, 60);
  }, [bumpDrawerCooldown, scrollChatToBottom]);

  const handleInsertSpoiler = () => {
    const input = chatInputRef.current;
    const start = input?.selectionStart ?? chatInput.length;
    const end = input?.selectionEnd ?? chatInput.length;
    if (start !== end) {
      const selected = chatInput.slice(start, end);
      const caret = end + 4;
      setChatInput(`${chatInput.slice(0, start)}||${selected}||${chatInput.slice(end)}`);
      bumpDrawerCooldown();
      window.setTimeout(() => {
        if (!chatInputRef.current) return;
        chatInputRef.current.focus();
        chatInputRef.current.setSelectionRange(caret, caret);
      }, 20);
      return;
    }
    const caret = start + 2;
    setChatInput(`${chatInput.slice(0, start)}||||${chatInput.slice(end)}`);
    bumpDrawerCooldown();
    window.requestAnimationFrame(() => {
      if (!chatInputRef.current) return;
      chatInputRef.current.focus();
      chatInputRef.current.setSelectionRange(caret, caret);
    });
    window.setTimeout(() => {
      if (!chatInputRef.current) return;
      chatInputRef.current.focus();
      chatInputRef.current.setSelectionRange(caret, caret);
    }, 25);
  };

  const cancelHoldTimer = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    holdStartPosRef.current = null;
    setPressingMsgId(null);
  };

  const startHoldOnMsg = (msg: WatchRoomMessage, x: number, y: number) => {
    if (msg.kind === 'system') return;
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
  };

  const moveHoldOnMsg = (x: number, y: number) => {
    const start = holdStartPosRef.current;
    if (!start) return;
    if (Math.hypot(x - start.x, y - start.y) > 10) {
      cancelHoldTimer();
    }
  };

  const handleDeletePartyMsg = async (msg: WatchRoomMessage) => {
    if (!room) return;
    setHoldMenuMsg(null);
    try {
      await deleteDoc(doc(db, 'watchRooms', room.id, 'messages', msg.id));
      showNotice('ok', 'Message deleted.');
    } catch {
      showNotice('err', 'Could not delete that message.');
    }
  };

  const handleCopyPartyMsg = async (text: string) => {
    setHoldMenuMsg(null);
    try {
      await navigator.clipboard.writeText(text);
      showNotice('ok', 'Message copied.');
    } catch {
      showNotice('err', 'Clipboard unavailable here.');
    }
  };

  const handleCreatePoll = async (e: FormEvent) => {
    e.preventDefault();
    if (!room || sendingPoll) return;
    const opts = [pollOpt1, pollOpt2].map((o) => o.trim()).filter(Boolean);
    if (!pollQuestion.trim() || opts.length < 2) {
      showNotice('err', 'Enter a question and both poll options.');
      return;
    }
    setSendingPoll(true);
    try {
      await sendRoomPoll(room.id, profile, pollQuestion, opts);
      setPollQuestion('');
      setPollOpt1('');
      setPollOpt2('');
      setPollOpen(false);
      showNotice('ok', 'Poll posted!');
      bumpDrawerCooldown();
    } catch {
      showNotice('err', 'Could not post poll. Please try again.');
    } finally {
      setSendingPoll(false);
    }
  };

  const handleVotePoll = async (msgId: string, optionIndex: number) => {
    if (!room) return;
    try {
      await voteOnRoomPoll(room.id, msgId, profile.uid, optionIndex);
      bumpDrawerCooldown();
    } catch {
      showNotice('err', 'Vote failed to save. Try again.');
    }
  };

  const handleCopyShareLink = async () => {
    if (!room) return;
    try {
      const shareUrl = `${window.location.origin}${window.location.pathname}?party=${room.id}`;
      await navigator.clipboard.writeText(shareUrl);
      setSharedLinkCopied(true);
      showNotice('ok', 'Party invite link copied!');
      window.setTimeout(() => setSharedLinkCopied(false), 1800);
    } catch {
      showNotice('err', 'Could not copy link right now.');
    }
  };

  const buildCandidateFromPayload = (
    title: string,
    payload: InspectResult,
    source: 'horizon' | 'sodium',
    posterOverride?: string,
  ): WatchQueueItem | null => {
    const vid = payload.videos?.[0];
    if (!vid?.url) {
      showNotice('err', `No playable video stream found for "${title}". Try the other server.`);
      return null;
    }
    const fmt: WatchQueueItem['format'] =
      vid.format === 'mp4' ? 'mp4' : vid.format === 'webm' ? 'webm' : 'hls';
    return {
      id: makeId('q'),
      title: title.trim().slice(0, 200) || payload.pageTitle || 'Up Next',
      streamUrl: vid.url.slice(0, 1500),
      pageUrl: (payload.finalUrl || '').slice(0, 1200) || undefined,
      posterUrl: (posterOverride || vid.posterUrl || '').slice(0, 1200) || undefined,
      source,
      playbackKind: 'video',
      format: fmt,
      addedBy: profile.username.trim().toLowerCase(),
    };
  };

  const handleSetCandidateUpNext = async (item: WatchQueueItem) => {
    if (!room || suggestingBusy || !canModerate) {
      if (!canModerate) showNotice('err', 'Only the host or co-hosts can set Up Next.');
      return;
    }
    setSuggestingBusy(true);
    try {
      await setQueueItemInRoom(room.id, item);
      await sendRoomSystemMessage(
        room.id,
        profile,
        `${profile.displayName} queued "${item.title}" Up Next`,
      );
      setPickedQueueCandidate(null);
      showNotice('ok', `Up Next: ${item.title}`);
    } catch {
      showNotice('err', 'Could not update Up Next.');
    } finally {
      setSuggestingBusy(false);
    }
  };

  const handleSuggestCandidate = async (item: WatchQueueItem) => {
    if (!room || suggestingBusy) return;
    setSuggestingBusy(true);
    try {
      await sendRoomMovieSuggestion(room.id, profile, item);
      setPickedQueueCandidate(null);
      showNotice('ok', `Suggested "${item.title}" to the party!`);
    } catch {
      showNotice('err', 'Could not post movie suggestion.');
    } finally {
      setSuggestingBusy(false);
    }
  };

  const handleToggleSuggestionVote = async (msg: WatchRoomMessage, vote: 1 | -1) => {
    if (!room) return;
    const raw = msg.pollVotes?.[profile.uid];
    const currentVote = raw === 1 || raw === -1 ? raw : undefined;
    try {
      await toggleSuggestionVote(room.id, msg.id, profile.uid, vote, currentVote);
      bumpDrawerCooldown();
    } catch {
      showNotice('err', 'Could not update vote. Try again.');
    }
  };

  const handleSelectDirectoryItem = async (item: CatalogItem) => {
    if (!room || pickingItemUrl) return;
    setPickingItemUrl(item.pageUrl);
    try {
      const payload = await safeFetchJson<InspectResult>(
        '/api/inspect',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: item.pageUrl }),
        },
        'Could not inspect that movie right now.',
      );
      const seasonsAsc = sortSeasonsAsc(payload.seasons || []);
      const epsAsc = sortEpisodes(payload.episodes || [], 'asc');
      const isSeries = seasonsAsc.length > 0 || epsAsc.length > 1;
      if (isSeries) {
        const activeSeason =
          seasonsAsc.find((s) => s.active) || seasonsAsc[0];
        setPickedQueueCandidate(null);
        setSeriesPicker({
          title: item.title,
          posterUrl: item.posterUrl,
          source: queueSource,
          seasons: seasonsAsc,
          selectedSeasonUrl: activeSeason?.url || payload.finalUrl,
          episodes: epsAsc,
          loadingEpisodes: false,
        });
        if (activeSeason && !activeSeason.active && activeSeason.url !== payload.finalUrl) {
          setSeriesPicker((prev) => (prev ? { ...prev, loadingEpisodes: true } : prev));
          try {
            const seasonRes = await safeFetchJson<InspectResult>(
              '/api/inspect',
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url: activeSeason.url }),
              },
              'Could not load season episodes.',
            );
            setSeriesPicker((prev) =>
              prev
                ? {
                    ...prev,
                    episodes: sortEpisodes(seasonRes.episodes || [], 'asc'),
                    loadingEpisodes: false,
                  }
                : prev,
            );
          } catch {
            setSeriesPicker((prev) => (prev ? { ...prev, loadingEpisodes: false } : prev));
          }
        }
        return;
      }
      const candidate = buildCandidateFromPayload(item.title, payload, queueSource, item.posterUrl);
      if (candidate) {
        setSeriesPicker(null);
        setPickedQueueCandidate(candidate);
      }
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Could not load that movie.');
    } finally {
      setPickingItemUrl(null);
    }
  };

  const handleSelectSeriesSeason = async (season: SeriesSeasonLink) => {
    if (!seriesPicker) return;
    setSeriesPicker((prev) =>
      prev ? { ...prev, selectedSeasonUrl: season.url, loadingEpisodes: true } : prev,
    );
    try {
      const payload = await safeFetchJson<InspectResult>(
        '/api/inspect',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: season.url }),
        },
        'Could not load season episodes.',
      );
      setSeriesPicker((prev) =>
        prev
          ? {
              ...prev,
              episodes: sortEpisodes(payload.episodes || [], 'asc'),
              loadingEpisodes: false,
            }
          : prev,
      );
    } catch {
      setSeriesPicker((prev) => (prev ? { ...prev, loadingEpisodes: false } : prev));
      showNotice('err', 'Could not load episodes for that season.');
    }
  };

  const handleSelectSeriesEpisode = async (ep: SeriesEpisodeLink) => {
    if (!seriesPicker || pickingItemUrl) return;
    setPickingItemUrl(ep.url);
    try {
      const payload = await safeFetchJson<InspectResult>(
        '/api/inspect',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: ep.url }),
        },
        'Could not load that episode.',
      );
      const seasonLabel = seriesPicker.seasons.find(
        (s) => s.url === seriesPicker.selectedSeasonUrl,
      )?.label;
      const fullTitle = seasonLabel
        ? `${seriesPicker.title} · ${seasonLabel} EP ${ep.number}`
        : `${seriesPicker.title} · EP ${ep.number}`;
      const candidate = buildCandidateFromPayload(
        fullTitle,
        payload,
        seriesPicker.source,
        seriesPicker.posterUrl,
      );
      if (candidate) {
        setSeriesPicker(null);
        setPickedQueueCandidate(candidate);
      }
    } catch (err) {
      showNotice('err', err instanceof Error ? err.message : 'Could not load that episode.');
    } finally {
      setPickingItemUrl(null);
    }
  };

  const buildCustomLinkCandidate = (): WatchQueueItem | null => {
    const cleanTitle = queueTitle.trim();
    const url = queueUrl.trim();
    if (!cleanTitle || !url) {
      showNotice('err', 'Enter both a title and a stream/embed URL.');
      return null;
    }
    if (!/^https?:\/\//i.test(url)) {
      showNotice('err', 'URL must start with https:// or http://');
      return null;
    }
    const isEmbed = !/\.(m3u8|mp4|webm)(\?|$)/i.test(url);
    const fmt: WatchQueueItem['format'] = url.includes('.mp4')
      ? 'mp4'
      : url.includes('.webm')
        ? 'webm'
        : isEmbed
          ? 'embed'
          : 'hls';
    return {
      id: makeId('q'),
      title: cleanTitle.slice(0, 200),
      streamUrl: url.slice(0, 1500),
      source: 'extractor',
      playbackKind: isEmbed ? 'embed' : 'video',
      format: fmt,
      addedBy: profile.username.trim().toLowerCase(),
    };
  };

  const handleAddQueue = async (e: FormEvent, mode: 'queue' | 'suggest' = 'queue') => {
    e.preventDefault();
    if (!room || addingQueue) return;
    const effectiveMode = mode === 'queue' && !canModerate ? 'suggest' : mode;
    const item = buildCustomLinkCandidate();
    if (!item) return;
    setAddingQueue(true);
    try {
      if (effectiveMode === 'suggest') {
        await sendRoomMovieSuggestion(room.id, profile, item);
        showNotice('ok', `Suggested "${item.title}" to the party!`);
      } else {
        await setQueueItemInRoom(room.id, item);
        await sendRoomSystemMessage(
          room.id,
          profile,
          `${profile.displayName} queued "${item.title}" Up Next`,
        );
        showNotice('ok', `Up Next: ${item.title}`);
      }
      setQueueTitle('');
      setQueueUrl('');
      setCustomLinkOpen(false);
    } catch {
      showNotice('err', mode === 'suggest' ? 'Could not suggest link.' : 'Could not update Up Next.');
    } finally {
      setAddingQueue(false);
    }
  };

  const handleLeaveParty = async () => {
    if (room) {
      await sendRoomSystemMessage(room.id, profile, `${profile.displayName} left the party`);
      await leaveWatchRoom(room.id, profile.uid);
    }
    onLeave();
  };

  const handleEndParty = async () => {
    if (!room || !isHost) return;
    try {
      await sendRoomSystemMessage(room.id, profile, `${profile.displayName} ended the Watch Party`);
      await endWatchRoom(room.id);
      onLeave();
    } catch {
      showNotice('err', 'Could not close the room right now.');
    }
  };

  const friendInviteList = useMemo(() => {
    if (!room) return [];
    const nowMs = Date.now();
    const memberSet = new Set([room.hostId, ...members.map((m) => m.uid)]);
    const term = inviteFriendSearch.trim().toLowerCase();
    return acceptedFriendships
      .map((f) =>
        f.userA === profile.uid
          ? { uid: f.userB, username: f.userBUsername, displayName: f.userBDisplayName }
          : { uid: f.userA, username: f.userAUsername, displayName: f.userADisplayName },
      )
      .filter((fr) => !memberSet.has(fr.uid))
      .filter(
        (fr) =>
          !term ||
          fr.displayName.toLowerCase().includes(term) ||
          fr.username.toLowerCase().includes(term),
      )
      .map((fr) => {
        const active = isWatchInviteActive(room, fr.uid, nowMs);
        const remainingMs = active ? Math.max(0, getWatchInviteExpiryMs(room, fr.uid) - nowMs) : 0;
        return { ...fr, isInvited: active, remainingMs };
      });
  }, [acceptedFriendships, profile.uid, room, members, inviteFriendSearch]);

  const handleInviteOne = async (uid: string, name: string) => {
    if (!room) return;
    setInvitingBusy(uid);
    try {
      await inviteFriendsToRoom(room.id, room.invitedUids, [uid], room.inviteExpiresMap);
      await sendRoomSystemMessage(room.id, profile, `Invited ${name} to the party`);
      showNotice('ok', `Invited ${name}! (Valid 5m)`);
    } catch {
      showNotice('err', `Only host & co-hosts can invite new friends.`);
    } finally {
      setInvitingBusy(null);
    }
  };

  const handleInviteAll = async () => {
    if (!room || invitingAll) return;
    const targets = friendInviteList.filter((fr) => !fr.isInvited);
    if (targets.length === 0) return;
    setInvitingAll(true);
    try {
      await inviteFriendsToRoom(
        room.id,
        room.invitedUids,
        targets.map((t) => t.uid),
        room.inviteExpiresMap,
      );
      await sendRoomSystemMessage(
        room.id,
        profile,
        `Invited ${targets.length} friend${targets.length === 1 ? '' : 's'} to the party`,
      );
      showNotice('ok', `Invited ${targets.length} friend${targets.length === 1 ? '' : 's'}! (Valid 5m)`);
    } catch {
      showNotice('err', 'Only host & co-hosts can invite new friends.');
    } finally {
      setInvitingAll(false);
    }
  };

  if (roomError) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-[var(--sv-border)] bg-[var(--sv-surface)] p-8 text-center">
        <Users className="mx-auto h-10 w-10 text-[var(--sv-muted)]/60" />
        <h2 className="mt-3 font-display text-lg font-bold text-[var(--sv-text)]">
          Watch Party Unavailable
        </h2>
        <p className="mt-1 text-xs text-[var(--sv-muted)]">{roomError}</p>
        <button
          type="button"
          onClick={onLeave}
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[var(--sv-accent)] px-4 py-2 text-xs font-semibold text-[var(--sv-accent-fg)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to StreamFlix</span>
        </button>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-[var(--sv-border)] bg-[var(--sv-surface)] py-20 text-sm text-[var(--sv-muted)]">
        <Loader2 className="mr-2.5 h-4 w-4 animate-spin text-[var(--sv-accent)]" />
        <span>Joining Watch Party {roomId}…</span>
      </div>
    );
  }

  if (room.status === 'ended') {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-[var(--sv-border)] bg-[var(--sv-surface)] p-8 text-center">
        <Sparkles className="mx-auto h-9 w-9 text-[var(--sv-accent)]" />
        <h2 className="mt-3 font-display text-lg font-bold text-[var(--sv-text)]">
          Watch Party Ended
        </h2>
        <p className="mt-1 text-xs text-[var(--sv-muted)]">
          {room.hostDisplayName} closed this room. Start a new one anytime!
        </p>
        <button
          type="button"
          onClick={onLeave}
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[var(--sv-accent)] px-4 py-2 text-xs font-semibold text-[var(--sv-accent-fg)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Leave Room</span>
        </button>
      </div>
    );
  }

  const hostMember = members.find((m) => m.uid === room.hostId);
  const upNext = room.queue[0] || null;
  const isKeyboardCompact = Boolean(drawerViewportStyle && drawerViewportStyle.height < 280);

  const partyOverlays = (
    <>
      {/* Floating Reactions Overlay */}
      {showReactions && floatingReactions.length > 0 && (
        <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[10000] h-52 overflow-hidden">
          {floatingReactions.map((rx) => (
            <span
              key={rx.id}
              className="sv-float-reaction absolute bottom-0 text-3xl drop-shadow-[0_2px_8px_rgba(0,0,0,0.65)]"
              style={{ left: `${rx.leftPct}%` }}
            >
              {rx.emoji}
            </span>
          ))}
        </div>
      )}

      {/* Live Member Join Alert (visible even in fullscreen when Chat is closed) */}
      {joinToast && (
        <div
          role="status"
          className="sv-toast-in pointer-events-none fixed top-4 left-1/2 z-[10004] flex max-w-[300px] -translate-x-1/2 items-center gap-2 rounded-full border border-emerald-400/45 bg-black/85 px-3.5 py-1.5 text-xs font-medium text-white shadow-xl backdrop-blur-md"
        >
          <UserPlus className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
          <span className="truncate">{joinToast}</span>
        </div>
      )}

      {/* Standalone Glowing Chat Indicator (only shows in fullscreen when the player bar is completely hidden) */}
      {!sidebarOpen && unreadChatCount > 0 && !partyBarChatVisible && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openChatDrawer();
          }}
          aria-label={`Open chat (${unreadChatCount} unread)`}
          className="sv-unread-ping fixed top-[max(0.75rem,env(safe-area-inset-top))] right-[max(1rem,env(safe-area-inset-right))] z-[10003] inline-flex h-10 items-center gap-1.5 rounded-xl border border-rose-300/80 bg-rose-600/95 px-3.5 text-xs font-semibold text-white shadow-xl transition hover:bg-rose-500 active:scale-[0.97]"
        >
          <MessageSquare className="h-3.5 w-3.5 shrink-0" />
          <span>Chat</span>
          <span className="inline-flex min-w-[16px] items-center justify-center rounded-full bg-white px-1 font-mono text-[10px] leading-4 font-bold text-rose-600 tabular-nums">
            {unreadChatCount > 99 ? '99+' : unreadChatCount}
          </span>
        </button>
      )}

      {/* Incoming Message Toast (hidden by default so it doesn't cover the movie; toggled by the eye button next to Queue) */}
      {showChatPopups && incomingToast && (!sidebarOpen || sideTab !== 'chat') && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setSidebarOpen(true);
            setSideTab('chat');
            setUnreadChatCount(0);
            setIncomingToast(null);
            bumpDrawerCooldown();
          }}
          className={`sv-toast-in fixed top-16 z-[10003] flex max-w-[260px] items-center gap-2 rounded-2xl border border-rose-400/70 bg-rose-600/95 px-3 py-2 text-left text-white shadow-xl transition hover:bg-rose-500 ${
            sidebarOpen ? 'left-4 sm:right-[376px] sm:left-auto' : 'right-4'
          }`}
        >
          <MessageSquare className="h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0">
            <span className="block truncate text-[10px] font-bold opacity-90">
              {incomingToast.sender}
            </span>
            <span className="block truncate text-xs font-medium">{incomingToast.text}</span>
          </span>
        </button>
      )}

      {/* Jump to Host Catch-up Pill */}
      {showJumpToHost && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setSeekCommand({
              time: hostLiveTime,
              nonce: Date.now(),
            });
          }}
          className="fixed top-16 left-4 z-[10000] inline-flex items-center gap-1.5 rounded-full border border-[var(--sv-accent)] bg-black/80 px-3 py-1.5 text-xs font-semibold text-white shadow-lg transition hover:scale-105"
        >
          <Crown className="h-3.5 w-3.5 text-[var(--sv-accent)]" />
          <span>Jump to Host ({formatPartyTimestamp(hostLiveTime)})</span>
        </button>
      )}

      {/* Ready Check Interactive Banner */}
      {room.readyCheckActive && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="sv-sheet-up fixed inset-x-3 bottom-20 z-[10000] flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-400/50 bg-black/85 px-4 py-2.5 text-white shadow-2xl sm:inset-x-auto sm:left-1/2 sm:min-w-[340px] sm:-translate-x-1/2"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            <span className="text-xs font-bold">
              Ready Check ·{' '}
              <span className="font-mono text-emerald-300 tabular-nums">
                {readyCount}/{members.length}
              </span>
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const nextReady = !myMember?.readyForCheck;
                void toggleMemberReadyForCheck(room.id, profile.uid, nextReady).catch(
                  async () => {
                    try {
                      const role: WatchRoomMember['role'] = isHost
                        ? 'host'
                        : isCoHost
                          ? 'cohost'
                          : 'guest';
                      await joinWatchRoom(room.id, profile, role);
                      await toggleMemberReadyForCheck(room.id, profile.uid, nextReady);
                    } catch {
                      showNotice('err', 'Could not update your ready status.');
                    }
                  },
                );
              }}
              className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-[11px] font-bold transition active:scale-95 ${
                myMember?.readyForCheck
                  ? 'bg-emerald-500 text-black'
                  : 'border border-white/25 bg-white/10 text-white hover:border-emerald-400'
              }`}
            >
              <Check className="h-3 w-3" />
              <span>{myMember?.readyForCheck ? 'Ready!' : "I'm Ready"}</span>
            </button>
            {canModerate && (
              <button
                type="button"
                disabled={countdownBusy}
                onClick={() => void handleLaunchCountdown()}
                className="inline-flex items-center gap-1 rounded-xl bg-[var(--sv-accent)] px-3 py-1.5 text-[11px] font-bold text-[var(--sv-accent-fg)] transition hover:bg-[var(--sv-accent-hover)] active:scale-95 disabled:opacity-60"
              >
                <Play className="h-3 w-3 fill-current" />
                <span>{countdownBusy ? 'Starting…' : '3-2-1 Go!'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Giant Synchronized 3-2-1-GO Countdown Overlay (no screen blur so video stays crisp and never gets stuck) */}
      {countdownLabel && (
        <div className="pointer-events-none fixed inset-0 z-[10000] flex items-center justify-center">
          <span
            key={countdownLabel}
            className={`sv-countdown-pop font-display text-7xl font-black tracking-tight drop-shadow-[0_6px_28px_rgba(0,0,0,0.95)] sm:text-9xl ${
              countdownLabel === 'GO!' ? 'text-emerald-400' : 'text-white'
            }`}
          >
            {countdownLabel}
          </span>
        </div>
      )}

      {/* Invisible Right-Edge Swipe Zone (swipe left from edge to reveal Transparent Chat Window without floating UI over movie) */}
      {!sidebarOpen && (
        <div
          aria-hidden="true"
          className="fixed inset-y-20 right-0 z-[10001] w-5 touch-pan-y"
          onClick={(e) => e.stopPropagation()}
          onTouchStart={(e) => {
            edgeSwipeStartXRef.current = e.touches[0]?.clientX ?? null;
          }}
          onTouchMove={(e) => {
            const startX = edgeSwipeStartXRef.current;
            if (startX === null) return;
            const dx = (e.touches[0]?.clientX ?? startX) - startX;
            if (dx < -34) {
              edgeSwipeStartXRef.current = null;
              setSidebarOpen(true);
              bumpDrawerCooldown();
            }
          }}
          onTouchEnd={() => {
            edgeSwipeStartXRef.current = null;
          }}
        />
      )}

      {/* One-Sided Transparent Glass Window Sidebar (movie visible right through left edge & messages) */}
      <aside
        ref={sidebarRef}
        aria-label="Watch party sidebar"
        onClick={(e) => e.stopPropagation()}
        onMouseEnter={() => setSidebarHovered(true)}
        onMouseLeave={() => {
          setSidebarHovered(false);
          bumpDrawerCooldown();
        }}
        onFocusCapture={() => setSidebarFocused(true)}
        onBlurCapture={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setSidebarFocused(false);
            bumpDrawerCooldown();
          }
        }}
        onTouchStart={(e) => {
          const target = e.target as HTMLElement | null;
          const ignore = Boolean(target?.closest('input, textarea, select, button, [role="slider"]'));
          const touch = e.touches[0];
          drawerSwipeStartRef.current = touch
            ? { x: touch.clientX, y: touch.clientY, ignore }
            : null;
        }}
        onTouchMove={(e) => {
          const start = drawerSwipeStartRef.current;
          const touch = e.touches[0];
          if (!start || start.ignore || !touch) return;
          const dx = touch.clientX - start.x;
          const dy = touch.clientY - start.y;
          if (Math.abs(dy) > 36 && Math.abs(dy) > Math.abs(dx)) {
            drawerSwipeStartRef.current = null;
            return;
          }
          if (dx > 72 && Math.abs(dy) < 42 && dx > Math.abs(dy) * 1.6) {
            drawerSwipeStartRef.current = null;
            setSidebarOpen(false);
          }
        }}
        onTouchEnd={() => {
          drawerSwipeStartRef.current = null;
        }}
        style={{
          background:
            'linear-gradient(to left, rgba(6, 8, 14, 0.62) 0%, rgba(6, 8, 14, 0.34) 60%, rgba(6, 8, 14, 0.04) 100%)',
          ...(drawerViewportStyle
            ? {
                top: `${drawerViewportStyle.top}px`,
                height: `${drawerViewportStyle.height}px`,
                bottom: 'auto',
              }
            : undefined),
        }}
        className={`fixed inset-y-0 right-0 z-[10002] flex w-[min(360px,88vw)] flex-col overflow-hidden border-l border-white/10 text-white shadow-[-16px_0_48px_rgba(0,0,0,0.45)] transition-transform duration-300 ease-out will-change-transform ${
          sidebarOpen ? 'translate-x-0' : 'translate-x-full pointer-events-none'
        }`}
      >
        {/* Subtle auto-hide cooldown progress bar */}
        {!isKeyboardCompact && (
          <div className="h-0.5 w-full overflow-hidden bg-white/10">
            {sidebarOpen && !pauseAutoHide && (
              <div
                key={cooldownKey}
                className="h-full origin-left bg-white/55"
                style={{
                  animation: `sv-cooldown-shrink ${AUTO_HIDE_COOLDOWN_MS}ms linear forwards`,
                }}
              />
            )}
          </div>
        )}

        <div
          className={`flex items-center gap-1 border-b border-white/10 bg-gradient-to-b from-black/85 via-black/60 to-black/25 ${
            isKeyboardCompact ? 'p-1.5' : 'p-2'
          }`}
        >
          <div className="grid flex-1 grid-cols-3 gap-1">
            {(
              [
                {
                  id: 'chat',
                  label: 'Chat',
                  icon: MessageSquare,
                  count: unreadChatCount > 0 && sideTab !== 'chat' ? unreadChatCount : chatNumberById.size,
                  alert: unreadChatCount > 0 && sideTab !== 'chat',
                },
                { id: 'members', label: 'Crew', icon: Users, count: members.length, alert: false },
                { id: 'queue', label: 'Queue', icon: ListVideo, count: room.queue.length, alert: false },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = sideTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setSideTab(tab.id);
                    bumpDrawerCooldown();
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition active:scale-[0.97] ${
                    isKeyboardCompact ? 'py-1.5' : 'py-2'
                  } ${
                    active
                      ? 'bg-white/90 text-black shadow-sm'
                      : tab.alert
                        ? 'sv-unread-ping bg-rose-500/90 text-white'
                        : 'text-zinc-200/90 [text-shadow:0_1px_2px_rgba(0,0,0,0.85)] hover:bg-white/12 hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                  {tab.count > 0 && (
                    <span
                      className={`font-mono text-[10px] tabular-nums ${
                        active
                          ? 'text-black/70'
                          : tab.alert
                            ? 'rounded-full bg-white px-1 font-bold text-rose-600'
                            : 'text-zinc-300/80'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => {
              setShowChatPopups((prev) => {
                const next = !prev;
                try {
                  window.localStorage.setItem('sv_wp_show_chat_popups_v2', next ? '1' : '0');
                } catch {
                  // Ignore storage errors
                }
                if (!next) setIncomingToast(null);
                return next;
              });
              bumpDrawerCooldown();
            }}
            title={
              showChatPopups
                ? 'Hide chat pop-ups over movie'
                : 'Show chat pop-ups over movie'
            }
            aria-label={
              showChatPopups
                ? 'Hide chat pop-ups over movie'
                : 'Show chat pop-ups over movie'
            }
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-black/25 text-zinc-200 transition hover:bg-white/15 hover:text-white"
          >
            {showChatPopups ? (
              <Eye className="h-3.5 w-3.5" />
            ) : (
              <EyeOff className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            title="Slide away (auto-hides when quiet)"
            aria-label="Close chat sidebar"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-zinc-200 transition hover:bg-white/15 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {panelNotice && (
          <div
            className={`mx-2.5 mt-2 flex items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-[11px] font-medium ${
              panelNotice.type === 'ok'
                ? 'border-emerald-400/45 bg-emerald-500/20 text-emerald-100'
                : 'border-rose-400/50 bg-rose-500/25 text-rose-100'
            }`}
          >
            <span className="min-w-0 flex-1">{panelNotice.text}</span>
            <button
              type="button"
              onClick={() => setPanelNotice(null)}
              aria-label="Dismiss notice"
              className="shrink-0 opacity-80 hover:opacity-100"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}

        {sideTab === 'chat' && (
          <>
            <div
              ref={chatScrollRef}
              className={`min-h-0 flex-1 overflow-y-auto overscroll-contain ${
                isKeyboardCompact ? 'space-y-1.5 p-2' : 'space-y-2.5 p-3.5'
              }`}
            >
              {messages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center text-xs text-zinc-400">
                  <MessageSquare className="mb-2 h-7 w-7 opacity-40" />
                  <p>Say hi or start a poll!</p>
                  <p className="mt-1 text-[10px] text-zinc-500">
                    Swipe right anytime to hide · Auto-hides when quiet
                  </p>
                </div>
              ) : (
                messages.map((msg) => {
                  if (msg.kind === 'system') {
                    return (
                      <div
                        key={msg.id}
                        className="py-1 text-center font-mono text-[10px] text-zinc-300/80"
                      >
                        {msg.text}
                      </div>
                    );
                  }

                  const isMine = msg.senderId === profile.uid;
                  const senderMember = members.find((m) => m.uid === msg.senderId);

                  if (msg.kind === 'suggestion' && msg.suggestedItem) {
                    const item = msg.suggestedItem;
                    const votes = msg.pollVotes || {};
                    const voteValues = Object.values(votes);
                    const likeCount = voteValues.filter((v) => v === 1).length;
                    const dislikeCount = voteValues.filter((v) => v === -1).length;
                    const myVote = votes[profile.uid];
                    const isAlreadyQueued = upNext?.streamUrl === item.streamUrl;
                    const msgNumber = chatNumberById.get(msg.id);
                    return (
                      <div
                        key={msg.id}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setHoldMenuMsg(msg);
                        }}
                        className="sv-msg-in rounded-2xl border border-white/16 bg-black/42 p-2.5"
                      >
                        <div className="mb-2 flex items-center justify-between text-[10px] text-zinc-300/85">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                            {typeof msgNumber === 'number' && (
                              <span className="rounded bg-white/15 px-1 py-0.5 font-mono text-[9px] font-bold text-zinc-200 tabular-nums">
                                #{msgNumber}
                              </span>
                            )}
                            <Film className="h-3 w-3 text-[var(--sv-accent)]" />
                            <span>Suggested by @{msg.senderUsername}</span>
                          </span>
                          <span className="font-mono tabular-nums">{formatMsgTime(msg.createdAtMs)}</span>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <div className="h-14 w-10 shrink-0 overflow-hidden rounded-lg border border-white/12 bg-zinc-900">
                            {item.posterUrl ? (
                              <img
                                src={item.posterUrl}
                                alt={item.title}
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-zinc-500">
                                <Film className="h-4 w-4" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="line-clamp-2 text-xs leading-snug font-semibold text-white">
                              {item.title}
                            </div>
                            <div className="mt-0.5 font-mono text-[10px] text-zinc-400 uppercase">
                              {item.source} · {item.playbackKind === 'embed' ? 'Live' : item.format}
                            </div>
                          </div>
                        </div>
                        <div className="mt-2.5 flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleToggleSuggestionVote(msg, 1)}
                            aria-label="Like suggestion"
                            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-semibold transition active:scale-[0.97] ${
                              myVote === 1
                                ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                                : 'border-white/18 bg-black/35 text-zinc-200 hover:border-white/40 hover:text-white'
                            }`}
                          >
                            <ThumbsUp className="h-3.5 w-3.5" />
                            <span className="font-mono tabular-nums">{likeCount}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleSuggestionVote(msg, -1)}
                            aria-label="Dislike suggestion"
                            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-semibold transition active:scale-[0.97] ${
                              myVote === -1
                                ? 'border-rose-400/60 bg-rose-500/20 text-rose-200'
                                : 'border-white/18 bg-black/35 text-zinc-200 hover:border-white/40 hover:text-white'
                            }`}
                          >
                            <ThumbsDown className="h-3.5 w-3.5" />
                            <span className="font-mono tabular-nums">{dislikeCount}</span>
                          </button>
                          {isAlreadyQueued ? (
                            <span className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-400/50 bg-emerald-500/20 px-2.5 text-[11px] font-semibold text-emerald-200">
                              <Check className="h-3.5 w-3.5" />
                              <span>Up Next</span>
                            </span>
                          ) : canModerate ? (
                            <button
                              type="button"
                              disabled={suggestingBusy}
                              onClick={() => void handleSetCandidateUpNext(item)}
                              className="inline-flex min-h-[34px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-white/95 px-2.5 text-[11px] font-semibold text-black transition hover:bg-white active:scale-[0.97] disabled:opacity-60"
                            >
                              <ListVideo className="h-3.5 w-3.5" />
                              <span>Queue Next</span>
                            </button>
                          ) : null}
                        </div>
                      </div>
                    );
                  }

                  if (msg.kind === 'poll' && msg.pollOptions) {
                    const votes = msg.pollVotes || {};
                    const totalVotes = Object.keys(votes).length;
                    const myVote = votes[profile.uid];
                    const msgNumber = chatNumberById.get(msg.id);
                    return (
                      <div
                        key={msg.id}
                        className="rounded-2xl border border-white/15 bg-black/38 p-3"
                      >
                        <div className="mb-1.5 flex items-center justify-between text-[10px] text-zinc-400">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                            {typeof msgNumber === 'number' && (
                              <span className="rounded bg-white/15 px-1 py-0.5 font-mono text-[9px] font-bold text-zinc-200 tabular-nums">
                                #{msgNumber}
                              </span>
                            )}
                            <BarChart3 className="h-3 w-3 text-[var(--sv-accent)]" />
                            <span>Poll by @{msg.senderUsername}</span>
                          </span>
                          <span className="font-mono tabular-nums">{totalVotes} votes</span>
                        </div>
                        <div className="mb-2 text-xs font-semibold text-white">{msg.text}</div>
                        <div className="space-y-1.5">
                          {msg.pollOptions.map((opt, idx) => {
                            const count = Object.values(votes).filter((v) => v === idx).length;
                            const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                            const picked = myVote === idx;
                            return (
                              <button
                                key={`${msg.id}_${idx}`}
                                type="button"
                                onClick={() => void handleVotePoll(msg.id, idx)}
                                className={`relative w-full overflow-hidden rounded-lg border px-2.5 py-1.5 text-left text-xs transition ${
                                  picked
                                    ? 'border-[var(--sv-accent)] text-white'
                                    : 'border-white/15 text-zinc-200 hover:border-white/35'
                                }`}
                              >
                                <span
                                  aria-hidden="true"
                                  className="pointer-events-none absolute inset-y-0 left-0 bg-[var(--sv-accent)]/35 transition-all"
                                  style={{ width: `${pct}%` }}
                                />
                                <span className="relative flex items-center justify-between gap-2">
                                  <span className="truncate font-medium">{opt}</span>
                                  <span className="font-mono text-[10px] tabular-nums">{pct}%</span>
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  }

                  const canDeleteMsg = isMine || canModerate;
                  const msgNumber = chatNumberById.get(msg.id);
                  return (
                    <div
                      key={msg.id}
                      className={`sv-msg-in group flex items-end gap-2 ${isMine ? 'justify-end' : 'justify-start'}`}
                    >
                      {!isMine && (
                        <UserAvatar
                          src={senderMember?.avatarData}
                          name={msg.senderDisplayName}
                          size="xs"
                        />
                      )}
                      <div
                        onPointerDown={(e) => startHoldOnMsg(msg, e.clientX, e.clientY)}
                        onPointerMove={(e) => moveHoldOnMsg(e.clientX, e.clientY)}
                        onPointerUp={cancelHoldTimer}
                        onPointerCancel={cancelHoldTimer}
                        onPointerLeave={cancelHoldTimer}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setHoldMenuMsg(msg);
                        }}
                        className={`max-w-[84%] select-none px-3 py-2 text-xs transition ${
                          pressingMsgId === msg.id ? 'scale-[0.97] ring-2 ring-rose-500/45' : ''
                        } ${
                          isMine
                            ? 'rounded-2xl rounded-br-sm border border-white/25 bg-white/16 text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.85)]'
                            : 'rounded-2xl rounded-bl-sm border border-white/14 bg-black/34 text-zinc-50 [text-shadow:0_1px_2px_rgba(0,0,0,0.85)]'
                        }`}
                      >
                        <div className="mb-0.5 flex items-center justify-between gap-2 font-mono text-[10px] text-zinc-200/85">
                          <span className="inline-flex items-center gap-1.5">
                            {typeof msgNumber === 'number' && (
                              <span className="rounded bg-white/15 px-1 py-0.5 text-[9px] font-bold text-white tabular-nums">
                                #{msgNumber}
                              </span>
                            )}
                            <span>@{msg.senderUsername}</span>
                          </span>
                          <span className="flex items-center gap-1.5">
                            <span className="tabular-nums">{formatMsgTime(msg.createdAtMs)}</span>
                            {canDeleteMsg && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setHoldMenuMsg(msg);
                                }}
                                className="opacity-0 transition group-hover:opacity-80 hover:text-rose-400"
                                aria-label="Message options"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </span>
                        </div>
                        <p className="text-white">
                          <SpoilerText text={msg.text} />
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {pollOpen && (
              <form
                onSubmit={(e) => void handleCreatePoll(e)}
                className="space-y-2 border-t border-white/12 bg-black/48 p-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">Quick Poll</span>
                  <button
                    type="button"
                    onClick={() => setPollOpen(false)}
                    className="text-zinc-300 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <input
                  type="text"
                  value={pollQuestion}
                  onChange={(e) => setPollQuestion(e.target.value)}
                  placeholder="Ask everyone…"
                  className="w-full rounded-lg border border-white/20 bg-black/45 px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-400 focus:border-[var(--sv-accent)] focus:outline-none"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={pollOpt1}
                    onChange={(e) => setPollOpt1(e.target.value)}
                    placeholder="Option 1"
                    className="rounded-lg border border-white/20 bg-black/45 px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-400 focus:border-[var(--sv-accent)] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={pollOpt2}
                    onChange={(e) => setPollOpt2(e.target.value)}
                    placeholder="Option 2"
                    className="rounded-lg border border-white/20 bg-black/45 px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-400 focus:border-[var(--sv-accent)] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={sendingPoll}
                  className="w-full rounded-lg bg-[var(--sv-accent)] py-1.5 text-xs font-semibold text-[var(--sv-accent-fg)] disabled:opacity-60"
                >
                  {sendingPoll ? 'Posting…' : 'Post Poll'}
                </button>
              </form>
            )}

            {reactionsOpen && (
              <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-white/12 bg-black/48 px-2.5 py-2">
                <div className="flex flex-wrap items-center gap-1">
                  {WATCH_PARTY_EMOJIS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => {
                        void sendRoomReaction(room.id, profile.uid, emoji).catch(() => {
                          showNotice('err', 'Could not send reaction.');
                        });
                        bumpDrawerCooldown();
                      }}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-black/35 text-base transition hover:scale-110 hover:border-white/45 active:scale-95"
                      aria-label={`React ${emoji}`}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1">
                  {canModerate && !room.readyCheckActive && (
                    <button
                      type="button"
                      disabled={countdownBusy}
                      onClick={() => void handleLaunchCountdown()}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/20 bg-black/35 px-2 text-[10px] font-bold text-emerald-300 transition hover:border-emerald-400 disabled:opacity-60"
                      title="Launch 3-2-1-GO sync countdown"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      <span>{countdownBusy ? '…' : '3-2-1'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowReactions((v) => !v)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/20 bg-black/35 text-zinc-200 transition hover:border-white/45 hover:text-white"
                    title={showReactions ? 'Hide floating reactions' : 'Show floating reactions'}
                    aria-label={showReactions ? 'Hide floating reactions' : 'Show floating reactions'}
                  >
                    {showReactions ? (
                      <Eye className="h-3.5 w-3.5" />
                    ) : (
                      <EyeOff className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
            )}

            <form
              onSubmit={(e) => void handleSendChat(e)}
              className={`flex shrink-0 items-center gap-1.5 border-t border-white/10 bg-gradient-to-t from-black/60 via-black/35 to-transparent ${
                isKeyboardCompact ? 'p-1.5' : 'p-2.5'
              }`}
            >
              {!(isKeyboardCompact && !reactionsOpen && !pollOpen) && (
                <>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setReactionsOpen((v) => !v);
                      setPollOpen(false);
                      bumpDrawerCooldown();
                    }}
                    title="Emoji reactions"
                    aria-label="Toggle emoji reactions"
                    className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition ${
                      reactionsOpen
                        ? 'border-white/55 bg-white/20 text-white'
                        : 'border-white/20 bg-black/38 text-zinc-200 hover:border-white/45 hover:text-white'
                    }`}
                  >
                    <Smile className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setPollOpen((v) => !v);
                      setReactionsOpen(false);
                      bumpDrawerCooldown();
                    }}
                    title="Create poll"
                    aria-label="Toggle poll creator"
                    className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition ${
                      pollOpen
                        ? 'border-white/55 bg-white/20 text-white'
                        : 'border-white/20 bg-black/38 text-zinc-200 hover:border-white/45 hover:text-white'
                    }`}
                  >
                    <BarChart3 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={handleInsertSpoiler}
                    title="Insert spoiler tags (||||)"
                    aria-label="Add spoiler blur"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-black/38 text-zinc-200 transition hover:border-white/45 hover:text-white"
                  >
                    <EyeOff className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
              <input
                ref={chatInputRef}
                type="text"
                enterKeyHint="send"
                value={chatInput}
                maxLength={800}
                onFocus={() => {
                  bumpDrawerCooldown();
                  window.setTimeout(() => scrollChatToBottom('auto'), 120);
                }}
                onChange={(e) => {
                  setChatInput(e.target.value);
                  bumpDrawerCooldown();
                }}
                onBlur={(e) => {
                  if (sidebarRef.current?.contains(e.relatedTarget as Node | null)) {
                    return;
                  }
                  window.setTimeout(() => {
                    if (document.activeElement === chatInputRef.current) return;
                    setDrawerViewportStyle(null);
                  }, 90);
                  window.setTimeout(() => {
                    if (document.activeElement === chatInputRef.current) return;
                    setDrawerViewportStyle(null);
                    window.dispatchEvent(new Event('resize'));
                  }, 260);
                }}
                placeholder="Say something…"
                className={`min-w-0 flex-1 rounded-xl border border-white/20 bg-black/38 px-3 text-xs text-white placeholder:text-zinc-300/70 focus:border-white/50 focus:outline-none ${
                  isKeyboardCompact ? 'py-1.5' : 'py-2'
                }`}
              />
              <button
                type="submit"
                onMouseDown={(e) => e.preventDefault()}
                disabled={!chatInput.trim()}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/90 text-black transition hover:bg-white disabled:opacity-45"
                aria-label="Send message"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </>
        )}

        {sideTab === 'members' && (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {isHost && (
              <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-black/28 px-3 py-2">
                <span className="flex items-center gap-1.5 text-[11px] text-zinc-200">
                  {room.privacy === 'invite' ? (
                    <Lock className="h-3 w-3 text-[var(--sv-accent)]" />
                  ) : (
                    <Globe2 className="h-3 w-3 text-[var(--sv-accent)]" />
                  )}
                  <span>{room.privacy === 'invite' ? 'Friends Only' : 'Anyone w/ Code'}</span>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    void updateRoomControlSettings(room.id, {
                      privacy: room.privacy === 'invite' ? 'code' : 'invite',
                    })
                      .then(() =>
                        showNotice(
                          'ok',
                          room.privacy === 'invite'
                            ? 'Room is now open by code.'
                            : 'Room is now Friends Only.',
                        ),
                      )
                      .catch(() => showNotice('err', 'Could not update room privacy.'))
                  }
                  className="rounded-lg border border-white/20 bg-black/38 px-2 py-1 text-[10px] font-semibold text-white hover:border-white/45"
                >
                  Switch
                </button>
              </div>
            )}

            <div className="flex-1 space-y-2 overflow-y-auto p-3">
              {members.map((m) => (
                <div
                  key={m.uid}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/12 bg-black/34 px-3 py-2"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <UserAvatar src={m.avatarData} name={m.displayName} size="sm" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-semibold text-white">
                          {m.displayName}
                        </span>
                        {m.role === 'host' && (
                          <Crown className="h-3 w-3 shrink-0 text-[var(--sv-accent)]" />
                        )}
                        {m.role === 'cohost' && (
                          <Shield className="h-3 w-3 shrink-0 text-sky-400" />
                        )}
                        {room.readyCheckActive && m.readyForCheck && (
                          <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-400" />
                        )}
                      </div>
                      <div className="font-mono text-[10px] text-zinc-400 capitalize">
                        {m.state === 'buffering' ? 'watching' : m.state}
                        {room.playbackKind === 'video'
                          ? ` · ${formatPartyTimestamp(m.currentTime)}`
                          : ''}
                      </div>
                    </div>
                  </div>

                  {canModerate && m.uid !== profile.uid && m.role !== 'host' && (
                    <div className="flex shrink-0 items-center gap-1">
                      {isHost && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              void toggleRoomCoHost(room.id, m.uid, room.coHostUids)
                                .then(() =>
                                  showNotice(
                                    'ok',
                                    m.role === 'cohost'
                                      ? `Removed co-host from ${m.displayName}.`
                                      : `${m.displayName} is now a co-host!`,
                                  ),
                                )
                                .catch(() => showNotice('err', 'Could not update co-host role.'))
                            }
                            title={m.role === 'cohost' ? 'Remove co-host' : 'Make co-host'}
                            className="rounded-lg border border-white/15 p-1.5 text-zinc-400 hover:border-white/40 hover:text-white"
                          >
                            <Shield className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void transferRoomHost(
                                room.id,
                                {
                                  uid: m.uid,
                                  username: m.username,
                                  displayName: m.displayName,
                                },
                                room.coHostUids,
                              )
                                .then(() => showNotice('ok', `Transferred host to ${m.displayName}.`))
                                .catch(() => showNotice('err', 'Could not transfer host crown.'))
                            }
                            title="Transfer host crown"
                            className="rounded-lg border border-white/15 p-1.5 text-zinc-400 hover:border-white/40 hover:text-white"
                          >
                            <Crown className="h-3 w-3" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          void kickRoomMember(room.id, m.uid)
                            .then(() => showNotice('ok', `Removed ${m.displayName} from room.`))
                            .catch(() => showNotice('err', 'Could not remove that member.'))
                        }
                        title="Remove from room"
                        className="rounded-lg border border-white/15 p-1.5 text-zinc-400 hover:border-red-500/40 hover:text-red-400"
                      >
                        <UserMinus className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>
              ))}

              {/* Quick Invite & Share Controls */}
              <div className="space-y-2 pt-2">
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleCopyCode()}
                    className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-white/18 bg-black/35 px-2.5 text-[11px] font-semibold text-white transition hover:border-white/40"
                  >
                    {copiedCode ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5 text-zinc-300" />
                    )}
                    <span className="font-mono tracking-wider">{copiedCode ? 'Copied' : room.id}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyShareLink()}
                    className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-white/18 bg-black/35 px-2.5 text-[11px] font-semibold text-white transition hover:border-white/40"
                  >
                    {sharedLinkCopied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Share2 className="h-3.5 w-3.5 text-[var(--sv-accent)]" />
                    )}
                    <span>{sharedLinkCopied ? 'Link Copied' : 'Share Link'}</span>
                  </button>
                </div>

                {canModerate ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setShowInvitePicker((v) => !v)}
                      className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/25 py-2 text-xs font-semibold text-white transition hover:border-white/50 hover:bg-white/10"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      <span>{showInvitePicker ? 'Hide Friend Invites' : 'Invite Friends'}</span>
                    </button>
                    {showInvitePicker && (
                      <div className="space-y-2 rounded-2xl border border-white/12 bg-black/30 p-2.5">
                        {acceptedFriendships.length > 4 && (
                          <input
                            type="text"
                            value={inviteFriendSearch}
                            onChange={(e) => setInviteFriendSearch(e.target.value)}
                            placeholder="Search friends…"
                            className="w-full rounded-xl border border-white/18 bg-black/45 px-3 py-1.5 text-xs text-white placeholder:text-zinc-400 focus:border-white/45 focus:outline-none"
                          />
                        )}

                        {friendInviteList.some((f) => !f.isInvited) && (
                          <button
                            type="button"
                            disabled={invitingAll}
                            onClick={() => void handleInviteAll()}
                            className="flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-xl bg-white/95 text-[11px] font-bold text-black transition hover:bg-white disabled:opacity-60"
                          >
                            {invitingAll ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <UserPlus className="h-3.5 w-3.5" />
                            )}
                            <span>
                              Invite All (
                              {friendInviteList.filter((f) => !f.isInvited).length}) · 5m
                            </span>
                          </button>
                        )}

                        {friendInviteList.length === 0 ? (
                          <p className="py-2 text-center text-[11px] text-zinc-400">
                            {inviteFriendSearch.trim()
                              ? 'No friends matched your search.'
                              : 'All your friends are already in this party!'}
                          </p>
                        ) : (
                          <div className="space-y-1.5">
                            {friendInviteList.map((fr) => (
                              <div
                                key={fr.uid}
                                className="flex items-center justify-between gap-2 rounded-xl border border-white/12 bg-black/40 px-2.5 py-2"
                              >
                                <div className="flex min-w-0 items-center gap-2">
                                  <UserAvatar name={fr.displayName} size="xs" />
                                  <div className="min-w-0">
                                    <div className="truncate text-xs font-medium text-white">
                                      {fr.displayName}
                                    </div>
                                    <div className="truncate font-mono text-[10px] text-zinc-300/85">
                                      {fr.isInvited
                                        ? `Invited · ${formatInviteRemaining(fr.remainingMs)}`
                                        : `@${fr.username}`}
                                    </div>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  disabled={invitingBusy === fr.uid}
                                  onClick={() => void handleInviteOne(fr.uid, fr.displayName)}
                                  className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition disabled:opacity-60 ${
                                    fr.isInvited
                                      ? 'border border-white/20 bg-white/10 text-zinc-200 hover:border-white/45 hover:text-white'
                                      : 'bg-white/95 text-black hover:bg-white'
                                  }`}
                                >
                                  {invitingBusy === fr.uid
                                    ? '…'
                                    : fr.isInvited
                                      ? 'Resend'
                                      : 'Invite'}
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <p className="rounded-xl border border-white/10 bg-black/25 px-3 py-2 text-center text-[11px] text-zinc-400">
                    Share the code or link above with friends to join.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {sideTab === 'queue' && (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {/* Single Up Next Slot (1 max) — host & co-hosts set or launch, everyone can suggest */}
            <div className="shrink-0 border-b border-white/10 bg-black/40 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold tracking-wider text-zinc-300 uppercase">
                  <ListVideo className="h-3 w-3 text-[var(--sv-accent)]" />
                  <span>Up Next</span>
                </span>
                <span className="rounded-full border border-white/15 bg-black/40 px-2 py-0.5 font-mono text-[10px] text-zinc-300 tabular-nums">
                  {upNext ? '1/1 ready' : 'Empty · 1 slot'}
                </span>
              </div>

              {upNext ? (
                <div className="flex items-center gap-2.5 rounded-xl border border-white/18 bg-black/45 p-2">
                  <div className="h-12 w-9 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-zinc-900">
                    {upNext.posterUrl ? (
                      <img
                        src={upNext.posterUrl}
                        alt={upNext.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-zinc-500">
                        <Film className="h-4 w-4" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-white">{upNext.title}</div>
                    <div className="font-mono text-[10px] text-zinc-300/80">
                      queued by @{upNext.addedBy}
                    </div>
                  </div>
                  {canModerate && (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={pickingItemUrl === upNext.id}
                        onClick={() => {
                          setPickingItemUrl(upNext.id);
                          void playQueueItemInRoom(room.id, upNext, room.syncVersion)
                            .then(async () => {
                              await sendRoomSystemMessage(
                                room.id,
                                profile,
                                `${profile.displayName} switched to "${upNext.title}"`,
                              ).catch(() => {});
                              showNotice('ok', `Now playing: ${upNext.title}`);
                            })
                            .catch(() => showNotice('err', 'Could not switch to Up Next.'))
                            .finally(() => setPickingItemUrl(null));
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-white/95 px-2.5 py-1.5 text-[11px] font-bold text-black transition hover:bg-white active:scale-95 disabled:opacity-60"
                      >
                        {pickingItemUrl === upNext.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Play className="h-3 w-3 fill-current" />
                        )}
                        <span>Play Next</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void clearQueueInRoom(room.id)
                            .then(() => showNotice('ok', 'Cleared Up Next.'))
                            .catch(() => showNotice('err', 'Could not clear Up Next.'))
                        }
                        aria-label="Clear Up Next"
                        title="Clear Up Next"
                        className="rounded-lg border border-white/20 p-1.5 text-zinc-300 transition hover:border-red-400/50 hover:text-red-400"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <p className="rounded-xl border border-dashed border-white/15 bg-black/25 px-3 py-2 text-[11px] text-zinc-300/85">
                  {canModerate
                    ? 'Tap a movie below to suggest it in chat or set it Up Next.'
                    : 'Tap a movie below to suggest it in chat. Host picks Up Next.'}
                </p>
              )}
            </div>

            {/* Direct Movie & Series Directory */}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">
              {seriesPicker ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setSeriesPicker(null)}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-black/40 px-2.5 py-1 text-[11px] font-semibold text-white hover:border-white/45"
                    >
                      <ArrowLeft className="h-3 w-3" />
                      <span>All Titles</span>
                    </button>
                    <span className="font-mono text-[10px] text-zinc-300">Pick 1 episode</span>
                  </div>

                  <div className="flex items-center gap-2.5 rounded-xl border border-white/12 bg-black/35 p-2">
                    {seriesPicker.posterUrl ? (
                      <img
                        src={seriesPicker.posterUrl}
                        alt={seriesPicker.title}
                        className="h-12 w-9 shrink-0 rounded-lg object-cover"
                      />
                    ) : (
                      <div className="flex h-12 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-900 text-zinc-500">
                        <Film className="h-4 w-4" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="line-clamp-2 text-xs font-bold text-white">
                        {seriesPicker.title}
                      </div>
                    </div>
                  </div>

                  {seriesPicker.seasons.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {seriesPicker.seasons.map((season) => {
                        const active = season.url === seriesPicker.selectedSeasonUrl;
                        return (
                          <button
                            key={season.url}
                            type="button"
                            onClick={() => void handleSelectSeriesSeason(season)}
                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                              active
                                ? 'border-white bg-white text-black'
                                : 'border-white/15 bg-black/40 text-zinc-200 hover:border-white/40'
                            }`}
                          >
                            {season.label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {seriesPicker.loadingEpisodes ? (
                    <div className="flex items-center justify-center py-8 text-xs text-zinc-300">
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      <span>Loading episodes…</span>
                    </div>
                  ) : seriesPicker.episodes.length === 0 ? (
                    <p className="py-6 text-center text-xs text-zinc-400">
                      No episodes found for this season.
                    </p>
                  ) : (
                    <div className="grid grid-cols-3 gap-1.5">
                      {seriesPicker.episodes.map((ep) => {
                        const busy = pickingItemUrl === ep.url;
                        return (
                          <button
                            key={ep.url}
                            type="button"
                            disabled={Boolean(pickingItemUrl)}
                            onClick={() => void handleSelectSeriesEpisode(ep)}
                            className="flex items-center justify-center gap-1 rounded-xl border border-white/15 bg-black/40 px-2 py-2 font-mono text-[11px] font-semibold text-white transition hover:border-white/50 hover:bg-white/15 disabled:opacity-60"
                          >
                            {busy ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <span>EP {ep.number}</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {/* Server + Category Filters */}
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="inline-flex rounded-xl border border-white/15 bg-black/40 p-0.5">
                      {(
                        [
                          { id: 'horizon', label: 'Horizon' },
                          { id: 'sodium', label: 'Sodium' },
                        ] as const
                      ).map((srv) => (
                        <button
                          key={srv.id}
                          type="button"
                          onClick={() => {
                            setQueueSource(srv.id);
                            bumpDrawerCooldown();
                          }}
                          className={`rounded-lg px-2.5 py-1 text-[10px] font-bold transition ${
                            queueSource === srv.id
                              ? 'bg-white text-black'
                              : 'text-zinc-300 hover:text-white'
                          }`}
                        >
                          {srv.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {(
                        [
                          { id: 'all', label: 'Featured' },
                          { id: 'latest', label: 'Latest' },
                          { id: 'movie', label: 'Movies' },
                          { id: 'series', label: 'Series' },
                        ] as const
                      ).map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => {
                            setQueueCategory(cat.id);
                            bumpDrawerCooldown();
                          }}
                          className={`rounded-lg border px-2 py-1 text-[10px] font-semibold transition ${
                            queueCategory === cat.id
                              ? 'border-white/70 bg-white/20 text-white'
                              : 'border-white/12 bg-black/35 text-zinc-300 hover:border-white/35 hover:text-white'
                          }`}
                        >
                          {cat.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Directory Search */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      setQueueSearchQuery(queueSearchInput.trim());
                      bumpDrawerCooldown();
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <div className="relative min-w-0 flex-1">
                      <input
                        type="text"
                        value={queueSearchInput}
                        onChange={(e) => {
                          setQueueSearchInput(e.target.value);
                          bumpDrawerCooldown();
                        }}
                        placeholder="Search movies or shows…"
                        className="w-full rounded-xl border border-white/20 bg-black/40 py-1.5 pr-7 pl-3 text-xs text-white placeholder:text-zinc-400 focus:border-white/50 focus:outline-none"
                      />
                      {(queueSearchInput || queueSearchQuery) && (
                        <button
                          type="button"
                          onClick={() => {
                            setQueueSearchInput('');
                            setQueueSearchQuery('');
                          }}
                          aria-label="Clear search"
                          className="absolute top-1/2 right-2 -translate-y-1/2 text-zinc-400 hover:text-white"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <button
                      type="submit"
                      aria-label="Search directory"
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/90 text-black transition hover:bg-white"
                    >
                      <Search className="h-3.5 w-3.5" />
                    </button>
                  </form>

                  {/* Catalog Grid */}
                  {queueCatalogLoading && queueCatalog.length === 0 ? (
                    <div className="flex items-center justify-center py-10 text-xs text-zinc-300">
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      <span>Loading movies…</span>
                    </div>
                  ) : queueCatalogError ? (
                    <div className="rounded-xl border border-rose-400/35 bg-rose-500/15 p-4 text-center text-xs text-rose-100">
                      <p>{queueCatalogError}</p>
                      <button
                        type="button"
                        onClick={() =>
                          void loadQueueDirectory(queueSource, queueCategory, queueSearchQuery, true)
                        }
                        className="mt-2 rounded-lg bg-white/90 px-3 py-1 text-[11px] font-semibold text-black"
                      >
                        Retry
                      </button>
                    </div>
                  ) : queueCatalog.length === 0 ? (
                    <div className="py-10 text-center text-xs text-zinc-400">
                      No titles matched. Try another category or server.
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      {queueCatalog.map((item) => {
                        const isPicking = pickingItemUrl === item.pageUrl;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            disabled={Boolean(pickingItemUrl)}
                            onClick={() => {
                              bumpDrawerCooldown();
                              void handleSelectDirectoryItem(item);
                            }}
                            className="group relative overflow-hidden rounded-xl border border-white/12 bg-black/45 text-left transition hover:border-white/45 active:scale-[0.98] disabled:opacity-70"
                          >
                            <div className="relative aspect-[2/3] w-full overflow-hidden bg-zinc-900">
                              {item.posterUrl ? (
                                <img
                                  src={item.posterUrl}
                                  alt={item.title}
                                  loading="lazy"
                                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center text-zinc-600">
                                  <Film className="h-6 w-6" />
                                </div>
                              )}
                              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/90 via-black/40 to-transparent" />
                              {(item.qualityBadge || item.seasonBadge || item.year) && (
                                <span className="absolute top-1.5 left-1.5 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[9px] font-bold text-white uppercase">
                                  {item.qualityBadge || item.seasonBadge || item.year}
                                </span>
                              )}
                              {isPicking && (
                                <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/70 text-[10px] font-semibold text-white">
                                  <Loader2 className="h-5 w-5 animate-spin text-[var(--sv-accent)]" />
                                  <span>Loading…</span>
                                </div>
                              )}
                            </div>
                            <div className="p-2">
                              <div className="line-clamp-2 text-[11px] leading-tight font-semibold text-white">
                                {item.title}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Compact Anchored Selection Bar (Suggest vs Up Next) */}
            {pickedQueueCandidate && (
              <div className="sv-sheet-up shrink-0 border-t border-white/20 bg-black/82 p-3 backdrop-blur-md">
                <div className="mb-2.5 flex items-center gap-2.5">
                  <div className="h-12 w-9 shrink-0 overflow-hidden rounded-lg border border-white/15 bg-zinc-900">
                    {pickedQueueCandidate.posterUrl ? (
                      <img
                        src={pickedQueueCandidate.posterUrl}
                        alt={pickedQueueCandidate.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-zinc-500">
                        <Film className="h-4 w-4" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="line-clamp-2 text-xs font-semibold text-white">
                      {pickedQueueCandidate.title}
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] text-zinc-400 uppercase">
                      {pickedQueueCandidate.source}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPickedQueueCandidate(null)}
                    aria-label="Cancel selection"
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className={canModerate ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-1'}>
                  <button
                    type="button"
                    disabled={suggestingBusy}
                    onClick={() => void handleSuggestCandidate(pickedQueueCandidate)}
                    className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition active:scale-[0.98] disabled:opacity-60 ${
                      canModerate
                        ? 'border border-white/25 bg-white/12 text-white hover:bg-white/20'
                        : 'bg-white/95 font-bold text-black hover:bg-white'
                    }`}
                  >
                    <ThumbsUp className={`h-3.5 w-3.5 ${canModerate ? 'text-[var(--sv-accent)]' : ''}`} />
                    <span>{canModerate ? 'Suggest' : 'Suggest to Party'}</span>
                  </button>
                  {canModerate && (
                    <button
                      type="button"
                      disabled={suggestingBusy}
                      onClick={() => void handleSetCandidateUpNext(pickedQueueCandidate)}
                      className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-white/95 px-3 text-xs font-bold text-black transition hover:bg-white active:scale-[0.98] disabled:opacity-60"
                    >
                      <ListVideo className="h-3.5 w-3.5" />
                      <span>Up Next</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Optional Custom Stream URL Toggle */}
            <div className="shrink-0 border-t border-white/10 bg-black/45 p-2.5">
              <button
                type="button"
                onClick={() => {
                  setCustomLinkOpen((v) => !v);
                  bumpDrawerCooldown();
                }}
                className="flex w-full items-center justify-center gap-1.5 py-1 text-[11px] font-semibold text-zinc-300 transition hover:text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{customLinkOpen ? 'Hide custom stream link' : 'Or paste stream link'}</span>
              </button>
              {customLinkOpen && (
                <form
                  onSubmit={(e) => void handleAddQueue(e, canModerate ? 'queue' : 'suggest')}
                  className="mt-2 space-y-1.5"
                >
                  <input
                    type="text"
                    value={queueTitle}
                    onChange={(e) => setQueueTitle(e.target.value)}
                    placeholder="Movie or episode title"
                    className="w-full rounded-xl border border-white/20 bg-black/45 px-3 py-1.5 text-xs text-white placeholder:text-zinc-400 focus:border-white/50 focus:outline-none"
                  />
                  <input
                    type="url"
                    value={queueUrl}
                    onChange={(e) => setQueueUrl(e.target.value)}
                    placeholder="Direct video or embed URL"
                    className="w-full rounded-xl border border-white/20 bg-black/45 px-3 py-1.5 font-mono text-[11px] text-white placeholder:text-zinc-400 focus:border-white/50 focus:outline-none"
                  />
                  <div className={canModerate ? 'grid grid-cols-2 gap-1.5' : 'grid grid-cols-1'}>
                    <button
                      type={canModerate ? 'button' : 'submit'}
                      disabled={addingQueue}
                      onClick={canModerate ? (e) => void handleAddQueue(e, 'suggest') : undefined}
                      className={`inline-flex min-h-[34px] items-center justify-center gap-1 rounded-xl px-2.5 text-[11px] font-semibold transition disabled:opacity-60 ${
                        canModerate
                          ? 'border border-white/25 bg-white/10 text-white hover:bg-white/20'
                          : 'bg-white/95 font-bold text-black hover:bg-white'
                      }`}
                    >
                      <ThumbsUp className={`h-3 w-3 ${canModerate ? 'text-[var(--sv-accent)]' : ''}`} />
                      <span>{canModerate ? 'Suggest' : 'Suggest to Party'}</span>
                    </button>
                    {canModerate && (
                      <button
                        type="submit"
                        disabled={addingQueue}
                        className="inline-flex min-h-[34px] items-center justify-center gap-1 rounded-xl bg-white/95 px-2.5 text-[11px] font-bold text-black transition hover:bg-white disabled:opacity-60"
                      >
                        {addingQueue ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <>
                            <ListVideo className="h-3 w-3" />
                            <span>Up Next</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </form>
              )}
            </div>
          </div>
        )}
      </aside>

      {/* Hold-to-Delete / Message Action Sheet */}
      {holdMenuMsg && (
        <div
          className="fixed inset-0 z-[10010] flex items-end justify-center bg-black/65 p-4 sm:items-center"
          onClick={(e) => {
            e.stopPropagation();
            setHoldMenuMsg(null);
          }}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="sv-sheet-up w-full max-w-sm rounded-2xl border border-[var(--sv-border)] bg-[var(--sv-surface)] p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="line-clamp-2 rounded-xl bg-[var(--sv-bg)] px-3 py-2 text-xs text-[var(--sv-muted)]">
              {holdMenuMsg.text}
            </p>
            <div className="mt-3 space-y-2">
              <button
                type="button"
                onClick={() => void handleCopyPartyMsg(holdMenuMsg.text)}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--sv-border)] bg-[var(--sv-bg)] py-2.5 text-xs font-semibold text-[var(--sv-text)] transition hover:border-[var(--sv-accent)]"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Copy Message</span>
              </button>
              {(holdMenuMsg.senderId === profile.uid || canModerate) && (
                <button
                  type="button"
                  onClick={() => void handleDeletePartyMsg(holdMenuMsg)}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-rose-500/15 py-2.5 text-xs font-semibold text-rose-400 transition hover:bg-rose-500 hover:text-white"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete Message</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setHoldMenuMsg(null)}
                className="w-full rounded-xl py-2 text-xs font-medium text-[var(--sv-muted)] hover:text-[var(--sv-text)]"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );

  return (
    <div className="space-y-4">
      {/* Sleek Party Header Bar */}
      <div className="relative overflow-hidden rounded-2xl border border-[var(--sv-border)] bg-[var(--sv-surface)]/95 px-4 py-3">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-12 -right-12 h-32 w-32 rounded-full bg-[var(--sv-accent)]/12 blur-2xl"
        />
        <div className="relative flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={onLeave}
              title="Minimize back to browsing"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--sv-border)] bg-[var(--sv-bg)] text-[var(--sv-text)] transition hover:border-[var(--sv-accent)]"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--sv-accent-soft)] px-2 py-0.5 font-mono text-[10px] font-bold tracking-wider text-[var(--sv-accent)] uppercase">
                  <Sparkles className="h-3 w-3" />
                  <span>Party</span>
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyCode()}
                  title="Copy room code"
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--sv-border)] bg-[var(--sv-bg)] px-2.5 py-0.5 font-mono text-[11px] font-semibold tracking-widest text-[var(--sv-text)] transition hover:border-[var(--sv-accent)]"
                >
                  <span>{room.id}</span>
                  {copiedCode ? (
                    <Check className="h-3 w-3 text-emerald-400" />
                  ) : (
                    <Copy className="h-3 w-3 text-[var(--sv-muted)]" />
                  )}
                </button>
                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--sv-muted)] tabular-nums">
                  <Users className="h-3 w-3" />
                  <span>{members.length}</span>
                </span>
              </div>
              <h1 className="mt-0.5 truncate font-display text-sm font-bold text-[var(--sv-text)] sm:text-base">
                {room.title}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isHost && (
              <button
                type="button"
                onClick={() => {
                  const nextMode = room.controlMode === 'host' ? 'everyone' : 'host';
                  void updateRoomControlSettings(room.id, { controlMode: nextMode })
                    .then(() =>
                      showNotice(
                        'ok',
                        nextMode === 'everyone'
                          ? 'Everyone can now control playback.'
                          : 'Only host & co-hosts can control playback.',
                      ),
                    )
                    .catch(() => showNotice('err', 'Could not update playback control mode.'));
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--sv-border)] bg-[var(--sv-bg)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--sv-text)] transition hover:border-[var(--sv-accent)]"
                title="Toggle who can pause or seek"
              >
                <Crown className="h-3.5 w-3.5 text-[var(--sv-accent)]" />
                <span>{room.controlMode === 'host' ? 'Host Control' : 'Shared Control'}</span>
              </button>
            )}

            {canModerate && (
              <button
                type="button"
                onClick={() => {
                  const next = !room.readyCheckActive;
                  void setRoomReadyCheck(room.id, next)
                    .then(() => {
                      if (next) {
                        void sendRoomSystemMessage(
                          room.id,
                          profile,
                          `${profile.displayName} started a Ready Check!`,
                        );
                        showNotice('ok', 'Ready Check started!');
                      } else {
                        showNotice('ok', 'Ready Check canceled.');
                      }
                    })
                    .catch(() => showNotice('err', 'Could not toggle Ready Check.'));
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition active:scale-[0.97] ${
                  room.readyCheckActive
                    ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-300'
                    : 'border-[var(--sv-border)] bg-[var(--sv-bg)] text-[var(--sv-text)] hover:border-[var(--sv-accent)]'
                }`}
                title="Run a Ready Check before pressing play"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                <span>{room.readyCheckActive ? 'Cancel Check' : 'Ready Check'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setSidebarOpen(true);
                setSideTab('members');
                setShowInvitePicker(true);
                bumpDrawerCooldown();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--sv-border)] bg-[var(--sv-bg)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--sv-text)] transition hover:border-[var(--sv-accent)] active:scale-[0.97]"
            >
              <UserPlus className="h-3.5 w-3.5 text-[var(--sv-accent)]" />
              <span>Invite</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSidebarOpen((v) => !v);
                bumpDrawerCooldown();
              }}
              aria-label={sidebarOpen ? 'Hide chat sidebar' : 'Open chat sidebar'}
              className={`relative inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-semibold transition active:scale-[0.97] ${
                !sidebarOpen && unreadChatCount > 0
                  ? 'sv-unread-ping border-rose-400 bg-rose-500 text-white hover:bg-rose-400'
                  : sidebarOpen
                    ? 'border-white/25 bg-black text-white'
                    : 'border-[var(--sv-border)] bg-[var(--sv-bg)] text-[var(--sv-text)] hover:border-[var(--sv-accent)]'
              }`}
            >
              {sidebarOpen ? (
                <PanelRightClose className="h-3.5 w-3.5" />
              ) : (
                <PanelRightOpen className="h-3.5 w-3.5" />
              )}
              <span>{sidebarOpen ? 'Hide Chat' : 'Chat'}</span>
              {unreadChatCount > 0 && !sidebarOpen && (
                <span className="inline-flex min-w-[16px] items-center justify-center rounded-full bg-white px-1 font-mono text-[10px] leading-4 font-bold text-rose-600 tabular-nums">
                  {unreadChatCount > 99 ? '99+' : unreadChatCount}
                </span>
              )}
            </button>

            {isHost ? (
              <button
                type="button"
                onClick={() => void handleEndParty()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-[11px] font-semibold text-red-300 transition hover:bg-red-500/20"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>End</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleLeaveParty()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--sv-border)] bg-[var(--sv-bg)] px-3 py-1.5 text-[11px] font-medium text-[var(--sv-muted)] transition hover:border-red-500/40 hover:text-red-300"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Leave</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Full-Width Theater Stage + Black Swipeable Overlay Drawer */}
      <div className="space-y-3">
        <div className="space-y-3">
          <div className="relative">
            {room.playbackKind === 'video' && activeVideo ? (
              <VideoTheater
                key={`${activeVideo.id}:${activeVideo.url}`}
                video={activeVideo}
                useRelay={useRelay}
                theaterGlow={theaterGlow}
                defaultPlaybackRate={defaultPlaybackRate}
                onToggleRelay={onToggleRelay}
                onRelaySessionBind={onRelaySessionBind}
                onRelaySessionEnd={onRelaySessionEnd}
                onOpenCast={(el) => onOpenCast(activeVideo, el)}
                onVideoElementReady={onVideoElementReady}
                partySync={{
                  isPlaying: room.isPlaying,
                  playbackTime: room.playbackTime,
                  playbackRate: room.playbackRate || 1,
                  syncVersion: room.syncVersion,
                  updatedAtMs: roomAnchorState.updatedAtMs,
                  localReceivedAt: roomAnchorState.localReceivedAt,
                  serverOffsetMs,
                  hasServerTime: roomAnchorState.hasServerTime,
                  canControl: canControlPlayback,
                }}
                partySeekCommand={seekCommand}
                onPartyEvent={handlePartyEvent}
                onOpenPartyChat={openChatDrawer}
                partyUnreadCount={unreadChatCount}
                onPartyBarChatVisibleChange={setPartyBarChatVisible}
                partyBuffering={isGroupBuffering}
              />
            ) : (
              <div className="space-y-2">
                <RustEmbedPlayer
                  src={room.streamUrl}
                  title={room.title}
                  isLive
                  onOpenPartyChat={openChatDrawer}
                  partyUnreadCount={unreadChatCount}
                  onPartyBarChatVisibleChange={setPartyBarChatVisible}
                />
                <div className="rounded-xl border border-[var(--sv-border)] bg-[var(--sv-surface)] px-3.5 py-2 text-[11px] text-[var(--sv-muted)]">
                  Live sports embed: everyone watches the same channel together with live chat,
                  reactions &amp; polls. Third-party sports players block remote play/pause syncing.
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {fullscreenPortalEl ? createPortal(partyOverlays, fullscreenPortalEl) : partyOverlays}
    </div>
  );
}
