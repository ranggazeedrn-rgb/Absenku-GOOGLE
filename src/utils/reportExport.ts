import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  AttendanceRecord,
  PklEvaluation,
  PklLocation,
  User,
} from '../types/absenku.js';
import { formatIndonesianDate, summarizeAttendanceByStatus } from './attendanceLogic.js';
import { scoreToGrade } from './pklEvaluation.js';

export interface AttendanceExportContext {
  title: string;
  subtitle: string;
  periodLabel: string;
  unitLabel: string;
  signerLeftTitle: string;
  signerLeftName: string;
  signerRightTitle: string;
  signerRightName: string;
  records: AttendanceRecord[];
  users: User[];
  locations: PklLocation[];
}

function statusLabel(status: string): string {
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
    default:
      return status;
  }
}

/**
 * Neutralizes spreadsheet formula injection: string cells whose first
 * non-space character could start a formula (=, +, -, @, tab, CR) are
 * prefixed with an apostrophe so Excel/Sheets render them as text.
 */
export function sanitizeExcelCell<T>(value: T): T {
  if (typeof value !== 'string') return value;
  return (/^[\s]*[=+\-@\t\r]/.test(value) ? `'${value}` : value) as T;
}

function sanitizeExcelRows<T extends Record<string, unknown>>(rows: T[]): T[] {
  return rows.map((row) => {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(row)) {
      out[key] = sanitizeExcelCell(value);
    }
    return out as T;
  });
}

