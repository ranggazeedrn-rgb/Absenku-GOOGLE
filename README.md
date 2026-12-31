<p align="center">
  <picture>
    <source media="(max-width: 640px)" srcset="./docs/banner-absenku-9x16.jpg" />
    <img src="./docs/banner-absenku-16x9.jpg" alt="AbsenKu — Sistem Presensi & Monitoring PKL Universitas Mayasari Bakti" width="100%" />
  </picture>
</p>

<p align="center">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-0a7a5a?style=flat-square&logo=react&logoColor=white" />
  <img alt="TypeScript 7" src="https://img.shields.io/badge/TypeScript-7-0a7a5a?style=flat-square&logo=typescript&logoColor=white" />
  <img alt="Tailwind CSS 4" src="https://img.shields.io/badge/Tailwind_CSS-4-0a7a5a?style=flat-square&logo=tailwindcss&logoColor=white" />
  <img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-Drizzle_ORM-0a7a5a?style=flat-square&logo=postgresql&logoColor=white" />
  <img alt="Vercel" src="https://img.shields.io/badge/Deploy-Vercel-0a7a5a?style=flat-square&logo=vercel&logoColor=white" />
</p>

<p align="center"><sub><strong>Live</strong> · <a href="https://www.absenkupkl.my.id">absenkupkl.my.id</a></sub></p>

---

## Tentang

AbsenKu menyatukan seluruh siklus Praktik Kerja Lapangan (PKL) di lingkungan **Universitas Mayasari Bakti** dalam satu antarmuka yang ringan, responsif, dan real-time. Siswa PKL melakukan presensi melalui QR unit kerja dengan validasi geofence, mencatat jurnal harian, dan mengajukan izin. Pembimbing memantau kehadiran real-time, memverifikasi jurnal serta izin, membuat QR unit kerja, dan memberi penilaian akhir. Administrator mengelola pengguna, penempatan, peran (RBAC), unit kerja, dan laporan kampus.

Dirancang _mobile-first_ dengan navigasi mengambang bernuansa _clear bubble_ untuk dipakai di lapangan, serta tata letak terstruktur yang nyaman di layar desktop.

## Fitur

| Siswa PKL | Pembimbing | Administrator |
| :--- | :--- | :--- |
| Presensi masuk & pulang via QR unit | Analitik kehadiran real-time & mingguan | Dasbor & pengingat presensi kampus |
| Validasi geofence radius lokasi | Verifikasi antrean jurnal & izin | Kelola pengguna, impor CSV & penempatan |
| Jurnal kegiatan harian + lampiran | Generator QR unit (4 mode masa berlaku) | Peran & hak akses dinamis (RBAC) |
| Riwayat & kalender kehadiran | Penilaian akhir & progres masa PKL | Laporan kehadiran & ekspor PDF/Excel |
| Pengajuan izin/sakit & reset sandi via Admin | Rekap kehadiran & ekspor PDF/Excel | Unit kerja, angkatan, hari libur, audit & backup |

**Presensi & Geofence.** Pembimbing atau Admin dapat menerbitkan QR unit dalam empat mode — **1 jam**, **berlaku hari ini**, **layar dinamis 45 detik**, atau **permanen**. Siswa PKL memindai QR melalui kamera atau input kode, lalu sistem mencatat waktu WIB dan koordinat dengan validasi radius lokasi (_geofence_, default 100 m). Admin dapat mengubah radius absensi kampus **20–5000 m** dan mengaktifkan kewajiban geofence lewat Pengaturan Sistem.

**Jurnal & Izin.** Siswa PKL mendokumentasikan kegiatan harian beserta durasi dan lampiran, serta mengajukan izin/sakit. Pengajuan langsung masuk ke antrean verifikasi pembimbing dengan status disetujui, revisi, atau ditolak lengkap dengan catatan peninjau.

**Penilaian PKL.** Nilai akhir dihitung otomatis dari kedisiplinan (25%), sikap (25%), performa kerja (30%), dan laporan akhir (20%), lengkap dengan konversi predikat huruf serta ekspor rekap ke PDF maupun Excel.

