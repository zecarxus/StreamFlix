import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db } from '../firebase';
import type {
  GoalEventTag,
  HistoryEntry,
  MatchPredictionEntry,
  PlayerPredictionEntry,
  PredictedGoalEvent,
  ResumeWatchItem,
  SportsMatchItem,
  UserProfile,
  WatchLaterEntry,
} from '../types';

const RESUME_KEY = 'sv_resume_watching_v1';
const WATCH_LATER_KEY = 'sv_watch_later_v1';
const PREDICTIONS_KEY = 'sv_match_predictions_v1';
const MAX_RESUME_ITEMS = 12;

export const APP_SESSION_ID = `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

export function makeSafeDocId(prefix: string, raw: string): string {
  const hash = raw
    .split('')
    .reduce((acc, ch) => ((acc << 5) - acc + ch.charCodeAt(0)) | 0, 0)
    .toString(36)
    .replace(/[^a-z0-9]/gi, '');
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '');
  return `${cleanPrefix}_${hash || 'item'}`.slice(0, 120);
}

/* ---------- Resume Watching ---------- */

export function loadResumeItems(): ResumeWatchItem[] {
  try {
    const raw = localStorage.getItem(RESUME_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (x): x is ResumeWatchItem =>
          Boolean(x && typeof x === 'object' && 'pageUrl' in x && 'currentTime' in x),
      )
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
      .slice(0, MAX_RESUME_ITEMS);
  } catch {
    return [];
  }
}

export function saveResumeProgress(item: Omit<ResumeWatchItem, 'updatedAtMs' | 'sessionId'>): ResumeWatchItem[] {
  const ratio = item.duration > 0 ? item.currentTime / item.duration : 0;
  const list = loadResumeItems().filter((x) => x.key !== item.key && x.pageUrl !== item.pageUrl);
  // Only store titles that are meaningfully in-progress (between 12s/2% and 94% finished)
  const keep =
    Number.isFinite(item.currentTime) &&
    item.currentTime >= 12 &&
    (item.duration <= 0 || (ratio >= 0.02 && ratio <= 0.94));
  const next = keep
    ? [{ ...item, updatedAtMs: Date.now(), sessionId: APP_SESSION_ID }, ...list].slice(0, MAX_RESUME_ITEMS)
    : list;
  try {
    localStorage.setItem(RESUME_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota
  }
  return next;
}

export function removeResumeItem(key: string): ResumeWatchItem[] {
  const next = loadResumeItems().filter((x) => x.key !== key);
  try {
    localStorage.setItem(RESUME_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}

/* ---------- Watch Later ---------- */

export function loadLocalWatchLater(): WatchLaterEntry[] {
  try {
    const raw = localStorage.getItem(WATCH_LATER_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.sort((a, b) => (b.addedAtMs || 0) - (a.addedAtMs || 0)).slice(0, 60);
  } catch {
    return [];
  }
}

export function saveLocalWatchLater(items: WatchLaterEntry[]): void {
  try {
    localStorage.setItem(WATCH_LATER_KEY, JSON.stringify(items.slice(0, 60)));
  } catch {
    // Ignore
  }
}

export async function upsertWatchLaterCloud(uid: string, entry: WatchLaterEntry): Promise<void> {
  const payload: Record<string, unknown> = {
    id: entry.id,
    ownerId: uid,
    title: entry.title.slice(0, 200),
    source: entry.source,
    kind: entry.kind,
    pageUrl: entry.pageUrl.slice(0, 1000),
    addedAt: serverTimestamp(),
  };
  if (entry.subtitle) payload.subtitle = entry.subtitle.slice(0, 120);
  if (entry.posterUrl) payload.posterUrl = entry.posterUrl.slice(0, 1000);
  await setDoc(doc(db, 'users', uid, 'watchLater', entry.id), payload);
}

export async function deleteWatchLaterCloud(uid: string, id: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'watchLater', id)).catch(() => {});
}

/* ---------- Now Watching Presence ---------- */

export async function updateNowWatchingCloud(
  uid: string,
  entry: {
    title: string;
    source: 'horizon' | 'sodium' | 'rust' | 'extractor';
    pageUrl: string;
    posterUrl?: string;
    isPlaying: boolean;
  },
): Promise<void> {
  const payload: Record<string, unknown> = {
    ownerId: uid,
    title: (entry.title || 'Watching').slice(0, 200),
    source: entry.source,
    pageUrl: (entry.pageUrl || '').slice(0, 1000),
    isPlaying: Boolean(entry.isPlaying),
    updatedAt: serverTimestamp(),
  };
  if (entry.posterUrl) payload.posterUrl = entry.posterUrl.slice(0, 1000);
  await setDoc(doc(db, 'users', uid, 'presence', 'now'), payload).catch(() => {});
}

/* ---------- Match Predictions ---------- */

export const GOAL_EVENT_TYPE_OPTIONS: Array<{ id: GoalEventTag; label: string }> = [
  { id: 'G', label: 'Goal (Open Play)' },
  { id: 'P', label: 'Penalty (P)' },
  { id: 'FK', label: 'Free-Kick (FK)' },
  { id: 'Header', label: 'Header' },
  { id: 'Volley', label: 'Volley' },
  { id: 'Brace', label: 'Brace (2 Goals)' },
  { id: 'HT', label: 'Hat-Trick (HT)' },
  { id: 'OG', label: 'Own Goal (OG)' },
];

const VALID_GOAL_TAGS = new Set<GoalEventTag>([
  'G',
  'P',
  'FK',
  'Header',
  'Volley',
  'Brace',
  'HT',
  'OG',
]);

export function sanitizeGoalScorers(raw: unknown): PredictedGoalEvent[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: PredictedGoalEvent[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const player = String(obj.player || '').trim().slice(0, 40);
    if (!player) continue;
    const rawMin = String(obj.minute || '').trim().slice(0, 12);
    const minute = rawMin && /^\d{1,3}(\+\d{1,2})?$/.test(rawMin) ? `${rawMin}'` : rawMin;
    const team: 'home' | 'away' = obj.team === 'away' ? 'away' : 'home';
    const rawTag = String(obj.tag || 'G') as GoalEventTag;
    const tag: GoalEventTag = VALID_GOAL_TAGS.has(rawTag) ? rawTag : 'G';
    const assist = typeof obj.assist === 'string' ? obj.assist.trim().slice(0, 40) : '';
    const entry: PredictedGoalEvent = { player, minute, team, tag };
    if (assist) entry.assist = assist;
    cleaned.push(entry);
    if (cleaned.length >= 10) break;
  }
  return cleaned;
}

