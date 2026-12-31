import { memo, useMemo, useState, type ReactNode } from 'react';
import type { PlayerPredictionEntry } from '../types';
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

export function formatFotMobRating(rating: number): string {
  const safe = Number.isFinite(rating) ? rating : 7.5;
  return safe >= 9.95 ? '10' : safe.toFixed(1);
}

export function getRatingPillTone(rating: number): string {
  if (rating >= 9.0) return 'bg-[#3399ff] text-black';
  if (rating >= 8.0) return 'bg-[#00c471] text-black';
  if (rating >= 7.0) return 'bg-[#1bc47d] text-black';
  if (rating >= 6.0) return 'bg-[#f59e0b] text-black';
  return 'bg-[#ea5455] text-white';
}

function getShortPlayerName(fullName: string, compact = false): string {
  const cleaned = fullName.trim();
  if (!cleaned) return 'Player';
  const maxLen = compact ? 10 : 12;
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].length > maxLen ? `${parts[0].slice(0, maxLen - 1)}.` : parts[0];
  }
  const last = parts[parts.length - 1];
  if (last.length <= maxLen) return last;
  return `${last.slice(0, maxLen - 1)}.`;
}

function classifyPositionOrder(pos?: string): number {
  const p = (pos || '').toUpperCase().trim();
  if (!p) return 3;
  if (p.includes('GOAL') || /\b(GK|G)\b/.test(p) || p.startsWith('GK')) return 1;
  if (p.includes('DEF') || p.includes('BACK') || /\b(CB|LB|RB|WB|LWB|RWB|DF|SW)\b/.test(p)) return 2;
  if (p.includes('ATT') || p.includes('FORW') || p.includes('STRIK') || /\b(CF|ST|FW|FWD|SS)\b/.test(p)) return 5;
  if (p.includes('WING') || /\b(AM|CAM|LM|RM|WM|LW|RW)\b/.test(p)) return 4;
  if (p.includes('MID') || /\b(DM|CDM|CM|MF)\b/.test(p)) return 3;
  return 3;
}

function computeAvgRating(players: PlayerPredictionEntry[]): string {
  if (players.length === 0) return '7.5';
  const sum = players.reduce((acc, p) => acc + (Number.isFinite(p.rating) ? p.rating : 7.5), 0);
  return (sum / players.length).toFixed(1);
}

/**
 * Splits a team's XI into formation rows ordered from GK (index 0) -> FWD (last index).
 * Each row is sorted left -> right using real 365Scores fieldSide (mirrored when attacking downward).
 */
function buildTeamLinesGkToFwd(
  players: PlayerPredictionEntry[],
  formation?: string,
  mirrorHorizontal = false,
): PlayerPredictionEntry[][] {
  if (players.length === 0) return [];

  const sortRow = (row: PlayerPredictionEntry[]) =>
    [...row].sort((a, b) => {
      if (typeof a.fieldSide === 'number' && typeof b.fieldSide === 'number') {
        return mirrorHorizontal ? b.fieldSide - a.fieldSide : a.fieldSide - b.fieldSide;
      }
      const posA = a.linePos ?? 99;
      const posB = b.linePos ?? 99;
      return mirrorHorizontal ? posB - posA : posA - posB;
    });

  const withLine = players.filter((p) => typeof p.line === 'number' && p.line! >= 1);
  if (withLine.length >= Math.min(7, players.length)) {
    const byLine = new Map<number, PlayerPredictionEntry[]>();
    for (const p of players) {
      const l =
        typeof p.line === 'number' && p.line >= 1 ? p.line : classifyPositionOrder(p.position);
      const arr = byLine.get(l) || [];
      arr.push(p);
      byLine.set(l, arr);
    }
    return Array.from(byLine.keys())
      .sort((a, b) => a - b)
      .map((line) => sortRow(byLine.get(line) || []));
  }

  const gkIdx = players.findIndex((p) => classifyPositionOrder(p.position) === 1);
  const gk = gkIdx >= 0 ? players[gkIdx] : players[0];
  const outfield = players.filter((p) => p !== gk);
  const formationParts = (formation || '')
    .split(/[^0-9]+/)
    .map((n) => Number.parseInt(n, 10))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 6);
  const totalOutfield = formationParts.reduce((acc, n) => acc + n, 0);

  if (formationParts.length >= 2 && totalOutfield === outfield.length) {
    const ordered = [...outfield].sort(
      (a, b) => classifyPositionOrder(a.position) - classifyPositionOrder(b.position),
    );
    const lines: PlayerPredictionEntry[][] = [[gk]];
    let cursor = 0;
    for (const count of formationParts) {
      lines.push(sortRow(ordered.slice(cursor, cursor + count)));
      cursor += count;
    }
    return lines;
  }

  const byTier = new Map<number, PlayerPredictionEntry[]>();
  for (const p of players) {
    const tier = classifyPositionOrder(p.position);
    const arr = byTier.get(tier) || [];
    arr.push(p);
    byTier.set(tier, arr);
  }
  return Array.from(byTier.keys())
    .sort((a, b) => a - b)
    .map((tier) => sortRow(byTier.get(tier) || []));
}

