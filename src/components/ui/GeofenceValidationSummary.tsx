import { useMemo } from 'react';
import { Info } from 'lucide-react';
import type { AttendanceRecord } from '../../types/absenku.js';

export function GeofenceValidationSummary({
  records,
  radiusMeters,
  requireGeofence = false,
}: {
  records: AttendanceRecord[];
  radiusMeters: number;
  requireGeofence?: boolean;
}) {
  const stats = useMemo(() => {
    const distances: number[] = [];
    for (const record of records) {
      if (
        typeof record.distanceMeters === 'number' &&
        Number.isFinite(record.distanceMeters)
      ) {
        distances.push(Math.max(0, record.distanceMeters));
      }
    }

    const total = distances.length;
    const within = distances.filter((distance) => distance <= radiusMeters).length;
    const outside = total - within;
    const withinPct = total > 0 ? Math.round((within / total) * 100) : 0;
    const outsidePct = total > 0 ? Math.round((outside / total) * 100) : 0;
    const avgDistance =
      total > 0
        ? Math.round(distances.reduce((sum, distance) => sum + distance, 0) / total)
        : null;
    const maxDistance = total > 0 ? Math.max(...distances) : null;

    return {
      total,
      within,
      outside,
      withinPct,
      outsidePct,
      avgDistance,
      maxDistance,
      withinWidth: total > 0 ? (within / total) * 100 : 0,
      outsideWidth: total > 0 ? (outside / total) * 100 : 0,
    };
  }, [records, radiusMeters]);

  const hasData = stats.total > 0;
  const maxExceedsRadius =
    stats.maxDistance !== null && stats.maxDistance > radiusMeters;

  return (
    <div className="space-y-3">
      {/* Horizontal stacked bar */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-slate-500">
          <span>Kepatuhan Radius</span>
          <span className="tabular-nums">
            {hasData
              ? `${stats.total} catatan berjarak`
              : 'Belum ada catatan berjarak'}
          </span>
        </div>
        <div
          className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100"
          role="img"
          aria-label={
            hasData
              ? `Dalam radius ${stats.within} catatan (${stats.withinPct}%), di luar radius ${stats.outside} catatan (${stats.outsidePct}%)`
              : 'Belum ada catatan presensi dengan data jarak'
          }
        >
          {hasData && stats.within > 0 && (
            <div
              style={{ width: `${stats.withinWidth}%`, backgroundColor: '#047857' }}
              title={`Dalam Radius (Valid): ${stats.within} catatan (${stats.withinPct}%)`}
            />
          )}
          {hasData && stats.outside > 0 && (
            <div
              style={{ width: `${stats.outsideWidth}%`, backgroundColor: '#fb7185' }}
              title={`Di Luar Radius / Ditolak: ${stats.outside} catatan (${stats.outsidePct}%)`}
            />
          )}
        </div>
      </div>

      {/* Compliance mini metric boxes */}
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/60 p-3">
          <div className="flex items-start gap-1.5 text-[11px] font-semibold leading-snug text-emerald-800">
            <span
              className="mt-0.5 h-2 w-2 rounded-full shrink-0"
              style={{ backgroundColor: '#047857' }}
              aria-hidden="true"
            />
            <span>Dalam Radius (Valid)</span>
          </div>
          <div className="mt-1 text-lg font-extrabold leading-tight text-slate-900 tabular-nums">
            {hasData ? (
              <>
                {stats.within}{' '}
                <span className="text-xs font-semibold text-emerald-700">
                  ({stats.withinPct}%)
                </span>
              </>
            ) : (
              '—'
            )}
          </div>
        </div>

        <div className="rounded-xl border border-rose-200/70 bg-rose-50/60 p-3">
          <div className="flex items-start gap-1.5 text-[11px] font-semibold leading-snug text-rose-800">
            <span
              className="mt-0.5 h-2 w-2 rounded-full shrink-0"
              style={{ backgroundColor: '#fb7185' }}
              aria-hidden="true"
            />
            <span>Di Luar Radius / Ditolak</span>
          </div>
          <div className="mt-1 text-lg font-extrabold leading-tight text-slate-900 tabular-nums">
            {hasData ? (
              <>
                {stats.outside}{' '}
                <span className="text-xs font-semibold text-rose-600">
                  ({stats.outsidePct}%)
                </span>
              </>
            ) : (
              '—'
            )}
          </div>
        </div>
      </div>

      {/* Distance metrics vs active radius */}
      <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-slate-500">
            Jarak Scan vs Radius Aktif
          </span>
          <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-bold text-slate-600 tabular-nums">
            Radius aktif: {radiusMeters} m
          </span>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-3">
          <div>
            <p className="text-[11px] font-medium leading-snug text-slate-500">
              Rata-rata jarak scan
            </p>
            <p className="mt-0.5 text-lg font-extrabold leading-tight text-slate-900 tabular-nums">
              {stats.avgDistance !== null ? `${stats.avgDistance} m` : '—'}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-medium leading-snug text-slate-500">
              Jarak terjauh
            </p>
            <p className="mt-0.5 text-lg font-extrabold leading-tight text-slate-900 tabular-nums">
              {stats.maxDistance !== null ? `${stats.maxDistance} m` : '—'}
            </p>
            {stats.maxDistance !== null && (
              <p
                className={`mt-0.5 text-[10px] font-semibold leading-snug ${
                  maxExceedsRadius ? 'text-rose-600' : 'text-emerald-700'
                }`}
              >
                {maxExceedsRadius
                  ? `Melebihi radius ${radiusMeters} m`
                  : `Dalam radius ${radiusMeters} m`}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Transparency info badge */}
      <div
        className="inline-flex items-start gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[10px] font-medium leading-snug text-slate-500"
        title={
          requireGeofence
            ? 'Kewajiban geofence aktif. Sistem hanya menyimpan catatan presensi yang berhasil; percobaan scan yang ditolak belum tercatat sebagai log.'
            : 'Kewajiban geofence opsional. Sistem hanya menyimpan catatan presensi yang berhasil; percobaan scan yang ditolak belum tercatat sebagai log.'
        }
      >
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
        <span>Hanya dari catatan presensi tersimpan</span>
      </div>
    </div>
  );
}