export function formatGoalEventBadge(ev: PredictedGoalEvent): string {
  const minPart = ev.minute ? ` ${ev.minute}` : '';
  const assistPart = ev.assist ? ` · ast. ${ev.assist}` : '';
  if (ev.tag === 'HT') return `${ev.player} HT${ev.minute ? ` (${ev.minute})` : ''}${assistPart}`;
  if (ev.tag === 'Brace') return `${ev.player} x2${ev.minute ? ` (${ev.minute})` : ''}${assistPart}`;
  if (ev.tag === 'G') return `${ev.player}${minPart}${assistPart}`;
  return `${ev.player}${minPart} (${ev.tag})${assistPart}`;
}

export function loadLocalPredictions(): Record<string, MatchPredictionEntry> {
  try {
    const raw = localStorage.getItem(PREDICTIONS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, MatchPredictionEntry>;
  } catch {
    return {};
  }
}

export function saveLocalPredictions(map: Record<string, MatchPredictionEntry>): void {
  try {
    localStorage.setItem(PREDICTIONS_KEY, JSON.stringify(map));
  } catch {
    // Ignore
  }
}

export function sanitizeSquadPredictions(raw: unknown): PlayerPredictionEntry[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: PlayerPredictionEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = String(obj.id || '').trim().slice(0, 48);
    const name = String(obj.name || '').trim().slice(0, 48);
    if (!id || !name) continue;
    const team: 'home' | 'away' = obj.team === 'away' ? 'away' : 'home';
    const rawRating = Number(obj.rating);
    const rating = Number.isFinite(rawRating)
      ? Math.round(Math.max(1, Math.min(10, rawRating)) * 10) / 10
      : 7.5;
    const entry: PlayerPredictionEntry = { id, name, team, rating };
    const num = typeof obj.number === 'string' ? obj.number.trim().slice(0, 6) : '';
    const pos = typeof obj.position === 'string' ? obj.position.trim().slice(0, 12) : '';
    const rawPhoto = typeof obj.photo === 'string' ? obj.photo.trim() : '';
    if (num) entry.number = num;
    if (pos) entry.position = pos;
    if (rawPhoto && /^https:\/\//i.test(rawPhoto) && rawPhoto.length <= 300) {
      entry.photo = rawPhoto;
    }
    const rawLine = Number(obj.line);
    if (Number.isFinite(rawLine) && rawLine >= 1 && rawLine <= 6) {
      entry.line = Math.round(rawLine);
    }
    const rawLinePos = Number(obj.linePos);
    if (Number.isFinite(rawLinePos) && rawLinePos >= 0 && rawLinePos <= 20) {
      entry.linePos = Math.round(rawLinePos);
    }
    const rawFieldSide = Number(obj.fieldSide);
    if (Number.isFinite(rawFieldSide) && rawFieldSide >= 0 && rawFieldSide <= 100) {
      entry.fieldSide = Math.round(rawFieldSide * 10) / 10;
    }
    const goals = Math.max(0, Math.min(10, Math.round(Number(obj.goals) || 0)));
    const ownGoals = Math.max(0, Math.min(10, Math.round(Number(obj.ownGoals) || 0)));
    const penalties = Math.max(0, Math.min(10, Math.round(Number(obj.penalties) || 0)));
    const freekicks = Math.max(0, Math.min(10, Math.round(Number(obj.freekicks) || 0)));
    const penMissed = Math.max(0, Math.min(10, Math.round(Number(obj.penMissed) || 0)));
    const varDisallowed = Math.max(0, Math.min(10, Math.round(Number(obj.varDisallowed) || 0)));
    const assists = Math.max(0, Math.min(10, Math.round(Number(obj.assists) || 0)));
    const saves = Math.max(0, Math.min(25, Math.round(Number(obj.saves) || 0)));
    if (goals > 0) entry.goals = goals;
    if (ownGoals > 0) entry.ownGoals = ownGoals;
    if (penalties > 0) entry.penalties = penalties;
    if (freekicks > 0) entry.freekicks = freekicks;
    if (penMissed > 0) entry.penMissed = penMissed;
    if (varDisallowed > 0) entry.varDisallowed = varDisallowed;
    if (assists > 0) entry.assists = assists;
    if (saves > 0) entry.saves = saves;
    if (obj.yellow === true) entry.yellow = true;
    if (obj.secondYellow === true) entry.secondYellow = true;
    if (obj.red === true) entry.red = true;
    if (obj.subbedOff === true) entry.subbedOff = true;
    if (obj.motm === true) entry.motm = true;
    cleaned.push(entry);
    if (cleaned.length >= 32) break;
  }
  return cleaned;
}