**Reset Kata Sandi.** Pengguna memilih menu _Lupa password?_ di halaman masuk lalu mengajukan reset dengan email kampus atau NIM. Jika `RESEND_API_KEY` dan `RESEND_FROM_EMAIL` dikonfigurasi, kode OTP 6 digit dikirim langsung ke email terdaftar (berlaku 15 menit, sekali pakai, dengan jeda kirim 60 detik) melalui Resend REST API. Bila layanan email belum dikonfigurasi atau pengiriman gagal, permintaan otomatis diteruskan ke antrean Admin (disertai notifikasi real-time); setelah disetujui, Admin menerbitkan kode sekali pakai yang berlaku 30 menit. Pengguna memasukkan kode tersebut di tab Konfirmasi Kode untuk menetapkan kata sandi baru.

## Tampilan

### Halaman Masuk

<p align="center">
  <img src="docs/assets/readme/tampilan-login.png" alt="Halaman masuk AbsenKu dengan ilustrasi vektor gedung kampus seamless dan akses demo cepat" width="100%" />
</p>
<p align="center"><sub>Halaman masuk AbsenKu — ilustrasi gedung kampus seamless, autentikasi Email/NIM, reset kata sandi via OTP email atau persetujuan Admin, dan akun demo cepat.</sub></p>

### Antarmuka Peran (Desktop)

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/readme/tampilan-siswa-beranda.png" alt="Beranda Siswa PKL AbsenKu" width="100%" /><br />
      <sub><strong>Beranda Siswa PKL</strong> — Jam real-time WIB, status presensi harian, dan progres masa PKL.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/readme/tampilan-siswa-presensi.png" alt="Modal Presensi QR & Barcode Unit Siswa PKL" width="100%" /><br />
      <sub><strong>Presensi QR & Barcode Unit</strong> — Pemindaian barcode unit kerja dengan status masuk/pulang.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/readme/tampilan-siswa-jurnal.png" alt="Halaman Jurnal Kegiatan Harian PKL" width="100%" /><br />
      <sub><strong>Jurnal Kegiatan PKL</strong> — Catatan harian terverifikasi beserta umpan balik pembimbing.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/readme/tampilan-pembimbing-beranda.png" alt="Beranda & Analitik Pembimbing AbsenKu" width="100%" /><br />
      <sub><strong>Beranda & Analitik Pembimbing</strong> — Kartu metrik ringkasan, grafik tren 14 hari, dan kedatangan hari ini.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/readme/tampilan-pembimbing-qr.png" alt="Generator QR Absensi Unit Kerja" width="100%" /><br />
      <sub><strong>Generator QR Unit Kerja</strong> — Penerbitan QR statis maupun dinamis 45 detik dengan unduh PNG & cetak kartu.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/readme/tampilan-pembimbing-verifikasi.png" alt="Halaman Verifikasi Jurnal & Izin Pembimbing" width="100%" /><br />
      <sub><strong>Verifikasi Jurnal & Izin</strong> — Peninjauan jurnal kegiatan dan pengajuan izin siswa PKL bimbingan.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/readme/tampilan-admin-dasbor.png" alt="Dasbor Administrator AbsenKu" width="100%" /><br />
      <sub><strong>Dasbor Administrator</strong> — Ringkasan operasional kampus, pengingat presensi massal, dan rekap mingguan.</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/readme/tampilan-admin-pengguna.png" alt="Kelola Pengguna AbsenKu" width="100%" /><br />
      <sub><strong>Kelola Pengguna</strong> — Manajemen akun PKL, filter peran, dan impor data pengguna massal via CSV.</sub>
    </td>
  </tr>
</table>

### Tampilan Mobile

<p align="center">
  <img src="docs/assets/readme/tampilan-mobile.png" alt="Tampilan Mobile AbsenKu dengan bottom navbar clear-bubble" width="290" />
</p>
<p align="center"><sub><strong>Responsif Mobile (390px)</strong> — Tata letak lapangan dengan navigasi bawah mengambang dan tombol aksi cepat presensi.</sub></p>

## Arsitektur

```mermaid
flowchart LR
  UI["React 19 · Vite 8 · Tailwind CSS 4 · Motion"] -->|"/api/*"| API["Express 4 · Vercel Functions"]
  API --> AUTH["Sesi HMAC-SHA256 & scrypt"]
  API --> ADMIN["Antrean Persetujuan & Kode Reset Admin"]
  API -->|"Drizzle ORM (18 tabel)"| DB[("PostgreSQL · Neon / Cloud SQL")]
```