function PlayerJerseyIcon({
  number,
  team,
  compact = false,
}: {
  number?: string;
  team: 'home' | 'away';
  compact?: boolean;
}) {
  const fill = team === 'home' ? '#f4f4f5' : '#1f2937';
  const stroke = team === 'home' ? '#18181b' : '#e5e7eb';
  const textColor = team === 'home' ? '#09090b' : '#f9fafb';
  return (
    <svg
      viewBox="0 0 40 40"
      className={compact ? 'h-5.5 w-5.5 sm:h-6 sm:w-6' : 'h-7 w-7'}
      aria-hidden="true"
    >
      <path
        d="M12 7L6 12L9 18L12 16V33H28V16L31 18L34 12L28 7L24 10H16L12 7Z"
        fill={fill}
        stroke={stroke}
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <text
        x="20"
        y="25"
        textAnchor="middle"
        fontSize="12"
        fontWeight="800"
        fill={textColor}
        fontFamily="JetBrains Mono, ui-monospace, monospace"
      >
        {number || '·'}
      </text>
    </svg>
  );
}

function PitchStackedIcons({
  count,
  maxVisible,
  overlapClass,
  renderIcon,
  title,
}: {
  count: number;
  maxVisible: number;
  overlapClass: string;
  renderIcon: () => ReactNode;
  title: string;
}) {
  if (count <= 0) return null;
  const visible = Math.min(count, maxVisible);
  const overflow = count - visible;
  return (
    <span title={title} className={`inline-flex shrink-0 items-center ${overlapClass}`}>
      {Array.from({ length: visible }, (_, i) => (
        <span
          key={i}
          className="relative inline-flex shrink-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]"
        >
          {renderIcon()}
        </span>
      ))}
      {overflow > 0 && (
        <span className="relative z-10 -mt-2.5 -ml-1 inline-flex min-w-[13px] items-center justify-center rounded-full bg-white px-[3px] py-[0.5px] font-mono text-[7.5px] leading-none font-black text-zinc-950 ring-1 ring-black/85">
          +{overflow}
        </span>
      )}
    </span>
  );
}

interface PitchNodeProps {
  player: PlayerPredictionEntry;
  selected: boolean;
  interactive: boolean;
  density?: 'normal' | 'full';
  onSelect?: (player: PlayerPredictionEntry) => void;
}

