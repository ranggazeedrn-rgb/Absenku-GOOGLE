import { type FC, type SVGProps } from 'react';

export type LogoVariant = 'icon' | 'full' | 'wordmark';
export type LogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

const SIZE_CLASSES: Record<LogoVariant, Record<LogoSize, string>> = {
  icon: {
    xs: 'w-5 h-5',
    sm: 'w-8 h-8',
    md: 'w-10 h-10',
    lg: 'w-12 h-12',
    xl: 'w-16 h-16',
  },
  full: {
    xs: 'w-16 h-6',
    sm: 'w-24 h-9',
    md: 'w-32 h-12',
    lg: 'w-40 h-15',
    xl: 'w-48 h-18',
  },
  wordmark: {
    xs: 'w-14 h-5',
    sm: 'w-20 h-7',
    md: 'w-28 h-10',
    lg: 'w-36 h-13',
    xl: 'w-44 h-16',
  },
};

const CONTAINER_CLASSES: Record<LogoVariant, string> = {
  icon: 'rounded-xl',
  full: 'rounded-xl',
  wordmark: 'rounded-lg',
};

interface BrandLogoProps {
  variant?: LogoVariant;
  size?: LogoSize;
  className?: string;
  ariaLabel?: string;
  showTagline?: boolean;
}

const LOGO_SVG = `/logo-notile.svg`;

export const BrandLogo: FC<BrandLogoProps> = ({
  variant = 'icon',
  size = 'md',
  className = '',
  ariaLabel = 'AbsenKu',
  showTagline = false,
}) => {
  const containerClass = CONTAINER_CLASSES[variant];
  const sizeClass = SIZE_CLASSES[variant][size];

  if (variant === 'icon') {
    return (
      <span
        className={`inline-flex items-center justify-center overflow-hidden bg-brand-600 shrink-0 ${containerClass} ${sizeClass} ${className}`}
        aria-label={ariaLabel}
        role="img"
      >
        <img
          src={LOGO_SVG}
          alt=""
          aria-hidden="true"
          className="w-full h-full object-cover"
          decoding="async"
        />
      </span>
    );
  }

  if (variant === 'wordmark') {
    return (
      <span
        className={`inline-flex items-center gap-1.5 shrink-0 ${sizeClass} ${className}`}
        aria-label={ariaLabel}
        role="img"
      >
        <img
          src={LOGO_SVG}
          alt=""
          aria-hidden="true"
          className="w-auto h-full object-contain shrink-0"
          decoding="async"
        />
        <span className="font-extrabold tracking-tight text-slate-900 whitespace-nowrap leading-none">
          AbsenKu
        </span>
      </span>
    );
  }

  // variant === 'full'
  return (
    <span
      className={`inline-flex items-center gap-2 shrink-0 ${containerClass} ${sizeClass} ${className}`}
      aria-label={ariaLabel}
      role="img"
    >
      <img
        src={LOGO_SVG}
        alt=""
        aria-hidden="true"
        className="w-auto h-full object-contain shrink-0"
        decoding="async"
      />
      <div className="min-w-0 flex flex-col justify-center leading-tight">
        <span className="font-extrabold tracking-tight text-slate-900 whitespace-nowrap leading-none">
          AbsenKu
        </span>
        {showTagline && (
          <span className="text-[10px] font-semibold text-brand-700 truncate">
            Universitas Mayasari Bakti
          </span>
        )}
      </div>
    </span>
  );
};

export default BrandLogo;
