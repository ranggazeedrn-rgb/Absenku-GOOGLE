import type { Cohort, Placement, SchoolSchedule, User } from '../types/absenku.js';
import {
  findSchoolScheduleForOrigin,
  getSchedulePeriodStatus,
  getWaveLabel,
} from './schoolSchedule.js';

export interface ParticipantPeriodInfo {
  startDate: string;
  endDate: string;
  waveLabel: string;
  periodLabel: string;
  statusLabel: 'Aktif PKL' | 'Menunggu Jadwal' | 'Selesai' | 'Terdaftar';
  statusTone: 'aktif' | 'akan-datang' | 'selesai';
}

export interface StudentIdCardQrPayload {
  v: 1;
  type: 'ABSENKU_PKL_ID';
  cardNo: string;
  id: string;
  nis: string;
  nama: string;
  sekolah: string;
  unit: string;
  pembimbing: string;
  gelombang: string;
  periode: string;
  status: string;
  institusi: 'Universitas Mayasari Bakti';
}

const SHORT_MONTHS_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

export function formatShortIndoDate(dateIso: string): string {
  const parts = dateIso.trim().split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateIso;
  const [year, month, day] = parts;
  const monthLabel = SHORT_MONTHS_ID[month - 1] ?? '';
  return monthLabel ? `${day} ${monthLabel} ${year}` : dateIso;
}

export function formatParticipantCardNumber(
  student: Pick<User, 'id' | 'nis'>,
  startDate?: string
): string {
  const yearMatch = /^(\d{4})-/.exec(startDate?.trim() ?? '');
  const year = yearMatch?.[1] ?? '2026';
  const rawIdentifier = (student.nis?.trim() || student.id.trim() || 'PESERTA')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '');
  const suffix = rawIdentifier.slice(0, 12) || 'PESERTA';
  return `UMB-PKL-${year}-${suffix}`;
}

export function resolveParticipantPeriod(params: {
  student: User;
  schoolSchedules: SchoolSchedule[];
  placements: Placement[];
  cohorts: Cohort[];
  todayIso: string;
}): ParticipantPeriodInfo {
  const { student, schoolSchedules, placements, cohorts, todayIso } = params;

  const matchedSchedule = findSchoolScheduleForOrigin(student.schoolOrigin, schoolSchedules);
  if (matchedSchedule) {
    const periodStatus = getSchedulePeriodStatus(matchedSchedule, todayIso);
    return {
      startDate: matchedSchedule.startDate,
      endDate: matchedSchedule.endDate,
      waveLabel: getWaveLabel(matchedSchedule.wave, matchedSchedule.startDate),
      periodLabel: `${formatShortIndoDate(matchedSchedule.startDate)} – ${formatShortIndoDate(
        matchedSchedule.endDate
      )}`,
      statusLabel:
        periodStatus === 'aktif'
          ? 'Aktif PKL'
          : periodStatus === 'akan-datang'
          ? 'Menunggu Jadwal'
          : 'Selesai',
      statusTone: periodStatus,
    };
  }

  const placement = placements.find((p) => p.studentId === student.id && p.active) ??
    placements.find((p) => p.studentId === student.id);
  const cohort =
    cohorts.find((c) => c.id === (placement?.cohortId ?? student.cohortId)) ??
    cohorts.find((c) => c.status === 'aktif') ??
    cohorts[0];

  const startDate = placement?.startDate ?? cohort?.startDate ?? '';
  const endDate = placement?.endDate ?? cohort?.endDate ?? '';

  if (startDate && endDate) {
    const periodStatus = getSchedulePeriodStatus({ startDate, endDate }, todayIso);
    return {
      startDate,
      endDate,
      waveLabel: cohort?.name ?? 'Program PKL Kampus',
      periodLabel: `${formatShortIndoDate(startDate)} – ${formatShortIndoDate(endDate)}`,
      statusLabel:
        periodStatus === 'aktif'
          ? 'Aktif PKL'
          : periodStatus === 'akan-datang'
          ? 'Menunggu Jadwal'
          : 'Selesai',
      statusTone: periodStatus,
    };
  }

  return {
    startDate: '',
    endDate: '',
    waveLabel: cohort?.name ?? 'Program PKL Kampus',
    periodLabel: 'Jadwal menyusul',
    statusLabel: student.active ? 'Terdaftar' : 'Selesai',
    statusTone: student.active ? 'aktif' : 'selesai',
  };
}

export function buildStudentIdCardPayload(params: {
  student: User;
  cardNumber: string;
  unitName: string;
  supervisorName: string;
  periodLabel: string;
  waveLabel: string;
}): string {
  const payload: StudentIdCardQrPayload = {
    v: 1,
    type: 'ABSENKU_PKL_ID',
    cardNo: params.cardNumber,
    id: params.student.id,
    nis: params.student.nis?.trim() || '-',
    nama: params.student.name,
    sekolah: params.student.schoolOrigin?.trim() || '-',
    unit: params.unitName || 'Belum ditempatkan',
    pembimbing: params.supervisorName || '-',
    gelombang: params.waveLabel || '-',
    periode: params.periodLabel || '-',
    status: params.student.active ? 'aktif' : 'nonaktif',
    institusi: 'Universitas Mayasari Bakti',
  };
  return JSON.stringify(payload);
}

export function parseStudentIdCardPayload(raw: string): StudentIdCardQrPayload | null {
  try {
    const parsed = JSON.parse(raw) as Partial<StudentIdCardQrPayload>;
    if (
      !parsed ||
      parsed.type !== 'ABSENKU_PKL_ID' ||
      parsed.v !== 1 ||
      typeof parsed.cardNo !== 'string' ||
      typeof parsed.id !== 'string' ||
      typeof parsed.nama !== 'string'
    ) {
      return null;
    }
    return parsed as StudentIdCardQrPayload;
  } catch {
    return null;
  }
}
