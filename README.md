<!-- Banner 1280×400 · light/dark auto-switch · sumber SVG ada di docs/assets/readme/ -->
<p align="center">
  <a href="https://absenku-rangga.vercel.app">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/absenku-banner-dark.png" />
      <source media="(prefers-color-scheme: light)" srcset="docs/assets/readme/absenku-banner-light.png" />
      <img src="docs/assets/readme/absenku-banner-light.png" alt="AbsenKu — Kehadiran, jurnal, dan izin PKL dalam satu tempat" width="100%" />
    </picture>
  </a>
</p>

<p align="center">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-0a7a5a?style=flat-square&logo=react&logoColor=white" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-7-0a7a5a?style=flat-square&logo=typescript&logoColor=white" />
  <img alt="Tailwind CSS 4" src="https://img.shields.io/badge/Tailwind_CSS-4-0a7a5a?style=flat-square&logo=tailwindcss&logoColor=white" />
  <img alt="Neon Postgres" src="https://img.shields.io/badge/Neon-PostgreSQL-0a7a5a?style=flat-square&logo=neon&logoColor=white" />
  <img alt="Vercel" src="https://img.shields.io/badge/Deploy-Vercel-0a7a5a?style=flat-square&logo=vercel&logoColor=white" />
</p>

<p align="center"><sub><strong>Live</strong> · <a href="https://absenku-rangga.vercel.app">absenku-rangga.vercel.app</a></sub></p>

---

## Tentang

AbsenKu menyatukan seluruh siklus PKL dalam satu antarmuka yang ringan dan responsif. Mahasiswa melakukan presensi melalui QR unit kerja dengan validasi lokasi, menulis jurnal harian, dan mengajukan izin. Pembimbing memverifikasi, memantau progres, dan memberi nilai akhir. Administrator mengelola pengguna, penempatan, peran, serta laporan.

Dirancang _mobile-first_ untuk dipakai di lapangan, dengan alur yang tetap nyaman di layar desktop.

## Fitur

| Mahasiswa | Pembimbing | Administrator |
| :--- | :--- | :--- |
| Presensi masuk & pulang | Verifikasi jurnal dan izin | Dasbor dan analitik kehadiran |
| QR dinamis + cek lokasi | Rekap kehadiran & ekspor | Kelola pengguna, unit, penempatan |
| Jurnal harian + foto | Generator QR unit | Peran & hak akses (RBAC) |
| Riwayat & kalender | Penilaian akhir PKL | Pengaturan, audit log, backup |
| Izin & sakit + lampiran | Pantau progres PKL | Angkatan dan hari libur |

**Presensi.** Pembimbing dapat membuat QR unit dalam empat mode — 1 jam, berlaku hari ini, dinamis 45 detik, atau permanen. Mahasiswa memindai QR, lalu sistem mencatat waktu dan koordinat; validasi geofence (radius lokasi, default 100 m) dapat diwajibkan lewat Pengaturan.

**Jurnal & izin.** Jurnal harian dan pengajuan izin/sakit mendukung lampiran, masuk ke antrean verifikasi pembimbing, dan tersimpan sebagai riwayat yang dapat difilter.

**Penilaian.** Nilai akhir dihitung otomatis dari kedisiplinan (25%), sikap (25%), performa (30%), dan laporan (20%), lengkap dengan grade serta rekap yang bisa diekspor ke PDF atau Excel.

## Tampilan

<p align="center">
  <img src="public/assets/aistudio/r5-login-desktop_206745c0.png" alt="Halaman masuk AbsenKu" width="100%" />
</p>

## Arsitektur

```mermaid
flowchart LR
  UI["React 19 · Vite · Tailwind CSS 4"] -->|"/api/*"| API["Express 4 · Vercel Functions"]
  API --> AUTH["Sesi HMAC-SHA256"]
  API -->|"Drizzle ORM"| DB[("Neon PostgreSQL")]
```

| Lapisan | Teknologi |
| :--- | :--- |
| Antarmuka | React 19, TypeScript, Vite 8, Tailwind CSS 4, Motion, Recharts, Lucide |
| Server | Express 4 di Vercel Functions, sesi stateless HMAC-SHA256, hash kata sandi scrypt |
| Data | Neon PostgreSQL, Drizzle ORM, 16 tabel |
| QR & ekspor | qrcode + jsQR, jsPDF, XLSX |
| Deploy | Vercel + Neon |

