interface IconProps {
  className?: string;
}

/**
 * Exact FotMob-style Goal badge: pure white circle with sharp classic Telstar football.
 */
export function FootballGoalIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="10.6" fill="#ffffff" stroke="#09090b" strokeWidth="1.3" />
      <circle cx="12" cy="12" r="8.2" fill="#ffffff" stroke="#18181b" strokeWidth="1.2" />
      <polygon points="12,7.8 15.6,10.4 14.2,14.7 9.8,14.7 8.4,10.4" fill="#18181b" />
      <path
        d="M12 3.8V7.8M15.6 10.4L19.6 9.1M14.2 14.7L16.7 18.4M9.8 14.7L7.3 18.4M8.4 10.4L4.4 9.1"
        stroke="#18181b"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Exact FotMob-style Own Goal badge: white circle with bold crimson soccer ball.
 */
export function OwnGoalIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="10.6" fill="#ffffff" stroke="#09090b" strokeWidth="1.3" />
      <circle cx="12" cy="12" r="8.2" fill="#ef4444" stroke="#991b1b" strokeWidth="1.1" />
      <polygon points="12,8 15.4,10.5 14.1,14.5 9.9,14.5 8.6,10.5" fill="#ffffff" />
      <path
        d="M12 3.8V8M15.4 10.5L19.4 9.2M14.1 14.5L16.6 18.2M9.9 14.5L7.4 18.2M8.6 10.5L4.6 9.2"
        stroke="#ffffff"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Exact FotMob-style Penalty Scored badge: white circle with ball + bold penalty target "P".
 */
export function PenaltyGoalIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="10.6" fill="#ffffff" stroke="#09090b" strokeWidth="1.3" />
      {/* Top crossbar & posts hint */}
      <path d="M5.5 10.5V7H18.5V10.5" fill="none" stroke="#18181b" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      {/* Mini ball + P */}
      <circle cx="12" cy="14.2" r="4.5" fill="#18181b" />
      <text
        x="12"
        y="16.4"
        textAnchor="middle"
        fontSize="6.5"
        fontWeight="900"
        fill="#ffffff"
        fontFamily="ui-sans-serif, system-ui, sans-serif"
      >
        P
      </text>
    </svg>
  );
}

/**
 * FotMob-style Freekick Scored badge: white circle with curved ball trajectory over defensive wall.
 */
export function FreekickGoalIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="10.6" fill="#ffffff" stroke="#09090b" strokeWidth="1.3" />
      {/* Curved freekick arc */}
      <path
        d="M5.5 16.5C7 9.5 13 6.2 17.8 8.2"
        fill="none"
        stroke="#0f766e"
        strokeWidth="1.6"
        strokeDasharray="2 1.6"
        strokeLinecap="round"
      />
      {/* Ball at top-right of curve */}
      <circle cx="17.8" cy="8.5" r="2.6" fill="#18181b" />
      {/* 2-man defensive wall bars */}
      <rect x="9.8" y="13.5" width="2" height="5" rx="0.8" fill="#18181b" />
      <rect x="12.6" y="13.5" width="2" height="5" rx="0.8" fill="#18181b" />
    </svg>
  );
}

/**
 * Exact FotMob-style Penalty Missed badge: white circle with goal frame & bold red X.
 */
export function MissedPenaltyIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="10.6" fill="#ffffff" stroke="#09090b" strokeWidth="1.3" />
      {/* Tiny penalty box / post hint */}
      <path d="M5.5 10.5V7H18.5V10.5" fill="none" stroke="#9ca3af" strokeWidth="1.3" strokeLinecap="round" />
      {/* Bold FotMob Red X */}
      <path
        d="M7.8 9.2L16.2 17.6M16.2 9.2L7.8 17.6"
        stroke="#dc2626"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Exact FotMob-style VAR Disallowed Goal badge: white circle with TV monitor + red X.
 */
export function VarDisallowedIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="10.6" fill="#ffffff" stroke="#09090b" strokeWidth="1.3" />
      {/* TV monitor bezel */}
      <rect x="5.2" y="6.2" width="13.6" height="9.4" rx="1.6" fill="#18181b" />
      <path d="M9 17.8H15M12 15.6V17.8" stroke="#18181b" strokeWidth="1.6" strokeLinecap="round" />
      {/* Red X on screen (goal denied) */}
      <path
        d="M9.2 8.7L14.8 13.2M14.8 8.7L9.2 13.2"
        stroke="#ef4444"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Exact FotMob-style Assist badge: crisp white circle with bold tilted dark football cleat/boot.
 */
