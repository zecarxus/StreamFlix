import {
  Bell,
  Lock,
  Play,
  Radio,
  RefreshCw,
  Shield,
  SlidersHorizontal,
  Star,
  Target,
  Trophy,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  CatalogCategory,
  FavoriteLeague,
  FavoritePlayer,
  FavoriteTeam,
  MatchPredictionEntry,
  PlayerPredictionEntry,
  PredictedGoalEvent,
  SportsArticleItem,
  SportsMatchItem,
  SportsStandingLeague,
  SportsStreamOption,
} from '../types';
import { makeSafeDocId } from '../utils/watchExtras';
import { computeMatchInsight, MatchPredictionModal } from './MatchPredictionModal';
import {
  formatRustCountdown,
  formatRustKickoffClock,
  getMatchFavoriteInfo,
  leagueMatchesAnyFavorite,
  leagueMatchesSelectedIds,
  matchBelongsToLeagueIds,
  type RustPreferences,
} from '../utils/rustPreferences';

export const RUST_BG_IMAGE = '/assets/aistudio/1d9737dfa75f8e6dfb4ca328951cc6a8_d9ee81b9.jpg';

interface RustSportsViewProps {
  category: CatalogCategory;
  tag?: string;
  query: string;
  matches: SportsMatchItem[];
  articles: SportsArticleItem[];
  standings: SportsStandingLeague[];
  loading: boolean;
  error: string | null;
  favoriteTeams: FavoriteTeam[];
  favoriteLeagues: FavoriteLeague[];
  favoritePlayers: FavoritePlayer[];
  preferences: RustPreferences;
  onOpenPreferences: () => void;
  onOpenFavorites: (tab?: 'teams' | 'leagues' | 'players') => void;
  onToggleFavoriteTeam: (team: FavoriteTeam) => void;
  onRetry: () => void;
  onResetFilter: () => void;
  onPlayMatch: (match: SportsMatchItem) => void;
  onOpenArticle: (article: SportsArticleItem) => void;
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
  liveStreams?: SportsStreamOption[];
  liveCheckLoading?: boolean;
  liveCheckError?: string | null;
  liveCheckedAt?: string | null;
  liveUpdatedAt?: string | null;
  onCheckLiveSite?: () => void;
  onPlayLiveStream?: (stream: SportsStreamOption) => void;
}

function TeamCrest({
  src,
  name,
  broken,
  compact,
  onError,
}: {
  src?: string;
  name: string;
  broken: boolean;
  compact: boolean;
  onError: () => void;
}) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  const sizeClass = compact ? 'h-8 w-8' : 'h-10 w-10 sm:h-11 sm:w-11';

  if (src && !broken) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={onError}
        className={`${sizeClass} shrink-0 rounded-full border border-[#A855F7]/25 bg-black/35 object-contain p-1`}
      />
    );
  }

  return (
    <span
      className={`inline-flex ${sizeClass} shrink-0 items-center justify-center rounded-full border border-[#A855F7]/35 bg-[#2B194D] font-mono text-xs font-bold text-purple-200`}
    >
      {initials || <Shield className="h-4 w-4 text-purple-300" />}
    </span>
  );
}

