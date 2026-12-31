import type { SeriesEpisodeLink, SeriesSeasonLink } from '../types';

const SERIES_PROGRESS_KEY = 'sv_series_progress_v1';
const MAX_SERIES_RECORDS = 80;

export interface EpisodeProgressRecord {
  episodeUrl: string;
  episodeNumber: string;
  episodeTitle: string;
  seasonNumber?: number;
  seasonLabel?: string;
  currentTime: number;
  duration: number;
  watched: boolean;
  updatedAtMs: number;
}

export interface SeriesProgressRecord {
  seriesKey: string;
  seriesTitle: string;
  lastEpisodeUrl: string;
  lastEpisodeNumber: string;
  lastEpisodeTitle: string;
  lastSeasonNumber?: number;
  lastSeasonLabel?: string;
  lastCurrentTime: number;
  lastDuration: number;
  nextEpisodeUrl?: string;
  nextEpisodeNumber?: string;
  nextEpisodeTitle?: string;
  updatedAtMs: number;
  episodes: Record<string, EpisodeProgressRecord>;
}

/**
 * Normalizes a series or episode URL (e.g. .../series/show/s-2/ep-5/)
 * down to its canonical base series key (e.g. .../series/show).
 */
export function getSeriesBaseKey(rawUrl: string): string {
  if (!rawUrl) return '';
  try {
    const u = new URL(rawUrl);
    const cleanedPath = u.pathname
      .replace(/\/s-\d+(?:\/ep-\d+)?\/?$/i, '')
      .replace(/\/ep-\d+\/?$/i, '')
      .replace(/\/+$/, '');
    return `${u.origin}${cleanedPath}`.toLowerCase();
  } catch {
    return rawUrl
      .split('?')[0]
      .replace(/\/s-\d+(?:\/ep-\d+)?\/?$/i, '')
      .replace(/\/ep-\d+\/?$/i, '')
      .replace(/\/+$/, '')
      .toLowerCase();
  }
}

export function isDirectEpisodeUrl(rawUrl: string): boolean {
  return /(\/ep-\d+\b|\/s-\d+\/ep-\d+\b|[?&](?:ep|episode)=\d+|\/episode-\d+\b)/i.test(rawUrl);
}