| Lapisan | Teknologi |
| :--- | :--- |
| Antarmuka | React 19, TypeScript 7, Vite 8, Tailwind CSS 4, Motion, Recharts, Lucide |
| Server | Express 4 (`server.ts` / Vercel Functions), sesi stateless HMAC-SHA256, hash `scrypt` |
| Reset Sandi | OTP 6 digit via Resend (15 menit, sekali pakai, cooldown 60 detik) dengan fallback persetujuan Admin |
| Data | PostgreSQL (Neon / Cloud SQL), Drizzle ORM, 18 tabel terstruktur (termasuk `school_schedules` & `daily_uniforms`) |
| QR & Ekspor | `qrcode`, `jsqr`, `jspdf`, `jspdf-autotable`, `xlsx` |
| Deploy | Vercel + Neon PostgreSQL |

## Menjalankan

**Prasyarat:** Node.js 20+, database PostgreSQL (Neon atau Cloud SQL), dan koneksi internet untuk memuat font.

```bash
git clone https://github.com/ranggazeedrn-rgb/Absenku-GOOGLE.git
cd Absenku-GOOGLE
npm install
cp .env.example .env
```

Isi variabel yang dibutuhkan di `.env`:

| Variabel | Wajib | Keterangan |
| :--- | :---: | :--- |
| `DATABASE_URL` | Ya* | Connection string Neon/PostgreSQL, sertakan `?sslmode=require` |
| `SESSION_SECRET` | Produksi | String acak minimal 32 karakter untuk menandatangani token sesi; development memakai nilai >=16 karakter atau secret acak sementara |
| `NODE_ENV` | Tidak | `production` mengaktifkan validasi produksi dan menonaktifkan seed demo; default development |
| `CORS_ALLOWED_ORIGINS` | Tidak | Daftar origin tambahan dipisahkan koma yang diizinkan memanggil `/api/*` |
| `APP_URL` | Tidak | URL publik aplikasi untuk origin CORS dan tautan mandiri |
| `RESEND_API_KEY` | Tidak | API key Resend untuk mengirim OTP reset kata sandi langsung ke email; kosongkan untuk fallback persetujuan Admin |
| `RESEND_FROM_EMAIL` | Tidak | Alamat pengirim terverifikasi Resend, mis. `AbsenKu UMB <no-reply@domain-anda.com>` |
| `VITE_SHOW_DEMO_ACCOUNTS` | Tidak | Set `false` untuk menyembunyikan tombol akun demo di produksi |
| `PORT` | Tidak | Port server lokal, default `3000` |

