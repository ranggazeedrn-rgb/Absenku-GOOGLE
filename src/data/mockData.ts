import type {
  AppNotification,
  AppSettings,
  AttendanceRecord,
  AuditLogEntry,
  Cohort,
  DailyUniform,
  Holiday,
  JournalEntry,
  LeaveRequest,
  Placement,
  PklLocation,
  SchoolSchedule,
  User,
} from '../types/absenku.js';
import { getWibTimeParts } from '../utils/attendanceLogic.js';

export function buildWorkingDatesBeforeToday(count: number, todayIso: string): string[] {
  const [y, m, d] = todayIso.split('-').map(Number);
  const cursor = new Date(Date.UTC(y, m - 1, d));
  const dates: string[] = [];

  while (dates.length < count) {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
    const day = cursor.getUTCDay();
    if (day !== 0 && day !== 6) {
      const yy = cursor.getUTCFullYear();
      const mm = String(cursor.getUTCMonth() + 1).padStart(2, '0');
      const dd = String(cursor.getUTCDate()).padStart(2, '0');
      dates.push(`${yy}-${mm}-${dd}`);
    }
  }
  return dates.reverse();
}

export const INITIAL_SETTINGS: AppSettings = {
  allowManualAttendance: true,
  defaultWorkStart: '08:00',
  defaultWorkEnd: '16:00',
  defaultToleranceMinutes: 15,
  maxAttachmentMb: 2,
  requireGeofence: false,
  requireDynamicQr: false,
  geofenceRadiusMeters: 100,
  breakStart: '12:00',
  breakEnd: '13:00',
  workRules: [
    'Wajib memakai name tag peserta PKL selama berada di lingkungan kampus.',
    'Dilarang merokok, bermain game, atau panggilan video pribadi saat jam kerja.',
    'Berpakaian rapi, sopan, dan sesuai ketentuan seragam harian.',
    'Menjaga kebersihan meja kerja dan mengikuti arahan pembimbing lapangan.',
  ],
};

export const INITIAL_SCHOOL_SCHEDULES: SchoolSchedule[] = [
  {
    id: 'sch-1',
    schoolName: 'SMK Muhammadiyah',
    wave: 1,
    startDate: '2026-12-07',
    endDate: '2027-04-07',
    status: 'aktif',
    notes: 'Gelombang 1',
    aliases: ['SMK Muhammadiyah Tasikmalaya', 'SMK Muhammadiyah Kota Tasikmalaya'],
  },
  {
    id: 'sch-2',
    schoolName: 'SMK Bantar Kalong',
    wave: 1,
    startDate: '2026-12-07',
    endDate: '2027-04-07',
    status: 'aktif',
    notes: 'Gelombang 1',
    aliases: [],
  },
  {
    id: 'sch-3',
    schoolName: 'SMK Al-Khoiriyah',
    wave: 1,
    startDate: '2026-12-07',
    endDate: '2027-04-07',
    status: 'aktif',
    notes: 'Gelombang 1',
    aliases: [],
  },
  {
    id: 'sch-4',
    schoolName: 'SMK Cipatujah',
    wave: 2,
    startDate: '2027-01-11',
    endDate: '2027-05-11',
    status: 'aktif',
    notes: 'Gelombang 2',
    aliases: [],
  },
  {
    id: 'sch-5',
    schoolName: 'SMKN 4',
    wave: 2,
    startDate: '2027-01-11',
    endDate: '2027-05-11',
    status: 'aktif',
    notes: 'Gelombang 2',
    aliases: ['SMK Negeri 4 Tasikmalaya', 'SMKN 4 Tasikmalaya'],
  },
  {
    id: 'sch-6',
    schoolName: 'SMK Negeri 1 Tasikmalaya',
    wave: 1,
    startDate: '2026-12-07',
    endDate: '2027-04-07',
    status: 'aktif',
    notes: 'Gelombang 1',
    aliases: ['SMKN 1 Tasikmalaya', 'SMK N 1 Tasikmalaya'],
  },
  {
    id: 'sch-7',
    schoolName: 'SMK Negeri 2 Tasikmalaya',
    wave: 1,
    startDate: '2026-12-07',
    endDate: '2027-04-07',
    status: 'aktif',
    notes: 'Gelombang 1',
    aliases: ['SMKN 2 Tasikmalaya', 'SMK N 2 Tasikmalaya'],
  },
  {
    id: 'sch-8',
    schoolName: 'SMK Negeri 3 Tasikmalaya',
    wave: 1,
    startDate: '2026-12-07',
    endDate: '2027-04-07',
    status: 'aktif',
    notes: 'Gelombang 1',
    aliases: ['SMKN 3 Tasikmalaya', 'SMK N 3 Tasikmalaya'],
  },
  {
    id: 'sch-9',
    schoolName: 'SMK YPC Tasikmalaya',
    wave: 2,
    startDate: '2027-01-11',
    endDate: '2027-05-11',
    status: 'aktif',
    notes: 'Gelombang 2',
    aliases: ['SMK YPC'],
  },
  {
    id: 'sch-10',
    schoolName: 'SMK Bhakti Kencana Tasikmalaya',
    wave: 2,
    startDate: '2027-01-11',
    endDate: '2027-05-11',
    status: 'aktif',
    notes: 'Gelombang 2',
    aliases: ['SMK Bhakti Kencana'],
  },
  {
    id: 'sch-11',
    schoolName: 'SMK Mujahidin Tasikmalaya',
    wave: 2,
    startDate: '2027-01-11',
    endDate: '2027-05-11',
    status: 'aktif',
    notes: 'Gelombang 2',
    aliases: ['SMK Mujahidin'],
  },
];