function safeFileStamp(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Generates and downloads a real multi-sheet Excel (.xlsx) attendance workbook.
 */
export function exportAttendanceToExcel(ctx: AttendanceExportContext): string {
  const summary = summarizeAttendanceByStatus(ctx.records);
  const userMap = new Map(ctx.users.map((u) => [u.id, u]));
  const locMap = new Map(ctx.locations.map((l) => [l.id, l]));

  const summaryRows = [
    ['UNIVERSITAS MAYASARI BAKTI — LAPORAN PRESENSI PKL'],
    [ctx.title],
    ['Periode', ctx.periodLabel],
    ['Unit Kerja', ctx.unitLabel],
    ['Tanggal Cetak', formatIndonesianDate(safeFileStamp())],
    [],
    ['Metrik Kehadiran', 'Jumlah'],
    ['Total Catatan', ctx.records.length],
    ['Hadir Tepat Waktu', summary.hadir],
    ['Terlambat', summary.terlambat],
    ['Izin / Sakit', summary.izin],
    ['Alpa', summary.alpa],
    ['Tingkat Kehadiran (%)', `${summary.attendanceRate}%`],
  ];

  const detailRows = ctx.records.map((r, idx) => {
    const stu = userMap.get(r.studentId);
    const loc = locMap.get(r.locationId);
    return {
      No: idx + 1,
      Tanggal: r.date,
      'Nama Peserta': stu?.name ?? '-',
      'NIM / NIS': stu?.nis ?? '-',
      'Asal Sekolah / Prodi': stu?.schoolOrigin ?? stu?.jurusan ?? '-',
      'Unit Kerja': loc?.name ?? '-',
      'Jam Masuk (WIB)': r.checkInTime ?? '-',
      'Jam Pulang (WIB)': r.checkOutTime ?? '-',
      Status: statusLabel(r.status),
      Metode:
        r.verificationMethod === 'dynamic_qr'
          ? 'QR Dinamis'
          : r.isManual
          ? 'Manual'
          : 'Barcode Unit',
      Catatan: r.manualReason ?? '-',
    };
  });

  const wb = XLSX.utils.book_new();
  const wsSummary = XLSX.utils.aoa_to_sheet(
    summaryRows.map((row) => row.map((cell) => sanitizeExcelCell(cell)))
  );
  wsSummary['!cols'] = [{ wch: 28 }, { wch: 40 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan');

  const wsDetail = XLSX.utils.json_to_sheet(
    detailRows.length > 0
      ? sanitizeExcelRows(detailRows)
      : [{ No: '-', Tanggal: '-', 'Nama Peserta': 'Tidak ada data pada filter ini' }]
  );
  wsDetail['!cols'] = [
    { wch: 5 },
    { wch: 13 },
    { wch: 26 },
    { wch: 14 },
    { wch: 24 },
    { wch: 28 },
    { wch: 14 },
    { wch: 14 },
    { wch: 12 },
    { wch: 14 },
    { wch: 28 },
  ];
  XLSX.utils.book_append_sheet(wb, wsDetail, 'Detail Kehadiran');

  const fileName = `Laporan_Kehadiran_UMB_${safeFileStamp()}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return fileName;
}

/**
 * Generates and downloads an official A4 PDF with Universitas Mayasari Bakti letterhead and signature blocks.
 */
export function exportAttendanceToPdf(ctx: AttendanceExportContext): string {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const summary = summarizeAttendanceByStatus(ctx.records);
  const userMap = new Map(ctx.users.map((u) => [u.id, u]));
  const locMap = new Map(ctx.locations.map((l) => [l.id, l]));

  // Official Campus Letterhead (Kop Surat)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(10, 122, 90);
  doc.text('YAYASAN MAYASARI BAKTI', 105, 14, { align: 'center' });

  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text('UNIVERSITAS MAYASARI BAKTI', 105, 20.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    'Jl. Tamansari No. 210, Kota Tasikmalaya · Portal Presensi & Jurnal PKL (AbsenKu)',
    105,
    25.5,
    { align: 'center' }
  );

  // Double horizontal official divider
  doc.setDrawColor(10, 122, 90);
  doc.setLineWidth(0.9);
  doc.line(14, 28.5, 196, 28.5);
  doc.setLineWidth(0.25);
  doc.line(14, 30, 196, 30);

  // Document Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(ctx.title.toUpperCase(), 105, 37.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(`${ctx.unitLabel} · Periode: ${ctx.periodLabel}`, 105, 42.5, { align: 'center' });

  // KPI Summary Strip
  const kpis = [
    { label: 'Hadir', value: String(summary.hadir) },
    { label: 'Terlambat', value: String(summary.terlambat) },
    { label: 'Izin / Sakit', value: String(summary.izin) },
    { label: 'Alpa', value: String(summary.alpa) },
    { label: 'Kehadiran', value: `${summary.attendanceRate}%` },
  ];
  const boxW = 34.4;
  const startX = 14;
  kpis.forEach((k, i) => {
    const x = startX + i * (boxW + 2.5);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, 46, boxW, 13, 2, 2, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(k.label, x + boxW / 2, 50.5, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(k.value, x + boxW / 2, 56.5, { align: 'center' });
  });

  // Table rows
  const body = ctx.records.map((r, idx) => {
    const stu = userMap.get(r.studentId);
    const loc = locMap.get(r.locationId);
    return [
      String(idx + 1),
      formatIndonesianDate(r.date, true),
      `${stu?.name ?? '-'}\n(${stu?.nis ?? '-'})`,
      loc?.name ?? '-',
      `${r.checkInTime ?? '-'} / ${r.checkOutTime ?? '-'}`,
      statusLabel(r.status),
    ];
  });

  autoTable(doc, {
    startY: 63,
    head: [['No', 'Tanggal', 'Peserta PKL', 'Unit Kerja', 'Masuk / Pulang', 'Status']],
    body: body.length > 0 ? body : [['-', '-', 'Tidak ada data kehadiran pada periode ini', '-', '-', '-']],
    theme: 'grid',
    headStyles: {
      fillColor: [10, 122, 90],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    styles: {
      fontSize: 8,
      cellPadding: 2.5,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 25 },
      2: { cellWidth: 48 },
      3: { cellWidth: 46 },
      4: { cellWidth: 30, halign: 'center' },
      5: { cellWidth: 23, halign: 'center', fontStyle: 'bold' },
    },
    margin: { left: 14, right: 14 },
  });

  // Signature block
  const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 120;
  let sigY = finalY + 14;
  if (sigY > 248) {
    doc.addPage();
    sigY = 24;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(30, 41, 59);
  doc.text(`Tasikmalaya, ${formatIndonesianDate(safeFileStamp())}`, 140, sigY);

  doc.text(ctx.signerLeftTitle, 26, sigY + 7);
  doc.text(ctx.signerRightTitle, 140, sigY + 7);

  doc.setFont('helvetica', 'bold');
  doc.text(ctx.signerLeftName, 26, sigY + 29);
  doc.text(ctx.signerRightName, 140, sigY + 29);

  doc.setDrawColor(148, 163, 184);
  doc.line(24, sigY + 30.5, 82, sigY + 30.5);
  doc.line(138, sigY + 30.5, 194, sigY + 30.5);

  const fileName = `Laporan_Kehadiran_UMB_${safeFileStamp()}.pdf`;
  doc.save(fileName);
  return fileName;
}

/**
 * Generates an official PKL Final Evaluation Transcript PDF for a student.
 */
export function exportEvaluationPdf(params: {
  student: User;
  supervisorName: string;
  unitName: string;
  cohortName: string;
  evaluation: PklEvaluation;
  attendanceRate: number;
}): string {
  const { student, supervisorName, unitName, cohortName, evaluation, attendanceRate } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const gradeInfo = scoreToGrade(evaluation.finalScore);

  // Kop Surat
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(10, 122, 90);
  doc.text('YAYASAN MAYASARI BAKTI', 105, 15, { align: 'center' });

  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text('UNIVERSITAS MAYASARI BAKTI', 105, 22, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Jl. Tamansari No. 210, Kota Tasikmalaya · Lembar Penilaian Akhir Praktik Kerja Lapangan', 105, 27, {
    align: 'center',
  });

  doc.setDrawColor(10, 122, 90);
  doc.setLineWidth(0.9);
  doc.line(14, 30, 196, 30);
  doc.setLineWidth(0.25);
  doc.line(14, 31.5, 196, 31.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text('LEMBAR PENILAIAN AKHIR PKL', 105, 41, { align: 'center' });

  // Student identity grid
  doc.setFontSize(9.5);
  const infoRows: Array<[string, string]> = [
    ['Nama Peserta', student.name],
    ['NIM / NIS', student.nis ?? '-'],
    ['Asal Sekolah / Prodi', `${student.schoolOrigin ?? '-'} · ${student.jurusan ?? student.kelas ?? '-'}`],
    ['Unit Kerja Penempatan', unitName],
    ['Angkatan / Periode', cohortName],
    ['Tingkat Kehadiran', `${attendanceRate}%`],
  ];

  let y = 50;
  for (const [label, val] of infoRows) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(label, 18, y);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(`:  ${val}`, 64, y);
    y += 6.5;
  }

  // Score breakdown table
  autoTable(doc, {
    startY: y + 4,
    head: [['No', 'Komponen Penilaian', 'Bobot', 'Nilai (0-100)', 'Skor Terbobot']],
    body: [
      ['1', 'Kedisiplinan & Kehadiran', '25%', String(evaluation.disciplineScore), (evaluation.disciplineScore * 0.25).toFixed(1)],
      ['2', 'Sikap, Etika & Kerja Sama', '25%', String(evaluation.attitudeScore), (evaluation.attitudeScore * 0.25).toFixed(1)],
      ['3', 'Kinerja & Kompetensi Teknis', '30%', String(evaluation.performanceScore), (evaluation.performanceScore * 0.3).toFixed(1)],
      ['4', 'Kelengkapan Jurnal & Laporan PKL', '20%', String(evaluation.reportScore), (evaluation.reportScore * 0.2).toFixed(1)],
    ],
    foot: [
      ['', 'NILAI AKHIR PKL', '100%', `${evaluation.finalScore.toFixed(1)}`, `Predikat: ${evaluation.grade} (${gradeInfo.predicate})`],
    ],
    theme: 'grid',
    headStyles: { fillColor: [10, 122, 90], textColor: [255, 255, 255], fontSize: 9 },
    footStyles: { fillColor: [240, 253, 244], textColor: [6, 95, 70], fontStyle: 'bold', fontSize: 9.5 },
    styles: { fontSize: 9, cellPadding: 3 },
    columnStyles: {
      0: { cellWidth: 12, halign: 'center' },
      2: { cellWidth: 20, halign: 'center' },
      3: { cellWidth: 28, halign: 'center' },
      4: { cellWidth: 42, halign: 'center' },
    },
    margin: { left: 14, right: 14 },
  });

  const afterY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 155;
  if (evaluation.notes) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Catatan & Evaluasi Pembimbing:', 14, afterY + 10);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    const wrapped = doc.splitTextToSize(evaluation.notes, 180);
    doc.text(wrapped, 14, afterY + 16);
  }

  const sigY = afterY + 38;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(30, 41, 59);
  doc.text(`Tasikmalaya, ${formatIndonesianDate(safeFileStamp())}`, 132, sigY);
  doc.text('Pembimbing Lapangan,', 132, sigY + 7);
  doc.setFont('helvetica', 'bold');
  doc.text(supervisorName, 132, sigY + 28);
  doc.setDrawColor(148, 163, 184);
  doc.line(130, sigY + 29.5, 192, sigY + 29.5);

  const safeName = student.name.replace(/[^a-zA-Z0-9]+/g, '_');
  const fileName = `Penilaian_PKL_${safeName}_${safeFileStamp()}.pdf`;
  doc.save(fileName);
  return fileName;
}

/**
 * Generates a printable PDF Digital PKL Participant ID Card with embedded QR code.
 */
export function exportStudentIdCardPdf(params: {
  student: User;
  cardNumber: string;
  unitName: string;
  supervisorName: string;
  waveLabel: string;
  periodLabel: string;
  statusLabel: string;
  qrDataUrl: string;
}): string {
  const {
    student,
    cardNumber,
    unitName,
    supervisorName,
    waveLabel,
    periodLabel,
    statusLabel,
    qrDataUrl,
  } = params;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  // Page header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(4, 120, 87);
  doc.text('UNIVERSITAS MAYASARI BAKTI', 105, 18, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(82, 82, 91);
  doc.text(
    'Kartu Tanda Peserta Praktik Kerja Lapangan (PKL) Digital · AbsenKu',
    105,
    24,
    { align: 'center' }
  );

  // Card frame (154mm x 96mm centered on A4)
  const cardX = 28;
  const cardY = 34;
  const cardW = 154;
  const cardH = 96;

  // Outer dashed cut guide
  doc.setDrawColor(203, 213, 225);
  doc.setLineDashPattern([2, 2], 0);
  doc.roundedRect(cardX - 3, cardY - 3, cardW + 6, cardH + 6, 4, 4, 'S');
  doc.setLineDashPattern([], 0);

  // Card surface
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(209, 250, 229);
  doc.setLineWidth(0.6);
  doc.roundedRect(cardX, cardY, cardW, cardH, 3.5, 3.5, 'FD');

  // Emerald header band
  doc.setFillColor(4, 120, 87);
  doc.roundedRect(cardX, cardY, cardW, 20, 3.5, 3.5, 'F');
  doc.rect(cardX, cardY + 14, cardW, 6, 'F');

  // Monogram tile inside header
  doc.setFillColor(236, 253, 245);
  doc.roundedRect(cardX + 6, cardY + 4, 12, 12, 2.2, 2.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(4, 120, 87);
  doc.text('A', cardX + 12, cardY + 12.2, { align: 'center' });

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(10.5);
  doc.text('KARTU PESERTA PKL DIGITAL', cardX + 22, cardY + 9.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.text('Universitas Mayasari Bakti · Portal AbsenKu', cardX + 22, cardY + 14.5);

  // Status pill on top right of header
  doc.setFillColor(236, 253, 245);
  doc.roundedRect(cardX + cardW - 34, cardY + 6, 28, 8, 4, 4, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(4, 120, 87);
  doc.text(statusLabel, cardX + cardW - 20, cardY + 11.2, { align: 'center' });

  // Student identity row
  const bodyY = cardY + 27;
  doc.setFillColor(10, 122, 90);
  doc.roundedRect(cardX + 6, bodyY, 13, 13, 2.5, 2.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(255, 255, 255);
  doc.text(student.avatarInitials || 'PK', cardX + 12.5, bodyY + 8.6, { align: 'center' });

  doc.setTextColor(9, 9, 11);
  doc.setFontSize(12);
  const nameLines = doc.splitTextToSize(student.name, 78);
  doc.text(nameLines[0] ?? student.name, cardX + 22, bodyY + 5.2);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(82, 82, 91);
  doc.text(
    `NIS/NIM: ${student.nis ?? '-'}${student.kelas ? ` · ${student.kelas}` : ''}`,
    cardX + 22,
    bodyY + 10.5
  );

  // Detail rows
  const detailRows: Array<[string, string]> = [
    ['Asal Sekolah', student.schoolOrigin ?? '-'],
    ['Unit Kerja', unitName || 'Belum ditempatkan'],
    ['Pembimbing', supervisorName || '-'],
    ['Gelombang', waveLabel],
    ['Periode PKL', periodLabel],
  ];

  let rowY = bodyY + 20;
  for (const [label, val] of detailRows) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    doc.text(label, cardX + 6, rowY);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    const clipped = doc.splitTextToSize(`: ${val}`, 70);
    doc.text(clipped[0] ?? `: ${val}`, cardX + 29, rowY);
    rowY += 6.2;
  }

  // Right-side QR container
  const qrBoxX = cardX + 105;
  const qrBoxY = bodyY - 1;
  const qrBoxW = 43;
  doc.setFillColor(246, 248, 247);
  doc.setDrawColor(228, 228, 231);
  doc.roundedRect(qrBoxX, qrBoxY, qrBoxW, 54, 2.5, 2.5, 'FD');

  if (qrDataUrl) {
    doc.addImage(qrDataUrl, 'PNG', qrBoxX + 4.5, qrBoxY + 3.5, 34, 34);
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(9, 9, 11);
  doc.text(cardNumber, qrBoxX + qrBoxW / 2, qrBoxY + 42.5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.2);
  doc.setTextColor(82, 82, 91);
  doc.text('Pindai QR untuk verifikasi', qrBoxX + qrBoxW / 2, qrBoxY + 47.5, {
    align: 'center',
  });

  // Card footer strip
  doc.setDrawColor(228, 228, 231);
  doc.line(cardX + 6, cardY + cardH - 10, cardX + cardW - 6, cardY + cardH - 10);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(82, 82, 91);
  doc.text(
    'Wajib dikenakan / ditunjukkan selama kegiatan PKL di Kampus Universitas Mayasari Bakti.',
    cardX + 6,
    cardY + cardH - 4.5
  );

  // Helpful usage instructions below cut guide
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Dicetak pada ${formatIndonesianDate(safeFileStamp())} · Potong mengikuti garis putus-putus jika dicetak fisik.`,
    105,
    cardY + cardH + 13,
    { align: 'center' }
  );

  const safeName = student.name.replace(/[^a-zA-Z0-9]+/g, '_');
  const fileName = `Kartu_Peserta_PKL_${safeName}_${safeFileStamp()}.pdf`;
  doc.save(fileName);
  return fileName;
}
