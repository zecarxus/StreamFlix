import type {
  CatalogCategory,
  CatalogItem,
  CatalogResponse,
  CatalogSourceId,
  SportsArticleItem,
  SportsMatchItem,
  SportsStreamOption,
} from '../types';

const STATIC_CDN_BASES = [
  'https://cdn.jsdelivr.net/gh/zecarxus/StreamVault-App@static-data',
  'https://raw.githubusercontent.com/zecarxus/StreamVault-App/static-data',
];

const RUST_MAX_AGE_MS = 45 * 60_000;
const RUST_LIVE_MAX_AGE_MS = 30 * 60_000;
const CATALOG_MAX_AGE_MS = 12 * 60 * 60_000;
const FETCH_TIMEOUT_MS = 4_500;
const MISSING_COOLDOWN_MS = 10 * 60_000;

interface CachedEntry<T> {
  data: T;
  fetchedAt: number;
}

const memCache = new Map<string, CachedEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();
const unavailableUntil = new Map<string, number>();

interface StaticLatestPool {
  generatedAt?: string;
  source: CatalogSourceId;
  sourceName: string;
  baseUrl: string;
  totalPages: number;
  pageSize?: number;
  items: CatalogItem[];
}

interface StaticRustLive {
  generatedAt?: string;
  updated?: string | null;
  checkedAt?: string;
  streams: SportsStreamOption[];
}

function isFresh(generatedAt: unknown, maxAgeMs: number): boolean {
  if (typeof generatedAt !== 'string') return false;
  const ts = Date.parse(generatedAt);
  if (!Number.isFinite(ts)) return false;
  return Date.now() - ts <= maxAgeMs;
}

async function fetchStaticJson<T extends { generatedAt?: string }>(
  filename: string,
  maxAgeMs: number,
  localMemTtlMs: number,
): Promise<T | null> {
  const now = Date.now();
  const cached = memCache.get(filename) as CachedEntry<T> | undefined;
  if (cached && now - cached.fetchedAt < localMemTtlMs && isFresh(cached.data.generatedAt, maxAgeMs)) {
    return cached.data;
  }

  const cooldown = unavailableUntil.get(filename);
  if (cooldown && cooldown > now) {
    return null;
  }

  let pending = inflight.get(filename) as Promise<T | null> | undefined;
  if (!pending) {
    pending = (async (): Promise<T | null> => {
      for (const base of STATIC_CDN_BASES) {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
        try {
          const res = await fetch(`${base}/${filename}`, {
            signal: controller.signal,
            headers: { Accept: 'application/json' },
          });
          if (!res.ok) continue;
          const json = (await res.json()) as T;
          if (!json || typeof json !== 'object' || !isFresh(json.generatedAt, maxAgeMs)) {
            continue;
          }
          memCache.set(filename, { data: json, fetchedAt: Date.now() });
          unavailableUntil.delete(filename);
          return json;
        } catch {
          // Try next CDN mirror
        } finally {
          window.clearTimeout(timer);
        }
      }
      // Back off before retrying static CDN if branch isn't published or snapshots are stale
      unavailableUntil.set(filename, Date.now() + MISSING_COOLDOWN_MS);
      return null;
    })().finally(() => {
      inflight.delete(filename);
    });
    inflight.set(filename, pending);
  }

  return pending;
}