export const INITIAL_DAILY_UNIFORMS: DailyUniform[] = [
  {
    id: 'uni-1',
    dayOfWeek: 1,
    label: 'Senin',
    uniform:
      'Kemeja putih, dasi hitam, celana/rok kain hitam (bukan jeans), kerudung hitam bagi perempuan, sepatu bebas',
    notes: 'Wajib name tag, sepatu tertutup, dan rambut rapi.',
  },
  {
    id: 'uni-2',
    dayOfWeek: 2,
    label: 'Selasa',
    uniform: 'Seragam praktek sekolah dengan bawahan hitam atau abu-abu',
    notes: 'Name tag wajib dipakai selama jam kerja.',
  },
  {
    id: 'uni-3',
    dayOfWeek: 3,
    label: 'Rabu',
    uniform: 'Baju batik (batik sekolah atau kemeja batik bebas)',
    notes: 'Batik tidak boleh ketat atau transparan; name tag tetap dipakai.',
  },
  {
    id: 'uni-4',
    dayOfWeek: 4,
    label: 'Kamis',
    uniform: 'Pakaian kasual berkerah/rapi (bukan kaos oblong)',
    notes: 'Kaos oblong, sandal, dan celana jeans tidak diperbolehkan.',
  },
  {
    id: 'uni-5',
    dayOfWeek: 5,
    label: 'Jumat',
    uniform: 'Baju koko/gamis untuk laki-laki, baju muslim untuk perempuan',
    notes: 'Berpakaian sopan dan tetap memakai name tag.',
  },
];

export const INITIAL_COHORTS: Cohort[] = [
  {
    id: 'coh-1',
    name: 'PKL Kampus UMB — Semester Ganjil 2026/2027',
    academicYear: '2026/2027',
    startDate: '2026-09-01',
    endDate: '2027-02-28',
    status: 'aktif',
  },
  {
    id: 'coh-2',
    name: 'PKL Kampus UMB — Semester Genap 2025/2026',
    academicYear: '2025/2026',
    startDate: '2026-01-05',
    endDate: '2026-06-30',
    status: 'arsip',
  },
];

