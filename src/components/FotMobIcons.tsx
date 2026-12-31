interface IconProps {
  className?: string;
}

/**
 * Exact FotMob-style Goal badge (from Raphinha reference):
 * pure white circle + classic minimalist ball (top patch, left & right pentagons, bottom-left & bottom-right patches).
 */
export function FootballGoalIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="11.1" fill="#ffffff" stroke="rgba(0,0,0,0.28)" strokeWidth="0.85" />
      <circle cx="12" cy="12" r="7.1" fill="#ffffff" stroke="#18181b" strokeWidth="1.25" />
      {/* Top 12 o'clock rim patch */}
      <path d="M9.6 5.3A7.1 7.1 0 0 1 14.4 5.3L13.3 6.9H10.7Z" fill="#18181b" />
      {/* Left & Right inner pentagons */}
      <polygon points="8.7,9.5 10.6,10.8 9.9,13.0 7.5,13.0 6.8,10.8" fill="#18181b" />
      <polygon points="15.3,9.5 17.2,10.8 16.5,13.0 14.1,13.0 13.4,10.8" fill="#18181b" />
      {/* Bottom-left & Bottom-right rim patches */}
      <path d="M6.9 16.9A7.1 7.1 0 0 0 10.4 18.9L10.1 16.5L8.2 15.8Z" fill="#18181b" />
      <path d="M13.6 18.9A7.1 7.1 0 0 0 17.1 16.9L15.8 15.8L13.9 16.5Z" fill="#18181b" />
      {/* Subtle panel seam lines */}
      <path
        d="M11.2 6.8L9.6 9.9M12.8 6.8L14.4 9.9M9.1 12.9L8.7 16.0M14.9 12.9L15.3 16.0M10.4 11.4H13.6"
        stroke="#18181b"
        strokeWidth="0.7"
        strokeOpacity="0.55"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Exact FotMob-style Own Goal badge: pure white circle with crimson minimalist soccer ball.
 */
export function OwnGoalIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="11.1" fill="#ffffff" stroke="rgba(0,0,0,0.28)" strokeWidth="0.85" />
      <circle cx="12" cy="12" r="7.1" fill="#ea5455" stroke="#b91c1c" strokeWidth="1.2" />
      <path d="M9.6 5.3A7.1 7.1 0 0 1 14.4 5.3L13.3 6.9H10.7Z" fill="#ffffff" />
      <polygon points="8.7,9.5 10.6,10.8 9.9,13.0 7.5,13.0 6.8,10.8" fill="#ffffff" />
      <polygon points="15.3,9.5 17.2,10.8 16.5,13.0 14.1,13.0 13.4,10.8" fill="#ffffff" />
      <path d="M6.9 16.9A7.1 7.1 0 0 0 10.4 18.9L10.1 16.5L8.2 15.8Z" fill="#ffffff" />
      <path d="M13.6 18.9A7.1 7.1 0 0 0 17.1 16.9L15.8 15.8L13.9 16.5Z" fill="#ffffff" />
    </svg>
  );
}

/**
 * Exact FotMob-style Penalty Scored badge: white circle with goal frame + bold "P".
 */
export function PenaltyGoalIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="11.1" fill="#ffffff" stroke="rgba(0,0,0,0.28)" strokeWidth="0.85" />
      <path
        d="M5.8 11.4V7.2H18.2V11.4"
        fill="none"
        stroke="#18181b"
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="14.5" r="4.3" fill="#18181b" />
      <text
        x="12"
        y="16.6"
        textAnchor="middle"
        fontSize="6.4"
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
 * FotMob-style Freekick Scored badge: white circle with curved ball arc over wall.
 */
export function FreekickGoalIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="11.1" fill="#ffffff" stroke="rgba(0,0,0,0.28)" strokeWidth="0.85" />
      <path
        d="M5.6 16.5C7.1 9.5 13 6.2 17.8 8.2"
        fill="none"
        stroke="#0f766e"
        strokeWidth="1.65"
        strokeDasharray="2 1.6"
        strokeLinecap="round"
      />
      <circle cx="17.8" cy="8.5" r="2.6" fill="#18181b" />
      <rect x="9.8" y="13.5" width="2" height="5" rx="0.8" fill="#18181b" />
      <rect x="12.6" y="13.5" width="2" height="5" rx="0.8" fill="#18181b" />
    </svg>
  );
}

/**
 * Exact FotMob-style Goal Denied / Missed Penalty badge (from Raphinha meme image, 3 o'clock):
 * pure white circle with crisp wide rectangular goalpost & compact X tucked inside mouth.
 */
export function MissedPenaltyIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="11.1" fill="#ffffff" stroke="rgba(0,0,0,0.28)" strokeWidth="0.85" />
      <path
        d="M5.8 16.2V7.6H18.2V16.2"
        fill="none"
        stroke="#18181b"
        strokeWidth="1.9"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      <path
        d="M10.1 12.1L13.9 15.9M13.9 12.1L10.1 15.9"
        stroke="#18181b"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Exact FotMob-style VAR Disallowed Goal badge: white circle with monitor + red X.
 */
