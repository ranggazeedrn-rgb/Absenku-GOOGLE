import type {
  AttendanceRecord,
  AttendanceStatus,
  JournalEntry,
  LeaveRequest,
  PklLocation,
  User,
} from '../types/absenku.js';

export const WIB_TIMEZONE = 'Asia/Jakarta';

export interface WibTimeParts {
  dateIso: string; // YYYY-MM-DD
  hours: number;
  minutes: number;
  seconds: number;
  timeFormatted: string; // HH:mm:ss
  hmFormatted: string; // HH:mm
  fullDateIndonesian: string;
}

export const INDONESIAN_DAYS = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
];

export const INDONESIAN_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export function getWibTimeParts(now: Date = new Date()): WibTimeParts {
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60_000;
  const wibDate = new Date(utcMs + 7 * 3_600_000);

  const year = wibDate.getFullYear();
  const monthIdx = wibDate.getMonth();
  const dayOfMonth = wibDate.getDate();
  const dayOfWeek = wibDate.getDay();
  const hours = wibDate.getHours();
  const minutes = wibDate.getMinutes();
  const seconds = wibDate.getSeconds();

  const pad = (n: number) => String(n).padStart(2, '0');
  const dateIso = `${year}-${pad(monthIdx + 1)}-${pad(dayOfMonth)}`;
  const timeFormatted = `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  const hmFormatted = `${pad(hours)}:${pad(minutes)}`;
  const fullDateIndonesian = `${INDONESIAN_DAYS[dayOfWeek]}, ${dayOfMonth} ${INDONESIAN_MONTHS[monthIdx]} ${year}`;

  return {
    dateIso,
    hours,
    minutes,
    seconds,
    timeFormatted,
    hmFormatted,
    fullDateIndonesian,
  };
}

export function formatIndonesianDate(dateIso: string, shortMonth = false): string {
  const parts = dateIso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateIso;
  const [y, m, d] = parts;
  const monthName = INDONESIAN_MONTHS[m - 1] ?? '';
  const monthLabel = shortMonth ? monthName.slice(0, 3) : monthName;
  return `${d} ${monthLabel} ${y}`;
}

export function formatIndonesianDateWithDay(dateIso: string): string {
  const parts = dateIso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateIso;
  const [y, m, d] = parts;
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dayName = INDONESIAN_DAYS[dt.getUTCDay()];
  const monthName = INDONESIAN_MONTHS[m - 1] ?? '';
  return `${dayName}, ${d} ${monthName} ${y}`;
}

export function formatMonthYearIndonesian(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  return `${INDONESIAN_MONTHS[m - 1] ?? ''} ${y}`;
}

export function timeStringToMinutes(hm: string): number {
  const [h, m] = hm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

/**
 * Menentukan status Hadir atau Terlambat berdasarkan jam masuk kerja + toleransi.
 * Default jam masuk 08:00 dengan toleransi 15 menit -> <= 08:15 adalah Hadir, > 08:15 adalah Terlambat.
 */
export function evaluateCheckInStatus(
  checkInHm: string,
  workStartHm = '08:00',
  toleranceMinutes = 15
): 'hadir' | 'terlambat' {
  const checkInTotal = timeStringToMinutes(checkInHm);
  const cutoffTotal = timeStringToMinutes(workStartHm) + toleranceMinutes;
  return checkInTotal <= cutoffTotal ? 'hadir' : 'terlambat';
}

export interface BarcodeValidationResult {
  valid: boolean;
  scannedCode: string;
  matchedUnitName?: string;
  reason?: string;
}

/**
 * Memvalidasi kode barcode yang dipindai mahasiswa terhadap unit kerja penempatannya.
 */
export function validateScannedUnitBarcode(
  scannedCode: string,
  assignedUnit: PklLocation | undefined,
  allUnits: PklLocation[]
): BarcodeValidationResult {
  const cleanCode = scannedCode.trim().toUpperCase();
  if (!cleanCode) {
    return {
      valid: false,
      scannedCode: cleanCode,
      reason: 'Barcode tidak terbaca atau kosong.',
    };
  }
  if (!assignedUnit) {
    return {
      valid: false,
      scannedCode: cleanCode,
      reason: 'Mahasiswa belum memiliki penempatan unit kerja aktif.',
    };
  }
  if (!assignedUnit.active) {
    return {
      valid: false,
      scannedCode: cleanCode,
      reason: `Unit kerja ${assignedUnit.name} sedang dinonaktifkan.`,
    };
  }
  if (cleanCode === assignedUnit.barcodeCode.trim().toUpperCase()) {
    return {
      valid: true,
      scannedCode: cleanCode,
      matchedUnitName: assignedUnit.name,
    };
  }

  const otherUnit = allUnits.find(
    (u) => u.barcodeCode.trim().toUpperCase() === cleanCode
  );
  if (otherUnit) {
    return {
      valid: false,
      scannedCode: cleanCode,
      matchedUnitName: otherUnit.name,
      reason: `Barcode milik ${otherUnit.name}. Anda ditempatkan di ${assignedUnit.name}.`,
    };
  }

  return {
    valid: false,
    scannedCode: cleanCode,
    reason: 'Kode barcode tidak terdaftar pada unit kerja Kampus UMB.',
  };
}

export function calculateHaversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371e3;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function summarizeAttendanceByStatus(records: AttendanceRecord[]): {
  hadir: number;
  terlambat: number;
  izin: number;
  alpa: number;
  total: number;
  attendanceRate: number;
} {
  let hadir = 0;
  let terlambat = 0;
  let izin = 0;
  let alpa = 0;

  for (const r of records) {
    if (r.status === 'hadir') hadir++;
    else if (r.status === 'terlambat') terlambat++;
    else if (r.status === 'izin' || r.status === 'sakit') izin++;
    else if (r.status === 'alpa') alpa++;
  }

  const total = records.length;
  const presentCount = hadir + terlambat;
  const attendanceRate = total > 0 ? Math.round((presentCount / total) * 100) : 0;

  return { hadir, terlambat, izin, alpa, total, attendanceRate };
}

export function buildDailyTrendSeries(
  records: AttendanceRecord[],
  dates: string[]
): Array<{
  date: string;
  label: string;
  hadir: number;
  terlambat: number;
  izin: number;
  alpa: number;
}> {
  const byDate = new Map<
    string,
    { hadir: number; terlambat: number; izin: number; alpa: number }
  >();
  for (const d of dates) {
    byDate.set(d, { hadir: 0, terlambat: 0, izin: 0, alpa: 0 });
  }
  for (const r of records) {
    const bucket = byDate.get(r.date);
    if (!bucket) continue;
    if (r.status === 'hadir') bucket.hadir++;
    else if (r.status === 'terlambat') bucket.terlambat++;
    else if (r.status === 'izin' || r.status === 'sakit') bucket.izin++;
    else if (r.status === 'alpa') bucket.alpa++;
  }

  return dates.map((d) => {
    const [, m, day] = d.split('-');
    const b = byDate.get(d)!;
    return {
      date: d,
      label: `${Number(day)}/${Number(m)}`,
      ...b,
    };
  });
}

export interface WeeklyRecapPoint {
  weekKey: string;
  weekLabel: string;
  shortLabel: string;
  startDate: string;
  endDate: string;
  hadir: number;
  terlambat: number;
  izin: number;
  alpa: number;
  total: number;
  attendanceRate: number;
  onTimeRate: number;
  averageDailyCheckIns: number;
}

export function buildWeeklyAttendanceRecap(
  records: AttendanceRecord[],
  maxWeeks = 6,
  referenceDateIso = '2026-12-11'
): WeeklyRecapPoint[] {
  const [refY, refM, refD] = referenceDateIso.split('-').map(Number);
  const refDate = new Date(Date.UTC(refY, refM - 1, refD));
  const dayOfWeek = refDate.getUTCDay(); // 0 is Sunday, 1 is Monday
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const currentMonday = new Date(refDate.getTime() + diffToMonday * 86_400_000);

  const pad = (n: number) => String(n).padStart(2, '0');
  const toIso = (d: Date) =>
    `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

  const formatShortDayMonth = (d: Date) => {
    const day = d.getUTCDate();
    const month = INDONESIAN_MONTHS[d.getUTCMonth()]?.slice(0, 3) ?? '';
    return `${day} ${month}`;
  };

  const weeks: WeeklyRecapPoint[] = [];

  for (let i = 0; i < maxWeeks; i++) {
    const offsetWeeks = maxWeeks - 1 - i;
    const mon = new Date(currentMonday.getTime() - offsetWeeks * 7 * 86_400_000);
    const fri = new Date(mon.getTime() + 4 * 86_400_000);
    const sun = new Date(mon.getTime() + 6 * 86_400_000);

    const startIso = toIso(mon);
    const endIso = toIso(fri);
    const fullWeekEndIso = toIso(sun);

    const isCurrentWeek = offsetWeeks === 0;
    const shortLabel = `Mgg ${i + 1}`;
    const rangeStr = `${mon.getUTCDate()}–${formatShortDayMonth(fri)}`;
    const weekLabel = isCurrentWeek
      ? `Minggu Ini (${rangeStr})`
      : `Minggu ${i + 1} (${rangeStr})`;

    let hadir = 0;
    let terlambat = 0;
    let izin = 0;
    let alpa = 0;

    for (const r of records) {
      if (r.date >= startIso && r.date <= fullWeekEndIso) {
        if (r.status === 'hadir') hadir++;
        else if (r.status === 'terlambat') terlambat++;
        else if (r.status === 'izin' || r.status === 'sakit') izin++;
        else if (r.status === 'alpa') alpa++;
      }
    }

    const total = hadir + terlambat + izin + alpa;
    const present = hadir + terlambat;
    const attendanceRate = total > 0 ? Math.round((present / total) * 100) : 0;
    const onTimeRate = total > 0 ? Math.round((hadir / total) * 100) : 0;
    const averageDailyCheckIns = Math.round((present / 5) * 10) / 10;

    weeks.push({
      weekKey: `W${i + 1}-${startIso}`,
      weekLabel,
      shortLabel,
      startDate: startIso,
      endDate: endIso,
      hadir,
      terlambat,
      izin,
      alpa,
      total,
      attendanceRate,
      onTimeRate,
      averageDailyCheckIns,
    });
  }

  return weeks;
}

