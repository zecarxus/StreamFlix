import {
  ArrowLeft,
  Clapperboard,
  Compass,
  History,
  Link2,
  MoreVertical,
  Play,
  Search,
  Send,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { HistoryEntry, ResumeWatchItem } from '../types';

interface HistorySectionProps {
  history: HistoryEntry[];
  resumeItems?: ResumeWatchItem[];
  isSignedIn: boolean;
  onPlayEntry: (entry: HistoryEntry) => void;
  onResumeItem?: (item: ResumeWatchItem) => void;
  onDismissResume?: (key: string) => void;
  onDeleteOne: (entry: HistoryEntry) => void;
  onClearAll: () => void;
  onShareMovie?: (title: string, url: string) => void;
  onGoToBrowse?: () => void;
  onBack?: () => void;
}

type HistorySourceFilter = 'all' | 'movies' | 'rust' | 'extractor';
type TimeBucket = 'Today' | 'Yesterday' | 'This Week' | 'Earlier';

function formatRelativeTime(timestampMs: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return 'Yesterday';
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(timestampMs).toLocaleDateString();
}

function formatRemaining(currentTime: number, duration: number): string {
  const remainingSec = duration > currentTime ? duration - currentTime : 0;
  if (remainingSec >= 3600) {
    return `${Math.floor(remainingSec / 3600)}h ${Math.floor((remainingSec % 3600) / 60)}m left`;
  }
  if (remainingSec >= 60) {
    return `${Math.floor(remainingSec / 60)}m left`;
  }
  const mins = Math.floor(currentTime / 60);
  const secs = Math.floor(currentTime % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function getTimeBucket(timestampMs: number): TimeBucket {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 86_400_000;
  const startOfWeek = startOfToday - 6 * 86_400_000;
  if (timestampMs >= startOfToday) return 'Today';
  if (timestampMs >= startOfYesterday) return 'Yesterday';
  if (timestampMs >= startOfWeek) return 'This Week';
  return 'Earlier';
}

function normalizeSourceCategory(
  source?: HistoryEntry['source'],
): Exclude<HistorySourceFilter, 'all'> {
  if (source === 'horizon' || source === 'sodium') return 'movies';
  if (source === 'rust') return 'rust';
  return 'extractor';
}

function formatSourceLabel(source?: HistoryEntry['source']): string {
  if (source === 'horizon' || source === 'sodium') return 'Movies';
  if (source === 'rust') return 'Sports';
  return 'Link';
}

export function HistorySection({
  history,
  resumeItems = [],
  isSignedIn,
  onPlayEntry,
  onResumeItem,
  onDismissResume,
  onDeleteOne,
  onClearAll,
  onShareMovie,
  onGoToBrowse,
  onBack,
}: HistorySectionProps) {
  const [brokenThumbs, setBrokenThumbs] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [sourceFilter, setSourceFilter] = useState<HistorySourceFilter>('all');
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (searchOpen) {
      window.setTimeout(() => searchInputRef.current?.focus(), 40);
    }
  }, [searchOpen]);

  // Close per-card action menu when tapping outside
  useEffect(() => {
    if (!openMenuKey) return;
    const onDocClick = () => setOpenMenuKey(null);
    window.addEventListener('click', onDocClick);
    return () => window.removeEventListener('click', onDocClick);
  }, [openMenuKey]);

  const counts = useMemo(() => {
    let movies = 0;
    let rust = 0;
    let extractor = 0;
    for (const item of history) {
      const cat = normalizeSourceCategory(item.source);
      if (cat === 'movies') movies += 1;
      else if (cat === 'rust') rust += 1;
      else extractor += 1;
    }
    return { total: history.length, movies, rust, extractor };
  }, [history]);

  const filteredHistory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return history.filter((item) => {
      if (sourceFilter !== 'all' && normalizeSourceCategory(item.source) !== sourceFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.pageTitle.toLowerCase().includes(q) ||
        item.siteName.toLowerCase().includes(q) ||
        item.url.toLowerCase().includes(q)
      );
    });
  }, [history, searchQuery, sourceFilter]);

  // Spotlight hero: top unfinished resume item, otherwise newest history entry
  const heroResume = resumeItems.length > 0 && !searchQuery && sourceFilter === 'all' ? resumeItems[0] : null;
  const heroEntry = !heroResume && filteredHistory.length > 0 && !searchQuery ? filteredHistory[0] : null;
  const heroKey = heroResume ? `res:${heroResume.key}` : heroEntry ? `his:${heroEntry.id || heroEntry.url}` : '';
  const heroPoster = heroResume?.posterUrl || heroEntry?.thumbnailUrl;
  const showHeroPoster = Boolean(heroPoster && !brokenThumbs[heroKey]);
  const heroPct =
    heroResume && heroResume.duration > 0
      ? Math.min(98, Math.max(4, Math.round((heroResume.currentTime / heroResume.duration) * 100)))
      : 0;

  // Quick Jump Back In horizontal poster rail (matching mockup's poster strip)
  const quickRail = useMemo(() => {
    if (searchQuery || filteredHistory.length < 4) return [];
    return filteredHistory.slice(0, 10);
  }, [filteredHistory, searchQuery]);

  // Group filtered history chronologically for sleek Netflix/Prime timeline browsing
  const groupedHistory = useMemo(() => {
    const order: TimeBucket[] = ['Today', 'Yesterday', 'This Week', 'Earlier'];
    const map = new Map<TimeBucket, HistoryEntry[]>();
    for (const bucket of order) map.set(bucket, []);
    for (const item of filteredHistory) {
      map.get(getTimeBucket(item.inspectedAt))!.push(item);
    }
    return order
      .map((label) => ({ label, items: map.get(label)! }))
      .filter((g) => g.items.length > 0);
  }, [filteredHistory]);

  const filterTabs: Array<{
    id: HistorySourceFilter;
    label: string;
    count: number;
    icon: typeof Compass;
  }> = [
    { id: 'all', label: 'All', count: counts.total, icon: Compass },
    { id: 'movies', label: 'Movies', count: counts.movies, icon: Clapperboard },
    { id: 'rust', label: 'Sports', count: counts.rust, icon: Trophy },
    { id: 'extractor', label: 'Links', count: counts.extractor, icon: Link2 },
  ];

  const pctMovies = counts.total > 0 ? Math.round((counts.movies / counts.total) * 100) : 0;
  const pctSports = counts.total > 0 ? Math.round((counts.rust / counts.total) * 100) : 0;
  const pctLinks = counts.total > 0 ? Math.max(0, 100 - pctMovies - pctSports) : 0;

  return (
    <div className="space-y-5 pb-6">
      {/* Minimal Cinema Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--sv-border)] bg-[var(--sv-surface)] px-3.5 text-xs font-semibold text-[var(--sv-text)] transition hover:border-[var(--sv-accent)] hover:text-[var(--sv-accent)] active:scale-[0.97]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back</span>
            </button>
          )}
          <div className="min-w-0">
            <h1 className="font-display text-xl font-extrabold tracking-tight text-[var(--sv-text)] sm:text-2xl">
              History
            </h1>
            <p className="text-[11px] text-[var(--sv-muted)]">
              {isSignedIn ? 'Synced across devices' : 'Saved on this device'}
              {counts.total > 0 ? ` · ${counts.total} watched` : ''}
            </p>
          </div>
        </div>

        {history.length > 0 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              aria-label="Search watch history"
              className={`inline-flex h-9 w-9 items-center justify-center rounded-full border transition active:scale-[0.95] ${
                searchOpen || searchQuery
                  ? 'border-[var(--sv-accent)] bg-[var(--sv-accent-soft)] text-[var(--sv-accent)]'
                  : 'border-[var(--sv-border)] bg-[var(--sv-surface)] text-[var(--sv-text)] hover:border-[var(--sv-accent)]'
              }`}
            >
              <Search className="h-4 w-4" />
            </button>

            {confirmClearAll ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClearAll(false);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-red-500/60 bg-red-500/15 px-3.5 text-xs font-semibold whitespace-nowrap text-red-300 transition hover:bg-red-500/25 active:scale-[0.97]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear ({history.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(false)}
                  className="inline-flex h-9 items-center rounded-full border border-[var(--sv-border)] bg-[var(--sv-surface)] px-3 text-xs font-medium text-[var(--sv-muted)] hover:text-[var(--sv-text)]"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearAll(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--sv-border)] bg-[var(--sv-surface)] px-3.5 text-xs font-semibold whitespace-nowrap text-[var(--sv-muted)] transition hover:border-red-500/50 hover:text-red-400 active:scale-[0.97]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Clear All</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Expandable Search Bar */}
      {(searchOpen || searchQuery) && history.length > 0 && (
        <div className="sv-fade-up relative">
          <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[var(--sv-muted)]" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search watched movies, shows, or matches…"
            aria-label="Search watch history"
            className="w-full rounded-full border border-[var(--sv-border)] bg-[var(--sv-surface)] py-2.5 pr-10 pl-11 text-sm text-[var(--sv-text)] placeholder:text-[var(--sv-muted)]/70 focus:border-[var(--sv-accent)] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setSearchOpen(false);
            }}
            className="absolute top-1/2 right-3 -translate-y-1/2 rounded-full p-1 text-[var(--sv-muted)] hover:text-[var(--sv-text)]"
            aria-label="Close search"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Empty State */}
      {history.length === 0 ? (
        <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-[var(--sv-surface)] px-6 py-20 text-center">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-1/2 h-56 w-80 -translate-x-1/2 rounded-full bg-[var(--sv-accent)]/12 blur-3xl"
          />
          <div className="relative mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-[var(--sv-accent)]/40 bg-[var(--sv-accent-soft)] text-[var(--sv-accent)]">
            <History className="h-8 w-8" />
          </div>
          <h2 className="relative mt-5 font-display text-2xl font-extrabold tracking-tight text-[var(--sv-text)]">
            Your theater history is empty
          </h2>
          <p className="relative mx-auto mt-2 max-w-sm text-sm text-[var(--sv-muted)]">
            Everything you watch — movies, series, live sports, and links — builds your personal cinema shelf here.
          </p>
          {onGoToBrowse && (
            <button
              type="button"
              onClick={onGoToBrowse}
              className="relative mt-6 inline-flex h-11 items-center gap-2 rounded-full bg-[var(--sv-accent)] px-6 text-sm font-bold text-[var(--sv-accent-fg)] shadow-lg shadow-black/40 transition hover:bg-[var(--sv-accent-hover)] active:scale-[0.97]"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>Explore Movies</span>
            </button>
          )}
        </section>
      ) : (
        <>
          {/* Cinematic Featured History Hero Banner (matches attached mockup) */}
          {(heroResume || heroEntry) && (
            <section className="relative min-h-[250px] overflow-hidden rounded-3xl border border-white/10 bg-[var(--sv-surface)] sm:min-h-[320px] lg:min-h-[360px]">
              {showHeroPoster && heroPoster ? (
                <img
                  key={heroKey}
                  src={heroPoster}
                  alt={heroResume?.title || heroEntry?.pageTitle || 'Recent watch'}
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setBrokenThumbs((prev) => ({ ...prev, [heroKey]: true }))
                  }
                  className="absolute inset-0 h-full w-full object-cover object-center sm:object-[center_22%]"
                />
              ) : (
                <div className="absolute inset-0 bg-gradient-to-br from-[#1B1D26] via-[#12141A] to-[#08090C]" />
              )}

              {/* Layered obsidian contrast scrims */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#08090C]/95 via-[#08090C]/70 to-[#08090C]/20"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#08090C] via-transparent to-[#08090C]/25"
              />

              <div className="relative z-10 flex min-h-[250px] flex-col justify-end p-5 pb-7 sm:min-h-[320px] sm:max-w-xl sm:justify-center sm:p-9 lg:min-h-[360px] lg:max-w-2xl">
                <div className="flex items-center gap-3">
                  <span className="font-mono text-[11px] font-semibold tracking-[0.2em] text-[var(--sv-accent)] uppercase">
                    {heroResume ? 'Pick Up Where You Left Off' : 'Recently Watched'}
                  </span>
                  <span className="h-px w-10 bg-[var(--sv-accent)]/60" aria-hidden="true" />
                </div>

                <h2 className="mt-2 line-clamp-2 font-display text-2xl font-extrabold leading-[1.08] tracking-tight text-white sm:text-4xl">
                  {heroResume ? heroResume.title : heroEntry!.pageTitle}
                </h2>

                <div className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-white/75 sm:text-sm">
                  <span className="font-semibold text-[var(--sv-accent)]">
                    {formatSourceLabel(heroResume ? heroResume.source : heroEntry!.source)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {heroResume
                      ? formatRemaining(heroResume.currentTime, heroResume.duration)
                      : formatRelativeTime(heroEntry!.inspectedAt)}
                  </span>
                </div>

                <div className="mt-5 flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (heroResume && onResumeItem) {
                        onResumeItem(heroResume);
                      } else if (heroEntry) {
                        onPlayEntry(heroEntry);
                      }
                    }}
                    className="inline-flex h-11 items-center gap-2 rounded-full bg-[var(--sv-accent)] px-6 text-sm font-bold whitespace-nowrap text-[var(--sv-accent-fg)] shadow-lg shadow-black/40 transition hover:bg-[var(--sv-accent-hover)] active:scale-[0.97]"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    <span>{heroResume ? 'Resume' : 'Watch Again'}</span>
                  </button>

                  {onShareMovie && (
                    <button
                      type="button"
                      onClick={() =>
                        onShareMovie(
                          heroResume ? heroResume.title : heroEntry!.pageTitle,
                          heroResume ? heroResume.pageUrl : heroEntry!.url,
                        )
                      }
                      aria-label="Send to a friend"
                      title="Send to a friend"
                      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/25 bg-white/10 text-white backdrop-blur-sm transition hover:border-white/50 hover:bg-white/20 active:scale-[0.95]"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      if (heroResume && onDismissResume) {
                        onDismissResume(heroResume.key);
                      } else if (heroEntry) {
                        onDeleteOne(heroEntry);
                      }
                    }}
                    aria-label={heroResume ? 'Dismiss resume item' : 'Remove from history'}
                    title={heroResume ? 'Remove from Continue Watching' : 'Remove from history'}
                    className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/25 bg-white/10 text-white/85 backdrop-blur-sm transition hover:border-red-400/70 hover:bg-red-500/20 hover:text-red-300 active:scale-[0.95]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Hero Resume Progress Bar */}
              {heroResume && heroPct > 0 && (
                <div className="absolute inset-x-0 bottom-0 h-1 bg-white/20">
                  <div
                    className="h-full bg-[var(--sv-accent)]"
                    style={{ width: `${heroPct}%` }}
                  />
                </div>
              )}
            </section>
          )}

          {/* Horizontal Category Bar (matches attached mockup) */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {filterTabs.map((tab) => {
              const Icon = tab.icon;
              const active = sourceFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSourceFilter(tab.id)}
                  className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold whitespace-nowrap transition active:scale-[0.97] ${
                    active
                      ? 'border-[var(--sv-accent)] bg-[var(--sv-accent-soft)] text-[var(--sv-accent)]'
                      : 'border-[var(--sv-border)] bg-[var(--sv-surface)] text-[var(--sv-text)]/90 hover:border-[var(--sv-muted)]/60 hover:text-[var(--sv-text)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{tab.label}</span>
                  <span className="font-mono text-[10px] opacity-75 tabular-nums">
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Slim Taste Breakdown Bar (advanced cinema summary, zero bloat) */}
          {!searchQuery && sourceFilter === 'all' && counts.total >= 3 && (
            <div className="space-y-1.5 rounded-2xl border border-white/8 bg-[var(--sv-surface)] px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-[var(--sv-text)]">Your Viewing Mix</span>
                <div className="flex items-center gap-3 text-[var(--sv-muted)] tabular-nums">
                  {counts.movies > 0 && (
                    <span>
                      <strong className="font-semibold text-[var(--sv-accent)]">{pctMovies}%</strong>{' '}
                      Movies
                    </span>
                  )}
                  {counts.rust > 0 && (
                    <span>
                      <strong className="font-semibold text-purple-400">{pctSports}%</strong>{' '}
                      Sports
                    </span>
                  )}
                  {counts.extractor > 0 && (
                    <span>
                      <strong className="font-semibold text-sky-400">{pctLinks}%</strong> Links
                    </span>
                  )}
                </div>
              </div>
              <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-[var(--sv-bg)]">
                {pctMovies > 0 && (
                  <div className="h-full bg-[var(--sv-accent)]" style={{ width: `${pctMovies}%` }} />
                )}
                {pctSports > 0 && (
                  <div className="h-full bg-purple-500" style={{ width: `${pctSports}%` }} />
                )}
                {pctLinks > 0 && (
                  <div className="h-full bg-sky-400" style={{ width: `${pctLinks}%` }} />
                )}
              </div>
            </div>
          )}

          {/* Continue Watching 16:9 Rail (real resume progress bars) */}
          {!searchQuery && sourceFilter === 'all' && resumeItems.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold tracking-tight text-[var(--sv-text)] sm:text-xl">
                  Continue Watching
                </h2>
                <span className="font-mono text-xs text-[var(--sv-muted)] tabular-nums">
                  {resumeItems.length} in progress
                </span>
              </div>
              <div className="flex snap-x snap-mandatory gap-2.5 overflow-x-auto pb-1 sm:gap-3.5">
                {resumeItems.map((item) => {
                  const pct =
                    item.duration > 0
                      ? Math.min(98, Math.max(4, Math.round((item.currentTime / item.duration) * 100)))
                      : 18;
                  return (
                    <div
                      key={item.key}
                      className="group relative w-[164px] shrink-0 snap-start sm:w-56 md:w-64"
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
                              className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center bg-[var(--sv-surface-2)] text-[var(--sv-muted)]">
                              <Clapperboard className="h-6 w-6 opacity-60" />
                            </div>
                          )}
                          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-black/20" />
                          <span className="absolute top-2 left-2 inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/35 bg-black/55 text-white backdrop-blur-xs transition group-hover:scale-105 group-hover:border-[var(--sv-accent)] group-hover:bg-[var(--sv-accent)] group-hover:text-[var(--sv-accent-fg)]">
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
                            {formatRemaining(item.currentTime, item.duration)}
                          </div>
                        </button>
                        {onDismissResume && (
                          <button
                            type="button"
                            onClick={() => onDismissResume(item.key)}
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
              </div>
            </section>
          )}

          {/* Jump Back In Tight Poster Rail (matches mockup's bottom poster rail) */}
          {quickRail.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold tracking-tight text-[var(--sv-text)] sm:text-xl">
                  Jump Back In
                </h2>
                <span className="font-mono text-xs text-[var(--sv-muted)] tabular-nums">
                  Latest {quickRail.length}
                </span>
              </div>
              <div className="flex snap-x snap-mandatory gap-2.5 overflow-x-auto pb-1 sm:gap-3.5">
                {quickRail.map((item) => {
                  const key = `rail:${item.id || item.url}`;
                  const showImg = Boolean(item.thumbnailUrl && !brokenThumbs[key]);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => onPlayEntry(item)}
                      className="group w-[112px] shrink-0 snap-start text-left active:scale-[0.98] sm:w-36 md:w-40"
                    >
                      <div className="sv-poster-card relative aspect-[2/3] w-full overflow-hidden rounded-xl border border-white/10 bg-[var(--sv-surface)]">
                        {showImg ? (
                          <img
                            src={item.thumbnailUrl}
                            alt={item.pageTitle}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            onError={() => setBrokenThumbs((prev) => ({ ...prev, [key]: true }))}
                            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[var(--sv-surface-2)] p-3 text-center text-[var(--sv-muted)]">
                            <Clapperboard className="h-6 w-6 opacity-60" />
                            <span className="line-clamp-2 text-[11px] font-semibold">
                              {item.pageTitle}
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
                          {item.pageTitle}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Filtered No-Results State */}
          {filteredHistory.length === 0 ? (
            <section className="rounded-2xl border border-[var(--sv-border)] bg-[var(--sv-surface)] px-6 py-14 text-center">
              <Search className="mx-auto h-8 w-8 text-[var(--sv-muted)] opacity-60" />
              <p className="mt-3 text-sm font-semibold text-[var(--sv-text)]">
                No matching watched titles
              </p>
              <p className="mt-1 text-xs text-[var(--sv-muted)]">
                Try another search or switch back to All.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSourceFilter('all');
                }}
                className="mt-4 rounded-full border border-[var(--sv-border)] bg-[var(--sv-surface-2)] px-4 py-2 text-xs font-semibold text-[var(--sv-text)] transition hover:border-[var(--sv-accent)]"
              >
                Reset Filters
              </button>
            </section>
          ) : (
            /* Chronological 3-Column Movie-Style Poster Timeline */
            <div className="space-y-6">
              {groupedHistory.map((group) => (
                <section key={group.label} className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-lg font-bold tracking-tight text-[var(--sv-text)] sm:text-xl">
                      {group.label}
                    </h2>
                    <span className="font-mono text-xs text-[var(--sv-muted)] tabular-nums">
                      {group.items.length} {group.items.length === 1 ? 'title' : 'titles'}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 sm:gap-3.5 md:grid-cols-5 lg:grid-cols-6">
                    {group.items.map((item) => {
                      const itemKey = item.id || item.url;
                      const showImg = Boolean(item.thumbnailUrl && !brokenThumbs[itemKey]);
                      const menuOpen = openMenuKey === itemKey;
                      const srcLabel = formatSourceLabel(item.source);
                      return (
                        <div key={itemKey} className="group relative flex flex-col text-left">
                          <div className="sv-poster-card relative aspect-[2/3] w-full overflow-hidden rounded-xl border border-white/10 bg-[var(--sv-surface)]">
                            <button
                              type="button"
                              onClick={() => onPlayEntry(item)}
                              className="block h-full w-full text-left active:scale-[0.97]"
                              aria-label={`Watch ${item.pageTitle}`}
                            >
                              {showImg ? (
                                <img
                                  src={item.thumbnailUrl}
                                  alt={item.pageTitle}
                                  referrerPolicy="no-referrer"
                                  loading="lazy"
                                  onError={() =>
                                    setBrokenThumbs((prev) => ({ ...prev, [itemKey]: true }))
                                  }
                                  className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                                />
                              ) : (
                                <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[var(--sv-surface-2)] p-2.5 text-center text-[var(--sv-muted)]">
                                  <Clapperboard className="h-6 w-6 opacity-60" />
                                  <span className="line-clamp-2 text-[10px] font-semibold">
                                    {item.pageTitle}
                                  </span>
                                </div>
                              )}
                              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
                              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition group-hover:bg-black/40 group-hover:opacity-100">
                                <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--sv-accent)] text-[var(--sv-accent-fg)] shadow-lg">
                                  <Play className="ml-0.5 h-4 w-4 fill-current" />
                                </span>
                              </div>
                            </button>

                            {/* Subtle source label */}
                            <span className="pointer-events-none absolute top-1.5 left-1.5 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wider uppercase text-white/95">
                              {srcLabel}
                            </span>

                            {/* Compact Poster Menu Trigger */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenMenuKey(menuOpen ? null : itemKey);
                              }}
                              aria-label={`More actions for ${item.pageTitle}`}
                              className="absolute top-1.5 right-1.5 z-20 inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-black/65 text-white/90 backdrop-blur-xs transition hover:border-[var(--sv-accent)] hover:text-[var(--sv-accent)]"
                            >
                              <MoreVertical className="h-3.5 w-3.5" />
                            </button>

                            {menuOpen && (
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className="sv-fade-up absolute top-9 right-1.5 z-30 w-36 overflow-hidden rounded-xl border border-[var(--sv-border)] bg-[var(--sv-surface)]/95 p-1 shadow-2xl backdrop-blur-md"
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuKey(null);
                                    onPlayEntry(item);
                                  }}
                                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-[var(--sv-text)] transition hover:bg-[var(--sv-accent-soft)] hover:text-[var(--sv-accent)]"
                                >
                                  <Play className="h-3 w-3 fill-current" />
                                  <span>Watch</span>
                                </button>
                                {onShareMovie && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuKey(null);
                                      onShareMovie(item.pageTitle, item.url);
                                    }}
                                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[var(--sv-text)] transition hover:bg-[var(--sv-surface-2)]"
                                  >
                                    <Send className="h-3 w-3 text-[var(--sv-accent)]" />
                                    <span>Send</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuKey(null);
                                    onDeleteOne(item);
                                  }}
                                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-red-400 transition hover:bg-red-500/15"
                                >
                                  <Trash2 className="h-3 w-3" />
                                  <span>Remove</span>
                                </button>
                              </div>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => onPlayEntry(item)}
                            className="mt-2 space-y-0.5 px-0.5 text-left"
                          >
                            <div className="line-clamp-1 text-[12px] font-semibold text-[var(--sv-text)] transition group-hover:text-[var(--sv-accent)] sm:text-[13px]">
                              {item.pageTitle}
                            </div>
                            <div className="truncate text-[10px] text-[var(--sv-muted)] tabular-nums sm:text-[11px]">
                              {formatRelativeTime(item.inspectedAt)}
                            </div>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
