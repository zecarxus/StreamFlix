export type MediaFilter = 'all' | 'videos' | 'images';

export type AppSection = 'browse' | 'sports' | 'extractor' | 'party' | 'friends' | 'history' | 'profile';

export type CatalogSourceId = 'horizon' | 'sodium' | 'rust';

export type CatalogCategory =
  | 'all'
  | 'latest'
  | 'movie'
  | 'series'
  | 'bollywood'
  | 'hollywood'
  | 'korean'
  | 'south'
  | 'british'
  | 'japanese'
  | 'live'
  | 'featured'
  | 'my-league'
  | 'football'
  | 'news';

export interface CatalogItem {
  id: string;
  title: string;
  subtitle: string;
  year?: string;
  ageRating?: string;
  qualityBadge?: string;
  seasonBadge?: string;
  languages: string[];
  kind: 'movie' | 'series';
  posterUrl?: string;
  pageUrl: string;
  source: CatalogSourceId;
}

export interface CatalogResponse {
  source: CatalogSourceId;
  sourceName: string;
  baseUrl: string;
  page: number;
  totalPages: number;
  countLabel?: string;
  query: string;
  category: CatalogCategory;
  tag?: string;
  lang?: string;
  genre?: string;
  spotlight?: CatalogItem[];
  items: CatalogItem[];
  sportsMatches?: SportsMatchItem[];
  sportsArticles?: SportsArticleItem[];
  sportsStandings?: SportsStandingLeague[];
}

export interface SportsMatchItem {
  id: string;
  homeTeam: string;
  awayTeam: string;
  homeLogo?: string;
  awayLogo?: string;
  homeScore?: number;
  awayScore?: number;
  competition: string;
  competitionId?: string;
  competitionLogo?: string;
  sport: string;
  status: 'live' | 'upcoming' | 'finished';
  statusText: string;
  startTime: string;
  label?: string;
  watchUrl?: string;
  isFeatured: boolean;
  liveStreams?: SportsStreamOption[];
}

export interface SportsStreamOption {
  id: string;
  title: string;
  label: string;
  url: string;
  backupUrl?: string;
  kind: 'embed-player' | 'direct-stream';
}

export interface SportsArticleItem {
  id: string;
  title: string;
  summary: string;
  publishedAt: string;
  thumbnailUrl?: string;
  url: string;
  category?: string;
}

export interface SportsStandingRow {
  position: number;
  team: string;
  teamLogo?: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  points: number;
  goalDiff?: number;
}

export interface SportsStandingLeague {
  id: string;
  name: string;
  logo?: string;
  rows: SportsStandingRow[];
}

export interface SeriesSeasonLink {
  label: string;
  url: string;
  active: boolean;
}

export interface SeriesEpisodeLink {
  number: string;
  title: string;
  duration?: string;
  url: string;
  active: boolean;
}

export interface ExtractedVideo {
  id: string;
  url: string;
  proxyUrl: string;
  title: string;
  format: 'hls' | 'mp4' | 'webm' | 'dash' | 'stream';
  mimeType?: string;
  posterUrl?: string;
  qualityLabel?: string;
  sourceKind: 'direct' | 'html-video' | 'meta' | 'script-stream' | 'embed-extracted';
  host: string;
}

export interface ExtractedImage {
  id: string;
  url: string;
  proxyUrl: string;
  alt: string;
  width?: number;
  height?: number;
  sourceKind: 'og-image' | 'poster' | 'gallery' | 'json-ld';
  host: string;
}

export interface InspectResult {
  sourceUrl: string;
  finalUrl: string;
  pageTitle: string;
  siteName: string;
  description: string;
  videos: ExtractedVideo[];
  images: ExtractedImage[];
  embedCandidates: string[];
  seasons?: SeriesSeasonLink[];
  episodes?: SeriesEpisodeLink[];
  blockedAdsCount: number;
  inspectedAt: number;
}

export interface HistoryEntry {
  id?: string;
  url: string;
  pageTitle: string;
  siteName: string;
  source?: 'horizon' | 'sodium' | 'rust' | 'extractor';
  videoCount: number;
  imageCount: number;
  thumbnailUrl?: string;
  inspectedAt: number;
}