export function countPendingVerifications(
  journals: JournalEntry[],
  leaves: LeaveRequest[],
  pembimbingId?: string
): { pendingJournals: number; pendingLeaves: number; total: number } {
  const pendingJournals = journals.filter(
    (j) => j.status === 'menunggu' && (!pembimbingId || j.pembimbingId === pembimbingId)
  ).length;
  const pendingLeaves = leaves.filter(
    (l) => l.status === 'menunggu' && (!pembimbingId || l.pembimbingId === pembimbingId)
  ).length;

  return {
    pendingJournals,
    pendingLeaves,
    total: pendingJournals + pendingLeaves,
  };
}

export function getDistinctMonthsFromRecords(
  records: AttendanceRecord[],
  journals: JournalEntry[],
  currentDateIso: string
): string[] {
  const set = new Set<string>();
  set.add(currentDateIso.slice(0, 7));
  for (const r of records) set.add(r.date.slice(0, 7));
  for (const j of journals) set.add(j.date.slice(0, 7));
  return Array.from(set).sort((a, b) => b.localeCompare(a));
}

export interface CsvImportRowResult {
  rowNumber: number;
  name: string;
  email: string;
  role: string;
  nis: string;
  kelas: string;
  phone: string;
  schoolOrigin?: string;
  studentInfo?: string;
  valid: boolean;
  errorReason?: string;
}

