import {
  BarChart3,
  Check,
  Crown,
  Eye,
  LayoutGrid,
  List,
  Loader2,
  Lock,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  Shield,
  Sparkles,
  Target,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type {
  LineupPlayer,
  MatchLineupResponse,
  MatchPredictionEntry,
  PlayerPredictionEntry,
  PredictedGoalEvent,
  SportsMatchItem,
  SportsStandingLeague,
  SportsStandingRow,
} from '../types';
import { safeFetchJson } from '../utils/safeFetchJson';
import { formatGoalEventBadge } from '../utils/watchExtras';
import {
  AssistBootIcon,
  FootballGoalIcon,
  FreekickGoalIcon,
  KeeperGloveIcon,
  MissedPenaltyIcon,
  MotmStarIcon,
  OwnGoalIcon,
  PenaltyGoalIcon,
  RedCardIcon,
  SecondYellowIcon,
  SubOffBadgeIcon,
  VarDisallowedIcon,
  YellowCardIcon,
} from './FotMobIcons';
import { DualVerticalPitch, formatFotMobRating, PredictionPitch } from './PredictionPitch';

export interface MatchOddsInsight {
  homeWinPct: number;
  drawPct: number;
  awayWinPct: number;
  homeRow?: SportsStandingRow;
  awayRow?: SportsStandingRow;
  leagueName?: string;
  projectedHomeGoals?: number;
  projectedAwayGoals?: number;
  favoredLabel: string;
  source: 'standings' | 'circle';
}

function normalizeTeamKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(fc|cf|sc|ac|afc|bc|fk|sk|sv|rb|cd|ud|ca|club)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function findStandingRow(
  standings: SportsStandingLeague[],
  teamName: string,
): { row: SportsStandingRow; leagueName: string } | null {
  const target = normalizeTeamKey(teamName);
  if (!target) return null;

  for (const league of standings) {
    for (const row of league.rows) {
      const candidate = normalizeTeamKey(row.team);
      if (!candidate) continue;
      if (candidate === target) {
        return { row, leagueName: league.name };
      }
    }
  }
  for (const league of standings) {
    for (const row of league.rows) {
      const candidate = normalizeTeamKey(row.team);
      if (!candidate || candidate.length < 4 || target.length < 4) continue;
      if (candidate.includes(target) || target.includes(candidate)) {
        return { row, leagueName: league.name };
      }
    }
  }
  return null;
}

export function computeMatchInsight(
  match: SportsMatchItem,
  standings: SportsStandingLeague[] = [],
  allCalls: MatchPredictionEntry[] = [],
): MatchOddsInsight | null {
  const homeHit = findStandingRow(standings, match.homeTeam);
  const awayHit = findStandingRow(standings, match.awayTeam);

  if (homeHit && awayHit && homeHit.row.played > 0 && awayHit.row.played > 0) {
    const h = homeHit.row;
    const a = awayHit.row;
    const hPpg = h.points / Math.max(1, h.played);
    const aPpg = a.points / Math.max(1, a.played);
    const hGdPg = (h.goalDiff ?? 0) / Math.max(1, h.played);
    const aGdPg = (a.goalDiff ?? 0) / Math.max(1, a.played);

    const hPower = Math.max(0.35, hPpg + 0.22 * hGdPg + 0.22);
    const aPower = Math.max(0.35, aPpg + 0.22 * aGdPg);
    const gap = Math.abs(hPower - aPower);

    const drawPct = Math.round(Math.max(16, Math.min(31, 30 - gap * 8)));
    const remaining = 100 - drawPct;
    const hShare = hPower / (hPower + aPower);
    let homeWinPct = Math.round(remaining * hShare);
    homeWinPct = Math.max(8, Math.min(82, homeWinPct));
    const awayWinPct = Math.max(5, 100 - drawPct - homeWinPct);

    const projH = Math.max(0, Math.min(4, Math.round((1.25 + (hPower - aPower) * 0.55) * 10) / 10));
    const projA = Math.max(0, Math.min(4, Math.round((1.05 + (aPower - hPower) * 0.55) * 10) / 10));

    let favoredLabel = 'Tight matchup';
    if (homeWinPct - awayWinPct >= 10) favoredLabel = `${match.homeTeam} favored`;
    else if (awayWinPct - homeWinPct >= 10) favoredLabel = `${match.awayTeam} favored`;

    return {
      homeWinPct,
      drawPct,
      awayWinPct,
      homeRow: h,
      awayRow: a,
      leagueName: homeHit.leagueName,
      projectedHomeGoals: projH,
      projectedAwayGoals: projA,
      favoredLabel,
      source: 'standings',
    };
  }

  if (allCalls.length > 0) {
    let hw = 0;
    let d = 0;
    let aw = 0;
    for (const c of allCalls) {
      if (c.homeScore > c.awayScore) hw += 1;
      else if (c.homeScore === c.awayScore) d += 1;
      else aw += 1;
    }
    const n = allCalls.length;
    const homeWinPct = Math.round((hw / n) * 100);
    const drawPct = Math.round((d / n) * 100);
    const awayWinPct = Math.max(0, 100 - homeWinPct - drawPct);
    let favoredLabel = 'Split circle';
    if (homeWinPct > awayWinPct && homeWinPct > drawPct) favoredLabel = `${match.homeTeam} backed`;
    else if (awayWinPct > homeWinPct && awayWinPct > drawPct) favoredLabel = `${match.awayTeam} backed`;
    else if (drawPct > homeWinPct && drawPct > awayWinPct) favoredLabel = 'Draw backed';

    return {
      homeWinPct,
      drawPct,
      awayWinPct,
      favoredLabel,
      source: 'circle',
    };
  }

  return null;
}

export function getRatingTone(rating: number): string {
  if (rating >= 9.0) return 'bg-[#3399ff] text-black';
  if (rating >= 8.0) return 'bg-[#00c471] text-black';
  if (rating >= 7.0) return 'bg-[#1bc47d] text-black';
  if (rating >= 6.0) return 'bg-[#f59e0b] text-black';
  return 'bg-[#ea5455] text-white';
}

const SCORE_PRESETS: Array<[number, number, string]> = [
  [0, 0, '0–0'],
  [1, 0, '1–0'],
  [2, 0, '2–0'],
  [2, 1, '2–1'],
  [1, 1, '1–1'],
  [2, 2, '2–2'],
  [3, 1, '3–1'],
  [3, 2, '3–2'],
  [4, 2, '4–2'],
  [0, 1, '0–1'],
  [1, 2, '1–2'],
  [5, 0, '5–0'],
];

const QUICK_RATINGS = [5.0, 6.0, 6.5, 7.0, 7.5, 8.0, 8.5, 9.0, 9.5, 9.9, 10.0];
const DEFAULT_RATING = 7.5;
const MAX_SCORE = 30;
const MAX_PLAYER_STAT = 10;
const MAX_SAVES = 25;

function buildDefaultSquadFromLineup(
  lineup: MatchLineupResponse,
  existing?: PlayerPredictionEntry[],
): PlayerPredictionEntry[] {
  const existingMap = new Map<string, PlayerPredictionEntry>();
  if (existing) {
    for (const p of existing) existingMap.set(`${p.team}_${p.id}`, p);
  }
  const result: PlayerPredictionEntry[] = [];
  const pushPlayers = (team: 'home' | 'away', list: MatchLineupResponse['home']['starting']) => {
    for (const pl of list) {
      const prev = existingMap.get(`${team}_${pl.id}`);
      const meta = {
        name: pl.name,
        ...(pl.number ? { number: pl.number } : {}),
        ...(pl.position ? { position: pl.position } : {}),
        ...(pl.photo ? { photo: pl.photo } : {}),
        ...(pl.line !== undefined ? { line: pl.line } : {}),
        ...(pl.linePos !== undefined ? { linePos: pl.linePos } : {}),
        ...(pl.fieldSide !== undefined ? { fieldSide: pl.fieldSide } : {}),
      };
      result.push(
        prev
          ? { ...prev, ...meta, team }
          : {
              id: pl.id,
              team,
              ...meta,
              rating: DEFAULT_RATING,
            },
      );
    }
  };
  pushPlayers('home', lineup.home.starting);
  pushPlayers('away', lineup.away.starting);
  return result.slice(0, 32);
}

function isPlayerModified(p: PlayerPredictionEntry): boolean {
  return Boolean(
    p.rating !== DEFAULT_RATING ||
      (p.goals || 0) > 0 ||
      (p.freekicks || 0) > 0 ||
      (p.ownGoals || 0) > 0 ||
      (p.penalties || 0) > 0 ||
      (p.penMissed || 0) > 0 ||
      (p.varDisallowed || 0) > 0 ||
      (p.assists || 0) > 0 ||
      (p.saves || 0) > 0 ||
      p.yellow ||
      p.secondYellow ||
      p.red ||
      p.subbedOff ||
      p.motm,
  );
}

interface StatStepperProps {
  label: string;
  badge: ReactNode;
  value: number;
  max: number;
  accentClass: string;
  onChange: (next: number) => void;
}

function StatStepper({ label, badge, value, max, accentClass, onChange }: StatStepperProps) {
  const active = value > 0;
  return (
    <div
      className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 ${
        active ? accentClass : 'border-white/10 bg-black/45 text-white/80'
      }`}
    >
      <div className="flex min-w-0 items-center gap-2">
        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center">{badge}</span>
        <span className="truncate text-[11px] font-bold">{label}</span>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={() => onChange(Math.max(0, value - 1))}
          disabled={value <= 0}
          aria-label={`Remove ${label}`}
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/15 bg-black/50 text-white transition hover:border-white disabled:opacity-30"
        >
          <Minus className="h-3 w-3" />
        </button>
        <span className="min-w-[22px] text-center font-mono text-xs font-extrabold tabular-nums">
          {value}
        </span>
        <button
          type="button"
          onClick={() => onChange(Math.min(max, value + 1))}
          disabled={value >= max}
          aria-label={`Add ${label}`}
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/15 bg-black/50 text-white transition hover:border-white disabled:opacity-30"
        >
          <Plus className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}

function BenchStrip({
  label,
  players,
}: {
  label: string;
  players: LineupPlayer[];
}) {
  if (players.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <h4 className="text-[11px] font-bold tracking-wider text-white/55 uppercase">
        {label} ({players.length})
      </h4>
      <div className="sv-scroll-x flex gap-2 pb-1">
        {players.map((bp) => (
          <div
            key={bp.id}
            className="flex w-[148px] shrink-0 items-center gap-2 rounded-xl border border-white/10 bg-[#12151C] px-2.5 py-2"
          >
            <span className="relative flex aspect-square h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-zinc-800 font-mono text-[10px] font-bold text-white/80">
              {bp.photo ? (
                <img
                  src={bp.photo}
                  alt={bp.name}
                  referrerPolicy="no-referrer"
                  loading="lazy"
                  decoding="async"
                  className="absolute inset-0 block h-full min-h-full w-full min-w-full rounded-full object-cover object-top"
                />
              ) : (
                bp.number || '·'
              )}
            </span>
            <div className="min-w-0">
              <div className="truncate text-[11px] font-semibold text-white/90">{bp.name}</div>
              <div className="truncate font-mono text-[9.5px] text-white/45">
                {bp.number ? `#${bp.number}` : ''}
                {bp.number && bp.position ? ' · ' : ''}
                {bp.position || 'Sub'}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

interface MatchPredictionModalProps {
  match: SportsMatchItem | null;
  initialTab?: 'circle' | 'edit';
  standings?: SportsStandingLeague[];
  savedPrediction?: MatchPredictionEntry;
  friendPredictions: MatchPredictionEntry[];
  canPredict: boolean;
  onSavePrediction?: (
    match: SportsMatchItem,
    homeScore: number,
    awayScore: number,
    goalScorers?: PredictedGoalEvent[],
    squadPredictions?: PlayerPredictionEntry[],
    homeFormation?: string,
    awayFormation?: string,
  ) => void | Promise<{ ok: boolean; error?: string } | void>;
  onClose: () => void;
}

export function MatchPredictionModal({
  match,
  initialTab = 'circle',
  standings = [],
  savedPrediction,
  friendPredictions,
  canPredict,
  onSavePrediction,
  onClose,
}: MatchPredictionModalProps) {
  const [tab, setTab] = useState<'circle' | 'edit' | 'squad'>(initialTab);
  const [homeScore, setHomeScore] = useState(savedPrediction?.homeScore ?? 1);
  const [awayScore, setAwayScore] = useState(savedPrediction?.awayScore ?? 1);
  const [squadTeamFilter, setSquadTeamFilter] = useState<'both' | 'home' | 'away'>('both');
  const [squadViewMode, setSquadViewMode] = useState<'pitch' | 'list'>('pitch');
  const [expandedPlayerKey, setExpandedPlayerKey] = useState<string | null>(null);
  const [squadPicks, setSquadPicks] = useState<PlayerPredictionEntry[]>(
    savedPrediction?.squadPredictions ? [...savedPrediction.squadPredictions] : [],
  );

  // On-demand lineup fetching state
  const [lineup, setLineup] = useState<MatchLineupResponse | null>(null);
  const [lineupLoading, setLineupLoading] = useState(false);

  // Viewing someone else's (or your own) full predicted squad & ratings
  const [viewingPred, setViewingPred] = useState<(MatchPredictionEntry & { isMine?: boolean }) | null>(null);
  const [viewingTeamFilter, setViewingTeamFilter] = useState<'both' | 'home' | 'away'>('both');
  const [viewingViewMode, setViewingViewMode] = useState<'pitch' | 'list'>('pitch');

  const [saving, setSaving] = useState(false);
  const [benchOpen, setBenchOpen] = useState(false);
  const [saveNotice, setSaveNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const lastOpenedKeyRef = useRef<string | null>(null);
  const lineupSeqRef = useRef(0);

  const loadLineupForMatch = useCallback(
    async (matchObj: SportsMatchItem, force = false) => {
      if (!/^\d{4,12}$/.test(matchObj.id)) {
        setLineup(null);
        setLineupLoading(false);
        return;
      }
      const reqId = ++lineupSeqRef.current;
      setLineupLoading(true);
      try {
        const qs = `gameId=${encodeURIComponent(matchObj.id)}${force ? '&refresh=1' : ''}`;
        const data = await safeFetchJson<MatchLineupResponse>(
          `/api/rust-lineup?${qs}`,
          undefined,
          'Could not check lineup.',
        );
        if (lineupSeqRef.current !== reqId) return;
        setLineup(data);
        if (data.announced) {
          setSquadPicks((prev) => buildDefaultSquadFromLineup(data, prev));
        }
      } catch {
        if (lineupSeqRef.current !== reqId) return;
        setLineup(null);
      } finally {
        if (lineupSeqRef.current === reqId) setLineupLoading(false);
      }
    },
    [],
  );

  // Lock background page scroll while fullscreen prediction studio is open
  useEffect(() => {
    if (!match) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [match]);

  useEffect(() => {
    if (!match) {
      lastOpenedKeyRef.current = null;
      return;
    }
    const openKey = `${match.id}:${initialTab}`;
    if (lastOpenedKeyRef.current === openKey) return;
    lastOpenedKeyRef.current = openKey;
    setTab(initialTab);
    setHomeScore(savedPrediction?.homeScore ?? 1);
    setAwayScore(savedPrediction?.awayScore ?? 1);
    setSquadPicks(savedPrediction?.squadPredictions ? [...savedPrediction.squadPredictions] : []);
    setSquadTeamFilter('both');
    setExpandedPlayerKey(null);
    setViewingPred(null);
    setViewingTeamFilter('both');
    setBenchOpen(false);
    setSaving(false);
    setSaveNotice(null);
    setLineup(null);
    void loadLineupForMatch(match, false);
  }, [match, initialTab, savedPrediction, loadLineupForMatch]);

  useEffect(() => {
    if (!match) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (expandedPlayerKey) setExpandedPlayerKey(null);
        else if (viewingPred) setViewingPred(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [match, viewingPred, expandedPlayerKey, onClose]);

  const combinedCalls = useMemo(() => {
    const list: Array<MatchPredictionEntry & { isMine?: boolean }> = [];
    if (savedPrediction) list.push({ ...savedPrediction, isMine: true });
    for (const fp of friendPredictions) {
      if (savedPrediction && fp.ownerId === savedPrediction.ownerId) continue;
      list.push({ ...fp, isMine: false });
    }
    list.sort((a, b) => {
      const aHit = a.isHit ? 1 : 0;
      const bHit = b.isHit ? 1 : 0;
      if (aHit !== bHit) return bHit - aHit;
      if (a.isMine && !b.isMine) return -1;
      if (!a.isMine && b.isMine) return 1;
      return (b.updatedAtMs || 0) - (a.updatedAtMs || 0);
    });
    return list;
  }, [savedPrediction, friendPredictions]);

  const insight = useMemo(
    () => (match ? computeMatchInsight(match, standings, combinedCalls) : null),
    [match, standings, combinedCalls],
  );

  const homeSquad = useMemo(
    () => squadPicks.filter((p) => p.team === 'home'),
    [squadPicks],
  );
  const awaySquad = useMemo(
    () => squadPicks.filter((p) => p.team === 'away'),
    [squadPicks],
  );

  const goalTotalsFromSquad = useMemo(() => {
    let h = 0;
    let a = 0;
    for (const p of squadPicks) {
      const g = (p.goals || 0) + (p.freekicks || 0) + (p.penalties || 0);
      const og = p.ownGoals || 0;
      if (p.team === 'home') {
        h += g;
        a += og;
      } else {
        a += g;
        h += og;
      }
    }
    return { home: h, away: a, total: h + a };
  }, [squadPicks]);

  const modifiedCount = useMemo(
    () => squadPicks.filter(isPlayerModified).length,
    [squadPicks],
  );

  const eventSummary = useMemo(() => {
    const out: Array<{
      key: string;
      player: PlayerPredictionEntry;
      icon: ReactNode;
      text: string;
      tone: string;
    }> = [];
    for (const p of squadPicks) {
      const pKey = `${p.team}_${p.id}`;
      const short = p.name.split(/\s+/).slice(-1)[0] || p.name;
      if ((p.goals || 0) > 0) {
        out.push({
          key: `${pKey}_g`,
          player: p,
          icon: <FootballGoalIcon className="h-3.5 w-3.5 shrink-0" />,
          text: `${short}${(p.goals || 0) > 1 ? ` ×${p.goals}` : ''}`,
          tone: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200',
        });
      }
      if ((p.freekicks || 0) > 0) {
        out.push({
          key: `${pKey}_fk`,
          player: p,
          icon: <FreekickGoalIcon className="h-3.5 w-3.5 shrink-0" />,
          text: `${short}${(p.freekicks || 0) > 1 ? ` ×${p.freekicks}` : ''}`,
          tone: 'border-teal-400/40 bg-teal-500/15 text-teal-200',
        });
      }
      if ((p.penalties || 0) > 0) {
        out.push({
          key: `${pKey}_p`,
          player: p,
          icon: <PenaltyGoalIcon className="h-3.5 w-3.5 shrink-0" />,
          text: `${short}${(p.penalties || 0) > 1 ? ` ×${p.penalties}` : ''}`,
          tone: 'border-sky-400/40 bg-sky-500/15 text-sky-200',
        });
      }
      if ((p.ownGoals || 0) > 0) {
        out.push({
          key: `${pKey}_og`,
          player: p,
          icon: <OwnGoalIcon className="h-3.5 w-3.5 shrink-0" />,
          text: `${short}${(p.ownGoals || 0) > 1 ? ` ×${p.ownGoals}` : ''}`,
          tone: 'border-rose-400/40 bg-rose-500/15 text-rose-200',
        });
      }
      if ((p.penMissed || 0) > 0) {
        out.push({
          key: `${pKey}_px`,
          player: p,
          icon: <MissedPenaltyIcon className="h-3.5 w-3.5 shrink-0" />,
          text: `${short}${(p.penMissed || 0) > 1 ? ` ×${p.penMissed}` : ''}`,
          tone: 'border-orange-400/40 bg-orange-500/15 text-orange-200',
        });
      }
      if ((p.varDisallowed || 0) > 0) {
        out.push({
          key: `${pKey}_var`,
          player: p,
          icon: <VarDisallowedIcon className="h-3.5 w-3.5 shrink-0" />,
          text: `${short}${(p.varDisallowed || 0) > 1 ? ` ×${p.varDisallowed}` : ''}`,
          tone: 'border-red-400/40 bg-red-500/15 text-red-200',
        });
      }
      if ((p.assists || 0) > 0) {
        out.push({
          key: `${pKey}_a`,
          player: p,
          icon: <AssistBootIcon className="h-3.5 w-3.5 shrink-0" />,
          text: `${short}${(p.assists || 0) > 1 ? ` ×${p.assists}` : ''}`,
          tone: 'border-purple-400/40 bg-purple-500/15 text-purple-200',
        });
      }
      if ((p.saves || 0) > 0) {
        out.push({
          key: `${pKey}_sv`,
          player: p,
          icon: <KeeperGloveIcon className="h-3.5 w-3.5 shrink-0" />,
          text: `${short} (${p.saves})`,
          tone: 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200',
        });
      }
      if (p.yellow && !p.secondYellow) {
        out.push({
          key: `${pKey}_y`,
          player: p,
          icon: <YellowCardIcon className="h-3.5 w-3.5 shrink-0" />,
          text: short,
          tone: 'border-yellow-400/40 bg-yellow-400/15 text-yellow-200',
        });
      }
      if (p.secondYellow) {
        out.push({
          key: `${pKey}_yr`,
          player: p,
          icon: <SecondYellowIcon className="h-3.5 w-5 shrink-0" />,
          text: short,
          tone: 'border-red-400/40 bg-red-500/15 text-red-200',
        });
      }
      if (p.red && !p.secondYellow) {
        out.push({
          key: `${pKey}_r`,
          player: p,
          icon: <RedCardIcon className="h-3.5 w-3.5 shrink-0" />,
          text: short,
          tone: 'border-red-400/40 bg-red-500/15 text-red-200',
        });
      }
      if (p.subbedOff) {
        out.push({
          key: `${pKey}_sub`,
          player: p,
          icon: <SubOffBadgeIcon className="h-3.5 w-3.5 shrink-0" />,
          text: short,
          tone: 'border-white/20 bg-white/10 text-white/80',
        });
      }
      if (p.motm) {
        out.push({
          key: `${pKey}_motm`,
          player: p,
          icon: <MotmStarIcon className="h-3 w-3 shrink-0 text-amber-300" />,
          text: `MOTM ${short}`,
          tone: 'border-amber-400/60 bg-amber-400/20 text-amber-200',
        });
      }
    }
    return out;
  }, [squadPicks]);

  const updatePlayer = useCallback(
    (
      team: 'home' | 'away',
      playerId: string,
      updater: (prev: PlayerPredictionEntry) => PlayerPredictionEntry,
    ) => {
      setSquadPicks((prev) =>
        prev.map((p) => {
          if (p.team === team && p.id === playerId) return updater(p);
          return p;
        }),
      );
    },
    [],
  );

  const resetPlayer = useCallback((team: 'home' | 'away', playerId: string) => {
    setSquadPicks((prev) =>
      prev.map((p) => {
        if (p.team !== team || p.id !== playerId) return p;
        return {
          id: p.id,
          name: p.name,
          team: p.team,
          ...(p.number ? { number: p.number } : {}),
          ...(p.position ? { position: p.position } : {}),
          ...(p.photo ? { photo: p.photo } : {}),
          ...(p.line !== undefined ? { line: p.line } : {}),
          ...(p.linePos !== undefined ? { linePos: p.linePos } : {}),
          ...(p.fieldSide !== undefined ? { fieldSide: p.fieldSide } : {}),
          rating: DEFAULT_RATING,
        };
      }),
    );
  }, []);

  const toggleMotm = useCallback((team: 'home' | 'away', playerId: string) => {
    setSquadPicks((prev) =>
      prev.map((p) => {
        const isTarget = p.team === team && p.id === playerId;
        if (isTarget) return { ...p, motm: !p.motm };
        return p.motm ? { ...p, motm: false } : p;
      }),
    );
  }, []);

  const handleSelectPitchPlayer = useCallback((player: PlayerPredictionEntry) => {
    const key = `${player.team}_${player.id}`;
    setExpandedPlayerKey((prev) => (prev === key ? null : key));
  }, []);

  if (!match) return null;

  const isUpcoming = match.status === 'upcoming';
  const isFinished = match.status === 'finished';
  const hasActualScore =
    typeof match.homeScore === 'number' && typeof match.awayScore === 'number';
  const lineupAnnounced = Boolean(lineup?.announced);

  const buildGoalScorersFromSquad = (): PredictedGoalEvent[] => {
    const out: PredictedGoalEvent[] = [];
    const assistPool: Record<'home' | 'away', string[]> = { home: [], away: [] };
    for (const p of squadPicks) {
      const a = p.assists || 0;
      for (let i = 0; i < a; i++) assistPool[p.team].push(p.name);
    }
    const takeAssist = (team: 'home' | 'away', scorerName: string): string | undefined => {
      const idx = assistPool[team].findIndex((n) => n !== scorerName);
      if (idx >= 0) return assistPool[team].splice(idx, 1)[0];
      return undefined;
    };

    for (const p of squadPicks) {
      const g = p.goals || 0;
      const fk = p.freekicks || 0;
      const pen = p.penalties || 0;
      const og = p.ownGoals || 0;
      if (g > 0) {
        const assist = takeAssist(p.team, p.name);
        out.push({
          player: p.name,
          minute: '',
          team: p.team,
          tag: g >= 3 ? 'HT' : g === 2 ? 'Brace' : 'G',
          ...(assist ? { assist } : {}),
        });
      }
      if (fk > 0) {
        out.push({
          player: p.name,
          minute: '',
          team: p.team,
          tag: 'FK',
        });
      }
      if (pen > 0) {
        out.push({
          player: p.name,
          minute: '',
          team: p.team,
          tag: 'P',
        });
      }
      if (og > 0) {
        out.push({
          player: p.name,
          minute: '',
          team: p.team,
          tag: 'OG',
        });
      }
      if (out.length >= 10) break;
    }
    return out.slice(0, 10);
  };

  const handleSave = async () => {
    if (!onSavePrediction || !isUpcoming || saving) return;
    setSaving(true);
    setSaveNotice(null);
    try {
      const squadToSave =
        squadPicks.length > 0 ? squadPicks : savedPrediction?.squadPredictions || [];
      const derivedScorers = lineupAnnounced
        ? buildGoalScorersFromSquad()
        : savedPrediction?.goalScorers || [];
      const result = await onSavePrediction(
        match,
        homeScore,
        awayScore,
        derivedScorers,
        squadToSave.length > 0 ? squadToSave : undefined,
        lineup?.home.formation || savedPrediction?.homeFormation,
        lineup?.away.formation || savedPrediction?.awayFormation,
      );
      if (result && !result.ok) {
        setSaveNotice({
          type: 'err',
          text: result.error || 'Saved locally, but could not sync to friends right now.',
        });
      } else {
        setSaveNotice({
          type: 'ok',
          text:
            squadToSave.length > 0
              ? 'Score, squad & player ratings locked in!'
              : 'Score prediction locked in!',
        });
      }
      setTab('circle');
    } catch {
      setSaveNotice({
        type: 'err',
        text: 'Saved locally, but could not sync to friends right now.',
      });
      setTab('circle');
    } finally {
      setSaving(false);
    }
  };

  const activeListSquad =
    squadTeamFilter === 'home'
      ? homeSquad
      : squadTeamFilter === 'away'
        ? awaySquad
        : squadPicks;

  const selectedPlayer = expandedPlayerKey
    ? squadPicks.find((p) => `${p.team}_${p.id}` === expandedPlayerKey) || null
    : null;

  const renderSquadPlayerBadges = (p: PlayerPredictionEntry) => (
    <div className="flex flex-wrap items-center justify-end gap-1">
      {p.motm && (
        <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-400 px-1.5 py-0.5 text-[9px] font-black text-black">
          <MotmStarIcon className="h-2.5 w-2.5" />
          MOTM
        </span>
      )}
      {(p.goals || 0) > 0 && (
        <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
          <FootballGoalIcon className="h-3.5 w-3.5" />
          {p.goals! > 1 ? p.goals : ''}
        </span>
      )}
      {(p.freekicks || 0) > 0 && (
        <span className="inline-flex items-center gap-0.5 rounded-full bg-teal-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-teal-300">
          <FreekickGoalIcon className="h-3.5 w-3.5" />
          {p.freekicks! > 1 ? p.freekicks : ''}
        </span>
      )}
      {(p.ownGoals || 0) > 0 && (
        <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-rose-300">
          <OwnGoalIcon className="h-3.5 w-3.5" />
          {p.ownGoals! > 1 ? p.ownGoals : ''}
        </span>
      )}
      {(p.penalties || 0) > 0 && (
        <span className="inline-flex items-center gap-0.5 rounded-full bg-sky-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-sky-300">
          <PenaltyGoalIcon className="h-3.5 w-3.5" />
          {p.penalties! > 1 ? p.penalties : ''}
        </span>
      )}
      {(p.penMissed || 0) > 0 && (
        <span className="inline-flex items-center gap-0.5 rounded-full bg-orange-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-orange-300">
          <MissedPenaltyIcon className="h-3.5 w-3.5" />
          {p.penMissed! > 1 ? p.penMissed : ''}
        </span>
      )}
      {(p.varDisallowed || 0) > 0 && (
        <span className="inline-flex items-center gap-0.5 rounded-full bg-red-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-red-300">
          <VarDisallowedIcon className="h-3.5 w-3.5" />
          {p.varDisallowed! > 1 ? p.varDisallowed : ''}
        </span>
      )}
      {(p.assists || 0) > 0 && (
        <span className="inline-flex items-center gap-0.5 rounded-full bg-purple-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-purple-300">
          <AssistBootIcon className="h-3.5 w-3.5" />
          {p.assists}
        </span>
      )}
      {(p.saves || 0) > 0 && (
        <span className="inline-flex items-center gap-0.5 rounded-full bg-cyan-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-cyan-300">
          <KeeperGloveIcon className="h-3.5 w-3.5" />
          {p.saves}
        </span>
      )}
      {p.yellow && !p.secondYellow && (
        <YellowCardIcon className="h-3.5 w-3.5" />
      )}
      {p.secondYellow && (
        <SecondYellowIcon className="h-3.5 w-5" />
      )}
      {p.red && !p.secondYellow && (
        <RedCardIcon className="h-3.5 w-3.5" />
      )}
      {p.subbedOff && (
        <SubOffBadgeIcon className="h-3.5 w-3.5" />
      )}
      <span
        className={`inline-flex min-w-[38px] items-center justify-center gap-0.5 rounded-full px-1.5 py-0.5 text-center font-mono text-[11px] font-extrabold tabular-nums ${getRatingTone(
          p.rating,
        )}`}
      >
        {formatFotMobRating(p.rating)}
        {(p.motm || p.rating >= 9.0) && <MotmStarIcon className="h-2.5 w-2.5" />}
      </span>
    </div>
  );

  const renderPlayerEditor = (p: PlayerPredictionEntry, onDone?: () => void) => (
    <div className="space-y-3 rounded-2xl border border-white/20 bg-[#14171F] p-3.5">
      {/* Player Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="relative flex aspect-square h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-zinc-800 font-mono text-xs font-bold text-white ring-1 ring-white/20">
            {p.photo ? (
              <img
                src={p.photo}
                alt={p.name}
                referrerPolicy="no-referrer"
                decoding="async"
                className="absolute inset-0 block h-full min-h-full w-full min-w-full rounded-full object-cover object-top"
              />
            ) : (
              p.number || '·'
            )}
          </span>
          <div className="min-w-0">
            <div className="truncate text-sm font-bold text-white">{p.name}</div>
            <div className="truncate font-mono text-[10px] text-white/55">
              {p.team === 'home' ? match.homeTeam : match.awayTeam}
              {p.number ? ` · #${p.number}` : ''}
              {p.position ? ` · ${p.position}` : ''}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => resetPlayer(p.team, p.id)}
            title="Reset player to 7.5 and clear events"
            className="inline-flex h-8 items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2.5 text-[10px] font-semibold text-white/75 hover:border-rose-400 hover:text-rose-200"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Reset</span>
          </button>
          {onDone && (
            <button
              type="button"
              onClick={onDone}
              aria-label="Done editing player"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white/80 hover:border-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Rating Controls + Quick Chips */}
      <div className="space-y-2 rounded-xl border border-white/10 bg-black/45 p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-white/75">Match Rating</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() =>
                updatePlayer(p.team, p.id, (prev) => ({
                  ...prev,
                  rating: Math.max(1, Math.round((prev.rating - 0.5) * 10) / 10),
                }))
              }
              className="inline-flex h-7 items-center rounded-lg border border-white/15 bg-white/5 px-2 font-mono text-[10px] font-bold text-white/80 hover:border-white"
            >
              −0.5
            </button>
            <button
              type="button"
              onClick={() =>
                updatePlayer(p.team, p.id, (prev) => ({
                  ...prev,
                  rating: Math.max(1, Math.round((prev.rating - 0.1) * 10) / 10),
                }))
              }
              aria-label="Decrease rating by 0.1"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-white hover:border-white"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span
              className={`inline-flex min-w-[50px] items-center justify-center gap-0.5 rounded-full px-2.5 py-1 text-center font-mono text-sm font-extrabold tabular-nums ${getRatingTone(
                p.rating,
              )}`}
            >
              {formatFotMobRating(p.rating)}
              {(p.motm || p.rating >= 9.0) && <MotmStarIcon className="h-3 w-3" />}
            </span>
            <button
              type="button"
              onClick={() =>
                updatePlayer(p.team, p.id, (prev) => ({
                  ...prev,
                  rating: Math.min(10, Math.round((prev.rating + 0.1) * 10) / 10),
                }))
              }
              aria-label="Increase rating by 0.1"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-white hover:border-white"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                updatePlayer(p.team, p.id, (prev) => ({
                  ...prev,
                  rating: Math.min(10, Math.round((prev.rating + 0.5) * 10) / 10),
                }))
              }
              className="inline-flex h-7 items-center rounded-lg border border-white/15 bg-white/5 px-2 font-mono text-[10px] font-bold text-white/80 hover:border-white"
            >
              +0.5
            </button>
          </div>
        </div>
        <div className="sv-scroll-x flex items-center gap-1">
          {QUICK_RATINGS.map((val) => {
            const active = Math.abs(p.rating - val) < 0.05;
            return (
              <button
                key={val}
                type="button"
                onClick={() =>
                  updatePlayer(p.team, p.id, (prev) => ({ ...prev, rating: val }))
                }
                className={`shrink-0 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold transition ${
                  active
                    ? getRatingTone(val)
                    : 'bg-white/8 text-white/65 hover:bg-white/15 hover:text-white'
                }`}
              >
                {formatFotMobRating(val)}
              </button>
            );
          })}
        </div>
      </div>

      {/* Explicit Add / Remove Steppers for Every FotMob Match Event */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <StatStepper
          label="Goals"
          badge={<FootballGoalIcon className="h-4.5 w-4.5" />}
          value={p.goals || 0}
          max={MAX_PLAYER_STAT}
          accentClass="border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
          onChange={(next) =>
            updatePlayer(p.team, p.id, (prev) => ({ ...prev, goals: next }))
          }
        />
        <StatStepper
          label="Freekick"
          badge={<FreekickGoalIcon className="h-4.5 w-4.5" />}
          value={p.freekicks || 0}
          max={MAX_PLAYER_STAT}
          accentClass="border-teal-400/50 bg-teal-500/15 text-teal-200"
          onChange={(next) =>
            updatePlayer(p.team, p.id, (prev) => ({ ...prev, freekicks: next }))
          }
        />
        <StatStepper
          label="Penalty"
          badge={<PenaltyGoalIcon className="h-4.5 w-4.5" />}
          value={p.penalties || 0}
          max={MAX_PLAYER_STAT}
          accentClass="border-sky-400/50 bg-sky-500/15 text-sky-200"
          onChange={(next) =>
            updatePlayer(p.team, p.id, (prev) => ({ ...prev, penalties: next }))
          }
        />
        <StatStepper
          label="Assists"
          badge={<AssistBootIcon className="h-4.5 w-4.5" />}
          value={p.assists || 0}
          max={MAX_PLAYER_STAT}
          accentClass="border-purple-400/50 bg-purple-500/15 text-purple-200"
          onChange={(next) =>
            updatePlayer(p.team, p.id, (prev) => ({ ...prev, assists: next }))
          }
        />
        <StatStepper
          label="VAR Denied"
          badge={<VarDisallowedIcon className="h-4.5 w-4.5" />}
          value={p.varDisallowed || 0}
          max={MAX_PLAYER_STAT}
          accentClass="border-red-400/50 bg-red-500/15 text-red-200"
          onChange={(next) =>
            updatePlayer(p.team, p.id, (prev) => ({ ...prev, varDisallowed: next }))
          }
        />
        <StatStepper
          label="Pen. Missed"
          badge={<MissedPenaltyIcon className="h-4.5 w-4.5" />}
          value={p.penMissed || 0}
          max={MAX_PLAYER_STAT}
          accentClass="border-orange-400/50 bg-orange-500/15 text-orange-200"
          onChange={(next) =>
            updatePlayer(p.team, p.id, (prev) => ({ ...prev, penMissed: next }))
          }
        />
        <StatStepper
          label="Own Goal"
          badge={<OwnGoalIcon className="h-4.5 w-4.5" />}
          value={p.ownGoals || 0}
          max={MAX_PLAYER_STAT}
          accentClass="border-rose-400/50 bg-rose-500/15 text-rose-200"
          onChange={(next) =>
            updatePlayer(p.team, p.id, (prev) => ({ ...prev, ownGoals: next }))
          }
        />
        <StatStepper
          label="GK Saves"
          badge={<KeeperGloveIcon className="h-4.5 w-4.5" />}
          value={p.saves || 0}
          max={MAX_SAVES}
          accentClass="border-cyan-400/50 bg-cyan-500/15 text-cyan-200"
          onChange={(next) =>
            updatePlayer(p.team, p.id, (prev) => ({ ...prev, saves: next }))
          }
        />
      </div>

      {/* Discipline, Sub & MOTM Toggles */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() =>
            updatePlayer(p.team, p.id, (prev) => ({
              ...prev,
              yellow: !prev.yellow,
              ...(prev.yellow ? { secondYellow: false } : {}),
            }))
          }
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold transition ${
            p.yellow && !p.secondYellow
              ? 'border-yellow-400 bg-yellow-400/20 text-yellow-200'
              : 'border-white/15 bg-white/5 text-white/75'
          }`}
        >
          <YellowCardIcon className="h-3.5 w-3.5" />
          <span>Yellow</span>
        </button>
        <button
          type="button"
          onClick={() =>
            updatePlayer(p.team, p.id, (prev) => ({
              ...prev,
              secondYellow: !prev.secondYellow,
              ...(!prev.secondYellow ? { yellow: true, red: true } : {}),
            }))
          }
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold transition ${
            p.secondYellow
              ? 'border-red-400 bg-red-500/20 text-red-200'
              : 'border-white/15 bg-white/5 text-white/75'
          }`}
        >
          <SecondYellowIcon className="h-3.5 w-5" />
          <span>2nd Yellow</span>
        </button>
        <button
          type="button"
          onClick={() =>
            updatePlayer(p.team, p.id, (prev) => ({
              ...prev,
              red: !prev.red,
              ...(prev.red ? { secondYellow: false } : {}),
            }))
          }
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold transition ${
            p.red && !p.secondYellow
              ? 'border-red-500 bg-red-500/20 text-red-200'
              : 'border-white/15 bg-white/5 text-white/75'
          }`}
        >
          <RedCardIcon className="h-3.5 w-3.5" />
          <span>Red Card</span>
        </button>
        <button
          type="button"
          onClick={() =>
            updatePlayer(p.team, p.id, (prev) => ({
              ...prev,
              subbedOff: !prev.subbedOff,
            }))
          }
          className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-[11px] font-bold transition ${
            p.subbedOff
              ? 'border-rose-400 bg-rose-500/20 text-rose-200'
              : 'border-white/15 bg-white/5 text-white/75'
          }`}
        >
          <SubOffBadgeIcon className="h-3.5 w-3.5" />
          <span>Subbed Off</span>
        </button>
        <button
          type="button"
          onClick={() => toggleMotm(p.team, p.id)}
          className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-[11px] font-bold transition ${
            p.motm
              ? 'border-amber-400 bg-amber-400 text-black'
              : 'border-white/15 bg-white/5 text-amber-200'
          }`}
        >
          <MotmStarIcon className="h-3 w-3" />
          <span>MOTM</span>
        </button>
      </div>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-[70] flex flex-col bg-[#08090C] text-white"
      role="dialog"
      aria-modal="true"
      aria-label={`Match predictions for ${match.homeTeam} vs ${match.awayTeam}`}
    >
      {/* Fullscreen Sticky Top Scoreboard Header */}
      <header className="shrink-0 border-b border-white/10 bg-[#0D0F14] px-3 pt-[max(0.65rem,env(safe-area-inset-top))] pb-2.5 sm:px-5">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => (viewingPred ? setViewingPred(null) : onClose())}
              aria-label={viewingPred ? 'Back to predictions' : 'Close predictions board'}
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full border border-white/15 bg-white/5 px-3 text-xs font-bold text-white transition hover:border-amber-400"
            >
              <X className="h-4 w-4" />
              <span className="hidden sm:inline">{viewingPred ? 'Back' : 'Close'}</span>
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[9.5px] font-semibold tracking-wider text-amber-400 uppercase">
                <span className="truncate">{match.competition || 'Match Center'}</span>
                {hasActualScore && (match.status === 'live' || isFinished) && (
                  <>
                    <span className="text-white/30">·</span>
                    <span className="text-white tabular-nums">
                      {isFinished ? 'FT' : match.statusText || 'LIVE'} {match.homeScore}–{match.awayScore}
                    </span>
                  </>
                )}
                {lineup && (
                  <>
                    <span className="text-white/30">·</span>
                    <span className={lineupAnnounced ? 'text-emerald-400' : 'text-white/50'}>
                      {lineup.statusLabel}
                    </span>
                  </>
                )}
              </div>
              <h2 className="truncate font-display text-sm font-extrabold text-white sm:text-base">
                {viewingPred
                  ? `${viewingPred.isMine ? 'Your' : `@${viewingPred.ownerUsername}'s`} Squad · ${viewingPred.homeScore}–${viewingPred.awayScore}`
                  : `${match.homeTeam} vs ${match.awayTeam}`}
              </h2>
            </div>
          </div>

          {/* Live Compact Score Counter in Header when editing */}
          {!viewingPred && canPredict && isUpcoming && (
            <div className="flex shrink-0 items-center gap-1 rounded-full border border-white/15 bg-black/55 px-2 py-1 font-mono text-xs font-extrabold tabular-nums">
              <button
                type="button"
                onClick={() => setHomeScore((v) => Math.max(0, v - 1))}
                aria-label={`Remove goal for ${match.homeTeam}`}
                className="flex h-6 w-6 items-center justify-center rounded-full bg-white/8 text-white/80 hover:bg-white/20"
              >
                <Minus className="h-3 w-3" />
              </button>
              <span className="min-w-[16px] text-center text-amber-300">{homeScore}</span>
              <button
                type="button"
                onClick={() => setHomeScore((v) => Math.min(MAX_SCORE, v + 1))}
                aria-label={`Add goal for ${match.homeTeam}`}
                className="flex h-6 w-6 items-center justify-center rounded-full bg-white/8 text-white/80 hover:bg-white/20"
              >
                <Plus className="h-3 w-3" />
              </button>
              <span className="px-0.5 text-white/35">–</span>
              <button
                type="button"
                onClick={() => setAwayScore((v) => Math.max(0, v - 1))}
                aria-label={`Remove goal for ${match.awayTeam}`}
                className="flex h-6 w-6 items-center justify-center rounded-full bg-white/8 text-white/80 hover:bg-white/20"
              >
                <Minus className="h-3 w-3" />
              </button>
              <span className="min-w-[16px] text-center text-sky-300">{awayScore}</span>
              <button
                type="button"
                onClick={() => setAwayScore((v) => Math.min(MAX_SCORE, v + 1))}
                aria-label={`Add goal for ${match.awayTeam}`}
                className="flex h-6 w-6 items-center justify-center rounded-full bg-white/8 text-white/80 hover:bg-white/20"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Viewing a Friend's (or Your) Full Predicted Squad & Ratings */}
      {viewingPred ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="shrink-0 border-b border-white/10 bg-[#0B0D12] px-3 py-2 sm:px-5">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
              <div className="grid grid-cols-3 gap-1 rounded-full border border-white/10 bg-black/50 p-1">
                {(['both', 'home', 'away'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setViewingTeamFilter(f)}
                    className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                      viewingTeamFilter === f
                        ? 'bg-white text-black'
                        : 'text-white/65 hover:text-white'
                    }`}
                  >
                    {f === 'both'
                      ? 'Full Pitch'
                      : f === 'home'
                        ? viewingPred.homeTeam.split(' ')[0]
                        : viewingPred.awayTeam.split(' ')[0]}
                  </button>
                ))}
              </div>

              <div className="flex items-center rounded-full border border-white/10 bg-black/50 p-0.5">
                <button
                  type="button"
                  onClick={() => setViewingViewMode('pitch')}
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-full transition ${
                    viewingViewMode === 'pitch' ? 'bg-white text-black' : 'text-white/55 hover:text-white'
                  }`}
                  aria-label="Pitch view"
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewingViewMode('list')}
                  className={`inline-flex h-8 w-8 items-center justify-center rounded-full transition ${
                    viewingViewMode === 'list' ? 'bg-white text-black' : 'text-white/55 hover:text-white'
                  }`}
                  aria-label="List view"
                >
                  <List className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          <div
            className={`min-h-0 flex-1 px-2.5 py-2.5 sm:px-5 ${
              viewingViewMode === 'pitch' && viewingTeamFilter !== 'both'
                ? 'flex flex-col overflow-hidden'
                : 'overflow-y-auto overscroll-contain'
            }`}
          >
            <div
              className={`mx-auto w-full max-w-2xl ${
                viewingViewMode === 'pitch' && viewingTeamFilter !== 'both'
                  ? 'flex min-h-0 flex-1 flex-col'
                  : 'space-y-4 pb-4'
              }`}
            >
              {(() => {
                const all = viewingPred.squadPredictions || [];
                const hp = all.filter((p) => p.team === 'home');
                const ap = all.filter((p) => p.team === 'away');
                if (viewingViewMode === 'pitch') {
                  if (viewingTeamFilter === 'both') {
                    return (
                      <DualVerticalPitch
                        homePlayers={hp}
                        awayPlayers={ap}
                        homeName={viewingPred.homeTeam}
                        awayName={viewingPred.awayTeam}
                        homeFormation={viewingPred.homeFormation}
                        awayFormation={viewingPred.awayFormation}
                      />
                    );
                  }
                  const isHome = viewingTeamFilter === 'home';
                  return (
                    <PredictionPitch
                      players={isHome ? hp : ap}
                      teamName={isHome ? viewingPred.homeTeam : viewingPred.awayTeam}
                      formation={isHome ? viewingPred.homeFormation : viewingPred.awayFormation}
                      fitHeight
                    />
                  );
                }
                const list =
                  viewingTeamFilter === 'home' ? hp : viewingTeamFilter === 'away' ? ap : all;
                return (
                  <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                    {list.map((p) => (
                      <div
                        key={`${p.team}_${p.id}`}
                        className={`flex items-center justify-between gap-2 rounded-2xl border px-3 py-2.5 ${
                          p.motm
                            ? 'border-amber-400/55 bg-amber-500/10'
                            : 'border-white/8 bg-[#12151C]'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="relative flex aspect-square h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-zinc-800 font-mono text-[11px] font-bold text-white/80">
                            {p.photo ? (
                              <img
                                src={p.photo}
                                alt={p.name}
                                referrerPolicy="no-referrer"
                                decoding="async"
                                className="absolute inset-0 block h-full min-h-full w-full min-w-full rounded-full object-cover object-top"
                              />
                            ) : (
                              p.number || '·'
                            )}
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-xs font-bold text-white">{p.name}</div>
                            <div className="truncate font-mono text-[10px] text-white/45">
                              {p.team === 'home' ? viewingPred.homeTeam : viewingPred.awayTeam}
                              {p.position ? ` · ${p.position}` : ''}
                            </div>
                          </div>
                        </div>
                        {renderSquadPlayerBadges(p)}
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Compact Top Sub-Bar: Odds (hidden in Pitch mode to maximize pitch height) + Main Tabs */}
          <div className="shrink-0 border-b border-white/10 bg-[#0B0D12] px-3 py-1.5 sm:px-5">
            <div className="mx-auto flex max-w-4xl flex-col gap-1.5">
              {insight && !(tab === 'squad' && squadViewMode === 'pitch') && (
                <div className="flex items-center gap-3">
                  <span className="inline-flex shrink-0 items-center gap-1 text-[10px] font-bold text-amber-300">
                    <BarChart3 className="h-3 w-3" />
                    <span className="hidden sm:inline">
                      {insight.source === 'standings'
                        ? insight.leagueName || 'Table Odds'
                        : 'Circle Odds'}
                    </span>
                  </span>
                  <div className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full bg-amber-400" style={{ width: `${insight.homeWinPct}%` }} />
                    <div className="h-full bg-zinc-500" style={{ width: `${insight.drawPct}%` }} />
                    <div className="h-full bg-sky-400" style={{ width: `${insight.awayWinPct}%` }} />
                  </div>
                  <div className="shrink-0 font-mono text-[10px] text-white/75 tabular-nums">
                    <span className="text-amber-300">{insight.homeWinPct}%</span>
                    {' · '}
                    <span className="text-zinc-400">{insight.drawPct}%</span>
                    {' · '}
                    <span className="text-sky-300">{insight.awayWinPct}%</span>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-3 gap-1 rounded-full border border-white/10 bg-black/55 p-1">
                <button
                  type="button"
                  onClick={() => setTab('circle')}
                  className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-full px-2 text-xs font-bold whitespace-nowrap transition ${
                    tab === 'circle' ? 'bg-amber-500 text-black' : 'text-white/70 hover:text-white'
                  }`}
                >
                  <Users className="h-3.5 w-3.5 shrink-0" />
                  <span>Everyone ({combinedCalls.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('edit')}
                  className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-full px-2 text-xs font-bold whitespace-nowrap transition ${
                    tab === 'edit' ? 'bg-amber-500 text-black' : 'text-white/70 hover:text-white'
                  }`}
                >
                  {isUpcoming ? (
                    <Target className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <Lock className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span>Score</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('squad')}
                  className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-full px-2 text-xs font-bold whitespace-nowrap transition ${
                    tab === 'squad' ? 'bg-amber-500 text-black' : 'text-white/70 hover:text-white'
                  }`}
                >
                  {lineupAnnounced ? (
                    <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <Shield className="h-3.5 w-3.5 shrink-0 opacity-60" />
                  )}
                  <span>Squad{modifiedCount > 0 ? ` (${modifiedCount})` : ''}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Main Body: Fixed single-screen frame for 1-team pitch; smooth scrollable frame for full 22-player FotMob pitch & lists */}
          <div
            className={`min-h-0 flex-1 px-2.5 sm:px-5 ${
              tab === 'squad' &&
              squadViewMode === 'pitch' &&
              squadTeamFilter !== 'both' &&
              lineupAnnounced &&
              !lineupLoading
                ? 'flex flex-col overflow-hidden py-2'
                : 'overflow-y-auto overscroll-contain py-2.5'
            }`}
          >
            <div
              className={`mx-auto w-full ${
                tab === 'squad' && squadViewMode === 'pitch' && lineupAnnounced && !lineupLoading
                  ? squadTeamFilter !== 'both'
                    ? 'flex min-h-0 flex-1 max-w-xl flex-col gap-2'
                    : 'max-w-xl space-y-2 pb-4'
                  : 'max-w-4xl space-y-4 pb-8'
              }`}
            >
              {saveNotice && (
                <div
                  className={`flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-xs font-medium ${
                    saveNotice.type === 'ok'
                      ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                      : 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                  }`}
                >
                  <span>{saveNotice.text}</span>
                  <button
                    type="button"
                    onClick={() => setSaveNotice(null)}
                    className="opacity-75 hover:opacity-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {/* EVERYONE TAB */}
              {tab === 'circle' &&
                (combinedCalls.length === 0 ? (
                  <div className="py-12 text-center">
                    <Users className="mx-auto h-9 w-9 text-amber-400/45" />
                    <p className="mt-3 text-base font-bold text-white">No predictions yet</p>
                    <p className="mx-auto mt-1 max-w-sm text-xs text-white/60">
                      {lineupAnnounced
                        ? 'Lineups are out! Open the fullscreen pitch to rate players, add/remove goals, cards, assists & MOTM.'
                        : 'Lineups are not announced yet — lock your score prediction now.'}
                    </p>
                    {canPredict && isUpcoming && (
                      <div className="mt-5 flex flex-wrap justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => setTab('edit')}
                          className="inline-flex h-10 items-center gap-1.5 rounded-full bg-amber-500 px-5 text-xs font-bold text-black hover:bg-amber-400"
                        >
                          <Target className="h-3.5 w-3.5" />
                          <span>Predict Score</span>
                        </button>
                        {lineupAnnounced && (
                          <button
                            type="button"
                            onClick={() => setTab('squad')}
                            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-emerald-400/45 bg-emerald-500/15 px-5 text-xs font-bold text-emerald-200 hover:bg-emerald-500 hover:text-black"
                          >
                            <Sparkles className="h-3.5 w-3.5" />
                            <span>Open Squad Board</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <ul className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                    {combinedCalls.map((entry) => {
                      const resolved =
                        typeof entry.actualHomeScore === 'number' &&
                        typeof entry.actualAwayScore === 'number';
                      const exactHit =
                        entry.isHit === true ||
                        (resolved &&
                          entry.homeScore === entry.actualHomeScore &&
                          entry.awayScore === entry.actualAwayScore);
                      const squadCount = entry.squadPredictions?.length || 0;
                      const motmPlayer = entry.squadPredictions?.find((p) => p.motm);
                      const displayHandle = entry.isMine
                        ? entry.ownerUsername && entry.ownerUsername !== 'you'
                          ? `@${entry.ownerUsername} (You)`
                          : 'You'
                        : `@${entry.ownerUsername}`;

                      return (
                        <li
                          key={`${entry.ownerId}_${entry.matchId}`}
                          className="rounded-2xl border border-white/10 bg-[#12151C] p-3.5"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span
                                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold uppercase ${
                                  entry.isMine
                                    ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/40'
                                    : 'bg-sky-500/20 text-sky-300'
                                }`}
                              >
                                {(entry.ownerUsername || 'U').slice(0, 1)}
                              </span>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="truncate text-xs font-bold text-white">
                                    {displayHandle}
                                  </span>
                                  {exactHit && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                                      <Eye className="h-3 w-3" />
                                      Exact
                                    </span>
                                  )}
                                </div>
                                {motmPlayer && (
                                  <div className="mt-0.5 inline-flex items-center gap-1 text-[10px] text-amber-300">
                                    <Crown className="h-3 w-3" />
                                    <span>
                                      MOTM: {motmPlayer.name} ({formatFotMobRating(motmPlayer.rating)})
                                    </span>
                                  </div>
                                )}
                              </div>
                            </div>
                            <div className="shrink-0 rounded-xl border border-white/10 bg-black/55 px-3 py-1 font-mono text-base font-extrabold text-white tabular-nums">
                              {entry.homeScore} – {entry.awayScore}
                            </div>
                          </div>

                          {entry.goalScorers && entry.goalScorers.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1.5 pl-11">
                              {entry.goalScorers.map((ev, idx) => (
                                <span
                                  key={`${entry.ownerId}_sc_${idx}`}
                                  className="rounded-full bg-white/5 px-2 py-0.5 text-[10px] font-medium text-white/80"
                                >
                                  {formatGoalEventBadge(ev)}
                                </span>
                              ))}
                            </div>
                          )}

                          {squadCount > 0 && (
                            <div className="mt-2.5 pl-11">
                              <button
                                type="button"
                                onClick={() => {
                                  setViewingPred(entry);
                                  setViewingTeamFilter('both');
                                }}
                                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-amber-400/45 bg-amber-500/12 px-3.5 text-[11px] font-bold text-amber-200 transition hover:bg-amber-500 hover:text-black"
                              >
                                <Shield className="h-3 w-3" />
                                <span>View Full Pitch &amp; Ratings ({squadCount})</span>
                              </button>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ))}

              {/* SCORE TAB */}
              {tab === 'edit' &&
                (!canPredict || !isUpcoming ? (
                  <div className="py-12 text-center">
                    <Lock className="mx-auto h-8 w-8 text-amber-400/60" />
                    <p className="mt-3 text-base font-bold text-white">Predictions are locked</p>
                    <p className="mt-1 text-xs text-white/60">
                      {savedPrediction
                        ? `Your locked score: ${savedPrediction.homeScore}–${savedPrediction.awayScore}.`
                        : 'Score predictions close once kickoff begins.'}
                    </p>
                  </div>
                ) : (
                  <div className="mx-auto max-w-2xl space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-[#12151C] px-4 py-3 text-xs">
                      <span className="text-white/75">
                        {lineupLoading
                          ? 'Checking if lineups are announced…'
                          : lineupAnnounced
                            ? 'Lineups announced! Open Squad tab to rate all 22 starters.'
                            : 'Lineups not announced yet — scores only for now.'}
                      </span>
                      {lineupAnnounced ? (
                        <button
                          type="button"
                          onClick={() => setTab('squad')}
                          className="shrink-0 rounded-full bg-amber-500 px-3 py-1 text-[11px] font-bold text-black hover:bg-amber-400"
                        >
                          Open Squad Board →
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={lineupLoading}
                          onClick={() => void loadLineupForMatch(match, true)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/15 px-3 py-1 text-[11px] font-semibold text-white/80 hover:border-amber-400 disabled:opacity-50"
                        >
                          <RefreshCw className={`h-3 w-3 ${lineupLoading ? 'animate-spin' : ''}`} />
                          <span>Check</span>
                        </button>
                      )}
                    </div>

                    {/* Full Scoreline Steppers (0 to 30!) */}
                    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-3xl border border-white/10 bg-[#12151C] p-5">
                      <div className="flex flex-col items-center gap-2.5 text-center">
                        <span className="line-clamp-2 text-sm font-extrabold text-white">
                          {match.homeTeam}
                        </span>
                        <div className="inline-flex items-center gap-1.5 rounded-2xl border border-white/15 bg-black/60 p-1.5 font-mono">
                          <button
                            type="button"
                            onClick={() => setHomeScore((v) => Math.max(0, v - 1))}
                            aria-label={`Remove goal for ${match.homeTeam}`}
                            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-white/80 hover:bg-white/10"
                          >
                            <Minus className="h-4 w-4" />
                          </button>
                          <span className="w-10 text-center text-3xl font-black text-amber-300 tabular-nums">
                            {homeScore}
                          </span>
                          <button
                            type="button"
                            onClick={() => setHomeScore((v) => Math.min(MAX_SCORE, v + 1))}
                            aria-label={`Add goal for ${match.homeTeam}`}
                            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-white/80 hover:bg-white/10"
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      <span className="pt-6 font-mono text-2xl font-bold text-white/30">–</span>

                      <div className="flex flex-col items-center gap-2.5 text-center">
                        <span className="line-clamp-2 text-sm font-extrabold text-white">
                          {match.awayTeam}
                        </span>
                        <div className="inline-flex items-center gap-1.5 rounded-2xl border border-white/15 bg-black/60 p-1.5 font-mono">
                          <button
                            type="button"
                            onClick={() => setAwayScore((v) => Math.max(0, v - 1))}
                            aria-label={`Remove goal for ${match.awayTeam}`}
                            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-white/80 hover:bg-white/10"
                          >
                            <Minus className="h-4 w-4" />
                          </button>
                          <span className="w-10 text-center text-3xl font-black text-sky-300 tabular-nums">
                            {awayScore}
                          </span>
                          <button
                            type="button"
                            onClick={() => setAwayScore((v) => Math.min(MAX_SCORE, v + 1))}
                            aria-label={`Add goal for ${match.awayTeam}`}
                            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-white/80 hover:bg-white/10"
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Quick Score Presets */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-[11px] text-white/55">
                        <span>Quick scores</span>
                        <button
                          type="button"
                          onClick={() => {
                            setHomeScore(0);
                            setAwayScore(0);
                          }}
                          className="font-semibold text-white/75 hover:text-amber-300"
                        >
                          Reset 0–0
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {SCORE_PRESETS.map(([h, a, label]) => {
                          const active = homeScore === h && awayScore === a;
                          return (
                            <button
                              key={label}
                              type="button"
                              onClick={() => {
                                setHomeScore(h);
                                setAwayScore(a);
                              }}
                              className={`rounded-full border px-3.5 py-1.5 font-mono text-xs font-bold transition ${
                                active
                                  ? 'border-amber-400 bg-amber-500 text-black'
                                  : 'border-white/12 bg-white/5 text-white/80 hover:border-amber-400/60'
                              }`}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {goalTotalsFromSquad.total > 0 &&
                      (goalTotalsFromSquad.home !== homeScore ||
                        goalTotalsFromSquad.away !== awayScore) && (
                        <button
                          type="button"
                          onClick={() => {
                            setHomeScore(Math.min(MAX_SCORE, goalTotalsFromSquad.home));
                            setAwayScore(Math.min(MAX_SCORE, goalTotalsFromSquad.away));
                          }}
                          className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-emerald-400/45 bg-emerald-500/12 px-4 py-2.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500 hover:text-black"
                        >
                          <span>
                            Sync scoreline to player goals ({goalTotalsFromSquad.home}–
                            {goalTotalsFromSquad.away})
                          </span>
                        </button>
                      )}
                  </div>
                ))}

              {/* FULLSCREEN LANDSCAPE SQUAD & SCORECARD TAB */}
              {tab === 'squad' &&
                (lineupLoading ? (
                  <div className="flex flex-col items-center justify-center gap-3 py-16 text-xs text-white/60">
                    <Loader2 className="h-6 w-6 animate-spin text-amber-400" />
                    <span>Fetching team lineups…</span>
                  </div>
                ) : !lineupAnnounced ? (
                  <div className="py-12 text-center">
                    <Shield className="mx-auto h-10 w-10 text-amber-400/45" />
                    <p className="mt-3 text-base font-bold text-white">
                      Lineups aren&rsquo;t announced yet
                    </p>
                    <p className="mx-auto mt-1 max-w-sm text-xs text-white/55">
                      Once starting XIs drop, the full landscape pitch unlocks here with 7.5 default ratings and every match stat control.
                    </p>
                    <button
                      type="button"
                      onClick={() => void loadLineupForMatch(match, true)}
                      className="mt-4 inline-flex h-10 items-center gap-1.5 rounded-full border border-amber-400/45 bg-amber-500/12 px-4 text-xs font-bold text-amber-200 hover:bg-amber-500 hover:text-black"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Check Lineup Again</span>
                    </button>
                  </div>
                ) : (
                  <div
                    className={
                      squadViewMode === 'pitch' && squadTeamFilter !== 'both'
                        ? 'flex min-h-0 flex-1 flex-col gap-2'
                        : 'space-y-2'
                    }
                  >
                    {/* Single Sleek FotMob Toolbar Row: Team Filter + Bench + Sync + Pitch/List */}
                    <div className="flex shrink-0 items-center justify-between gap-1.5">
                      <div className="sv-scroll-x flex min-w-0 items-center gap-0.5 rounded-full border border-white/10 bg-[#12151C] p-0.5">
                        {(['both', 'home', 'away'] as const).map((f) => (
                          <button
                            key={f}
                            type="button"
                            onClick={() => setSquadTeamFilter(f)}
                            className={`shrink-0 rounded-full px-2.5 py-1 text-[10.5px] font-bold whitespace-nowrap transition ${
                              squadTeamFilter === f
                                ? f === 'away'
                                  ? 'bg-sky-500 text-white'
                                  : 'bg-white text-black'
                                : 'text-white/65 hover:text-white'
                            }`}
                          >
                            {f === 'both'
                              ? 'All (22)'
                              : f === 'home'
                                ? `${match.homeTeam.split(' ')[0].slice(0, 8)}${lineup?.home.formation ? ` ${lineup.home.formation}` : ''}`
                                : `${match.awayTeam.split(' ')[0].slice(0, 8)}${lineup?.away.formation ? ` ${lineup.away.formation}` : ''}`}
                          </button>
                        ))}
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        {(lineup?.home.bench?.length || lineup?.away.bench?.length) ? (
                          <button
                            type="button"
                            onClick={() => setBenchOpen(true)}
                            className="rounded-full border border-white/15 bg-[#12151C] px-2.5 py-1 text-[10px] font-bold text-white/80 hover:border-white"
                          >
                            Bench
                          </button>
                        ) : null}

                        {goalTotalsFromSquad.total > 0 &&
                          (goalTotalsFromSquad.home !== homeScore ||
                            goalTotalsFromSquad.away !== awayScore) && (
                            <button
                              type="button"
                              onClick={() => {
                                setHomeScore(Math.min(MAX_SCORE, goalTotalsFromSquad.home));
                                setAwayScore(Math.min(MAX_SCORE, goalTotalsFromSquad.away));
                              }}
                              className="rounded-full border border-emerald-400/50 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-bold text-emerald-200 hover:bg-emerald-500 hover:text-black"
                            >
                              Sync {goalTotalsFromSquad.home}–{goalTotalsFromSquad.away}
                            </button>
                          )}

                        <div className="flex items-center rounded-full border border-white/10 bg-[#12151C] p-0.5">
                          <button
                            type="button"
                            onClick={() => setSquadViewMode('pitch')}
                            title="FotMob Pitch View"
                            aria-label="FotMob Pitch View"
                            className={`inline-flex h-7 w-7 items-center justify-center rounded-full transition ${
                              squadViewMode === 'pitch'
                                ? 'bg-white text-black'
                                : 'text-white/55 hover:text-white'
                            }`}
                          >
                            <LayoutGrid className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setSquadViewMode('list')}
                            title="List View"
                            aria-label="List View"
                            className={`inline-flex h-7 w-7 items-center justify-center rounded-full transition ${
                              squadViewMode === 'list'
                                ? 'bg-white text-black'
                                : 'text-white/55 hover:text-white'
                            }`}
                          >
                            <List className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Compact Single-Line Event Chips Strip (tappable to edit) */}
                    {eventSummary.length > 0 && (
                      <div className="sv-scroll-x flex shrink-0 items-center gap-1.5 pb-0.5">
                        {eventSummary.map((ev) => (
                          <button
                            key={ev.key}
                            type="button"
                            onClick={() => handleSelectPitchPlayer(ev.player)}
                            className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[9.5px] font-bold transition hover:brightness-110 ${ev.tone}`}
                          >
                            {ev.icon}
                            <span>{ev.text}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Spacious FotMob Vertical Pitch OR Scrollable List */}
                    {squadViewMode === 'pitch' ? (
                      <div
                        className={
                          squadTeamFilter === 'both'
                            ? 'relative w-full'
                            : 'relative min-h-0 flex-1 overflow-hidden'
                        }
                      >
                        {squadTeamFilter === 'both' ? (
                          <DualVerticalPitch
                            homePlayers={homeSquad}
                            awayPlayers={awaySquad}
                            homeName={match.homeTeam}
                            awayName={match.awayTeam}
                            homeFormation={lineup?.home.formation}
                            awayFormation={lineup?.away.formation}
                            selectedPlayerKey={expandedPlayerKey}
                            interactive={canPredict && isUpcoming}
                            onSelectPlayer={handleSelectPitchPlayer}
                          />
                        ) : (
                          <PredictionPitch
                            players={squadTeamFilter === 'home' ? homeSquad : awaySquad}
                            teamName={
                              squadTeamFilter === 'home' ? match.homeTeam : match.awayTeam
                            }
                            formation={
                              squadTeamFilter === 'home'
                                ? lineup?.home.formation
                                : lineup?.away.formation
                            }
                            fitHeight
                            selectedPlayerKey={expandedPlayerKey}
                            interactive={canPredict && isUpcoming}
                            onSelectPlayer={handleSelectPitchPlayer}
                          />
                        )}
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                          {activeListSquad.map((p) => {
                            const key = `${p.team}_${p.id}`;
                            const expanded = expandedPlayerKey === key;
                            return (
                              <div
                                key={key}
                                className={`overflow-hidden rounded-2xl border ${
                                  expanded
                                    ? 'border-white/40 bg-[#171A22] md:col-span-2'
                                    : p.motm
                                      ? 'border-amber-400/45 bg-amber-500/8'
                                      : 'border-white/10 bg-[#12151C]'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => setExpandedPlayerKey(expanded ? null : key)}
                                  className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left"
                                >
                                  <div className="flex min-w-0 items-center gap-2.5">
                                    <span className="relative flex aspect-square h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-zinc-800 font-mono text-[11px] font-bold text-white/80">
                                      {p.photo ? (
                                        <img
                                          src={p.photo}
                                          alt={p.name}
                                          referrerPolicy="no-referrer"
                                          loading="lazy"
                                          decoding="async"
                                          className="absolute inset-0 block h-full min-h-full w-full min-w-full rounded-full object-cover object-top"
                                        />
                                      ) : (
                                        p.number || '·'
                                      )}
                                    </span>
                                    <div className="min-w-0">
                                      <div className="truncate text-xs font-bold text-white">
                                        {p.name}
                                      </div>
                                      <div className="truncate font-mono text-[10px] text-white/45">
                                        {p.team === 'home' ? match.homeTeam : match.awayTeam}
                                        {p.position ? ` · ${p.position}` : ''}
                                      </div>
                                    </div>
                                  </div>
                                  {renderSquadPlayerBadges(p)}
                                </button>

                                {expanded && canPredict && isUpcoming && (
                                  <div className="border-t border-white/10 p-3">
                                    {renderPlayerEditor(p, () => setExpandedPlayerKey(null))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        {(lineup?.home.bench?.length || lineup?.away.bench?.length) ? (
                          <div className="space-y-3 border-t border-white/10 pt-3.5">
                            {(squadTeamFilter === 'both' || squadTeamFilter === 'home') && (
                              <BenchStrip
                                label={`${match.homeTeam} Bench`}
                                players={lineup?.home.bench || []}
                              />
                            )}
                            {(squadTeamFilter === 'both' || squadTeamFilter === 'away') && (
                              <BenchStrip
                                label={`${match.awayTeam} Bench`}
                                players={lineup?.away.bench || []}
                              />
                            )}
                          </div>
                        ) : null}
                      </>
                    )}
                  </div>
                ))}
            </div>
          </div>

          {/* Sticky Bottom Save Footer */}
          {(tab === 'edit' || tab === 'squad') && canPredict && isUpcoming && (
            <footer className="shrink-0 border-t border-white/10 bg-[#0D0F14] px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
              <div className="mx-auto flex max-w-6xl items-center justify-between gap-2.5">
                <div className="min-w-0 truncate text-[11px] text-white/60">
                  Score{' '}
                  <strong className="font-mono text-white">
                    {homeScore}–{awayScore}
                  </strong>
                  {modifiedCount > 0 && (
                    <span className="text-amber-300"> · {modifiedCount} edited</span>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[38px] rounded-full border border-white/15 px-4 text-xs font-semibold text-white/75 hover:text-white"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSave()}
                    disabled={saving}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-amber-500 px-5 text-xs font-bold text-black transition hover:bg-amber-400 disabled:opacity-65"
                  >
                    {saving ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Check className="h-4 w-4" />
                    )}
                    <span>{saving ? 'Saving…' : 'Lock Prediction'}</span>
                  </button>
                </div>
              </div>
            </footer>
          )}

          {/* Fixed Bottom-Sheet Overlay for Pitch Player Editor (keeps pitch fixed with zero scroll lag) */}
          {tab === 'squad' &&
            squadViewMode === 'pitch' &&
            selectedPlayer &&
            canPredict &&
            isUpcoming && (
              <div
                className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4"
                onClick={() => setExpandedPlayerKey(null)}
              >
                <div
                  className="max-h-[78dvh] w-full max-w-xl overflow-y-auto overscroll-contain rounded-t-3xl border border-white/20 bg-[#12151C] p-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl"
                  onClick={(e) => e.stopPropagation()}
                >
                  {renderPlayerEditor(selectedPlayer, () => setExpandedPlayerKey(null))}
                </div>
              </div>
            )}

          {/* Fixed Bench Overlay Sheet */}
          {benchOpen && (
            <div
              className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4"
              onClick={() => setBenchOpen(false)}
            >
              <div
                className="max-h-[75dvh] w-full max-w-xl space-y-4 overflow-y-auto overscroll-contain rounded-t-3xl border border-white/20 bg-[#12151C] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-sm font-extrabold text-white">
                    Substitutes &amp; Bench
                  </h3>
                  <button
                    type="button"
                    onClick={() => setBenchOpen(false)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white/80 hover:border-white"
                    aria-label="Close bench"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <BenchStrip label={`${match.homeTeam} Bench`} players={lineup?.home.bench || []} />
                <BenchStrip label={`${match.awayTeam} Bench`} players={lineup?.away.bench || []} />
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
