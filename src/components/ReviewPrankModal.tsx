import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { Send, Sparkles, Star, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { db } from '../firebase';
import type { ReviewPrankItem } from '../types';
import {
  playBlasterAndGlassShatter,
  playBlasterCharge,
  playWinChime,
} from '../utils/funSounds';

interface ReviewPrankModalProps {
  prank: ReviewPrankItem;
  onClose: () => void;
}

const STAR_CAPTIONS: Record<number, string> = {
  0: 'Choose wisely…',
  1: 'WAIT A SECOND… ARE YOU SURE?!',
  2: 'Hmm… the plasma coil is warming up.',
  3: 'Fair, fair… no sudden moves though.',
  4: 'Nice taste! Lowering the blaster.',
  5: 'Certified legend! Pure good vibes ✨',
};

const SHARDS = [
  { id: 1, tx: '-140px', ty: '210px', rot: '-42deg', left: '12%', top: '18%', w: 86, h: 68 },
  { id: 2, tx: '130px', ty: '240px', rot: '58deg', left: '58%', top: '14%', w: 94, h: 72 },
  { id: 3, tx: '-85px', ty: '270px', rot: '-64deg', left: '26%', top: '48%', w: 80, h: 82 },
  { id: 4, tx: '95px', ty: '295px', rot: '44deg', left: '52%', top: '50%', w: 92, h: 74 },
  { id: 5, tx: '-165px', ty: '175px', rot: '-28deg', left: '8%', top: '54%', w: 66, h: 58 },
  { id: 6, tx: '155px', ty: '185px', rot: '34deg', left: '68%', top: '46%', w: 72, h: 64 },
  { id: 7, tx: '-35px', ty: '310px', rot: '75deg', left: '40%', top: '26%', w: 58, h: 56 },
  { id: 8, tx: '25px', ty: '260px', rot: '-52deg', left: '44%', top: '62%', w: 74, h: 60 },
];

export function ReviewPrankModal({ prank, onClose }: ReviewPrankModalProps) {
  const [rating, setRating] = useState<number>(0);
  const [hovered, setHovered] = useState<number>(0);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [phase, setPhase] = useState<'rate' | 'firing' | 'shattered' | 'celebrate'>('rate');

  const activeStar = hovered || rating;
  const isLockedOn = activeStar === 1;
  const isWarning = activeStar === 2;

  useEffect(() => {
    if (phase === 'rate' && isLockedOn) {
      playBlasterCharge();
    }
  }, [isLockedOn, phase]);

  // Rotation & perspective of the playful comic sci-fi blaster based on star rating
  const blasterTransform =
    activeStar === 1
      ? 'scale(1.16) rotate(0deg)'
      : activeStar === 2
        ? 'scale(1.06) rotate(-14deg)'
        : activeStar === 3
          ? 'scale(1) rotate(-32deg)'
          : activeStar === 4
            ? 'scale(0.95) rotate(-52deg)'
            : activeStar === 5
              ? 'scale(0.9) rotate(-72deg) translateY(8px)'
              : 'scale(0.96) rotate(-42deg)';

  const saveOutcome = async (status: 'responded' | 'dismissed', finalRating?: number) => {
    if (prank.id.startsWith('preview_')) return;
    const patch: Record<string, unknown> = {
      status,
      respondedAt: serverTimestamp(),
    };
    if (typeof finalRating === 'number' && finalRating >= 1 && finalRating <= 5) {
      patch.rating = finalRating;
    }
    if (comment.trim()) {
      patch.comment = comment.trim().slice(0, 300);
    }
    await updateDoc(doc(db, 'reviewPranks', prank.id), patch).catch(() => {});
  };

  const handleSubmit = async () => {
    if (rating < 1 || submitting) return;
    setSubmitting(true);

    if (rating === 1) {
      setPhase('firing');
      playBlasterAndGlassShatter();
      void saveOutcome('responded', 1);
      window.setTimeout(() => setPhase('shattered'), 180);
      window.setTimeout(() => onClose(), 2600);
      return;
    }

    setPhase('celebrate');
    playWinChime();
    await saveOutcome('responded', rating);
    window.setTimeout(() => onClose(), 1350);
  };

  const handleDismiss = async () => {
    if (phase !== 'rate') return;
    await saveOutcome('dismissed');
    onClose();
  };

  return (
    <div
      className={`fixed inset-0 z-[100] flex items-center justify-center p-4 backdrop-blur-md transition-colors ${
        phase === 'firing'
          ? 'bg-rose-500/45'
          : isLockedOn
            ? 'bg-rose-950/70'
            : 'bg-black/75'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label="Special review request"
    >
      {/* Screen flash on shot */}
      {phase === 'firing' && (
        <div className="pointer-events-none fixed inset-0 z-[110] bg-white/85 mix-blend-screen" />
      )}

      {/* Main Card / Shattering Popup */}
      <div
        className={`relative w-full max-w-md ${
          phase === 'firing'
            ? 'sv-review-shake'
            : phase === 'shattered'
              ? 'pointer-events-none'
              : ''
        }`}
      >
        {/* Flying Glass Shards (shown when shattered!) */}
        {phase === 'shattered' && (
          <div className="pointer-events-none absolute inset-0 z-30">
            {SHARDS.map((s) => (
              <div
                key={s.id}
                className="sv-shard-fall absolute border border-white/50 bg-gradient-to-br from-white/30 via-rose-400/20 to-black/70 backdrop-blur-md"
                style={
                  {
                    left: s.left,
                    top: s.top,
                    width: `${s.w}px`,
                    height: `${s.h}px`,
                    clipPath: 'polygon(12% 0%, 100% 18%, 78% 100%, 0% 76%)',
                    '--sv-tx': s.tx,
                    '--sv-ty': s.ty,
                    '--sv-rot': s.rot,
                  } as React.CSSProperties
                }
              />
            ))}
            <div className="sv-sheet-up relative z-40 mx-auto mt-16 max-w-xs rounded-2xl border border-rose-400/60 bg-black/92 px-5 py-4 text-center shadow-2xl">
              <div className="font-display text-lg font-extrabold tracking-tight text-rose-400">
                CRITICAL HIT! 💥
              </div>
              <p className="mt-1 text-xs text-zinc-200">
                The blaster jammed after breaking the popup… okay fine, we&apos;ll fix it 😅
              </p>
              <div className="mt-2 font-mono text-[10px] tracking-wider text-zinc-400 uppercase">
                Sent to @{prank.senderUsername}
              </div>
            </div>
          </div>
        )}

        {/* Original Review Card */}
        <div
          className={`relative overflow-hidden rounded-3xl border bg-[#0c0d12]/96 p-5 text-white shadow-2xl transition-all duration-300 sm:p-6 ${
            phase === 'shattered'
              ? 'opacity-15 scale-95 blur-[2px]'
              : isLockedOn
                ? 'border-rose-500 shadow-[0_0_50px_rgba(244,63,94,0.45)]'
                : isWarning
                  ? 'border-amber-400/70 shadow-[0_0_32px_rgba(251,191,36,0.22)]'
                  : 'border-[var(--sv-accent)]/40 shadow-[0_0_38px_rgba(0,0,0,0.6)]'
          }`}
        >
          {/* SVG Spiderweb Glass Crack Overlay when fired/shattered */}
          {(phase === 'firing' || phase === 'shattered') && (
            <svg
              viewBox="0 0 400 380"
              className="pointer-events-none absolute inset-0 z-20 h-full w-full"
              aria-hidden="true"
            >
              <g stroke="rgba(255,255,255,0.88)" strokeWidth="2.2" fill="none">
                <path d="M200 135 L140 50 L90 0" />
                <path d="M200 135 L265 48 L330 0" />
                <path d="M200 135 L310 120 L400 95" />
                <path d="M200 135 L325 220 L400 310" />
                <path d="M200 135 L220 270 L250 380" />
                <path d="M200 135 L115 245 L40 380" />
                <path d="M200 135 L65 150 L0 125" />
                <path d="M168 92 L236 86 L262 128 L244 185 L164 190 L134 142 Z" opacity="0.7" />
                <circle cx="200" cy="135" r="14" fill="rgba(255,255,255,0.45)" />
              </g>
            </svg>
          )}

          {/* Header */}
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--sv-accent-soft)] px-2.5 py-0.5 font-mono text-[10px] font-bold tracking-wider text-[var(--sv-accent)] uppercase">
                <Sparkles className="h-3 w-3" />
                <span>From @{prank.senderUsername}</span>
              </div>
              <h2 className="mt-2 font-display text-lg font-bold tracking-tight text-white">
                {prank.prompt}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => void handleDismiss()}
              className="rounded-xl border border-white/10 p-1.5 text-zinc-400 transition hover:border-white/25 hover:text-white"
              aria-label="Close review"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Stylized Fictional Comic Sci-Fi Blaster Stage */}
          <div
            className={`relative mt-4 flex h-36 items-center justify-center overflow-hidden rounded-2xl border transition-colors ${
              isLockedOn
                ? 'border-rose-500/60 bg-gradient-to-b from-rose-950/60 to-black'
                : 'border-white/10 bg-gradient-to-b from-zinc-900/90 to-black'
            }`}
          >
            {/* Crosshair Lock when 1 star selected/hovered */}
            {isLockedOn && (
              <div className="sv-crosshair-pulse pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-24 w-24 rounded-full border-2 border-dashed border-rose-500/80" />
                <div className="absolute h-28 w-px bg-rose-500/50" />
                <div className="absolute h-px w-28 bg-rose-500/50" />
              </div>
            )}

            {/* Blaster SVG (retro arcade / cartoon sci-fi blaster facing viewer on 1★) */}
            <div
              className={`transition-transform duration-300 ${
                phase === 'firing' ? 'sv-blaster-recoil' : isLockedOn ? 'sv-blaster-tremble' : ''
              }`}
              style={{ transform: blasterTransform }}
            >
              <svg
                width="126"
                height="96"
                viewBox="0 0 126 96"
                fill="none"
                aria-hidden="true"
              >
                {/* Glow aura */}
                <circle
                  cx="63"
                  cy="46"
                  r="30"
                  fill={isLockedOn ? 'rgba(244,63,94,0.35)' : 'rgba(99,102,241,0.18)'}
                />
                {/* Rear arcade blaster body */}
                <rect
                  x="28"
                  y="24"
                  width="70"
                  height="42"
                  rx="16"
                  fill="#27272a"
                  stroke={isLockedOn ? '#fb7185' : '#a1a1aa'}
                  strokeWidth="2.5"
                />
                {/* Side plasma fins */}
                <rect x="18" y="34" width="12" height="22" rx="6" fill="#3f3f46" />
                <rect x="96" y="34" width="12" height="22" rx="6" fill="#3f3f46" />
                {/* Glowing plasma coil ring */}
                <circle
                  cx="63"
                  cy="45"
                  r="19"
                  fill="#09090b"
                  stroke={isLockedOn ? '#f43f5e' : activeStar >= 4 ? '#34d399' : '#38bdf8'}
                  strokeWidth="3.5"
                />
                {/* Barrel bore facing forward */}
                <circle
                  cx="63"
                  cy="45"
                  r="10"
                  fill={isLockedOn ? '#fda4af' : activeStar >= 4 ? '#6ee7b7' : '#7dd3fc'}
                />
                <circle cx="63" cy="45" r="4.5" fill="#fff" />
                {/* Cute toy top sight */}
                <rect x="55" y="16" width="16" height="9" rx="4" fill="#52525b" />
                {/* Grip peeking beneath */}
                <path d="M51 66 L75 66 L71 86 L55 86 Z" fill="#18181b" stroke="#52525b" strokeWidth="2" />
              </svg>
            </div>

            {/* Muzzle comic blast burst */}
            {phase === 'firing' && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-32 w-32 animate-ping rounded-full bg-rose-400/75" />
              </div>
            )}

            <span
              className={`absolute bottom-2 inset-x-3 text-center font-mono text-[10px] font-bold tracking-wider uppercase ${
                isLockedOn ? 'text-rose-300' : 'text-zinc-400'
              }`}
            >
              {STAR_CAPTIONS[activeStar] || STAR_CAPTIONS[0]}
            </span>
          </div>

          {/* Interactive Star Picker */}
          <div
            className="mt-5 flex items-center justify-center gap-2"
            onMouseLeave={() => setHovered(0)}
          >
            {[1, 2, 3, 4, 5].map((star) => {
              const filled = star <= activeStar;
              return (
                <button
                  key={star}
                  type="button"
                  onMouseEnter={() => setHovered(star)}
                  onClick={() => setRating(star)}
                  className={`rounded-2xl p-2 transition active:scale-90 ${
                    filled
                      ? star === 1 && activeStar === 1
                        ? 'scale-110 bg-rose-500/20 text-rose-400 ring-1 ring-rose-500/50'
                        : 'scale-105 bg-amber-400/15 text-amber-300'
                      : 'text-zinc-600 hover:text-zinc-400'
                  }`}
                  aria-label={`Rate ${star} star${star === 1 ? '' : 's'}`}
                >
                  <Star className={`h-8 w-8 ${filled ? 'fill-current' : ''}`} />
                </button>
              );
            })}
          </div>

          {/* Optional Comment */}
          <input
            type="text"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            maxLength={300}
            placeholder={isLockedOn ? 'Any last words before submitting? 😂' : 'Optional note…'}
            className="mt-4 w-full rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-[var(--sv-accent)] focus:outline-none"
          />

          {/* Submit */}
          <button
            type="button"
            disabled={rating < 1 || submitting || phase === 'celebrate'}
            onClick={() => void handleSubmit()}
            className={`mt-4 inline-flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-bold transition active:scale-[0.97] disabled:opacity-45 ${
              phase === 'celebrate'
                ? 'bg-emerald-500 text-white'
                : isLockedOn
                  ? 'bg-rose-500 text-white hover:bg-rose-400'
                  : 'bg-[var(--sv-accent)] text-[var(--sv-accent-fg)] hover:bg-[var(--sv-accent-hover)]'
            }`}
          >
            {phase === 'celebrate' ? (
              <>
                <Sparkles className="h-4 w-4" />
                <span>Awesome! Thanks!</span>
              </>
            ) : (
              <>
                <Send className="h-4 w-4" />
                <span>
                  {isLockedOn
                    ? 'Submit 1 Star (Risk It 💥)'
                    : rating > 0
                      ? `Submit ${rating} Star${rating === 1 ? '' : 's'}`
                      : 'Pick a Star First'}
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
