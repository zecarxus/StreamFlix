import { EyeOff } from 'lucide-react';
import { useState } from 'react';

interface SpoilerTextProps {
  text: string;
}

/**
 * Renders chat text with inline `||spoiler||` segments blurred until tapped.
 */
export function SpoilerText({ text }: SpoilerTextProps) {
  const [revealedMap, setRevealedMap] = useState<Record<number, boolean>>({});
  const parts = text.split(/(\|\|[^|]+?\|\|)/g);

  if (parts.length === 1) {
    return <span className="whitespace-pre-wrap leading-relaxed">{text}</span>;
  }

  return (
    <span className="whitespace-pre-wrap leading-relaxed">
      {parts.map((part, idx) => {
        if (part.startsWith('||') && part.endsWith('||') && part.length > 4) {
          const inner = part.slice(2, -2);
          const revealed = Boolean(revealedMap[idx]);
          return (
            <button
              key={idx}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setRevealedMap((prev) => ({ ...prev, [idx]: !prev[idx] }));
              }}
              title={revealed ? 'Tap to hide spoiler' : 'Tap to reveal spoiler'}
              className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 align-baseline text-left transition ${
                revealed
                  ? 'bg-white/10 text-inherit'
                  : 'bg-zinc-800/95 text-transparent select-none ring-1 ring-white/15 hover:ring-[var(--sv-accent)]'
              }`}
            >
              {!revealed && (
                <EyeOff className="h-3 w-3 shrink-0 text-zinc-300" aria-hidden="true" />
              )}
              <span className={revealed ? '' : 'blur-[5px]'}>{inner}</span>
            </button>
          );
        }
        return <span key={idx}>{part}</span>;
      })}
    </span>
  );
}
