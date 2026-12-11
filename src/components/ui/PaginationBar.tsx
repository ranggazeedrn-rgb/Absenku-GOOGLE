import { ChevronLeft, ChevronRight } from 'lucide-react';

export function PaginationBar({
  page,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
}: {
  page: number;
  totalPages?: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (nextPage: number) => void;
}) {
  if (totalItems === 0) return null;

  const resolvedTotalPages = totalPages ?? Math.max(1, Math.ceil(totalItems / Math.max(1, pageSize)));
  const safePage = Math.max(1, Math.min(page, resolvedTotalPages));
  const start = (safePage - 1) * pageSize + 1;
  const end = Math.min(totalItems, safePage * pageSize);

  const pageNumbers: number[] = [];
  const windowStart = Math.max(1, safePage - 2);
  const windowEnd = Math.min(resolvedTotalPages, safePage + 2);
  for (let p = windowStart; p <= windowEnd; p++) {
    pageNumbers.push(p);
  }

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2">
      <span className="text-xs text-slate-600 tabular-nums">
        Menampilkan <strong className="text-slate-900">{start}–{end}</strong> dari{' '}
        <strong className="text-slate-900">{totalItems}</strong> data · Halaman {safePage}/{resolvedTotalPages}
      </span>

      {resolvedTotalPages > 1 && (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => onPageChange(Math.max(1, safePage - 1))}
            className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 disabled:opacity-40 transition-colors"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Sebelumnya</span>
          </button>

          <div className="hidden sm:flex items-center gap-1">
            {pageNumbers.map((num) => (
              <button
                key={num}
                type="button"
                onClick={() => onPageChange(num)}
                aria-current={num === safePage ? 'page' : undefined}
                className={`min-w-[38px] min-h-[40px] px-2 rounded-xl text-xs font-bold tabular-nums transition-colors ${
                  num === safePage
                    ? 'bg-brand-600 text-white'
                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {num}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={safePage >= resolvedTotalPages}
            onClick={() => onPageChange(Math.min(resolvedTotalPages, safePage + 1))}
            className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 disabled:opacity-40 transition-colors"
          >
            <span>Berikutnya</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
