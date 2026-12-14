import {
  AlertCircle,
  Archive,
  Ban,
  CalendarClock,
  CheckCircle2,
  Clock,
  FileEdit,
  Info,
  XCircle,
} from 'lucide-react';
import type { AttendanceStatus } from '../../types/absenku.js';

type AnyStatus =
  | AttendanceStatus
  | 'menunggu'
  | 'disetujui'
  | 'revisi'
  | 'ditolak'
  | 'dibatalkan'
  | 'aktif'
  | 'nonaktif'
  | 'akan-datang'
  | 'selesai'
  | 'arsip'
  | 'belum';

interface StatusConfig {
  label: string;
  classes: string;
  Icon: typeof CheckCircle2;
}

const STATUS_MAP: Record<AnyStatus, StatusConfig> = {
  hadir: {
    label: 'Hadir',
    classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    Icon: CheckCircle2,
  },
  terlambat: {
    label: 'Terlambat',
    classes: 'bg-amber-50 text-amber-800 border-amber-200',
    Icon: Clock,
  },
  izin: {
    label: 'Izin',
    classes: 'bg-sky-50 text-sky-800 border-sky-200',
    Icon: Info,
  },
  sakit: {
    label: 'Sakit',
    classes: 'bg-sky-50 text-sky-800 border-sky-200',
    Icon: Info,
  },
  alpa: {
    label: 'Alpa',
    classes: 'bg-rose-50 text-rose-800 border-rose-200',
    Icon: XCircle,
  },
  belum: {
    label: 'Belum Absen',
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
    Icon: AlertCircle,
  },
  menunggu: {
    label: 'Menunggu',
    classes: 'bg-amber-50 text-amber-800 border-amber-200',
    Icon: Clock,
  },
  disetujui: {
    label: 'Disetujui',
    classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    Icon: CheckCircle2,
  },
  revisi: {
    label: 'Revisi',
    classes: 'bg-amber-50 text-amber-800 border-amber-200',
    Icon: FileEdit,
  },
  ditolak: {
    label: 'Ditolak',
    classes: 'bg-rose-50 text-rose-800 border-rose-200',
    Icon: XCircle,
  },
  dibatalkan: {
    label: 'Dibatalkan',
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
    Icon: Ban,
  },
  aktif: {
    label: 'Aktif',
    classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    Icon: CheckCircle2,
  },
  nonaktif: {
    label: 'Nonaktif',
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
    Icon: Ban,
  },
  'akan-datang': {
    label: 'Akan Datang',
    classes: 'bg-sky-50 text-sky-800 border-sky-200',
    Icon: CalendarClock,
  },
  selesai: {
    label: 'Selesai',
    classes: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    Icon: CheckCircle2,
  },
  arsip: {
    label: 'Arsip',
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
    Icon: Archive,
  },
};

export function StatusBadge({
  status,
  customLabel,
  size = 'sm',
}: {
  status: AnyStatus;
  customLabel?: string;
  size?: 'xs' | 'sm';
}) {
  const cfg = STATUS_MAP[status] ?? STATUS_MAP.belum;
  const Icon = cfg.Icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-semibold whitespace-nowrap shrink-0 ${
        size === 'xs' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
      } ${cfg.classes}`}
    >
      <Icon className={size === 'xs' ? 'w-3 h-3 shrink-0' : 'w-3.5 h-3.5 shrink-0'} aria-hidden="true" />
      <span>{customLabel ?? cfg.label}</span>
    </span>
  );
}