const PitchPlayerNode = memo(function PitchPlayerNode({
  player,
  selected,
  interactive,
  density = 'normal',
  onSelect,
}: PitchNodeProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const showPhoto = Boolean(player.photo && !imgFailed);
  const isFull = density === 'full';
  const goals = player.goals || 0;
  const freekicks = player.freekicks || 0;
  const pens = player.penalties || 0;
  const ownGoals = player.ownGoals || 0;
  const assists = player.assists || 0;
  const penMissed = player.penMissed || 0;
  const varDisallowed = player.varDisallowed || 0;
  const saves = player.saves || 0;

  const hasMiddleRightEvents = penMissed > 0 || varDisallowed > 0;
  const hasBottomLeftEvents = assists > 0 || saves > 0;
  const hasBottomRightEvents = goals > 0 || freekicks > 0 || pens > 0 || ownGoals > 0;
  const hasCard = Boolean(player.yellow || player.secondYellow || player.red);

  const ringClass = selected
    ? 'ring-2 ring-amber-300 scale-105'
    : 'ring-1 ring-white/15';

  const circleBg = player.team === 'home' ? 'bg-[#353d47]' : 'bg-[#252c35]';
  const circleSize = isFull ? 'h-9 w-9 sm:h-10 sm:w-10' : 'h-11 w-11 sm:h-12 sm:w-12';
  const badgeSize = isFull ? 'h-3.5 w-3.5' : 'h-4 w-4';
  const maxStack = isFull ? 5 : 6;
  const stackOverlap = isFull ? '-space-x-2.5' : '-space-x-2';
  const ratingText = formatFotMobRating(player.rating);

  const inner = (
    <div
      className={`flex w-full min-w-0 flex-col items-center ${
        isFull ? 'max-w-[68px] sm:max-w-[78px]' : 'max-w-[84px]'
      }`}
    >
      <div className="relative">
        <div
          className={`relative aspect-square shrink-0 overflow-hidden rounded-full ${circleSize} ${ringClass} ${circleBg}`}
        >
          {showPhoto ? (
            <img
              src={player.photo}
              alt={player.name}
              draggable={false}
              referrerPolicy="no-referrer"
              loading="lazy"
              decoding="async"
              onError={() => setImgFailed(true)}
              className="absolute inset-0 block h-full min-h-full w-full min-w-full rounded-full object-cover object-top"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <PlayerJerseyIcon number={player.number} team={player.team} compact={isFull} />
            </div>
          )}
        </div>

        {/* Top-Right (1-2 o'clock): FotMob Rating Pill + Star on Right */}
        <span
          className={`absolute -top-1.5 -right-3 z-20 flex items-center gap-0.5 rounded-full px-1.5 py-[2px] font-mono leading-none font-extrabold tabular-nums shadow-[0_1px_3px_rgba(0,0,0,0.45)] ${
            isFull ? 'text-[8.5px] sm:text-[9px]' : 'text-[9.5px]'
          } ${getRatingPillTone(player.rating)}`}
        >
          {ratingText}
          {(player.motm || player.rating >= 9.0) && <MotmStarIcon className="h-2.5 w-2.5" />}
        </span>

        {/* Top-Left (10-11 o'clock): Subbed Off Red Circle with Left Arrow ← */}
        {player.subbedOff && (
          <span
            title="Subbed off"
            className="pointer-events-none absolute -top-1.5 -left-2 z-20 inline-flex shrink-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]"
          >
            <SubOffBadgeIcon className={badgeSize} />
          </span>
        )}

        {/* Middle-Left (9 o'clock): Yellow / 2nd Yellow / Red Cards inside White Circles */}
        {hasCard && (
          <span
            className={`pointer-events-none absolute top-1/2 z-15 flex -translate-y-1/2 items-center drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] ${
              player.secondYellow || (player.yellow && player.red) ? '-left-3.5' : '-left-2.5'
            }`}
          >
            {player.secondYellow || (player.yellow && player.red) ? (
              <SecondYellowIcon className={isFull ? 'h-3.5 w-5' : 'h-4 w-6'} />
            ) : player.red ? (
              <RedCardIcon className={badgeSize} />
            ) : (
              <YellowCardIcon className={badgeSize} />
            )}
          </span>
        )}

        {/* Middle-Right (3 o'clock): Stacked Penalty Missed & VAR Denied Goal White Circles */}
        {hasMiddleRightEvents && (
          <div
            className={`pointer-events-none absolute top-1/2 -right-3 z-15 flex -translate-y-1/2 items-center whitespace-nowrap ${stackOverlap}`}
          >
            <PitchStackedIcons
              count={penMissed}
              maxVisible={maxStack}
              overlapClass={stackOverlap}
              title={`Penalty Missed${penMissed > 1 ? ` ×${penMissed}` : ''}`}
              renderIcon={() => <MissedPenaltyIcon className={badgeSize} />}
            />
            <PitchStackedIcons
              count={varDisallowed}
              maxVisible={maxStack}
              overlapClass={stackOverlap}
              title={`VAR Goal Denied${varDisallowed > 1 ? ` ×${varDisallowed}` : ''}`}
              renderIcon={() => <VarDisallowedIcon className={badgeSize} />}
            />
          </div>
        )}

        {/* Bottom-Left (7-8 o'clock): Stacked Assist Boots & GK Saves */}
        {hasBottomLeftEvents && (
          <div
            className={`pointer-events-none absolute -bottom-1 -left-2.5 z-15 flex items-center whitespace-nowrap ${stackOverlap}`}
          >
            <PitchStackedIcons
              count={assists}
              maxVisible={maxStack}
              overlapClass={stackOverlap}
              title={`${assists} Assist${assists > 1 ? 's' : ''}`}
              renderIcon={() => <AssistBootIcon className={badgeSize} />}
            />
            {saves > 0 && (
              <span
                title={`${saves} GK Saves`}
                className="relative inline-flex shrink-0 items-center drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]"
              >
                <KeeperGloveIcon className={badgeSize} />
                <span className="-mt-2.5 -ml-1.5 inline-flex min-w-[12px] items-center justify-center rounded-full bg-white px-[3px] py-[0.5px] font-mono text-[7.5px] leading-none font-black text-zinc-950 ring-1 ring-black/85">
                  {saves}
                </span>
              </span>
            )}
          </div>
        )}

        {/* Bottom-Right (4-5 o'clock): Stacked Goals, Freekicks, Penalties, Own Goals */}
        {hasBottomRightEvents && (
          <div
            className={`pointer-events-none absolute -right-2.5 -bottom-1 z-15 flex items-center whitespace-nowrap ${stackOverlap}`}
          >
            <PitchStackedIcons
              count={goals}
              maxVisible={maxStack}
              overlapClass={stackOverlap}
              title={`${goals} Goal${goals > 1 ? 's' : ''}`}
              renderIcon={() => <FootballGoalIcon className={badgeSize} />}
            />
            <PitchStackedIcons
              count={freekicks}
              maxVisible={maxStack}
              overlapClass={stackOverlap}
              title={`${freekicks} Freekick Goal${freekicks > 1 ? 's' : ''}`}
              renderIcon={() => <FreekickGoalIcon className={badgeSize} />}
            />
            <PitchStackedIcons
              count={pens}
              maxVisible={maxStack}
              overlapClass={stackOverlap}
              title={`${pens} Penalty Goal${pens > 1 ? 's' : ''}`}
              renderIcon={() => <PenaltyGoalIcon className={badgeSize} />}
            />
            <PitchStackedIcons
              count={ownGoals}
              maxVisible={maxStack}
              overlapClass={stackOverlap}
              title={`Own Goal${ownGoals > 1 ? ` ×${ownGoals}` : ''}`}
              renderIcon={() => <OwnGoalIcon className={badgeSize} />}
            />
          </div>
        )}
      </div>

      {/* Crisp Unboxed FotMob Player Name + Number */}
      <span
        className={`mt-1 max-w-full truncate text-center leading-tight font-semibold tracking-tight ${
          isFull ? 'text-[9.5px] sm:text-[10.5px]' : 'text-[10.5px] sm:text-[11px]'
        } ${
          selected
            ? 'rounded-md bg-white px-1.5 py-[1px] text-black'
            : 'text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.95)]'
        }`}
      >
        {player.number ? (
          <span className={selected ? 'mr-0.5 opacity-60' : 'mr-0.5 font-mono text-[8.5px] text-white/65'}>
            {player.number}
          </span>
        ) : null}
        {getShortPlayerName(player.name, isFull)}
      </span>
    </div>
  );

  if (!interactive) {
    return <div className="flex min-w-0 flex-1 justify-center">{inner}</div>;
  }

  return (
    <button
      type="button"
      onClick={() => onSelect?.(player)}
      aria-label={`Edit ${player.name}, rating ${ratingText}`}
      className="flex min-w-0 flex-1 justify-center py-0.5 transition-transform active:scale-95 focus:outline-none"
    >
      {inner}
    </button>
  );
});

