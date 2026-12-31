import {
  ArrowDownUp,
  Bell,
  BellOff,
  Bookmark,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Clock,
  Compass,
  Dices,
  ExternalLink,
  Film,
  Flame,
  Home,
  Languages,
  Layers,
  Loader2,
  Menu,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Send,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Star,
  Tag,
  Trophy,
  Tv,
  User,
  Users,
  X,
} from 'lucide-react';
import {
  type CSSProperties,
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  CatalogCategory,
  CatalogItem,
  CatalogResponse,
  CatalogSourceId,
  ExtractedVideo,
  FavoriteLeague,
  FavoritePlayer,
  FavoriteTeam,
  HistoryEntry,
  InspectResult,
  MatchPredictionEntry,
  PlayerPredictionEntry,
  PredictedGoalEvent,
  ResumeWatchItem,
  SeriesEpisodeLink,
  SeriesSeasonLink,
  SportsMatchItem,
  SportsStreamOption,
  WatchPartySeed,
} from '../types';
import { playGoalHypeChime } from '../utils/funSounds';
import {
  RUST_PRO_LEAGUES,
  doesFavoriteTeamMatch,
  type RustPreferences,
} from '../utils/rustPreferences';
import { safeFetchJson } from '../utils/safeFetchJson';
import {
  getEpisodeProgress,
  getSeriesProgress,
  isDirectEpisodeUrl,
  parseSeasonNumber,
  saveEpisodeProgress,
  sortEpisodes,
  sortSeasonsAsc,
} from '../utils/seriesHelpers';
import { tryFetchStaticCatalog, tryFetchStaticRustLive } from '../utils/staticCatalog';
import { formatPartyTimestamp } from '../utils/watchParty';
import { HorizontalSlider } from './HorizontalSlider';
import { MysterySpinModal } from './MysterySpinModal';
import type { BrowserNotifPermission } from './NotificationCenter';
import { RustEmbedPlayer } from './RustEmbedPlayer';
import { RustPreferencesDrawer } from './RustPreferencesDrawer';
import { RUST_BG_IMAGE, RustSportsView } from './RustSportsView';
import { VideoTheater } from './VideoTheater';

interface BrowseSectionProps {
  mode?: 'movies' | 'sports';
  isVisible?: boolean;
  movieSource?: 'horizon' | 'sodium';
  searchOpenNonce?: number;
  browseHomeNonce?: number;
  sportsHomeNonce?: number;
  onOpenSettings?: () => void;
  useRelay: boolean;
  theaterGlow: boolean;
  defaultPlaybackRate: number;
  onToggleRelay: (videoUrl?: string) => void;
  onRelaySessionBind?: (videoUrl: string) => void;
  onRelaySessionEnd?: (videoUrl: string) => void;
  onOpenCast: (video: ExtractedVideo, el?: HTMLVideoElement | null) => void;
  onVideoElementReady: (el: HTMLVideoElement | null) => void;
  onRecordHistory: (
    result: InspectResult,
    source: CatalogSourceId,
    posterOverride?: string,
  ) => void;
  onOpenInExtractor: (url: string) => void;
  onOpenHistory?: () => void;
  onShareMovieToChat?: (title: string, url: string) => void;
  onStartWatchParty?: (seed: WatchPartySeed) => void;
  favoriteTeams: FavoriteTeam[];
  onToggleFavoriteTeam: (team: FavoriteTeam) => void;
  favoriteLeagues: FavoriteLeague[];
  onToggleFavoriteLeague: (league: FavoriteLeague) => void;
  favoritePlayers: FavoritePlayer[];
  onToggleFavoritePlayer: (player: FavoritePlayer) => void;
  rustPreferences: RustPreferences;
  onUpdateRustPreferences: (next: RustPreferences) => void;
  browserPermission: BrowserNotifPermission;
  onRequestBrowserPermission: () => void;
  externalPlayRequest: {
    url: string;
    title?: string;
    source?: CatalogSourceId;
    posterUrl?: string;
    resumeTime?: number;
    nonce: number;
  } | null;
  onConsumeExternalPlayRequest?: () => void;
  externalRustMatchRequest?: {
    match: SportsMatchItem;
    nonce: number;
  } | null;
  onConsumeExternalRustMatchRequest?: () => void;
  resumeItems?: ResumeWatchItem[];
  onResumeItem?: (item: ResumeWatchItem) => void;
  onDismissResume?: (key: string) => void;
  watchLaterUrls?: Set<string>;
  onToggleWatchLater?: (item: CatalogItem) => void;
  onMinimizeToMini?: (video: ExtractedVideo, currentTime: number) => void;
  onProgressUpdate?: (meta: {
    key: string;
    title: string;
    pageUrl: string;
    streamUrl?: string;
    posterUrl?: string;
    source: CatalogSourceId;
    currentTime: number;
    duration: number;
  }) => void;
  initialResumeTime?: number;
  onNowWatchingChange?: (
    entry: {
      title: string;
      source: CatalogSourceId;
      pageUrl: string;
      posterUrl?: string;
      isPlaying: boolean;
    } | null,
  ) => void;
  predictions?: Record<string, MatchPredictionEntry>;
  friendPredictions?: MatchPredictionEntry[];
  onSavePrediction?: (
    match: SportsMatchItem,
    homeScore: number,
    awayScore: number,
    goalScorers?: PredictedGoalEvent[],
    squadPredictions?: PlayerPredictionEntry[],
    homeFormation?: string,
    awayFormation?: string,
  ) => void | Promise<{ ok: boolean; error?: string } | void>;
  history?: HistoryEntry[];
  watchLaterTitles?: string[];
}

interface ActiveCatalogFilter {
  category: CatalogCategory;
  tag?: string;
  lang?: string;
  genre?: string;
  label: string;
}

const DEFAULT_FILTER: ActiveCatalogFilter = {
  category: 'all',
  label: 'Latest Drops',
};

const SOURCE_THEME_VARS: Record<CatalogSourceId, CSSProperties> = {
  horizon: {} as CSSProperties,
  sodium: {} as CSSProperties,
  rust: {
    '--sv-bg': '#0B0714',
    '--sv-surface': '#140E24',
    '--sv-surface-2': '#1E1535',
    '--sv-border': '#34245C',
    '--sv-text': '#F5F3FF',
    '--sv-muted': '#A99BC8',
    '--sv-accent': '#A855F7',
    '--sv-accent-hover': '#C084FC',
    '--sv-accent-fg': '#FFFFFF',
    '--sv-accent-soft': 'rgba(168, 85, 247, 0.18)',
  } as CSSProperties,
};

const SOURCE_LABELS: Record<CatalogSourceId, string> = {
  horizon: 'Movies',
  sodium: 'Movies',
  rust: 'Sports',
};

const RUST_QUICK_CATEGORIES: Array<{ id: string; label: string; filter: ActiveCatalogFilter }> = [
  { id: 'all', label: 'All Matches', filter: { category: 'all', label: 'All Matches' } },
  { id: 'live', label: 'Live', filter: { category: 'live', label: 'Live Now' } },
  { id: 'featured', label: 'Featured', filter: { category: 'featured', label: 'Featured Matches' } },
  { id: 'my-league', label: 'My League', filter: { category: 'my-league', label: 'My League' } },
];

const RUST_LEAGUE_CHIPS: Array<{ id: string; label: string; filter: ActiveCatalogFilter }> = [
  { id: 'premier-league', label: 'Premier League', filter: { category: 'all', tag: 'premier-league', label: 'Premier League' } },
  { id: 'laliga', label: 'LaLiga', filter: { category: 'all', tag: 'laliga', label: 'LaLiga' } },
  { id: 'serie-a', label: 'Serie A', filter: { category: 'all', tag: 'serie-a', label: 'Serie A' } },
  { id: 'bundesliga', label: 'Bundesliga', filter: { category: 'all', tag: 'bundesliga', label: 'Bundesliga' } },
  { id: 'ligue-1', label: 'Ligue 1', filter: { category: 'all', tag: 'ligue-1', label: 'Ligue 1' } },
  { id: 'champions-league', label: 'UCL', filter: { category: 'all', tag: 'champions-league', label: 'Champions League' } },
  { id: 'mls', label: 'MLS', filter: { category: 'all', tag: 'mls', label: 'MLS' } },
  { id: 'brasileirao', label: 'Brasileirão', filter: { category: 'all', tag: 'brasileir', label: 'Brasileirão Série A' } },
  { id: 'conmebol', label: 'CONMEBOL', filter: { category: 'all', tag: 'conmebol', label: 'CONMEBOL' } },
  { id: 'saudi-pro-league', label: 'Saudi League', filter: { category: 'all', tag: 'saudi', label: 'Saudi Pro League' } },
];

const QUICK_PLATFORMS: Array<{
  id: string;
  label: string;
  shortCode: string;
  badgeColor: string;
  filter: ActiveCatalogFilter;
}> = [
  {
    id: 'netflix',
    label: 'Netflix',
    shortCode: 'N',
    badgeColor: 'text-red-500',
    filter: { category: 'all', tag: 'netflix', label: 'Netflix' },
  },
  {
    id: 'prime-video',
    label: 'Prime Video',
    shortCode: 'Prime',
    badgeColor: 'text-sky-400',
    filter: { category: 'all', tag: 'prime-video', label: 'Prime Video' },
  },
  {
    id: 'jiohotstar',
    label: 'JioHotstar',
    shortCode: 'Hotstar',
    badgeColor: 'text-indigo-400',
    filter: { category: 'all', tag: 'jiohotstar', label: 'JioHotstar' },
  },
  {
    id: 'zee5',
    label: 'ZEE5',
    shortCode: 'Z5',
    badgeColor: 'text-zinc-200',
    filter: { category: 'all', tag: 'zee5', label: 'ZEE5' },
  },
  {
    id: 'sonyliv',
    label: 'SonyLIV',
    shortCode: 'LIV',
    badgeColor: 'text-amber-400',
    filter: { category: 'all', tag: 'sonyliv', label: 'SonyLIV' },
  },
];

const QUICK_CATEGORIES: Array<{ id: string; label: string; filter: ActiveCatalogFilter }> = [
  { id: 'all', label: 'Featured', filter: { category: 'all', label: 'Now playing' } },
  { id: 'latest', label: 'Latest', filter: { category: 'latest', label: 'Latest Releases' } },
  { id: 'movie', label: 'Movies', filter: { category: 'movie', label: 'Movies' } },
  { id: 'series', label: 'Series', filter: { category: 'series', label: 'Series' } },
  { id: 'bollywood', label: 'Bollywood', filter: { category: 'bollywood', label: 'Bollywood' } },
  { id: 'hollywood', label: 'Hollywood', filter: { category: 'hollywood', label: 'Hollywood' } },
  { id: 'south', label: 'South', filter: { category: 'south', label: 'South Cinema' } },
  { id: 'korean', label: 'Korean', filter: { category: 'korean', label: 'Korean' } },
];

const DRAWER_ACCORDIONS: Array<{
  id: 'categories' | 'industry' | 'languages' | 'genres';
  title: string;
  icon: typeof Tag;
  items: Array<{ id: string; label: string; filter: ActiveCatalogFilter }>;
}> = [
  {
    id: 'categories',
    title: 'PLATFORMS',
    icon: Tag,
    items: [
      { id: 'netflix', label: 'Netflix', filter: { category: 'all', tag: 'netflix', label: 'Netflix' } },
      { id: 'prime-video', label: 'Prime Video', filter: { category: 'all', tag: 'prime-video', label: 'Prime Video' } },
      { id: 'jiohotstar', label: 'JioHotstar', filter: { category: 'all', tag: 'jiohotstar', label: 'JioHotstar' } },
      { id: 'zee5', label: 'ZEE5', filter: { category: 'all', tag: 'zee5', label: 'ZEE5' } },
      { id: 'sonyliv', label: 'SonyLIV', filter: { category: 'all', tag: 'sonyliv', label: 'SonyLIV' } },
      { id: 'apple-tv', label: 'Apple TV+', filter: { category: 'all', tag: 'apple-tv', label: 'Apple TV+' } },
      { id: 'aha', label: 'Aha', filter: { category: 'all', tag: 'aha', label: 'Aha' } },
      { id: 'sun-nxt', label: 'Sun NXT', filter: { category: 'all', tag: 'sun-nxt', label: 'Sun NXT' } },
    ],
  },
  {
    id: 'industry',
    title: 'INDUSTRY',
    icon: Layers,
    items: [
      { id: 'hollywood', label: 'Hollywood', filter: { category: 'hollywood', label: 'Hollywood' } },
      { id: 'bollywood', label: 'Bollywood', filter: { category: 'bollywood', label: 'Bollywood' } },
      { id: 'south', label: 'South Indian', filter: { category: 'south', label: 'South Cinema' } },
      { id: 'korean', label: 'Korean', filter: { category: 'korean', label: 'Korean' } },
      { id: 'british', label: 'British', filter: { category: 'british', label: 'British' } },
      { id: 'japanese', label: 'Japanese', filter: { category: 'japanese', label: 'Japanese' } },
    ],
  },
  {
    id: 'languages',
    title: 'LANGUAGES',
    icon: Languages,
    items: [
      { id: 'hi', label: 'Hindi', filter: { category: 'all', lang: 'hi', label: 'Hindi' } },
      { id: 'en', label: 'English', filter: { category: 'all', lang: 'en', label: 'English' } },
      { id: 'ta', label: 'Tamil', filter: { category: 'all', lang: 'ta', label: 'Tamil' } },
      { id: 'te', label: 'Telugu', filter: { category: 'all', lang: 'te', label: 'Telugu' } },
      { id: 'ml', label: 'Malayalam', filter: { category: 'all', lang: 'ml', label: 'Malayalam' } },
      { id: 'kn', label: 'Kannada', filter: { category: 'all', lang: 'kn', label: 'Kannada' } },
      { id: 'ko', label: 'Korean', filter: { category: 'all', lang: 'ko', label: 'Korean Audio' } },
      { id: 'ja', label: 'Japanese', filter: { category: 'all', lang: 'ja', label: 'Japanese' } },
    ],
  },
  {
    id: 'genres',
    title: 'GENRES',
    icon: Sparkles,
    items: [
      { id: 'action', label: 'Action', filter: { category: 'all', genre: 'action', label: 'Action' } },
      { id: 'drama', label: 'Drama', filter: { category: 'all', genre: 'drama', label: 'Drama' } },
      { id: 'thriller', label: 'Thriller', filter: { category: 'all', genre: 'thriller', label: 'Thriller' } },
      { id: 'crime', label: 'Crime', filter: { category: 'all', genre: 'crime', label: 'Crime' } },
      { id: 'comedy', label: 'Comedy', filter: { category: 'all', genre: 'comedy', label: 'Comedy' } },
      { id: 'adventure', label: 'Adventure', filter: { category: 'all', genre: 'adventure', label: 'Adventure' } },
      { id: 'romance', label: 'Romance', filter: { category: 'all', genre: 'romance', label: 'Romance' } },
      { id: 'mystery', label: 'Mystery', filter: { category: 'all', genre: 'mystery', label: 'Mystery' } },
      { id: 'science-fiction', label: 'Sci-Fi', filter: { category: 'all', genre: 'science-fiction', label: 'Sci-Fi' } },
      { id: 'fantasy', label: 'Fantasy', filter: { category: 'all', genre: 'fantasy', label: 'Fantasy' } },
      { id: 'horror', label: 'Horror', filter: { category: 'all', genre: 'horror', label: 'Horror' } },
      { id: 'animation', label: 'Animation', filter: { category: 'all', genre: 'animation', label: 'Animation' } },
    ],
  },
];

function isFilterEqual(a: ActiveCatalogFilter, b: ActiveCatalogFilter): boolean {
  return (
    a.category === b.category &&
    (a.tag || '') === (b.tag || '') &&
    (a.lang || '') === (b.lang || '') &&
    (a.genre || '') === (b.genre || '')
  );
}

interface RustLiveApiResponse {
  updated: string | null;
  checkedAt?: string;
  streams: SportsStreamOption[];
  matched: SportsStreamOption[];
}

function inferStreamFormat(url: string): ExtractedVideo['format'] {
  if (/\.m3u8(\?|$)/i.test(url)) return 'hls';
  if (/\.mpd(\?|$)/i.test(url)) return 'dash';
  if (/\.webm(\?|$)/i.test(url)) return 'webm';
  if (/\.mp4(\?|$)/i.test(url)) return 'mp4';
  return 'stream';
}

function buildDirectStreamVideo(stream: SportsStreamOption, rawUrl: string): ExtractedVideo {
  let host = 'Live Feed';
  try {
    host = new URL(rawUrl).hostname;
  } catch {
    // Ignore malformed URL
  }
  return {
    id: `rust_live_${stream.id}`,
    url: rawUrl,
    proxyUrl: `/api/proxy?url=${encodeURIComponent(rawUrl)}`,
    title: `${stream.title} · ${stream.label}`,
    format: inferStreamFormat(rawUrl),
    sourceKind: 'direct',
    host,
  };
}