export interface UserProfile {
  uid: string;
  username: string;
  displayName: string;
  shareWatchHistory: boolean;
  avatarData?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FriendshipItem {
  id: string;
  userA: string;
  userB: string;
  userAUsername: string;
  userBUsername: string;
  userADisplayName: string;
  userBDisplayName: string;
  requesterId: string;
  status: 'pending' | 'accepted';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ChatMessageItem {
  id: string;
  friendshipId: string;
  senderId: string;
  senderUsername: string;
  text: string;
  sharedMovieTitle?: string;
  sharedMovieUrl?: string;
  createdAtMs: number;
}

export interface GroupChatMemberMeta {
  username: string;
  displayName: string;
}

export interface GroupChatItem {
  id: string;
  name: string;
  ownerId: string;
  ownerUsername: string;
  memberUids: string[];
  memberProfiles: Record<string, GroupChatMemberMeta>;
  lastMessageText?: string;
  lastMessageSender?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface GroupChatMessageItem {
  id: string;
  groupId: string;
  senderId: string;
  senderUsername: string;
  senderDisplayName: string;
  text: string;
  sharedMovieTitle?: string;
  sharedMovieUrl?: string;
  createdAtMs: number;
}

export interface SharedWatchActivity {
  id: string;
  ownerId: string;
  ownerUsername: string;
  ownerDisplayName: string;
  title: string;
  siteName: string;
  source: 'horizon' | 'sodium' | 'rust' | 'extractor';
  pageUrl: string;
  posterUrl?: string;
  watchedAtMs: number;
}

export interface FavoriteTeam {
  name: string;
  logo?: string;
  league?: string;
}

export interface FavoriteLeague {
  id: string;
  name: string;
}

export interface FavoritePlayer {
  id?: string;
  name: string;
  clubName?: string;
  clubId?: string;
  photo?: string;
}

export interface NotificationItem {
  id: string;
  kind: 'message' | 'party' | 'match-live' | 'match-soon' | 'system';
  title: string;
  body: string;
  createdAtMs: number;
  read: boolean;
  friendshipId?: string;
  watchRoomId?: string;
  match?: SportsMatchItem;
  iconUrl?: string;
}

export interface WatchQueueItem {
  id: string;
  title: string;
  streamUrl: string;
  pageUrl?: string;
  posterUrl?: string;
  source: CatalogSourceId | 'extractor';
  playbackKind: 'video' | 'embed';
  format: 'hls' | 'mp4' | 'webm' | 'embed';
  addedBy: string;
}

export interface WatchRoom {
  id: string;
  hostId: string;
  hostUsername: string;
  hostDisplayName: string;
  title: string;
  streamUrl: string;
  pageUrl?: string;
  posterUrl?: string;
  source: CatalogSourceId | 'extractor';
  playbackKind: 'video' | 'embed';
  format: 'hls' | 'mp4' | 'webm' | 'embed';
  privacy: 'invite' | 'code';
  controlMode: 'host' | 'everyone';
  status: 'active' | 'ended';
  isPlaying: boolean;
  playbackTime: number;
  playbackRate: number;
  syncVersion: number;
  invitedUids: string[];
  inviteExpiresAt?: number;
  inviteExpiresMap?: Record<string, number>;
  coHostUids: string[];
  queue: WatchQueueItem[];
  readyCheckActive?: boolean;
  countdownAt?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WatchRoomMember {
  uid: string;
  username: string;
  displayName: string;
  avatarData?: string;
  role: 'host' | 'cohost' | 'guest';
  state: 'ready' | 'watching' | 'paused' | 'buffering';
  currentTime: number;
  readyForCheck?: boolean;
  joinedAt?: unknown;
  lastSeenAt?: unknown;
}

export interface WatchRoomMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderUsername: string;
  senderDisplayName: string;
  kind: 'chat' | 'timestamp' | 'poll' | 'system' | 'suggestion';
  text: string;
  timestampSec?: number;
  pollOptions?: string[];
  pollVotes?: Record<string, number>;
  suggestedItem?: WatchQueueItem;
  createdAtMs: number;
}

export const WATCH_PARTY_EMOJIS = ['🔥', '😂', '😱', '❤️', '👏', '⚽'] as const;
export type WatchPartyEmoji = (typeof WATCH_PARTY_EMOJIS)[number];

export interface WatchRoomReaction {
  id: string;
  roomId: string;
  senderId: string;
  emoji: WatchPartyEmoji;
  createdAtMs: number;
}

export interface WatchPartySeed {
  title: string;
  streamUrl: string;
  pageUrl?: string;
  posterUrl?: string;
  source: CatalogSourceId | 'extractor';
  playbackKind: 'video' | 'embed';
  format: 'hls' | 'mp4' | 'webm' | 'embed';
}

export interface ResumeWatchItem {
  key: string;
  title: string;
  pageUrl: string;
  streamUrl?: string;
  posterUrl?: string;
  source: CatalogSourceId | 'extractor';
  currentTime: number;
  duration: number;
  updatedAtMs: number;
  sessionId?: string;
}

export interface WatchLaterEntry {
  id: string;
  title: string;
  subtitle?: string;
  source: CatalogSourceId | 'extractor';
  kind: 'movie' | 'series';
  pageUrl: string;
  posterUrl?: string;
  addedAtMs: number;
}

export interface NowWatchingEntry {
  ownerId: string;
  title: string;
  source: CatalogSourceId | 'extractor';
  pageUrl: string;
  posterUrl?: string;
  isPlaying: boolean;
  updatedAtMs: number;
}

export type GoalEventTag = 'G' | 'P' | 'FK' | 'Header' | 'Volley' | 'Brace' | 'HT' | 'OG';

export interface PredictedGoalEvent {
  player: string;
  minute: string;
  team: 'home' | 'away';
  tag: GoalEventTag;
  assist?: string;
}

export interface LineupPlayer {
  id: string;
  name: string;
  number?: string;
  position?: string;
  photo?: string;
  line?: number;
  linePos?: number;
  fieldSide?: number;
  role: 'xi' | 'bench';
}

export interface TeamLineupPayload {
  name: string;
  formation?: string;
  status?: string;
  starting: LineupPlayer[];
  bench: LineupPlayer[];
}

export interface MatchLineupResponse {
  gameId: string;
  announced: boolean;
  statusLabel: string;
  home: TeamLineupPayload;
  away: TeamLineupPayload;
}

export interface PlayerPredictionEntry {
  id: string;
  name: string;
  team: 'home' | 'away';
  number?: string;
  position?: string;
  photo?: string;
  line?: number;
  linePos?: number;
  fieldSide?: number;
  rating: number;
  goals?: number;
  ownGoals?: number;
  penalties?: number;
  freekicks?: number;
  penMissed?: number;
  varDisallowed?: number;
  assists?: number;
  saves?: number;
  yellow?: boolean;
  secondYellow?: boolean;
  red?: boolean;
  subbedOff?: boolean;
  motm?: boolean;
}

export interface MatchPredictionEntry {
  matchId: string;
  rawMatchId?: string;
  ownerId: string;
  ownerUsername: string;
  homeTeam: string;
  awayTeam: string;
  competition?: string;
  homeScore: number;
  awayScore: number;
  goalScorers?: PredictedGoalEvent[];
  squadPredictions?: PlayerPredictionEntry[];
  homeFormation?: string;
  awayFormation?: string;
  actualHomeScore?: number;
  actualAwayScore?: number;
  isHit?: boolean;
  startTime?: string;
  updatedAtMs: number;
}

export interface ReviewPrankItem {
  id: string;
  senderId: string;
  senderUsername: string;
  recipientUid: string;
  recipientUsername: string;
  prompt: string;
  status: 'pending' | 'responded' | 'dismissed';
  rating?: number;
  comment?: string;
  createdAtMs: number;
  respondedAtMs?: number;
}

export function isZecarxusOwnerUsername(username?: string | null): boolean {
  if (!username) return false;
  const clean = username.trim().toLowerCase();
  return clean === 'zecarxus' || clean === 'zecarxusxd';
}
