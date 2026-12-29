import { type FC, useId } from 'react';

export type LogoVariant = 'icon' | 'full' | 'wordmark';
export type LogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
export type LogoTone = 'light' | 'dark';

const ICON_SIZE_CLASSES: Record<LogoSize, string> = {
  xs: 'w-7 h-7 p-1 rounded-lg',
  sm: 'w-9 h-9 p-1.5 rounded-xl',
  md: 'w-10 h-10 p-1.5 rounded-xl',
  lg: 'w-12 h-12 p-1.5 rounded-xl',
  xl: 'w-14 h-14 p-2 rounded-2xl',
  '2xl': 'w-20 h-20 p-2.5 rounded-2xl',
};

const TITLE_SIZE_CLASSES: Record<LogoSize, string> = {
  xs: 'text-sm',
  sm: 'text-base',
  md: 'text-lg',
  lg: 'text-xl',
  xl: 'text-2xl',
  '2xl': 'text-3xl',
};

interface BrandLogoProps {
  variant?: LogoVariant;
  size?: LogoSize;
  tone?: LogoTone;
  className?: string;
  ariaLabel?: string;
  showTagline?: boolean;
}

/**
 * Official AbsenKu vector monogram: letter "A" + location pin cutout + emerald checkmark.
 * Matches /public/logo.svg (light) and /public/logo-white.svg (dark).
 * Uses useId() so multiple logo instances on the same screen never collide on mask IDs.
 */
function MonogramMark({
  tone = 'light',
  className = 'w-full h-full aspect-square object-contain',
}: {
  tone?: LogoTone;
  className?: string;
}) {
  const rawId = useId();
  const maskId = `absenku-mark-mask-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const darkFill = tone === 'dark' ? '#FFFFFF' : '#047857';
  const mintFill = tone === 'dark' ? '#34D399' : '#10B981';

  return (
    <svg
      viewBox="0 0 256 256"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <mask id={maskId}>
          <rect width="256" height="256" fill="#fff" />
          <circle cx="128" cy="58.19" r="15.21" fill="#000" />
        </mask>
      </defs>
      <g mask={`url(#${maskId})`}>
        <path
          fill={mintFill}
          d="M 163.05 42.96 L 191.07 107.44 L 161.16 137.35 L 145.39 101.05 L 131.12 58.19 Z"
        />
        <path
          fill={darkFill}
          d="M 211.38 154.21 L 242.19 225.12 Q 246.93 236.03 235.04 236.03 L 209.15 236.03 Q 204.03 236.03 201.99 231.34 L 181.48 184.11 Z"
        />
        <path
          fill={mintFill}
          d="M 83.87 141.98 L 128 186.11 L 212.35 101.76 Q 217.31 96.8 222.27 101.76 L 238.87 118.36 Q 243.83 123.32 238.87 128.28 L 134.07 233.08 Q 128 239.15 121.93 233.08 L 67.81 178.96 Z"
        />
        <path
          fill={darkFill}
          d="M 92.95 42.96 A 38.22 38.22 0 1 1 159.82 79.37 L 133.19 119.37 A 6.24 6.24 0 0 1 122.81 119.37 L 110.61 101.05 L 54.01 231.34 Q 51.97 236.03 46.85 236.03 L 20.96 236.03 Q 9.07 236.03 13.81 225.12 Z"
        />
      </g>
    </svg>
  );
}

export const BrandLogo: FC<BrandLogoProps> = ({
  variant = 'icon',
  size = 'md',
  tone = 'light',
  className = '',
  ariaLabel = 'AbsenKu — Universitas Mayasari Bakti',
  showTagline = false,
}) => {
  const iconSizeClass = ICON_SIZE_CLASSES[size];
  const titleSizeClass = TITLE_SIZE_CLASSES[size];

  const badgeToneClass =
    tone === 'dark'
      ? 'bg-white/15 border border-white/25 backdrop-blur-xs shadow-xs'
      : 'bg-white border border-emerald-200/80 shadow-2xs';

  const titleToneClass = tone === 'dark' ? 'text-white' : 'text-slate-900';
  const taglineToneClass = tone === 'dark' ? 'text-emerald-200' : 'text-emerald-700';

  if (variant === 'icon') {
    return (
      <span
        className={`inline-flex items-center justify-center aspect-square shrink-0 ${badgeToneClass} ${iconSizeClass} ${className}`}
        aria-label={ariaLabel}
        role="img"
      >
        <MonogramMark tone={tone} className="w-full h-full aspect-square object-contain" />
      </span>
    );
  }

  if (variant === 'wordmark') {
    return (
      <span
        className={`inline-flex items-center gap-2 shrink-0 ${className}`}
        aria-label={ariaLabel}
        role="img"
      >
        <span
          className={`inline-flex items-center justify-center aspect-square shrink-0 ${badgeToneClass} ${iconSizeClass}`}
        >
          <MonogramMark tone={tone} className="w-full h-full aspect-square object-contain" />
        </span>
        <span
          className={`font-extrabold tracking-tight whitespace-nowrap leading-none ${titleToneClass} ${titleSizeClass}`}
        >
          AbsenKu
        </span>
      </span>
    );
  }

  // variant === 'full'
  return (
    <span
      className={`inline-flex items-center gap-2.5 min-w-0 ${className}`}
      aria-label={ariaLabel}
      role="img"
    >
      <span
        className={`inline-flex items-center justify-center aspect-square shrink-0 ${badgeToneClass} ${iconSizeClass}`}
      >
        <MonogramMark tone={tone} className="w-full h-full aspect-square object-contain" />
      </span>
      <span className="flex flex-col justify-center leading-tight min-w-0">
        <span
          className={`font-extrabold tracking-tight whitespace-nowrap leading-tight ${titleToneClass} ${titleSizeClass}`}
        >
          AbsenKu
        </span>
        {showTagline && (
          <span
            className={`text-[11px] sm:text-xs font-semibold leading-tight whitespace-nowrap ${taglineToneClass}`}
          >
            Universitas Mayasari Bakti
          </span>
        )}
      </span>
    </span>
  );
};

export default BrandLogo;