export function BrowseSection({
  mode = 'movies',
  isVisible = true,
  movieSource = 'horizon',
  searchOpenNonce = 0,
  browseHomeNonce = 0,
  sportsHomeNonce = 0,
  onOpenSettings,
  useRelay,
  theaterGlow,
  defaultPlaybackRate,
  onToggleRelay,
  onRelaySessionBind,
  onRelaySessionEnd,
  onOpenCast,
  onVideoElementReady,
  onRecordHistory,
  onOpenInExtractor,
  onOpenHistory,
  onShareMovieToChat,
  onStartWatchParty,
  favoriteTeams,
  onToggleFavoriteTeam,
  favoriteLeagues,
  onToggleFavoriteLeague,
  favoritePlayers,
  onToggleFavoritePlayer,
  rustPreferences,
  onUpdateRustPreferences,
  browserPermission,
  onRequestBrowserPermission,
  externalPlayRequest,
  onConsumeExternalPlayRequest,
  externalRustMatchRequest,
  onConsumeExternalRustMatchRequest,
  resumeItems = [],
  onResumeItem,
  onDismissResume,
  watchLaterUrls,
  onToggleWatchLater,
  onMinimizeToMini,
  onProgressUpdate,
  initialResumeTime = 0,
  onNowWatchingChange,
  predictions = {},
  friendPredictions = [],
  onSavePrediction,
  history = [],
  watchLaterTitles = [],
}: BrowseSectionProps) {
  const targetSource: CatalogSourceId = mode === 'sports' ? 'rust' : movieSource;
  const [source, setSource] = useState<CatalogSourceId>(targetSource);
  const [searchBarOpen, setSearchBarOpen] = useState(false);
  const [heroIndex, setHeroIndex] = useState(0);
  const heroSwipeRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const lastSearchNonceRef = useRef(searchOpenNonce);
  const lastBrowseHomeNonceRef = useRef(browseHomeNonce);
  const lastSportsHomeNonceRef = useRef(sportsHomeNonce);
  const [spinOpen, setSpinOpen] = useState(false);
  const [hypeBanner, setHypeBanner] = useState<{
    id: string;
    homeTeam: string;
    awayTeam: string;
    homeScore: number;
    awayScore: number;
    competition: string;
  } | null>(null);
  const prevScoresRef = useRef<Map<string, string>>(new Map());
  const hypeTimerRef = useRef<number | null>(null);
  const [activeFilter, setActiveFilter] = useState<ActiveCatalogFilter>(DEFAULT_FILTER);
  const [searchInput, setSearchInput] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [page, setPage] = useState(1);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [openAccordion, setOpenAccordion] = useState<string | null>('categories');
  const [favTab, setFavTab] = useState<'teams' | 'leagues' | 'players'>('teams');
  const [favTeamSearch, setFavTeamSearch] = useState('');
  const [favLeagueSearch, setFavLeagueSearch] = useState('');
  const [favPlayerSearch, setFavPlayerSearch] = useState('');
  const [playerResults, setPlayerResults] = useState<FavoritePlayer[]>([]);
  const [playerSearching, setPlayerSearching] = useState(false);
  const [playerSearchError, setPlayerSearchError] = useState<string | null>(null);
  const playerSearchSeqRef = useRef(0);

  const [catalog, setCatalog] = useState<CatalogResponse | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [selectedTitle, setSelectedTitle] = useState<string | null>(null);
  const [selectedSource, setSelectedSource] = useState<CatalogSourceId>('horizon');
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [inspectData, setInspectData] = useState<InspectResult | null>(null);
  const [activeVideo, setActiveVideo] = useState<ExtractedVideo | null>(null);

  // Separate season browsing state so tapping Season 1/2 lets users pick an episode
  // instead of force-jumping straight into playing Episode 1.
  const [browsedSeasonUrl, setBrowsedSeasonUrl] = useState<string | null>(null);
  const [browsedSeasonLabel, setBrowsedSeasonLabel] = useState<string | null>(null);
  const [browsedEpisodes, setBrowsedEpisodes] = useState<SeriesEpisodeLink[] | null>(null);
  const [seasonLoading, setSeasonLoading] = useState(false);
  const [seasonError, setSeasonError] = useState<string | null>(null);
  const [episodeSortOrder, setEpisodeSortOrder] = useState<'asc' | 'desc'>('asc');
  const [seriesProgressTick, setSeriesProgressTick] = useState(0);
  const [nextSeasonFirstEpisode, setNextSeasonFirstEpisode] = useState<{
    seasonLabel: string;
    episode: SeriesEpisodeLink;
  } | null>(null);
  const [inspectLoadingMessage, setInspectLoadingMessage] = useState<string | null>(null);
  const lastProgressTickRef = useRef(0);

  const [brokenPosters, setBrokenPosters] = useState<Record<string, boolean>>({});

  const [selectedMatch, setSelectedMatch] = useState<SportsMatchItem | null>(null);
  const [matchLiveStreams, setMatchLiveStreams] = useState<SportsStreamOption[]>([]);
  const [globalLiveStreams, setGlobalLiveStreams] = useState<SportsStreamOption[]>([]);
  const [activeRustStream, setActiveRustStream] = useState<SportsStreamOption | null>(null);
  const [useBackupStream, setUseBackupStream] = useState(false);
  const [rustLiveLoading, setRustLiveLoading] = useState(false);
  const [rustLiveError, setRustLiveError] = useState<string | null>(null);
  const [rustLiveUpdated, setRustLiveUpdated] = useState<string | null>(null);
  const [rustLiveCheckedAt, setRustLiveCheckedAt] = useState<string | null>(null);

  // Cancellation & stale-response guards so closed/old movies never pop back up on another tab
  const inspectSeqRef = useRef(0);
  const inspectAbortRef = useRef<AbortController | null>(null);
  const seasonSeqRef = useRef(0);
  const seasonAbortRef = useRef<AbortController | null>(null);
  const inspectCacheRef = useRef<Map<string, { data: InspectResult; cachedAt: number }>>(
    new Map(),
  );
  const [activeResumeTime, setActiveResumeTime] = useState<number>(initialResumeTime);
  const catalogSeqRef = useRef(0);
  const catalogCacheRef = useRef<Map<string, { data: CatalogResponse; cachedAt: number }>>(
    new Map(),
  );
  const rustLiveSeqRef = useRef(0);
  const sourceRef = useRef<CatalogSourceId>(source);
  const lastPlayNonceRef = useRef<number | null>(null);
  const lastMatchNonceRef = useRef<number | null>(null);

  useEffect(() => {
    setActiveResumeTime(initialResumeTime);
  }, [initialResumeTime]);

  useEffect(() => {
    sourceRef.current = source;
  }, [source]);

  const movieVideoElRef = useRef<HTMLVideoElement | null>(null);
  const rustVideoElRef = useRef<HTMLVideoElement | null>(null);

  const handleMovieVideoElementReady = useCallback(
    (el: HTMLVideoElement | null) => {
      movieVideoElRef.current = el;
      if (isVisible && mode === 'movies') {
        onVideoElementReady(el);
      }
    },
    [isVisible, mode, onVideoElementReady],
  );

  const handleRustVideoElementReady = useCallback(
    (el: HTMLVideoElement | null) => {
      rustVideoElRef.current = el;
      if (isVisible && mode === 'sports') {
        onVideoElementReady(el);
      }
    },
    [isVisible, mode, onVideoElementReady],
  );

  useEffect(() => {
    if (!isVisible || mode !== 'movies') {
      const el = movieVideoElRef.current;
      if (el && !el.paused) {
        try {
          el.pause();
        } catch {
          // Ignore pause errors
        }
      }
    }
    if (!isVisible || mode !== 'sports') {
      const el = rustVideoElRef.current;
      if (el && !el.paused) {
        try {
          el.pause();
        } catch {
          // Ignore pause errors
        }
      }
    }
    if (isVisible) {
      onVideoElementReady(
        mode === 'movies' ? movieVideoElRef.current : rustVideoElRef.current,
      );
    }
  }, [isVisible, mode, onVideoElementReady]);

  const closeMoviePlayer = useCallback(() => {
    inspectSeqRef.current += 1;
    seasonSeqRef.current += 1;
    if (inspectAbortRef.current) {
      inspectAbortRef.current.abort();
      inspectAbortRef.current = null;
    }
    if (seasonAbortRef.current) {
      seasonAbortRef.current.abort();
      seasonAbortRef.current = null;
    }
    setInspectLoading(false);
    setInspectLoadingMessage(null);
    setInspectData(null);
    setActiveVideo(null);
    setInspectError(null);
    setSelectedTitle(null);
    setBrowsedSeasonUrl(null);
    setBrowsedSeasonLabel(null);
    setBrowsedEpisodes(null);
    setNextSeasonFirstEpisode(null);
    setSeasonLoading(false);
    setSeasonError(null);
    onVideoElementReady(null);
    onNowWatchingChange?.(null);
  }, [onVideoElementReady, onNowWatchingChange]);

  const closeRustPlayer = useCallback(() => {
    rustLiveSeqRef.current += 1;
    setSelectedMatch(null);
    setActiveRustStream(null);
    setMatchLiveStreams([]);
    setRustLiveError(null);
    setRustLiveLoading(false);
    setUseBackupStream(false);
    onVideoElementReady(null);
    onNowWatchingChange?.(null);
  }, [onVideoElementReady, onNowWatchingChange]);

  // Abort any in-flight inspect request when leaving Browse
  useEffect(() => {
    return () => {
      inspectSeqRef.current += 1;
      seasonSeqRef.current += 1;
      rustLiveSeqRef.current += 1;
      catalogSeqRef.current += 1;
      if (inspectAbortRef.current) {
        inspectAbortRef.current.abort();
        inspectAbortRef.current = null;
      }
      if (seasonAbortRef.current) {
        seasonAbortRef.current.abort();
        seasonAbortRef.current = null;
      }
      if (hypeTimerRef.current !== null) {
        window.clearTimeout(hypeTimerRef.current);
      }
    };
  }, []);

  // Matchday Hype Mode: flash goal celebration & chime when a favorite team scores live
  useEffect(() => {
    if (source !== 'rust' || !catalog?.sportsMatches?.length) return;
    const favNames = [
      ...favoriteTeams.map((t) => t.name),
      ...favoritePlayers.map((p) => p.clubName).filter((c): c is string => Boolean(c)),
    ];
    if (favNames.length === 0) return;

    const prevMap = prevScoresRef.current;
    for (const m of catalog.sportsMatches) {
      if (typeof m.homeScore !== 'number' || typeof m.awayScore !== 'number') continue;
      const key = `${m.homeScore}-${m.awayScore}`;
      const prevKey = prevMap.get(m.id);
      prevMap.set(m.id, key);
      if (!prevKey || prevKey === key || m.status !== 'live') continue;

      const isFavMatch = favNames.some(
        (name) =>
          doesFavoriteTeamMatch(name, m.homeTeam) ||
          doesFavoriteTeamMatch(name, m.awayTeam),
      );
      if (!isFavMatch) continue;

      const [prevH, prevA] = prevKey.split('-').map(Number);
      if (m.homeScore > prevH || m.awayScore > prevA) {
        playGoalHypeChime();
        setHypeBanner({
          id: `${m.id}_${key}`,
          homeTeam: m.homeTeam,
          awayTeam: m.awayTeam,
          homeScore: m.homeScore,
          awayScore: m.awayScore,
          competition: m.competition,
        });
        if (hypeTimerRef.current !== null) window.clearTimeout(hypeTimerRef.current);
        hypeTimerRef.current = window.setTimeout(() => setHypeBanner(null), 6500);
      }
    }
  }, [source, catalog?.sportsMatches, favoriteTeams, favoritePlayers]);

  // Keep Now Watching presence synced when a movie/stream opens or closes
  useEffect(() => {
    if (activeVideo && inspectData) {
      onNowWatchingChange?.({
        title: inspectData.pageTitle || selectedTitle || activeVideo.title,
        source: selectedSource,
        pageUrl: inspectData.finalUrl,
        posterUrl: activeVideo.posterUrl,
        isPlaying: true,
      });
    } else if (selectedMatch) {
      const currentRustUrl = activeRustStream
        ? useBackupStream && activeRustStream.backupUrl
          ? activeRustStream.backupUrl
          : activeRustStream.url
        : '';
      onNowWatchingChange?.({
        title: `${selectedMatch.homeTeam} vs ${selectedMatch.awayTeam}`,
        source: 'rust',
        pageUrl: currentRustUrl || selectedMatch.watchUrl || '',
        posterUrl: selectedMatch.competitionLogo || selectedMatch.homeLogo,
        isPlaying: true,
      });
    } else {
      onNowWatchingChange?.(null);
    }
  }, [
    activeVideo,
    inspectData,
    selectedMatch,
    activeRustStream,
    useBackupStream,
    selectedSource,
    selectedTitle,
    onNowWatchingChange,
  ]);

  useEffect(() => {
    return () => {
      onNowWatchingChange?.(null);
    };
  }, [onNowWatchingChange]);

  const availableTeams = useMemo<FavoriteTeam[]>(() => {
    const map = new Map<string, FavoriteTeam>();
    for (const league of catalog?.sportsStandings || []) {
      for (const row of league.rows) {
        const key = row.team.toLowerCase();
        if (!map.has(key)) {
          map.set(key, { name: row.team, logo: row.teamLogo, league: league.name });
        }
      }
    }
    for (const m of catalog?.sportsMatches || []) {
      const hKey = m.homeTeam.toLowerCase();
      if (!map.has(hKey)) {
        map.set(hKey, { name: m.homeTeam, logo: m.homeLogo, league: m.competition });
      }
      const aKey = m.awayTeam.toLowerCase();
      if (!map.has(aKey)) {
        map.set(aKey, { name: m.awayTeam, logo: m.awayLogo, league: m.competition });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [catalog]);

  const filteredFavoriteOptions = useMemo(() => {
    const q = favTeamSearch.trim().toLowerCase();
    const list = q
      ? availableTeams.filter(
          (t) =>
            t.name.toLowerCase().includes(q) ||
            (t.league || '').toLowerCase().includes(q),
        )
      : availableTeams;
    return list.slice(0, 40);
  }, [availableTeams, favTeamSearch]);

  const favoriteNameSet = useMemo(
    () => new Set(favoriteTeams.map((t) => t.name.toLowerCase())),
    [favoriteTeams],
  );

  const favoriteLeagueIdSet = useMemo(
    () => new Set(favoriteLeagues.map((l) => String(l.id))),
    [favoriteLeagues],
  );

  const favoritePlayerKeySet = useMemo(
    () => new Set(favoritePlayers.map((p) => (p.id || p.name).toLowerCase())),
    [favoritePlayers],
  );

  const totalFavoritesCount =
    favoriteTeams.length + favoriteLeagues.length + favoritePlayers.length;

  const filteredFavoriteLeagues = useMemo(() => {
    const q = favLeagueSearch.trim().toLowerCase();
    return q
      ? RUST_PRO_LEAGUES.filter(
          (l) =>
            l.name.toLowerCase().includes(q) || l.shortName.toLowerCase().includes(q),
        )
      : RUST_PRO_LEAGUES;
  }, [favLeagueSearch]);

  // Live player search for Favorite Players tab
  useEffect(() => {
    if (!drawerOpen || openAccordion !== 'favorites' || favTab !== 'players') return;
    const q = favPlayerSearch.trim();
    if (q.length < 2) {
      setPlayerResults([]);
      setPlayerSearching(false);
      setPlayerSearchError(null);
      return;
    }
    const seq = ++playerSearchSeqRef.current;
    const timer = window.setTimeout(async () => {
      setPlayerSearching(true);
      setPlayerSearchError(null);
      try {
        const res = await safeFetchJson<{ players?: FavoritePlayer[] }>(
          `/api/sports-players?q=${encodeURIComponent(q)}`,
          undefined,
          'Could not search players right now.',
        );
        if (playerSearchSeqRef.current !== seq) return;
        setPlayerResults(Array.isArray(res.players) ? res.players : []);
      } catch (err) {
        if (playerSearchSeqRef.current !== seq) return;
        setPlayerResults([]);
        setPlayerSearchError(
          err instanceof Error ? err.message : 'Could not search players.',
        );
      } finally {
        if (playerSearchSeqRef.current === seq) {
          setPlayerSearching(false);
        }
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [drawerOpen, openAccordion, favTab, favPlayerSearch]);

  const openFavoritesDrawer = useCallback((tab: 'teams' | 'leagues' | 'players' = 'teams') => {
    setFavTab(tab);
    setOpenAccordion('favorites');
    setDrawerOpen(true);
  }, []);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  const fetchCatalog = useCallback(
    async (
      nextSource: CatalogSourceId,
      nextFilter: ActiveCatalogFilter,
      nextQuery: string,
      nextPage: number,
      bypassCache = false,
    ) => {
      const reqId = ++catalogSeqRef.current;
      const params = new URLSearchParams({
        source: nextSource,
        category: nextFilter.category,
        page: String(nextPage),
      });
      if (nextFilter.tag) params.set('tag', nextFilter.tag);
      if (nextFilter.lang) params.set('lang', nextFilter.lang);
      if (nextFilter.genre) params.set('genre', nextFilter.genre);
      if (nextQuery) params.set('q', nextQuery);
      const url = `/api/catalog?${params.toString()}`;

      const ttlMs = nextSource === 'rust' ? 60_000 : 120_000;
      const cached = !bypassCache ? catalogCacheRef.current.get(url) : undefined;
      if (cached && Date.now() - cached.cachedAt < ttlMs) {
        setCatalogError(null);
        setCatalogLoading(false);
        setCatalog(cached.data);
        setBrokenPosters({});
        return;
      }

      setCatalogLoading(true);
      setCatalogError(null);
      try {
        let payload: CatalogResponse | null = null;
        if (!bypassCache) {
          payload = await tryFetchStaticCatalog({
            source: nextSource,
            category: nextFilter.category,
            page: nextPage,
            tag: nextFilter.tag,
            lang: nextFilter.lang,
            genre: nextFilter.genre,
            query: nextQuery,
          });
        }
        if (!payload) {
          payload = await safeFetchJson<CatalogResponse>(
            url,
            undefined,
            'Could not load titles from this source.',
          );
        }
        if (catalogSeqRef.current !== reqId) return;
        const cache = catalogCacheRef.current;
        if (cache.size >= 25) {
          const oldestKey = cache.keys().next().value;
          if (oldestKey !== undefined) cache.delete(oldestKey);
        }
        cache.set(url, { data: payload, cachedAt: Date.now() });
        setCatalog(payload);
        setBrokenPosters({});
      } catch (err) {
        if (catalogSeqRef.current !== reqId) return;
        setCatalogError(err instanceof Error ? err.message : 'Unable to load catalog.');
      } finally {
        if (catalogSeqRef.current === reqId) {
          setCatalogLoading(false);
        }
      }
    },
    [],
  );

  const refreshRustLiveFeeds = useCallback(
    async (match?: SportsMatchItem | null, force = false) => {
      const reqId = ++rustLiveSeqRef.current;
      setRustLiveLoading(true);
      setRustLiveError(null);
      try {
        let data: RustLiveApiResponse | null = null;
        if (!force) {
          data = await tryFetchStaticRustLive(match);
        }
        if (!data) {
          const params = new URLSearchParams();
          if (force) params.set('refresh', '1');
          if (match) {
            params.set('home', match.homeTeam);
            params.set('away', match.awayTeam);
          }
          const qs = params.toString();
          data = await safeFetchJson<RustLiveApiResponse>(
            `/api/rust-live${qs ? `?${qs}` : ''}`,
            undefined,
            'Could not check live feeds right now.',
          );
        }
        if (rustLiveSeqRef.current !== reqId) return;
        setGlobalLiveStreams(Array.isArray(data.streams) ? data.streams : []);
        setRustLiveUpdated(data.updated || null);
        setRustLiveCheckedAt(data.checkedAt || new Date().toISOString());

        if (match) {
          const nextMatched = Array.isArray(data.matched) ? data.matched : [];
          setMatchLiveStreams(nextMatched);
          setActiveRustStream((prev) => {
            if (prev && nextMatched.some((s) => s.id === prev.id)) return prev;
            return nextMatched[0] || null;
          });
        }
      } catch (err) {
        if (rustLiveSeqRef.current !== reqId) return;
        setRustLiveError(
          err instanceof Error ? err.message : 'Could not check live feeds right now.',
        );
      } finally {
        if (rustLiveSeqRef.current === reqId) {
          setRustLiveLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    void fetchCatalog(source, activeFilter, activeQuery, page);
  }, [source, activeFilter, activeQuery, page, fetchCatalog]);

  const applyFilter = (nextFilter: ActiveCatalogFilter) => {
    setActiveFilter(nextFilter);
    setActiveQuery('');
    setSearchInput('');
    setPage(1);
    setDrawerOpen(false);
    if (source === 'rust' && nextFilter.category === 'live') {
      void refreshRustLiveFeeds(null, false);
    }
  };

  const loadPlayablePage = useCallback(
    async (
      targetUrl: string,
      displayTitle?: string,
      sourceOrigin?: CatalogSourceId,
      posterOverride?: string,
      resumeAt?: number,
      opts?: { resolveSeriesStart?: boolean },
    ) => {
      const origin = sourceOrigin || sourceRef.current;
      const reqId = ++inspectSeqRef.current;
      if (inspectAbortRef.current) {
        inspectAbortRef.current.abort();
      }
      const controller = new AbortController();
      inspectAbortRef.current = controller;

      if (typeof resumeAt === 'number') {
        setActiveResumeTime(resumeAt > 1 ? resumeAt : 0);
      } else {
        setActiveResumeTime(0);
      }

      // Reset season browse state when explicitly loading a playable movie/episode
      seasonSeqRef.current += 1;
      if (seasonAbortRef.current) {
        seasonAbortRef.current.abort();
        seasonAbortRef.current = null;
      }
      setBrowsedSeasonUrl(null);
      setBrowsedSeasonLabel(null);
      setBrowsedEpisodes(null);
      setNextSeasonFirstEpisode(null);
      setSeasonLoading(false);
      setSeasonError(null);

      closeRustPlayer();

      const fetchInspectCached = async (url: string): Promise<InspectResult> => {
        const hit = inspectCacheRef.current.get(url);
        if (hit && Date.now() - hit.cachedAt < 30 * 60_000) {
          return hit.data;
        }
        const fetched = await safeFetchJson<InspectResult>(
          '/api/inspect',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url }),
            signal: controller.signal,
          },
          'Could not load video stream.',
        );
        inspectCacheRef.current.set(url, { data: fetched, cachedAt: Date.now() });
        if (fetched.finalUrl) {
          inspectCacheRef.current.set(fetched.finalUrl, { data: fetched, cachedAt: Date.now() });
        }
        return fetched;
      };

      const shouldResolveSeriesStart = Boolean(
        opts?.resolveSeriesStart &&
          !isDirectEpisodeUrl(targetUrl) &&
          !(typeof resumeAt === 'number' && resumeAt > 1),
      );

      setInspectData(null);
      setActiveVideo(null);
      setSelectedTitle(displayTitle || 'Loading stream…');
      setSelectedSource(origin);
      setInspectLoading(true);
      setInspectLoadingMessage(null);
      setInspectError(null);

      try {
        let payload = await fetchInspectCached(targetUrl);
        if (controller.signal.aborted || inspectSeqRef.current !== reqId) return;

        const isSeriesPayload =
          (payload.seasons?.length || 0) > 0 || (payload.episodes?.length || 0) > 1;
        let resolvedResumeTime = typeof resumeAt === 'number' && resumeAt > 1 ? resumeAt : 0;

        if (shouldResolveSeriesStart && isSeriesPayload) {
          const savedSeries = getSeriesProgress(payload.finalUrl || targetUrl);
          let resolvedViaHistory = false;

          if (savedSeries?.lastEpisodeUrl) {
            const lastEpRec = savedSeries.episodes?.[savedSeries.lastEpisodeUrl];
            const wantsNextEp = Boolean(lastEpRec?.watched && savedSeries.nextEpisodeUrl);
            const targetEpUrl = wantsNextEp
              ? savedSeries.nextEpisodeUrl!
              : savedSeries.lastEpisodeUrl;
            const targetEpResume = wantsNextEp ? 0 : savedSeries.lastCurrentTime || 0;

            setInspectLoadingMessage(
              wantsNextEp
                ? `Loading up next (EP ${savedSeries.nextEpisodeNumber || ''})…`
                : `Resuming ${savedSeries.lastSeasonLabel ? `${savedSeries.lastSeasonLabel} · ` : ''}EP ${savedSeries.lastEpisodeNumber}…`,
            );

            if (targetEpUrl === payload.finalUrl) {
              resolvedResumeTime = targetEpResume > 12 ? targetEpResume : 0;
              resolvedViaHistory = true;
            } else {
              try {
                const resumedPayload = await fetchInspectCached(targetEpUrl);
                if (controller.signal.aborted || inspectSeqRef.current !== reqId) return;
                if (resumedPayload.videos.length > 0 || (resumedPayload.episodes?.length || 0) > 0) {
                  payload = resumedPayload;
                  resolvedResumeTime = targetEpResume > 12 ? targetEpResume : 0;
                  resolvedViaHistory = true;
                }
              } catch {
                // Fall back cleanly to Season 1, Episode 1 if old episode link changed
              }
            }
          }

          if (!resolvedViaHistory) {
            const seasonsAsc = sortSeasonsAsc(payload.seasons || []);
            const oldestSeason = seasonsAsc[0];
            if (
              seasonsAsc.length > 0 &&
              oldestSeason &&
              !oldestSeason.active &&
              oldestSeason.url !== payload.finalUrl
            ) {
              setInspectLoadingMessage(`Opening ${oldestSeason.label}…`);
              payload = await fetchInspectCached(oldestSeason.url);
              if (controller.signal.aborted || inspectSeqRef.current !== reqId) return;
            }

            const epsAsc = sortEpisodes(payload.episodes || [], 'asc');
            const firstEp = epsAsc[0];
            if (firstEp && !firstEp.active && firstEp.url !== payload.finalUrl) {
              setInspectLoadingMessage(`Opening Episode ${firstEp.number}…`);
              payload = await fetchInspectCached(firstEp.url);
              if (controller.signal.aborted || inspectSeqRef.current !== reqId) return;
            }
          }
        } else if (typeof resumeAt !== 'number' && isSeriesPayload) {
          const epProg = getEpisodeProgress(payload.finalUrl, payload.finalUrl);
          if (epProg && !epProg.watched && epProg.currentTime >= 12) {
            resolvedResumeTime = epProg.currentTime;
          }
        }

        setActiveResumeTime(resolvedResumeTime);
        setInspectData(payload);
        setSelectedTitle(displayTitle || payload.pageTitle || 'Stream');
        setActiveVideo(payload.videos[0] || null);

        if (!payload.videos.length) {
          setInspectError(
            'No direct video stream was exposed on this page yet. Try switching episode or opening in Extractor.',
          );
        }

        onRecordHistory(payload, origin, posterOverride);
      } catch (err) {
        if (controller.signal.aborted || inspectSeqRef.current !== reqId) return;
        setInspectError(err instanceof Error ? err.message : 'Failed to load video.');
      } finally {
        if (inspectSeqRef.current === reqId) {
          inspectAbortRef.current = null;
          setInspectLoading(false);
          setInspectLoadingMessage(null);
        }
      }
    },
    [closeRustPlayer, onRecordHistory],
  );

  // Browse episodes for a season WITHOUT changing activeVideo or auto-playing Episode 1
  const loadSeasonEpisodes = useCallback(
    async (season: SeriesSeasonLink) => {
      if (season.active && !browsedSeasonUrl) {
        setBrowsedSeasonUrl(null);
        setBrowsedSeasonLabel(null);
        setBrowsedEpisodes(null);
        setSeasonError(null);
        setSeasonLoading(false);
        return;
      }

      const reqId = ++seasonSeqRef.current;
      if (seasonAbortRef.current) {
        seasonAbortRef.current.abort();
      }
      const controller = new AbortController();
      seasonAbortRef.current = controller;

      setBrowsedSeasonUrl(season.url);
      setBrowsedSeasonLabel(season.label);
      setSeasonError(null);

      const cached = inspectCacheRef.current.get(season.url);
      if (cached && Date.now() - cached.cachedAt < 30 * 60_000) {
        setBrowsedEpisodes(cached.data.episodes || []);
        setSeasonLoading(false);
        return;
      }

      setSeasonLoading(true);
      try {
        const payload = await safeFetchJson<InspectResult>(
          '/api/inspect',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: season.url }),
            signal: controller.signal,
          },
          'Could not load episodes for this season.',
        );
        if (controller.signal.aborted || seasonSeqRef.current !== reqId) return;
        inspectCacheRef.current.set(season.url, { data: payload, cachedAt: Date.now() });
        setBrowsedEpisodes(payload.episodes || []);
      } catch (err) {
        if (controller.signal.aborted || seasonSeqRef.current !== reqId) return;
        setSeasonError(err instanceof Error ? err.message : 'Failed to load season episodes.');
        setBrowsedEpisodes([]);
      } finally {
        if (seasonSeqRef.current === reqId) {
          seasonAbortRef.current = null;
          setSeasonLoading(false);
        }
      }
    },
    [browsedSeasonUrl],
  );

  // Quietly resolve Episode 1 of the NEXT season when watching the finale of the current season
  useEffect(() => {
    setNextSeasonFirstEpisode(null);
    if (!inspectData) return;
    const seasonsAsc = sortSeasonsAsc(inspectData.seasons || []);
    const epsAsc = sortEpisodes(inspectData.episodes || [], 'asc');
    if (seasonsAsc.length < 2 || epsAsc.length === 0) return;
    const activeEpIdx = epsAsc.findIndex(
      (ep) => ep.url === inspectData.finalUrl || ep.active,
    );
    if (activeEpIdx !== epsAsc.length - 1) return;
    const activeSeasonIdx = seasonsAsc.findIndex(
      (s) =>
        s.active ||
        (inspectData.finalUrl &&
          inspectData.finalUrl.toLowerCase().startsWith(s.url.replace(/\/+$/, '').toLowerCase())),
    );
    if (activeSeasonIdx < 0 || activeSeasonIdx + 1 >= seasonsAsc.length) return;

    const nextSeason = seasonsAsc[activeSeasonIdx + 1];
    const cached = inspectCacheRef.current.get(nextSeason.url);
    if (cached && Date.now() - cached.cachedAt < 30 * 60_000) {
      const nextEps = sortEpisodes(cached.data.episodes || [], 'asc');
      if (nextEps[0]) {
        setNextSeasonFirstEpisode({ seasonLabel: nextSeason.label, episode: nextEps[0] });
      }
      return;
    }

    const controller = new AbortController();
    void safeFetchJson<InspectResult>(
      '/api/inspect',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: nextSeason.url }),
        signal: controller.signal,
      },
      'Could not load next season.',
    )
      .then((payload) => {
        if (controller.signal.aborted) return;
        inspectCacheRef.current.set(nextSeason.url, { data: payload, cachedAt: Date.now() });
        const nextEps = sortEpisodes(payload.episodes || [], 'asc');
        if (nextEps[0]) {
          setNextSeasonFirstEpisode({ seasonLabel: nextSeason.label, episode: nextEps[0] });
        }
      })
      .catch(() => {
        // Ignore silent prefetch errors
      });

    return () => {
      controller.abort();
    };
  }, [inspectData]);

  useEffect(() => {
    if (!externalPlayRequest) return;
    if (lastPlayNonceRef.current === externalPlayRequest.nonce) return;
    lastPlayNonceRef.current = externalPlayRequest.nonce;
    const reqSource = externalPlayRequest.source || 'horizon';
    setSource(reqSource);
    setOpenAccordion(reqSource === 'rust' ? 'favorites' : 'categories');
    void loadPlayablePage(
      externalPlayRequest.url,
      externalPlayRequest.title,
      reqSource,
      externalPlayRequest.posterUrl,
      typeof externalPlayRequest.resumeTime === 'number' ? externalPlayRequest.resumeTime : undefined,
      { resolveSeriesStart: typeof externalPlayRequest.resumeTime !== 'number' },
    );
    onConsumeExternalPlayRequest?.();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [externalPlayRequest, loadPlayablePage, onConsumeExternalPlayRequest]);

  const handleSelectItem = (item: CatalogItem) => {
    void loadPlayablePage(item.pageUrl, item.title, item.source, item.posterUrl, undefined, {
      resolveSeriesStart: item.kind === 'series' || !isDirectEpisodeUrl(item.pageUrl),
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    setPage(1);
    setActiveQuery(searchInput.trim());
  };

  const isRust = source === 'rust';
  const activeSourceName = SOURCE_LABELS[source];
  const sourceStyle = SOURCE_THEME_VARS[source];
  const spotlightItems = catalog?.spotlight || [];
  const showSpotlight = !isRust && !activeQuery && spotlightItems.length > 0;

  const isWatchingMovie = Boolean(inspectLoading || inspectData || inspectError);
  const isActiveModeWatching = mode === 'movies' ? isWatchingMovie : Boolean(selectedMatch);

  const heroItems = useMemo(() => {
    if (isRust) return [];
    if (spotlightItems.length > 0) {
      return spotlightItems.slice(0, 5);
    }
    const pool = catalog?.items || [];
    const withPosters = pool.filter((item) => item.posterUrl && !brokenPosters[item.id]);
    return (withPosters.length > 0 ? withPosters : pool).slice(0, 5);
  }, [isRust, spotlightItems, catalog?.items, brokenPosters]);

  const activeHero = heroItems.length > 0 ? heroItems[heroIndex % heroItems.length] : null;
  const showHero =
    !isRust &&
    !isActiveModeWatching &&
    !activeQuery &&
    page === 1 &&
    !selectedTitle &&
    !catalogLoading &&
    !catalogError &&
    Boolean(activeHero);

  useEffect(() => {
    if (!showHero || heroItems.length <= 1 || searchBarOpen) return;
    const timer = window.setInterval(() => {
      setHeroIndex((idx) => (idx + 1) % heroItems.length);
    }, 7000);
    return () => window.clearInterval(timer);
  }, [showHero, heroItems.length, searchBarOpen]);

  useEffect(() => {
    setHeroIndex(0);
  }, [source, activeFilter.category, activeFilter.tag, activeFilter.genre, activeFilter.lang]);

  // Sync catalog source whenever app switches between Movies / Sports or user changes Movie Source in Settings
  // Preserve active movie/match playback so accidental tab switches never discard what you were watching.
  const prevTargetSourceRef = useRef<CatalogSourceId>(targetSource);
  useEffect(() => {
    if (prevTargetSourceRef.current === targetSource) return;
    prevTargetSourceRef.current = targetSource;
    setSource(targetSource);
    setActiveFilter(DEFAULT_FILTER);
    setActiveQuery('');
    setSearchInput('');
    setSearchBarOpen(false);
    setPage(1);
    setOpenAccordion(targetSource === 'rust' ? 'favorites' : 'categories');
  }, [targetSource]);

  // Expand & focus the search bar when the user taps the top-bar search icon
  useEffect(() => {
    if (searchOpenNonce === lastSearchNonceRef.current) return;
    lastSearchNonceRef.current = searchOpenNonce;
    setSearchBarOpen(true);
    window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 60);
  }, [searchOpenNonce]);

  // Return to Browse Home when tapping/double-tapping Browse while already on Browse
  useEffect(() => {
    if (browseHomeNonce === lastBrowseHomeNonceRef.current) return;
    lastBrowseHomeNonceRef.current = browseHomeNonce;
    closeMoviePlayer();
    setSource(movieSource);
    setActiveFilter(DEFAULT_FILTER);
    setActiveQuery('');
    setSearchInput('');
    setSearchBarOpen(false);
    setPage(1);
    setDrawerOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [browseHomeNonce, closeMoviePlayer, movieSource]);

  // Return to Sports Home when tapping/double-tapping Sports while already on Sports
  useEffect(() => {
    if (sportsHomeNonce === lastSportsHomeNonceRef.current) return;
    lastSportsHomeNonceRef.current = sportsHomeNonce;
    closeRustPlayer();
    setActiveFilter(DEFAULT_FILTER);
    setActiveQuery('');
    setSearchInput('');
    setSearchBarOpen(false);
    setPage(1);
    setDrawerOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [sportsHomeNonce, closeRustPlayer]);

  const handlePlayRustMatch = useCallback(
    (match: SportsMatchItem) => {
      closeMoviePlayer();
      setSelectedMatch(match);
      setRustLiveError(null);
      setUseBackupStream(false);
      const initialStreams = match.liveStreams || [];
      setMatchLiveStreams(initialStreams);
      setActiveRustStream(initialStreams[0] || null);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      void refreshRustLiveFeeds(match, false);
    },
    [closeMoviePlayer, refreshRustLiveFeeds],
  );

  const handlePlayGlobalLiveStream = useCallback(
    (stream: SportsStreamOption) => {
      const sameTitle = globalLiveStreams.filter((s) => s.title === stream.title);
      const parts = stream.title.split(/\s+vs\.?\s+|\s+-\s+/i);
      const syntheticMatch: SportsMatchItem = {
        id: `live_${stream.id}`,
        homeTeam: parts[0]?.trim() || stream.title,
        awayTeam: parts[1]?.trim() || 'Live Broadcast',
        competition: 'Live Stream',
        sport: 'Sports',
        status: 'live',
        statusText: 'LIVE',
        startTime: new Date().toISOString(),
        isFeatured: true,
        liveStreams: sameTitle.length > 0 ? sameTitle : [stream],
      };
      closeMoviePlayer();
      setSelectedMatch(syntheticMatch);
      setMatchLiveStreams(sameTitle.length > 0 ? sameTitle : [stream]);
      setActiveRustStream(stream);
      setUseBackupStream(false);
      setRustLiveError(null);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [closeMoviePlayer, globalLiveStreams],
  );

  useEffect(() => {
    if (!externalRustMatchRequest) return;
    if (lastMatchNonceRef.current === externalRustMatchRequest.nonce) return;
    lastMatchNonceRef.current = externalRustMatchRequest.nonce;
    setSource('rust');
    setOpenAccordion('favorites');
    handlePlayRustMatch(externalRustMatchRequest.match);
    onConsumeExternalRustMatchRequest?.();
  }, [externalRustMatchRequest, handlePlayRustMatch, onConsumeExternalRustMatchRequest]);

  const activeRustStreamUrl = activeRustStream
    ? useBackupStream && activeRustStream.backupUrl
      ? activeRustStream.backupUrl
      : activeRustStream.url
    : null;
  const activeRustDirectVideo =
    activeRustStream && activeRustStreamUrl && activeRustStream.kind === 'direct-stream'
      ? buildDirectStreamVideo(activeRustStream, activeRustStreamUrl)
      : null;
  const otherLiveStreams = globalLiveStreams.filter(
    (s) => !matchLiveStreams.some((m) => m.id === s.id),
  );

  return (
    <div style={sourceStyle} className="relative text-[var(--sv-text)]">
      {/* Full-viewport purple atmospheric background photo when Rust is active */}
      {isRust && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#0B0714]"
        >
          <img
            src={RUST_BG_IMAGE}
            alt=""
            className="h-full w-full object-cover object-[center_16%] opacity-30 brightness-90 contrast-115 saturate-115"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 65% 22%, rgba(168, 85, 247, 0.34) 0%, rgba(76, 29, 149, 0.62) 45%, rgba(11, 7, 20, 0.94) 88%)',
            }}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(11, 7, 20, 0.65) 0%, rgba(20, 14, 36, 0.72) 50%, rgba(11, 7, 20, 0.96) 100%)',
            }}
          />
        </div>
      )}

      {/* Slide-out Horizon / Sodium Navigation Drawer (kept outside space-y-5 to avoid layout jump) */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-black/75 backdrop-blur-xs"
          onClick={() => setDrawerOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label={`${activeSourceName} navigation menu`}
        >
          <aside
            style={sourceStyle}
            className="flex h-full w-72 max-w-[85vw] flex-col border-r border-[var(--sv-border)] bg-[var(--sv-bg)] text-[var(--sv-text)] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--sv-border)] px-4 py-3.5">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--sv-border)] bg-[var(--sv-surface)] text-[var(--sv-muted)] transition hover:text-[var(--sv-text)]"
                  aria-label="Close navigation menu"
                >
                  <X className="h-4 w-4" />
                </button>
                <span className="font-display text-lg font-extrabold tracking-tight">
                  <span className="text-[var(--sv-text)]">{isRust ? 'Sports' : 'Movies'}</span>
                  {!isRust && (
                    <span className="ml-2 font-mono text-[10px] font-medium uppercase tracking-wider text-[var(--sv-muted)]">
                      {source}
                    </span>
                  )}
                </span>
              </div>
              {!isRust && onOpenSettings && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    onOpenSettings();
                  }}
                  className="rounded-lg border border-[var(--sv-border)] bg-[var(--sv-surface)] px-2 py-1 text-[11px] font-medium text-[var(--sv-muted)] transition hover:border-[var(--sv-accent)] hover:text-[var(--sv-text)]"
                >
                  Switch
                </button>
              )}
            </div>

            <div className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
              {/* Primary Navigation Rows */}
              {(isRust
                ? [
                    { label: 'All Matches', icon: Home, filter: DEFAULT_FILTER },
                    {
                      label: 'Live Now',
                      icon: Radio,
                      filter: { category: 'live' as CatalogCategory, label: 'Live Now' },
                    },
                    {
                      label: 'Featured',
                      icon: Trophy,
                      filter: { category: 'featured' as CatalogCategory, label: 'Featured Matches' },
                    },
                    {
                      label: 'My League',
                      icon: Star,
                      filter: { category: 'my-league' as CatalogCategory, label: 'My League' },
                    },
                  ]
                : [
                    { label: 'Home', icon: Home, filter: DEFAULT_FILTER },
                    {
                      label: 'Latest',
                      icon: Clock,
                      filter: { category: 'latest' as CatalogCategory, label: 'Latest Releases' },
                    },
                    {
                      label: 'Movies',
                      icon: Film,
                      filter: { category: 'movie' as CatalogCategory, label: 'Movies' },
                    },
                    {
                      label: 'Series',
                      icon: Tv,
                      filter: { category: 'series' as CatalogCategory, label: 'Series' },
                    },
                  ]
              ).map((nav) => {
                const Icon = nav.icon;
                const active = !activeQuery && isFilterEqual(activeFilter, nav.filter);
                return (
                  <button
                    key={nav.label}
                    type="button"
                    onClick={() => applyFilter(nav.filter)}
                    className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
                      active
                        ? 'bg-[var(--sv-accent)] text-[var(--sv-accent-fg)] shadow-sm'
                        : 'text-[var(--sv-muted)] hover:bg-[var(--sv-surface)] hover:text-[var(--sv-text)]'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{nav.label}</span>
                  </button>
                );
              })}

              {onOpenHistory && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    onOpenHistory();
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-[var(--sv-muted)] transition hover:bg-[var(--sv-surface)] hover:text-[var(--sv-text)]"
                >
                  <Bookmark className="h-4 w-4 shrink-0" />
                  <span>Watch History</span>
                </button>
              )}

              {isRust && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    setPrefsOpen(true);
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold text-[var(--sv-muted)] transition hover:bg-[var(--sv-surface)] hover:text-[var(--sv-text)]"
                >
                  <SlidersHorizontal className="h-4 w-4 shrink-0" />
                  <span>Preferences</span>
                </button>
              )}

              <div className="my-3 border-t border-[var(--sv-border)]" />

              {isRust ? (
                <div className="space-y-2">
                  {/* Favorites Picker: Teams, Leagues & Players */}
                  <div className="space-y-1">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenAccordion(openAccordion === 'favorites' ? null : 'favorites')
                      }
                      className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-semibold tracking-wider text-[var(--sv-muted)] transition hover:bg-[var(--sv-surface)] hover:text-[var(--sv-text)]"
                    >
                      <span className="flex items-center gap-2.5">
                        <Star className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                        <span>FAVORITES</span>
                        {totalFavoritesCount > 0 && (
                          <span className="rounded-full bg-amber-400/20 px-1.5 py-0.5 font-mono text-[9px] text-amber-300 tabular-nums">
                            {totalFavoritesCount}
                          </span>
                        )}
                      </span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform ${openAccordion === 'favorites' ? 'rotate-180' : ''}`}
                      />
                    </button>

                    {openAccordion === 'favorites' && (
                      <div className="space-y-2.5 px-2 pb-2">
                        {/* Segmented Tabs: Teams | Leagues | Players */}
                        <div className="grid grid-cols-3 gap-1 rounded-lg border border-[var(--sv-border)] bg-[var(--sv-bg)] p-0.5">
                          {(
                            [
                              { id: 'teams', label: 'Teams', count: favoriteTeams.length },
                              { id: 'leagues', label: 'Leagues', count: favoriteLeagues.length },
                              { id: 'players', label: 'Players', count: favoritePlayers.length },
                            ] as const
                          ).map((tab) => {
                            const active = favTab === tab.id;
                            return (
                              <button
                                key={tab.id}
                                type="button"
                                onClick={() => setFavTab(tab.id)}
                                className={`rounded-md px-1.5 py-1.5 text-[11px] font-semibold transition ${
                                  active
                                    ? 'bg-[var(--sv-accent)] text-[var(--sv-accent-fg)]'
                                    : 'text-[var(--sv-muted)] hover:text-white'
                                }`}
                              >
                                {tab.label}
                                {tab.count > 0 ? ` (${tab.count})` : ''}
                              </button>
                            );
                          })}
                        </div>

                        {/* Browser Alerts Permission Toggle */}
                        {favTab === 'teams' && browserPermission === 'default' && (
                          <button
                            type="button"
                            onClick={onRequestBrowserPermission}
                            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#A855F7] px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#C084FC]"
                          >
                            <Bell className="h-3 w-3" />
                            <span>Enable Kickoff Alerts</span>
                          </button>
                        )}
                        {favTab === 'teams' && browserPermission === 'granted' && (
                          <div className="flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-300">
                            <Bell className="h-3 w-3 shrink-0" />
                            <span>Match alerts enabled</span>
                          </div>
                        )}
                        {favTab === 'teams' && browserPermission === 'denied' && (
                          <div className="flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
                            <BellOff className="h-3 w-3 shrink-0" />
                            <span>In-app alerts only (notifications blocked)</span>
                          </div>
                        )}

                        {favTab === 'teams' && (
                          <>
                            {favoriteTeams.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {favoriteTeams.map((team) => (
                                  <button
                                    key={team.name}
                                    type="button"
                                    onClick={() => onToggleFavoriteTeam(team)}
                                    className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-400/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-400/25"
                                    title={`Remove ${team.name}`}
                                  >
                                    {team.logo && (
                                      <img
                                        src={team.logo}
                                        alt=""
                                        referrerPolicy="no-referrer"
                                        className="h-3.5 w-3.5 shrink-0 object-contain"
                                      />
                                    )}
                                    <span className="truncate">{team.name}</span>
                                    <X className="h-3 w-3 shrink-0 opacity-80" />
                                  </button>
                                ))}
                              </div>
                            )}

                            <div className="relative">
                              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3 w-3 -translate-y-1/2 text-[var(--sv-muted)]" />
                              <input
                                type="text"
                                value={favTeamSearch}
                                onChange={(e) => setFavTeamSearch(e.target.value)}
                                placeholder="Search or add any team…"
                                aria-label="Search favorite teams"
                                className="w-full rounded-lg border border-[var(--sv-border)] bg-[var(--sv-surface)] py-1.5 pr-7 pl-7 text-xs text-[var(--sv-text)] placeholder:text-[var(--sv-muted)]/70 focus:border-[var(--sv-accent)] focus:outline-none"
                              />
                              {favTeamSearch && (
                                <button
                                  type="button"
                                  onClick={() => setFavTeamSearch('')}
                                  className="absolute top-1/2 right-2 -translate-y-1/2 text-[var(--sv-muted)] hover:text-white"
                                  aria-label="Clear team search"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              )}
                            </div>

                            {favTeamSearch.trim().length >= 2 &&
                              !filteredFavoriteOptions.some(
                                (t) => t.name.toLowerCase() === favTeamSearch.trim().toLowerCase(),
                              ) && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onToggleFavoriteTeam({ name: favTeamSearch.trim() });
                                    setFavTeamSearch('');
                                  }}
                                  className="flex w-full items-center gap-1.5 rounded-lg border border-dashed border-[#A855F7]/60 bg-[#A855F7]/10 px-2.5 py-1.5 text-left text-xs font-medium text-purple-200 transition hover:bg-[#A855F7]/20"
                                >
                                  <Plus className="h-3.5 w-3.5 shrink-0" />
                                  <span className="truncate">
                                    Follow &ldquo;{favTeamSearch.trim()}&rdquo;
                                  </span>
                                </button>
                              )}

                            <div className="max-h-48 space-y-0.5 overflow-y-auto pr-0.5">
                              {filteredFavoriteOptions.length === 0 ? (
                                <p className="px-2 py-2 text-[11px] text-[var(--sv-muted)]">
                                  No club matched. Type any name above to follow it.
                                </p>
                              ) : (
                                filteredFavoriteOptions.map((team) => {
                                  const isFav = favoriteNameSet.has(team.name.toLowerCase());
                                  return (
                                    <button
                                      key={team.name}
                                      type="button"
                                      onClick={() => onToggleFavoriteTeam(team)}
                                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition ${
                                        isFav
                                          ? 'bg-amber-400/15 text-amber-200'
                                          : 'text-[var(--sv-muted)] hover:bg-[var(--sv-surface)] hover:text-white'
                                      }`}
                                    >
                                      <span className="flex min-w-0 items-center gap-2">
                                        {team.logo ? (
                                          <img
                                            src={team.logo}
                                            alt=""
                                            referrerPolicy="no-referrer"
                                            className="h-4 w-4 shrink-0 object-contain"
                                          />
                                        ) : (
                                          <Trophy className="h-3.5 w-3.5 shrink-0 opacity-60" />
                                        )}
                                        <span className="min-w-0">
                                          <span className="block truncate font-medium">
                                            {team.name}
                                          </span>
                                          {team.league && (
                                            <span className="block truncate text-[10px] opacity-65">
                                              {team.league}
                                            </span>
                                          )}
                                        </span>
                                      </span>
                                      <Star
                                        className={`h-3.5 w-3.5 shrink-0 ${
                                          isFav ? 'fill-amber-300 text-amber-300' : 'opacity-40'
                                        }`}
                                      />
                                    </button>
                                  );
                                })
                              )}
                            </div>
                          </>
                        )}

                        {favTab === 'leagues' && (
                          <>
                            {favoriteLeagues.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {favoriteLeagues.map((league) => (
                                  <button
                                    key={league.id}
                                    type="button"
                                    onClick={() => onToggleFavoriteLeague(league)}
                                    className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-400/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-400/25"
                                    title={`Remove ${league.name}`}
                                  >
                                    <span className="truncate">{league.name}</span>
                                    <X className="h-3 w-3 shrink-0 opacity-80" />
                                  </button>
                                ))}
                              </div>
                            )}

                            <div className="relative">
                              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3 w-3 -translate-y-1/2 text-[var(--sv-muted)]" />
                              <input
                                type="text"
                                value={favLeagueSearch}
                                onChange={(e) => setFavLeagueSearch(e.target.value)}
                                placeholder="Search leagues or cups…"
                                aria-label="Search favorite leagues"
                                className="w-full rounded-lg border border-[var(--sv-border)] bg-[var(--sv-surface)] py-1.5 pr-7 pl-7 text-xs text-[var(--sv-text)] placeholder:text-[var(--sv-muted)]/70 focus:border-[var(--sv-accent)] focus:outline-none"
                              />
                              {favLeagueSearch && (
                                <button
                                  type="button"
                                  onClick={() => setFavLeagueSearch('')}
                                  className="absolute top-1/2 right-2 -translate-y-1/2 text-[var(--sv-muted)] hover:text-white"
                                  aria-label="Clear league search"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              )}
                            </div>

                            <div className="max-h-52 space-y-0.5 overflow-y-auto pr-0.5">
                              {filteredFavoriteLeagues.length === 0 ? (
                                <p className="px-2 py-2 text-[11px] text-[var(--sv-muted)]">
                                  No league matched your search.
                                </p>
                              ) : (
                                filteredFavoriteLeagues.map((league) => {
                                  const isFav = favoriteLeagueIdSet.has(league.id);
                                  return (
                                    <button
                                      key={league.id}
                                      type="button"
                                      onClick={() =>
                                        onToggleFavoriteLeague({
                                          id: league.id,
                                          name: league.name,
                                        })
                                      }
                                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition ${
                                        isFav
                                          ? 'bg-amber-400/15 text-amber-200'
                                          : 'text-[var(--sv-muted)] hover:bg-[var(--sv-surface)] hover:text-white'
                                      }`}
                                    >
                                      <span className="flex min-w-0 items-center gap-2">
                                        <Trophy className="h-3.5 w-3.5 shrink-0 opacity-70" />
                                        <span className="truncate font-medium">{league.name}</span>
                                      </span>
                                      <Star
                                        className={`h-3.5 w-3.5 shrink-0 ${
                                          isFav ? 'fill-amber-300 text-amber-300' : 'opacity-40'
                                        }`}
                                      />
                                    </button>
                                  );
                                })
                              )}
                            </div>
                          </>
                        )}

                        {favTab === 'players' && (
                          <>
                            {favoritePlayers.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {favoritePlayers.map((player) => (
                                  <button
                                    key={player.id || player.name}
                                    type="button"
                                    onClick={() => onToggleFavoritePlayer(player)}
                                    className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-400/15 px-2.5 py-1 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-400/25"
                                    title={`Remove ${player.name}`}
                                  >
                                    {player.photo && (
                                      <img
                                        src={player.photo}
                                        alt=""
                                        referrerPolicy="no-referrer"
                                        className="h-3.5 w-3.5 shrink-0 rounded-full object-cover"
                                      />
                                    )}
                                    <span className="truncate">{player.name}</span>
                                    <X className="h-3 w-3 shrink-0 opacity-80" />
                                  </button>
                                ))}
                              </div>
                            )}

                            <div className="relative">
                              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3 w-3 -translate-y-1/2 text-[var(--sv-muted)]" />
                              <input
                                type="text"
                                value={favPlayerSearch}
                                onChange={(e) => setFavPlayerSearch(e.target.value)}
                                placeholder="Search players (e.g. Messi, Ronaldo)…"
                                aria-label="Search favorite players"
                                className="w-full rounded-lg border border-[var(--sv-border)] bg-[var(--sv-surface)] py-1.5 pr-7 pl-7 text-xs text-[var(--sv-text)] placeholder:text-[var(--sv-muted)]/70 focus:border-[var(--sv-accent)] focus:outline-none"
                              />
                              {favPlayerSearch && (
                                <button
                                  type="button"
                                  onClick={() => setFavPlayerSearch('')}
                                  className="absolute top-1/2 right-2 -translate-y-1/2 text-[var(--sv-muted)] hover:text-white"
                                  aria-label="Clear player search"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              )}
                            </div>

                            {playerSearching && (
                              <div className="flex items-center gap-2 px-2 py-2 text-[11px] text-[var(--sv-muted)]">
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--sv-accent)]" />
                                <span>Searching players…</span>
                              </div>
                            )}

                            {!playerSearching && playerSearchError && (
                              <p className="px-2 py-1 text-[11px] text-amber-200/85">
                                {playerSearchError}
                              </p>
                            )}

                            {!playerSearching && favPlayerSearch.trim().length < 2 && (
                              <p className="px-2 py-1 text-[11px] text-[var(--sv-muted)]">
                                Type a player name to follow their club matches in My League.
                              </p>
                            )}

                            {!playerSearching && favPlayerSearch.trim().length >= 2 && (
                              <div className="max-h-52 space-y-0.5 overflow-y-auto pr-0.5">
                                {playerResults.length === 0 ? (
                                  <p className="px-2 py-2 text-[11px] text-[var(--sv-muted)]">
                                    No footballers found for &ldquo;{favPlayerSearch.trim()}&rdquo;.
                                  </p>
                                ) : (
                                  playerResults.map((player) => {
                                    const key = (player.id || player.name).toLowerCase();
                                    const isFav = favoritePlayerKeySet.has(key);
                                    return (
                                      <button
                                        key={player.id || player.name}
                                        type="button"
                                        onClick={() => onToggleFavoritePlayer(player)}
                                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition ${
                                          isFav
                                            ? 'bg-amber-400/15 text-amber-200'
                                            : 'text-[var(--sv-muted)] hover:bg-[var(--sv-surface)] hover:text-white'
                                        }`}
                                      >
                                        <span className="flex min-w-0 items-center gap-2">
                                          {player.photo ? (
                                            <img
                                              src={player.photo}
                                              alt=""
                                              referrerPolicy="no-referrer"
                                              className="h-6 w-6 shrink-0 rounded-full bg-black/40 object-cover"
                                            />
                                          ) : (
                                            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-purple-500/20 text-purple-200">
                                              <User className="h-3.5 w-3.5" />
                                            </span>
                                          )}
                                          <span className="min-w-0">
                                            <span className="block truncate font-medium">
                                              {player.name}
                                            </span>
                                            {player.clubName && (
                                              <span className="block truncate text-[10px] opacity-65">
                                                {player.clubName}
                                              </span>
                                            )}
                                          </span>
                                        </span>
                                        <Star
                                          className={`h-3.5 w-3.5 shrink-0 ${
                                            isFav ? 'fill-amber-300 text-amber-300' : 'opacity-40'
                                          }`}
                                        />
                                      </button>
                                    );
                                  })
                                )}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Pro Leagues Filter */}
                  <div className="space-y-1">
                    <button
                      type="button"
                      onClick={() => setOpenAccordion(openAccordion === 'leagues' ? null : 'leagues')}
                      className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-semibold tracking-wider text-[var(--sv-muted)] transition hover:bg-[var(--sv-surface)] hover:text-[var(--sv-text)]"
                    >
                      <span className="flex items-center gap-2.5">
                        <Trophy className="h-3.5 w-3.5 shrink-0" />
                        <span>LEAGUES</span>
                      </span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform ${openAccordion === 'leagues' ? 'rotate-180' : ''}`}
                      />
                    </button>
                    {openAccordion === 'leagues' && (
                      <div className="grid grid-cols-1 gap-1 px-2 pb-2">
                        {RUST_LEAGUE_CHIPS.map((league) => {
                          const isCurrent = !activeQuery && isFilterEqual(activeFilter, league.filter);
                          return (
                            <button
                              key={league.id}
                              type="button"
                              onClick={() => applyFilter(league.filter)}
                              className={`truncate rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition ${
                                isCurrent
                                  ? 'bg-[var(--sv-accent-soft)] text-[var(--sv-accent)]'
                                  : 'text-[var(--sv-muted)] hover:bg-[var(--sv-surface)] hover:text-[var(--sv-text)]'
                              }`}
                            >
                              {league.label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                DRAWER_ACCORDIONS.map((group) => {
                  const Icon = group.icon;
                  const expanded = openAccordion === group.id;
                  return (
                    <div key={group.id} className="space-y-1">
                      <button
                        type="button"
                        onClick={() => setOpenAccordion(expanded ? null : group.id)}
                        className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs font-semibold tracking-wider text-[var(--sv-muted)] transition hover:bg-[var(--sv-surface)] hover:text-[var(--sv-text)]"
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon className="h-3.5 w-3.5 shrink-0" />
                          <span>{group.title}</span>
                        </span>
                        <ChevronDown
                          className={`h-3.5 w-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`}
                        />
                      </button>

                      {expanded && (
                        <div className="grid grid-cols-2 gap-1 px-2 pb-2">
                          {group.items.map((item) => {
                            const isCurrent = !activeQuery && isFilterEqual(activeFilter, item.filter);
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => applyFilter(item.filter)}
                                className={`truncate rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition ${
                                  isCurrent
                                    ? 'bg-[var(--sv-accent-soft)] text-[var(--sv-accent)]'
                                    : 'text-[var(--sv-muted)] hover:bg-[var(--sv-surface)] hover:text-[var(--sv-text)]'
                                }`}
                              >
                                {item.label}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        </div>
      )}

      <div className="relative space-y-5">
      {/* Dedicated Obsidian & Amber Live Sports Watch Page */}
      {mode === 'sports' && selectedMatch && (
        <div className="sv-fade-up space-y-5">
          {/* Sleek Dedicated Sports Top Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={closeRustPlayer}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-[var(--sv-surface)] px-3.5 text-xs font-semibold text-[var(--sv-text)] transition hover:border-[var(--sv-accent)] hover:text-[var(--sv-accent)] active:scale-[0.97]"
                aria-label="Back to Sports"
              >
                <ChevronLeft className="h-4 w-4" />
                <span>Back</span>
              </button>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] font-semibold tracking-[0.18em] text-[var(--sv-accent)] uppercase">
                  <Radio className="h-3 w-3 shrink-0" />
                  <span>Live Sports</span>
                  {selectedMatch.competition && (
                    <>
                      <span className="text-white/30" aria-hidden="true">·</span>
                      <span className="truncate text-white/70">{selectedMatch.competition}</span>
                    </>
                  )}
                  {selectedMatch.status === 'live' && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-red-500/20 px-2 py-0.5 text-[9px] font-bold tracking-wider text-red-300 ring-1 ring-red-500/40">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" />
                      {selectedMatch.statusText || 'LIVE'}
                    </span>
                  )}
                </div>
                <h2 className="truncate font-display text-base font-bold text-[var(--sv-text)] sm:text-lg">
                  {selectedMatch.homeTeam} vs {selectedMatch.awayTeam}
                </h2>
              </div>
            </div>

            <button
              type="button"
              disabled={rustLiveLoading}
              onClick={() => void refreshRustLiveFeeds(selectedMatch, true)}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-[var(--sv-surface)] px-3.5 text-xs font-semibold text-[var(--sv-text)] transition hover:border-[var(--sv-accent)] disabled:opacity-60 active:scale-[0.96]"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-[var(--sv-accent)] ${rustLiveLoading ? 'animate-spin' : ''}`} />
              <span>{rustLiveLoading ? 'Scanning…' : 'Check Live Site'}</span>
            </button>
          </div>

          {rustLiveError && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
              {rustLiveError}
            </div>
          )}

          {/* Unobstructed Theater Stage (zero transform/overflow wrapping VideoTheater/RustEmbedPlayer) */}
          {activeRustStream && activeRustStreamUrl ? (
            activeRustDirectVideo ? (
              <VideoTheater
                key={`${activeRustDirectVideo.id}:${activeRustDirectVideo.url}`}
                video={activeRustDirectVideo}
                useRelay={useRelay}
                theaterGlow={theaterGlow}
                defaultPlaybackRate={defaultPlaybackRate}
                onToggleRelay={onToggleRelay}
                onRelaySessionBind={onRelaySessionBind}
                onRelaySessionEnd={onRelaySessionEnd}
                onOpenCast={(el) => onOpenCast(activeRustDirectVideo, el)}
                onVideoElementReady={handleRustVideoElementReady}
                onMinimizeToMini={
                  onMinimizeToMini
                    ? (curTime) => {
                        onMinimizeToMini(activeRustDirectVideo, curTime);
                        closeRustPlayer();
                      }
                    : undefined
                }
                onOpenWatchParty={
                  onStartWatchParty
                    ? () =>
                        onStartWatchParty({
                          title: `${selectedMatch.homeTeam} vs ${selectedMatch.awayTeam}`,
                          streamUrl: activeRustDirectVideo.url,
                          pageUrl: activeRustStreamUrl,
                          posterUrl: selectedMatch.competitionLogo,
                          source: 'rust',
                          playbackKind: 'video',
                          format:
                            activeRustDirectVideo.format === 'mp4' ||
                            activeRustDirectVideo.format === 'webm'
                              ? activeRustDirectVideo.format
                              : 'hls',
                        })
                    : undefined
                }
              />
            ) : (
              <RustEmbedPlayer
                src={activeRustStreamUrl}
                title={`${selectedMatch.homeTeam} vs ${selectedMatch.awayTeam}`}
                channelLabel={activeRustStream.label}
                isLive={selectedMatch.status === 'live'}
              />
            )
          ) : (
            <div className="rounded-3xl border border-white/10 bg-[#101218] px-5 py-10 text-center">
              {rustLiveLoading ? (
                <div className="flex flex-col items-center gap-3 text-sm text-[var(--sv-muted)]">
                  <Loader2 className="h-7 w-7 animate-spin text-[var(--sv-accent)]" />
                  <span>Scanning fetched website for live channels…</span>
                </div>
              ) : (
                <>
                  <Radio className="mx-auto h-8 w-8 text-[var(--sv-accent)]/70" />
                  <p className="mt-3 text-sm font-bold text-white">
                    No live stream found on the site yet
                  </p>
                  <p className="mx-auto mt-1 max-w-sm text-xs text-white/60">
                    Live broadcasts usually appear ~15 minutes before kickoff. Tap Check Live Site to scan again.
                  </p>
                  {(rustLiveCheckedAt || rustLiveUpdated) && (
                    <p className="mt-2 font-mono text-[10px] text-white/45">
                      {rustLiveCheckedAt && (
                        <span>Checked {new Date(rustLiveCheckedAt).toLocaleTimeString()}</span>
                      )}
                      {rustLiveCheckedAt && rustLiveUpdated && <span aria-hidden="true"> · </span>}
                      {rustLiveUpdated && (
                        <span>Updated {new Date(rustLiveUpdated).toLocaleTimeString()}</span>
                      )}
                    </p>
                  )}
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => void refreshRustLiveFeeds(selectedMatch, true)}
                      className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[var(--sv-accent)] px-5 text-xs font-bold text-[var(--sv-accent-fg)] transition hover:bg-[var(--sv-accent-hover)]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Check Live Site</span>
                    </button>
                    {selectedMatch.watchUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          void loadPlayablePage(
                            selectedMatch.watchUrl!,
                            `${selectedMatch.homeTeam} vs ${selectedMatch.awayTeam}`,
                            'rust',
                            selectedMatch.homeLogo || selectedMatch.awayLogo,
                          )
                        }
                        className="inline-flex h-10 items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-4 text-xs font-semibold text-white transition hover:border-[var(--sv-accent)]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Try Match Page</span>
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {/* Cinematic Match Scoreboard & Controls Card */}
          <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#101218] p-4 sm:p-6">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 left-1/2 h-48 w-96 -translate-x-1/2 rounded-full bg-amber-500/10 blur-3xl"
            />
            <div className="relative space-y-4">
              {/* Team Matchup Scoreboard Row */}
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                <div className="flex min-w-0 flex-col items-center gap-2 text-center sm:flex-row sm:justify-end sm:gap-3 sm:text-right">
                  <span className="line-clamp-2 font-display text-sm font-bold text-white sm:order-1 sm:text-lg">
                    {selectedMatch.homeTeam}
                  </span>
                  {selectedMatch.homeLogo ? (
                    <img
                      src={selectedMatch.homeLogo}
                      alt={selectedMatch.homeTeam}
                      referrerPolicy="no-referrer"
                      className="h-11 w-11 shrink-0 rounded-full border border-white/15 bg-black/40 object-contain p-1.5 sm:order-2 sm:h-12 sm:w-12"
                    />
                  ) : (
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white/60 sm:order-2 sm:h-12 sm:w-12">
                      <Shield className="h-5 w-5" />
                    </span>
                  )}
                </div>

                <div className="flex min-w-[88px] flex-col items-center text-center font-mono">
                  {typeof selectedMatch.homeScore === 'number' &&
                  typeof selectedMatch.awayScore === 'number' ? (
                    <div className="rounded-2xl border border-amber-500/35 bg-black/55 px-3.5 py-1.5 text-xl font-extrabold text-white tabular-nums sm:text-2xl">
                      {selectedMatch.homeScore} – {selectedMatch.awayScore}
                    </div>
                  ) : (
                    <span className="rounded-full border border-white/15 bg-black/50 px-3 py-1 text-xs font-bold tracking-wider text-[var(--sv-accent)]">
                      VS
                    </span>
                  )}
                  <span className="mt-1 text-[10px] font-semibold tracking-wider text-white/55 uppercase">
                    {selectedMatch.status === 'live'
                      ? selectedMatch.statusText || 'LIVE NOW'
                      : new Date(selectedMatch.startTime).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                  </span>
                </div>

                <div className="flex min-w-0 flex-col items-center gap-2 text-center sm:flex-row sm:justify-start sm:gap-3 sm:text-left">
                  {selectedMatch.awayLogo ? (
                    <img
                      src={selectedMatch.awayLogo}
                      alt={selectedMatch.awayTeam}
                      referrerPolicy="no-referrer"
                      className="h-11 w-11 shrink-0 rounded-full border border-white/15 bg-black/40 object-contain p-1.5 sm:h-12 sm:w-12"
                    />
                  ) : (
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white/60 sm:h-12 sm:w-12">
                      <Shield className="h-5 w-5" />
                    </span>
                  )}
                  <span className="line-clamp-2 font-display text-sm font-bold text-white sm:text-lg">
                    {selectedMatch.awayTeam}
                  </span>
                </div>
              </div>

              {/* Primary Action Pills */}
              <div className="flex flex-wrap items-center justify-center gap-2 border-t border-white/10 pt-4 sm:justify-start">
                {onStartWatchParty && activeRustStream && activeRustStreamUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      onStartWatchParty({
                        title: `${selectedMatch.homeTeam} vs ${selectedMatch.awayTeam}`,
                        streamUrl: activeRustDirectVideo ? activeRustDirectVideo.url : activeRustStreamUrl,
                        pageUrl: activeRustStreamUrl,
                        posterUrl: selectedMatch.competitionLogo,
                        source: 'rust',
                        playbackKind: activeRustDirectVideo ? 'video' : 'embed',
                        format: activeRustDirectVideo
                          ? activeRustDirectVideo.format === 'mp4' || activeRustDirectVideo.format === 'webm'
                            ? activeRustDirectVideo.format
                            : 'hls'
                          : 'embed',
                      })
                    }
                    className="inline-flex h-10 items-center gap-2 rounded-full bg-[var(--sv-accent)] px-5 text-xs font-bold whitespace-nowrap text-[var(--sv-accent-fg)] shadow-lg shadow-black/40 transition hover:bg-[var(--sv-accent-hover)] active:scale-[0.97]"
                  >
                    <Users className="h-4 w-4" />
                    <span>Watch Party</span>
                  </button>
                )}

                {activeRustDirectVideo && (
                  <button
                    type="button"
                    onClick={() => onOpenCast(activeRustDirectVideo)}
                    className="inline-flex h-10 items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-4 text-xs font-semibold text-white transition hover:border-[var(--sv-accent)] active:scale-[0.97]"
                  >
                    <Tv className="h-3.5 w-3.5" />
                    <span>Cast</span>
                  </button>
                )}

                {activeRustStream?.backupUrl && (
                  <button
                    type="button"
                    onClick={() => setUseBackupStream((prev) => !prev)}
                    className={`inline-flex h-10 items-center gap-1.5 rounded-full border px-4 text-xs font-semibold transition active:scale-[0.97] ${
                      useBackupStream
                        ? 'border-amber-400/70 bg-amber-500/20 text-amber-200'
                        : 'border-white/15 bg-white/5 text-white/85 hover:border-[var(--sv-accent)]'
                    }`}
                  >
                    <span>{useBackupStream ? 'Using Backup' : 'Backup Server'}</span>
                  </button>
                )}
              </div>

              {/* Channel / Language Selector Chips */}
              {matchLiveStreams.length > 0 && (
                <div className="space-y-2 border-t border-white/10 pt-3">
                  <div className="font-mono text-[10px] font-semibold tracking-[0.18em] text-white/55 uppercase">
                    Broadcast Channels ({matchLiveStreams.length})
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {matchLiveStreams.map((stream) => {
                      const isSelected = activeRustStream?.id === stream.id;
                      return (
                        <button
                          key={stream.id}
                          type="button"
                          onClick={() => {
                            setActiveRustStream(stream);
                            setUseBackupStream(false);
                          }}
                          className={`rounded-full border px-4 py-1.5 text-xs font-semibold transition active:scale-[0.96] ${
                            isSelected
                              ? 'border-[var(--sv-accent)] bg-[var(--sv-accent)] text-[var(--sv-accent-fg)]'
                              : 'border-white/15 bg-black/45 text-white/85 hover:border-[var(--sv-accent)]/70'
                          }`}
                        >
                          {stream.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Other Live Broadcasts On Air Right Now */}
          {otherLiveStreams.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-[var(--sv-text)]">
                  Live Right Now
                </h3>
                <span className="font-mono text-[11px] text-white/55 tabular-nums">
                  {otherLiveStreams.length} on air
                </span>
              </div>
              <HorizontalSlider className="flex gap-2 pb-1" ariaLabel="Live broadcasts">
                {otherLiveStreams.slice(0, 12).map((stream) => (
                  <button
                    key={stream.id}
                    type="button"
                    onClick={() => handlePlayGlobalLiveStream(stream)}
                    className="inline-flex shrink-0 items-center gap-2 rounded-full border border-white/12 bg-[var(--sv-surface)] px-3.5 py-2 text-xs font-medium text-[var(--sv-text)] transition hover:border-[var(--sv-accent)]"
                  >
                    <span className="h-2 w-2 rounded-full bg-red-400 animate-pulse" />
                    <span className="max-w-[190px] truncate">{stream.title}</span>
                    <span className="rounded-full bg-[var(--sv-accent-soft)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--sv-accent)]">
                      {stream.label}
                    </span>
                  </button>
                ))}
              </HorizontalSlider>
            </section>
          )}
        </div>
      )}

      {/* Dedicated Netflix / Prime Video Movie & Web Series Watch Page */}
      {isWatchingMovie && (() => {
        const isSeries = Boolean(inspectData?.seasons?.length || inspectData?.episodes?.length);
        const seriesBaseTitle = selectedTitle || inspectData?.pageTitle || activeVideo?.title || 'Now Playing';
        const posterUrl = activeVideo?.posterUrl || inspectData?.images?.[0]?.url;
        const sortedSeasons = sortSeasonsAsc(inspectData?.seasons || []);
        const activeSeason =
          sortedSeasons.find(
            (s) =>
              s.active ||
              (inspectData?.finalUrl &&
                inspectData.finalUrl.toLowerCase().startsWith(s.url.replace(/\/+$/, '').toLowerCase())),
          ) || sortedSeasons[0];
        const baseEpisodes = sortEpisodes(inspectData?.episodes || [], 'asc');
        const activeEpIdx = baseEpisodes.findIndex(
          (ep) => ep.url === inspectData?.finalUrl || ep.active,
        );
        const activeEpisode =
          activeEpIdx >= 0 ? baseEpisodes[activeEpIdx] : baseEpisodes[0] || null;
        const sameSeasonNext =
          activeEpIdx >= 0 && activeEpIdx + 1 < baseEpisodes.length
            ? baseEpisodes[activeEpIdx + 1]
            : null;
        const nextEpisode = sameSeasonNext || nextSeasonFirstEpisode?.episode || null;
        const nextEpisodeBadge = sameSeasonNext
          ? `E${sameSeasonNext.number}`
          : nextSeasonFirstEpisode
            ? `${nextSeasonFirstEpisode.seasonLabel.replace(/^Season\s*/i, 'S')} · E${nextSeasonFirstEpisode.episode.number}`
            : '';
        const rawEpisodes = browsedEpisodes !== null ? browsedEpisodes : baseEpisodes;
        const episodes = sortEpisodes(rawEpisodes, episodeSortOrder);
        const isBrowsingDifferentSeason = Boolean(browsedSeasonUrl);
        void seriesProgressTick;
        const seriesProgress =
          isSeries && inspectData ? getSeriesProgress(inspectData.finalUrl) : null;
        const currentSeasonEpLabel =
          isSeries && (activeSeason || activeEpisode)
            ? [
                activeSeason?.label || null,
                activeEpisode ? `EP ${activeEpisode.number}` : null,
              ]
                .filter(Boolean)
                .join(' · ')
            : null;
        const displayTitle = seriesBaseTitle;
        const matchingCatalogItem =
          catalog?.items.find((it) => it.pageUrl === inspectData?.finalUrl) ||
          catalog?.spotlight?.find((it) => it.pageUrl === inspectData?.finalUrl) ||
          null;
        const isSavedLater = Boolean(
          matchingCatalogItem && watchLaterUrls?.has(matchingCatalogItem.pageUrl),
        );
        const relatedItems = (catalog?.items || [])
          .filter((it) => it.pageUrl !== inspectData?.finalUrl && it.title !== displayTitle)
          .slice(0, 6);

        return (
          <div className={`sv-fade-up space-y-5 ${mode === 'movies' ? '' : 'hidden'}`}>
            {/* Sleek Dedicated Watch Top Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex min-w-0 items-center gap-3">
                <button
                  type="button"
                  onClick={closeMoviePlayer}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-[var(--sv-surface)] px-3.5 text-xs font-semibold text-[var(--sv-text)] transition hover:border-[var(--sv-accent)] hover:text-[var(--sv-accent)] active:scale-[0.97]"
                  aria-label="Back to Browse"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span>Back</span>
                </button>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-mono text-[10px] font-semibold tracking-[0.2em] text-[var(--sv-accent)] uppercase">
                    <Flame className="h-3 w-3" />
                    <span>
                      {isSeries
                        ? currentSeasonEpLabel
                          ? `Web Series · ${currentSeasonEpLabel}`
                          : 'Web Series'
                        : 'Movie'}
                    </span>
                  </div>
                  <h2 className="truncate font-display text-base font-bold text-[var(--sv-text)] sm:text-lg">
                    {displayTitle}
                  </h2>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {inspectData && onShareMovieToChat && (
                  <button
                    type="button"
                    onClick={() =>
                      onShareMovieToChat(
                        inspectData.pageTitle || selectedTitle || 'Movie',
                        inspectData.finalUrl,
                      )
                    }
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-[var(--sv-surface)] px-3 text-xs font-semibold text-[var(--sv-text)] transition hover:border-[var(--sv-accent)] active:scale-[0.96]"
                    title="Send to a friend"
                  >
                    <Send className="h-3.5 w-3.5 text-[var(--sv-accent)]" />
                    <span className="hidden sm:inline">Send</span>
                  </button>
                )}

                {inspectData && (
                  <button
                    type="button"
                    onClick={() => onOpenInExtractor(inspectData.finalUrl)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-[var(--sv-surface)] px-3 text-xs font-semibold text-[var(--sv-muted)] transition hover:border-[var(--sv-accent)] hover:text-[var(--sv-text)] active:scale-[0.96]"
                    title="Open in Link Extractor"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Extractor</span>
                  </button>
                )}
              </div>
            </div>

            {/* Unobstructed Theater Stage (zero transform/overflow wrapping VideoTheater) */}
            {inspectLoading ? (
              <div className="flex aspect-video flex-col items-center justify-center gap-3 rounded-2xl border border-white/10 bg-[var(--sv-surface)] text-sm text-[var(--sv-muted)]">
                <Loader2 className="h-7 w-7 animate-spin text-[var(--sv-accent)]" />
                <span>{inspectLoadingMessage || `Preparing stream from ${SOURCE_LABELS[selectedSource]}…`}</span>
              </div>
            ) : (
              <div className="space-y-5">
                {inspectError && (
                  <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
                    {inspectError}
                  </div>
                )}

                {activeVideo && (
                  <VideoTheater
                    key={`${activeVideo.id}:${activeVideo.url}`}
                    video={activeVideo}
                    useRelay={useRelay}
                    theaterGlow={theaterGlow}
                    defaultPlaybackRate={defaultPlaybackRate}
                    initialTime={activeResumeTime}
                    onToggleRelay={onToggleRelay}
                    onRelaySessionBind={onRelaySessionBind}
                    onRelaySessionEnd={onRelaySessionEnd}
                    onOpenCast={(el) => onOpenCast(activeVideo, el)}
                    onVideoElementReady={handleMovieVideoElementReady}
                    onMinimizeToMini={
                      onMinimizeToMini
                        ? (curTime) => {
                            onMinimizeToMini(activeVideo, curTime);
                            closeMoviePlayer();
                          }
                        : undefined
                    }
                    onProgressUpdate={
                      inspectData
                        ? (currentTime, duration) => {
                            const progressTitle =
                              isSeries && currentSeasonEpLabel
                                ? `${seriesBaseTitle} · ${currentSeasonEpLabel}`
                                : inspectData.pageTitle || selectedTitle || activeVideo.title;

                            onProgressUpdate?.({
                              key: inspectData.finalUrl,
                              title: progressTitle,
                              pageUrl: inspectData.finalUrl,
                              streamUrl: activeVideo.url,
                              posterUrl: activeVideo.posterUrl || inspectData.images?.[0]?.url,
                              source: selectedSource,
                              currentTime,
                              duration,
                            });

                            if (isSeries) {
                              const prevWatched = Boolean(
                                seriesProgress?.episodes?.[inspectData.finalUrl]?.watched,
                              );
                              saveEpisodeProgress({
                                seriesOrEpisodeUrl: inspectData.finalUrl,
                                seriesTitle: seriesBaseTitle,
                                episodeUrl: inspectData.finalUrl,
                                episodeNumber: activeEpisode?.number || '01',
                                episodeTitle: activeEpisode?.title || progressTitle,
                                seasonNumber: activeSeason
                                  ? parseSeasonNumber(activeSeason.label, activeSeason.url)
                                  : undefined,
                                seasonLabel: activeSeason?.label,
                                currentTime,
                                duration,
                                nextEpisode: nextEpisode
                                  ? {
                                      url: nextEpisode.url,
                                      number: nextEpisode.number,
                                      title: nextEpisode.title,
                                    }
                                  : null,
                              });
                              const now = Date.now();
                              const becameWatched =
                                !prevWatched && duration > 0 && currentTime / duration >= 0.88;
                              if (becameWatched || now - lastProgressTickRef.current >= 4000) {
                                lastProgressTickRef.current = now;
                                setSeriesProgressTick((t) => t + 1);
                              }
                            }
                          }
                        : undefined
                    }
                    onOpenWatchParty={
                      onStartWatchParty
                        ? () =>
                            onStartWatchParty({
                              title: activeVideo.title || selectedTitle || 'Watch Party',
                              streamUrl: activeVideo.url,
                              pageUrl: inspectData?.finalUrl || undefined,
                              posterUrl: activeVideo.posterUrl,
                              source: selectedSource,
                              playbackKind: 'video',
                              format:
                                activeVideo.format === 'mp4' || activeVideo.format === 'webm'
                                  ? activeVideo.format
                                  : 'hls',
                            })
                        : undefined
                    }
                  />
                )}

                {/* Cinematic Title Detail Card */}
                <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#101218] p-4 sm:p-6">
                  {posterUrl && (
                    <>
                      <img
                        src={posterUrl}
                        alt=""
                        aria-hidden="true"
                        referrerPolicy="no-referrer"
                        className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-15 blur-2xl"
                      />
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#08090C]/95 via-[#08090C]/85 to-[#08090C]/70"
                      />
                    </>
                  )}

                  <div className="relative flex flex-col gap-4 sm:flex-row sm:items-start">
                    {posterUrl && (
                      <img
                        src={posterUrl}
                        alt={displayTitle}
                        referrerPolicy="no-referrer"
                        className="hidden aspect-[2/3] w-28 shrink-0 rounded-2xl border border-white/15 object-cover shadow-xl sm:block"
                      />
                    )}

                    <div className="min-w-0 flex-1 space-y-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-white/70">
                          <span className="font-semibold text-[var(--sv-accent)]">
                            {isSeries ? 'Web Series' : 'Movie'}
                          </span>
                          {currentSeasonEpLabel && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono font-semibold text-white">
                                {currentSeasonEpLabel}
                              </span>
                            </>
                          )}
                          {activeVideo?.format && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono uppercase">{activeVideo.format}</span>
                            </>
                          )}
                          {inspectData && inspectData.videos.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">
                                {inspectData.videos.length}{' '}
                                {inspectData.videos.length === 1 ? 'stream' : 'streams'}
                              </span>
                            </>
                          )}
                          {episodes.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">{episodes.length} episodes</span>
                            </>
                          )}
                        </div>
                        <h1 className="mt-1 font-display text-2xl font-extrabold leading-tight tracking-tight text-white sm:text-3xl">
                          {displayTitle}
                        </h1>
                      </div>

                      {/* Primary Action Pills */}
                      <div className="flex flex-wrap items-center gap-2">
                        {onStartWatchParty && activeVideo && (
                          <button
                            type="button"
                            onClick={() =>
                              onStartWatchParty({
                                title: activeVideo.title || selectedTitle || 'Watch Party',
                                streamUrl: activeVideo.url,
                                pageUrl: inspectData?.finalUrl || undefined,
                                posterUrl: activeVideo.posterUrl,
                                source: selectedSource,
                                playbackKind: 'video',
                                format:
                                  activeVideo.format === 'mp4' || activeVideo.format === 'webm'
                                    ? activeVideo.format
                                    : 'hls',
                              })
                            }
                            className="inline-flex h-10 items-center gap-2 rounded-full bg-[var(--sv-accent)] px-5 text-xs font-bold whitespace-nowrap text-[var(--sv-accent-fg)] shadow-lg shadow-black/40 transition hover:bg-[var(--sv-accent-hover)] active:scale-[0.97]"
                          >
                            <Users className="h-4 w-4" />
                            <span>Watch Party</span>
                          </button>
                        )}

                        {activeVideo && (
                          <button
                            type="button"
                            onClick={() => onOpenCast(activeVideo)}
                            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-4 text-xs font-semibold text-white backdrop-blur-xs transition hover:border-[var(--sv-accent)] active:scale-[0.97]"
                          >
                            <Tv className="h-3.5 w-3.5" />
                            <span>Cast</span>
                          </button>
                        )}

                        {matchingCatalogItem && onToggleWatchLater && (
                          <button
                            type="button"
                            onClick={() => onToggleWatchLater(matchingCatalogItem)}
                            className={`inline-flex h-10 items-center gap-1.5 rounded-full border px-4 text-xs font-semibold transition active:scale-[0.97] ${
                              isSavedLater
                                ? 'border-[var(--sv-accent)] bg-[var(--sv-accent-soft)] text-[var(--sv-accent)]'
                                : 'border-white/20 bg-white/10 text-white hover:border-white/40'
                            }`}
                          >
                            <Bookmark className={`h-3.5 w-3.5 ${isSavedLater ? 'fill-current' : ''}`} />
                            <span>{isSavedLater ? 'Saved' : 'Watch Later'}</span>
                          </button>
                        )}

                        {nextEpisode && (
                          <button
                            type="button"
                            onClick={() =>
                              void loadPlayablePage(
                                nextEpisode.url,
                                seriesBaseTitle,
                                selectedSource,
                                posterUrl,
                              )
                            }
                            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[var(--sv-accent)]/60 bg-[var(--sv-accent-soft)] px-4 text-xs font-bold text-[var(--sv-accent)] transition hover:bg-[var(--sv-accent)] hover:text-[var(--sv-accent-fg)] active:scale-[0.97]"
                          >
                            <Play className="h-3.5 w-3.5 fill-current" />
                            <span>Next: {nextEpisodeBadge}</span>
                          </button>
                        )}
                      </div>

                      {/* Quality / Server Selector Chips */}
                      {inspectData && inspectData.videos.length > 1 && (
                        <div className="space-y-2 border-t border-white/10 pt-3">
                          <div className="font-mono text-[10px] font-semibold tracking-[0.18em] text-white/60 uppercase">
                            Streams &amp; Quality
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {inspectData.videos.map((v, idx) => {
                              const active = activeVideo?.id === v.id;
                              return (
                                <button
                                  key={v.id}
                                  type="button"
                                  onClick={() => setActiveVideo(v)}
                                  className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition active:scale-[0.96] ${
                                    active
                                      ? 'border-[var(--sv-accent)] bg-[var(--sv-accent)] text-[var(--sv-accent-fg)]'
                                      : 'border-white/15 bg-black/45 text-white/85 hover:border-[var(--sv-accent)]/70'
                                  }`}
                                >
                                  {v.qualityLabel || `Server ${idx + 1}`} · {v.format.toUpperCase()}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </section>

                {/* Netflix-Style Web Series Seasons & Episodes Browser */}
                {inspectData && (sortedSeasons.length > 0 || episodes.length > 0) && (
                  <section className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <h2 className="font-display text-xl font-extrabold tracking-tight text-[var(--sv-text)]">
                          Episodes
                        </h2>
                        {episodes.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setEpisodeSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))
                            }
                            className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-[var(--sv-surface)] px-3 py-1 text-[11px] font-semibold text-[var(--sv-muted)] transition hover:border-[var(--sv-accent)]/60 hover:text-[var(--sv-text)]"
                          >
                            <ArrowDownUp className="h-3 w-3" />
                            <span>{episodeSortOrder === 'asc' ? 'Oldest first' : 'Latest first'}</span>
                          </button>
                        )}
                      </div>
                      {nextEpisode && (
                        <button
                          type="button"
                          onClick={() =>
                            void loadPlayablePage(
                              nextEpisode.url,
                              seriesBaseTitle,
                              selectedSource,
                              posterUrl,
                            )
                          }
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--sv-accent)] transition hover:text-[var(--sv-accent-hover)]"
                        >
                          <span>Play Next ({nextEpisodeBadge})</span>
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Season Tabs — sorted Season 1 -> N, selects season WITHOUT auto-playing */}
                    {sortedSeasons.length > 0 && (
                      <HorizontalSlider className="flex items-center gap-2 pb-1" ariaLabel="Seasons">
                        {sortedSeasons.map((s) => {
                          const isSelectedSeason = browsedSeasonUrl
                            ? browsedSeasonUrl === s.url
                            : s.active;
                          return (
                            <button
                              key={s.url}
                              type="button"
                              onClick={() => void loadSeasonEpisodes(s)}
                              className={`shrink-0 rounded-full border px-4 py-2 text-xs font-bold whitespace-nowrap transition active:scale-[0.97] ${
                                isSelectedSeason
                                  ? 'border-[var(--sv-accent)] bg-[var(--sv-accent)] text-[var(--sv-accent-fg)]'
                                  : 'border-white/10 bg-[var(--sv-surface)] text-[var(--sv-text)]/85 hover:border-[var(--sv-accent)]/60'
                              }`}
                            >
                              {s.label}
                            </button>
                          );
                        })}
                      </HorizontalSlider>
                    )}

                    {/* Browsing Hint when viewing a different season than what's currently playing */}
                    {isBrowsingDifferentSeason && !seasonLoading && (
                      <p className="text-xs text-[var(--sv-muted)]">
                        Showing <span className="font-semibold text-[var(--sv-text)]">{browsedSeasonLabel}</span> — tap any episode below to play it.
                      </p>
                    )}

                    {/* Season Loading State */}
                    {seasonLoading ? (
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                        {[0, 1, 2, 3, 4, 5].map((i) => (
                          <div
                            key={i}
                            className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[var(--sv-surface)] p-2.5"
                          >
                            <div className="aspect-video w-28 shrink-0 animate-pulse rounded-xl bg-white/10" />
                            <div className="flex-1 space-y-2">
                              <div className="h-3 w-16 animate-pulse rounded bg-white/10" />
                              <div className="h-4 w-3/4 animate-pulse rounded bg-white/10" />
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : seasonError ? (
                      <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-300">
                        {seasonError}
                      </div>
                    ) : episodes.length > 0 ? (
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                        {episodes.map((ep) => {
                          const isPlayingNow =
                            ep.url === inspectData.finalUrl || (!isBrowsingDifferentSeason && ep.active);
                          const epProg = seriesProgress?.episodes?.[ep.url];
                          const pct =
                            epProg && epProg.duration > 0 && epProg.currentTime >= 12
                              ? Math.min(100, Math.max(4, Math.round((epProg.currentTime / epProg.duration) * 100)))
                              : 0;
                          return (
                            <button
                              key={ep.url}
                              type="button"
                              onClick={() =>
                                void loadPlayablePage(
                                  ep.url,
                                  seriesBaseTitle,
                                  selectedSource,
                                  posterUrl,
                                )
                              }
                              className={`group flex items-center gap-3 overflow-hidden rounded-2xl border p-2.5 text-left transition active:scale-[0.98] ${
                                isPlayingNow
                                  ? 'border-[var(--sv-accent)] bg-[var(--sv-accent-soft)] shadow-lg shadow-black/30'
                                  : 'border-white/10 bg-[var(--sv-surface)] hover:border-[var(--sv-accent)]/50 hover:bg-[var(--sv-surface-2)]'
                              }`}
                            >
                              {/* Cinematic 16:9 Episode Preview Tile */}
                              <div className="relative flex aspect-video w-28 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#08090C]">
                                {posterUrl ? (
                                  <img
                                    src={posterUrl}
                                    alt=""
                                    aria-hidden="true"
                                    referrerPolicy="no-referrer"
                                    className="h-full w-full object-cover opacity-55 transition duration-300 group-hover:scale-105 group-hover:opacity-75"
                                  />
                                ) : null}
                                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/30" />
                                <span
                                  className={`relative inline-flex h-8 w-8 items-center justify-center rounded-full border backdrop-blur-xs transition ${
                                    isPlayingNow
                                      ? 'border-[var(--sv-accent)] bg-[var(--sv-accent)] text-[var(--sv-accent-fg)]'
                                      : 'border-white/35 bg-black/55 text-white group-hover:border-[var(--sv-accent)] group-hover:bg-[var(--sv-accent)] group-hover:text-[var(--sv-accent-fg)]'
                                  }`}
                                >
                                  <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
                                </span>
                                <span className="absolute bottom-1 left-1.5 font-mono text-[9px] font-bold tracking-wider text-white/95 uppercase drop-shadow">
                                  {isPlayingNow ? 'Playing' : `EP ${ep.number}`}
                                </span>
                                {epProg?.watched && !isPlayingNow && (
                                  <span
                                    title="Watched"
                                    className="absolute top-1 right-1 inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500 text-black shadow"
                                  >
                                    <Check className="h-2.5 w-2.5 stroke-[3]" />
                                  </span>
                                )}
                                {pct > 0 && !epProg?.watched && (
                                  <span className="absolute right-0 bottom-0 left-0 h-1 bg-white/20">
                                    <span
                                      className="block h-full bg-[var(--sv-accent)]"
                                      style={{ width: `${pct}%` }}
                                    />
                                  </span>
                                )}
                              </div>

                              {/* Episode Info */}
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={`font-mono text-[10px] font-bold uppercase ${
                                      isPlayingNow ? 'text-[var(--sv-accent)]' : 'text-[var(--sv-muted)]'
                                    }`}
                                  >
                                    Episode {ep.number}
                                  </span>
                                  {ep.duration && (
                                    <>
                                      <span className="text-[var(--sv-muted)]" aria-hidden="true">
                                        ·
                                      </span>
                                      <span className="font-mono text-[10px] text-[var(--sv-muted)] tabular-nums">
                                        {ep.duration}
                                      </span>
                                    </>
                                  )}
                                  {epProg?.watched && (
                                    <span className="font-mono text-[9.5px] font-semibold text-emerald-400">
                                      · Watched
                                    </span>
                                  )}
                                </div>
                                <div
                                  className={`line-clamp-2 text-xs font-bold leading-snug sm:text-sm ${
                                    isPlayingNow
                                      ? 'text-white'
                                      : 'text-[var(--sv-text)] group-hover:text-[var(--sv-accent)]'
                                  }`}
                                >
                                  {ep.title}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="rounded-2xl border border-white/10 bg-[var(--sv-surface)] px-4 py-6 text-center text-xs text-[var(--sv-muted)]">
                        No episodes listed for this season yet.
                      </div>
                    )}
                  </section>
                )}

                {/* More Like This (3-column poster rail from loaded catalog) */}
                {relatedItems.length > 0 && (
                  <section className="space-y-3 pt-2">
                    <h2 className="font-display text-lg font-bold tracking-tight text-[var(--sv-text)] sm:text-xl">
                      More Like This
                    </h2>
                    <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 sm:gap-3.5 md:grid-cols-6">
                      {relatedItems.map((rel) => {
                        const showRelImg = rel.posterUrl && !brokenPosters[rel.id];
                        return (
                          <button
                            key={rel.pageUrl}
                            type="button"
                            onClick={() => handleSelectItem(rel)}
                            className="group flex flex-col text-left active:scale-[0.97]"
                          >
                            <div className="sv-poster-card relative aspect-[2/3] w-full overflow-hidden rounded-xl border border-white/10 bg-[var(--sv-surface)]">
                              {showRelImg ? (
                                <img
                                  src={rel.posterUrl}
                                  alt={rel.title}
                                  referrerPolicy="no-referrer"
                                  loading="lazy"
                                  onError={() =>
                                    setBrokenPosters((prev) => ({ ...prev, [rel.id]: true }))
                                  }
                                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center bg-[var(--sv-surface-2)] text-[var(--sv-muted)]">
                                  <Clapperboard className="h-6 w-6 opacity-60" />
                                </div>
                              )}
                              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/80 to-transparent" />
                            </div>
                            <div className="mt-1.5 line-clamp-1 text-[12px] font-semibold text-[var(--sv-text)] group-hover:text-[var(--sv-accent)]">
                              {rel.title}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* Browse Feed (hidden while active mode's Watch Page or Sports match player is open) */}
      {!isActiveModeWatching && (
      <>
      {/* Movies View: Expandable Search + Cinematic Hero Carousel + Category Strip */}
      {!isRust ? (
        <div className="space-y-4">
          {/* Expandable Search Bar (opened via top bar Search icon or when a query is active) */}
          {(searchBarOpen || activeQuery) && (
            <form onSubmit={handleSearchSubmit} className="sv-fade-up flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[var(--sv-muted)]" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search movies, series, year, genre, or language…"
                  aria-label="Search Movies"
                  className="w-full rounded-full border border-[var(--sv-border)] bg-[var(--sv-surface)] py-2.5 pr-10 pl-11 text-sm text-[var(--sv-text)] placeholder:text-[var(--sv-muted)]/70 focus:border-[var(--sv-accent)] focus:outline-none"
                />
                {(searchInput || activeQuery) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setActiveQuery('');
                      setPage(1);
                    }}
                    className="absolute top-1/2 right-3 -translate-y-1/2 rounded-full p-1 text-[var(--sv-muted)] hover:text-[var(--sv-text)]"
                    aria-label="Clear search"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                disabled={catalogLoading}
                className="inline-flex h-10 shrink-0 items-center justify-center rounded-full bg-[var(--sv-accent)] px-5 text-xs font-semibold whitespace-nowrap text-[var(--sv-accent-fg)] transition hover:bg-[var(--sv-accent-hover)] disabled:opacity-60"
              >
                Search
              </button>
              <button
                type="button"
                onClick={() => {
                  setSearchBarOpen(false);
                  if (!activeQuery) setSearchInput('');
                }}
                aria-label="Close search bar"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--sv-border)] bg-[var(--sv-surface)] text-[var(--sv-muted)] transition hover:text-[var(--sv-text)]"
              >
                <X className="h-4 w-4" />
              </button>
            </form>
          )}

          {/* Cinematic Featured Hero Banner (Netflix / Prime Video style) */}
          {showHero && activeHero && (() => {
            const heroSaved = Boolean(watchLaterUrls?.has(activeHero.pageUrl));
            const heroMeta = [
              activeHero.kind === 'series' ? 'Series' : 'Movie',
              ...activeHero.languages.slice(0, 2).map((l) => l.toUpperCase()),
              activeHero.qualityBadge,
            ].filter(Boolean);
            const stepHero = (delta: number) => {
              if (heroItems.length <= 1) return;
              setHeroIndex((idx) => (idx + delta + heroItems.length) % heroItems.length);
            };
            const handleHeroSwipeStart = (clientX: number, clientY: number) => {
              heroSwipeRef.current = { x: clientX, y: clientY, active: true };
            };
            const handleHeroSwipeMove = (clientX: number, clientY: number) => {
              const s = heroSwipeRef.current;
              if (!s.active) return;
              const dx = clientX - s.x;
              const dy = clientY - s.y;
              if (Math.abs(dx) >= 34 && Math.abs(dx) > Math.abs(dy) * 1.15) {
                s.active = false;
                stepHero(dx < 0 ? 1 : -1);
              }
            };
            const handleHeroSwipeEnd = (clientX: number, clientY: number) => {
              const s = heroSwipeRef.current;
              if (!s.active) return;
              s.active = false;
              const dx = clientX - s.x;
              const dy = clientY - s.y;
              if (Math.abs(dx) >= 28 && Math.abs(dx) > Math.abs(dy) * 1.1) {
                stepHero(dx < 0 ? 1 : -1);
              }
            };
            return (
              <section
                onTouchStart={(e) => {
                  const t = e.touches[0];
                  if (t) handleHeroSwipeStart(t.clientX, t.clientY);
                }}
                onTouchMove={(e) => {
                  const t = e.touches[0];
                  if (t) handleHeroSwipeMove(t.clientX, t.clientY);
                }}
                onTouchEnd={(e) => {
                  const t = e.changedTouches[0];
                  if (t) handleHeroSwipeEnd(t.clientX, t.clientY);
                }}
                onTouchCancel={() => {
                  heroSwipeRef.current.active = false;
                }}
                onPointerDown={(e) => {
                  if (e.pointerType === 'mouse' && e.button === 0) {
                    handleHeroSwipeStart(e.clientX, e.clientY);
                  }
                }}
                onPointerUp={(e) => {
                  if (e.pointerType === 'mouse') {
                    handleHeroSwipeEnd(e.clientX, e.clientY);
                  }
                }}
                style={{ touchAction: 'pan-y' }}
                className="relative min-h-[290px] overflow-hidden rounded-3xl border border-white/10 bg-[var(--sv-surface)] select-none sm:min-h-[380px] lg:min-h-[430px]"
              >
                {activeHero.posterUrl && !brokenPosters[activeHero.id] ? (
                  <img
                    key={activeHero.pageUrl}
                    src={activeHero.posterUrl}
                    alt={activeHero.title}
                    draggable={false}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setBrokenPosters((prev) => ({ ...prev, [activeHero.id]: true }))
                    }
                    className="sv-fade-up absolute inset-0 h-full w-full object-cover object-center sm:object-[center_22%]"
                  />
                ) : (
                  <div className="absolute inset-0 bg-gradient-to-br from-[var(--sv-surface-2)] via-[var(--sv-surface)] to-[var(--sv-bg)]" />
                )}

                {/* Layered measured contrast scrims so headline & CTA stay sharp on any artwork */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#08090C]/95 via-[#08090C]/65 to-[#08090C]/15"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#08090C] via-transparent to-[#08090C]/25"
                />

                <div className="relative z-10 flex min-h-[290px] flex-col justify-end p-5 pb-9 sm:min-h-[380px] sm:max-w-xl sm:justify-center sm:p-9 lg:min-h-[430px] lg:max-w-2xl lg:p-11">
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-[11px] font-semibold tracking-[0.22em] text-[var(--sv-accent)] uppercase">
                      Featured
                    </span>
                    <span className="h-px w-12 bg-[var(--sv-accent)]/60" aria-hidden="true" />
                  </div>

                  <h1 className="mt-2.5 line-clamp-2 font-display text-3xl font-extrabold leading-[1.06] tracking-tight text-white [text-wrap:balance] sm:text-4xl lg:text-5xl">
                    {activeHero.title}
                  </h1>

                  <p className="mt-2.5 line-clamp-2 text-sm text-white/80 sm:text-base">
                    {activeHero.subtitle || heroMeta.join(' · ')}
                  </p>

                  {activeHero.subtitle && heroMeta.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-white/65">
                      {heroMeta.map((part, idx) => (
                        <span key={`${part}-${idx}`} className="inline-flex items-center gap-2">
                          {idx > 0 && <span aria-hidden="true">·</span>}
                          <span>{part}</span>
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="mt-5 flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleSelectItem(activeHero)}
                      className="inline-flex h-11 items-center gap-2 rounded-full bg-[var(--sv-accent)] px-6 text-sm font-bold whitespace-nowrap text-[var(--sv-accent-fg)] shadow-lg shadow-black/40 transition hover:bg-[var(--sv-accent-hover)] active:scale-[0.97]"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      <span>Play Now</span>
                    </button>

                    {onToggleWatchLater && (
                      <button
                        type="button"
                        onClick={() => onToggleWatchLater(activeHero)}
                        aria-label={heroSaved ? 'Remove from Watch Later' : 'Save to Watch Later'}
                        title={heroSaved ? 'Remove from Watch Later' : 'Save to Watch Later'}
                        className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border backdrop-blur-sm transition active:scale-[0.95] ${
                          heroSaved
                            ? 'border-[var(--sv-accent)] bg-[var(--sv-accent)]/20 text-[var(--sv-accent)]'
                            : 'border-white/25 bg-white/10 text-white hover:border-white/50 hover:bg-white/20'
                        }`}
                      >
                        <Bookmark className={`h-4.5 w-4.5 ${heroSaved ? 'fill-current' : ''}`} />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setSpinOpen(true)}
                      aria-label="Open Mystery Spin picker"
                      title="Mystery Spin — pick something for me"
                      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/25 bg-white/10 text-white backdrop-blur-sm transition hover:border-[var(--sv-accent)] hover:text-[var(--sv-accent)] active:scale-[0.95]"
                    >
                      <Dices className="h-4.5 w-4.5" />
                    </button>
                  </div>
                </div>

                {/* Hero Carousel Dots */}
                {heroItems.length > 1 && (
                  <div className="absolute right-0 bottom-3.5 left-0 z-10 flex items-center justify-center gap-1.5">
                    {heroItems.map((item, idx) => {
                      const active = idx === heroIndex % heroItems.length;
                      return (
                        <button
                          key={item.pageUrl}
                          type="button"
                          onClick={() => setHeroIndex(idx)}
                          aria-label={`Show featured title ${idx + 1}: ${item.title}`}
                          className={`h-1.5 rounded-full transition-all ${
                            active
                              ? 'w-5 bg-[var(--sv-accent)]'
                              : 'w-1.5 bg-white/40 hover:bg-white/70'
                          }`}
                        />
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })()}

          {/* Horizontal Category & Platform Bar (matches mockup) */}
          <HorizontalSlider className="flex items-center gap-2 pb-1" ariaLabel="Categories and platforms">
            {(
              [
                { id: 'for-you', label: 'For You', icon: Compass, filter: DEFAULT_FILTER },
                {
                  id: 'movies',
                  label: 'Movies',
                  icon: Clapperboard,
                  filter: { category: 'movie' as CatalogCategory, label: 'Movies' },
                },
                {
                  id: 'series',
                  label: 'Series',
                  icon: Tv,
                  filter: { category: 'series' as CatalogCategory, label: 'Series' },
                },
                {
                  id: 'latest',
                  label: 'Recently Added',
                  icon: Star,
                  filter: { category: 'latest' as CatalogCategory, label: 'Recently Added' },
                },
              ]
            ).map((cat) => {
              const Icon = cat.icon;
              const active = !activeQuery && isFilterEqual(activeFilter, cat.filter);
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => applyFilter(cat.filter)}
                  className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold whitespace-nowrap transition active:scale-[0.97] ${
                    active
                      ? 'border-[var(--sv-accent)] bg-[var(--sv-accent-soft)] text-[var(--sv-accent)]'
                      : 'border-[var(--sv-border)] bg-[var(--sv-surface)] text-[var(--sv-text)]/90 hover:border-[var(--sv-muted)]/60 hover:text-[var(--sv-text)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{cat.label}</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex shrink-0 items-center gap-2 rounded-full border border-[var(--sv-border)] bg-[var(--sv-surface)] px-4 py-2 text-xs font-semibold whitespace-nowrap text-[var(--sv-text)]/90 transition hover:border-[var(--sv-accent)] hover:text-[var(--sv-accent)] active:scale-[0.97]"
              aria-label="Open categories, platforms, languages and genres"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
              <span>Filters</span>
            </button>

            <span className="mx-0.5 h-5 w-px shrink-0 bg-[var(--sv-border)]" aria-hidden="true" />

            {QUICK_PLATFORMS.map((plat) => {
              const active = !activeQuery && isFilterEqual(activeFilter, plat.filter);
              return (
                <button
                  key={plat.id}
                  type="button"
                  onClick={() => applyFilter(plat.filter)}
                  title={plat.label}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-bold whitespace-nowrap transition ${
                    active
                      ? 'border-[var(--sv-accent)] bg-[var(--sv-accent-soft)] text-[var(--sv-text)]'
                      : 'border-[var(--sv-border)] bg-[var(--sv-surface)] text-[var(--sv-muted)] hover:border-[var(--sv-accent)]/70 hover:text-[var(--sv-text)]'
                  }`}
                >
                  <span className={active ? 'text-[var(--sv-accent)]' : plat.badgeColor}>
                    {plat.shortCode}
                  </span>
                </button>
              );
            })}

            {QUICK_CATEGORIES.slice(4).map((cat) => {
              const active = !activeQuery && isFilterEqual(activeFilter, cat.filter);
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => applyFilter(cat.filter)}
                  className={`shrink-0 rounded-full border px-3.5 py-2 text-xs font-medium whitespace-nowrap transition ${
                    active
                      ? 'border-[var(--sv-accent)] bg-[var(--sv-accent)] text-[var(--sv-accent-fg)]'
                      : 'border-[var(--sv-border)] bg-[var(--sv-surface)] text-[var(--sv-muted)] hover:border-[var(--sv-accent)] hover:text-[var(--sv-text)]'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </HorizontalSlider>
        </div>
      ) : (
        /* Dedicated Sports (Rust) Header + Search + League Filters */
        <section className="relative overflow-hidden rounded-2xl border border-[#34245C] bg-gradient-to-br from-[#190D33]/92 via-[#2E1065]/78 to-[#140E24]/92 p-4 backdrop-blur-md sm:p-5">
          <img
            src={RUST_BG_IMAGE}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 h-full w-full object-cover object-[center_18%] opacity-40 mix-blend-multiply sm:w-3/4"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(90deg, rgba(20, 14, 36, 0.94) 0%, rgba(20, 14, 36, 0.68) 48%, rgba(46, 16, 101, 0.25) 100%)',
            }}
          />

          <div className="relative z-10">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#4C3482] bg-[#0B0714]/80 text-white transition hover:border-[#A855F7]"
                  aria-label="Open sports leagues and favorites menu"
                >
                  <Menu className="h-4.5 w-4.5" />
                </button>
                <div>
                  <h1 className="font-display text-xl font-extrabold tracking-tight text-white">
                    Live Sports
                  </h1>
                  <p className="text-[11px] text-purple-200/75">
                    Matches, standings &amp; kickoff alerts
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPrefsOpen(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#4C3482] bg-[#0B0714]/75 px-3.5 text-xs font-semibold text-purple-100 transition hover:border-[#A855F7]"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Preferences</span>
              </button>
            </div>

            <form onSubmit={handleSearchSubmit} className="mt-4 flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-purple-200/60" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search teams, leagues, or matches…"
                  aria-label="Search sports"
                  className="w-full rounded-full border border-[#34245C] bg-[#0B0714]/85 py-2.5 pr-10 pl-10 text-sm text-white placeholder:text-purple-200/50 focus:border-[#A855F7] focus:outline-none"
                />
                {(searchInput || activeQuery) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setActiveQuery('');
                      setPage(1);
                    }}
                    className="absolute top-1/2 right-3 -translate-y-1/2 rounded-full p-1 text-purple-200/70 hover:text-white"
                    aria-label="Clear search"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                disabled={catalogLoading}
                className="inline-flex shrink-0 items-center justify-center rounded-full bg-[#A855F7] px-5 py-2.5 text-xs font-semibold whitespace-nowrap text-white transition hover:bg-[#C084FC] disabled:opacity-60"
              >
                Search
              </button>
            </form>

            <HorizontalSlider className="mt-3.5 flex items-center gap-2 pb-1" ariaLabel="Sports categories and leagues">
              {RUST_QUICK_CATEGORIES.map((cat) => {
                const active = !activeQuery && isFilterEqual(activeFilter, cat.filter);
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => applyFilter(cat.filter)}
                    className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                      active
                        ? 'border-[#A855F7] bg-[#A855F7] text-white'
                        : 'border-[#34245C] bg-[#0B0714]/80 text-purple-100 hover:border-[#A855F7]'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}

              <span className="h-4 w-px shrink-0 bg-[#34245C]" aria-hidden="true" />

              {RUST_LEAGUE_CHIPS.map((league) => {
                const active = !activeQuery && isFilterEqual(activeFilter, league.filter);
                return (
                  <button
                    key={league.id}
                    type="button"
                    onClick={() => applyFilter(league.filter)}
                    className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition ${
                      active
                        ? 'border-[#A855F7] bg-[#A855F7]/20 text-white'
                        : 'border-[#34245C] bg-[#0B0714]/75 text-purple-200/75 hover:border-[#A855F7] hover:text-white'
                    }`}
                  >
                    {league.label}
                  </button>
                );
              })}
            </HorizontalSlider>
          </div>
        </section>
      )}

      {/* Matchday Hype Mode Live Goal Celebration Banner */}
      {isRust && hypeBanner && (
        <div
          role="status"
          className="sv-hype-flash sv-sheet-up flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/75 bg-gradient-to-r from-[#2E1065]/95 via-[#581C87]/95 to-[#1E1B4B]/95 px-5 py-3.5 text-white shadow-2xl"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-400 text-lg font-black text-black">
              ⚽
            </span>
            <div>
              <div className="font-mono text-[10px] font-bold tracking-widest text-amber-300 uppercase">
                GOAL! · {hypeBanner.competition}
              </div>
              <div className="font-display text-base font-extrabold tracking-tight">
                {hypeBanner.homeTeam}{' '}
                <span className="mx-1 rounded bg-black/45 px-2 py-0.5 font-mono text-amber-300 tabular-nums">
                  {hypeBanner.homeScore}–{hypeBanner.awayScore}
                </span>{' '}
                {hypeBanner.awayTeam}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setHypeBanner(null)}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/20 text-white/85 transition hover:bg-white/10 hover:text-white"
            aria-label="Dismiss goal alert"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Continue Watching Landscape Rail (Netflix / Prime style) */}
      {!isRust && resumeItems.length > 0 && (
        <section className="space-y-3 pt-1">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold tracking-tight text-[var(--sv-text)] sm:text-xl">
              Continue Watching
            </h2>
            {onOpenHistory && (
              <button
                type="button"
                onClick={onOpenHistory}
                className="inline-flex items-center gap-0.5 text-xs font-semibold text-[var(--sv-accent)] transition hover:text-[var(--sv-accent-hover)]"
              >
                <span>See All</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <HorizontalSlider className="flex gap-2.5 pb-1 sm:gap-3.5" ariaLabel="Continue Watching">
            {resumeItems.map((item) => {
              const pct =
                item.duration > 0
                  ? Math.min(98, Math.max(4, Math.round((item.currentTime / item.duration) * 100)))
                  : 18;
              const remainingSec =
                item.duration > item.currentTime ? item.duration - item.currentTime : 0;
              const remainingLabel =
                remainingSec >= 3600
                  ? `${Math.floor(remainingSec / 3600)}h ${Math.floor((remainingSec % 3600) / 60)}m left`
                  : remainingSec >= 60
                    ? `${Math.floor(remainingSec / 60)}m left`
                    : `${formatPartyTimestamp(item.currentTime)}${item.duration > 0 ? ` / ${formatPartyTimestamp(item.duration)}` : ''}`;
              return (
                <div
                  key={item.key}
                  className="group relative w-[164px] shrink-0 sm:w-56 md:w-64"
                >
                  <button
                    type="button"
                    onClick={() => onResumeItem?.(item)}
                    className="block w-full text-left active:scale-[0.98]"
                  >
                    <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-white/10 bg-[var(--sv-surface)]">
                      {item.posterUrl ? (
                        <img
                          src={item.posterUrl}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          draggable={false}
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-[var(--sv-surface-2)] text-[var(--sv-muted)]">
                          <Clapperboard className="h-6 w-6 opacity-60" />
                        </div>
                      )}
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-black/20" />
                      <span className="absolute top-2.5 left-2.5 inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/35 bg-black/55 text-white backdrop-blur-xs transition group-hover:scale-105 group-hover:border-[var(--sv-accent)] group-hover:bg-[var(--sv-accent)] group-hover:text-[var(--sv-accent-fg)]">
                        <Play className="ml-0.5 h-3 w-3 fill-current" />
                      </span>
                      <div className="absolute inset-x-0 bottom-0 h-1 bg-white/20">
                        <div
                          className="h-full bg-[var(--sv-accent)]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </button>

                  <div className="mt-2 flex items-start justify-between gap-2 px-0.5">
                    <button
                      type="button"
                      onClick={() => onResumeItem?.(item)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="truncate text-[13px] font-semibold text-[var(--sv-text)] group-hover:text-[var(--sv-accent)]">
                        {item.title}
                      </div>
                      <div className="mt-0.5 truncate text-[11px] text-[var(--sv-muted)] tabular-nums">
                        {remainingLabel}
                      </div>
                    </button>
                    {onDismissResume && (
                      <button
                        type="button"
                        onClick={() => onDismissResume(item.key)}
                        title="Remove from Continue Watching"
                        aria-label={`Remove ${item.title} from Continue Watching`}
                        className="shrink-0 rounded-full p-1 text-[var(--sv-muted)] transition hover:bg-[var(--sv-surface-2)] hover:text-[var(--sv-text)]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </HorizontalSlider>
        </section>
      )}

      {/* Dedicated Rust Sports View */}
      {isRust ? (
        <>
          <RustSportsView
            category={activeFilter.category}
            tag={activeFilter.tag}
            query={activeQuery}
            matches={catalog?.sportsMatches || []}
            articles={catalog?.sportsArticles || []}
            standings={catalog?.sportsStandings || []}
            loading={catalogLoading}
            error={catalogError}
            favoriteTeams={favoriteTeams}
            favoriteLeagues={favoriteLeagues}
            favoritePlayers={favoritePlayers}
            preferences={rustPreferences}
            onOpenPreferences={() => setPrefsOpen(true)}
            onOpenFavorites={openFavoritesDrawer}
            onToggleFavoriteTeam={onToggleFavoriteTeam}
            onRetry={() => void fetchCatalog(source, activeFilter, activeQuery, page, true)}
            onResetFilter={() => applyFilter(DEFAULT_FILTER)}
            onPlayMatch={handlePlayRustMatch}
            onOpenArticle={(article) => {
              onOpenInExtractor(article.url);
            }}
            predictions={predictions}
            friendPredictions={friendPredictions}
            onSavePrediction={onSavePrediction}
            liveStreams={globalLiveStreams}
            liveCheckLoading={rustLiveLoading}
            liveCheckError={rustLiveError}
            liveCheckedAt={rustLiveCheckedAt}
            liveUpdatedAt={rustLiveUpdated}
            onCheckLiveSite={() => void refreshRustLiveFeeds(null, true)}
            onPlayLiveStream={handlePlayGlobalLiveStream}
          />
          <RustPreferencesDrawer
            open={prefsOpen}
            preferences={rustPreferences}
            browserPermission={browserPermission}
            onRequestBrowserPermission={onRequestBrowserPermission}
            onUpdate={onUpdateRustPreferences}
            onClose={() => setPrefsOpen(false)}
          />
        </>
      ) : (
        <>

      {/* Catalog Error State */}
      {catalogError && (
        <section className="sv-glass rounded-2xl border border-red-500/40 bg-red-500/10 p-5 text-center">
          <p className="text-sm font-medium text-red-400">{catalogError}</p>
          <button
            type="button"
            onClick={() => void fetchCatalog(source, activeFilter, activeQuery, page, true)}
            className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-red-500/40 bg-[var(--sv-bg)] px-3.5 py-2 text-xs font-semibold text-[var(--sv-text)] transition hover:border-[var(--sv-accent)] active:scale-[0.97]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
        </section>
      )}

      {/* Catalog Loading Skeleton */}
      {catalogLoading && (
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6">
          {Array.from({ length: 12 }).map((_, idx) => (
            <div
              key={idx}
              className="overflow-hidden rounded-2xl border border-[var(--sv-border)] bg-[var(--sv-surface)]/80"
            >
              <div className="aspect-[2/3] animate-pulse bg-[var(--sv-surface-2)]" />
              <div className="space-y-1.5 p-2.5">
                <div className="h-3 w-4/5 animate-pulse rounded bg-[var(--sv-surface-2)]" />
                <div className="h-2.5 w-1/2 animate-pulse rounded bg-[var(--sv-surface-2)]" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Catalog Content: Spotlight + Main Grid */}
      {!catalogLoading && !catalogError && catalog && (
        <div className="space-y-6">
          {/* Top Rated & Trending Horizontal Poster Rail (right below Featured / Continue Watching) */}
          {showSpotlight && (
            <section className="space-y-3 pt-1">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold tracking-tight text-[var(--sv-text)] sm:text-xl">
                  Top Rated &amp; Trending
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    applyFilter({ category: 'movie', label: 'Top Movies' })
                  }
                  className="inline-flex items-center gap-0.5 text-xs font-semibold text-[var(--sv-accent)] transition hover:text-[var(--sv-accent-hover)]"
                >
                  <span>See All</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <HorizontalSlider className="flex gap-2.5 pb-1 sm:gap-3.5" ariaLabel="Top Rated and Trending">
                {spotlightItems.map((spot) => {
                  const showSpotImg = spot.posterUrl && !brokenPosters[spot.id];
                  return (
                    <button
                      key={spot.pageUrl}
                      type="button"
                      onClick={() => handleSelectItem(spot)}
                      className="group w-[112px] shrink-0 text-left active:scale-[0.98] sm:w-36 md:w-40"
                    >
                      <div className="sv-poster-card relative aspect-[2/3] w-full overflow-hidden rounded-xl border border-white/10 bg-[var(--sv-surface)]">
                        {showSpotImg ? (
                          <img
                            src={spot.posterUrl}
                            alt={spot.title}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            draggable={false}
                            onError={() =>
                              setBrokenPosters((prev) => ({ ...prev, [spot.id]: true }))
                            }
                            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[var(--sv-surface-2)] p-3 text-center text-[var(--sv-muted)]">
                            <Clapperboard className="h-6 w-6 opacity-60" />
                            <span className="line-clamp-2 text-[11px] font-semibold">
                              {spot.title}
                            </span>
                          </div>
                        )}
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
                        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition group-hover:bg-black/35 group-hover:opacity-100">
                          <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--sv-accent)] text-[var(--sv-accent-fg)] shadow-lg">
                            <Play className="ml-0.5 h-4 w-4 fill-current" />
                          </span>
                        </div>
                        <span className="absolute right-2 bottom-2 left-2 line-clamp-2 font-display text-xs font-bold leading-tight text-white drop-shadow-sm">
                          {spot.title}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </HorizontalSlider>
            </section>
          )}

          {/* Now Playing / Filtered Row Header */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <h1 className="font-display text-lg font-bold tracking-tight text-[var(--sv-text)] sm:text-xl">
                  {activeQuery ? `Results for "${activeQuery}"` : activeFilter.label}
                </h1>
                {(!isFilterEqual(activeFilter, DEFAULT_FILTER) || activeQuery) && (
                  <button
                    type="button"
                    onClick={() => applyFilter(DEFAULT_FILTER)}
                    className="rounded-lg border border-[var(--sv-border)] bg-[var(--sv-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--sv-muted)] transition hover:border-[var(--sv-accent)] hover:text-[var(--sv-text)]"
                  >
                    Reset
                  </button>
                )}
              </div>

              <span className="font-mono text-xs text-[var(--sv-muted)] tabular-nums">
                {catalog.countLabel || `Page ${catalog.page} of ${catalog.totalPages}`}
              </span>
            </div>

            {catalog.items.length === 0 ? (
              <div className="sv-glass rounded-2xl border border-[var(--sv-border)] px-6 py-12 text-center">
                <Film className="mx-auto h-8 w-8 text-[var(--sv-muted)]" />
                <p className="mt-3 text-sm font-semibold text-[var(--sv-text)]">
                  No titles matched {activeQuery ? `"${activeQuery}"` : 'this filter'} on{' '}
                  {activeSourceName}.
                </p>
                <button
                  type="button"
                  onClick={() => applyFilter(DEFAULT_FILTER)}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[var(--sv-accent)] px-4 py-2 text-xs font-semibold text-[var(--sv-accent-fg)] transition hover:bg-[var(--sv-accent-hover)] active:scale-[0.97]"
                >
                  Back to Home
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 sm:gap-3.5 md:grid-cols-5 lg:grid-cols-6">
                {catalog.items.map((item) => {
                  const showImg = item.posterUrl && !brokenPosters[item.id];
                  const metaText =
                    item.subtitle ||
                    [
                      item.kind === 'series' ? 'Series' : 'Movie',
                      ...item.languages.slice(0, 2).map((l) => l.toUpperCase()),
                    ].join(' · ');
                  return (
                    <button
                      key={item.pageUrl}
                      type="button"
                      onClick={() => handleSelectItem(item)}
                      className="group flex flex-col text-left active:scale-[0.97]"
                    >
                      <div className="sv-poster-card relative aspect-[2/3] w-full overflow-hidden rounded-xl border border-white/10 bg-[var(--sv-surface)]">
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
                          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[var(--sv-surface-2)] p-3 text-center text-[var(--sv-muted)]">
                            <Clapperboard className="h-6 w-6 opacity-60" />
                            <span className="line-clamp-2 text-[11px] font-semibold">
                              {item.title}
                            </span>
                          </div>
                        )}

                        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />

                        {item.qualityBadge && (
                          <span className="absolute top-2 left-2 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wider uppercase text-white/95">
                            {item.qualityBadge}
                          </span>
                        )}

                        {onToggleWatchLater && (() => {
                          const saved = Boolean(watchLaterUrls?.has(item.pageUrl));
                          return (
                            <span
                              role="button"
                              tabIndex={0}
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleWatchLater(item);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  onToggleWatchLater(item);
                                }
                              }}
                              title={saved ? 'Remove from Watch Later' : 'Save to Watch Later'}
                              aria-label={saved ? `Remove ${item.title} from Watch Later` : `Save ${item.title} to Watch Later`}
                              className={`absolute top-2 right-2 z-10 inline-flex h-7 w-7 items-center justify-center rounded-full border backdrop-blur-sm transition ${
                                saved
                                  ? 'border-[var(--sv-accent)] bg-[var(--sv-accent)] text-[var(--sv-accent-fg)]'
                                  : 'border-white/20 bg-black/55 text-white/85 opacity-80 hover:opacity-100 hover:border-[var(--sv-accent)]'
                              }`}
                            >
                              <Bookmark className={`h-3.5 w-3.5 ${saved ? 'fill-current' : ''}`} />
                            </span>
                          );
                        })()}

                        {item.seasonBadge && (
                          <span className="absolute bottom-2 left-2 rounded bg-[var(--sv-accent)] px-1.5 py-0.5 font-mono text-[9px] font-bold text-[var(--sv-accent-fg)]">
                            {item.seasonBadge}
                          </span>
                        )}

                        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition group-hover:bg-black/40 group-hover:opacity-100">
                          <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[var(--sv-accent)] text-[var(--sv-accent-fg)] shadow-lg">
                            <Play className="ml-0.5 h-5 w-5 fill-current" />
                          </span>
                        </div>
                      </div>

                      <div className="mt-2 space-y-0.5 px-0.5">
                        <div className="line-clamp-1 text-[13px] font-semibold text-[var(--sv-text)] transition group-hover:text-[var(--sv-accent)] sm:text-sm">
                          {item.title}
                        </div>
                        <div className="truncate text-[11px] text-[var(--sv-muted)] tabular-nums">
                          {metaText}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Pagination */}
          {catalog.totalPages > 1 && (
            <div className="sv-glass flex items-center justify-between rounded-2xl border border-[var(--sv-border)] px-4 py-3">
              <button
                type="button"
                disabled={page <= 1 || catalogLoading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-xl border border-[var(--sv-border)] bg-[var(--sv-bg)]/80 px-3.5 py-1.5 text-xs font-medium text-[var(--sv-text)] transition hover:border-[var(--sv-accent)] active:scale-[0.97] disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                <span>Previous</span>
              </button>

              <span className="font-mono text-xs text-[var(--sv-muted)] tabular-nums">
                Page {catalog.page} of {catalog.totalPages}
              </span>

              <button
                type="button"
                disabled={page >= catalog.totalPages || catalogLoading}
                onClick={() => setPage((p) => Math.min(catalog.totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded-xl border border-[var(--sv-border)] bg-[var(--sv-bg)]/80 px-3.5 py-1.5 text-xs font-medium text-[var(--sv-text)] transition hover:border-[var(--sv-accent)] active:scale-[0.97] disabled:opacity-40"
              >
                <span>Next</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      )}
        </>
      )}
      </>
      )}
      </div>
      <MysterySpinModal
        isOpen={spinOpen}
        initialSource={source}
        seedItems={catalog?.items || []}
        history={history}
        watchLaterTitles={watchLaterTitles}
        onClose={() => setSpinOpen(false)}
        onWatch={(item) => handleSelectItem(item)}
        onToggleWatchLater={(item) => onToggleWatchLater?.(item)}
        watchLaterUrls={watchLaterUrls || new Set()}
      />
    </div>
  );
}