export function VarDisallowedIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="11.1" fill="#ffffff" stroke="rgba(0,0,0,0.28)" strokeWidth="0.85" />
      <rect x="5.4" y="6.2" width="13.2" height="9.2" rx="1.6" fill="#18181b" />
      <path d="M9.2 17.7H14.8M12 15.4V17.7" stroke="#18181b" strokeWidth="1.6" strokeLinecap="round" />
      <path
        d="M9.3 8.8L14.7 13.1M14.7 8.8L9.3 13.1"
        stroke="#ef4444"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Exact FotMob-style Assist badge (from Raphinha reference, 7-8 o'clock):
 * pure white circle with upward-right angled cleat (toe bottom-left, ankle collar U-dip top-right,
 * 2 white diagonal stripes across midfoot, 4 studs along bottom-right sole).
 */
export function AssistBootIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="11.1" fill="#ffffff" stroke="rgba(0,0,0,0.28)" strokeWidth="0.85" />
      <g transform="rotate(-38 12 12)">
        <path
          d="M4.8 13.6C4.8 12.2 5.9 11.4 7.7 11.1L12.6 9.3C13.0 9.15 13.4 9.35 13.6 9.8C14.1 10.6 15.4 10.6 16.4 9.5C16.75 9.1 17.4 9.15 17.7 9.6C18.35 10.7 18.6 12.4 18.2 14.3C18.1 14.65 17.8 14.85 17.4 14.85H5.7C5.15 14.85 4.8 14.35 4.8 13.6Z"
          fill="#18181b"
        />
        {/* 2 crisp diagonal white stripes across midfoot */}
        <path
          d="M10.1 10.7L11.2 14.0M12.0 10.1L13.1 14.0"
          stroke="#ffffff"
          strokeWidth="1.05"
          strokeLinecap="round"
        />
        {/* 4 crisp cleats along bottom-right sole */}
        <rect x="6.0" y="15.2" width="1.5" height="1.7" rx="0.4" fill="#18181b" />
        <rect x="8.4" y="15.2" width="1.5" height="1.7" rx="0.4" fill="#18181b" />
        <rect x="14.2" y="15.2" width="1.5" height="1.7" rx="0.4" fill="#18181b" />
        <rect x="16.5" y="15.2" width="1.5" height="1.7" rx="0.4" fill="#18181b" />
      </g>
    </svg>
  );
}

/**
 * Crisp FotMob-style Goalkeeper Saves badge: white circle with keeper glove.
 */
export function KeeperGloveIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="11.1" fill="#ffffff" stroke="rgba(0,0,0,0.28)" strokeWidth="0.85" />
      <path
        d="M8.5 12.2V7.2C8.5 6.7 8.9 6.3 9.4 6.3C9.9 6.3 10.3 6.7 10.3 7.2V10.5H11V6.3C11 5.8 11.4 5.4 11.9 5.4C12.4 5.4 12.8 5.8 12.8 6.3V10.5H13.5V6.8C13.5 6.3 13.9 5.9 14.4 5.9C14.9 5.9 15.3 6.3 15.3 6.8V11.3L16.5 10.2C16.9 9.8 17.6 9.8 17.9 10.2C18.3 10.6 18.3 11.3 17.9 11.7L15.4 14.4C14.9 15 14.1 15.3 13.3 15.3H9.9C9.1 15.3 8.5 14.7 8.5 13.9V12.2Z"
        fill="#0f766e"
      />
      <rect x="8.8" y="16.2" width="6.4" height="2.2" rx="0.8" fill="#18181b" />
    </svg>
  );
}

/**
 * Exact FotMob-style Subbed Off badge (top-left): pure white circle + coral-red inner circle + crisp white left arrow ←.
 */
export function SubOffBadgeIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="11.1" fill="#ffffff" stroke="rgba(0,0,0,0.28)" strokeWidth="0.85" />
      <circle cx="12" cy="12" r="8.4" fill="#ea5455" />
      <path
        d="M15.8 12H8.2M11.3 8.9L8.2 12L11.3 15.1"
        fill="none"
        stroke="#ffffff"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Exact FotMob-style Yellow Card badge: pure white circle with crisp yellow card inside.
 */
export function YellowCardIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="11.1" fill="#ffffff" stroke="rgba(0,0,0,0.28)" strokeWidth="0.85" />
      <rect x="7.6" y="5.3" width="8.8" height="13.4" rx="2.0" fill="#ffd52d" />
    </svg>
  );
}

/**
 * Exact FotMob-style Red Card badge: pure white circle with crisp coral-red card inside.
 */
export function RedCardIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="11.1" fill="#ffffff" stroke="rgba(0,0,0,0.28)" strokeWidth="0.85" />
      <rect x="7.6" y="5.3" width="8.8" height="13.4" rx="2.0" fill="#f04c45" />
    </svg>
  );
}

/**
 * Exact FotMob-style Second Yellow / Red Card badge: overlapping white-circle yellow + red cards.
 */
export function SecondYellowIcon({ className = 'h-4 w-6' }: IconProps) {
  return (
    <svg viewBox="0 0 34 24" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="11.1" fill="#ffffff" stroke="rgba(0,0,0,0.28)" strokeWidth="0.85" />
      <rect x="7.6" y="5.3" width="8.8" height="13.4" rx="2.0" fill="#ffd52d" />
      <circle cx="22" cy="12" r="11.1" fill="#ffffff" stroke="rgba(0,0,0,0.28)" strokeWidth="0.85" />
      <rect x="17.6" y="5.3" width="8.8" height="13.4" rx="2.0" fill="#f04c45" />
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
