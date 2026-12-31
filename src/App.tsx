import { getRedirectResult, onAuthStateChanged, type User } from 'firebase/auth';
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
  where,
} from 'firebase/firestore';
import {
  ArrowRight,
  ChevronLeft,
  CircleHelp,
  ClipboardPaste,
  Clock,
  Heart,
  History,
  Home,
  Link2,
  Loader2,
  MessageSquare,
  Play,
  Search,
  Settings,
  Trophy,
  Tv,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppUpdateModal } from './components/AppUpdateModal';
import { AuthModal } from './components/AuthModal';
import { BrandLogo } from './components/BrandLogo';
import { BrowseSection } from './components/BrowseSection';
import { CastModal } from './components/CastModal';
import { CreateWatchPartyModal } from './components/CreateWatchPartyModal';
import { FriendsSection } from './components/FriendsSection';
import { HistorySection } from './components/HistorySection';
import { MediaGallery } from './components/MediaGallery';
import { MiniPlayer } from './components/MiniPlayer';
import { NetflixIntro, shouldShowNetflixIntro } from './components/NetflixIntro';
import {
  NotificationBell,
  NotificationToasts,
  getBrowserNotificationPermission,
  requestAppNotificationPermission,
  showBrowserNotification,
  syncAppNotificationPermission,
  type BrowserNotifPermission,
} from './components/NotificationCenter';
import {
  OfflineIndicator,
  PWAInstallButton,
  PWAInstallGuideModal,
} from './components/PWAInstallButton';
import { ProfileSection } from './components/ProfileSection';
import { RelayCodeModal } from './components/RelayCodeModal';
import { ReviewPrankModal } from './components/ReviewPrankModal';
import { SettingsModal } from './components/SettingsModal';
import { SupportModal } from './components/SupportModal';
import { UserAvatar } from './components/UserAvatar';
import { VideoTheater } from './components/VideoTheater';
import { WatchPartyHub } from './components/WatchPartyHub';
import { WatchPartyView } from './components/WatchPartyView';
import { WatchReceiver } from './components/WatchReceiver';
import {
  BLUEPRINT_LIMITS,
  OperationType,
  auth,
  db,
  handleFirestoreError,
  urlToItemId,
} from './firebase';
import type {
  AppSection,
  CatalogItem,
  CatalogResponse,
  CatalogSourceId,
  ExtractedVideo,
  FavoriteLeague,
  FavoritePlayer,
  FavoriteTeam,
  FriendshipItem,
  HistoryEntry,
  InspectResult,
  MatchPredictionEntry,
  MediaFilter,
  NotificationItem,
  PlayerPredictionEntry,
  PredictedGoalEvent,
  ResumeWatchItem,
  ReviewPrankItem,
  SportsMatchItem,
  UserProfile,
  WatchLaterEntry,
  WatchPartySeed,
  WatchRoom,
} from './types';
import {
  APP_THEMES,
  BANNER_ARTWORKS,
  applyThemeToDocument,
  loadSavedSettings,
  saveSettings,
  type AppSettings,
} from './utils/themes';
import {
  ALL_RUST_LEAGUE_IDS,
  DEFAULT_RUST_PREFERENCES,
  doesFavoriteTeamMatch,
  loadRustPreferences,
  saveRustPreferences,
  type RustPreferences,
} from './utils/rustPreferences';
import { safeFetchJson } from './utils/safeFetchJson';
import { tryFetchStaticCatalog } from './utils/staticCatalog';
import {
  addNativeNotificationTapListener,
  hasNativeStreamRelay,
  scheduleNativeNotification,
} from './utils/nativeBridge';
import { checkForAppUpdate, type AppUpdateInfo } from './utils/appUpdate';
import { isRelayOwnerProfile } from './utils/relayCodes';
import {
  WATCH_INVITE_TTL_MS,
  formatInviteRemaining,
  getWatchInviteExpiryMs,
  isValidWatchRoomCode,
  isWatchInviteActive,
  normalizeRoomCode,
} from './utils/watchParty';
import {
  APP_SESSION_ID,
  countCorrectPredictions,
  deleteWatchLaterCloud,
  loadLocalPredictions,
  loadLocalWatchLater,
  loadResumeItems,
  makeSafeDocId,
  removeResumeItem,
  sanitizeGoalScorers,
  sanitizeSquadPredictions,
  saveLocalPredictions,
  saveLocalWatchLater,
  savePredictionCloud,
  saveResumeProgress,
  updateNowWatchingCloud,
  updatePredictionResultCloud,
  upsertWatchLaterCloud,
} from './utils/watchExtras';

const HISTORY_STORAGE_KEY = 'streamvault_link_history_v1';
const FAV_TEAMS_STORAGE_KEY = 'streamvault_favorite_teams_v1';
const FAV_LEAGUES_STORAGE_KEY = 'streamvault_favorite_leagues_v1';
const FAV_PLAYERS_STORAGE_KEY = 'streamvault_favorite_players_v1';
const NOTIFIED_MATCHES_STORAGE_KEY = 'streamvault_notified_matches_v1';
const NOTIFICATIONS_STORAGE_KEY = 'streamvault_notifications_v1';

function loadNotifications(): NotificationItem[] {
  try {
    const raw = window.localStorage.getItem(NOTIFICATIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed
          .filter((n) => n && typeof n.id === 'string' && typeof n.title === 'string')
          .slice(0, 40)
      : [];
  } catch {
    return [];
  }
}

function saveNotifications(items: NotificationItem[]): void {
  try {
    window.localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, JSON.stringify(items.slice(0, 40)));
  } catch {
    // Ignore storage quota errors
  }
}

