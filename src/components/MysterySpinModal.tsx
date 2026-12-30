import {
  Bookmark,
  Clapperboard,
  Dices,
  Loader2,
  Play,
  RotateCw,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CatalogItem, CatalogResponse, CatalogSourceId, HistoryEntry } from '../types';
import { playSpinTick, playWinChime } from '../utils/funSounds';
import { tryFetchStaticCatalog } from '../utils/staticCatalog';

interface MysterySpinModalProps {
  isOpen: boolean;
  initialSource: CatalogSourceId;
  seedItems: CatalogItem[];
  history?: HistoryEntry[];
  watchLaterTitles?: string[];
  onClose: () => void;
  onWatch: (item: CatalogItem) => void;
  onToggleWatchLater: (item: CatalogItem) => void;
  watchLaterUrls: Set<string>;
}

const RECENT_SPINS_STORAGE_KEY = 'sv_recent_mystery_spins_v1';

const MOOD_GENRES = [
  { id: 'any', label: 'Random' },
  { id: 'action', label: 'Action' },
  { id: 'comedy', label: 'Comedy' },
  { id: 'thriller', label: 'Thriller' },
  { id: 'sci-fi', label: 'Sci-Fi' },
  { id: 'horror', label: 'Horror' },
  { id: 'drama', label: 'Drama' },
] as const;

function loadRecentSpins(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_SPINS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string').slice(0, 40)
      : [];
  } catch {
    return [];
  }
}

function saveRecentSpins(items: string[]): void {
  try {
    window.localStorage.setItem(RECENT_SPINS_STORAGE_KEY, JSON.stringify(items.slice(0, 40)));
  } catch {
    // Ignore storage quota errors
  }
}

