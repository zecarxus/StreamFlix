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
  Send,
  Shield,
  Smile,
  Sparkles,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { db } from '../firebase';
import {
  WATCH_PARTY_EMOJIS,
  type ExtractedVideo,
  type FriendshipItem,
  type UserProfile,
  type WatchPartyEmoji,
  type WatchQueueItem,
  type WatchRoom,
  type WatchRoomMember,
  type WatchRoomMessage,
  type WatchRoomReaction,
} from '../types';
import { playCountdownBeep, unlockSoundAudio } from '../utils/funSounds';
import {
  addQueueItemToRoom,
  endWatchRoom,
  formatPartyTimestamp,
  inviteFriendsToRoom,
  isWatchInviteActive,
  joinWatchRoom,
  kickRoomMember,
  leaveWatchRoom,
  makeId,
  playQueueItemInRoom,
  removeQueueItemFromRoom,
  sendRoomChatMessage,
  sendRoomPoll,
  sendRoomReaction,
  sendRoomSystemMessage,
  setRoomReadyCheck,
  toggleMemberReadyForCheck,
  toggleRoomCoHost,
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
  const [sidebarGlassMode, setSidebarGlassMode] = useState<'window' | 'tinted'>('window');
  const [sideTab, setSideTab] = useState<SideTab>('chat');
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [incomingToast, setIncomingToast] = useState<{ sender: string; text: string } | null>(null);
  const [holdMenuMsg, setHoldMenuMsg] = useState<WatchRoomMessage | null>(null);
  const [pressingMsgId, setPressingMsgId] = useState<string | null>(null);
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [localTime, setLocalTime] = useState(0);
  const [seekCommand, setSeekCommand] = useState<{ time: number; nonce: number } | null>(null);
  const [cooldownKey, setCooldownKey] = useState(0);
  const [countdownLabel, setCountdownLabel] = useState<'3' | '2' | '1' | 'GO!' | null>(null);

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
  const [invitingBusy, setInvitingBusy] = useState<string | null>(null);

  // Queue composer
  const [queueTitle, setQueueTitle] = useState('');
  const [queueUrl, setQueueUrl] = useState('');
  const [panelNotice, setPanelNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [sendingPoll, setSendingPoll] = useState(false);
  const [addingQueue, setAddingQueue] = useState(false);
  const [countdownBusy, setCountdownBusy] = useState(false);
  const [sidebarHovered, setSidebarHovered] = useState(false);
  const [sidebarFocused, setSidebarFocused] = useState(false);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const seenReactionsRef = useRef<Set<string>>(new Set());
  const reactionInitRef = useRef(false);
  const seenMsgIdsRef = useRef<Set<string>>(new Set());
  const msgInitRef = useRef(false);
  const sidebarOpenRef = useRef(sidebarOpen);
  const sideTabRef = useRef(sideTab);
  const showReactionsRef = useRef(showReactions);
  const toastTimerRef = useRef<number | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const holdStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const autoHideTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const edgeSwipeStartXRef = useRef<number | null>(null);
  const drawerSwipeStartXRef = useRef<number | null>(null);
  const lastStatusWriteRef = useRef(0);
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

  const AUTO_HIDE_COOLDOWN_MS = 9000;

  useEffect(() => {
    localTimeRef.current = localTime;
  }, [localTime]);

  useEffect(() => {
    showReactionsRef.current = showReactions;
  }, [showReactions]);

  useEffect(() => {
    roomRef.current = room;
    isHostRef.current = Boolean(room && room.hostId === profile.uid);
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
      if (holdTimerRef.current !== null) window.clearTimeout(holdTimerRef.current);
      if (autoHideTimerRef.current !== null) window.clearTimeout(autoHideTimerRef.current);
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
      countdownTimersRef.current.forEach((id) => window.clearTimeout(id));
      countdownTimersRef.current = [];
      onNowWatchingChange?.(null);
    };
  }, [onNowWatchingChange]);

  // Keep the fullscreen Watch Party sidebar tightly synced to visualViewport so it
  // never hangs at the old keyboard height after closing the mobile keyboard.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const syncViewport = () => {
      const top = Math.max(0, Math.round(vv.offsetTop));
      const height = Math.max(180, Math.round(vv.height));
      if (height >= window.innerHeight - 4 && top === 0) {
        setDrawerViewportStyle(null);
      } else {
        setDrawerViewportStyle({ top, height });
      }
    };
    syncViewport();
    vv.addEventListener('resize', syncViewport);
    vv.addEventListener('scroll', syncViewport);
    return () => {
      vv.removeEventListener('resize', syncViewport);
      vv.removeEventListener('scroll', syncViewport);
    };
  }, []);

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
        const data = snap.data() as WatchRoom;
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

  // Register membership once room loads
  useEffect(() => {
    if (!activeRoomId || !room || room.status === 'ended' || joinedRef.current === activeRoomId) return;
    joinedRef.current = activeRoomId;
    const role: WatchRoomMember['role'] =
      room.hostId === profile.uid
        ? 'host'
        : room.coHostUids.includes(profile.uid)
          ? 'cohost'
          : 'guest';
    void joinWatchRoom(activeRoomId, profile, role).catch(() => {
      showNotice('err', 'Could not join party member list. Please try rejoining.');
    });
  }, [activeRoomId, room, profile, showNotice]);

  // Subscribe to members (keyed strictly by roomId so playback updates never tear down listener)
  useEffect(() => {
    if (!activeRoomId) return;
    const unsub = onSnapshot(
      query(collection(db, 'watchRooms', activeRoomId, 'members'), limit(60)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as WatchRoomMember);
        list.sort((a, b) => {
          const rank = (r: WatchRoomMember['role']) => (r === 'host' ? 0 : r === 'cohost' ? 1 : 2);
          return rank(a.role) - rank(b.role) || a.displayName.localeCompare(b.displayName);
        });
        setMembers(list);
      },
      () => {
        showNotice('err', 'Could not load crew list right now.');
      },
    );
    return unsub;
  }, [activeRoomId, showNotice]);

  // Subscribe to group chat / polls / timestamp pins
  useEffect(() => {
    if (!activeRoomId) return;
    msgInitRef.current = false;
    seenMsgIdsRef.current.clear();
    const unsub = onSnapshot(
      query(
        collection(db, 'watchRooms', activeRoomId, 'messages'),
        where('roomId', '==', activeRoomId),
        limit(120),
      ),
      (snap) => {
        const list: WatchRoomMessage[] = snap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          const ts = data.createdAt as { toMillis?: () => number } | undefined;
          return {
            id: String(data.id || d.id),
            roomId: String(data.roomId || activeRoomId),
            senderId: String(data.senderId || ''),
            senderUsername: String(data.senderUsername || ''),
            senderDisplayName: String(data.senderDisplayName || data.senderUsername || 'User'),
            kind:
              data.kind === 'timestamp' || data.kind === 'poll' || data.kind === 'system'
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
            createdAtMs: ts?.toMillis ? ts.toMillis() : Date.now(),
          };
        });
        list.sort((a, b) => a.createdAtMs - b.createdAtMs);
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
              text: newest.kind === 'poll' ? `Poll: ${newest.text}` : newest.text,
            });
            if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
            toastTimerRef.current = window.setTimeout(() => setIncomingToast(null), 3600);
          }
        }
        setMessages(list);
        if (sidebarOpenRef.current && sideTabRef.current === 'chat') {
          setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
        }
      },
      () => {
        showNotice('err', 'Chat sync interrupted. Check your connection.');
      },
    );
    return unsub;
  }, [activeRoomId, profile.uid, bumpDrawerCooldown, showNotice]);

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

  const driftSec = room && room.playbackKind === 'video' ? Math.abs(localTime - room.playbackTime) : 0;
  const showJumpToHost = Boolean(
    room && room.playbackKind === 'video' && !isHost && driftSec > 4,
  );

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
    (evt: { isPlaying: boolean; currentTime: number; state: WatchRoomMember['state']; force?: boolean }) => {
      if (!room) return;
      setLocalTime(evt.currentTime);

      const now = Date.now();
      if (evt.force || now - lastStatusWriteRef.current > 4000) {
        lastStatusWriteRef.current = now;
        void updateMemberStatus(room.id, profile.uid, evt.state, evt.currentTime).catch(() => {});
      }

      if (evt.force && canControlPlayback && room.playbackKind === 'video') {
        void updateRoomPlayback(room.id, {
          isPlaying: evt.isPlaying,
          playbackTime: evt.currentTime,
          playbackRate: defaultPlaybackRate,
          syncVersion: room.syncVersion + 1,
        }).catch(() => {});
      }
    },
    [room, profile.uid, canControlPlayback, defaultPlaybackRate],
  );

  const handleSendChat = async (e: FormEvent) => {
    e.preventDefault();
    if (!room || !chatInput.trim() || sendingChat) return;
    setSendingChat(true);
    try {
      await sendRoomChatMessage(room.id, profile, chatInput);
      setChatInput('');
      bumpDrawerCooldown();
    } catch {
      showNotice('err', 'Message failed to send. Check your connection.');
    } finally {
      setSendingChat(false);
    }
  };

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

  const handleAddQueue = async (e: FormEvent) => {
    e.preventDefault();
    if (!room || addingQueue) return;
    if (!canModerate) {
      showNotice('err', 'Only the host and co-hosts can update the queue.');
      return;
    }
    const cleanTitle = queueTitle.trim();
    const url = queueUrl.trim();
    if (!cleanTitle || !url) {
      showNotice('err', 'Enter both a title and a stream/embed URL.');
      return;
    }
    if (!/^https?:\/\//i.test(url)) {
      showNotice('err', 'URL must start with https:// or http://');
      return;
    }
    const isEmbed = !/\.(m3u8|mp4|webm)(\?|$)/i.test(url);
    const fmt: WatchQueueItem['format'] = url.includes('.mp4')
      ? 'mp4'
      : url.includes('.webm')
        ? 'webm'
        : isEmbed
          ? 'embed'
          : 'hls';
    const item: WatchQueueItem = {
      id: makeId('q'),
      title: cleanTitle.slice(0, 120),
      streamUrl: url.slice(0, 1500),
      source: 'extractor',
      playbackKind: isEmbed ? 'embed' : 'video',
      format: fmt,
      addedBy: profile.username,
    };
    setAddingQueue(true);
    try {
      await addQueueItemToRoom(room.id, room.queue, item);
      setQueueTitle('');
      setQueueUrl('');
      showNotice('ok', 'Added to Up Next queue.');
    } catch {
      showNotice('err', 'Could not add item to the queue.');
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

  const invitableFriends = useMemo(() => {
    if (!room) return [];
    const nowMs = Date.now();
    const memberSet = new Set([room.hostId, ...members.map((m) => m.uid)]);
    return acceptedFriendships
      .map((f) =>
        f.userA === profile.uid
          ? { uid: f.userB, username: f.userBUsername, displayName: f.userBDisplayName }
          : { uid: f.userA, username: f.userAUsername, displayName: f.userADisplayName },
      )
      .filter((fr) => !memberSet.has(fr.uid) && !isWatchInviteActive(room, fr.uid, nowMs));
  }, [acceptedFriendships, profile.uid, room, members]);

  const handleInviteOne = async (uid: string, name: string) => {
    if (!room) return;
    setInvitingBusy(uid);
    try {
      await inviteFriendsToRoom(room.id, room.invitedUids, [uid], room.inviteExpiresMap);
      await sendRoomSystemMessage(room.id, profile, `Invited ${name} to the party`);
      showNotice('ok', `Invited ${name}! (Valid 30s)`);
    } catch {
      showNotice('err', `Only host & co-hosts can invite new friends.`);
    } finally {
      setInvitingBusy(null);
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
                  syncVersion: room.syncVersion,
                  canControl: canControlPlayback,
                }}
                partySeekCommand={seekCommand}
                onPartyEvent={handlePartyEvent}
                onOpenPartyChat={() => {
                  setSidebarOpen(true);
                  setSideTab('chat');
                  setUnreadChatCount(0);
                  setIncomingToast(null);
                  bumpDrawerCooldown();
                }}
                partyUnreadCount={unreadChatCount}
              />
            ) : (
              <div className="space-y-2">
                <RustEmbedPlayer
                  src={room.streamUrl}
                  title={room.title}
                  isLive
                  onOpenPartyChat={() => {
                    setSidebarOpen(true);
                    setSideTab('chat');
                    setUnreadChatCount(0);
                    setIncomingToast(null);
                    bumpDrawerCooldown();
                  }}
                  partyUnreadCount={unreadChatCount}
                />
                <div className="rounded-xl border border-[var(--sv-border)] bg-[var(--sv-surface)] px-3.5 py-2 text-[11px] text-[var(--sv-muted)]">
                  Live sports embed: everyone watches the same channel together with live chat,
                  reactions &amp; polls. Third-party sports players block remote play/pause syncing.
                </div>
              </div>
            )}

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

            {/* Incoming Message Toast (shown when chat sidebar is closed or on another tab) */}
            {incomingToast && (!sidebarOpen || sideTab !== 'chat') && (
              <button
                type="button"
                onClick={() => {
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

            {/* Chat access now lives in the tap-to-reveal player controls bar, party header, and invisible right-edge swipe zone */}

            {/* Jump to Host Catch-up Pill */}
            {showJumpToHost && (
              <button
                type="button"
                onClick={() =>
                  setSeekCommand({
                    time: hostMember?.currentTime ?? room.playbackTime,
                    nonce: Date.now(),
                  })
                }
                className="fixed top-16 left-4 z-[10000] inline-flex items-center gap-1.5 rounded-full border border-[var(--sv-accent)] bg-black/80 px-3 py-1.5 text-xs font-semibold text-white shadow-lg transition hover:scale-105"
              >
                <Crown className="h-3.5 w-3.5 text-[var(--sv-accent)]" />
                <span>
                  Jump to Host ({formatPartyTimestamp(hostMember?.currentTime ?? room.playbackTime)})
                </span>
              </button>
            )}

            {/* Ready Check Interactive Banner */}
            {room.readyCheckActive && (
              <div className="sv-sheet-up fixed inset-x-3 bottom-20 z-[10000] flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-400/50 bg-black/85 px-4 py-2.5 text-white shadow-2xl sm:inset-x-auto sm:left-1/2 sm:min-w-[340px] sm:-translate-x-1/2">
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
          </div>
        </div>
      </div>

      {/* Invisible Right-Edge Swipe Zone (swipe left from edge to reveal Transparent Chat Window without floating UI over movie) */}
      {!sidebarOpen && (
        <div
          aria-hidden="true"
          className="fixed inset-y-20 right-0 z-[10001] w-5 touch-pan-y"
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
        aria-label="Watch party sidebar"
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
          drawerSwipeStartXRef.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchMove={(e) => {
          const startX = drawerSwipeStartXRef.current;
          if (startX === null) return;
          const dx = (e.touches[0]?.clientX ?? startX) - startX;
          if (dx > 62) {
            drawerSwipeStartXRef.current = null;
            setSidebarOpen(false);
          }
        }}
        onTouchEnd={() => {
          drawerSwipeStartXRef.current = null;
        }}
        style={{
          background:
            sidebarGlassMode === 'window'
              ? 'linear-gradient(to left, rgba(6, 8, 14, 0.62) 0%, rgba(6, 8, 14, 0.34) 60%, rgba(6, 8, 14, 0.04) 100%)'
              : 'linear-gradient(to left, rgba(6, 8, 14, 0.86) 0%, rgba(6, 8, 14, 0.68) 65%, rgba(6, 8, 14, 0.28) 100%)',
          ...(drawerViewportStyle
            ? {
                top: `${drawerViewportStyle.top}px`,
                height: `${drawerViewportStyle.height}px`,
                bottom: 'auto',
              }
            : undefined),
        }}
        className={`fixed inset-y-0 right-0 z-[10002] flex w-[min(360px,88vw)] flex-col border-l border-white/10 text-white shadow-[-16px_0_48px_rgba(0,0,0,0.45)] transition-transform duration-300 ease-out will-change-transform ${
          sidebarOpen ? 'translate-x-0' : 'translate-x-full pointer-events-none'
        }`}
      >
        {/* Subtle auto-hide cooldown progress bar */}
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

        <div className="flex items-center gap-1 border-b border-white/10 bg-gradient-to-b from-black/45 to-transparent p-2">
          <div className="grid flex-1 grid-cols-3 gap-1">
            {(
              [
                { id: 'chat', label: 'Chat', icon: MessageSquare, count: unreadChatCount > 0 && sideTab !== 'chat' ? unreadChatCount : chatNumberById.size, alert: unreadChatCount > 0 && sideTab !== 'chat' },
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
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition active:scale-[0.97] ${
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
              setSidebarGlassMode((m) => (m === 'window' ? 'tinted' : 'window'));
              bumpDrawerCooldown();
            }}
            title={
              sidebarGlassMode === 'window'
                ? 'Switch to darker tint for bright scenes'
                : 'Switch to clear transparent window'
            }
            aria-label="Toggle chat window transparency"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-black/25 text-zinc-200 transition hover:bg-white/15 hover:text-white"
          >
            {sidebarGlassMode === 'window' ? (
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
            <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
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
                          className="py-1 text-center font-mono text-[10px] text-[var(--sv-muted)]"
                        >
                          {msg.text}
                        </div>
                      );
                    }

                    const isMine = msg.senderId === profile.uid;
                    const senderMember = members.find((m) => m.uid === msg.senderId);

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
                          <div className="mb-2 text-xs font-semibold text-white">
                            {msg.text}
                          </div>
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
                                    <span className="font-mono text-[10px] tabular-nums">
                                      {pct}%
                                    </span>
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
                <div ref={chatEndRef} />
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
                className="flex items-center gap-1.5 border-t border-white/10 bg-gradient-to-t from-black/60 via-black/35 to-transparent p-2.5"
              >
                <button
                  type="button"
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
                  onClick={handleInsertSpoiler}
                  title="Insert spoiler tags (||||)"
                  aria-label="Add spoiler blur"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-black/38 text-zinc-200 transition hover:border-white/45 hover:text-white"
                >
                  <EyeOff className="h-3.5 w-3.5" />
                </button>
                <input
                  ref={chatInputRef}
                  type="text"
                  value={chatInput}
                  onChange={(e) => {
                    setChatInput(e.target.value);
                    bumpDrawerCooldown();
                  }}
                  onBlur={() => {
                    // Snap viewport & drawer immediately back to full height after mobile keyboard dismisses
                    window.scrollTo(0, 0);
                    window.setTimeout(() => {
                      window.scrollTo(0, 0);
                      setDrawerViewportStyle(null);
                    }, 90);
                    window.setTimeout(() => {
                      setDrawerViewportStyle(null);
                      window.dispatchEvent(new Event('resize'));
                    }, 260);
                  }}
                  placeholder="Say something…"
                  className="min-w-0 flex-1 rounded-xl border border-white/20 bg-black/38 px-3 py-2 text-xs text-white placeholder:text-zinc-300/70 focus:border-white/50 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sendingChat}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/90 text-black transition hover:bg-white disabled:opacity-60"
                  aria-label="Send message"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            </>
          )}

          {sideTab === 'members' && (
            <div className="flex flex-1 flex-col overflow-hidden">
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
                          {m.state}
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

                {/* Invite Friends Inline Section */}
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setShowInvitePicker((v) => !v)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/25 py-2 text-xs font-semibold text-white transition hover:border-white/50 hover:bg-white/10"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>{showInvitePicker ? 'Hide Invite List' : 'Invite More Friends'}</span>
                  </button>
                  {showInvitePicker && (
                    <div className="mt-2 space-y-1.5">
                      {invitableFriends.length === 0 ? (
                        <p className="text-center text-[11px] text-zinc-400">
                          All your friends are already invited or in this room!
                        </p>
                      ) : (
                        invitableFriends.map((fr) => (
                          <div
                            key={fr.uid}
                            className="flex items-center justify-between gap-2 rounded-xl border border-white/12 bg-black/34 px-3 py-2"
                          >
                            <div className="min-w-0">
                              <div className="truncate text-xs font-medium text-white">
                                {fr.displayName}
                              </div>
                              <div className="font-mono text-[10px] text-zinc-300/85">
                                @{fr.username}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={invitingBusy === fr.uid}
                              onClick={() => void handleInviteOne(fr.uid, fr.displayName)}
                              className="rounded-lg bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-black disabled:opacity-60"
                            >
                              {invitingBusy === fr.uid ? '…' : 'Invite'}
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {sideTab === 'queue' && (
            <div className="flex flex-1 flex-col overflow-hidden">
              <div className="flex-1 space-y-2 overflow-y-auto p-3">
                {room.queue.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center text-center text-xs text-zinc-300/85">
                    <ListVideo className="mb-2 h-7 w-7 opacity-45" />
                    <p>Queue the next movie or stream link below so the party never stops.</p>
                  </div>
                ) : (
                  room.queue.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-white/12 bg-black/34 px-3 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold text-white">
                          {item.title}
                        </div>
                        <div className="font-mono text-[10px] text-zinc-300/85">
                          added by @{item.addedBy}
                        </div>
                      </div>
                      {canModerate && (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              void playQueueItemInRoom(room.id, room.queue, item, room.syncVersion)
                                .then(() => showNotice('ok', `Now playing: ${item.title}`))
                                .catch(() => showNotice('err', 'Could not start that queue item.'))
                            }
                            className="rounded-lg bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-black"
                          >
                            Play
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void removeQueueItemFromRoom(room.id, room.queue, item.id)
                                .then(() => showNotice('ok', 'Removed from queue.'))
                                .catch(() => showNotice('err', 'Could not remove queue item.'))
                            }
                            className="rounded-lg border border-white/20 p-1 text-zinc-300 hover:text-red-400"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              {canModerate ? (
                <form
                  onSubmit={(e) => void handleAddQueue(e)}
                  className="space-y-1.5 border-t border-white/10 bg-gradient-to-t from-black/60 via-black/35 to-transparent p-3"
                >
                  <input
                    type="text"
                    value={queueTitle}
                    onChange={(e) => setQueueTitle(e.target.value)}
                    placeholder="Title (Up Next)"
                    className="w-full rounded-xl border border-white/20 bg-black/38 px-3 py-1.5 text-xs text-white placeholder:text-zinc-300/70 focus:border-white/50 focus:outline-none"
                  />
                  <div className="flex gap-1.5">
                    <input
                      type="url"
                      value={queueUrl}
                      onChange={(e) => setQueueUrl(e.target.value)}
                      placeholder="Direct video or embed URL"
                      className="min-w-0 flex-1 rounded-xl border border-white/20 bg-black/38 px-3 py-1.5 font-mono text-[11px] text-white placeholder:text-zinc-300/70 focus:border-white/50 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={addingQueue}
                      aria-label="Add to queue"
                      className="inline-flex shrink-0 items-center justify-center rounded-xl bg-white/90 px-3 py-1.5 text-xs font-semibold text-black disabled:opacity-60"
                    >
                      {addingQueue ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Plus className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="border-t border-white/10 bg-black/35 px-3 py-2.5 text-center text-[11px] text-zinc-300/85">
                  Only the host and co-hosts can edit the queue.
                </div>
              )}
            </div>
          )}
        </aside>

      {/* Hold-to-Delete / Message Action Sheet */}
      {holdMenuMsg && (
        <div
          className="fixed inset-0 z-[10010] flex items-end justify-center bg-black/65 p-4 sm:items-center"
          onClick={() => setHoldMenuMsg(null)}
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
    </div>
  );
}
