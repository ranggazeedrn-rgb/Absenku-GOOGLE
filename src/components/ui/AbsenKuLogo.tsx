export const ABSENKU_LOGO_SRC = '/src/assets/images/absenku_logo_1796917103580.jpg';

const SIZE_CLASSES = {
  sm: 'w-9 h-9 rounded-xl',
  md: 'w-11 h-11 rounded-[14px]',
  lg: 'w-14 h-14 rounded-2xl',
} as const;

export function AbsenKuLogo({
  size = 'md',
  className = '',
}: {
  size?: keyof typeof SIZE_CLASSES;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center justify-center overflow-hidden bg-[#065f46] shadow-xs ring-1 ring-black/5 shrink-0 ${SIZE_CLASSES[size]} ${className}`}
    >
      <img
        src={ABSENKU_LOGO_SRC}
        alt="Logo AbsenKu"
        referrerPolicy="no-referrer"
        className="w-full h-full object-cover scale-[1.86] select-none"
      />
    </span>
  );
}