// Seluruh unit kerja berada di lingkungan Kampus Universitas Mayasari Bakti (jam kerja 08:00 - 16:00 WIB)
export const INITIAL_LOCATIONS: PklLocation[] = [
  {
    id: 'unit-1',
    name: 'UPT Teknologi Informasi & Pangkalan Data (TIPD)',
    address: 'Gedung Rektorat Lt. 2, Kampus Universitas Mayasari Bakti',
    barcodeCode: 'UMB-UNIT-TIPD-01',
    lat: -7.3308,
    lng: 108.2236,
    radiusMeters: 100,
    workStart: '08:00',
    workEnd: '16:00',
    toleranceMinutes: 15,
    active: true,
  },
  {
    id: 'unit-2',
    name: 'Biro Administrasi Akademik & Kemahasiswaan (BAAK)',
    address: 'Gedung Rektorat Lt. 1, Kampus Universitas Mayasari Bakti',
    barcodeCode: 'UMB-UNIT-BAAK-02',
    lat: -7.3309,
    lng: 108.2237,
    radiusMeters: 100,
    workStart: '08:00',
    workEnd: '16:00',
    toleranceMinutes: 15,
    active: true,
  },
  {
    id: 'unit-3',
    name: 'Unit Perpustakaan & Arsip Digital',
    address: 'Gedung Perpustakaan Pusat Lt. 1, Kampus Universitas Mayasari Bakti',
    barcodeCode: 'UMB-UNIT-PERPUS-03',
    lat: -7.3307,
    lng: 108.2238,
    radiusMeters: 100,
    workStart: '08:00',
    workEnd: '16:00',
    toleranceMinutes: 15,
    active: true,
  },
  {
    id: 'unit-4',
    name: 'Lembaga Penelitian & Pengabdian Masyarakat (LPPM)',
    address: 'Gedung Riset & Layanan Akademik Lt. 2, Kampus Universitas Mayasari Bakti',
    barcodeCode: 'UMB-UNIT-LPPM-04',
    lat: -7.331,
    lng: 108.2235,
    radiusMeters: 100,
    workStart: '08:00',
    workEnd: '16:00',
    toleranceMinutes: 15,
    active: true,
  },
];