function PitchTeamHeaderBar({
  teamName,
  formation,
  avgRating,
  side,
  position,
}: {
  teamName: string;
  formation?: string;
  avgRating: string;
  side: 'home' | 'away';
  position: 'top' | 'bottom';
}) {
  return (
    <div
      className={`flex items-center justify-between gap-2 bg-[#123d23] px-3 py-2 ${
        position === 'top' ? 'border-b border-white/10' : 'border-t border-white/10'
      }`}
    >
      <div className="flex min-w-0 items-center gap-2">
        <span
          className={`h-2.5 w-2.5 shrink-0 rounded-full ${
            side === 'home' ? 'bg-white' : 'bg-sky-400'
          }`}
        />
        <span className="truncate text-xs font-bold text-white">{teamName}</span>
        {formation && (
          <span className="shrink-0 font-mono text-[11px] font-semibold text-white/70">
            {formation}
          </span>
        )}
      </div>
      <span
        className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10.5px] font-extrabold tabular-nums ${getRatingPillTone(
          Number(avgRating),
        )}`}
      >
        {avgRating}
      </span>
    </div>
  );
}

interface SingleTeamPitchProps {
  players: PlayerPredictionEntry[];
  teamName: string;
  formation?: string;
  selectedPlayerKey?: string | null;
  interactive?: boolean;
  fitHeight?: boolean;
  onSelectPlayer?: (player: PlayerPredictionEntry) => void;
}

/**
 * FotMob Vertical Single-Team Half-Pitch (Attackers TOP -> GK BOTTOM).
 */
export function PredictionPitch({
  players,
  teamName,
  formation,
  selectedPlayerKey,
  interactive = false,
  fitHeight = false,
  onSelectPlayer,
}: SingleTeamPitchProps) {
  const rowsTopDown = useMemo(
    () => buildTeamLinesGkToFwd(players, formation, false).reverse(),
    [players, formation],
  );
  const avgRating = useMemo(() => computeAvgRating(players), [players]);
  const teamSide: 'home' | 'away' = players[0]?.team === 'away' ? 'away' : 'home';

  if (players.length === 0) {
    return (
      <div className="flex h-full min-h-[260px] items-center justify-center rounded-2xl border border-white/10 bg-[#14171D] px-5 py-10 text-center text-xs text-white/55">
        No players available for this formation yet.
      </div>
    );
  }

  return (
    <div
      className={`flex w-full flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#164b2b] ${
        fitHeight ? 'h-full min-h-[380px]' : ''
      }`}
    >
      <PitchTeamHeaderBar
        teamName={teamName}
        formation={formation}
        avgRating={avgRating}
        side={teamSide}
        position="top"
      />

      <div className="relative flex flex-1 flex-col">
        {/* Alternating FotMob turf bands */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'repeating-linear-gradient(180deg, rgba(255,255,255,0.03) 0px, rgba(255,255,255,0.03) 40px, rgba(0,0,0,0.06) 40px, rgba(0,0,0,0.06) 80px)',
          }}
        />

        {/* Crisp Half-Pitch Chalk Markings */}
        <svg
          viewBox="0 0 360 440"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          <rect
            x="8"
            y="8"
            width="344"
            height="424"
            rx="6"
            fill="none"
            stroke="rgba(255,255,255,0.25)"
            strokeWidth="1.4"
          />
          <line x1="8" y1="36" x2="352" y2="36" stroke="rgba(255,255,255,0.22)" strokeWidth="1.3" />
          <circle cx="180" cy="36" r="40" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="1.3" />
          <rect x="78" y="330" width="204" height="102" fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="1.4" />
          <rect x="130" y="390" width="100" height="42" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="1.3" />
          <path d="M 142 330 A 40 40 0 0 1 218 330" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="1.3" />
          <circle cx="180" cy="362" r="2.2" fill="rgba(255,255,255,0.3)" />
        </svg>

        {/* Rows (FWD top -> GK bottom) */}
        <div
          className={`relative z-10 flex flex-1 flex-col justify-evenly px-2 py-3 ${
            fitHeight ? 'min-h-0' : 'min-h-[380px] gap-2.5'
          }`}
        >
          {rowsTopDown.map((row, rowIdx) => (
            <div key={`row_${rowIdx}`} className="flex w-full items-center justify-evenly gap-1">
              {row.map((player) => {
                const key = `${player.team}_${player.id}`;
                return (
                  <PitchPlayerNode
                    key={key}
                    player={player}
                    selected={selectedPlayerKey === key}
                    interactive={interactive}
                    onSelect={onSelectPlayer}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

interface DualVerticalPitchProps {
  homePlayers: PlayerPredictionEntry[];
  awayPlayers: PlayerPredictionEntry[];
  homeName: string;
  awayName: string;
  homeFormation?: string;
  awayFormation?: string;
  selectedPlayerKey?: string | null;
  interactive?: boolean;
  onSelectPlayer?: (player: PlayerPredictionEntry) => void;
}

/**
 * Authentic FotMob Full-Match Vertical Stadium Pitch:
 * Clean Home header ABOVE pitch + 620px spacious 11v11 vertical pitch + Clean Away header BELOW pitch.
 * Guarantees zero overlap between strikers in the center circle or defenders/GKs at the ends.
 */
export function DualVerticalPitch({
  homePlayers,
  awayPlayers,
  homeName,
  awayName,
  homeFormation,
  awayFormation,
  selectedPlayerKey,
  interactive = false,
  onSelectPlayer,
}: DualVerticalPitchProps) {
  // Home team faces DOWN toward center, so their left/right mirrors viewer's perspective
  const homeRowsTopDown = useMemo(
    () => buildTeamLinesGkToFwd(homePlayers, homeFormation, true),
    [homePlayers, homeFormation],
  );
  // Away team faces UP toward center, so their left/right matches viewer left/right
  const awayRowsTopDown = useMemo(
    () => buildTeamLinesGkToFwd(awayPlayers, awayFormation, false).reverse(),
    [awayPlayers, awayFormation],
  );

  const homeAvg = useMemo(() => computeAvgRating(homePlayers), [homePlayers]);
  const awayAvg = useMemo(() => computeAvgRating(awayPlayers), [awayPlayers]);

  if (homePlayers.length === 0 && awayPlayers.length === 0) {
    return (
      <div className="flex h-full min-h-[260px] items-center justify-center rounded-2xl border border-white/10 bg-[#14171D] px-5 py-10 text-center text-xs text-white/55">
        No players available yet.
      </div>
    );
  }

  return (
    <div className="flex w-full flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#164b2b]">
      {/* Home Team Header Bar cleanly above grass */}
      <PitchTeamHeaderBar
        teamName={homeName}
        formation={homeFormation}
        avgRating={homeAvg}
        side="home"
        position="top"
      />

      {/* Spacious Full-Match Vertical Pitch (310px+ per half -> zero row collisions) */}
      <div className="relative flex h-[620px] w-full flex-col sm:h-[690px]">
        {/* Alternating FotMob grass bands */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'repeating-linear-gradient(180deg, rgba(255,255,255,0.028) 0px, rgba(255,255,255,0.028) 44px, rgba(0,0,0,0.055) 44px, rgba(0,0,0,0.055) 88px)',
          }}
        />

        {/* Crisp Stadium Pitch Markings */}
        <svg
          viewBox="0 0 360 720"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          <rect
            x="8"
            y="8"
            width="344"
            height="704"
            rx="6"
            fill="none"
            stroke="rgba(255,255,255,0.24)"
            strokeWidth="1.4"
          />
          {/* Halfway line & center circle */}
          <line x1="8" y1="360" x2="352" y2="360" stroke="rgba(255,255,255,0.26)" strokeWidth="1.5" />
          <circle cx="180" cy="360" r="46" fill="none" stroke="rgba(255,255,255,0.24)" strokeWidth="1.4" />
          <circle cx="180" cy="360" r="2.5" fill="rgba(255,255,255,0.35)" />
          {/* Top (Home) penalty box */}
          <rect x="82" y="8" width="196" height="84" fill="none" stroke="rgba(255,255,255,0.24)" strokeWidth="1.4" />
          <rect x="130" y="8" width="100" height="34" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="1.3" />
          <path d="M 144 92 A 38 38 0 0 0 216 92" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="1.3" />
          <circle cx="180" cy="64" r="2" fill="rgba(255,255,255,0.3)" />
          {/* Bottom (Away) penalty box */}
          <rect x="82" y="628" width="196" height="84" fill="none" stroke="rgba(255,255,255,0.24)" strokeWidth="1.4" />
          <rect x="130" y="678" width="100" height="34" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="1.3" />
          <path d="M 144 628 A 38 38 0 0 1 216 628" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="1.3" />
          <circle cx="180" cy="656" r="2" fill="rgba(255,255,255,0.3)" />
        </svg>

        {/* Top Half: Home XI (GK at top -> FWD well above halfway line) */}
        <div className="relative z-10 flex min-h-0 flex-1 flex-col justify-evenly px-1.5 pt-2.5 pb-4">
          {homeRowsTopDown.map((row, rowIdx) => (
            <div key={`hr_${rowIdx}`} className="flex w-full items-center justify-evenly gap-0.5">
              {row.map((player) => {
                const key = `${player.team}_${player.id}`;
                return (
                  <PitchPlayerNode
                    key={key}
                    player={player}
                    density="full"
                    selected={selectedPlayerKey === key}
                    interactive={interactive}
                    onSelect={onSelectPlayer}
                  />
                );
              })}
            </div>
          ))}
        </div>

        {/* Bottom Half: Away XI (FWD well below halfway line -> GK at bottom) */}
        <div className="relative z-10 flex min-h-0 flex-1 flex-col justify-evenly px-1.5 pt-4 pb-2.5">
          {awayRowsTopDown.map((row, rowIdx) => (
            <div key={`ar_${rowIdx}`} className="flex w-full items-center justify-evenly gap-0.5">
              {row.map((player) => {
                const key = `${player.team}_${player.id}`;
                return (
                  <PitchPlayerNode
                    key={key}
                    player={player}
                    density="full"
                    selected={selectedPlayerKey === key}
                    interactive={interactive}
                    onSelect={onSelectPlayer}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Away Team Header Bar cleanly below grass */}
      <PitchTeamHeaderBar
        teamName={awayName}
        formation={awayFormation}
        avgRating={awayAvg}
        side="away"
        position="bottom"
      />
    </div>
  );
}