function loadFavoriteTeams(): FavoriteTeam[] {
  try {
    const raw = window.localStorage.getItem(FAV_TEAMS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((t) => t && typeof t.name === 'string' && t.name.trim())
      : [];
  } catch {
    return [];
  }
}

function saveFavoriteTeams(teams: FavoriteTeam[]): void {
  try {
    window.localStorage.setItem(FAV_TEAMS_STORAGE_KEY, JSON.stringify(teams.slice(0, 30)));
  } catch {
    // Ignore quota errors
  }
}

function loadFavoriteLeagues(): FavoriteLeague[] {
  try {
    const raw = window.localStorage.getItem(FAV_LEAGUES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter(
          (l) => l && typeof l.id === 'string' && l.id.trim() && typeof l.name === 'string' && l.name.trim(),
        )
      : [];
  } catch {
    return [];
  }
}

function saveFavoriteLeagues(leagues: FavoriteLeague[]): void {
  try {
    window.localStorage.setItem(FAV_LEAGUES_STORAGE_KEY, JSON.stringify(leagues.slice(0, 36)));
  } catch {
    // Ignore quota errors
  }
}

function loadFavoritePlayers(): FavoritePlayer[] {
  try {
    const raw = window.localStorage.getItem(FAV_PLAYERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((p) => p && typeof p.name === 'string' && p.name.trim())
      : [];
  } catch {
    return [];
  }
}

function saveFavoritePlayers(players: FavoritePlayer[]): void {
  try {
    window.localStorage.setItem(FAV_PLAYERS_STORAGE_KEY, JSON.stringify(players.slice(0, 30)));
  } catch {
    // Ignore quota errors
  }
}

const VALID_RUST_LEAGUE_ID_SET = new Set(ALL_RUST_LEAGUE_IDS);

function sanitizeFavoriteTeams(raw: unknown): FavoriteTeam[] {
  if (!Array.isArray(raw)) return [];
  const out: FavoriteTeam[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name.trim().slice(0, 80) : '';
    if (!name) continue;
    const entry: FavoriteTeam = { name };
    if (typeof rec.logo === 'string' && rec.logo.trim()) {
      entry.logo = rec.logo.trim().slice(0, 500);
    }
    if (typeof rec.league === 'string' && rec.league.trim()) {
      entry.league = rec.league.trim().slice(0, 80);
    }
    out.push(entry);
    if (out.length >= 30) break;
  }
  return out;
}

function sanitizeFavoriteLeagues(raw: unknown): FavoriteLeague[] {
  if (!Array.isArray(raw)) return [];
  const out: FavoriteLeague[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const id =
      typeof rec.id === 'string' || typeof rec.id === 'number'
        ? String(rec.id).trim().slice(0, 32)
        : '';
    const name = typeof rec.name === 'string' ? rec.name.trim().slice(0, 80) : '';
    if (!id || !name) continue;
    out.push({ id, name });
    if (out.length >= 36) break;
  }
  return out;
}

function sanitizeFavoritePlayers(raw: unknown): FavoritePlayer[] {
  if (!Array.isArray(raw)) return [];
  const out: FavoritePlayer[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name.trim().slice(0, 80) : '';
    if (!name) continue;
    const entry: FavoritePlayer = { name };
    if (typeof rec.id === 'string' && rec.id.trim()) entry.id = rec.id.trim().slice(0, 48);
    if (typeof rec.clubName === 'string' && rec.clubName.trim()) {
      entry.clubName = rec.clubName.trim().slice(0, 80);
    }
    if (typeof rec.clubId === 'string' && rec.clubId.trim()) {
      entry.clubId = rec.clubId.trim().slice(0, 32);
    }
    if (typeof rec.photo === 'string' && rec.photo.trim()) {
      entry.photo = rec.photo.trim().slice(0, 500);
    }
    out.push(entry);
    if (out.length >= 30) break;
  }
  return out;
}

function sanitizeRustPrefsFromCloud(raw: Record<string, unknown>): RustPreferences {
  const timeFormat =
    raw.timeFormat === 'auto' || raw.timeFormat === '12h' || raw.timeFormat === '24h'
      ? raw.timeFormat
      : DEFAULT_RUST_PREFERENCES.timeFormat;
  const timezone =
    typeof raw.timezone === 'string' && raw.timezone.trim() && raw.timezone.trim().length <= 64
      ? raw.timezone.trim()
      : DEFAULT_RUST_PREFERENCES.timezone;
  const cardDensity =
    raw.cardDensity === 'comfortable' || raw.cardDensity === 'compact'
      ? raw.cardDensity
      : DEFAULT_RUST_PREFERENCES.cardDensity;
  const kickoffReminder =
    raw.kickoffReminder === 'off' ||
    raw.kickoffReminder === '0' ||
    raw.kickoffReminder === '15' ||
    raw.kickoffReminder === '30' ||
    raw.kickoffReminder === '45'
      ? raw.kickoffReminder
      : DEFAULT_RUST_PREFERENCES.kickoffReminder;
  const selectedLeagueIds = Array.isArray(raw.selectedLeagueIds)
    ? Array.from(
        new Set(
          raw.selectedLeagueIds
            .map((id) =>
              typeof id === 'string' || typeof id === 'number' ? String(id).trim() : '',
            )
            .filter((id) => id && VALID_RUST_LEAGUE_ID_SET.has(id)),
        ),
      ).slice(0, 50)
    : [...DEFAULT_RUST_PREFERENCES.selectedLeagueIds];
  return {
    timeFormat,
    timezone,
    cardDensity,
    kickoffReminder,
    selectedLeagueIds,
  };
}

function loadNotifiedMatchKeys(): Set<string> {
  try {
    const raw = window.localStorage.getItem(NOTIFIED_MATCHES_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((x) => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

function saveNotifiedMatchKeys(keys: Set<string>): void {
  try {
    window.localStorage.setItem(
      NOTIFIED_MATCHES_STORAGE_KEY,
      JSON.stringify(Array.from(keys).slice(-120)),
    );
  } catch {
    // Ignore quota errors
  }
}

const SAMPLE_LINKS = [
  {
    label: 'HLS Multi-Quality Stream',
    url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
  },
  {
    label: 'Blender Open Movie (MP4)',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
  },
  {
    label: 'Sintel Movie Page',
    url: 'https://archive.org/details/Sintel',
  },
] as const;

function loadHistory(): HistoryEntry[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveHistory(entries: HistoryEntry[]): void {
  try {
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(entries.slice(0, 40)));
  } catch {
    // Ignore storage quota errors
  }
}

export function App() {
  const [watchParams, setWatchParams] = useState<{
    streamUrl: string;
    title: string;
    useRelay: boolean;
    format?: ExtractedVideo['format'];
    ref?: string;
  } | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const watch = params.get('watch');
    if (!watch) return null;
    const fmt = params.get('fmt') as ExtractedVideo['format'] | null;
    const ref = params.get('ref') || undefined;
    return {
      streamUrl: watch,
      title: params.get('title') || 'Ad-Free Stream',
      useRelay: params.get('relay') === '1',
      format: fmt || undefined,
      ref,
    };
  });

  const [section, setSection] = useState<AppSection>('browse');
  const [settings, setSettings] = useState<AppSettings>(() => loadSavedSettings());

  // Auth & profile state
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [needsUsernameSetup, setNeedsUsernameSetup] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authRedirectError, setAuthRedirectError] = useState<string | null>(null);

  // Extractor state
  const [urlInput, setUrlInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<InspectResult | null>(null);
  const [activeVideo, setActiveVideo] = useState<ExtractedVideo | null>(null);
  const [filter, setFilter] = useState<MediaFilter>('all');

  // Watch history & fun feature states
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory());
  const [resumeItems, setResumeItems] = useState<ResumeWatchItem[]>(() => loadResumeItems());
  const [initialResumeTime, setInitialResumeTime] = useState<number>(0);
  const [watchLaterItems, setWatchLaterItems] = useState<WatchLaterEntry[]>(() =>
    loadLocalWatchLater(),
  );
  const [predictions, setPredictions] = useState<Record<string, MatchPredictionEntry>>(() =>
    loadLocalPredictions(),
  );
  const [friendPredictions, setFriendPredictions] = useState<MatchPredictionEntry[]>([]);
  const predictionScoreCheckRef = useRef<{ lastAt: number; idsKey: string }>({
    lastAt: 0,
    idsKey: '',
  });
  const [miniPlayer, setMiniPlayer] = useState<{
    video: ExtractedVideo;
    startTime: number;
    pageUrl?: string;
    title?: string;
    source: CatalogSourceId | 'extractor';
    posterUrl?: string;
  } | null>(null);
  const [activeReviewPrank, setActiveReviewPrank] = useState<ReviewPrankItem | null>(null);
  const lastNowWatchingRef = useRef<{
    title: string;
    source: CatalogSourceId | 'extractor';
    pageUrl: string;
    posterUrl?: string;
    isPlaying: boolean;
  } | null>(null);

  // Modals & Live links state
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [installGuideOpen, setInstallGuideOpen] = useState(false);
  const [castModalOpen, setCastModalOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [asyncBoundaryError, setAsyncBoundaryError] = useState<Error | null>(null);
  const [showIntro, setShowIntro] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    if (new URLSearchParams(window.location.search).get('watch')) return false;
    return shouldShowNetflixIntro();
  });
  const [pendingUpdate, setPendingUpdate] = useState<AppUpdateInfo | null>(null);
  const [relayCodeModalOpen, setRelayCodeModalOpen] = useState(false);
  const [watchPartySeed, setWatchPartySeed] = useState<WatchPartySeed | null>(null);
  const [activeWatchPartyRoomId, setActiveWatchPartyRoomId] = useState<string | null>(null);
  const [initialWatchPartyRoom, setInitialWatchPartyRoom] = useState<WatchRoom | null>(null);
  const [invitedWatchRooms, setInvitedWatchRooms] = useState<WatchRoom[]>([]);
  const [dismissedInviteKeys, setDismissedInviteKeys] = useState<string[]>([]);
  const [inviteNowMs, setInviteNowMs] = useState(() => Date.now());
  const pendingPartyCodeRef = useRef<string | null>(
    typeof window !== 'undefined'
      ? (() => {
          const code = normalizeRoomCode(new URLSearchParams(window.location.search).get('party') || '');
          return isValidWatchRoomCode(code) ? code : null;
        })()
      : null,
  );
  const [relayPass, setRelayPass] = useState<{ active: boolean; boundUrl: string | null }>({
    active: false,
    boundUrl: null,
  });
  const pendingRelayVideoUrlRef = useRef<string | null>(null);
  const relayReleaseTimerRef = useRef<number | null>(null);

  // Check GitHub Releases for app updates quietly after the opening intro finishes
  useEffect(() => {
    if (watchParams || showIntro || !settings.showUpdates) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void checkForAppUpdate().then((info) => {
        if (active && info?.hasUpdate) {
          setPendingUpdate(info);
        }
      });
    }, 900);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [watchParams, showIntro, settings.showUpdates]);

  const handleManualUpdateCheck = useCallback(async (): Promise<
    'found' | 'up-to-date' | 'unavailable'
  > => {
    const info = await checkForAppUpdate();
    if (!info) return 'unavailable';
    if (info.hasUpdate) {
      setPendingUpdate(info);
      return 'found';
    }
    return 'up-to-date';
  }, []);
  const [liveLinkInput, setLiveLinkInput] = useState('');
  const [liveResult, setLiveResult] = useState<InspectResult | null>(null);
  const [liveVideo, setLiveVideo] = useState<ExtractedVideo | null>(null);
  const [liveLinkError, setLiveLinkError] = useState<string | null>(null);
  const [liveLinkLoading, setLiveLinkLoading] = useState(false);
  const [castTargetVideo, setCastTargetVideo] = useState<ExtractedVideo | null>(null);
  const [videoElement, setVideoElement] = useState<HTMLVideoElement | null>(null);

  // Cross-section navigation helpers
  const [browsePlayRequest, setBrowsePlayRequest] = useState<{
    url: string;
    title?: string;
    source?: CatalogSourceId;
    posterUrl?: string;
    resumeTime?: number;
    nonce: number;
  } | null>(null);
  const [pendingShareMovie, setPendingShareMovie] = useState<{
    title: string;
    url: string;
  } | null>(null);
  const [externalRustMatchRequest, setExternalRustMatchRequest] = useState<{
    match: SportsMatchItem;
    nonce: number;
  } | null>(null);
  const [searchOpenNonce, setSearchOpenNonce] = useState(0);
  const [browseHomeNonce, setBrowseHomeNonce] = useState(0);
  const [sportsHomeNonce, setSportsHomeNonce] = useState(0);
  const [pendingFriendshipId, setPendingFriendshipId] = useState<string | null>(null);
  const activeChatFriendshipIdRef = useRef<string | null>(null);
  const sectionRef = useRef<AppSection>(section);

  useEffect(() => {
    sectionRef.current = section;
  }, [section]);

  // Favorite Teams/Leagues/Players, Rust Preferences & Notifications state
  const [favoriteTeams, setFavoriteTeams] = useState<FavoriteTeam[]>(() => loadFavoriteTeams());
  const [favoriteLeagues, setFavoriteLeagues] = useState<FavoriteLeague[]>(() =>
    loadFavoriteLeagues(),
  );
  const [favoritePlayers, setFavoritePlayers] = useState<FavoritePlayer[]>(() =>
    loadFavoritePlayers(),
  );
  const [rustPreferences, setRustPreferences] = useState<RustPreferences>(() =>
    loadRustPreferences(),
  );
  const [notifications, setNotifications] = useState<NotificationItem[]>(() =>
    loadNotifications(),
  );
  const [toasts, setToasts] = useState<NotificationItem[]>([]);
  const [browserPermission, setBrowserPermission] = useState<BrowserNotifPermission>(() =>
    getBrowserNotificationPermission(),
  );
  const [acceptedFriendships, setAcceptedFriendships] = useState<FriendshipItem[]>([]);
  const seenMessageIdsRef = useRef<Set<string>>(new Set());
  const initializedChatIdsRef = useRef<Set<string>>(new Set());
  const seenWatchInviteIdsRef = useRef<Set<string>>(new Set());
  const initializedWatchInvitesRef = useRef(false);
  const activeWatchPartyRoomIdRef = useRef<string | null>(null);
  const notifiedMatchKeysRef = useRef<Set<string>>(loadNotifiedMatchKeys());
  const sportsPrefsHydratedUidRef = useRef<string | null>(null);
  const sportsPrefsSaveTimerRef = useRef<number | null>(null);
  const suppressNextSportsPrefsSyncRef = useRef(false);

  useEffect(() => {
    activeWatchPartyRoomIdRef.current = activeWatchPartyRoomId;
  }, [activeWatchPartyRoomId]);

  useEffect(() => {
    saveNotifications(notifications);
  }, [notifications]);

  const pushNotification = useCallback((item: Omit<NotificationItem, 'read'>) => {
    const fullItem: NotificationItem = { ...item, read: false };
    setNotifications((prev) => {
      if (prev.some((n) => n.id === fullItem.id)) return prev;
      return [fullItem, ...prev].slice(0, 40);
    });
    setToasts((prev) => {
      if (prev.some((t) => t.id === fullItem.id)) return prev;
      return [fullItem, ...prev].slice(0, 3);
    });
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== fullItem.id));
    }, 7500);
  }, []);

  const handleSyncPermission = useCallback(() => {
    void syncAppNotificationPermission()
      .then((perm) => setBrowserPermission(perm))
      .catch(() => {});
  }, []);

  const handleRequestBrowserPermission = useCallback(() => {
    void requestAppNotificationPermission()
      .then((perm) => {
        setBrowserPermission(perm);
        if (perm === 'granted') {
          const title = 'Alerts Active on StreamFlix';
          const body = hasNativeStreamRelay()
            ? 'Phone notifications are active for match kickoffs, watch parties, and friend messages.'
            : 'Notifications are active for match kickoffs, watch parties, and friend messages.';
          pushNotification({
            id: `enabled_${Date.now()}`,
            kind: 'system',
            title,
            body,
            createdAtMs: Date.now(),
          });
          showBrowserNotification(title, body, {
            tag: 'sv_alerts_enabled',
            channel: 'streamvault_alerts',
          });
        }
      })
      .catch(() => setBrowserPermission(getBrowserNotificationPermission()));
  }, [pushNotification]);

  // Keep native Android notification permission state synced & wire tap deep-linking
  useEffect(() => {
    if (!hasNativeStreamRelay()) return;
    let active = true;
    void syncAppNotificationPermission().then((perm) => {
      if (active) setBrowserPermission(perm);
    });
    let cleanup: (() => void) | null = null;
    void addNativeNotificationTapListener((payload) => {
      if (!active) return;
      if (payload.kind === 'message') {
        if (payload.friendshipId) {
          setPendingFriendshipId(payload.friendshipId);
        }
        setSection('friends');
      } else if (payload.kind === 'party' && payload.watchRoomId) {
        setActiveWatchPartyRoomId(payload.watchRoomId);
      } else if (payload.matchId && payload.homeTeam && payload.awayTeam) {
        setSection('sports');
        setExternalRustMatchRequest({
          match: {
            id: payload.matchId,
            homeTeam: payload.homeTeam,
            awayTeam: payload.awayTeam,
            competition: payload.competition || 'Football',
            sport: 'Football',
            status: payload.kind === 'match-live' ? 'live' : 'upcoming',
            statusText: payload.kind === 'match-live' ? 'LIVE' : 'Upcoming',
            startTime: payload.startTime || new Date().toISOString(),
            isFeatured: false,
          },
          nonce: Date.now(),
        });
      }
    }).then((unsub) => {
      if (active) {
        cleanup = unsub;
      } else {
        unsub?.();
      }
    });
    return () => {
      active = false;
      cleanup?.();
    };
  }, []);

  const handleToggleFavoriteTeam = useCallback((team: FavoriteTeam) => {
    setFavoriteTeams((prev) => {
      const exists = prev.some((t) => t.name.toLowerCase() === team.name.toLowerCase());
      const next = exists
        ? prev.filter((t) => t.name.toLowerCase() !== team.name.toLowerCase())
        : [team, ...prev].slice(0, 30);
      saveFavoriteTeams(next);
      return next;
    });
  }, []);

  const handleToggleFavoriteLeague = useCallback((league: FavoriteLeague) => {
    setFavoriteLeagues((prev) => {
      const exists = prev.some((l) => l.id === league.id);
      const next = exists
        ? prev.filter((l) => l.id !== league.id)
        : [league, ...prev].slice(0, 36);
      saveFavoriteLeagues(next);
      return next;
    });
  }, []);

  const handleToggleFavoritePlayer = useCallback((player: FavoritePlayer) => {
    setFavoritePlayers((prev) => {
      const key = (player.id || player.name).toLowerCase();
      const exists = prev.some((p) => (p.id || p.name).toLowerCase() === key);
      const next = exists
        ? prev.filter((p) => (p.id || p.name).toLowerCase() !== key)
        : [player, ...prev].slice(0, 30);
      saveFavoritePlayers(next);
      return next;
    });
  }, []);

  const handleUpdateRustPreferences = useCallback((next: RustPreferences) => {
    setRustPreferences(next);
    saveRustPreferences(next);
  }, []);

  const handleOpenNotification = useCallback((item: NotificationItem) => {
    setNotifications((prev) => prev.map((n) => (n.id === item.id ? { ...n, read: true } : n)));
    setToasts((prev) => prev.filter((t) => t.id !== item.id));
    if (item.kind === 'message') {
      if (item.friendshipId) {
        setPendingFriendshipId(item.friendshipId);
      }
      setSection('friends');
    } else if (item.kind === 'party' && item.watchRoomId) {
      setActiveWatchPartyRoomId(item.watchRoomId);
    } else if (item.match) {
      setSection('sports');
      setExternalRustMatchRequest({ match: item.match, nonce: Date.now() });
    }
  }, []);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );
  const unreadChatCount = useMemo(
    () => notifications.filter((n) => !n.read && n.kind === 'message').length,
    [notifications],
  );

  const activeTheme = APP_THEMES.find((t) => t.id === settings.themeId) || APP_THEMES[0];
  const activeBanner =
    BANNER_ARTWORKS.find((b) => b.id === settings.bannerId) || BANNER_ARTWORKS[0];

  useEffect(() => {
    applyThemeToDocument(activeTheme);
  }, [activeTheme]);

  // Handle mobile redirect sign-in results cleanly on page return
  useEffect(() => {
    void getRedirectResult(auth)
      .then((res) => {
        if (res?.user) {
          setAuthRedirectError(null);
        }
      })
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg) {
          setAuthRedirectError(msg);
          setAuthModalOpen(true);
        }
      });
  }, []);

  // Auth listener + user profile, avatar & watch history hydration
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setNeedsUsernameSetup(false);
        setHistory(loadHistory());
        sportsPrefsHydratedUidRef.current = null;
        if (sportsPrefsSaveTimerRef.current !== null) {
          window.clearTimeout(sportsPrefsSaveTimerRef.current);
          sportsPrefsSaveTimerRef.current = null;
        }
        setAuthReady(true);
        return;
      }

      try {
        const userSnap = await getDoc(doc(db, 'users', user.uid));
        if (userSnap.exists()) {
          const baseProfile = userSnap.data() as UserProfile;
          let avatarData: string | undefined;
          try {
            const avatarSnap = await getDoc(doc(db, 'avatars', user.uid));
            if (avatarSnap.exists()) {
              const raw = (avatarSnap.data() as { avatarData?: unknown }).avatarData;
              if (typeof raw === 'string') avatarData = raw;
            }
          } catch {
            // Optional avatar doc
          }
          setProfile({ ...baseProfile, avatarData });
          setNeedsUsernameSetup(false);
        } else {
          setProfile(null);
          setNeedsUsernameSetup(true);
        }

        try {
          const histSnap = await getDocs(
            query(
              collection(db, 'users', user.uid, 'watchHistory'),
              where('ownerId', '==', user.uid),
              limit(40),
            ),
          );
          const cloudHistory: HistoryEntry[] = histSnap.docs.map((d) => {
            const data = d.data() as Record<string, unknown>;
            const ts = data.watchedAt as { toMillis?: () => number } | undefined;
            return {
              id: String(data.id || d.id),
              url: String(data.url || ''),
              pageTitle: String(data.title || 'Untitled'),
              siteName: String(data.siteName || 'StreamFlix'),
              source:
                data.source === 'horizon' || data.source === 'sodium' || data.source === 'rust'
                  ? data.source
                  : 'extractor',
              videoCount: Number(data.videoCount || 0),
              imageCount: Number(data.imageCount || 0),
              thumbnailUrl: typeof data.posterUrl === 'string' ? data.posterUrl : undefined,
              inspectedAt: ts?.toMillis ? ts.toMillis() : Date.now(),
            };
          });
          cloudHistory.sort((a, b) => b.inspectedAt - a.inspectedAt);
          setHistory(cloudHistory);
          saveHistory(cloudHistory);
        } catch {
          // Keep local history fallback if cloud history query fails transiently
        }

        // Hydrate favorite clubs, leagues, players & sports preferences from Firestore (survives reinstalls & syncs across devices)
        try {
          const prefsRef = doc(db, 'users', user.uid, 'sportsPrefs', 'default');
          const prefsSnap = await getDoc(prefsRef);
          if (prefsSnap.exists()) {
            const data = prefsSnap.data() as Record<string, unknown>;
            const cloudTeams = sanitizeFavoriteTeams(data.favoriteTeams);
            const cloudLeagues = sanitizeFavoriteLeagues(data.favoriteLeagues);
            const cloudPlayers = sanitizeFavoritePlayers(data.favoritePlayers);
            const cloudRustPrefs = sanitizeRustPrefsFromCloud(data);
            suppressNextSportsPrefsSyncRef.current = true;
            setFavoriteTeams(cloudTeams);
            saveFavoriteTeams(cloudTeams);
            setFavoriteLeagues(cloudLeagues);
            saveFavoriteLeagues(cloudLeagues);
            setFavoritePlayers(cloudPlayers);
            saveFavoritePlayers(cloudPlayers);
            setRustPreferences(cloudRustPrefs);
            saveRustPreferences(cloudRustPrefs);
          } else {
            const localTeams = sanitizeFavoriteTeams(loadFavoriteTeams());
            const localLeagues = sanitizeFavoriteLeagues(loadFavoriteLeagues());
            const localPlayers = sanitizeFavoritePlayers(loadFavoritePlayers());
            const localPrefs = sanitizeRustPrefsFromCloud(
              loadRustPreferences() as unknown as Record<string, unknown>,
            );
            const hasLocalData =
              localTeams.length > 0 ||
              localLeagues.length > 0 ||
              localPlayers.length > 0 ||
              localPrefs.timeFormat !== DEFAULT_RUST_PREFERENCES.timeFormat ||
              localPrefs.timezone !== DEFAULT_RUST_PREFERENCES.timezone ||
              localPrefs.cardDensity !== DEFAULT_RUST_PREFERENCES.cardDensity ||
              localPrefs.kickoffReminder !== DEFAULT_RUST_PREFERENCES.kickoffReminder ||
              localPrefs.selectedLeagueIds.join(',') !==
                DEFAULT_RUST_PREFERENCES.selectedLeagueIds.join(',');
            if (hasLocalData) {
              await setDoc(prefsRef, {
                ownerId: user.uid,
                favoriteTeams: localTeams,
                favoriteLeagues: localLeagues,
                favoritePlayers: localPlayers,
                timeFormat: localPrefs.timeFormat,
                timezone: localPrefs.timezone,
                cardDensity: localPrefs.cardDensity,
                kickoffReminder: localPrefs.kickoffReminder,
                selectedLeagueIds: localPrefs.selectedLeagueIds,
                updatedAt: serverTimestamp(),
              });
            }
          }
          sportsPrefsHydratedUidRef.current = user.uid;
        } catch {
          // Keep localStorage favorites working if offline or rules not yet updated
          sportsPrefsHydratedUidRef.current = user.uid;
        }

        // Hydrate Watch Later & Match Predictions from Firestore (merge/fallback to localStorage)
        try {
          const wlSnap = await getDocs(
            query(
              collection(db, 'users', user.uid, 'watchLater'),
              where('ownerId', '==', user.uid),
              limit(60),
            ),
          );
          if (!wlSnap.empty) {
            const cloudWl: WatchLaterEntry[] = wlSnap.docs.map((d) => {
              const data = d.data() as Record<string, unknown>;
              const ts = data.addedAt as { toMillis?: () => number } | undefined;
              return {
                id: String(data.id || d.id),
                title: String(data.title || 'Untitled'),
                subtitle: typeof data.subtitle === 'string' ? data.subtitle : undefined,
                source:
                  data.source === 'horizon' || data.source === 'sodium' || data.source === 'rust'
                    ? data.source
                    : 'extractor',
                kind: data.kind === 'series' ? 'series' : 'movie',
                pageUrl: String(data.pageUrl || ''),
                posterUrl: typeof data.posterUrl === 'string' ? data.posterUrl : undefined,
                addedAtMs: ts?.toMillis ? ts.toMillis() : Date.now(),
              };
            });
            cloudWl.sort((a, b) => b.addedAtMs - a.addedAtMs);
            setWatchLaterItems(cloudWl);
            saveLocalWatchLater(cloudWl);
          }
        } catch {
          // Keep localStorage Watch Later fallback
        }

        try {
          const predSnap = await getDocs(
            query(
              collection(db, 'users', user.uid, 'predictions'),
              where('ownerId', '==', user.uid),
              limit(40),
            ),
          );
          if (!predSnap.empty) {
            const nextPreds: Record<string, MatchPredictionEntry> = { ...loadLocalPredictions() };
            for (const d of predSnap.docs) {
              const data = d.data() as Record<string, unknown>;
              const ts = data.updatedAt as { toMillis?: () => number } | undefined;
              const matchId = String(data.matchId || d.id);
              const actualHome =
                typeof data.actualHomeScore === 'number' ? data.actualHomeScore : undefined;
              const actualAway =
                typeof data.actualAwayScore === 'number' ? data.actualAwayScore : undefined;
              const homeScore = Number(data.homeScore || 0);
              const awayScore = Number(data.awayScore || 0);
              const goalScorers = sanitizeGoalScorers(data.goalScorers);
              const squadPredictions = sanitizeSquadPredictions(data.squadPredictions);
              const resolvedHit =
                typeof data.isHit === 'boolean'
                  ? data.isHit
                  : typeof actualHome === 'number' && typeof actualAway === 'number'
                    ? homeScore === actualHome && awayScore === actualAway
                    : undefined;
              nextPreds[matchId] = {
                matchId,
                rawMatchId: typeof data.rawMatchId === 'string' ? data.rawMatchId : undefined,
                ownerId: user.uid,
                ownerUsername: String(data.ownerUsername || ''),
                homeTeam: String(data.homeTeam || ''),
                awayTeam: String(data.awayTeam || ''),
                competition: typeof data.competition === 'string' ? data.competition : undefined,
                homeScore,
                awayScore,
                goalScorers: goalScorers.length > 0 ? goalScorers : undefined,
                squadPredictions: squadPredictions.length > 0 ? squadPredictions : undefined,
                homeFormation:
                  typeof data.homeFormation === 'string' ? data.homeFormation : undefined,
                awayFormation:
                  typeof data.awayFormation === 'string' ? data.awayFormation : undefined,
                actualHomeScore: actualHome,
                actualAwayScore: actualAway,
                isHit: resolvedHit,
                startTime: typeof data.startTime === 'string' ? data.startTime : undefined,
                updatedAtMs: ts?.toMillis ? ts.toMillis() : Date.now(),
              };
            }
            setPredictions(nextPreds);
            saveLocalPredictions(nextPreds);
          }
        } catch {
          // Keep localStorage predictions fallback
        }
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
        } catch (wrapped) {
          setAsyncBoundaryError(
            wrapped instanceof Error ? wrapped : new Error(String(wrapped)),
          );
        }
      } finally {
        setAuthReady(true);
      }
    });

    return unsub;
  }, []);

  // Debounced cloud sync whenever favorites or sports preferences change while signed in
  useEffect(() => {
    const uid = firebaseUser?.uid;
    if (!uid || sportsPrefsHydratedUidRef.current !== uid) return;
    if (suppressNextSportsPrefsSyncRef.current) {
      suppressNextSportsPrefsSyncRef.current = false;
      return;
    }

    if (sportsPrefsSaveTimerRef.current !== null) {
      window.clearTimeout(sportsPrefsSaveTimerRef.current);
    }

    sportsPrefsSaveTimerRef.current = window.setTimeout(() => {
      sportsPrefsSaveTimerRef.current = null;
      const prefsPath = `users/${uid}/sportsPrefs/default`;
      const cleanTeams = sanitizeFavoriteTeams(favoriteTeams);
      const cleanLeagues = sanitizeFavoriteLeagues(favoriteLeagues);
      const cleanPlayers = sanitizeFavoritePlayers(favoritePlayers);
      const cleanPrefs = sanitizeRustPrefsFromCloud(
        rustPreferences as unknown as Record<string, unknown>,
      );

      void setDoc(doc(db, 'users', uid, 'sportsPrefs', 'default'), {
        ownerId: uid,
        favoriteTeams: cleanTeams,
        favoriteLeagues: cleanLeagues,
        favoritePlayers: cleanPlayers,
        timeFormat: cleanPrefs.timeFormat,
        timezone: cleanPrefs.timezone,
        cardDensity: cleanPrefs.cardDensity,
        kickoffReminder: cleanPrefs.kickoffReminder,
        selectedLeagueIds: cleanPrefs.selectedLeagueIds,
        updatedAt: serverTimestamp(),
      }).catch((err) => {
        try {
          handleFirestoreError(err, OperationType.WRITE, prefsPath);
        } catch {
          // Keep localStorage copy safe if offline
        }
      });
    }, 1200);

    return () => {
      if (sportsPrefsSaveTimerRef.current !== null) {
        window.clearTimeout(sportsPrefsSaveTimerRef.current);
        sportsPrefsSaveTimerRef.current = null;
      }
    };
  }, [firebaseUser?.uid, favoriteTeams, favoriteLeagues, favoritePlayers, rustPreferences]);

  // Watch accepted friendships (bounded) to power real-time chat message notifications
  useEffect(() => {
    if (!authReady || !firebaseUser || !profile) {
      setAcceptedFriendships([]);
      seenMessageIdsRef.current.clear();
      initializedChatIdsRef.current.clear();
      return;
    }

    const uid = firebaseUser.uid;
    const mapA = new Map<string, FriendshipItem>();
    const mapB = new Map<string, FriendshipItem>();

    const syncAccepted = () => {
      const merged = new Map<string, FriendshipItem>();
      mapA.forEach((v, k) => merged.set(k, v));
      mapB.forEach((v, k) => merged.set(k, v));
      const list = Array.from(merged.values())
        .filter((f) => f.status === 'accepted')
        .slice(0, 10);
      setAcceptedFriendships(list);
    };

    const unsubA = onSnapshot(
      query(collection(db, 'friendships'), where('userA', '==', uid), limit(25)),
      (snap) => {
        mapA.clear();
        for (const d of snap.docs) {
          const item = d.data() as FriendshipItem;
          mapA.set(item.id, item);
        }
        syncAccepted();
      },
      () => {
        // Silently ignore background listener errors
      },
    );

    const unsubB = onSnapshot(
      query(collection(db, 'friendships'), where('userB', '==', uid), limit(25)),
      (snap) => {
        mapB.clear();
        for (const d of snap.docs) {
          const item = d.data() as FriendshipItem;
          mapB.set(item.id, item);
        }
        syncAccepted();
      },
      () => {
        // Silently ignore background listener errors
      },
    );

    return () => {
      unsubA();
      unsubB();
    };
  }, [authReady, firebaseUser, profile]);

  // Watch active Watch Party rooms where the signed-in user is invited + send alerts for new invites
  useEffect(() => {
    if (!authReady || !firebaseUser || !profile) {
      setInvitedWatchRooms([]);
      initializedWatchInvitesRef.current = false;
      seenWatchInviteIdsRef.current.clear();
      return;
    }

    const q = query(
      collection(db, 'watchRooms'),
      where('invitedUids', 'array-contains', firebaseUser.uid),
      limit(10),
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const activeRooms = snap.docs
          .map((d) => ({ ...(d.data() as WatchRoom), id: d.id }))
          .filter((room) => room.status === 'active');
        setInvitedWatchRooms(activeRooms);

        if (!initializedWatchInvitesRef.current) {
          for (const room of activeRooms) {
            const expiryMs = getWatchInviteExpiryMs(room, firebaseUser.uid);
            seenWatchInviteIdsRef.current.add(`${room.id}:${expiryMs}`);
          }
          initializedWatchInvitesRef.current = true;
          return;
        }

        for (const room of activeRooms) {
          const expiryMs = getWatchInviteExpiryMs(room, firebaseUser.uid);
          if (expiryMs <= Date.now()) continue;
          const seenKey = `${room.id}:${expiryMs}`;
          if (seenWatchInviteIdsRef.current.has(seenKey)) continue;
          seenWatchInviteIdsRef.current.add(seenKey);
          if (room.hostId === firebaseUser.uid) continue;
          if (activeWatchPartyRoomIdRef.current === room.id) continue;

          const hostLabel = room.hostDisplayName || `@${room.hostUsername}`;
          const title = `Watch Party · ${room.title}`;
          const body = `${hostLabel} invited you to watch together — tap to join (5m).`;
          pushNotification({
            id: `party_${room.id}_${expiryMs}`,
            kind: 'party',
            title,
            body,
            createdAtMs: Date.now(),
            watchRoomId: room.id,
          });
          showBrowserNotification(title, body, {
            tag: `sv_party_${room.id}`,
            channel: 'streamvault_alerts',
            payload: { kind: 'party', watchRoomId: room.id },
            onClick: () => {
              setActiveWatchPartyRoomId(room.id);
            },
          });
        }
      },
      () => {
        // Ignore background listener errors silently
      },
    );

    return () => unsub();
  }, [authReady, firebaseUser, profile, pushNotification]);

  // Auto-open shared ?party=CODE invite link once auth is ready
  useEffect(() => {
    const pendingCode = pendingPartyCodeRef.current;
    if (!authReady || !pendingCode) return;
    if (!firebaseUser || !profile || needsUsernameSetup) {
      setAuthModalOpen(true);
      return;
    }
    pendingPartyCodeRef.current = null;
    setActiveWatchPartyRoomId(pendingCode);
    try {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.delete('party');
      window.history.replaceState({}, '', `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`);
    } catch {
      // Ignore history errors
    }
  }, [authReady, firebaseUser, profile, needsUsernameSetup]);

  const activeInvitedWatchRooms = useMemo(() => {
    const uid = firebaseUser?.uid || profile?.uid || '';
    if (!uid) return [];
    return invitedWatchRooms.filter((room) => isWatchInviteActive(room, uid, inviteNowMs));
  }, [invitedWatchRooms, firebaseUser?.uid, profile?.uid, inviteNowMs]);

  const floatingInviteRoom = useMemo(() => {
    if (activeWatchPartyRoomId || !firebaseUser?.uid) return null;
    for (const room of activeInvitedWatchRooms) {
      const key = `${room.id}:${getWatchInviteExpiryMs(room, firebaseUser.uid)}`;
      if (!dismissedInviteKeys.includes(key)) {
        return { room, key };
      }
    }
    return null;
  }, [activeWatchPartyRoomId, activeInvitedWatchRooms, dismissedInviteKeys, firebaseUser?.uid]);

  useEffect(() => {
    if (invitedWatchRooms.length === 0) return;
    setInviteNowMs(Date.now());
    const timer = window.setInterval(() => {
      setInviteNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [invitedWatchRooms.length]);

  // Listen for pending Zecarxus-only custom review popup sent to the signed-in user
  useEffect(() => {
    if (!authReady || !firebaseUser) {
      setActiveReviewPrank(null);
      return;
    }
    const q = query(
      collection(db, 'reviewPranks'),
      where('recipientUid', '==', firebaseUser.uid),
      where('status', '==', 'pending'),
      limit(1),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        if (snap.empty) {
          setActiveReviewPrank(null);
          return;
        }
        const d = snap.docs[0];
        const data = d.data() as Record<string, unknown>;
        const ts = data.createdAt as { toMillis?: () => number } | undefined;
        setActiveReviewPrank({
          id: String(data.id || d.id),
          senderId: String(data.senderId || ''),
          senderUsername: String(data.senderUsername || ''),
          recipientUid: String(data.recipientUid || firebaseUser.uid),
          recipientUsername: String(data.recipientUsername || ''),
          prompt: String(data.prompt || "How's StreamFlix looking?"),
          status: 'pending',
          createdAtMs: ts?.toMillis ? ts.toMillis() : Date.now(),
        });
      },
      () => {
        // Ignore background listener errors silently
      },
    );
    return () => unsub();
  }, [authReady, firebaseUser]);

  // Listen for NEW incoming messages on accepted friendships and trigger in-app + browser notifications
  useEffect(() => {
    if (!authReady || !firebaseUser || acceptedFriendships.length === 0) return;

    const myUid = firebaseUser.uid;
    const unsubs = acceptedFriendships.map((f) => {
      const fid = f.id;
      const friendName = f.userA === myUid ? f.userBDisplayName : f.userADisplayName;
      const q = query(
        collection(db, 'friendships', fid, 'messages'),
        where('friendshipId', '==', fid),
        limit(20),
      );

      return onSnapshot(
        q,
        (snap) => {
          const initialized = initializedChatIdsRef.current.has(fid);
          if (!initialized) {
            for (const d of snap.docs) {
              seenMessageIdsRef.current.add(d.id);
            }
            initializedChatIdsRef.current.add(fid);
            return;
          }

          for (const change of snap.docChanges()) {
            if (change.type !== 'added') continue;
            const docId = change.doc.id;
            if (seenMessageIdsRef.current.has(docId)) continue;
            seenMessageIdsRef.current.add(docId);

            const data = change.doc.data() as Record<string, unknown>;
            const senderId = String(data.senderId || '');
            if (!senderId || senderId === myUid) continue;

            // Skip popping an alert if user is already actively reading this exact conversation
            if (
              sectionRef.current === 'friends' &&
              activeChatFriendshipIdRef.current === fid &&
              !document.hidden
            ) {
              continue;
            }

            const text = String(data.text || '').trim();
            const sharedTitle =
              typeof data.sharedMovieTitle === 'string' ? data.sharedMovieTitle.trim() : '';
            const body = sharedTitle
              ? `Shared "${sharedTitle}"${text ? ` — ${text}` : ''}`
              : text || 'Sent you a message';
            const title = friendName || `@${String(data.senderUsername || 'friend')}`;

            pushNotification({
              id: `msg_${docId}`,
              kind: 'message',
              title,
              body,
              createdAtMs: Date.now(),
              friendshipId: fid,
            });
            showBrowserNotification(title, body, {
              tag: `sv_msg_${fid}`,
              channel: 'streamvault_alerts',
              payload: { kind: 'message', friendshipId: fid },
              onClick: () => {
                setPendingFriendshipId(fid);
                setSection('friends');
              },
            });
          }
        },
        () => {
          // Silently skip transient message listener denials
        },
      );
    });

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, firebaseUser, acceptedFriendships, pushNotification]);

  // Clear unread chat notifications when the user opens Friends
  useEffect(() => {
    if (section !== 'friends') return;
    setNotifications((prev) =>
      prev.map((n) => (n.kind === 'message' && !n.read ? { ...n, read: true } : n)),
    );
  }, [section]);

  // Load accepted friends' match predictions so Rust cards & Friends Predictions Board stay in sync
  useEffect(() => {
    if (!authReady || !firebaseUser || acceptedFriendships.length === 0) {
      setFriendPredictions([]);
      return;
    }
    let cancelled = false;
    const myUid = firebaseUser.uid;
    const target = acceptedFriendships.slice(0, 12);
    void Promise.all(
      target.map(async (f) => {
        const friendUid = f.userA === myUid ? f.userB : f.userA;
        const friendUsername = f.userA === myUid ? f.userBUsername : f.userAUsername;
        try {
          const snap = await getDocs(
            query(
              collection(db, 'users', friendUid, 'predictions'),
              where('ownerId', '==', friendUid),
              limit(25),
            ),
          );
          const list: MatchPredictionEntry[] = [];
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
            list.push({
              matchId: String(data.matchId || d.id),
              rawMatchId: typeof data.rawMatchId === 'string' ? data.rawMatchId : undefined,
              ownerId: friendUid,
              ownerUsername: String(data.ownerUsername || friendUsername),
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
          return list;
        } catch {
          return [] as MatchPredictionEntry[];
        }
      }),
    ).then((batches) => {
      if (!cancelled) {
        setFriendPredictions(batches.flat());
      }
    });
    return () => {
      cancelled = true;
    };
  }, [authReady, firebaseUser, acceptedFriendships, section]);

  // Verify unresolved predictions whose kickoff was 90+ min ago and unlock "The Psychic" badge on exact hits
  useEffect(() => {
    const entries = Object.values(predictions);
    const pending = entries.filter((p) => {
      if (typeof p.actualHomeScore === 'number') return false;
      if (!p.rawMatchId || !/^\d{4,12}$/.test(p.rawMatchId)) return false;
      if (!p.startTime) return true;
      const startMs = Date.parse(p.startTime);
      return Number.isNaN(startMs) || startMs + 90 * 60_000 < Date.now();
    });
    if (pending.length === 0) return;

    const ids = Array.from(new Set(pending.map((p) => p.rawMatchId!)))
      .sort()
      .slice(0, 10);
    const idsKey = ids.join(',');
    const now = Date.now();
    if (typeof document !== 'undefined' && document.hidden) {
      return;
    }
    if (
      predictionScoreCheckRef.current.idsKey === idsKey &&
      now - predictionScoreCheckRef.current.lastAt < 5 * 60_000
    ) {
      return;
    }
    predictionScoreCheckRef.current = { lastAt: now, idsKey };

    let cancelled = false;
    void safeFetchJson<{
      results?: Record<string, { status: 'live' | 'upcoming' | 'finished'; homeScore: number; awayScore: number }>;
    }>(`/api/rust-match-scores?ids=${encodeURIComponent(idsKey)}`)
      .then((res) => {
        if (cancelled || !res.results) return;
        const results = res.results;
        const hadPsychicBefore = countCorrectPredictions(Object.values(predictions)) >= 1;
        let changed = false;
        let newlyHitPred: MatchPredictionEntry | null = null;
        const nextMap = { ...predictions };

        for (const pred of pending) {
          const r = pred.rawMatchId ? results[pred.rawMatchId] : undefined;
          if (!r || r.status !== 'finished') continue;
          const isHit = pred.homeScore === r.homeScore && pred.awayScore === r.awayScore;
          nextMap[pred.matchId] = {
            ...pred,
            actualHomeScore: r.homeScore,
            actualAwayScore: r.awayScore,
            isHit,
          };
          changed = true;
          if (isHit && !newlyHitPred) newlyHitPred = nextMap[pred.matchId];
          if (firebaseUser) {
            void updatePredictionResultCloud(
              firebaseUser.uid,
              pred.matchId,
              r.homeScore,
              r.awayScore,
              isHit,
            ).catch(() => {});
          }
        }

        if (changed) {
          setPredictions(nextMap);
          saveLocalPredictions(nextMap);
          if (newlyHitPred && !hadPsychicBefore) {
            const title = 'Psychic Badge Unlocked';
            const body = `Exact call! ${newlyHitPred.homeTeam} ${newlyHitPred.actualHomeScore}–${newlyHitPred.actualAwayScore} ${newlyHitPred.awayTeam} finished spot on.`;
            pushNotification({
              id: `psychic_${newlyHitPred.matchId}`,
              kind: 'system',
              title,
              body,
              createdAtMs: Date.now(),
            });
            showBrowserNotification(title, body, {
              tag: `sv_psychic_${newlyHitPred.matchId}`,
              channel: 'streamvault_alerts',
            });
          }
        }
      })
      .catch(() => {
        // Silent retry later
      });

    return () => {
      cancelled = true;
    };
  }, [predictions, firebaseUser, pushNotification]);

  // Check Rust live & upcoming matches for Favorite Team & Player kickoff alerts (on mount + every 3 mins)
  useEffect(() => {
    const hasPlayerClubs = favoritePlayers.some((p) => Boolean(p.clubName));
    if ((favoriteTeams.length === 0 && !hasPlayerClubs) || rustPreferences.kickoffReminder === 'off') {
      return;
    }

    let cancelled = false;
    let inFlight = false;
    let lastCheckedAt = 0;
    const POLL_INTERVAL_MS = 5 * 60 * 1000;
    const favClubNames = [
      ...favoriteTeams.map((t) => t.name),
      ...favoritePlayers.map((p) => p.clubName).filter((c): c is string => Boolean(c)),
    ];
    const leadMins = Number(rustPreferences.kickoffReminder);

    const checkFavoriteMatches = async (force = false) => {
      if (cancelled || inFlight) return;
      if (!force && typeof document !== 'undefined' && document.hidden) return;
      const checkNow = Date.now();
      if (!force && checkNow - lastCheckedAt < 60_000) return;
      inFlight = true;
      lastCheckedAt = checkNow;
      try {
        const staticData = await tryFetchStaticCatalog({
          source: 'rust',
          category: 'all',
          page: 1,
        });
        const data =
          staticData ||
          (await safeFetchJson<CatalogResponse>('/api/catalog?source=rust&category=all'));
        if (cancelled) return;
        const matches = data.sportsMatches || [];
        const now = Date.now();
        let keysChanged = false;

        for (const match of matches) {
          const matchedTeam = favClubNames.find(
            (name) =>
              doesFavoriteTeamMatch(name, match.homeTeam) ||
              doesFavoriteTeamMatch(name, match.awayTeam),
          );
          if (!matchedTeam) continue;
          const canWatch = match.isFeatured || Boolean(match.liveStreams?.length);

          if (match.status === 'live') {
            const key = `live_${match.id}`;
            if (!notifiedMatchKeysRef.current.has(key)) {
              notifiedMatchKeysRef.current.add(key);
              keysChanged = true;
              const title = `Live Now · ${match.homeTeam} vs ${match.awayTeam}`;
              const body = canWatch
                ? `${match.competition} is underway — stream is live now.`
                : `${match.competition} has kicked off — follow live updates.`;
              pushNotification({
                id: key,
                kind: 'match-live',
                title,
                body,
                createdAtMs: now,
                match,
                iconUrl: match.homeLogo || match.awayLogo,
              });
              showBrowserNotification(title, body, {
                tag: key,
                icon: match.homeLogo || match.awayLogo,
                channel: 'streamvault_matches',
                payload: {
                  kind: 'match-live',
                  matchId: match.id,
                  homeTeam: match.homeTeam,
                  awayTeam: match.awayTeam,
                  competition: match.competition,
                  startTime: match.startTime,
                },
                onClick: () => {
                  setSection('sports');
                  setExternalRustMatchRequest({ match, nonce: Date.now() });
                },
              });
            }
          } else if (match.status === 'upcoming' && leadMins > 0) {
            const startMs = Date.parse(match.startTime);
            const minsUntil = (startMs - now) / 60000;
            if (Number.isFinite(startMs) && minsUntil > 0 && minsUntil <= leadMins) {
              const key = `soon_${match.id}`;
              if (!notifiedMatchKeysRef.current.has(key)) {
                notifiedMatchKeysRef.current.add(key);
                keysChanged = true;
                const minsLabel = Math.max(1, Math.round(minsUntil));
                const title = `Starting in ${minsLabel}m · ${match.homeTeam} vs ${match.awayTeam}`;
                const body = canWatch
                  ? `${match.competition} — live stream opens shortly.`
                  : `${match.competition} kicks off soon.`;
                pushNotification({
                  id: key,
                  kind: 'match-soon',
                  title,
                  body,
                  createdAtMs: now,
                  match,
                  iconUrl: match.homeLogo || match.awayLogo,
                });
                showBrowserNotification(title, body, {
                  tag: key,
                  icon: match.homeLogo || match.awayLogo,
                  channel: 'streamvault_matches',
                  payload: {
                    kind: 'match-soon',
                    matchId: match.id,
                    homeTeam: match.homeTeam,
                    awayTeam: match.awayTeam,
                    competition: match.competition,
                    startTime: match.startTime,
                  },
                  onClick: () => {
                    setSection('sports');
                    setExternalRustMatchRequest({ match, nonce: Date.now() });
                  },
                });
              }
            } else if (
              hasNativeStreamRelay() &&
              Number.isFinite(startMs) &&
              leadMins >= 0 &&
              minsUntil > leadMins &&
              minsUntil <= 24 * 60
            ) {
              // Schedule a native Android kickoff alarm (including at-kickoff when leadMins === 0)
              const schedKey = `sched_${match.id}_${leadMins}`;
              if (!notifiedMatchKeysRef.current.has(schedKey)) {
                notifiedMatchKeysRef.current.add(schedKey);
                keysChanged = true;
                const triggerAtMs = startMs - leadMins * 60000;
                void scheduleNativeNotification({
                  key: schedKey,
                  title:
                    leadMins > 0
                      ? `Starting in ${leadMins}m · ${match.homeTeam} vs ${match.awayTeam}`
                      : `Kickoff Now · ${match.homeTeam} vs ${match.awayTeam}`,
                  body: canWatch
                    ? `${match.competition} — tap to open the live stream.`
                    : `${match.competition} is kicking off now.`,
                  triggerAtMs,
                  channel: 'streamvault_matches',
                  payload: {
                    kind: leadMins === 0 ? 'match-live' : 'match-soon',
                    matchId: match.id,
                    homeTeam: match.homeTeam,
                    awayTeam: match.awayTeam,
                    competition: match.competition,
                    startTime: match.startTime,
                  },
                });
              }
            }
          }
        }

        if (keysChanged) {
          saveNotifiedMatchKeys(notifiedMatchKeysRef.current);
        }
      } catch {
        // Ignore transient network errors during background alert check
      } finally {
        inFlight = false;
      }
    };

    const handleVisibilityChange = () => {
      if (!document.hidden && Date.now() - lastCheckedAt >= POLL_INTERVAL_MS) {
        void checkFavoriteMatches(true);
      }
    };

    void checkFavoriteMatches(true);
    const timer = window.setInterval(() => void checkFavoriteMatches(false), POLL_INTERVAL_MS);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [favoriteTeams, favoritePlayers, rustPreferences.kickoffReminder, pushNotification]);

  const handleUpdateSettings = useCallback((next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  }, []);

  const isRelayOwner = isRelayOwnerProfile(profile);
  const effectiveUseRelay = isRelayOwner ? settings.useRelay : relayPass.active;

  const consumeRelayPass = useCallback(
    (notify = true) => {
      if (relayReleaseTimerRef.current !== null) {
        window.clearTimeout(relayReleaseTimerRef.current);
        relayReleaseTimerRef.current = null;
      }
      setRelayPass((prev) => {
        if (!prev.active) return prev;
        if (notify) {
          pushNotification({
            id: `relay_ended_${Date.now()}`,
            kind: 'system',
            title: 'Back in Direct mode',
            body: 'Your one-time Server Relay watch has ended.',
            createdAtMs: Date.now(),
          });
        }
        return { active: false, boundUrl: null };
      });
    },
    [pushNotification],
  );

  const handleToggleRelay = useCallback(
    (videoUrl?: string) => {
      if (isRelayOwner) {
        handleUpdateSettings({ ...settings, useRelay: !settings.useRelay });
        return;
      }
      if (relayPass.active) {
        consumeRelayPass(true);
        return;
      }
      pendingRelayVideoUrlRef.current = videoUrl ?? null;
      setRelayCodeModalOpen(true);
    },
    [isRelayOwner, settings, handleUpdateSettings, relayPass.active, consumeRelayPass],
  );

  const handleSettingsRelayToggle = useCallback(
    (nextRelay: boolean) => {
      if (isRelayOwner) {
        handleUpdateSettings({ ...settings, useRelay: nextRelay });
        return;
      }
      if (!nextRelay) {
        consumeRelayPass(false);
        return;
      }
      pendingRelayVideoUrlRef.current = null;
      setSettingsOpen(false);
      setRelayCodeModalOpen(true);
    },
    [isRelayOwner, settings, handleUpdateSettings, consumeRelayPass],
  );

  const handleRelaySessionBind = useCallback(
    (videoUrl: string) => {
      if (isRelayOwner) return;
      if (relayReleaseTimerRef.current !== null) {
        window.clearTimeout(relayReleaseTimerRef.current);
        relayReleaseTimerRef.current = null;
      }
      setRelayPass((prev) => {
        if (!prev.active) return prev;
        if (!prev.boundUrl) {
          return { active: true, boundUrl: videoUrl };
        }
        if (prev.boundUrl !== videoUrl) {
          pushNotification({
            id: `relay_switched_${Date.now()}`,
            kind: 'system',
            title: 'Back in Direct mode',
            body: 'Your one-time Server Relay code applied to the previous watch only.',
            createdAtMs: Date.now(),
          });
          return { active: false, boundUrl: null };
        }
        return prev;
      });
    },
    [isRelayOwner, pushNotification],
  );

  const handleRelaySessionEnd = useCallback(
    (videoUrl: string) => {
      if (isRelayOwner) return;
      if (relayReleaseTimerRef.current !== null) {
        window.clearTimeout(relayReleaseTimerRef.current);
      }
      relayReleaseTimerRef.current = window.setTimeout(() => {
        relayReleaseTimerRef.current = null;
        setRelayPass((prev) => {
          if (!prev.active || prev.boundUrl !== videoUrl) return prev;
          return { active: false, boundUrl: null };
        });
      }, 700);
    },
    [isRelayOwner],
  );

  const recordWatchedItem = useCallback(
    (
      payload: InspectResult,
      sourceOrigin: 'horizon' | 'sodium' | 'rust' | 'extractor',
      posterOverride?: string,
    ) => {
      const targetUrl = (payload.finalUrl || payload.sourceUrl).slice(0, BLUEPRINT_LIMITS.urlMax);
      const itemId = urlToItemId(targetUrl);
      const title = (payload.pageTitle?.trim() || 'Untitled').slice(0, BLUEPRINT_LIMITS.titleMax);
      const siteName = (payload.siteName?.trim() || 'StreamFlix').slice(
        0,
        BLUEPRINT_LIMITS.siteNameMax,
      );
      const posterUrl = (
        posterOverride ||
        payload.images[0]?.url ||
        payload.videos[0]?.posterUrl ||
        ''
      ).slice(0, BLUEPRINT_LIMITS.urlMax);

      const nextEntry: HistoryEntry = {
        id: itemId,
        url: targetUrl,
        pageTitle: title,
        siteName,
        source: sourceOrigin,
        videoCount: payload.videos.length,
        imageCount: payload.images.length,
        thumbnailUrl: posterUrl || undefined,
        inspectedAt: Date.now(),
      };

      setHistory((prev) => {
        const deduped = prev.filter((item) => item.url !== nextEntry.url);
        const updated = [nextEntry, ...deduped].slice(0, 40);
        saveHistory(updated);
        return updated;
      });

      if (firebaseUser && profile) {
        const histDoc: Record<string, unknown> = {
          id: itemId,
          ownerId: firebaseUser.uid,
          url: targetUrl,
          title,
          siteName,
          source: sourceOrigin,
          videoCount: Math.min(1000, payload.videos.length),
          imageCount: Math.min(1000, payload.images.length),
          watchedAt: serverTimestamp(),
        };
        if (posterUrl) histDoc.posterUrl = posterUrl;

        void setDoc(doc(db, 'users', firebaseUser.uid, 'watchHistory', itemId), histDoc).catch(
          (err) => {
            try {
              handleFirestoreError(
                err,
                OperationType.WRITE,
                `users/${firebaseUser.uid}/watchHistory/${itemId}`,
              );
            } catch {
              // History still saved locally
            }
          },
        );

        if (profile.shareWatchHistory) {
          const sharedDoc: Record<string, unknown> = {
            id: itemId,
            ownerId: firebaseUser.uid,
            ownerUsername: profile.username,
            title,
            siteName,
            source: sourceOrigin,
            pageUrl: targetUrl,
            watchedAt: serverTimestamp(),
          };
          if (posterUrl) sharedDoc.posterUrl = posterUrl;

          void setDoc(doc(db, 'users', firebaseUser.uid, 'sharedWatches', itemId), sharedDoc).catch(
            (err) => {
              try {
                handleFirestoreError(
                  err,
                  OperationType.WRITE,
                  `users/${firebaseUser.uid}/sharedWatches/${itemId}`,
                );
              } catch {
                // Shared feed sync is best-effort
              }
            },
          );
        }
      }
    },
    [firebaseUser, profile],
  );

  const handleDeleteOneHistory = useCallback(
    async (entry: HistoryEntry) => {
      const itemId = entry.id || urlToItemId(entry.url);
      setHistory((prev) => {
        const next = prev.filter((item) => item.url !== entry.url && (item.id || '') !== itemId);
        saveHistory(next);
        return next;
      });

      if (firebaseUser) {
        try {
          await deleteDoc(doc(db, 'users', firebaseUser.uid, 'watchHistory', itemId));
        } catch (err) {
          try {
            handleFirestoreError(
              err,
              OperationType.DELETE,
              `users/${firebaseUser.uid}/watchHistory/${itemId}`,
            );
          } catch {
            // Best-effort cloud delete
          }
        }

        // Also clean up corresponding sharedWatches entry if any
        await deleteDoc(doc(db, 'users', firebaseUser.uid, 'sharedWatches', itemId)).catch(() => {
          // Ignore if not present
        });
      }
    },
    [firebaseUser],
  );

  const handleClearAllHistory = useCallback(async () => {
    const snapshot = [...history];
    setHistory([]);
    saveHistory([]);

    if (firebaseUser && snapshot.length > 0) {
      await Promise.all(
        snapshot.map(async (entry) => {
          const itemId = entry.id || urlToItemId(entry.url);
          try {
            await deleteDoc(doc(db, 'users', firebaseUser.uid, 'watchHistory', itemId));
          } catch (err) {
            try {
              handleFirestoreError(
                err,
                OperationType.DELETE,
                `users/${firebaseUser.uid}/watchHistory/${itemId}`,
              );
            } catch {
              // Best-effort cloud clear
            }
          }
          await deleteDoc(doc(db, 'users', firebaseUser.uid, 'sharedWatches', itemId)).catch(
            () => {},
          );
        }),
      );
    }
  }, [firebaseUser, history]);

  const inspectUrl = useCallback(
    async (rawTarget: string, preserveResume = false) => {
      const target = rawTarget.trim();
      if (!target) {
        setErrorMessage('Paste or enter a movie, casting, video, or webpage link first.');
        return;
      }

      if (!preserveResume) setInitialResumeTime(0);
      setSection('extractor');
      setUrlInput(target);
      setLoading(true);
      setErrorMessage(null);

      try {
        const payload = await safeFetchJson<InspectResult>(
          '/api/inspect',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: target }),
          },
          'Could not extract media from that link.',
        );

        setResult(payload);
        setActiveVideo(payload.videos[0] || null);
        setFilter(payload.videos.length === 0 && payload.images.length > 0 ? 'images' : 'all');

        recordWatchedItem(payload, 'extractor');
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to inspect link.');
      } finally {
        setLoading(false);
      }
    },
    [recordWatchedItem],
  );

  const inspectLiveUrl = useCallback(
    async (rawTarget: string) => {
      const target = rawTarget.trim();
      if (!target) {
        setLiveLinkError('Paste a webpage or direct stream URL first.');
        return;
      }

      setLiveLinkInput(target);
      setLiveLinkLoading(true);
      setLiveLinkError(null);
      setLiveResult(null);
      setLiveVideo(null);

      try {
        const payload = await safeFetchJson<InspectResult>(
          '/api/inspect',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: target }),
          },
          'StreamFlix could not inspect that link.',
        );

        setLiveResult(payload);

        if (payload.videos?.length) {
          setLiveVideo(payload.videos[0]);
          recordWatchedItem(payload, 'extractor');
        } else if (payload.embedCandidates?.length) {
          setLiveLinkError(
            'No top-level stream found yet — click an embedded player link below to scan inside it.',
          );
        } else {
          throw new Error(
            'No playable video stream was found on that page. Live links sometimes expire after the broadcast ends or block automated inspection.',
          );
        }
      } catch (err) {
        setLiveLinkError(err instanceof Error ? err.message : 'Unable to inspect this live link.');
      } finally {
        setLiveLinkLoading(false);
      }
    },
    [recordWatchedItem],
  );

  const handleLiveLinkSubmit = (e: FormEvent) => {
    e.preventDefault();
    void inspectLiveUrl(liveLinkInput);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void inspectUrl(urlInput);
  };

  const handlePasteClipboard = async () => {
    try {
      const clipText = await navigator.clipboard.readText();
      if (clipText.trim()) {
        setUrlInput(clipText.trim());
        void inspectUrl(clipText.trim());
      }
    } catch {
      setErrorMessage('Clipboard access was denied. Paste the link directly into the box.');
    }
  };

  const openCastForVideo = (video: ExtractedVideo, el?: HTMLVideoElement | null) => {
    setCastTargetVideo(video);
    if (el !== undefined) setVideoElement(el);
    setCastModalOpen(true);
  };

  const openWatchMode = (
    streamUrl: string,
    title: string,
    format?: ExtractedVideo['format'],
    ref?: string,
  ) => {
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set('watch', streamUrl);
    nextUrl.searchParams.set('title', title);
    nextUrl.searchParams.set('relay', effectiveUseRelay ? '1' : '0');
    if (format) nextUrl.searchParams.set('fmt', format);
    else nextUrl.searchParams.delete('fmt');
    if (ref) nextUrl.searchParams.set('ref', ref);
    else nextUrl.searchParams.delete('ref');
    window.history.pushState({}, '', nextUrl.toString());
    setWatchParams({ streamUrl, title, useRelay: effectiveUseRelay, format, ref });
  };

  const exitWatchMode = () => {
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.delete('watch');
    nextUrl.searchParams.delete('title');
    nextUrl.searchParams.delete('relay');
    nextUrl.searchParams.delete('fmt');
    nextUrl.searchParams.delete('ref');
    window.history.pushState({}, '', nextUrl.toString());
    setWatchParams(null);
  };

  const handlePlayFromHistoryOrFriend = (
    url: string,
    title?: string,
    source?: 'horizon' | 'sodium' | 'rust' | 'extractor',
    posterUrl?: string,
    resumeTime = 0,
  ) => {
    const cleanResume = resumeTime > 1 ? resumeTime : 0;
    setInitialResumeTime(cleanResume);
    if (source === 'horizon' || source === 'sodium' || source === 'rust') {
      setSection(source === 'rust' ? 'sports' : 'browse');
      setBrowsePlayRequest({
        url,
        title,
        source,
        posterUrl,
        resumeTime: cleanResume,
        nonce: Date.now(),
      });
    } else {
      void inspectUrl(url, cleanResume > 1);
    }
  };

  // Only surface Resume items saved from a previous app session (not the active launch)
  const visibleResumeItems = useMemo(
    () => resumeItems.filter((item) => item.sessionId !== APP_SESSION_ID),
    [resumeItems],
  );

  const watchLaterTitles = useMemo(
    () => watchLaterItems.map((i) => i.title),
    [watchLaterItems],
  );

  const watchLaterUrls = useMemo(
    () => new Set(watchLaterItems.map((i) => i.pageUrl)),
    [watchLaterItems],
  );

  const handleToggleWatchLater = useCallback(
    (item: Omit<CatalogItem, 'source'> & { source: CatalogSourceId | 'extractor' }) => {
      const id = makeSafeDocId('wl', item.pageUrl);
      setWatchLaterItems((prev) => {
        const exists = prev.some((x) => x.pageUrl === item.pageUrl || x.id === id);
        if (exists) {
          const next = prev.filter((x) => x.pageUrl !== item.pageUrl && x.id !== id);
          saveLocalWatchLater(next);
          if (firebaseUser) {
            void deleteWatchLaterCloud(firebaseUser.uid, id);
          }
          return next;
        }
        const entry: WatchLaterEntry = {
          id,
          title: item.title,
          subtitle: item.subtitle,
          source: item.source,
          kind: item.kind,
          pageUrl: item.pageUrl,
          posterUrl: item.posterUrl,
          addedAtMs: Date.now(),
        };
        const next = [entry, ...prev].slice(0, 60);
        saveLocalWatchLater(next);
        if (firebaseUser) {
          void upsertWatchLaterCloud(firebaseUser.uid, entry).catch(() => {});
        }
        return next;
      });
    },
    [firebaseUser],
  );

  const handleRemoveWatchLater = useCallback(
    (id: string) => {
      setWatchLaterItems((prev) => {
        const next = prev.filter((x) => x.id !== id);
        saveLocalWatchLater(next);
        return next;
      });
      if (firebaseUser) {
        void deleteWatchLaterCloud(firebaseUser.uid, id);
      }
    },
    [firebaseUser],
  );

  const handleProgressUpdate = useCallback(
    (meta: {
      key: string;
      title: string;
      pageUrl: string;
      streamUrl?: string;
      posterUrl?: string;
      source: CatalogSourceId | 'extractor';
      currentTime: number;
      duration: number;
    }) => {
      setResumeItems(saveResumeProgress(meta));
    },
    [],
  );

  const handleResumeItem = useCallback((item: ResumeWatchItem) => {
    handlePlayFromHistoryOrFriend(
      item.pageUrl,
      item.title,
      item.source,
      item.posterUrl,
      item.currentTime,
    );
  }, []);

  const handleDismissResume = useCallback((key: string) => {
    setResumeItems(removeResumeItem(key));
  }, []);

  const handleNowWatchingChange = useCallback(
    (
      entry: {
        title: string;
        source: CatalogSourceId | 'extractor';
        pageUrl: string;
        posterUrl?: string;
        isPlaying: boolean;
      } | null,
    ) => {
      const prev = lastNowWatchingRef.current;
      const sameState =
        (!prev && !entry) ||
        Boolean(
          prev &&
            entry &&
            prev.title === entry.title &&
            prev.pageUrl === entry.pageUrl &&
            prev.isPlaying === entry.isPlaying,
        );
      if (sameState) return;
      lastNowWatchingRef.current = entry;
      if (!firebaseUser) return;
      if (!entry) {
        void updateNowWatchingCloud(firebaseUser.uid, {
          title: prev?.title || 'Idle',
          source: prev?.source || 'horizon',
          pageUrl: prev?.pageUrl || '',
          posterUrl: prev?.posterUrl,
          isPlaying: false,
        });
      } else {
        void updateNowWatchingCloud(firebaseUser.uid, entry);
      }
    },
    [firebaseUser],
  );

  // Keep Now Watching presence alive with a heartbeat and clear it when going offline/backgrounded
  useEffect(() => {
    if (!firebaseUser) return;
    const uid = firebaseUser.uid;
    let hideTimer: number | null = null;

    const sendInactive = () => {
      const prev = lastNowWatchingRef.current;
      if (!prev || !prev.isPlaying) return;
      void updateNowWatchingCloud(uid, {
        title: prev.title || 'Idle',
        source: prev.source || 'horizon',
        pageUrl: prev.pageUrl || '',
        posterUrl: prev.posterUrl,
        isPlaying: false,
      });
    };

    const sendHeartbeat = () => {
      const current = lastNowWatchingRef.current;
      if (!current || !current.isPlaying || document.hidden) return;
      void updateNowWatchingCloud(uid, current);
    };

    const heartbeatId = window.setInterval(sendHeartbeat, 50_000);

    const onVisibilityChange = () => {
      if (hideTimer !== null) {
        window.clearTimeout(hideTimer);
        hideTimer = null;
      }
      if (document.hidden) {
        hideTimer = window.setTimeout(() => {
          sendInactive();
        }, 15_000);
      } else {
        sendHeartbeat();
      }
    };

    const onPageHide = () => {
      sendInactive();
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onPageHide);

    return () => {
      window.clearInterval(heartbeatId);
      if (hideTimer !== null) window.clearTimeout(hideTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onPageHide);
    };
  }, [firebaseUser]);

  const handleSavePrediction = useCallback(
    async (
      match: SportsMatchItem,
      homeScore: number,
      awayScore: number,
      goalScorers?: PredictedGoalEvent[],
      squadPredictions?: PlayerPredictionEntry[],
      homeFormation?: string,
      awayFormation?: string,
    ): Promise<{ ok: boolean; error?: string }> => {
      const matchDocId = makeSafeDocId('m', match.id);
      const cleanScorers = sanitizeGoalScorers(goalScorers);
      const cleanSquad = sanitizeSquadPredictions(squadPredictions);
      const localEntry: MatchPredictionEntry = {
        matchId: matchDocId,
        rawMatchId: match.id.slice(0, 64),
        ownerId: firebaseUser?.uid || 'local',
        ownerUsername: profile?.username || 'you',
        homeTeam: match.homeTeam,
        awayTeam: match.awayTeam,
        competition: match.competition,
        homeScore: Math.max(0, Math.min(30, Math.round(homeScore))),
        awayScore: Math.max(0, Math.min(30, Math.round(awayScore))),
        goalScorers: cleanScorers.length > 0 ? cleanScorers : undefined,
        squadPredictions: cleanSquad.length > 0 ? cleanSquad : undefined,
        homeFormation: homeFormation?.trim().slice(0, 20) || undefined,
        awayFormation: awayFormation?.trim().slice(0, 20) || undefined,
        startTime: match.startTime,
        updatedAtMs: Date.now(),
      };
      setPredictions((prev) => {
        const next = { ...prev, [matchDocId]: localEntry };
        saveLocalPredictions(next);
        return next;
      });
      if (firebaseUser && profile) {
        try {
          await savePredictionCloud(
            profile,
            match,
            homeScore,
            awayScore,
            cleanScorers,
            cleanSquad,
            homeFormation,
            awayFormation,
          );
          return { ok: true };
        } catch (err) {
          const msg = err instanceof Error ? err.message : '';
          return {
            ok: false,
            error: msg.includes('permission')
              ? 'Saved on this device, but cloud sync was denied.'
              : 'Saved on this device, but cloud sync failed. Check your connection.',
          };
        }
      }
      return { ok: true };
    },
    [firebaseUser, profile],
  );

  const handleExpandMiniPlayer = (liveTime?: number) => {
    if (!miniPlayer) return;
    const current = miniPlayer;
    const targetTime =
      typeof liveTime === 'number' && liveTime > 1 ? liveTime : current.startTime;
    setMiniPlayer(null);
    if (current.source === 'extractor' || current.source === 'rust' || !current.pageUrl) {
      setSection('extractor');
      setActiveVideo(current.video);
      setInitialResumeTime(targetTime);
      return;
    }
    handlePlayFromHistoryOrFriend(
      current.pageUrl,
      current.title || current.video.title,
      current.source,
      current.posterUrl || current.video.posterUrl,
      targetTime,
    );
  };

  if (asyncBoundaryError) {
    throw asyncBoundaryError;
  }

  if (watchParams) {
    return (
      <WatchReceiver
        streamUrl={watchParams.streamUrl}
        title={watchParams.title}
        initialUseRelay={watchParams.useRelay}
        initialFormat={watchParams.format}
        initialRef={watchParams.ref}
        onExitReceiver={exitWatchMode}
      />
    );
  }

  const desktopNavItems: Array<{ id: AppSection; label: string; badge?: number }> = [
    { id: 'browse', label: 'Browse' },
    { id: 'sports', label: 'Sports' },
    { id: 'party', label: 'Party', badge: activeInvitedWatchRooms.length },
    { id: 'friends', label: 'Friends', badge: unreadChatCount },
    { id: 'history', label: 'History' },
  ];

  const mobileNavItems: Array<{ id: AppSection; label: string; icon: typeof Home; badge?: number }> = [
    { id: 'browse', label: 'Browse', icon: Home },
    { id: 'sports', label: 'Sports', icon: Trophy },
    { id: 'friends', label: 'Friends', icon: Users, badge: unreadChatCount },
    { id: 'history', label: 'History', icon: Clock },
    { id: 'profile', label: 'Profile', icon: UserCircle2, badge: activeInvitedWatchRooms.length },
  ];

  const handleHeaderSearchClick = () => {
    if (activeWatchPartyRoomId) {
      setActiveWatchPartyRoomId(null);
    }
    if (section !== 'browse' && section !== 'sports') {
      setSection('browse');
    }
    setSearchOpenNonce((n) => n + 1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleTabNavigate = (targetTab: AppSection) => {
    if (activeWatchPartyRoomId) {
      setActiveWatchPartyRoomId(null);
      setInitialWatchPartyRoom(null);
    }
    if (targetTab === 'browse') {
      if (section === 'browse') {
        setBrowseHomeNonce((n) => n + 1);
      } else {
        setSection('browse');
      }
      return;
    }
    if (targetTab === 'sports') {
      if (section === 'sports') {
        setSportsHomeNonce((n) => n + 1);
      } else {
        setSection('sports');
      }
      return;
    }
    setSection(targetTab);
  };

  return (
    <div className="min-h-screen text-[var(--sv-text)] transition-colors duration-200">
      {/* Clean StreamFlix Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--sv-border)]/50 bg-[var(--sv-bg)]/90 px-4 py-3 backdrop-blur-md sm:px-6">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 sm:gap-8">
          <button
            type="button"
            onClick={() => handleTabNavigate('browse')}
            className="flex shrink-0 items-center gap-2 whitespace-nowrap text-left transition active:scale-[0.98]"
          >
            <BrandLogo size={28} className="shrink-0" />
            <span className="font-display text-lg font-extrabold tracking-tight whitespace-nowrap sm:text-xl">
              <span className="text-[var(--sv-text)]">Stream</span>
              <span className="text-[var(--sv-accent)]">Flix</span>
            </span>
          </button>

          {/* Desktop Clean Text Navigation */}
          <nav aria-label="Primary sections" className="hidden items-center gap-7 md:flex">
            {desktopNavItems.map((tab) => {
              const active = section === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleTabNavigate(tab.id)}
                  className={`relative inline-flex items-center gap-1.5 py-1.5 text-sm font-semibold whitespace-nowrap shrink-0 transition ${
                    active
                      ? 'text-[var(--sv-text)]'
                      : 'text-[var(--sv-muted)] hover:text-[var(--sv-text)]'
                  }`}
                >
                  <span>{tab.label}</span>
                  {typeof tab.badge === 'number' && tab.badge > 0 && (
                    <span className="inline-flex min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[10px] leading-4 font-bold text-white tabular-nums">
                      {tab.badge > 99 ? '99+' : tab.badge}
                    </span>
                  )}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute right-0 -bottom-[13px] left-0 h-0.5 rounded-full bg-[var(--sv-accent)]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Action Cluster: Search + Alerts + Settings + Profile Avatar */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <div className="hidden lg:flex">
              <PWAInstallButton onOpenGuide={() => setInstallGuideOpen(true)} />
            </div>

            <button
              type="button"
              onClick={handleHeaderSearchClick}
              aria-label="Search movies or sports"
              title="Search"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--sv-border)] bg-[var(--sv-surface)] text-[var(--sv-text)] transition hover:border-[var(--sv-accent)] hover:text-[var(--sv-accent)] active:scale-[0.95] sm:h-10 sm:w-10"
            >
              <Search className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
            </button>

            <NotificationBell
              notifications={notifications}
              unreadCount={unreadCount}
              browserPermission={browserPermission}
              favoriteTeamsCount={favoriteTeams.length}
              onRequestBrowserPermission={handleRequestBrowserPermission}
              onSyncPermission={handleSyncPermission}
              onSelectNotification={handleOpenNotification}
              onDismissNotification={(id) =>
                setNotifications((prev) => prev.filter((n) => n.id !== id))
              }
              onMarkAllRead={() =>
                setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
              }
              onClearAll={() => setNotifications([])}
            />

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Open settings"
              title="Settings"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--sv-border)] bg-[var(--sv-surface)] text-[var(--sv-muted)] transition hover:border-[var(--sv-accent)] hover:text-[var(--sv-text)] active:scale-[0.95] sm:h-10 sm:w-10"
            >
              <Settings className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (activeWatchPartyRoomId) {
                  setActiveWatchPartyRoomId(null);
                  setInitialWatchPartyRoom(null);
                }
                setSection('profile');
              }}
              aria-label={profile ? `Open profile (@${profile.username})` : 'Open profile'}
              title={profile ? `@${profile.username}` : 'Account & Menu'}
              className={`relative inline-flex aspect-square h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 bg-[var(--sv-surface)] p-0 transition active:scale-[0.95] sm:h-10 sm:w-10 ${
                section === 'profile'
                  ? 'border-[var(--sv-accent)]'
                  : 'border-[var(--sv-accent)]/75 hover:border-[var(--sv-accent)]'
              }`}
            >
              {profile ? (
                <UserAvatar
                  src={profile.avatarData}
                  name={profile.displayName}
                  size="sm"
                  className="!h-full !w-full border-0"
                />
              ) : (
                <UserCircle2 className="h-5 w-5 text-[var(--sv-text)]" />
              )}
              {activeInvitedWatchRooms.length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-[var(--sv-bg)]" />
              )}
            </button>

            {section === 'extractor' && activeVideo && (
              <button
                type="button"
                onClick={() => openCastForVideo(activeVideo, videoElement)}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[var(--sv-accent)] px-3.5 text-xs font-semibold whitespace-nowrap text-[var(--sv-accent-fg)] transition hover:bg-[var(--sv-accent-hover)] active:scale-[0.97]"
              >
                <Tv className="h-3.5 w-3.5" />
                <span>Cast</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 px-4 pt-4 pb-24 sm:px-6 sm:pt-6 md:pb-12">
        {/* Active Watch Party Full Theater View */}
        {activeWatchPartyRoomId && profile && !needsUsernameSetup ? (
          <WatchPartyView
            roomId={activeWatchPartyRoomId}
            initialRoom={initialWatchPartyRoom}
            profile={profile}
            acceptedFriendships={acceptedFriendships}
            useRelay={effectiveUseRelay}
            theaterGlow={settings.theaterGlow}
            defaultPlaybackRate={settings.defaultPlaybackRate}
            onToggleRelay={handleToggleRelay}
            onRelaySessionBind={handleRelaySessionBind}
            onRelaySessionEnd={handleRelaySessionEnd}
            onOpenCast={openCastForVideo}
            onVideoElementReady={setVideoElement}
            onNowWatchingChange={handleNowWatchingChange}
            onLeave={() => {
              setActiveWatchPartyRoomId(null);
              setInitialWatchPartyRoom(null);
            }}
          />
        ) : (
          <>
        {/* SECTION 1 (MAIN): Movies (Horizon/Sodium via Settings) & Sports (Rust) — kept mounted so active movies stay saved across tab switches */}
        <div className={section === 'browse' || section === 'sports' ? 'sv-fade-up space-y-5' : 'hidden'}>
          <BrowseSection
            mode={section === 'sports' ? 'sports' : 'movies'}
            isVisible={section === 'browse' || section === 'sports'}
            movieSource={settings.movieSource || 'horizon'}
            searchOpenNonce={searchOpenNonce}
            browseHomeNonce={browseHomeNonce}
            sportsHomeNonce={sportsHomeNonce}
            onOpenSettings={() => setSettingsOpen(true)}
            useRelay={effectiveUseRelay}
            theaterGlow={settings.theaterGlow}
            defaultPlaybackRate={settings.defaultPlaybackRate}
            onToggleRelay={handleToggleRelay}
            onRelaySessionBind={handleRelaySessionBind}
            onRelaySessionEnd={handleRelaySessionEnd}
            onOpenCast={openCastForVideo}
            onVideoElementReady={setVideoElement}
            onRecordHistory={recordWatchedItem}
            onOpenInExtractor={(url) => void inspectUrl(url)}
            onOpenHistory={() => setSection('history')}
            onShareMovieToChat={(title, url) => {
              setPendingShareMovie({ title, url });
              setSection('friends');
            }}
            onStartWatchParty={(seed) => {
              if (!firebaseUser || !profile || needsUsernameSetup) {
                setAuthModalOpen(true);
                return;
              }
              setWatchPartySeed(seed);
            }}
            favoriteTeams={favoriteTeams}
            onToggleFavoriteTeam={handleToggleFavoriteTeam}
            favoriteLeagues={favoriteLeagues}
            onToggleFavoriteLeague={handleToggleFavoriteLeague}
            favoritePlayers={favoritePlayers}
            onToggleFavoritePlayer={handleToggleFavoritePlayer}
            rustPreferences={rustPreferences}
            onUpdateRustPreferences={handleUpdateRustPreferences}
            browserPermission={browserPermission}
            onRequestBrowserPermission={handleRequestBrowserPermission}
            externalPlayRequest={browsePlayRequest}
            onConsumeExternalPlayRequest={() => setBrowsePlayRequest(null)}
            externalRustMatchRequest={externalRustMatchRequest}
            onConsumeExternalRustMatchRequest={() => setExternalRustMatchRequest(null)}
            resumeItems={visibleResumeItems}
            onResumeItem={handleResumeItem}
            onDismissResume={handleDismissResume}
            watchLaterUrls={watchLaterUrls}
            onToggleWatchLater={handleToggleWatchLater}
            onMinimizeToMini={(video, currentTime) => {
              const nw = lastNowWatchingRef.current;
              setMiniPlayer({
                video,
                startTime: currentTime,
                pageUrl: nw?.pageUrl,
                title: nw?.title || video.title,
                source: nw?.source || 'horizon',
                posterUrl: nw?.posterUrl || video.posterUrl,
              });
            }}
            onProgressUpdate={handleProgressUpdate}
            initialResumeTime={initialResumeTime}
            onNowWatchingChange={handleNowWatchingChange}
            predictions={predictions}
            friendPredictions={friendPredictions}
            onSavePrediction={handleSavePrediction}
            history={history}
            watchLaterTitles={watchLaterTitles}
          />
        </div>

        {section !== 'browse' && section !== 'sports' && (
        <div key={section} className="sv-fade-up space-y-5">
        {/* SECTION 2: Link Extractor & Live Links — 2-Column Bento Command Deck */}
        {section === 'extractor' && (
          <>
            <button
              type="button"
              onClick={() => setSection('browse')}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--sv-border)] bg-[var(--sv-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--sv-text)] transition hover:border-[var(--sv-accent)] hover:text-[var(--sv-accent)] active:scale-[0.97]"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>Back</span>
            </button>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-stretch">
              {/* Primary Link Extractor */}
              <section className="sv-glass relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[var(--sv-border)] p-5 sm:p-6 lg:col-span-7">
                {activeBanner.imageUrl && (
                  <>
                    <img
                      src={activeBanner.imageUrl}
                      alt=""
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 right-0 h-full w-48 object-cover opacity-20 sm:w-64 sm:opacity-25"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0"
                      style={{
                        background:
                          'linear-gradient(90deg, var(--sv-surface) 0%, var(--sv-surface) 58%, transparent 100%)',
                      }}
                    />
                  </>
                )}

                <div className="relative z-10">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h1 className="font-display text-xl font-bold tracking-tight text-[var(--sv-text)] sm:text-2xl">
                        Link Extractor
                      </h1>
                      <p className="mt-0.5 text-xs text-[var(--sv-muted)]">
                        Pull clean streams &amp; media from any URL
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setHelpOpen((open) => !open)}
                      aria-expanded={helpOpen}
                      aria-label={helpOpen ? 'Hide help' : 'Show help'}
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--sv-border)] bg-[var(--sv-bg)]/80 text-[var(--sv-muted)] transition hover:border-[var(--sv-accent)] hover:text-[var(--sv-accent)] active:scale-[0.97]"
                      title="How StreamFlix works"
                    >
                      <CircleHelp className="h-4 w-4" />
                    </button>
                  </div>

                  <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
                    <div className="relative flex-1">
                      <Link2 className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--sv-muted)]" />
                      <input
                        type="text"
                        inputMode="url"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        value={urlInput}
                        onChange={(e) => setUrlInput(e.target.value)}
                        placeholder="Paste any video or stream link (https://…)"
                        aria-label="Media or webpage link"
                        className="w-full rounded-xl border border-[var(--sv-border)] bg-[var(--sv-bg)]/90 py-3 pr-24 pl-10 font-mono text-xs text-[var(--sv-text)] placeholder:text-[var(--sv-muted)]/70 focus:border-[var(--sv-accent)] focus:outline-none sm:text-sm"
                      />
                      <div className="absolute top-1/2 right-2 flex -translate-y-1/2 items-center gap-1">
                        {urlInput && (
                          <button
                            type="button"
                            onClick={() => setUrlInput('')}
                            className="rounded-lg p-1.5 text-[var(--sv-muted)] hover:bg-[var(--sv-surface-2)] hover:text-[var(--sv-text)]"
                            aria-label="Clear link"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handlePasteClipboard}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--sv-border)] bg-[var(--sv-surface)] px-2.5 py-1 text-xs font-medium text-[var(--sv-text)] transition hover:border-[var(--sv-accent)] active:scale-[0.97]"
                          title="Paste link from clipboard"
                        >
                          <ClipboardPaste className="h-3 w-3" />
                          <span>Paste</span>
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={loading}
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--sv-accent)] px-5 py-3 text-sm font-semibold whitespace-nowrap text-[var(--sv-accent-fg)] transition hover:bg-[var(--sv-accent-hover)] active:scale-[0.97] disabled:opacity-60"
                    >
                      {loading ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Scanning…</span>
                        </>
                      ) : (
                        <>
                          <span>Fetch</span>
                          <ArrowRight className="h-4 w-4" />
                        </>
                      )}
                    </button>
                  </form>

                  {helpOpen && (
                    <div className="sv-msg-in mt-3 rounded-xl border border-[var(--sv-border)] bg-[var(--sv-bg)]/85 px-4 py-3 text-xs leading-relaxed text-[var(--sv-muted)]">
                      Paste any video, embed, or stream link (MP4, WebM, HLS) and tap{' '}
                      <span className="font-semibold text-[var(--sv-text)]">Fetch</span>. Then hit{' '}
                      <span className="font-semibold text-[var(--sv-text)]">Party</span> to watch
                      with friends or{' '}
                      <span className="font-semibold text-[var(--sv-text)]">Cast</span> to send it
                      to a TV.
                    </div>
                  )}

                  {settings.showSampleLinks && (
                    <div className="mt-3.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-[var(--sv-muted)]">
                      <span>Try:</span>
                      {SAMPLE_LINKS.map((sample, idx) => (
                        <span key={sample.url} className="inline-flex items-center gap-2.5">
                          {idx > 0 && <span aria-hidden="true">·</span>}
                          <button
                            type="button"
                            onClick={() => void inspectUrl(sample.url)}
                            disabled={loading}
                            className="font-medium text-[var(--sv-text)]/85 underline-offset-4 transition hover:text-[var(--sv-accent)] hover:underline disabled:opacity-50"
                          >
                            {sample.label}
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  {errorMessage && (
                    <div className="mt-3.5 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-400">
                      {errorMessage}
                    </div>
                  )}
                </div>
              </section>

              {/* Direct Live Links Deck */}
              <section className="sv-glass flex flex-col justify-between rounded-2xl border border-[var(--sv-border)] p-5 sm:p-6 lg:col-span-5">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-lg font-bold tracking-tight text-[var(--sv-text)]">
                      Live Links
                    </h2>
                    <span className="font-mono text-[10px] font-semibold tracking-wider whitespace-nowrap text-[var(--sv-accent)] uppercase">
                      HLS · MP4 · Embed
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--sv-muted)]">
                    Direct match pages or live .m3u8 feeds
                  </p>
                </div>

                <form onSubmit={handleLiveLinkSubmit} className="mt-4 flex flex-col gap-2.5">
                  <input
                    type="text"
                    inputMode="url"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={liveLinkInput}
                    onChange={(e) => setLiveLinkInput(e.target.value)}
                    placeholder="Live stream page or .m3u8 URL"
                    aria-label="Direct live stream URL"
                    className="w-full rounded-xl border border-[var(--sv-border)] bg-[var(--sv-bg)]/90 px-3.5 py-3 font-mono text-xs text-[var(--sv-text)] placeholder:text-[var(--sv-muted)]/70 focus:border-[var(--sv-accent)] focus:outline-none sm:text-sm"
                  />
                  <button
                    type="submit"
                    disabled={liveLinkLoading}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--sv-accent)]/50 bg-[var(--sv-accent-soft)] px-4 py-2.5 text-sm font-semibold whitespace-nowrap text-[var(--sv-text)] transition hover:bg-[var(--sv-accent)] hover:text-[var(--sv-accent-fg)] active:scale-[0.97] disabled:opacity-60"
                  >
                    {liveLinkLoading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" /> Checking…
                      </>
                    ) : (
                      <>
                        <span>Open Live Stream</span>
                        <ArrowRight className="h-4 w-4" />
                      </>
                    )}
                  </button>
                </form>

                {liveLinkError && (
                  <p
                    role="alert"
                    className="mt-3 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-400"
                  >
                    {liveLinkError}
                  </p>
                )}
              </section>
            </div>

            {/* Full-Width Live Stream Theater (outside the 5-col Bento card) */}
            {liveVideo && (
              <section className="rounded-2xl border border-[var(--sv-border)] bg-[var(--sv-surface)]/95 p-4 sm:p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <p className="truncate font-display text-sm font-semibold text-[var(--sv-text)]">
                      {liveResult?.pageTitle || liveVideo.title}
                    </p>
                    {liveResult && liveResult.videos.length > 1 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {liveResult.videos.slice(0, 6).map((vid, idx) => {
                          const selected = vid.id === liveVideo.id;
                          return (
                            <button
                              key={vid.id}
                              type="button"
                              onClick={() => setLiveVideo(vid)}
                              className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] font-semibold whitespace-nowrap transition active:scale-[0.97] ${
                                selected
                                  ? 'border-[var(--sv-accent)] bg-[var(--sv-accent)] text-[var(--sv-accent-fg)]'
                                  : 'border-[var(--sv-border)] bg-[var(--sv-bg)]/80 text-[var(--sv-muted)] hover:text-[var(--sv-text)]'
                              }`}
                            >
                              Stream {idx + 1} · {vid.format.toUpperCase()}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setLiveVideo(null);
                      setLiveResult(null);
                    }}
                    className="shrink-0 rounded-xl border border-[var(--sv-border)] bg-[var(--sv-bg)]/70 px-3 py-1.5 text-xs font-medium whitespace-nowrap text-[var(--sv-muted)] transition hover:border-[var(--sv-accent)] hover:text-[var(--sv-text)] active:scale-[0.97]"
                  >
                    Close
                  </button>
                </div>
                <VideoTheater
                  video={liveVideo}
                  useRelay={effectiveUseRelay}
                  theaterGlow={settings.theaterGlow}
                  defaultPlaybackRate={settings.defaultPlaybackRate}
                  initialTime={initialResumeTime}
                  onToggleRelay={handleToggleRelay}
                  onRelaySessionBind={handleRelaySessionBind}
                  onRelaySessionEnd={handleRelaySessionEnd}
                  onOpenCast={(el) => openCastForVideo(liveVideo, el)}
                  onVideoElementReady={setVideoElement}
                  onMinimizeToMini={(curTime) => {
                    setMiniPlayer({
                      video: liveVideo,
                      startTime: curTime,
                      pageUrl: liveResult?.finalUrl,
                      title: liveResult?.pageTitle || liveVideo.title,
                      source: 'extractor',
                      posterUrl: liveVideo.posterUrl,
                    });
                    setLiveVideo(null);
                  }}
                  onOpenWatchParty={() => {
                    if (!firebaseUser || !profile || needsUsernameSetup) {
                      setAuthModalOpen(true);
                      return;
                    }
                    setWatchPartySeed({
                      title: liveResult?.pageTitle || liveVideo.title || 'Live Watch Party',
                      streamUrl: liveVideo.url,
                      pageUrl: liveResult?.finalUrl || undefined,
                      posterUrl: liveVideo.posterUrl,
                      source: 'extractor',
                      playbackKind: 'video',
                      format:
                        liveVideo.format === 'mp4' || liveVideo.format === 'webm'
                          ? liveVideo.format
                          : 'hls',
                    });
                  }}
                />
              </section>
            )}

            {liveResult && liveResult.embedCandidates.length > 0 && (
              <section className="sv-glass rounded-2xl border border-[var(--sv-border)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[var(--sv-text)]">
                    Embedded Hosts
                  </p>
                  <span className="text-[11px] text-[var(--sv-muted)]">
                    Tap to inspect deeper
                  </span>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {liveResult.embedCandidates.slice(0, 6).map((embedUrl) => {
                    let hostLabel = embedUrl;
                    try {
                      hostLabel = new URL(embedUrl).hostname;
                    } catch {
                      // fallback
                    }
                    return (
                      <button
                        key={embedUrl}
                        type="button"
                        onClick={() => void inspectLiveUrl(embedUrl)}
                        className="max-w-xs truncate rounded-xl border border-[var(--sv-border)] bg-[var(--sv-bg)]/80 px-3 py-1.5 font-mono text-xs text-[var(--sv-text)] transition hover:border-[var(--sv-accent)] active:scale-[0.97]"
                        title={embedUrl}
                      >
                        {hostLabel}
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Loading Skeleton */}
            {loading && (
              <div className="space-y-4">
                <div className="h-16 animate-pulse rounded-2xl border border-[var(--sv-border)] bg-[var(--sv-surface)]/80" />
                <div className="aspect-video animate-pulse rounded-2xl border border-[var(--sv-border)] bg-[var(--sv-surface)]/80" />
              </div>
            )}

            {/* Active Inspection Results */}
            {!loading && result && (
              <>
                <section className="sv-glass flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--sv-border)] px-5 py-4">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-display text-base font-semibold text-[var(--sv-text)]">
                      {result.pageTitle}
                    </div>
                    {result.description && (
                      <p className="mt-0.5 line-clamp-1 text-xs text-[var(--sv-muted)]">
                        {result.description}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-xs text-[var(--sv-muted)] tabular-nums">
                    <span className="text-[var(--sv-accent)]">{result.videos.length} video{result.videos.length === 1 ? '' : 's'}</span>
                    <span>·</span>
                    <span>{result.images.length} img</span>
                    <span>·</span>
                    <span className="text-emerald-400">
                      {result.blockedAdsCount} blocked
                    </span>
                  </div>
                </section>

                {activeVideo && (
                  <VideoTheater
                    video={activeVideo}
                    useRelay={effectiveUseRelay}
                    theaterGlow={settings.theaterGlow}
                    defaultPlaybackRate={settings.defaultPlaybackRate}
                    onToggleRelay={handleToggleRelay}
                    onRelaySessionBind={handleRelaySessionBind}
                    onRelaySessionEnd={handleRelaySessionEnd}
                    onOpenCast={(el) => openCastForVideo(activeVideo, el)}
                    onVideoElementReady={setVideoElement}
                    initialTime={initialResumeTime}
                    onMinimizeToMini={(curTime) => {
                      setMiniPlayer({
                        video: activeVideo,
                        startTime: curTime,
                        pageUrl: result.finalUrl,
                        title: result.pageTitle || activeVideo.title,
                        source: 'extractor',
                        posterUrl: activeVideo.posterUrl,
                      });
                      setActiveVideo(null);
                    }}
                    onProgressUpdate={(curTime, dur) => {
                      handleProgressUpdate({
                        key: result.finalUrl || activeVideo.url,
                        title: result.pageTitle || activeVideo.title,
                        pageUrl: result.finalUrl || activeVideo.url,
                        streamUrl: activeVideo.url,
                        posterUrl: activeVideo.posterUrl,
                        source: 'extractor',
                        currentTime: curTime,
                        duration: dur,
                      });
                    }}
                    onOpenWatchParty={() => {
                      if (!firebaseUser || !profile || needsUsernameSetup) {
                        setAuthModalOpen(true);
                        return;
                      }
                      setWatchPartySeed({
                        title: result.pageTitle || activeVideo.title || 'Watch Party',
                        streamUrl: activeVideo.url,
                        pageUrl: result.finalUrl || undefined,
                        posterUrl: activeVideo.posterUrl,
                        source: 'extractor',
                        playbackKind: 'video',
                        format:
                          activeVideo.format === 'mp4' || activeVideo.format === 'webm'
                            ? activeVideo.format
                            : 'hls',
                      });
                    }}
                  />
                )}

                {result.embedCandidates.length > 0 && (
                  <section className="rounded-xl border border-[var(--sv-border)] bg-[var(--sv-surface)] p-4">
                    <div>
                      <h2 className="font-display text-sm font-semibold text-[var(--sv-text)]">
                        Detected Embedded Player Sources
                      </h2>
                      <p className="text-xs text-[var(--sv-muted)]">
                        Click any clean sub-link below to scan deeper without loading page ads.
                      </p>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {result.embedCandidates.map((embedUrl) => (
                        <button
                          key={embedUrl}
                          type="button"
                          onClick={() => void inspectUrl(embedUrl)}
                          className="max-w-xs truncate rounded-lg border border-[var(--sv-border)] bg-[var(--sv-bg)] px-3 py-1.5 font-mono text-xs text-[var(--sv-text)] transition hover:border-[var(--sv-accent)]"
                          title={embedUrl}
                        >
                          Inspect {new URL(embedUrl).hostname}
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {result.videos.length > 0 || result.images.length > 0 ? (
                  <MediaGallery
                    videos={result.videos}
                    images={result.images}
                    activeVideoId={activeVideo?.id || null}
                    filter={filter}
                    onFilterChange={setFilter}
                    onSelectVideo={(vid) => {
                      setActiveVideo(vid);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    onCastVideo={(vid) => openCastForVideo(vid)}
                  />
                ) : (
                  <section className="rounded-xl border border-[var(--sv-border)] bg-[var(--sv-surface)] px-6 py-10 text-center">
                    <p className="text-sm font-medium text-[var(--sv-text)]">
                      No playable media streams or images were exposed in the page markup.
                    </p>
                    <p className="mt-1 text-xs text-[var(--sv-muted)]">
                      Some websites gate video behind interactive CAPTCHA challenges, login
                      sessions, or DRM encryption. If an embedded player link appeared above, click
                      it to scan deeper.
                    </p>
                  </section>
                )}
              </>
            )}
          </>
        )}

        {/* Dedicated Watch Party Section */}
        {section === 'party' && (
          <WatchPartyHub
            profile={profile}
            needsUsernameSetup={needsUsernameSetup}
            invitedRooms={activeInvitedWatchRooms}
            nowMs={inviteNowMs}
            onJoinWatchParty={(roomId) => {
              if (!firebaseUser || !profile || needsUsernameSetup) {
                setAuthModalOpen(true);
                return;
              }
              setInitialWatchPartyRoom(null);
              setActiveWatchPartyRoomId(roomId);
            }}
            onOpenAuth={() => setAuthModalOpen(true)}
            onGoToBrowse={() => setSection('browse')}
            onBack={() => setSection('browse')}
          />
        )}

        {/* SECTION 3: Friends, Chat & Movies Watched by Friends */}
        {section === 'friends' && (
          <FriendsSection
            firebaseUser={firebaseUser}
            authReady={authReady}
            profile={profile}
            needsUsernameSetup={needsUsernameSetup}
            onProfileChange={(next) => {
              setProfile((prev) =>
                next
                  ? {
                      ...next,
                      avatarData:
                        'avatarData' in next
                          ? next.avatarData
                          : prev?.uid === next.uid
                            ? prev.avatarData
                            : undefined,
                    }
                  : null,
              );
              setNeedsUsernameSetup(false);
            }}
            onWatchSharedMovie={(url, title, source, posterUrl) =>
              handlePlayFromHistoryOrFriend(url, title, source, posterUrl)
            }
            pendingShareMovie={pendingShareMovie}
            onClearPendingShareMovie={() => setPendingShareMovie(null)}
            initialFriendshipId={pendingFriendshipId}
            onClearInitialFriendshipId={() => setPendingFriendshipId(null)}
            onActiveFriendshipChange={(fid) => {
              activeChatFriendshipIdRef.current = fid;
            }}
            invitedRooms={activeInvitedWatchRooms}
            onJoinWatchParty={(roomId) => {
              if (!firebaseUser || !profile || needsUsernameSetup) {
                setAuthModalOpen(true);
                return;
              }
              setActiveWatchPartyRoomId(roomId);
            }}
            history={history}
            favoriteTeamsCount={favoriteTeams.length}
            watchLaterItems={watchLaterItems}
            watchLaterUrls={watchLaterUrls}
            onToggleWatchLater={handleToggleWatchLater}
            onRemoveWatchLater={handleRemoveWatchLater}
            onShareWatchLater={(title, url) => {
              setPendingShareMovie({ title, url });
            }}
            onOpenSports={() => setSection('sports')}
            myPredictions={predictions}
            onPreviewReviewPrank={() => {
              if (!profile) return;
              setActiveReviewPrank({
                id: `preview_${Date.now()}`,
                senderId: profile.uid,
                senderUsername: profile.username,
                recipientUid: profile.uid,
                recipientUsername: profile.username,
                prompt: "Preview: How's StreamFlix looking?",
                status: 'pending',
                createdAtMs: Date.now(),
              });
            }}
          />
        )}

        {/* SECTION 4: Watch History with 1-by-1 removal */}
        {section === 'history' && (
          <HistorySection
            history={history}
            resumeItems={visibleResumeItems}
            isSignedIn={Boolean(firebaseUser && profile)}
            onPlayEntry={(entry) =>
              handlePlayFromHistoryOrFriend(
                entry.url,
                entry.pageTitle,
                entry.source,
                entry.thumbnailUrl,
              )
            }
            onResumeItem={handleResumeItem}
            onDismissResume={handleDismissResume}
            onDeleteOne={(entry) => void handleDeleteOneHistory(entry)}
            onClearAll={() => void handleClearAllHistory()}
            onShareMovie={(title, url) => {
              setPendingShareMovie({ title, url });
              setSection('friends');
            }}
            onGoToBrowse={() => setSection('browse')}
            onBack={() => setSection('browse')}
          />
        )}
        {/* SECTION 5: Profile Hub (Account, Editing, Privacy, Badges, Tools) */}
        {section === 'profile' && (
          <ProfileSection
            profile={profile}
            needsUsernameSetup={needsUsernameSetup}
            activePartyInvites={activeInvitedWatchRooms.length}
            unreadFriendsCount={unreadChatCount}
            history={history}
            favoriteTeamsCount={favoriteTeams.length}
            myPredictions={predictions}
            onProfileChange={(next) => {
              setProfile((prev) =>
                next
                  ? {
                      ...next,
                      avatarData:
                        'avatarData' in next
                          ? next.avatarData
                          : prev?.uid === next.uid
                            ? prev.avatarData
                            : undefined,
                    }
                  : null,
              );
              setNeedsUsernameSetup(false);
            }}
            onOpenAuth={() => setAuthModalOpen(true)}
            onOpenParty={() => setSection('party')}
            onOpenExtractor={() => setSection('extractor')}
            onOpenFriends={() => setSection('friends')}
            onOpenHistory={() => setSection('history')}
            onOpenSupport={() => setSupportOpen(true)}
            onOpenInstallGuide={() => setInstallGuideOpen(true)}
            onBack={() => setSection('browse')}
          />
        )}
        </div>
        )}
          </>
        )}
      </main>

      {/* Docked Bottom Navigation Bar (matches Netflix / Prime mockup; auto-hides in fullscreen) */}
      {!activeWatchPartyRoomId && (
        <nav
          aria-label="Mobile sections"
          className="sv-mobile-dock fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-[var(--sv-border)]/80 bg-[var(--sv-bg)]/95 px-1 pt-1 pb-[max(0.45rem,env(safe-area-inset-bottom))] backdrop-blur-md md:hidden"
        >
          {mobileNavItems.map((tab) => {
            const Icon = tab.icon;
            const active = section === tab.id;
            const showDot = typeof tab.badge === 'number' && tab.badge > 0;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleTabNavigate(tab.id)}
                className={`relative flex min-h-[48px] flex-col items-center justify-center gap-1 px-1 py-1 text-[10px] font-semibold tracking-wide whitespace-nowrap transition active:scale-[0.95] ${
                  active
                    ? 'text-[var(--sv-accent)]'
                    : 'text-[var(--sv-muted)] hover:text-[var(--sv-text)]'
                }`}
              >
                <Icon className="h-5 w-5 shrink-0" />
                <span>{tab.label}</span>
                {showDot && (
                  <span className="absolute top-1 right-3 inline-flex min-w-[15px] items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[9px] font-bold leading-4 text-white tabular-nums">
                    {tab.badge && tab.badge > 9 ? '9+' : tab.badge}
                  </span>
                )}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute right-4 bottom-0 left-4 h-0.5 rounded-full bg-[var(--sv-accent)]"
                  />
                )}
              </button>
            );
          })}
        </nav>
      )}

      {/* Sign In Modal */}
      <AuthModal
        isOpen={authModalOpen}
        onClose={() => {
          setAuthModalOpen(false);
          setAuthRedirectError(null);
        }}
        firebaseUser={firebaseUser}
        profile={profile}
        needsUsernameSetup={needsUsernameSetup}
        externalError={authRedirectError}
        onNeedsUsernameSetup={() => setNeedsUsernameSetup(true)}
        onProfileReady={(next) => {
          setProfile((prev) => ({
            ...next,
            avatarData:
              'avatarData' in next
                ? next.avatarData
                : prev?.uid === next.uid
                  ? prev.avatarData
                  : undefined,
          }));
          setAuthRedirectError(null);
          setNeedsUsernameSetup(false);
          setAuthModalOpen(false);
        }}
      />

      {/* Settings Drawer */}
      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={handleUpdateSettings}
        onOpenInstallGuide={() => setInstallGuideOpen(true)}
        onOpenSupport={() => setSupportOpen(true)}
        onCheckForUpdates={handleManualUpdateCheck}
        profile={profile}
        onUpdateAvatar={(nextAvatar) =>
          setProfile((prev) => (prev ? { ...prev, avatarData: nextAvatar } : prev))
        }
        isOwner={isRelayOwner}
        ownerUid={firebaseUser?.uid || null}
        effectiveUseRelay={effectiveUseRelay}
        relayPassArmed={!isRelayOwner && relayPass.active && !relayPass.boundUrl}
        onRequestRelayToggle={handleSettingsRelayToggle}
      />

      {/* One-Time Relay Access Code Modal */}
      <RelayCodeModal
        isOpen={relayCodeModalOpen}
        onClose={() => setRelayCodeModalOpen(false)}
        userUid={firebaseUser?.uid || null}
        onRequireSignIn={() => setAuthModalOpen(true)}
        onRedeemed={(redeemedCode) => {
          const boundUrl = pendingRelayVideoUrlRef.current;
          pendingRelayVideoUrlRef.current = null;
          setRelayPass({ active: true, boundUrl });
          setRelayCodeModalOpen(false);
          pushNotification({
            id: `relay_ok_${redeemedCode}`,
            kind: 'system',
            title: 'Server Relay unlocked (1 watch)',
            body: boundUrl
              ? 'Playing this stream via Server Relay. Returns to Direct mode afterward.'
              : 'Your next video will play via Server Relay, then return to Direct mode.',
            createdAtMs: Date.now(),
          });
        }}
      />

      {/* Support QR Modal */}
      <SupportModal
        isOpen={supportOpen}
        onClose={() => setSupportOpen(false)}
      />

      {/* Cast Modal */}
      {castTargetVideo && (
        <CastModal
          isOpen={castModalOpen}
          onClose={() => setCastModalOpen(false)}
          video={castTargetVideo}
          useRelay={effectiveUseRelay}
          videoElement={videoElement}
          onOpenWatchMode={openWatchMode}
        />
      )}

      {/* PWA Install Guide */}
      <PWAInstallGuideModal
        isOpen={installGuideOpen}
        onClose={() => setInstallGuideOpen(false)}
      />

      {/* Floating In-App Notification Toasts */}
      <NotificationToasts
        toasts={toasts}
        onOpen={handleOpenNotification}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />

      {/* Persistent One-Tap Watch Party Invite Card */}
      {floatingInviteRoom && firebaseUser && (() => {
        const { room, key } = floatingInviteRoom;
        const expiryMs = getWatchInviteExpiryMs(room, firebaseUser.uid);
        const remainingMs = Math.max(0, expiryMs - inviteNowMs);
        const pct = Math.max(0, Math.min(100, (remainingMs / WATCH_INVITE_TTL_MS) * 100));
        return (
          <div
            role="status"
            aria-live="polite"
            className="sv-sheet-up fixed right-3 bottom-20 z-40 w-[min(360px,calc(100vw-24px))] overflow-hidden rounded-2xl border border-[var(--sv-accent)]/55 bg-[var(--sv-surface)]/95 shadow-2xl backdrop-blur-md md:right-5 md:bottom-5"
          >
            <div className="flex items-center gap-3 p-3.5">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--sv-muted)]">
                  <span>Watch Party Invite</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono font-semibold text-[var(--sv-accent)] tabular-nums">
                    {formatInviteRemaining(remainingMs)}
                  </span>
                </div>
                <div className="mt-0.5 truncate text-xs font-bold text-[var(--sv-text)]">
                  {room.hostDisplayName || `@${room.hostUsername}`} invited you
                </div>
                <div className="truncate text-[11px] text-[var(--sv-muted)]">{room.title}</div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setInitialWatchPartyRoom(room);
                  setActiveWatchPartyRoomId(room.id);
                }}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[var(--sv-accent)] px-3.5 text-xs font-bold text-[var(--sv-accent-fg)] transition hover:bg-[var(--sv-accent-hover)] active:scale-[0.97]"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Join</span>
              </button>
              <button
                type="button"
                onClick={() => setDismissedInviteKeys((prev) => [...prev, key])}
                aria-label="Dismiss Watch Party invite"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[var(--sv-muted)] transition hover:bg-white/10 hover:text-[var(--sv-text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="h-1 w-full bg-[var(--sv-border)]/70">
              <div
                className="h-full bg-[var(--sv-accent)] transition-[width] duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })()}

      {/* Offline Status Banner */}
      <OfflineIndicator />

      {/* GitHub Update Available Modal */}
      <AppUpdateModal
        update={showIntro ? null : pendingUpdate}
        onClose={() => setPendingUpdate(null)}
      />

      {/* Create Watch Party Modal */}
      {profile && !needsUsernameSetup && (
        <CreateWatchPartyModal
          isOpen={Boolean(watchPartySeed)}
          onClose={() => setWatchPartySeed(null)}
          profile={profile}
          seed={watchPartySeed}
          acceptedFriendships={acceptedFriendships}
          onRoomCreated={(room) => {
            setWatchPartySeed(null);
            setInitialWatchPartyRoom(room);
            setActiveWatchPartyRoomId(room.id);
          }}
        />
      )}

      {/* Floating Corner Mini-Player */}
      {miniPlayer && !activeWatchPartyRoomId && (
        <MiniPlayer
          video={miniPlayer.video}
          startTime={miniPlayer.startTime}
          useRelay={effectiveUseRelay}
          onExpand={handleExpandMiniPlayer}
          onClose={() => setMiniPlayer(null)}
        />
      )}

      {/* Zecarxus-Only Custom Review Popup */}
      {activeReviewPrank && (
        <ReviewPrankModal
          prank={activeReviewPrank}
          onClose={() => setActiveReviewPrank(null)}
        />
      )}

      {/* Netflix-style Cinematic Opening Intro */}
      {showIntro && <NetflixIntro onComplete={() => setShowIntro(false)} />}
    </div>
  );
}

export default App;
