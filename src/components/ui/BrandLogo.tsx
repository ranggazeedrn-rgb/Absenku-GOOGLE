import { type FC } from 'react';

export type LogoVariant = 'icon' | 'full' | 'wordmark';
export type LogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

const ICON_SIZE_CLASSES: Record<LogoSize, string> = {
  xs: 'w-6 h-6',
  sm: 'w-9 h-9',
  md: 'w-10 h-10',
  lg: 'w-12 h-12',
  xl: 'w-14 h-14',
};

const TITLE_SIZE_CLASSES: Record<LogoSize, string> = {
  xs: 'text-sm',
  sm: 'text-base',
  md: 'text-lg',
  lg: 'text-xl',
  xl: 'text-2xl',
};

interface BrandLogoProps {
  variant?: LogoVariant;
  size?: LogoSize;
  className?: string;
  ariaLabel?: string;
  showTagline?: boolean;
}

function MonogramMark({ className = 'w-full h-full' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 256 256"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      <path
        fill="#047857"
        d="M111.5 46 H144.5 L163.2 92.8 L139.4 116.6 L128 88 L80 208 H48 Z"
      />
      <path
        fill="#047857"
        d="M159.1 165.9 L182.9 142.1 L208 208 H176 Z"
      />
      <path
        fill="#10b981"
        d="M81.2 105.3 L124.0 148.1 L194.8 77.3 L213.2 95.7 L124.0 184.9 L62.8 123.7 Z"
      />
    </svg>
  );
}

export const BrandLogo: FC<BrandLogoProps> = ({
  variant = 'icon',
  size = 'md',
  className = '',
  ariaLabel = 'AbsenKu — Universitas Mayasari Bakti',
  showTagline = false,
}) => {
  const iconSizeClass = ICON_SIZE_CLASSES[size];
  const titleSizeClass = TITLE_SIZE_CLASSES[size];

  if (variant === 'icon') {
    return (
      <span
        className={`inline-flex items-center justify-center rounded-xl bg-emerald-50/90 border border-emerald-200/80 p-1.5 shadow-2xs shrink-0 ${iconSizeClass} ${className}`}
        aria-label={ariaLabel}
        role="img"
      >
        <MonogramMark className="w-full h-full" />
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
          className={`inline-flex items-center justify-center rounded-xl bg-emerald-50/90 border border-emerald-200/75 p-1 shrink-0 ${iconSizeClass}`}
        >
          <MonogramMark className="w-full h-full" />
        </span>
        <span className={`font-extrabold tracking-tight text-slate-900 whitespace-nowrap leading-none ${titleSizeClass}`}>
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
        className={`inline-flex items-center justify-center rounded-xl bg-emerald-50/95 border border-emerald-200/80 p-1.5 shadow-2xs shrink-0 ${iconSizeClass}`}
      >
        <MonogramMark className="w-full h-full" />
      </span>
      <span className="flex flex-col justify-center leading-tight min-w-0">
        <span className={`font-extrabold tracking-tight text-slate-900 whitespace-nowrap leading-tight ${titleSizeClass}`}>
          AbsenKu
        </span>
        {showTagline && (
          <span className="text-[11px] sm:text-xs font-semibold text-emerald-700 leading-tight whitespace-nowrap">
            Universitas Mayasari Bakti
          </span>
        )}
      </span>
    </span>
  );
};

export default BrandLogo;