const STUDENT_NAMES: Array<{
  name: string;
  kelas: string;
  jurusan: string;
  schoolOrigin: string;
  studentInfo: string;
}> = [
  {
    name: 'Rizky Pratama',
    kelas: 'XII RPL 1',
    jurusan: 'Rekayasa Perangkat Lunak',
    schoolOrigin: 'SMK Negeri 1 Tasikmalaya',
    studentInfo:
      'Menguasai dasar pengembangan web (HTML, CSS, React) dan pengelolaan basis data MySQL. Guru pendamping sekolah: Ibu Rina (0813-2201-4401).',
  },
  {
    name: 'Nadia Putri Azzahra',
    kelas: 'XII OTKP 1',
    jurusan: 'Otomatisasi & Tata Kelola Perkantoran',
    schoolOrigin: 'SMK Negeri 2 Tasikmalaya',
    studentInfo:
      'Terampil dalam pengarsipan surat menyurat digital, korespondensi administrasi akademik, dan pengolahan dokumen perkantoran.',
  },
  {
    name: 'Fajar Nugraha',
    kelas: 'XII TKJ 2',
    jurusan: 'Teknik Komputer & Jaringan',
    schoolOrigin: 'SMK YPC Tasikmalaya',
    studentInfo:
      'Berpengalaman merawat perangkat komputer laboratorium, instalasi jaringan LAN kampus, dan pencatatan inventaris perangkat keras.',
  },
  {
    name: 'Salsa Bila Maharani',
    kelas: 'XII AKL 1',
    jurusan: 'Akuntansi & Keuangan Lembaga',
    schoolOrigin: 'SMK Negeri 1 Tasikmalaya',
    studentInfo:
      'Fokus pada rekapitulasi administrasi dokumen kegiatan penelitian, validasi berkas proposal, serta pengolahan spreadsheet.',
  },
  {
    name: 'Dimas Aditya Saputra',
    kelas: 'XII RPL 2',
    jurusan: 'Rekayasa Perangkat Lunak',
    schoolOrigin: 'SMK Muhammadiyah Tasikmalaya',
    studentInfo:
      'Memiliki minat pada pemeliharaan sistem informasi, dokumentasi bug aplikasi portal akademik, dan desain antarmuka.',
  },
  {
    name: 'Aulia Rahma Dewi',
    kelas: 'XII BDP 1',
    jurusan: 'Bisnis Daring & Pemasaran',
    schoolOrigin: 'SMK Negeri 3 Tasikmalaya',
    studentInfo:
      'Bertugas membantu publikasi informasi layanan kemahasiswaan, penyusunan infografis alur registrasi, dan pelayanan loket.',
  },
  {
    name: 'Bagas Kurniawan',
    kelas: 'XII TKJ 1',
    jurusan: 'Teknik Komputer & Jaringan',
    schoolOrigin: 'SMK Negeri 2 Tasikmalaya',
    studentInfo:
      'Terampil dalam katalogisasi sistem otomasi perpustakaan, pengecekan barcode koleksi, serta dukungan teknis perangkat baca.',
  },
  {
    name: 'Citra Lestari',
    kelas: 'XII OTKP 2',
    jurusan: 'Otomatisasi & Tata Kelola Perkantoran',
    schoolOrigin: 'SMK Bhakti Kencana Tasikmalaya',
    studentInfo:
      'Teliti dalam penataan arsip digital surat masuk/keluar serta koordinasi jadwal kegiatan pengabdian masyarakat.',
  },
  {
    name: 'Raka Mahesa',
    kelas: 'XII RPL 1',
    jurusan: 'Rekayasa Perangkat Lunak',
    schoolOrigin: 'SMK YPC Tasikmalaya',
    studentInfo:
      'Aktif membantu otomasi laporan harian unit TIPD serta pengujian tampilan responsif halaman informasi kampus.',
  },
  {
    name: 'Intan Permata Sari',
    kelas: 'XII AKL 2',
    jurusan: 'Akuntansi & Keuangan Lembaga',
    schoolOrigin: 'SMK Negeri 1 Tasikmalaya',
    studentInfo:
      'Bertanggung jawab dalam rekapitulasi data administrasi akademik mahasiswa baru dan pengecekan berkas persyaratan.',
  },
  {
    name: 'Ilham Ramadhan',
    kelas: 'XII MM 1',
    jurusan: 'Multimedia / Desain Komunikasi Visual',
    schoolOrigin: 'SMK Negeri 4 Tasikmalaya',
    studentInfo:
      'Berpengalaman membuat materi visual banner perpustakaan digital dan dokumentasi foto kegiatan literasi kampus.',
  },
  {
    name: 'Putri Wulandari',
    kelas: 'XII OTKP 1',
    jurusan: 'Otomatisasi & Tata Kelola Perkantoran',
    schoolOrigin: 'SMK Negeri 2 Tasikmalaya',
    studentInfo:
      'Membantu indeksasi naskah jurnal pengabdian dosen serta verifikasi daftar pustaka pada unit LPPM.',
  },
  {
    name: 'Alif Maulana Yusuf',
    kelas: 'XII TKJ 1',
    jurusan: 'Teknik Komputer & Jaringan',
    schoolOrigin: 'SMK Mujahidin Tasikmalaya',
    studentInfo:
      'Memantau kestabilan koneksi Wi-Fi area rektorat dan pencadangan data harian server unit TIPD.',
  },
  {
    name: 'Zahra Khairunnisa',
    kelas: 'XII AKL 1',
    jurusan: 'Akuntansi & Keuangan Lembaga',
    schoolOrigin: 'SMK Negeri 3 Tasikmalaya',
    studentInfo:
      'Membantu verifikasi berkas administrasi surat keterangan aktif kuliah serta rekap log layanan loket BAAK.',
  },
  {
    name: 'Kevin Anggara',
    kelas: 'XII RPL 2',
    jurusan: 'Rekayasa Perangkat Lunak',
    schoolOrigin: 'SMK YPC Tasikmalaya',
    studentInfo:
      'Berpartisipasi dalam digitalisasi katalog referensi perpustakaan dan pelabelan koleksi buku baru.',
  },
  {
    name: 'Mega Puspita',
    kelas: 'XII OTKP 2',
    jurusan: 'Otomatisasi & Tata Kelola Perkantoran',
    schoolOrigin: 'SMK Negeri 1 Tasikmalaya',
    studentInfo:
      'Menangani pengarsipan dokumen hibah penelitian internal dosen serta penjadwalan rapat review LPPM.',
  },
  {
    name: 'Daffa Alfarizi',
    kelas: 'XII TKJ 2',
    jurusan: 'Teknik Komputer & Jaringan',
    schoolOrigin: 'SMK Negeri 4 Tasikmalaya',
    studentInfo:
      'Membantu perawatan printer, pemindai barcode unit kerja, dan konfigurasi perangkat kerja staf kampus.',
  },
  {
    name: 'Tiara Kusuma',
    kelas: 'XII BDP 2',
    jurusan: 'Bisnis Daring & Pemasaran',
    schoolOrigin: 'SMK Muhammadiyah Tasikmalaya',
    studentInfo:
      'Membantu layanan informasi akademik mahasiswa baru dan penyusunan laporan rekapitulasi harian.',
  },
  {
    name: 'Hafiz Nurhakim',
    kelas: 'XII MM 2',
    jurusan: 'Multimedia / Desain Komunikasi Visual',
    schoolOrigin: 'SMK Negeri 2 Tasikmalaya',
    studentInfo:
      'Bertugas dalam dokumentasi digital koleksi arsip kampus dan desain panduan pengguna perpustakaan.',
  },
  {
    name: 'Lutfia Azzura',
    kelas: 'XII AKL 2',
    jurusan: 'Akuntansi & Keuangan Lembaga',
    schoolOrigin: 'SMK Bhakti Kencana Tasikmalaya',
    studentInfo:
      'Membantu rekapitulasi laporan administrasi pengabdian masyarakat serta pengecekan kelengkapan dokumen LPPM.',
  },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function createInitialUsers(): User[] {
  const supervisors: User[] = [
    {
      id: 'pem-1',
      name: 'Budi Santoso, S.Kom., M.T.',
      email: 'pembimbing@absenku.test',
      password: 'password',
      role: 'pembimbing',
      jurusan: 'Fakultas Teknik & Ilmu Komputer · UMB',
      phone: '081223450011',
      active: true,
      avatarInitials: 'BS',
    },
    {
      id: 'pem-2',
      name: 'Siti Rahmawati, S.E., M.M.',
      email: 'pembimbing2@absenku.test',
      password: 'password',
      role: 'pembimbing',
      jurusan: 'Fakultas Ekonomi & Bisnis · UMB',
      phone: '081223450022',
      active: true,
      avatarInitials: 'SR',
    },
  ];

  const admin: User = {
    id: 'adm-1',
    name: 'Hendra Wijaya, M.Kom.',
    email: 'admin@absenku.test',
    password: 'password',
    role: 'admin',
    jurusan: 'Pengelola PKL Kampus Universitas Mayasari Bakti',
    phone: '081123450099',
    active: true,
    avatarInitials: 'HW',
  };

  const unitIds = INITIAL_LOCATIONS.map((u) => u.id);

  const students: User[] = STUDENT_NAMES.map((item, idx) => {
    const num = idx + 1;
    const nim = `2401${String(num).padStart(3, '0')}`;
    const pembimbingId = idx < 11 ? 'pem-1' : 'pem-2';
    const locationId = unitIds[idx % unitIds.length];

    return {
      id: `sis-${num}`,
      name: item.name,
      email: `siswa${num}@absenku.test`,
      password: 'password',
      role: 'siswa',
      nis: nim,
      kelas: item.kelas,
      jurusan: item.jurusan,
      schoolOrigin: item.schoolOrigin,
      studentInfo: item.studentInfo,
      phone: `0852${String(10001000 + num * 137).slice(0, 8)}`,
      active: true,
      cohortId: 'coh-1',
      pembimbingId,
      locationId,
      avatarInitials: getInitials(item.name),
    };
  });

  return [...students, ...supervisors, admin];
}

export function createInitialPlacements(users: User[]): Placement[] {
  return users
    .filter((u) => u.role === 'siswa')
    .map((s, idx) => ({
      id: `plc-${idx + 1}`,
      studentId: s.id,
      locationId: s.locationId ?? 'unit-1',
      pembimbingId: s.pembimbingId ?? 'pem-1',
      cohortId: s.cohortId ?? 'coh-1',
      startDate: '2026-09-01',
      endDate: '2027-02-28',
      active: true,
    }));
}

export const INITIAL_HOLIDAYS: Holiday[] = [
  { id: 'hol-1', date: '2026-12-25', name: 'Hari Raya Natal', type: 'nasional' },
  { id: 'hol-2', date: '2027-01-01', name: 'Tahun Baru Masehi', type: 'nasional' },
  { id: 'hol-3', date: '2026-11-12', name: 'Dies Natalis Universitas Mayasari Bakti', type: 'kampus' },
];

export function createInitialAttendance(users: User[], todayIso: string): AttendanceRecord[] {
  const students = users.filter((u) => u.role === 'siswa');
  const pastDates = buildWorkingDatesBeforeToday(30, todayIso);
  const records: AttendanceRecord[] = [];
  const unitBarcodeMap = new Map(INITIAL_LOCATIONS.map((u) => [u.id, u.barcodeCode]));
  let counter = 1;

  pastDates.forEach((date, dayIdx) => {
    students.forEach((student, stuIdx) => {
      const seed = (dayIdx * 31 + stuIdx * 17 + 7) % 100;
      const unitId = student.locationId ?? 'unit-1';
      const unitBarcode = unitBarcodeMap.get(unitId) ?? 'UMB-UNIT-TIPD-01';
      let status: AttendanceRecord['status'] = 'hadir';
      let checkInTime: string | undefined = `07:${String(42 + (seed % 18)).padStart(2, '0')}`;
      let checkOutTime: string | undefined = `16:${String(2 + (seed % 18)).padStart(2, '0')}`;
      let scannedBarcode: string | undefined = unitBarcode;
      let checkOutBarcode: string | undefined = unitBarcode;

      if (seed >= 80 && seed < 90) {
        status = 'terlambat';
        checkInTime = `08:${String(18 + (seed % 25)).padStart(2, '0')}`;
      } else if (seed >= 90 && seed < 94) {
        status = 'izin';
        checkInTime = undefined;
        checkOutTime = undefined;
        scannedBarcode = undefined;
        checkOutBarcode = undefined;
      } else if (seed >= 94 && seed < 96) {
        status = 'sakit';
        checkInTime = undefined;
        checkOutTime = undefined;
        scannedBarcode = undefined;
        checkOutBarcode = undefined;
      } else if (seed >= 96) {
        status = 'alpa';
        checkInTime = undefined;
        checkOutTime = undefined;
        scannedBarcode = undefined;
        checkOutBarcode = undefined;
      }

      records.push({
        id: `att-${counter++}`,
        studentId: student.id,
        locationId: unitId,
        date,
        status,
        checkInTime,
        checkOutTime,
        scannedBarcode,
        checkOutBarcode,
      });
    });
  });

  // Today's partial attendance: siswa1 (index 0) & several others haven't checked in yet
  students.forEach((student, idx) => {
    if (idx === 0 || idx === 3 || idx === 6 || idx === 11 || idx === 15) {
      return;
    }
    const unitId = student.locationId ?? 'unit-1';
    const unitBarcode = unitBarcodeMap.get(unitId) ?? 'UMB-UNIT-TIPD-01';
    const isLate = idx === 4 || idx === 12;
    const isIzin = idx === 9;
    records.push({
      id: `att-today-${idx + 1}`,
      studentId: student.id,
      locationId: unitId,
      date: todayIso,
      status: isIzin ? 'izin' : isLate ? 'terlambat' : 'hadir',
      checkInTime: isIzin
        ? undefined
        : isLate
        ? `08:${22 + (idx % 12)}`
        : `07:${48 + (idx % 10)}`,
      scannedBarcode: isIzin ? undefined : unitBarcode,
    });
  });

  return records;
}

export function createInitialJournals(users: User[], todayIso: string): JournalEntry[] {
  const pastDates = buildWorkingDatesBeforeToday(8, todayIso);
  const d = (offsetFromEnd: number) =>
    pastDates[Math.max(0, pastDates.length - 1 - offsetFromEnd)] ?? todayIso;

  const sampleActivities = [
    {
      studentId: 'sis-1',
      pembimbingId: 'pem-1',
      date: d(0),
      activity: 'Pemeliharaan portal akademik dan validasi data KRS mahasiswa',
      description:
        'Membantu tim UPT TIPD memeriksa log sinkronisasi KRS semester berjalan serta mendokumentasikan kendala input nilai.',
      durationMinutes: 360,
      status: 'menunggu' as const,
    },
    {
      studentId: 'sis-1',
      pembimbingId: 'pem-1',
      date: d(1),
      activity: 'Pembaruan antarmuka halaman informasi beasiswa kampus',
      description:
        'Menyesuaikan tampilan tabel persyaratan beasiswa pada layar ponsel agar mahasiswa dapat membaca syarat tanpa scroll horizontal.',
      durationMinutes: 420,
      status: 'disetujui' as const,
      supervisorNote: 'Dokumentasi rapi dan hasil uji responsif sudah sesuai standar UPT TIPD.',
    },
    {
      studentId: 'sis-1',
      pembimbingId: 'pem-1',
      date: d(3),
      activity: 'Rekapitulasi data inventaris perangkat laboratorium komputer',
      description:
        'Mendata 64 unit PC laboratorium terpadu dan memverifikasi label aset bersama staf sarana prasarana.',
      durationMinutes: 300,
      status: 'revisi' as const,
      supervisorNote: 'Mohon tambahkan jumlah perangkat yang memerlukan peremajaan dan nomor ruangannya.',
    },
    {
      studentId: 'sis-2',
      pembimbingId: 'pem-1',
      date: d(0),
      activity: 'Pengarsipan digital surat keterangan aktif kuliah di BAAK',
      description:
        'Melakukan pemindaian dan penamaan berkas surat keterangan mahasiswa aktif bulan berjalan sesuai standar BAAK.',
      durationMinutes: 390,
      status: 'menunggu' as const,
    },
    {
      studentId: 'sis-3',
      pembimbingId: 'pem-1',
      date: d(0),
      activity: 'Katalogisasi koleksi buku referensi baru di Perpustakaan Pusat',
      description:
        'Menginput metadata 45 judul buku teknik informatika ke sistem otomasi perpustakaan serta menempelkan label barcode koleksi.',
      durationMinutes: 330,
      status: 'menunggu' as const,
    },
    {
      studentId: 'sis-4',
      pembimbingId: 'pem-1',
      date: d(1),
      activity: 'Pendampingan verifikasi berkas proposal pengabdian dosen di LPPM',
      description:
        'Memeriksa kelengkapan lembar pengesahan dan format unggahan proposal hibah internal kampus.',
      durationMinutes: 360,
      status: 'disetujui' as const,
      supervisorNote: 'Bagus, lanjutkan pendampingan rekap proposal fakultas lain.',
    },
    {
      studentId: 'sis-6',
      pembimbingId: 'pem-1',
      date: d(0),
      activity: 'Penyusunan infografis alur layanan administrasi mahasiswa baru',
      description:
        'Membuat materi informasi visual alur registrasi ulang mahasiswa di loket BAAK Universitas Mayasari Bakti.',
      durationMinutes: 400,
      status: 'menunggu' as const,
    },
    {
      studentId: 'sis-12',
      pembimbingId: 'pem-2',
      date: d(0),
      activity: 'Monitoring cadangan basis data harian server kampus',
      description:
        'Memeriksa status pencadangan otomatis harian serta mencatat kapasitas penyimpanan server di ruang data TIPD.',
      durationMinutes: 360,
      status: 'menunggu' as const,
    },
    {
      studentId: 'sis-14',
      pembimbingId: 'pem-2',
      date: d(1),
      activity: 'Penyusunan indeks artikel jurnal pengabdian masyarakat',
      description:
        'Membantu editor LPPM memeriksa format daftar pustaka naskah terbitan semester ganjil.',
      durationMinutes: 340,
      status: 'disetujui' as const,
      supervisorNote: 'Format sitasi konsisten dan rapi.',
    },
  ];

  return sampleActivities.map((item, idx) => ({
    id: `jrn-${idx + 1}`,
    ...item,
    createdAt: `${item.date} 15:45`,
    reviewedAt: item.status !== 'menunggu' ? `${item.date} 17:10` : undefined,
  }));
}

export function createInitialLeaves(todayIso: string): LeaveRequest[] {
  const pastDates = buildWorkingDatesBeforeToday(5, todayIso);
  const yesterday = pastDates[pastDates.length - 1] ?? todayIso;
  const twoDaysAgo = pastDates[pastDates.length - 2] ?? todayIso;

  return [
    {
      id: 'lve-1',
      studentId: 'sis-1',
      pembimbingId: 'pem-1',
      type: 'izin',
      startDate: todayIso,
      endDate: todayIso,
      reason: 'Mengikuti seminar proposal tugas akhir program studi pada sesi siang.',
      status: 'menunggu',
      createdAt: `${yesterday} 19:20`,
    },
    {
      id: 'lve-2',
      studentId: 'sis-10',
      pembimbingId: 'pem-1',
      type: 'sakit',
      startDate: todayIso,
      endDate: todayIso,
      reason: 'Demam sejak semalam dan disarankan istirahat oleh dokter klinik kampus.',
      attachmentName: 'surat_keterangan_dokter.jpg',
      attachmentSizeBytes: 342_000,
      status: 'disetujui',
      supervisorNote: 'Semoga lekas sembuh, istirahat yang cukup.',
      createdAt: `${todayIso} 06:30`,
      reviewedAt: `${todayIso} 07:05`,
    },
    {
      id: 'lve-3',
      studentId: 'sis-5',
      pembimbingId: 'pem-1',
      type: 'izin',
      startDate: yesterday,
      endDate: yesterday,
      reason: 'Keperluan pengurusan dokumen kependudukan bersama orang tua.',
      status: 'menunggu',
      createdAt: `${twoDaysAgo} 16:00`,
    },
    {
      id: 'lve-4',
      studentId: 'sis-13',
      pembimbingId: 'pem-2',
      type: 'sakit',
      startDate: twoDaysAgo,
      endDate: twoDaysAgo,
      reason: 'Sakit gigi dan menjalani perawatan di klinik gigi.',
      status: 'ditolak',
      supervisorNote: 'Mohon lampirkan surat keterangan dari klinik/dokter agar dapat diproses.',
      createdAt: `${twoDaysAgo} 07:40`,
      reviewedAt: `${twoDaysAgo} 09:15`,
    },
  ];
}

export function createInitialNotifications(todayIso: string): AppNotification[] {
  return [
    {
      id: 'notif-1',
      userId: 'sis-1',
      title: 'Pengingat Scan Barcode Absen Masuk',
      message: 'Silakan pindai barcode pada unit kerja UPT TIPD sebelum pukul 08:15 WIB untuk tercatat Hadir tepat waktu.',
      category: 'absensi',
      createdAt: `${todayIso} 07:40`,
      read: false,
    },
    {
      id: 'notif-2',
      userId: 'sis-1',
      title: 'Jurnal Perlu Revisi',
      message: 'Dosen pembimbing meminta revisi pada jurnal "Rekapitulasi data inventaris perangkat laboratorium komputer".',
      category: 'jurnal',
      createdAt: `${todayIso} 08:15`,
      read: false,
    },
    {
      id: 'notif-3',
      userId: 'sis-1',
      title: 'Jurnal Disetujui',
      message: 'Jurnal kegiatan "Pembaruan antarmuka halaman informasi beasiswa kampus" telah disetujui pembimbing.',
      category: 'jurnal',
      createdAt: 'Kemarin 17:10',
      read: true,
    },
    {
      id: 'notif-4',
      userId: 'pem-1',
      title: '4 Jurnal Menunggu Verifikasi',
      message: 'Terdapat jurnal harian baru dari peserta PKL unit kampus yang menunggu persetujuan Anda.',
      category: 'jurnal',
      createdAt: `${todayIso} 08:00`,
      read: false,
    },
    {
      id: 'notif-5',
      userId: 'adm-1',
      title: 'Rekap Kehadiran Unit Kerja Siap',
      message: 'Laporan presensi seluruh unit kerja Kampus Universitas Mayasari Bakti siap diekspor melalui menu Laporan.',
      category: 'sistem',
      createdAt: `${todayIso} 07:30`,
      read: false,
    },
  ];
}

export function createInitialAuditLogs(todayIso: string): AuditLogEntry[] {
  return [
    {
      id: 'aud-1',
      actorName: 'Hendra Wijaya, M.Kom.',
      actorRole: 'admin',
      action: 'Perbarui Unit Kerja',
      target: 'UPT Teknologi Informasi & Pangkalan Data (TIPD)',
      detail: 'Menetapkan kode barcode UMB-UNIT-TIPD-01 dan jam kerja 08:00 - 16:00 WIB.',
      timestamp: `${todayIso} 07:50`,
    },
    {
      id: 'aud-2',
      actorName: 'Budi Santoso, S.Kom., M.T.',
      actorRole: 'pembimbing',
      action: 'Setujui Izin',
      target: 'Intan Permata Sari (2401010)',
      detail: 'Menyetujui pengajuan sakit dengan lampiran surat keterangan dokter.',
      timestamp: `${todayIso} 07:05`,
    },
    {
      id: 'aud-3',
      actorName: 'Hendra Wijaya, M.Kom.',
      actorRole: 'admin',
      action: 'Aktifkan Angkatan',
      target: 'PKL Kampus UMB — Semester Ganjil 2026/2027',
      detail: 'Sebanyak 20 mahasiswa terdaftar aktif pada 4 unit kerja kampus.',
      timestamp: 'Kemarin 14:20',
    },
  ];
}

export function createInitialSnapshot() {
  const { dateIso } = getWibTimeParts();
  const users = createInitialUsers();
  return {
    todayIso: dateIso,
    users,
    locations: INITIAL_LOCATIONS,
    cohorts: INITIAL_COHORTS,
    placements: createInitialPlacements(users),
    holidays: INITIAL_HOLIDAYS,
    attendance: createInitialAttendance(users, dateIso),
    journals: createInitialJournals(users, dateIso),
    leaves: createInitialLeaves(dateIso),
    notifications: createInitialNotifications(dateIso),
    auditLogs: createInitialAuditLogs(dateIso),
    settings: INITIAL_SETTINGS,
  };
}