function shuffleItems<T>(list: T[]): T[] {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function normalizeTitleKey(title: string): string {
  return title.trim().toLowerCase().replace(/\s+/g, ' ');
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit | undefined,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

export function MysterySpinModal({
  isOpen,
  initialSource,
  seedItems,
  history = [],
  watchLaterTitles = [],
  onClose,
  onWatch,
  onToggleWatchLater,
  watchLaterUrls,
}: MysterySpinModalProps) {
  const [sourceChoice, setSourceChoice] = useState<'horizon' | 'sodium'>(
    initialSource === 'sodium' ? 'sodium' : 'horizon',
  );
  const [kindChoice, setKindChoice] = useState<'all' | 'movie' | 'series'>('all');
  const [mood, setMood] = useState<string>('any');
  const [spinning, setSpinning] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [displayItem, setDisplayItem] = useState<CatalogItem | null>(null);
  const [winner, setWinner] = useState<CatalogItem | null>(null);
  const [pickMeta, setPickMeta] = useState<{ reason: string; tasteTag: string } | null>(null);
  const [spinError, setSpinError] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);
  const recentSpinsRef = useRef<string[]>(loadRecentSpins());
  const spinPageCursorRef = useRef<number>(Math.floor(Math.random() * 6));
  const spinPageCacheRef = useRef<Map<string, { items: CatalogItem[]; at: number }>>(new Map());

  useEffect(() => {
    if (isOpen && (initialSource === 'horizon' || initialSource === 'sodium')) {
      setSourceChoice(initialSource);
    }
  }, [isOpen, initialSource]);

  const historyTitles = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const entry of history) {
      const title = entry.pageTitle?.trim();
      if (!title) continue;
      const key = normalizeTitleKey(title);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(title);
      if (out.length >= 20) break;
    }
    return out;
  }, [history]);

  const historySet = useMemo(
    () => new Set(historyTitles.map((t) => normalizeTitleKey(t))),
    [historyTitles],
  );

  useEffect(() => {
    if (!isOpen && timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const rememberWinner = (item: CatalogItem) => {
    const key = normalizeTitleKey(item.title);
    const updated = [key, ...recentSpinsRef.current.filter((x) => x !== key)].slice(0, 40);
    recentSpinsRef.current = updated;
    saveRecentSpins(updated);
  };

  const getFreshPool = (pool: CatalogItem[]): CatalogItem[] => {
    const recentSet = new Set(recentSpinsRef.current);
    const unwatchedAndFresh = pool.filter((item) => {
      const key = normalizeTitleKey(item.title);
      return !recentSet.has(key) && !historySet.has(key);
    });
    if (unwatchedAndFresh.length > 0) return shuffleItems(unwatchedAndFresh);

    const notLastFew = pool.filter(
      (item) => !recentSpinsRef.current.slice(0, 6).includes(normalizeTitleKey(item.title)),
    );
    if (notLastFew.length > 0) return shuffleItems(notLastFew);

    return shuffleItems(pool);
  };

  const runSpinAnimation = (animPool: CatalogItem[], target: CatalogItem | undefined) => {
    if (animPool.length === 0 || !target) {
      setSpinning(false);
      setSpinError('No titles found for that filter. Try "Random" mood!');
      return;
    }
    rememberWinner(target);
    let step = 0;
    const totalSteps = 16;
    setWinner(null);
    setSpinning(true);

    const tick = () => {
      step += 1;
      if (step >= totalSteps) {
        setDisplayItem(target);
        setWinner(target);
        setSpinning(false);
        playWinChime();
        return;
      }
      const randomPick = animPool[Math.floor(Math.random() * animPool.length)];
      setDisplayItem(randomPick);
      playSpinTick();
      const delay = 50 + Math.pow(step / totalSteps, 2.1) * 230;
      timerRef.current = window.setTimeout(tick, delay);
    };
    tick();
  };

  const fetchCatalogPage = async (pageNum: number): Promise<CatalogItem[]> => {
    const params = new URLSearchParams({
      source: sourceChoice,
      page: String(pageNum),
      category: kindChoice === 'all' ? 'latest' : kindChoice,
    });
    if (mood !== 'any') params.set('genre', mood);
    const cacheKey = params.toString();
    const cached = spinPageCacheRef.current.get(cacheKey);
    if (cached && Date.now() - cached.at < 5 * 60_000) {
      return cached.items;
    }

    try {
      if (mood === 'any' && kindChoice === 'all' && pageNum >= 1 && pageNum <= 4) {
        const staticPage = await tryFetchStaticCatalog({
          source: sourceChoice,
          category: 'latest',
          page: pageNum,
        });
        if (staticPage && Array.isArray(staticPage.items) && staticPage.items.length > 0) {
          spinPageCacheRef.current.set(cacheKey, { items: staticPage.items, at: Date.now() });
          return staticPage.items;
        }
      }
      const res = await fetchWithTimeout(`/api/catalog?${cacheKey}`, undefined, 5500);
      if (res.ok) {
        const data = (await res.json()) as CatalogResponse;
        const items = Array.isArray(data.items) ? data.items : [];
        if (items.length > 0) {
          if (spinPageCacheRef.current.size >= 24) {
            const oldestKey = spinPageCacheRef.current.keys().next().value;
            if (oldestKey !== undefined) spinPageCacheRef.current.delete(oldestKey);
          }
          spinPageCacheRef.current.set(cacheKey, { items, at: Date.now() });
        }
        return items;
      }
    } catch {
      // Fallback handled below
    }
    return [];
  };

  const fetchCandidatePool = async (): Promise<CatalogItem[]> => {
    spinPageCursorRef.current = (spinPageCursorRef.current + 1) % 6;
    const primaryPage = spinPageCursorRef.current + 1;
    const fallback = seedItems.filter(
      (x) => (kindChoice === 'all' || x.kind === kindChoice) && x.source === sourceChoice,
    );
    const pageA = await fetchCatalogPage(primaryPage);
    // Only fetch a second page if the first page + seed items are too small for variety
    const pageB =
      pageA.length + fallback.length < 18
        ? await fetchCatalogPage(((spinPageCursorRef.current + 2) % 6) + 1)
        : [];

    const anySeed = seedItems.filter((x) => kindChoice === 'all' || x.kind === kindChoice);
    const combined = [
      ...pageA,
      ...pageB,
      ...fallback,
      ...(pageA.length === 0 && pageB.length === 0 && fallback.length === 0 ? anySeed : []),
    ];

    const seenKeys = new Set<string>();
    return combined.filter((item) => {
      const key = normalizeTitleKey(item.title || item.id);
      if (!item.id || !key || seenKeys.has(key)) return false;
      seenKeys.add(key);
      return true;
    });
  };

  const handleSpin = async () => {
    if (spinning || fetching) return;
    setSpinError(null);
    setPickMeta(null);
    setFetching(true);

    try {
      const rawPool = await fetchCandidatePool();
      const freshPool = getFreshPool(rawPool);
      const animPool = rawPool.length > 0 ? rawPool : freshPool;

      if (freshPool.length === 0) {
        setFetching(false);
        runSpinAnimation(seedItems, seedItems[Math.floor(Math.random() * seedItems.length)]);
        return;
      }

      // Send shuffled unseen candidates + excludeTitles so recommender never repeats Ramayana/recent rolls
      let chosen: CatalogItem | undefined;
      try {
        const candidates = freshPool.slice(0, 24).map((item) => ({
          id: item.id,
          title: item.title,
          subtitle: item.subtitle,
          kind: item.kind,
        }));
        const recRes = await fetchWithTimeout(
          '/api/spin-recommend',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              historyTitles,
              watchLaterTitles: watchLaterTitles.slice(0, 12),
              excludeTitles: recentSpinsRef.current.slice(0, 35),
              mood,
              kind: kindChoice,
              candidates,
            }),
          },
          7500,
        );
        if (recRes.ok) {
          const payload = (await recRes.json().catch(() => ({}))) as {
            chosenId?: string;
            reason?: string;
            tasteTag?: string;
          };
          if (payload.chosenId) {
            chosen = freshPool.find((item) => item.id === payload.chosenId);
            if (chosen && payload.reason) {
              setPickMeta({
                reason: payload.reason,
                tasteTag: payload.tasteTag || 'Random Pick',
              });
            }
          }
        }
      } catch {
        // Fallback to shuffled local fresh roll cleanly
      }

      const finalWinner = chosen || freshPool[Math.floor(Math.random() * freshPool.length)];
      setFetching(false);
      runSpinAnimation(animPool, finalWinner);
    } catch {
      setFetching(false);
      const fallbackFresh = getFreshPool(seedItems);
      runSpinAnimation(seedItems, fallbackFresh[0]);
    }
  };

  const active = winner || displayItem;
  const saved = active ? watchLaterUrls.has(active.pageUrl) : false;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Mystery Spin random picker"
    >
      <div
        className="sv-glass sv-sheet-up relative w-full max-w-md overflow-hidden rounded-3xl border border-[var(--sv-border)] p-5 shadow-2xl sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--sv-accent-soft)] text-[var(--sv-accent)]">
              <Dices className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-base font-bold text-[var(--sv-text)]">
                Mystery Spin
              </h2>
              <p className="text-[11px] text-[var(--sv-muted)]">
                {historyTitles.length > 0
                  ? 'Smart random roll tuned to your watch taste.'
                  : "Can't pick? Spin a random match."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[var(--sv-border)] p-1.5 text-[var(--sv-muted)] hover:text-[var(--sv-text)]"
            aria-label="Close Mystery Spin"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Source & Kind Switchers */}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--sv-border)] bg-[var(--sv-bg)]/80 p-1">
            {(['horizon', 'sodium'] as const).map((src) => (
              <button
                key={src}
                type="button"
                onClick={() => setSourceChoice(src)}
                className={`rounded-lg py-1.5 text-xs font-semibold capitalize transition ${
                  sourceChoice === src
                    ? 'bg-[var(--sv-accent)] text-[var(--sv-accent-fg)]'
                    : 'text-[var(--sv-muted)] hover:text-[var(--sv-text)]'
                }`}
              >
                {src}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--sv-border)] bg-[var(--sv-bg)]/80 p-1">
            {(['all', 'movie', 'series'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKindChoice(k)}
                className={`rounded-lg py-1.5 text-[11px] font-semibold capitalize transition ${
                  kindChoice === k
                    ? 'bg-[var(--sv-accent)] text-[var(--sv-accent-fg)]'
                    : 'text-[var(--sv-muted)] hover:text-[var(--sv-text)]'
                }`}
              >
                {k === 'all' ? 'All' : k === 'movie' ? 'Film' : 'Show'}
              </button>
            ))}
          </div>
        </div>

        {/* Mood Strip */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {MOOD_GENRES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMood(m.id)}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                mood === m.id
                  ? 'border-[var(--sv-accent)] bg-[var(--sv-accent-soft)] text-[var(--sv-text)]'
                  : 'border-[var(--sv-border)] bg-[var(--sv-bg)]/70 text-[var(--sv-muted)] hover:text-[var(--sv-text)]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Roulette Reveal Card */}
        <div
          className={`mt-4 flex min-h-[164px] items-center gap-4 rounded-2xl border p-3.5 transition-all ${
            winner
              ? 'border-[var(--sv-accent)] bg-[var(--sv-accent-soft)]/50 shadow-[0_0_28px_-10px_var(--sv-accent)]'
              : 'border-[var(--sv-border)] bg-[var(--sv-bg)]/80'
          }`}
        >
          {active ? (
            <>
              <div className="relative h-36 w-24 shrink-0 overflow-hidden rounded-xl border border-[var(--sv-border)] bg-[var(--sv-surface)]">
                {active.posterUrl ? (
                  <img
                    src={active.posterUrl}
                    alt={active.title}
                    referrerPolicy="no-referrer"
                    className={`h-full w-full object-cover transition duration-200 ${
                      spinning ? 'blur-[1.5px] scale-105' : ''
                    }`}
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-[var(--sv-muted)]">
                    <Clapperboard className="h-7 w-7 opacity-60" />
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-2">
                {winner && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--sv-accent)] px-2 py-0.5 font-mono text-[10px] font-bold text-[var(--sv-accent-fg)]">
                      <Sparkles className="h-3 w-3" />
                      <span>{pickMeta ? pickMeta.tasteTag : 'Winner!'}</span>
                    </span>
                  </div>
                )}
                <h3 className="line-clamp-2 font-display text-base font-bold text-[var(--sv-text)]">
                  {active.title}
                </h3>
                <p className="truncate font-mono text-[11px] text-[var(--sv-muted)]">
                  {active.subtitle || (active.kind === 'series' ? 'Series' : 'Movie')}
                </p>
                {winner && pickMeta && (
                  <p className="line-clamp-2 text-[11px] leading-snug text-[var(--sv-text)]/85">
                    {pickMeta.reason}
                  </p>
                )}

                {winner && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        onWatch(winner);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--sv-accent)] px-3.5 py-2 text-xs font-semibold text-[var(--sv-accent-fg)] transition hover:bg-[var(--sv-accent-hover)] active:scale-[0.97]"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      <span>Watch</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleWatchLater(winner)}
                      className={`inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-medium transition active:scale-[0.97] ${
                        saved
                          ? 'border-[var(--sv-accent)] bg-[var(--sv-accent-soft)] text-[var(--sv-accent)]'
                          : 'border-[var(--sv-border)] bg-[var(--sv-surface)] text-[var(--sv-text)] hover:border-[var(--sv-accent)]'
                      }`}
                    >
                      <Bookmark className={`h-3.5 w-3.5 ${saved ? 'fill-current' : ''}`} />
                      <span>{saved ? 'Saved' : 'Later'}</span>
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="w-full py-6 text-center">
              <Dices className="mx-auto h-9 w-9 text-[var(--sv-accent)]/70" />
              <p className="mt-2 text-xs text-[var(--sv-muted)]">
                Tap Spin Random to pull a fresh pick from{' '}
                <span className="font-semibold capitalize text-[var(--sv-text)]">
                  {sourceChoice}
                </span>
                .
              </p>
            </div>
          )}
        </div>

        {spinError && <p className="mt-2 text-center text-xs text-red-400">{spinError}</p>}

        <button
          type="button"
          disabled={spinning || fetching}
          onClick={() => void handleSpin()}
          className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--sv-accent)] py-3 text-sm font-bold text-[var(--sv-accent-fg)] transition hover:bg-[var(--sv-accent-hover)] active:scale-[0.97] disabled:opacity-60"
        >
          {fetching ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Shuffling…</span>
            </>
          ) : spinning ? (
            <>
              <RotateCw className="h-4 w-4 animate-spin" />
              <span>Spinning…</span>
            </>
          ) : (
            <>
              <Dices className="h-4 w-4" />
              <span>{winner ? 'Spin Again' : 'Spin Random'}</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