export function parseAndValidateUserCsv(
  csvText: string,
  existingUsers: User[]
): CsvImportRowResult[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const firstLower = lines[0].toLowerCase();
  const hasHeader =
    firstLower.includes('nama') ||
    firstLower.includes('email') ||
    firstLower.includes('nis') ||
    firstLower.includes('nim');
  const dataLines = hasHeader ? lines.slice(1) : lines;

  const existingEmails = new Set(existingUsers.map((u) => u.email.toLowerCase()));
  const existingNis = new Set(existingUsers.map((u) => u.nis).filter(Boolean) as string[]);
  const batchEmails = new Set<string>();
  const batchNis = new Set<string>();

  return dataLines.map((line, idx) => {
    const cols = line.split(',').map((c) => c.trim());
    const [
      name = '',
      email = '',
      roleRaw = 'siswa',
      nis = '',
      kelas = '',
      phone = '',
      schoolOrigin = '',
      studentInfo = '',
    ] = cols;
    const role = roleRaw.toLowerCase();
    const errors: string[] = [];

    if (name.length < 3) errors.push('Nama minimal 3 karakter');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.push('Format email tidak sah');
    } else if (existingEmails.has(email.toLowerCase()) || batchEmails.has(email.toLowerCase())) {
      errors.push('Email sudah terdaftar atau ganda');
    }

    if (!['siswa', 'pembimbing', 'admin'].includes(role)) {
      errors.push('Peran harus siswa/pembimbing/admin');
    }

    if (role === 'siswa') {
      if (!/^\d{6,12}$/.test(nis)) {
        errors.push('NIM mahasiswa wajib 6-12 digit angka');
      } else if (existingNis.has(nis) || batchNis.has(nis)) {
        errors.push('NIM sudah digunakan');
      }
    }

    const valid = errors.length === 0;
    if (email) batchEmails.add(email.toLowerCase());
    if (nis) batchNis.add(nis);

    return {
      rowNumber: hasHeader ? idx + 2 : idx + 1,
      name,
      email,
      role: role || 'siswa',
      nis,
      kelas,
      phone: phone || '081200000000',
      schoolOrigin: schoolOrigin || undefined,
      studentInfo: studentInfo || undefined,
      valid,
      errorReason: errors.length > 0 ? errors.join('; ') : undefined,
    };
  });
}

export function getStatusLabel(status: AttendanceStatus): string {
  switch (status) {
    case 'hadir':
      return 'Hadir';
    case 'terlambat':
      return 'Terlambat';
    case 'izin':
      return 'Izin';
    case 'sakit':
      return 'Sakit';
    case 'alpa':
      return 'Alpa';
  }
}

export function getStudentLocationName(
  student: User,
  locations: PklLocation[]
): string {
  return locations.find((l) => l.id === student.locationId)?.name ?? 'Belum ditempatkan';
}