## Menjalankan

**Prasyarat:** Node.js 20+, database Neon/PostgreSQL, dan koneksi internet untuk memuat font.

```bash
git clone https://github.com/ranggazeedrn-rgb/Absenku-GOOGLE.git
cd AbsenKu-GOOGLE
npm install
cp .env.example .env
```

Isi variabel yang dibutuhkan di `.env`:

| Variabel | Wajib | Keterangan |
| :--- | :---: | :--- |
| `DATABASE_URL` | Ya | Connection string Neon/PostgreSQL, sertakan `?sslmode=require` |
| `SESSION_SECRET` | Produksi | String acak minimal 16 karakter untuk menandatangani sesi |
| `VITE_SHOW_DEMO_ACCOUNTS` | Tidak | Set `false` untuk menyembunyikan akun demo di produksi |
| `PORT` | Tidak | Port server lokal, default `3000` |

Siapkan tabel, lalu jalankan aplikasi:

```bash
npx drizzle-kit push --config=src/db/drizzle.config.ts
npm run dev
```

Buka [http://localhost:3000](http://localhost:3000). Data awal (peran, unit kerja, angkatan, pengguna, dan contoh aktivitas) dibuat otomatis saat login pertama.

<details>
<summary><strong>Akun demo (hanya saat pengembangan)</strong></summary>

| Peran | Email | Kata sandi |
| :--- | :--- | :--- |
| Mahasiswa | `siswa1@absenku.test` | `password` |
| Pembimbing | `pembimbing@absenku.test` | `password` |
| Administrator | `admin@absenku.test` | `password` |

Akun demo tampil di halaman masuk secara default saat development. Atur `VITE_SHOW_DEMO_ACCOUNTS=false` untuk menyembunyikannya.

</details>

### Perintah

| Perintah | Fungsi |
| :--- | :--- |
| `npm run dev` | Server Express + Vite (hot reload) |
| `npm run build` | Build frontend ke `dist/` |
| `npm start` | Jalankan server aplikasi dari `server.ts` |
| `npm run preview` | Pratinjau hasil build |
| `npm run lint` | Pemeriksaan tipe TypeScript |
| `npm run clean` | Bersihkan `dist/` dan `server.js` |

## Struktur

```text
AbsenKu-GOOGLE/
├── api/index.ts                 # Entry point Vercel Functions
├── server.ts                    # API Express + middleware Vite (dev)
├── src/
│   ├── pages/                   # Halaman siswa, pembimbing, admin
│   ├── components/              # Layout, UI, QR, chart, kalender
│   ├── context/AppContext.tsx   # State global dan aksi
│   ├── db/                      # Schema, repository, koneksi Drizzle
│   ├── lib/                     # Security, crypto, integrasi Firebase
│   ├── utils/                   # Absensi, geofence, RBAC, ekspor, penilaian
│   ├── types/                   # Tipe domain
│   └── index.css                # Token warna dan gaya brand
├── public/                      # Aset statis
├── vercel.json                  # Rewrite dan konfigurasi fungsi
└── vite.config.ts
```

## Deployment

1. Import repositori ke [Vercel](https://vercel.com).
2. Tambahkan `DATABASE_URL` dan `SESSION_SECRET` di **Project Settings → Environment Variables**.
3. Deploy. `api/index.ts` otomatis menjadi serverless function, dan `vercel.json` mengarahkan seluruh `/api/*` ke sana.

Gunakan connection string **pooled** dari Neon untuk beban serverless. Untuk produksi, pastikan `VITE_SHOW_DEMO_ACCOUNTS=false` dan `SESSION_SECRET` sudah diatur.

## Kualitas

```bash
npm run lint    # TypeScript
npm run build   # build produksi
```

Unit test untuk logika inti tersedia di `src/utils/*.test.ts` — mencakup absensi, geofence, RBAC, routing, token QR, penilaian PKL, dan payload pengguna.

---

<div align="center">
  <sub>Dibuat untuk mahasiswa PKL Universitas Mayasari Bakti.</sub>
</div>
