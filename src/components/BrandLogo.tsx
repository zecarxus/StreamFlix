interface BrandLogoProps {
  size?: number;
  className?: string;
}

const S_RIBBON_PATH =
  'M90 31C84 18 67 14 49 17C31 20 22 33 25 46C28 60 45 63 62 67C80 71 95 79 92 96C89 112 72 119 50 116C34 114 24 106 19 95';

export function BrandLogo({ size = 34, className = '' }: BrandLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 132"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id="sv-logo-ribbon" x1="20" y1="14" x2="96" y2="118" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F01924" />
          <stop offset="50%" stopColor="#D10812" />
          <stop offset="100%" stopColor="#78040A" />
        </linearGradient>
        <linearGradient id="sv-logo-highlight" x1="26" y1="18" x2="80" y2="62" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FF9CA2" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#E50914" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path
        d={S_RIBBON_PATH}
        transform="translate(2.5 3.5)"
        stroke="rgba(0,0,0,0.55)"
        strokeWidth="24"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d={S_RIBBON_PATH}
        stroke="url(#sv-logo-ribbon)"
        strokeWidth="22"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M84 27C77 18 63 16 49 19C35 21 28 31 30 41C33 52 47 55 62 59"
        stroke="url(#sv-logo-highlight)"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