export async function savePredictionCloud(
  profile: UserProfile,
  match: SportsMatchItem,
  homeScore: number,
  awayScore: number,
  goalScorers?: PredictedGoalEvent[],
  squadPredictions?: PlayerPredictionEntry[],
  homeFormation?: string,
  awayFormation?: string,
): Promise<MatchPredictionEntry> {
  const matchDocId = makeSafeDocId('m', match.id);
  const safeHome = Math.max(0, Math.min(30, Math.round(homeScore)));
  const safeAway = Math.max(0, Math.min(30, Math.round(awayScore)));
  const cleanScorers = sanitizeGoalScorers(goalScorers);
  const cleanSquad = sanitizeSquadPredictions(squadPredictions);
  const safeHomeForm = homeFormation?.trim().slice(0, 20) || undefined;
  const safeAwayForm = awayFormation?.trim().slice(0, 20) || undefined;
  const rawMatchId = match.id.slice(0, 64);
  const entry: MatchPredictionEntry = {
    matchId: matchDocId,
    rawMatchId,
    ownerId: profile.uid,
    ownerUsername: profile.username,
    homeTeam: match.homeTeam.slice(0, 100),
    awayTeam: match.awayTeam.slice(0, 100),
    competition: match.competition?.slice(0, 120),
    homeScore: safeHome,
    awayScore: safeAway,
    goalScorers: cleanScorers,
    squadPredictions: cleanSquad.length > 0 ? cleanSquad : undefined,
    homeFormation: safeHomeForm,
    awayFormation: safeAwayForm,
    startTime: match.startTime?.slice(0, 64),
    updatedAtMs: Date.now(),
  };
  const payload: Record<string, unknown> = {
    matchId: matchDocId,
    rawMatchId,
    ownerId: profile.uid,
    ownerUsername: profile.username,
    homeTeam: entry.homeTeam,
    awayTeam: entry.awayTeam,
    homeScore: safeHome,
    awayScore: safeAway,
    goalScorers: cleanScorers,
    updatedAt: serverTimestamp(),
  };
  if (cleanSquad.length > 0) payload.squadPredictions = cleanSquad;
  if (safeHomeForm) payload.homeFormation = safeHomeForm;
  if (safeAwayForm) payload.awayFormation = safeAwayForm;
  if (entry.competition) payload.competition = entry.competition;
  if (entry.startTime) payload.startTime = entry.startTime;
  await setDoc(doc(db, 'users', profile.uid, 'predictions', matchDocId), payload);
  return entry;
}