function normalizeTeam(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function matchStreamTeams(streamTitle: string, homeTeam: string, awayTeam: string): boolean {
  const title = normalizeTeam(streamTitle);
  const home = normalizeTeam(homeTeam);
  const away = normalizeTeam(awayTeam);
  if (!title || !home || !away) return false;
  if (title.includes(home) && title.includes(away)) return true;
  const homeToken = home.split(' ').find((t) => t.length >= 4);
  const awayToken = away.split(' ').find((t) => t.length >= 4);
  return Boolean(homeToken && awayToken && homeToken !== awayToken && title.includes(homeToken) && title.includes(awayToken));
}

function filterRustPayload(
  raw: CatalogResponse & { generatedAt?: string },
  category: CatalogCategory,
  tag?: string,
  query?: string,
): CatalogResponse {
  const q = (query || '').trim().toLowerCase();
  const rawTag = (tag || '').trim().toLowerCase();
  const allMatches: SportsMatchItem[] = Array.isArray(raw.sportsMatches) ? raw.sportsMatches : [];
  const allArticles: SportsArticleItem[] = Array.isArray(raw.sportsArticles) ? raw.sportsArticles : [];

  let filteredMatches = allMatches;
  if (category === 'live') {
    filteredMatches = filteredMatches.filter(
      (m) => m.status === 'live' && (m.isFeatured || Boolean(m.liveStreams?.length)),
    );
  } else if (category === 'featured') {
    filteredMatches = filteredMatches.filter((m) => m.isFeatured);
  } else if (category === 'football') {
    filteredMatches = filteredMatches.filter((m) => m.sport === 'football');
  } else if (category === 'news') {
    filteredMatches = [];
  }

  if (rawTag) {
    const tagKey = rawTag.replace(/-/g, ' ');
    filteredMatches = filteredMatches.filter(
      (m) => m.competition.toLowerCase().includes(tagKey) || m.sport.toLowerCase().includes(tagKey),
    );
  }

  if (q) {
    filteredMatches = filteredMatches.filter(
      (m) =>
        m.homeTeam.toLowerCase().includes(q) ||
        m.awayTeam.toLowerCase().includes(q) ||
        m.competition.toLowerCase().includes(q) ||
        m.sport.toLowerCase().includes(q),
    );
  }

  const filteredArticles = q
    ? allArticles.filter((a) => a.title.toLowerCase().includes(q) || a.summary.toLowerCase().includes(q))
    : allArticles;

  const items: CatalogItem[] = filteredMatches
    .filter((m) => Boolean(m.watchUrl))
    .slice(0, 30)
    .map((m, idx) => ({
      id: `rust_item_${idx + 1}`,
      title: `${m.homeTeam} vs ${m.awayTeam}`,
      subtitle: `${m.competition} · ${m.statusText}`,
      languages: [m.sport.toUpperCase()],
      kind: 'movie',
      posterUrl: m.homeLogo || m.awayLogo,
      pageUrl: m.watchUrl!,
      source: 'rust',
    }));

  return {
    source: 'rust',
    sourceName: 'Rust',
    baseUrl: raw.baseUrl || 'https://www.hellosports.lol',
    page: 1,
    totalPages: 1,
    countLabel:
      category === 'news' ? `${filteredArticles.length} stories` : `${filteredMatches.length} matches`,
    query: query || '',
    category,
    tag: rawTag || undefined,
    items,
    sportsMatches: filteredMatches.slice(0, 600),
    sportsArticles: filteredArticles,
    sportsStandings: raw.sportsStandings || [],
  };
}

export async function tryFetchStaticCatalog(params: {
  source: CatalogSourceId;
  category: CatalogCategory;
  page: number;
  tag?: string;
  lang?: string;
  genre?: string;
  query?: string;
}): Promise<CatalogResponse | null> {
  if (typeof window === 'undefined') return null;

  if (params.source === 'rust') {
    const raw = await fetchStaticJson<CatalogResponse & { generatedAt?: string }>(
      'rust-catalog.json',
      RUST_MAX_AGE_MS,
      2 * 60_000,
    );
    if (!raw || !Array.isArray(raw.sportsMatches)) return null;
    return filterRustPayload(raw, params.category, params.tag, params.query);
  }

  // Only serve static CDN snapshots for unfiltered browse views (queries/filters fall back to Vercel API)
  const hasFilter = Boolean(params.query || params.tag || params.lang || params.genre);
  if (hasFilter) return null;

  if (params.category === 'all' && params.page === 1) {
    const home = await fetchStaticJson<CatalogResponse & { generatedAt?: string }>(
      `${params.source}-all-p1.json`,
      CATALOG_MAX_AGE_MS,
      5 * 60_000,
    );
    if (!home || !Array.isArray(home.items) || home.items.length === 0) return null;
    return home;
  }

  if (params.category === 'latest' && params.page >= 1 && params.page <= 4) {
    const pool = await fetchStaticJson<StaticLatestPool>(
      `${params.source}-latest.json`,
      CATALOG_MAX_AGE_MS,
      5 * 60_000,
    );
    if (!pool || !Array.isArray(pool.items) || pool.items.length === 0) return null;
    const pageSize = pool.pageSize || 30;
    const startIdx = (params.page - 1) * pageSize;
    if (startIdx >= pool.items.length) return null;
    const slice = pool.items.slice(startIdx, startIdx + pageSize);
    return {
      source: params.source,
      sourceName: pool.sourceName,
      baseUrl: pool.baseUrl,
      page: params.page,
      totalPages: Math.max(1, pool.totalPages),
      countLabel: `${startIdx + 1}–${startIdx + slice.length}`,
      query: '',
      category: 'latest',
      items: slice,
    };
  }

  return null;
}

export async function tryFetchStaticRustLive(match?: {
  homeTeam: string;
  awayTeam: string;
} | null): Promise<{
  updated: string | null;
  checkedAt: string;
  streams: SportsStreamOption[];
  matched: SportsStreamOption[];
} | null> {
  if (typeof window === 'undefined') return null;
  const raw = await fetchStaticJson<StaticRustLive>(
    'rust-live.json',
    RUST_LIVE_MAX_AGE_MS,
    60_000,
  );
  if (!raw || !Array.isArray(raw.streams)) return null;
  const matched =
    match?.homeTeam && match?.awayTeam
      ? raw.streams.filter((s) => matchStreamTeams(s.title, match.homeTeam, match.awayTeam))
      : raw.streams;
  return {
    updated: raw.updated ?? null,
    checkedAt: raw.generatedAt || raw.checkedAt || new Date().toISOString(),
    streams: raw.streams,
    matched,
  };
}