export function RustSportsView({
  category,
  tag,
  query,
  matches,
  standings,
  loading,
  error,
  favoriteTeams,
  favoriteLeagues,
  favoritePlayers,
  preferences,
  onOpenPreferences,
  onOpenFavorites,
  onToggleFavoriteTeam,
  onRetry,
  onResetFilter,
  onPlayMatch,
  predictions = {},
  friendPredictions = [],
  onSavePrediction,
  liveStreams = [],
  liveCheckLoading = false,
  liveCheckError = null,
  liveCheckedAt = null,
  liveUpdatedAt = null,
  onCheckLiveSite,
  onPlayLiveStream,
}: RustSportsViewProps) {
  const [brokenLogos, setBrokenLogos] = useState<Record<string, boolean>>({});
  const [selectedLeagueId, setSelectedLeagueId] = useState<string>('');
  const [showStandings, setShowStandings] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [predictModal, setPredictModal] = useState<{
    match: SportsMatchItem;
    tab: 'circle' | 'edit';
  } | null>(null);

  const friendPredsByMatchId = useMemo(() => {
    const map: Record<string, MatchPredictionEntry[]> = {};
    for (const pred of friendPredictions) {
      if (!pred.matchId) continue;
      if (!map[pred.matchId]) map[pred.matchId] = [];
      map[pred.matchId].push(pred);
    }
    return map;
  }, [friendPredictions]);

  // Tick countdown labels every 30s without refetching
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const isCompact = preferences.cardDensity === 'compact';
  const selectedLeagueSet = useMemo(
    () => new Set(preferences.selectedLeagueIds),
    [preferences.selectedLeagueIds],
  );

  const isMyLeagueView = category === 'my-league' && !query && !tag;
  const totalFavorites =
    favoriteTeams.length + favoriteLeagues.length + favoritePlayers.length;

  // In My League, show ONLY matches matching favorited teams, leagues, or players' clubs
  // (ignoring Preferences league hide toggles so favorites always show).
  const visibleMatches = useMemo(() => {
    if (isMyLeagueView) {
      return matches.filter(
        (m) =>
          getMatchFavoriteInfo(m, favoriteTeams, favoriteLeagues, favoritePlayers)
            .matched,
      );
    }
    return matches.filter((m) => matchBelongsToLeagueIds(m, selectedLeagueSet));
  }, [isMyLeagueView, matches, selectedLeagueSet, favoriteTeams, favoriteLeagues, favoritePlayers]);

  const visibleStandings = useMemo(() => {
    if (isMyLeagueView) {
      return standings.filter((l) =>
        leagueMatchesAnyFavorite(l, favoriteTeams, favoriteLeagues, favoritePlayers),
      );
    }
    return standings.filter((l) => leagueMatchesSelectedIds(l, selectedLeagueSet));
  }, [isMyLeagueView, standings, selectedLeagueSet, favoriteTeams, favoriteLeagues, favoritePlayers]);

  const favNamesLower = useMemo(
    () => new Set(favoriteTeams.map((t) => t.name.toLowerCase())),
    [favoriteTeams],
  );
  const isTeamFav = (teamName: string) => favNamesLower.has(teamName.toLowerCase());

  const activeLeague =
    visibleStandings.find((l) => l.id === selectedLeagueId) || visibleStandings[0] || null;

  const canGoLive = (m: SportsMatchItem) => m.isFeatured || Boolean(m.liveStreams?.length);

  const liveStreamMatches = visibleMatches.filter((m) => m.status === 'live' && canGoLive(m));
  const featuredMatches = visibleMatches.filter((m) => canGoLive(m));
  const regularMatches =
    category === 'all' ? visibleMatches.filter((m) => !canGoLive(m)) : visibleMatches;

  const markLogoBroken = (key: string) =>
    setBrokenLogos((prev) => (prev[key] ? prev : { ...prev, [key]: true }));

  if (error) {
    return (
      <section className="rounded-2xl border border-purple-500/40 bg-[#140E24]/85 p-6 text-center backdrop-blur-md">
        <p className="text-sm font-medium text-red-300">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-purple-400/50 bg-[#1E1535] px-4 py-2 text-xs font-semibold text-white transition hover:bg-purple-600"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Retry</span>
        </button>
      </section>
    );
  }

  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div
            key={idx}
            className="h-36 animate-pulse rounded-2xl border border-[#34245C] bg-[#140E24]/80 p-4 backdrop-blur-sm"
          />
        ))}
      </div>
    );
  }

  const renderMatchCard = (match: SportsMatchItem) => {
    const isLive = match.status === 'live';
    const hasScore =
      typeof match.homeScore === 'number' && typeof match.awayScore === 'number';
    const streamCount = match.liveStreams?.length || 0;
    const isStreamEligible = canGoLive(match);
    const homeFav = isTeamFav(match.homeTeam);
    const favInfo = getMatchFavoriteInfo(
      match,
      favoriteTeams,
      favoriteLeagues,
      favoritePlayers,
    );
    const hasFavorite = favInfo.matched;
    const favLabel = favInfo.reasons[0] || '';
    const kickoffClock = formatRustKickoffClock(match.startTime, preferences);
    const countdown = !isLive ? formatRustCountdown(match.startTime, nowMs) : null;

    return (
      <article
        key={`${match.id}_${match.startTime}`}
        className={`group flex flex-col justify-between overflow-hidden rounded-2xl border backdrop-blur-md transition ${
          isLive && isStreamEligible
            ? 'border-red-400/65 bg-[#1D1238]/90 shadow-lg shadow-purple-950/50'
            : hasFavorite
              ? 'border-amber-400/65 bg-[#19102E]/90 shadow-md shadow-purple-950/40'
              : isStreamEligible
                ? 'border-[#3B82F6]/55 bg-[#151129]/90 hover:border-[#60A5FA]'
                : 'border-[#34245C]/85 bg-[#120D21]/84 hover:border-[#5B36A8]'
        }`}
      >
        {/* Top Row: Star Toggle + Featured / Live Badge */}
        <div
          className={`flex items-center justify-between gap-2 ${
            isCompact ? 'px-3.5 pt-2.5' : 'px-4 pt-3'
          }`}
        >
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                onToggleFavoriteTeam({
                  name: match.homeTeam,
                  logo: match.homeLogo,
                  league: match.competition,
                })
              }
              title={
                homeFav
                  ? `Stop alerts for ${match.homeTeam}`
                  : `Get kickoff alerts for ${match.homeTeam}`
              }
              aria-label={
                homeFav
                  ? `Remove ${match.homeTeam} from favorites`
                  : `Favorite ${match.homeTeam}`
              }
              className={`inline-flex h-7 w-7 items-center justify-center rounded-lg border transition ${
                hasFavorite
                  ? 'border-amber-400/50 bg-amber-400/15 text-amber-300'
                  : 'border-[#34245C] bg-black/25 text-purple-300/60 hover:border-[#A855F7]/60 hover:text-white'
              }`}
            >
              <Star className={`h-3.5 w-3.5 ${hasFavorite ? 'fill-current' : ''}`} />
            </button>
            {hasFavorite && (
              <span className="inline-flex max-w-[160px] shrink-0 items-center gap-1 truncate rounded-full bg-amber-400/20 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-300">
                <Bell className="h-2.5 w-2.5 shrink-0" />
                <span className="truncate">{favLabel ? favLabel : 'Following'}</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {isLive && (
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-red-500/20 px-2.5 py-0.5 font-mono text-[10px] font-bold whitespace-nowrap text-red-300 ring-1 ring-red-500/50 uppercase">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" />
                <span>{match.statusText || 'LIVE'}</span>
              </span>
            )}
            {isStreamEligible && (
              <span className="inline-flex shrink-0 items-center rounded-full bg-[#3B82F6] px-2.5 py-0.5 font-mono text-[10px] font-bold tracking-wider whitespace-nowrap text-white uppercase shadow-xs">
                Featured
              </span>
            )}
          </div>
        </div>

        {/* Center Row: Home Crest | Time & Countdown / Score | Away Crest */}
        <div
          className={`grid grid-cols-[1fr_auto_1fr] items-center gap-2 ${
            isCompact ? 'px-3.5 py-2.5' : 'px-4 py-4'
          }`}
        >
          <div className="flex min-w-0 flex-col items-center gap-1.5 text-center">
            <TeamCrest
              src={match.homeLogo}
              name={match.homeTeam}
              broken={Boolean(brokenLogos[`h_${match.id}`])}
              compact={isCompact}
              onError={() => markLogoBroken(`h_${match.id}`)}
            />
            <span
              className={`line-clamp-1 font-semibold text-white ${
                isCompact ? 'text-xs' : 'text-[13px] sm:text-sm'
              }`}
            >
              {match.homeTeam}
            </span>
          </div>

          <div className="flex min-w-[92px] flex-col items-center justify-center px-1 text-center font-mono">
            {isLive && hasScore ? (
              <>
                <div className="rounded-lg border border-[#3E2B6B] bg-black/45 px-3 py-1 text-lg font-extrabold tracking-tight text-white tabular-nums">
                  {match.homeScore} – {match.awayScore}
                </div>
                <span className="mt-1 text-[10px] font-semibold tracking-wider text-red-300 uppercase">
                  {match.statusText || 'LIVE'}
                </span>
              </>
            ) : (
              <>
                <span
                  className={`font-extrabold tracking-tight text-white tabular-nums ${
                    isCompact ? 'text-base' : 'text-lg sm:text-xl'
                  }`}
                >
                  {kickoffClock.time}
                </span>
                {countdown && (
                  <span
                    className={`mt-0.5 text-[10px] font-bold tracking-wider uppercase tabular-nums ${
                      isStreamEligible ? 'text-sky-400' : 'text-sky-400/85'
                    }`}
                  >
                    {countdown}
                  </span>
                )}
                {kickoffClock.dayLabel && (
                  <span className="mt-0.5 text-[10px] text-purple-200/65">
                    {kickoffClock.dayLabel}
                  </span>
                )}
              </>
            )}
          </div>

          <div className="flex min-w-0 flex-col items-center gap-1.5 text-center">
            <TeamCrest
              src={match.awayLogo}
              name={match.awayTeam}
              broken={Boolean(brokenLogos[`a_${match.id}`])}
              compact={isCompact}
              onError={() => markLogoBroken(`a_${match.id}`)}
            />
            <span
              className={`line-clamp-1 font-semibold text-white ${
                isCompact ? 'text-xs' : 'text-[13px] sm:text-sm'
              }`}
            >
              {match.awayTeam}
            </span>
          </div>
        </div>

        {/* Clean Prediction Summary & Modal Trigger */}
        {(onSavePrediction || (friendPredsByMatchId[makeSafeDocId('m', match.id)]?.length ?? 0) > 0) &&
          (() => {
            const predKey = makeSafeDocId('m', match.id);
            const savedPred = predictions[predKey];
            const friendsForMatch = friendPredsByMatchId[predKey] || [];
            const isUpcoming = match.status === 'upcoming';

            const uniqueOwners = new Set<string>();
            if (savedPred) uniqueOwners.add(savedPred.ownerId);
            for (const fp of friendsForMatch) uniqueOwners.add(fp.ownerId);
            const totalPredictions = uniqueOwners.size;

            const matchInsight = computeMatchInsight(match, standings, friendsForMatch);

            if (!isUpcoming && totalPredictions === 0 && !matchInsight) return null;

            const savedResolved =
              savedPred &&
              typeof savedPred.actualHomeScore === 'number' &&
              typeof savedPred.actualAwayScore === 'number';
            const savedExactHit =
              savedPred?.isHit === true ||
              (savedResolved &&
                savedPred.homeScore === savedPred.actualHomeScore &&
                savedPred.awayScore === savedPred.actualAwayScore);

            return (
              <div
                className={`space-y-2 border-t border-[#34245C]/50 bg-black/30 ${
                  isCompact ? 'px-3.5 py-2' : 'px-4 py-2.5'
                }`}
              >
                {matchInsight && isUpcoming && (
                  <button
                    type="button"
                    onClick={() => setPredictModal({ match, tab: 'circle' })}
                    className="block w-full text-left"
                    title="View full win probability breakdown"
                  >
                    <div className="mb-1 flex items-center justify-between font-mono text-[10px] tabular-nums">
                      <span className="text-amber-300">
                        {matchInsight.homeWinPct}% {match.homeTeam.split(' ')[0]}
                      </span>
                      <span className="text-zinc-400">
                        {matchInsight.drawPct}% Draw
                      </span>
                      <span className="text-sky-300">
                        {matchInsight.awayWinPct}% {match.awayTeam.split(' ')[0]}
                      </span>
                    </div>
                    <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full bg-amber-400"
                        style={{ width: `${matchInsight.homeWinPct}%` }}
                      />
                      <div
                        className="h-full bg-zinc-500"
                        style={{ width: `${matchInsight.drawPct}%` }}
                      />
                      <div
                        className="h-full bg-sky-400"
                        style={{ width: `${matchInsight.awayWinPct}%` }}
                      />
                    </div>
                  </button>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2 text-[11px]">
                  {isUpcoming ? (
                    <Target className="h-3.5 w-3.5 shrink-0 text-[#C084FC]" />
                  ) : (
                    <Lock className="h-3.5 w-3.5 shrink-0 text-purple-300/60" />
                  )}

                  {savedPred ? (
                    <span className="truncate font-mono font-semibold text-white tabular-nums">
                      You: {savedPred.homeScore}–{savedPred.awayScore}
                      {savedPred.goalScorers && savedPred.goalScorers.length > 0 && (
                        <span className="font-sans font-normal text-purple-200/75">
                          {' '}
                          · {savedPred.goalScorers.length}{' '}
                          {savedPred.goalScorers.length === 1 ? 'scorer' : 'scorers'}
                        </span>
                      )}
                      {savedResolved && (
                        <span
                          className={
                            savedExactHit ? ' text-emerald-300' : ' text-purple-300/75'
                          }
                        >
                          {' '}
                          · {savedExactHit ? 'Psychic Hit' : `FT ${savedPred.actualHomeScore}–${savedPred.actualAwayScore}`}
                        </span>
                      )}
                    </span>
                  ) : totalPredictions > 0 ? (
                    <span className="truncate text-purple-200/80">
                      See what friends called
                    </span>
                  ) : (
                    <span className="truncate text-purple-200/75">
                      Predict score &amp; scorers
                    </span>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {totalPredictions > 0 && (
                    <button
                      type="button"
                      onClick={() => setPredictModal({ match, tab: 'circle' })}
                      className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-sky-400/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-sky-200 transition hover:bg-sky-500/30 hover:text-white"
                    >
                      <Users className="h-3 w-3 shrink-0" />
                      <span>
                        {totalPredictions} {totalPredictions === 1 ? 'prediction' : 'predictions'}
                      </span>
                    </button>
                  )}

                  {onSavePrediction && isUpcoming && (
                    <button
                      type="button"
                      onClick={() => setPredictModal({ match, tab: 'edit' })}
                      className="inline-flex min-h-[28px] items-center rounded-lg border border-amber-400/50 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold whitespace-nowrap text-amber-200 transition hover:bg-amber-500 hover:text-black"
                    >
                      {savedPred ? 'Edit' : 'Predict'}
                    </button>
                  )}
                </div>
                </div>
              </div>
            );
          })()}

        {/* Bottom League Strip + Watch Live ONLY on featured / stream-backed matches */}
        <div
          className={`flex items-center justify-between gap-2 border-t border-[#34245C]/70 bg-black/25 ${
            isCompact ? 'px-3.5 py-2' : 'px-4 py-2.5'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2 text-[11px]">
            {match.competitionLogo && !brokenLogos[`c_${match.id}`] && (
              <img
                src={match.competitionLogo}
                alt=""
                referrerPolicy="no-referrer"
                onError={() => markLogoBroken(`c_${match.id}`)}
                className="h-4 w-4 shrink-0 object-contain"
              />
            )}
            <span className="truncate font-semibold text-sky-300/95">{match.competition}</span>
          </div>

          {isStreamEligible ? (
            <button
              type="button"
              onClick={() => onPlayMatch(match)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap text-white transition ${
                isLive
                  ? 'bg-red-500 hover:bg-red-400'
                  : 'bg-[#A855F7] hover:bg-[#C084FC]'
              }`}
            >
              <Play className="h-3 w-3 fill-current" />
              <span>
                {streamCount > 0
                  ? `Watch Live · ${streamCount} ${streamCount === 1 ? 'Ch' : 'Chs'}`
                  : isLive
                    ? 'Watch Live'
                    : 'Stream Ready'}
              </span>
            </button>
          ) : (
            <span className="shrink-0 font-mono text-[10px] font-medium whitespace-nowrap text-purple-300/55 uppercase">
              Scores only
            </span>
          )}
        </div>
      </article>
    );
  };

  const noLeaguesSelected = !isMyLeagueView && preferences.selectedLeagueIds.length === 0;

  return (
    <div className="space-y-6">
      {/* Rust Sub-View Bar: Counts + Favorites / Preferences + League Tables */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-purple-200/80">
          {isMyLeagueView ? (
            <>
              <span className="font-mono font-semibold text-amber-300 tabular-nums">
                {favoriteTeams.length} {favoriteTeams.length === 1 ? 'team' : 'teams'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-purple-200 tabular-nums">
                {favoriteLeagues.length} {favoriteLeagues.length === 1 ? 'league' : 'leagues'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-sky-300 tabular-nums">
                {favoritePlayers.length} {favoritePlayers.length === 1 ? 'player' : 'players'}
              </span>
            </>
          ) : (
            <>
              <span className="font-mono font-semibold text-purple-300 tabular-nums">
                {liveStreamMatches.length} live streams
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-sky-300 tabular-nums">
                {featuredMatches.length} featured
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{visibleMatches.length} fixtures</span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onCheckLiveSite && (
            <button
              type="button"
              disabled={liveCheckLoading}
              onClick={onCheckLiveSite}
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/55 bg-amber-500/15 px-3.5 py-2 text-xs font-bold whitespace-nowrap text-amber-200 backdrop-blur-md transition hover:bg-amber-500 hover:text-black disabled:opacity-60"
            >
              <Radio className={`h-3.5 w-3.5 ${liveCheckLoading ? 'animate-pulse' : ''}`} />
              <span>{liveCheckLoading ? 'Scanning Site…' : 'Check Live Now'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onOpenFavorites('teams')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-xs font-semibold whitespace-nowrap text-amber-200 backdrop-blur-md transition hover:border-amber-300 hover:bg-amber-400/20"
          >
            <Star className="h-3.5 w-3.5" />
            <span>Favorites</span>
          </button>

          <button
            type="button"
            onClick={onOpenPreferences}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#34245C] bg-[#140E24]/85 px-3 py-2 text-xs font-semibold whitespace-nowrap text-purple-100 backdrop-blur-md transition hover:border-[#A855F7]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Preferences</span>
          </button>

          {visibleStandings.length > 0 && (
            <button
              type="button"
              onClick={() => setShowStandings((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold whitespace-nowrap backdrop-blur-md transition ${
                showStandings
                  ? 'border-[#A855F7] bg-[#A855F7] text-white'
                  : 'border-[#34245C] bg-[#140E24]/85 text-purple-100 hover:border-[#A855F7]'
              }`}
            >
              <Trophy className="h-3.5 w-3.5" />
              <span>{showStandings ? 'Hide Tables' : 'League Tables'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Live Website Scan Results Banner */}
      {(liveCheckLoading || liveCheckedAt || liveCheckError) && (
        <section className="rounded-2xl border border-white/12 bg-[#101218]/95 p-4 backdrop-blur-md">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  liveCheckLoading
                    ? 'animate-pulse bg-amber-400'
                    : liveStreams.length > 0
                      ? 'animate-pulse bg-red-400'
                      : 'bg-white/30'
                }`}
              />
              <h3 className="font-display text-sm font-bold text-white">
                {liveCheckLoading
                  ? 'Checking live streams on fetched site…'
                  : liveCheckError
                    ? 'Live site check failed'
                    : liveStreams.length > 0
                      ? `${liveStreams.length} live ${liveStreams.length === 1 ? 'stream' : 'streams'} found on site right now`
                      : 'Nothing live on the fetched site right now'}
              </h3>
            </div>

            <div className="flex items-center gap-2 text-[11px] text-white/50">
              {liveCheckedAt && (
                <span className="font-mono tabular-nums">
                  Checked {new Date(liveCheckedAt).toLocaleTimeString()}
                </span>
              )}
              {liveUpdatedAt && (
                <span className="hidden font-mono tabular-nums sm:inline">
                  · Feed {new Date(liveUpdatedAt).toLocaleTimeString()}
                </span>
              )}
              {onCheckLiveSite && (
                <button
                  type="button"
                  disabled={liveCheckLoading}
                  onClick={onCheckLiveSite}
                  className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:border-amber-400 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${liveCheckLoading ? 'animate-spin' : ''}`} />
                  <span>Rescan</span>
                </button>
              )}
            </div>
          </div>

          {liveCheckError && (
            <p className="mt-2 text-xs text-amber-300">{liveCheckError}</p>
          )}

          {!liveCheckLoading && liveStreams.length > 0 && onPlayLiveStream && (
            <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
              {liveStreams.slice(0, 16).map((stream) => (
                <button
                  key={stream.id}
                  type="button"
                  onClick={() => onPlayLiveStream(stream)}
                  className="inline-flex shrink-0 items-center gap-2 rounded-full border border-red-400/40 bg-red-500/10 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:border-amber-400 hover:bg-amber-500 hover:text-black"
                >
                  <Play className="h-3 w-3 fill-current" />
                  <span className="max-w-[180px] truncate">{stream.title}</span>
                  <span className="rounded-full bg-black/40 px-2 py-0.5 font-mono text-[10px]">
                    {stream.label}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Optional Standings Table Panel */}
      {showStandings && visibleStandings.length > 0 && activeLeague && (
        <section className="rounded-2xl border border-[#34245C] bg-[#140E24]/90 p-4 backdrop-blur-md sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-display text-base font-bold text-white">
              <Trophy className="h-4 w-4 text-[#A855F7]" />
              <span>Standings</span>
              <span className="font-mono text-[11px] font-normal text-purple-300/75 tabular-nums">
                {activeLeague.rows.length} teams
              </span>
            </h2>
            <div className="flex flex-wrap items-center gap-1.5">
              {visibleStandings.map((league) => {
                const active = league.id === activeLeague.id;
                return (
                  <button
                    key={league.id}
                    type="button"
                    onClick={() => setSelectedLeagueId(league.id)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition ${
                      active
                        ? 'border-[#A855F7] bg-[#A855F7] text-white'
                        : 'border-[#34245C] bg-[#0B0714]/70 text-purple-200/80 hover:border-[#A855F7]'
                    }`}
                  >
                    {league.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="max-h-[65vh] overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 z-10 bg-[#140E24]">
                <tr className="border-b border-[#34245C] font-mono text-[10px] tracking-wider text-purple-300/75 uppercase">
                  <th className="py-2 pr-2">#</th>
                  <th className="py-2 pr-3">Club</th>
                  <th className="px-2 py-2 text-center">P</th>
                  <th className="px-2 py-2 text-center">W</th>
                  <th className="px-2 py-2 text-center">D</th>
                  <th className="px-2 py-2 text-center">L</th>
                  <th className="px-2 py-2 text-center">GD</th>
                  <th className="py-2 pl-2 text-right">PTS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#34245C]/50 font-mono tabular-nums">
                {activeLeague.rows.map((row) => (
                  <tr
                    key={`${activeLeague.id}_${row.position}_${row.team}`}
                    className="hover:bg-purple-500/10"
                  >
                    <td className="py-2 pr-2 text-purple-300">{row.position}</td>
                    <td className="py-2 pr-3 font-sans font-semibold text-white">
                      <span className="flex items-center gap-2">
                        {row.teamLogo && !brokenLogos[`st_${activeLeague.id}_${row.position}`] && (
                          <img
                            src={row.teamLogo}
                            alt=""
                            referrerPolicy="no-referrer"
                            onError={() => markLogoBroken(`st_${activeLeague.id}_${row.position}`)}
                            className="h-4.5 w-4.5 shrink-0 object-contain"
                          />
                        )}
                        <span className="truncate">{row.team}</span>
                      </span>
                    </td>
                    <td className="px-2 py-2 text-center text-purple-200/80">{row.played}</td>
                    <td className="px-2 py-2 text-center text-purple-200/80">{row.won}</td>
                    <td className="px-2 py-2 text-center text-purple-200/80">{row.drawn}</td>
                    <td className="px-2 py-2 text-center text-purple-200/80">{row.lost}</td>
                    <td className="px-2 py-2 text-center text-purple-200/80">
                      {typeof row.goalDiff === 'number'
                        ? row.goalDiff > 0
                          ? `+${row.goalDiff}`
                          : String(row.goalDiff)
                        : '—'}
                    </td>
                    <td className="py-2 pl-2 text-right font-bold text-purple-300">{row.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Empty states */}
      {isMyLeagueView && totalFavorites === 0 ? (
        <div className="rounded-2xl border border-[#34245C] bg-[#140E24]/85 px-6 py-12 text-center backdrop-blur-md">
          <Star className="mx-auto h-8 w-8 text-amber-300/80" />
          <p className="mt-3 text-sm font-semibold text-white">
            Your My League feed is empty.
          </p>
          <p className="mt-1 text-xs text-purple-200/70">
            Star your favorite teams, leagues, or players and only their matches and tables will show here.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => onOpenFavorites('teams')}
              className="rounded-lg bg-[#A855F7] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#C084FC]"
            >
              Add Teams
            </button>
            <button
              type="button"
              onClick={() => onOpenFavorites('leagues')}
              className="rounded-lg border border-[#34245C] bg-[#0B0714]/85 px-3.5 py-2 text-xs font-semibold text-purple-100 transition hover:border-[#A855F7]"
            >
              Add Leagues
            </button>
            <button
              type="button"
              onClick={() => onOpenFavorites('players')}
              className="rounded-lg border border-[#34245C] bg-[#0B0714]/85 px-3.5 py-2 text-xs font-semibold text-purple-100 transition hover:border-[#A855F7]"
            >
              Add Players
            </button>
          </div>
        </div>
      ) : noLeaguesSelected ? (
        <div className="rounded-2xl border border-[#34245C] bg-[#140E24]/82 px-6 py-12 text-center backdrop-blur-md">
          <SlidersHorizontal className="mx-auto h-8 w-8 text-purple-300/60" />
          <p className="mt-3 text-sm font-semibold text-white">
            All leagues are hidden in your Preferences.
          </p>
          <p className="mt-1 text-xs text-purple-200/70">
            Turn on one or more leagues under My Leagues to see fixtures and tables.
          </p>
          <button
            type="button"
            onClick={onOpenPreferences}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#A855F7] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#C084FC]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Open Preferences</span>
          </button>
        </div>
      ) : (
        <>
          {/* Featured Matches Section on Home / All */}
          {category === 'all' && featuredMatches.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-bold tracking-tight text-white">
                    Featured Matches
                  </h2>
                  <p className="text-xs text-purple-200/70">
                    Only featured matches go live with watch channels.
                  </p>
                </div>
                <span className="font-mono text-xs text-sky-300 tabular-nums">
                  {featuredMatches.length} events
                </span>
              </div>
              <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                {featuredMatches.map(renderMatchCard)}
              </div>
            </section>
          )}

          {/* Main Fixtures / Filtered Matches */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <h2 className="font-display text-lg font-bold tracking-tight text-white">
                  {query
                    ? `Results for "${query}"`
                    : tag
                      ? tag.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
                      : category === 'live'
                        ? 'Live Featured Streams'
                        : category === 'featured'
                          ? 'Featured Matches'
                          : category === 'my-league'
                            ? 'My League'
                            : 'Upcoming Fixtures'}
                </h2>
                {(category !== 'all' || tag || query) && (
                  <button
                    type="button"
                    onClick={onResetFilter}
                    className="rounded-lg border border-[#34245C] bg-[#140E24]/85 px-2.5 py-1 text-[11px] font-medium text-purple-200 transition hover:border-[#A855F7] hover:text-white"
                  >
                    Reset
                  </button>
                )}
              </div>
              <span className="font-mono text-xs text-purple-300/80 tabular-nums">
                {regularMatches.length} shown
              </span>
            </div>

            {regularMatches.length === 0 ? (
              <div className="rounded-2xl border border-[#34245C] bg-[#140E24]/82 px-6 py-12 text-center backdrop-blur-md">
                <Trophy className="mx-auto h-8 w-8 text-purple-300/60" />
                <p className="mt-3 text-sm font-semibold text-white">
                  {category === 'live'
                    ? 'No featured matches are live right now.'
                    : category === 'my-league'
                      ? 'No upcoming matches found for your favorites right now.'
                      : 'No matches matched this filter right now.'}
                </p>
                {category === 'live' && (
                  <p className="mt-1 text-xs text-purple-200/70">
                    Only featured matches go live — check the Featured tab for upcoming broadcasts.
                  </p>
                )}
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  {category === 'my-league' && (
                    <button
                      type="button"
                      onClick={() => onOpenFavorites('teams')}
                      className="rounded-lg border border-amber-400/40 bg-amber-400/15 px-4 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-400/25"
                    >
                      Manage Favorites
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onResetFilter}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#A855F7] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#C084FC]"
                  >
                    Show All Matches
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                {regularMatches.map(renderMatchCard)}
              </div>
            )}
          </section>
        </>
      )}
      <MatchPredictionModal
        match={predictModal?.match ?? null}
        initialTab={predictModal?.tab ?? 'circle'}
        standings={standings}
        savedPrediction={
          predictModal ? predictions[makeSafeDocId('m', predictModal.match.id)] : undefined
        }
        friendPredictions={
          predictModal
            ? friendPredsByMatchId[makeSafeDocId('m', predictModal.match.id)] || []
            : []
        }
        canPredict={Boolean(onSavePrediction)}
        onSavePrediction={onSavePrediction}
        onClose={() => setPredictModal(null)}
      />
    </div>
  );
}