export function AssistBootIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="10.6" fill="#ffffff" stroke="#09090b" strokeWidth="1.3" />
      <g transform="rotate(-12 12 12)">
        <path
          d="M6.2 8.2C6.2 7.8 6.6 7.5 7 7.5H9.1C9.5 7.5 9.8 7.8 9.9 8.2L10.3 10.7C10.5 11.4 11.2 11.9 12 12.1L16.8 13C17.8 13.2 18.5 14 18.5 14.9V15.3C18.5 15.8 18.1 16.2 17.6 16.2H5.8C5.3 16.2 4.9 15.7 5 15.2L6.2 8.2Z"
          fill="#111827"
        />
        {/* Sharp cleat studs */}
        <rect x="6" y="16.4" width="1.7" height="2" rx="0.5" fill="#111827" />
        <rect x="11" y="16.4" width="1.7" height="2" rx="0.5" fill="#111827" />
        <rect x="15.8" y="16.4" width="1.7" height="2" rx="0.5" fill="#111827" />
      </g>
    </svg>
  );
}

/**
 * Crisp FotMob-style Goalkeeper Saves badge: white circle with dark/teal keeper glove.
 */
export function KeeperGloveIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="10.6" fill="#ffffff" stroke="#09090b" strokeWidth="1.3" />
      <path
        d="M8.5 12.2V7.2C8.5 6.7 8.9 6.3 9.4 6.3C9.9 6.3 10.3 6.7 10.3 7.2V10.5H11V6.3C11 5.8 11.4 5.4 11.9 5.4C12.4 5.4 12.8 5.8 12.8 6.3V10.5H13.5V6.8C13.5 6.3 13.9 5.9 14.4 5.9C14.9 5.9 15.3 6.3 15.3 6.8V11.3L16.5 10.2C16.9 9.8 17.6 9.8 17.9 10.2C18.3 10.6 18.3 11.3 17.9 11.7L15.4 14.4C14.9 15 14.1 15.3 13.3 15.3H9.9C9.1 15.3 8.5 14.7 8.5 13.9V12.2Z"
        fill="#0f766e"
      />
      <rect x="8.8" y="16.2" width="6.4" height="2.2" rx="0.8" fill="#111827" />
    </svg>
  );
}

/**
 * Exact FotMob-style Subbed Off badge: white circle with crisp red downward-right exit arrow.
 */
export function SubOffBadgeIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="10.6" fill="#ffffff" stroke="#09090b" strokeWidth="1.3" />
      <path
        d="M8.2 8.2L15.4 15.4M15.4 9.6V15.4H9.6"
        fill="none"
        stroke="#ef4444"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function YellowCardIcon({ className = 'h-3.5 w-2.5' }: IconProps) {
  return (
    <svg viewBox="0 0 16 20" className={className} aria-hidden="true">
      <rect
        x="2.5"
        y="1.5"
        width="11"
        height="17"
        rx="2"
        transform="rotate(-7 8 10)"
        fill="#facc15"
        stroke="#09090b"
        strokeWidth="1.3"
      />
    </svg>
  );
}

export function RedCardIcon({ className = 'h-3.5 w-2.5' }: IconProps) {
  return (
    <svg viewBox="0 0 16 20" className={className} aria-hidden="true">
      <rect
        x="2.5"
        y="1.5"
        width="11"
        height="17"
        rx="2"
        transform="rotate(-7 8 10)"
        fill="#ef4444"
        stroke="#09090b"
        strokeWidth="1.3"
      />
    </svg>
  );
}

export function SecondYellowIcon({ className = 'h-3.5 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 22 20" className={className} aria-hidden="true">
      <rect
        x="2"
        y="2"
        width="9.5"
        height="15.5"
        rx="1.8"
        transform="rotate(-8 6.7 9.7)"
        fill="#facc15"
        stroke="#09090b"
        strokeWidth="1.3"
      />
      <rect
        x="9.5"
        y="2.5"
        width="9.5"
        height="15.5"
        rx="1.8"
        transform="rotate(-4 14.2 10.2)"
        fill="#ef4444"
        stroke="#09090b"
        strokeWidth="1.3"
      />
    </svg>
  );
}

export function MotmStarIcon({ className = 'h-3 w-3' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d="M12 2.4L14.9 8.3L21.4 9.2L16.7 13.8L17.8 20.3L12 17.2L6.2 20.3L7.3 13.8L2.6 9.2L9.1 8.3L12 2.4Z"
        fill="currentColor"
      />
    </svg>
  );
}