export function parseSeasonNumber(label: string, url?: string): number {
  if (url) {
    const fromUrl = url.match(/\/s-(\d+)\b/i);
    if (fromUrl) return Number.parseInt(fromUrl[1], 10);
  }
  const fromLabel =
    label.match(/\b(?:season|series|part|s)\s*[-:.#]?\s*0*(\d+)\b/i) ||
    label.match(/\b0*(\d+)\b/);
  return fromLabel ? Number.parseInt(fromLabel[1], 10) : 9999;
}

export function parseEpisodeNumber(numStr: string, url?: string, title?: string): number {
  if (url) {
    const fromUrl = url.match(/\/ep-(\d+)\b/i);
    if (fromUrl) return Number.parseInt(fromUrl[1], 10);
  }
  const cleanNum = (numStr || '').trim();
  const fromNum = cleanNum.match(/^0*(\d+)$/) || cleanNum.match(/\b0*(\d+)\b/);
  if (fromNum) return Number.parseInt(fromNum[1], 10);
  if (title) {
    const fromTitle = title.match(/\b(?:ep|episode|e)\s*[-:.#]?\s*0*(\d+)\b/i);
    if (fromTitle) return Number.parseInt(fromTitle[1], 10);
  }
  return 9999;
}

export function sortSeasonsAsc(seasons: SeriesSeasonLink[]): SeriesSeasonLink[] {
  if (seasons.length <= 1) return seasons;
  return seasons
    .map((s, idx) => ({ s, idx, n: parseSeasonNumber(s.label, s.url) }))
    .sort((a, b) => (a.n !== b.n ? a.n - b.n : a.idx - b.idx))
    .map((x) => x.s);
}

export function sortEpisodes(
  episodes: SeriesEpisodeLink[],
  order: 'asc' | 'desc' = 'asc',
): SeriesEpisodeLink[] {
  if (episodes.length <= 1) return episodes;
  return episodes
    .map((ep, idx) => ({ ep, idx, n: parseEpisodeNumber(ep.number, ep.url, ep.title) }))
    .sort((a, b) => {
      if (a.n !== b.n) return order === 'asc' ? a.n - b.n : b.n - a.n;
      return order === 'asc' ? a.idx - b.idx : b.idx - a.idx;
    })
    .map((x) => x.ep);
}

function loadSeriesProgressMap(): Record<string, SeriesProgressRecord> {
  try {
    const raw = localStorage.getItem(SERIES_PROGRESS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, SeriesProgressRecord>;
  } catch {
    return {};
  }
}

function persistSeriesProgressMap(map: Record<string, SeriesProgressRecord>): void {
  try {
    const entries = Object.entries(map)
      .sort((a, b) => (b[1]?.updatedAtMs || 0) - (a[1]?.updatedAtMs || 0))
      .slice(0, MAX_SERIES_RECORDS);
    localStorage.setItem(SERIES_PROGRESS_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Ignore storage quota
  }
}

export function getSeriesProgress(seriesOrEpisodeUrl: string): SeriesProgressRecord | null {
  const key = getSeriesBaseKey(seriesOrEpisodeUrl);
  if (!key) return null;
  const map = loadSeriesProgressMap();
  return map[key] || null;
}

export function getEpisodeProgress(
  seriesOrEpisodeUrl: string,
  episodeUrl: string,
): EpisodeProgressRecord | null {
  const record = getSeriesProgress(seriesOrEpisodeUrl);
  if (!record) return null;
  return record.episodes?.[episodeUrl] || null;
}

export function saveEpisodeProgress(input: {
  seriesOrEpisodeUrl: string;
  seriesTitle: string;
  episodeUrl: string;
  episodeNumber: string;
  episodeTitle: string;
  seasonNumber?: number;
  seasonLabel?: string;
  currentTime: number;
  duration: number;
  nextEpisode?: { url: string; number: string; title: string } | null;
}): SeriesProgressRecord | null {
  const seriesKey = getSeriesBaseKey(input.seriesOrEpisodeUrl || input.episodeUrl);
  if (!seriesKey || !input.episodeUrl) return null;

  const map = loadSeriesProgressMap();
  const prev = map[seriesKey];
  const prevEp = prev?.episodes?.[input.episodeUrl];
  const ratio = input.duration > 0 ? input.currentTime / input.duration : 0;
  const watched = Boolean(prevEp?.watched || (input.duration > 0 && ratio >= 0.88));
  const now = Date.now();

  const epRecord: EpisodeProgressRecord = {
    episodeUrl: input.episodeUrl,
    episodeNumber: input.episodeNumber,
    episodeTitle: input.episodeTitle,
    ...(typeof input.seasonNumber === 'number' ? { seasonNumber: input.seasonNumber } : {}),
    ...(input.seasonLabel ? { seasonLabel: input.seasonLabel } : {}),
    currentTime: Math.max(0, Math.floor(input.currentTime)),
    duration: Math.max(0, Math.floor(input.duration)),
    watched,
    updatedAtMs: now,
  };

  const nextRecord: SeriesProgressRecord = {
    seriesKey,
    seriesTitle: input.seriesTitle || prev?.seriesTitle || 'Series',
    lastEpisodeUrl: input.episodeUrl,
    lastEpisodeNumber: input.episodeNumber,
    lastEpisodeTitle: input.episodeTitle,
    ...(typeof input.seasonNumber === 'number' ? { lastSeasonNumber: input.seasonNumber } : {}),
    ...(input.seasonLabel ? { lastSeasonLabel: input.seasonLabel } : {}),
    lastCurrentTime: epRecord.currentTime,
    lastDuration: epRecord.duration,
    ...(input.nextEpisode
      ? {
          nextEpisodeUrl: input.nextEpisode.url,
          nextEpisodeNumber: input.nextEpisode.number,
          nextEpisodeTitle: input.nextEpisode.title,
        }
      : {}),
    updatedAtMs: now,
    episodes: {
      ...(prev?.episodes || {}),
      [input.episodeUrl]: epRecord,
    },
  };

  map[seriesKey] = nextRecord;
  persistSeriesProgressMap(map);
  return nextRecord;
}
