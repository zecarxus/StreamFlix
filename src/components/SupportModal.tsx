import { Heart, X } from 'lucide-react';
import { useEffect } from 'react';

interface SupportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function SupportModal({ isOpen, onClose }: SupportModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="support-modal-title"
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[var(--sv-border)] bg-[var(--sv-surface)] p-6 text-[var(--sv-text)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--sv-border)] pb-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-400">
              <Heart className="h-4 w-4 fill-rose-400" />
            </span>
            <div>
              <h2
                id="support-modal-title"
                className="font-display text-lg font-bold text-[var(--sv-text)]"
              >
                No Coin Asked, Gentle Friend
              </h2>
              <p className="text-xs text-[var(--sv-muted)]">
                StreamVault is wholly free, now and evermore
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[var(--sv-border)] bg-[var(--sv-bg)] p-1.5 text-[var(--sv-muted)] transition hover:text-[var(--sv-text)]"
            aria-label="Close support dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 flex flex-col items-center text-center">
          <div className="rounded-2xl border border-[var(--sv-accent)]/30 bg-[var(--sv-bg)]/70 px-5 py-6">
            <p className="text-sm leading-relaxed text-[var(--sv-text)] italic">
              &ldquo;Hark, noble watcher! Put away thy purse, for this hall asketh not a single
              farthing of thee. Yet should thy heart swell with gratitude, seek out some weary,
              needy soul upon thy path and bestow upon them what kindness thou canst spare.
              By God&apos;s good grace, thy mercy unto them shall surely smile back upon me as
              well—and keep our lanterns burning bright!&rdquo;
            </p>
            <p className="mt-3 font-mono text-[10px] tracking-widest text-[var(--sv-accent)] uppercase">
              — Keep thy gold, share thy grace
            </p>
          </div>

          <p className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--sv-muted)]">
            <Heart className="h-3.5 w-3.5 fill-rose-400 text-rose-400" />
            <span>Fare thee well, and watch in joy!</span>
          </p>

          <div className="mt-5 flex w-full items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-xl bg-[var(--sv-accent)] px-4 py-2.5 text-xs font-semibold text-[var(--sv-accent-fg)] transition hover:bg-[var(--sv-accent-hover)] active:scale-[0.98]"
            >
              Fare Thee Well
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
