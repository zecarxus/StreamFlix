import { Check, ChevronDown, Eye, Loader2, Lock, Minus, Plus, Target, Users, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  GoalEventTag,
  MatchPredictionEntry,
  PredictedGoalEvent,
  SportsMatchItem,
} from '../types';
import {
  formatGoalEventBadge,
  GOAL_EVENT_TYPE_OPTIONS,
  sanitizeGoalScorers,
} from '../utils/watchExtras';

interface MatchPredictionModalProps {
  match: SportsMatchItem | null;
  initialTab?: 'circle' | 'edit';
  savedPrediction?: MatchPredictionEntry;
  friendPredictions: MatchPredictionEntry[];
  canPredict: boolean;
  onSavePrediction?: (
    match: SportsMatchItem,
    homeScore: number,
    awayScore: number,
    goalScorers?: PredictedGoalEvent[],
  ) => void | Promise<{ ok: boolean; error?: string } | void>;
  onClose: () => void;
}

export function MatchPredictionModal({
  match,
  initialTab = 'circle',
  savedPrediction,
  friendPredictions,
  canPredict,
  onSavePrediction,
  onClose,
}: MatchPredictionModalProps) {
  const [tab, setTab] = useState<'circle' | 'edit'>(initialTab);
  const [homeScore, setHomeScore] = useState(savedPrediction?.homeScore ?? 1);
  const [awayScore, setAwayScore] = useState(savedPrediction?.awayScore ?? 1);
  const [scorers, setScorers] = useState<PredictedGoalEvent[]>(
    savedPrediction?.goalScorers ? [...savedPrediction.goalScorers] : [],
  );
  const [playerInput, setPlayerInput] = useState('');
  const [assistInput, setAssistInput] = useState('');
  const [minInput, setMinInput] = useState('');
  const [team, setTeam] = useState<'home' | 'away'>('home');
  const [tag, setTag] = useState<GoalEventTag>('G');
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const lastOpenedKeyRef = useRef<string | null>(null);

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
    setScorers(savedPrediction?.goalScorers ? [...savedPrediction.goalScorers] : []);
    setPlayerInput('');
    setAssistInput('');
    setMinInput('');
    setTeam('home');
    setTag('G');
    setSaving(false);
    setSaveNotice(null);
  }, [match, initialTab, savedPrediction]);

  useEffect(() => {
    if (!match) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [match, onClose]);

  if (!match) return null;

  const isUpcoming = match.status === 'upcoming';
  const isFinished = match.status === 'finished';
  const hasActualScore =
    typeof match.homeScore === 'number' && typeof match.awayScore === 'number';

  const combinedCalls: Array<MatchPredictionEntry & { isMine?: boolean }> = [];
  if (savedPrediction) {
    combinedCalls.push({ ...savedPrediction, isMine: true });
  }
  for (const fp of friendPredictions) {
    if (savedPrediction && fp.ownerId === savedPrediction.ownerId) continue;
    combinedCalls.push({ ...fp, isMine: false });
  }

  combinedCalls.sort((a, b) => {
    const aHit = a.isHit ? 1 : 0;
    const bHit = b.isHit ? 1 : 0;
    if (aHit !== bHit) return bHit - aHit;
    if (a.isMine && !b.isMine) return -1;
    if (!a.isMine && b.isMine) return 1;
    return (b.updatedAtMs || 0) - (a.updatedAtMs || 0);
  });

  const handleAddScorer = () => {
    const player = playerInput.trim().slice(0, 40);
    if (!player || scorers.length >= 10) return;
    const assist = assistInput.trim().slice(0, 40);
    const next = sanitizeGoalScorers([
      ...scorers,
      {
        player,
        minute: minInput.trim().slice(0, 12),
        team,
        tag,
        ...(assist ? { assist } : {}),
      },
    ]);
    setScorers(next);
    setPlayerInput('');
    setAssistInput('');
    setMinInput('');
  };

  const handleSave = async () => {
    if (!onSavePrediction || !isUpcoming || saving) return;
    setSaving(true);
    setSaveNotice(null);
    try {
      const result = await onSavePrediction(match, homeScore, awayScore, scorers);
      if (result && !result.ok) {
        setSaveNotice({
          type: 'err',
          text: result.error || 'Saved locally, but could not sync to friends right now.',
        });
      } else {
        setSaveNotice({ type: 'ok', text: 'Prediction saved!' });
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

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Match predictions for ${match.homeTeam} vs ${match.awayTeam}`}
      onClick={onClose}
    >
      <div
        className="sv-sheet-up flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-[#3E2B6B] bg-[#120D21] text-white shadow-2xl sm:max-w-lg sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header with clear Cross button */}
        <div className="flex items-start justify-between gap-3 border-b border-[#2E1F52] px-5 pt-4 pb-3.5">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-purple-300/80">
              <span>{match.competition || 'Match Predictions'}</span>
              {hasActualScore && (match.status === 'live' || isFinished) && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono font-semibold text-white tabular-nums">
                    {isFinished ? 'FT' : match.statusText || 'LIVE'} {match.homeScore}–{match.awayScore}
                  </span>
                </>
              )}
            </div>
            <h2 className="mt-1 truncate font-display text-base font-bold text-white sm:text-lg">
              {match.homeTeam} vs {match.awayTeam}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close predictions popup"
            title="Close"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#3E2B6B] bg-[#1B1233] text-purple-200 transition hover:border-[#A855F7] hover:bg-[#2A1B4D] hover:text-white active:scale-95"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Clean 2-Tab Navigation */}
        <div className="border-b border-[#2E1F52] bg-[#0E0A1B]/70 px-5 py-2.5">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-black/45 p-1">
            <button
              type="button"
              onClick={() => setTab('circle')}
              className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                tab === 'circle'
                  ? 'bg-[#A855F7] text-white shadow-sm'
                  : 'text-purple-200/75 hover:text-white'
              }`}
            >
              <Users className="h-3.5 w-3.5 shrink-0" />
              <span>
                Everyone ({combinedCalls.length})
              </span>
            </button>

            <button
              type="button"
              onClick={() => setTab('edit')}
              className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                tab === 'edit'
                  ? 'bg-[#A855F7] text-white shadow-sm'
                  : 'text-purple-200/75 hover:text-white'
              }`}
            >
              {isUpcoming ? (
                <Target className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <Lock className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>{savedPrediction ? 'Edit Your Call' : 'Make Your Call'}</span>
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {saveNotice && (
            <div
              className={`mb-3 flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
                saveNotice.type === 'ok'
                  ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200'
                  : 'border-amber-400/45 bg-amber-500/15 text-amber-200'
              }`}
            >
              <span>{saveNotice.text}</span>
              <button
                type="button"
                onClick={() => setSaveNotice(null)}
                aria-label="Dismiss message"
                className="shrink-0 opacity-75 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {tab === 'circle' ? (
            combinedCalls.length === 0 ? (
              <div className="py-10 text-center">
                <Users className="mx-auto h-8 w-8 text-purple-300/45" />
                <p className="mt-3 text-sm font-semibold text-white">
                  No predictions on this match yet
                </p>
                <p className="mt-1 text-xs text-purple-200/65">
                  Lock in a final score and goalscorers for your friends to see.
                </p>
                {canPredict && isUpcoming && (
                  <button
                    type="button"
                    onClick={() => setTab('edit')}
                    className="mt-4 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#A855F7] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#C084FC]"
                  >
                    <Target className="h-3.5 w-3.5" />
                    <span>Make the First Call</span>
                  </button>
                )}
              </div>
            ) : (
              <ul className="divide-y divide-[#2E1F52]">
                {combinedCalls.map((entry) => {
                  const resolved =
                    typeof entry.actualHomeScore === 'number' &&
                    typeof entry.actualAwayScore === 'number';
                  const exactHit =
                    entry.isHit === true ||
                    (resolved &&
                      entry.homeScore === entry.actualHomeScore &&
                      entry.awayScore === entry.actualAwayScore);
                  const displayHandle = entry.isMine
                    ? entry.ownerUsername && entry.ownerUsername !== 'you'
                      ? `@${entry.ownerUsername} (You)`
                      : 'You'
                    : `@${entry.ownerUsername}`;

                  return (
                    <li
                      key={`${entry.ownerId}_${entry.matchId}`}
                      className="py-3.5 first:pt-1 last:pb-1"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold uppercase ${
                              entry.isMine
                                ? 'bg-[#A855F7]/25 text-purple-200'
                                : 'bg-sky-500/20 text-sky-200'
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
                                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-300">
                                  <Eye className="h-3 w-3 shrink-0" />
                                  <span>The Psychic</span>
                                </span>
                              )}
                            </div>
                            {resolved && (
                              <div className="mt-0.5 font-mono text-[11px] text-purple-300/75 tabular-nums">
                                {exactHit
                                  ? `Exact score hit · FT ${entry.actualHomeScore}–${entry.actualAwayScore}`
                                  : `Final score FT ${entry.actualHomeScore}–${entry.actualAwayScore}`}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="shrink-0 text-right font-mono text-lg font-extrabold text-white tabular-nums">
                          {entry.homeScore} – {entry.awayScore}
                        </div>
                      </div>

                      {entry.goalScorers && entry.goalScorers.length > 0 && (
                        <div className="mt-2 pl-10 text-xs text-purple-200/85">
                          {entry.goalScorers.map((ev, idx) => (
                            <span key={`${entry.ownerId}_sc_${idx}`}>
                              {idx > 0 && (
                                <span aria-hidden="true" className="mx-1.5 text-purple-400/50">
                                  ·
                                </span>
                              )}
                              <span
                                className={
                                  ev.tag === 'HT' || ev.tag === 'Brace'
                                    ? 'font-semibold text-amber-300'
                                    : ev.tag === 'OG'
                                      ? 'font-semibold text-rose-300'
                                      : ev.team === 'away'
                                        ? 'text-sky-300'
                                        : 'text-purple-100'
                                }
                              >
                                {formatGoalEventBadge(ev)}
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )
          ) : !canPredict || !isUpcoming ? (
            <div className="py-8 text-center">
              <Lock className="mx-auto h-7 w-7 text-purple-300/60" />
              <p className="mt-2.5 text-sm font-semibold text-white">
                Predictions are locked for this match
              </p>
              <p className="mt-1 text-xs text-purple-200/70">
                {savedPrediction
                  ? `Your locked call: ${savedPrediction.homeScore}–${savedPrediction.awayScore}.`
                  : 'Score predictions close once kickoff begins.'}
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Scoreline Stepper Row */}
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                <div className="flex flex-col items-center gap-2 text-center">
                  <span className="line-clamp-1 text-xs font-semibold text-purple-100">
                    {match.homeTeam}
                  </span>
                  <div className="inline-flex items-center gap-1 rounded-xl border border-[#3E2B6B] bg-[#0B0714] p-1 font-mono">
                    <button
                      type="button"
                      onClick={() => setHomeScore((v) => Math.max(0, v - 1))}
                      aria-label="Decrease home score"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-purple-200 transition hover:bg-white/10"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="w-7 text-center text-lg font-extrabold text-white tabular-nums">
                      {homeScore}
                    </span>
                    <button
                      type="button"
                      onClick={() => setHomeScore((v) => Math.min(20, v + 1))}
                      aria-label="Increase home score"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-purple-200 transition hover:bg-white/10"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <span className="pt-5 font-mono text-base font-bold text-purple-300/60">–</span>

                <div className="flex flex-col items-center gap-2 text-center">
                  <span className="line-clamp-1 text-xs font-semibold text-purple-100">
                    {match.awayTeam}
                  </span>
                  <div className="inline-flex items-center gap-1 rounded-xl border border-[#3E2B6B] bg-[#0B0714] p-1 font-mono">
                    <button
                      type="button"
                      onClick={() => setAwayScore((v) => Math.max(0, v - 1))}
                      aria-label="Decrease away score"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-purple-200 transition hover:bg-white/10"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="w-7 text-center text-lg font-extrabold text-white tabular-nums">
                      {awayScore}
                    </span>
                    <button
                      type="button"
                      onClick={() => setAwayScore((v) => Math.min(20, v + 1))}
                      aria-label="Increase away score"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-purple-200 transition hover:bg-white/10"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Goalscorers & Minutes Builder */}
              <div className="space-y-3 border-t border-[#2E1F52] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-purple-200">
                    Goalscorers &amp; minutes ({scorers.length}/10)
                  </span>
                  <div className="inline-flex rounded-lg border border-[#3E2B6B] bg-[#0B0714] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setTeam('home')}
                      className={`max-w-[115px] truncate rounded-md px-2.5 py-1 font-semibold transition ${
                        team === 'home'
                          ? 'bg-[#A855F7] text-white'
                          : 'text-purple-200/70 hover:text-white'
                      }`}
                    >
                      {match.homeTeam}
                    </button>
                    <button
                      type="button"
                      onClick={() => setTeam('away')}
                      className={`max-w-[115px] truncate rounded-md px-2.5 py-1 font-semibold transition ${
                        team === 'away'
                          ? 'bg-sky-500 text-white'
                          : 'text-purple-200/70 hover:text-white'
                      }`}
                    >
                      {match.awayTeam}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-[1fr_92px] gap-2">
                  <input
                    type="text"
                    value={playerInput}
                    onChange={(e) => setPlayerInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddScorer();
                      }
                    }}
                    placeholder="Scorer (e.g. Ronaldo)"
                    maxLength={40}
                    className="min-h-[40px] min-w-0 rounded-xl border border-[#3E2B6B] bg-[#0B0714] px-3 py-2 text-xs text-white placeholder-purple-300/45 outline-none focus:border-[#A855F7]"
                  />
                  <input
                    type="text"
                    value={minInput}
                    onChange={(e) => setMinInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddScorer();
                      }
                    }}
                    placeholder="Min (67')"
                    maxLength={12}
                    className="min-h-[40px] rounded-xl border border-[#3E2B6B] bg-[#0B0714] px-3 py-2 font-mono text-xs text-white placeholder-purple-300/45 outline-none focus:border-[#A855F7]"
                  />
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="relative">
                    <select
                      value={tag}
                      onChange={(e) => setTag(e.target.value as GoalEventTag)}
                      aria-label="Goal type"
                      className="min-h-[40px] w-full appearance-none rounded-xl border border-[#3E2B6B] bg-[#0B0714] py-2 pr-9 pl-3 text-xs font-medium text-white outline-none focus:border-[#A855F7]"
                    >
                      {GOAL_EVENT_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id} className="bg-[#120D21] text-white">
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-purple-300/75" />
                  </div>

                  <input
                    type="text"
                    value={assistInput}
                    onChange={(e) => setAssistInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddScorer();
                      }
                    }}
                    placeholder={
                      tag === 'P' || tag === 'OG'
                        ? 'Assist (optional / N/A)'
                        : 'Assist by (optional)'
                    }
                    maxLength={40}
                    className="min-h-[40px] min-w-0 rounded-xl border border-[#3E2B6B] bg-[#0B0714] px-3 py-2 text-xs text-white placeholder-purple-300/45 outline-none focus:border-[#A855F7]"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleAddScorer}
                  disabled={!playerInput.trim() || scorers.length >= 10}
                  className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#A855F7]/60 bg-[#A855F7]/20 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#A855F7] disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Goal Event</span>
                </button>

                {scorers.length > 0 && (
                  <ul className="divide-y divide-[#2E1F52] rounded-xl border border-[#2E1F52] bg-[#0B0714]/70">
                    {scorers.map((ev, idx) => (
                      <li
                        key={`${ev.player}_${ev.minute}_${idx}`}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <span className="truncate font-medium text-white">
                          <span className="mr-2 text-[11px] text-purple-300/75">
                            {ev.team === 'home' ? match.homeTeam : match.awayTeam}
                          </span>
                          <span
                            className={
                              ev.tag === 'HT' || ev.tag === 'Brace'
                                ? 'font-bold text-amber-300'
                                : ev.tag === 'OG'
                                  ? 'font-semibold text-rose-300'
                                  : ''
                            }
                          >
                            {formatGoalEventBadge(ev)}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setScorers((prev) => prev.filter((_, i) => i !== idx))}
                          aria-label={`Remove ${ev.player}`}
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-purple-300/75 transition hover:bg-white/10 hover:text-white"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer Action Bar when editing */}
        {tab === 'edit' && canPredict && isUpcoming && (
          <div className="flex items-center justify-end gap-2.5 border-t border-[#2E1F52] bg-[#0E0A1B] px-5 py-3.5">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] rounded-xl border border-[#3E2B6B] px-4 py-2 text-xs font-semibold text-purple-200 transition hover:text-white"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#A855F7] px-5 py-2 text-xs font-bold text-white transition hover:bg-[#C084FC] disabled:opacity-65"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Check className="h-4 w-4" />
              )}
              <span>{saving ? 'Saving…' : 'Save Prediction'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