export async function updatePredictionResultCloud(
  uid: string,
  matchId: string,
  actualHome: number,
  actualAway: number,
  isHit: boolean,
): Promise<void> {
  const safeHome = Math.max(0, Math.min(30, Math.round(actualHome)));
  const safeAway = Math.max(0, Math.min(30, Math.round(actualAway)));
  await updateDoc(doc(db, 'users', uid, 'predictions', matchId), {
    actualHomeScore: safeHome,
    actualAwayScore: safeAway,
    isHit: Boolean(isHit),
    updatedAt: serverTimestamp(),
  });
}

export function scorePrediction(
  pred: Pick<MatchPredictionEntry, 'homeScore' | 'awayScore'>,
  actualHome: number,
  actualAway: number,
): number {
  if (pred.homeScore === actualHome && pred.awayScore === actualAway) return 3;
  const predDiff = Math.sign(pred.homeScore - pred.awayScore);
  const actualDiff = Math.sign(actualHome - actualAway);
  return predDiff === actualDiff ? 1 : 0;
}

export function countCorrectPredictions(preds: MatchPredictionEntry[]): number {
  let count = 0;
  for (const p of preds) {
    if (
      p.isHit === true ||
      (typeof p.actualHomeScore === 'number' &&
        typeof p.actualAwayScore === 'number' &&
        p.homeScore === p.actualHomeScore &&
        p.awayScore === p.actualAwayScore)
    ) {
      count += 1;
    }
  }
  return count;
}

/* ---------- Watch Streaks & Badges ---------- */

export interface ProfileBadge {
  id: string;
  label: string;
  icon: 'flame' | 'moon' | 'trophy' | 'sparkles' | 'film' | 'eye';
  hint: string;
  unlocked: boolean;
}

export function computeWatchStreakAndBadges(opts: {
  history: HistoryEntry[];
  hostedPartiesCount?: number;
  favoriteTeamsCount?: number;
  predictionsCount?: number;
  correctPredictionsCount?: number;
}): { streakDays: number; badges: ProfileBadge[] } {
  const {
    history,
    hostedPartiesCount = 0,
    favoriteTeamsCount = 0,
    predictionsCount = 0,
    correctPredictionsCount = 0,
  } = opts;
  const dayKeys = new Set<string>();
  let lateNightCount = 0;
  let sportsCount = 0;

  for (const h of history) {
    if (!h.inspectedAt) continue;
    const d = new Date(h.inspectedAt);
    dayKeys.add(`${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`);
    if (d.getHours() >= 23 || d.getHours() < 4) lateNightCount += 1;
    if (h.source === 'rust') sportsCount += 1;
  }

  let streakDays = 0;
  const cursor = new Date();
  for (let i = 0; i < 60; i++) {
    const key = `${cursor.getFullYear()}-${cursor.getMonth()}-${cursor.getDate()}`;
    if (dayKeys.has(key)) {
      streakDays += 1;
      cursor.setDate(cursor.getDate() - 1);
    } else if (i === 0) {
      // Allow streak to survive until end of today if yesterday was active
      cursor.setDate(cursor.getDate() - 1);
      continue;
    } else {
      break;
    }
  }

  const badges: ProfileBadge[] = [
    {
      id: 'psychic',
      label: 'The Psychic',
      icon: 'eye',
      hint: 'Get 1 exact score prediction right',
      unlocked: correctPredictionsCount >= 1,
    },
    {
      id: 'binge',
      label: 'Binge Legend',
      icon: 'film',
      hint: 'Watch 10+ titles',
      unlocked: history.length >= 10,
    },
    {
      id: 'night-owl',
      label: 'Night Owl',
      icon: 'moon',
      hint: 'Watch past 11 PM',
      unlocked: lateNightCount >= 1,
    },
    {
      id: 'sports-fan',
      label: 'Hat-Trick Fan',
      icon: 'trophy',
      hint: 'Follow 2+ clubs or watch live sports',
      unlocked: favoriteTeamsCount >= 2 || sportsCount >= 2 || predictionsCount >= 1,
    },
    {
      id: 'party-host',
      label: 'Party Crew',
      icon: 'sparkles',
      hint: 'Join or host a Watch Party',
      unlocked: hostedPartiesCount >= 1,
    },
    {
      id: 'streak',
      label: 'On Fire',
      icon: 'flame',
      hint: '3-day watch streak',
      unlocked: streakDays >= 3,
    },
  ];

  return { streakDays, badges };
}