<sub>*Alternatif jika menggunakan Cloud SQL: gunakan kombinasi `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, dan `SQL_DB_NAME`; drizzle-kit juga menerima `SQL_ADMIN_USER`/`SQL_ADMIN_PASSWORD`.</sub>

Siapkan skema tabel, lalu jalankan aplikasi:

```bash
npx drizzle-kit push --config=src/db/drizzle.config.ts
npm run dev
```

Buka [http://localhost:3000](http://localhost:3000). Data awal (peran, unit kerja kampus, angkatan PKL, akun demo, serta contoh aktivitas) disiapkan otomatis saat server berjalan pertama kali.

<details>
<summary><strong>Akun demo (hanya saat pengembangan)</strong></summary>

| Peran | Email | Kata sandi |
| :--- | :--- | :--- |
| Siswa PKL | `siswa1@absenku.test` | `password` |
| Pembimbing | `pembimbing@absenku.test` | `password` |
| Administrator | `admin@absenku.test` | `password` |

Akun demo cepat tampil di halaman masuk secara default saat development. Atur `VITE_SHOW_DEMO_ACCOUNTS=false` untuk menyembunyikannya di lingkungan produksi.

</details>

### Perintah

| Perintah | Fungsi |
| :--- | :--- |
| `npm run dev` | Menjalankan server Express + Vite (`tsx server.ts`) |
| `npm run build` | Build frontend produksi ke `dist/` |
| `npm start` | Menjalankan server aplikasi dari `server.ts` |
| `npm run preview` | Pratinjau hasil build Vite |
| `npm run lint` | Pemeriksaan tipe TypeScript (`tsc --noEmit`) |
| `npm test` | Menjalankan unit test (`tsx --test src/utils/*.test.ts`) |
| `npm run clean` | Membersihkan folder `dist/` dan `server.js` |

## Struktur

```text
Absenku-GOOGLE/
├── .github/workflows/ci.yml     # Workflow GitHub Actions (lint, test, build)
├── api/index.ts                 # Entry point Vercel Functions
├── docs/                        # Banner & tangkapan layar dokumentasi (docs/assets/readme/)
├── public/                      # Aset statis, ikon PWA, webmanifest, dan robots.txt
├── scripts/                     # Skrip utilitas CLI (create-admin.ts, neon.ts)
├── server.ts                    # API Express dan middleware Vite
├── src/
│   ├── pages/                   # Halaman Login, Siswa PKL, Pembimbing, dan Admin
│   ├── components/              # Layout navigasi, UI, peta geofence, QR scanner, chart, kalender
│   ├── context/AppContext.tsx   # State global, autentikasi, dan sinkronisasi data
│   ├── data/                    # Data seed awal dan struktur default kampus
│   ├── db/                      # Schema Drizzle (18 tabel), repository, dan koneksi DB
│   ├── lib/                     # Security HMAC/scrypt, email, realtime, dan helper Firebase
│   ├── middleware/              # Middleware autentikasi dan otorisasi API
│   ├── utils/                   # Logika absensi, geofence, RBAC, QR unit, kode reset, ekspor
│   ├── types/                   # Definisi tipe domain TypeScript
│   └── index.css                # Token warna, efek clear bubble, dan gaya global
├── vercel.json                  # Rewrite dan konfigurasi serverless Vercel
└── vite.config.ts               # Konfigurasi bundler Vite
```

## Deployment

1. Import repositori ke [Vercel](https://vercel.com).
2. Tambahkan `DATABASE_URL` dan `SESSION_SECRET` di **Project Settings → Environment Variables**. Opsional: tambahkan `RESEND_API_KEY` dan `RESEND_FROM_EMAIL` untuk pengiriman OTP reset kata sandi via email.
3. Deploy. `api/index.ts` otomatis berjalan sebagai serverless function, dan `vercel.json` mengarahkan seluruh permintaan `/api/*` ke sana.

Gunakan connection string **pooled** dari Neon untuk beban serverless. Untuk produksi, pastikan `VITE_SHOW_DEMO_ACCOUNTS=false` dan `SESSION_SECRET` sudah diatur.

Jika database lama belum memiliki kolom versi sesi, jalankan di Neon SQL Editor:

```sql
ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version integer NOT NULL DEFAULT 1;
```

### Bootstrap Admin Produksi

Produksi tidak menjalankan seed akun demo. Buat atau reset akun admin pertama melalui CLI berikut (gunakan variabel lingkungan agar kata sandi tidak tersimpan di riwayat shell):

```bash
ADMIN_EMAIL="admin@domain.ac.id" \
ADMIN_PASSWORD="kata-sandi-minimal-12-karakter" \
ADMIN_NAME="Admin Kampus" \
npx tsx scripts/create-admin.ts
```

Opsi CLI yang setara: `--email`, `--password`, dan `--name`. Jika email sudah terdaftar, skrip mereset kata sandi, memastikan akun aktif sebagai Admin, dan menaikkan `token_version` untuk mencabut sesi lama. Skrip ini aman dijalankan berulang dan tidak mengaktifkan lagi seed data demo di produksi.

## Kualitas

```bash
npm run lint                             # Pemeriksaan tipe TypeScript
npm test                                 # Menjalankan unit test logika inti
npm run build                            # Build produksi
```

Unit test di `src/utils/*.test.ts` mencakup validasi absensi, perhitungan geofence, RBAC dinamis, routing peran, token sesi & keamanan, QR unit kerja dinamis, timer reset kata sandi, penilaian PKL, serta sanitasi payload pengguna.

---

<div align="center">
  <sub>Dibuat untuk siswa PKL Universitas Mayasari Bakti.</sub>
</div>
