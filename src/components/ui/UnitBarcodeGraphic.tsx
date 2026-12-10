export function UnitBarcodeGraphic({
  code,
  className = '',
  compact = false,
}: {
  code: string;
  className?: string;
  compact?: boolean;
}) {
  const clean = (code || 'UMB-UNIT-01').trim().toUpperCase();
  const bars: Array<{ x: number; w: number }> = [];
  let cursor = 6;

  // Start guard bars
  bars.push({ x: cursor, w: 2 }, { x: cursor + 4, w: 1.5 });
  cursor += 9;

  for (let i = 0; i < clean.length; i++) {
    const charCode = clean.charCodeAt(i);
    const pattern = [
      (charCode % 3) + 1,
      ((charCode >> 2) % 2) + 1.5,
      ((charCode >> 4) % 3) + 1,
    ];
    for (const width of pattern) {
      bars.push({ x: cursor, w: width });
      cursor += width + 2;
    }
    cursor += 1.5;
  }

  // End guard bars
  bars.push({ x: cursor, w: 1.5 }, { x: cursor + 3.5, w: 2 });
  const totalWidth = Math.max(180, Math.ceil(cursor + 10));
  const barHeight = compact ? 32 : 44;

  return (
    <div
      className={`inline-flex flex-col items-center rounded-xl bg-white border border-slate-200 px-3 py-2 ${className}`}
    >
      <svg
        viewBox={`0 0 ${totalWidth} ${barHeight}`}
        className={compact ? 'h-8 w-full max-w-[190px]' : 'h-11 w-full max-w-[230px]'}
        aria-label={`Barcode ${clean}`}
        role="img"
      >
        {bars.map((b, idx) => (
          <rect
            key={idx}
            x={b.x}
            y={0}
            width={b.w}
            height={barHeight}
            fill="#0f172a"
            rx={0.4}
          />
        ))}
      </svg>
      <span className="mt-1 font-mono text-[11px] font-bold tracking-wider text-slate-800">
        {clean}
      </span>
    </div>
  );
}
