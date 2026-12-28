# Audit Repositori `ranggazeedrn-rgb/Absenku-GOOGLE`

- **Repositori:** `https://github.com/ranggazeedrn-rgb/Absenku-GOOGLE`
- **Branch yang diperiksa:** `main` (total 24 commit)
- **Live demo (README):** `absenku-rangga.vercel.app`
- **Tanggal audit:** 28 Desember 2026
- **Ringkasan stack:** React `^19.0.1`, TypeScript `^7.0.2`, Vite `^8.3.0`, Tailwind CSS `^4.3.3` (`@tailwindcss/vite`), Express `^4.21.2`, Drizzle ORM `^0.45.4`, PostgreSQL (`pg ^8.23.1`), Firebase / Firebase Admin, Vercel Serverless Functions

---

## Ringkasan Eksekutif

Aplikasi **AbsenKu** sudah memiliki cakupan fitur yang lengkap untuk kebutuhan presensi dan monitoring PKL: 52 rute API di `server.ts`, 18 tabel database Drizzle/PostgreSQL di `src/db/schema.ts`, autentikasi kriptografi `scrypt` + HMAC-SHA256, QR dinamis 45 detik (`UMB-DYN`), validasi geofence, penilaian akhir PKL, ekspor PDF/Excel, serta alur reset password OTP.

Area yang paling perlu diperbaiki sebelum skala penggunaan membesar berada pada empat kelompok utama: **keamanan (terutama isolasi event SSE)**, **arsitektur serverless Vercel**, **indeks & integritas relasi database**, dan **kerapian konfigurasi serta sinkronisasi dokumentasi**.

| Kategori | Prioritas | Jumlah Temuan | Fokus Utama |
| :--- | :--- | :--- | :--- |
| Keamanan | Tinggi / Kritis | 6 | Filter SSE, audit log server-side, rate limiting, security headers, `SESSION_SECRET`, `xlsx` |
| Database & Arsitektur | Tinggi | 3 | SSE in-memory di Vercel, indeks & foreign key, lampiran base64 di PostgreSQL |
| Code Quality & Performa | Sedang | 4 | `tsconfig.json` strict mode, `manualChunks` Vite, global error handler, kerapian `package.json` |
| Dokumentasi & Env | Rendah | 2 | Kelengkapan `.env.example`, sinkronisasi `README.md` (18 tabel & Resend) |

---

## 1. Gambaran Kondisi Repositori Saat Ini

### Commit Terakhir yang Teramati
| Commit | Pesan Commit | Keterangan |
| :--- | :--- | :--- |
| `c8fef97` | `feat(brand): redesign AbsenKu logo — geometric A + checkmark (v-left)` | Terbaru di root (2 minggu lalu) |
| `9fd9931` | `feat: add high-precision server clock sync endpoint and Resend integ...` | `src/lib/realtime.ts` |
| `93a3446` | `feat(admin): add realtime SSE integration for password reset notificati...` | `src/lib/security.ts` |
| `2236e16` | `use .js extensions for Node ESM compatibility on Vercel` | `api/index.ts` |

### Struktur Utama
- **Root:** `.branding-preview/`, `api/`, `docs/`, `public/`, `scripts/`, `src/`, `.env.example`, `.gitignore`, `.npmrc`, `README.md`, `bun.lock`, `firebase-applet-config.json`, `index.html`, `metadata.json`, `package.json`, `server.ts`, `tsconfig.json`, `vercel.json`, `vite.config.ts`
- **`api/index.ts`:** entry point Vercel Serverless Function (me-re-export `app` dari `../server.js`)
- **`src/db/`:** `drizzle.config.ts`, `index.ts`, `repository.ts`, `schema.ts`
- **`src/lib/`:** `firebase-admin.ts`, `firebase.ts`, `realtime.ts`, `security.ts`
- **Daftar 18 tabel di `src/db/schema.ts`:**
  1. `roles`
  2. `users`
  3. `work_units`
  4. `cohorts`
  5. `school_schedules`
  6. `daily_uniforms`
  7. `placements`
  8. `holidays`
  9. `attendance_records`
  10. `journals`
  11. `leave_requests`
  12. `notifications`
  13. `audit_logs`
  14. `app_settings`
  15. `pkl_evaluations`
  16. `file_attachments`
  17. `password_reset_requests`
  18. `unit_qr_tokens`

---

## 2. Temuan Keamanan (Prioritas Tinggi)

### 2.1 Kebocoran Data Antar Pengguna pada SSE (`src/lib/realtime.ts`) — Kritis
- **Masalah:** `broadcastRealtimeEvent(event)` mengirim seluruh event (`journal_updated`, `leave_updated`, `attendance_updated`, `evaluation_updated`, `password_reset_new`, dll.) ke semua klien yang terhubung tanpa memfilter `role`, `studentId`, atau `pembimbingId`.
- **Dampak:** Pengguna mahasiswa berpotensi menerima event presensi, jurnal, izin, atau penilaian milik mahasiswa lain, bahkan notifikasi permintaan reset password admin.
- **Rekomendasi:**
  - Simpan metadata koneksi per klien (`userId`, `role`, unit/bimbingan terkait) di struktur koneksi.
  - Kirim event secara selektif hanya ke pengguna yang berhak (mis. `password_reset_new` khusus admin, `journal_updated` hanya ke pemilik jurnal, pembimbing terkait, dan admin).

### 2.2 Potensi Pemalsuan Log Audit (`POST /api/audit-logs`)
- **Masalah:** Endpoint ini mengizinkan pengguna terautentikasi mana pun mengirim `action`, `target`, dan `detail` bebas dari sisi klien ke tabel `audit_logs`.
- **Rekomendasi:** Hapus atau batasi ketat penulisan audit log dari klien; pindahkan pencatatan `audit_logs` agar dipanggil langsung di sisi server pada masing-masing endpoint yang mengubah state.

### 2.3 Tidak Ada Rate Limiting & HTTP Security Headers
- **Masalah:**
  - Di `server.ts` belum terpasang `express-rate-limit`, `helmet`, maupun konfigurasi `cors` yang eksplisit.
  - Endpoint sensitif seperti `/api/auth/login` dan `/api/auth/password-reset/request` rentan terhadap brute-force dan spam.
  - `vercel.json` belum mendefinisikan blok `headers` keamanan HTTP.
- **Rekomendasi:**
  - Pasang `helmet` dan rate limiter khusus pada endpoint autentikasi & reset password.
  - Tambahkan security headers di `vercel.json`: `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, dan `Content-Security-Policy` yang sesuai.

### 2.4 Fallback `SESSION_SECRET` Hardcoded (`src/lib/security.ts`)
- **Masalah:** Jika `SESSION_SECRET` kosong atau terlalu pendek, secret diturunkan dari `DATABASE_URL` dengan key hardcoded `'absenku-umb-session-secret-v1'`.
- **Rekomendasi:** Terapkan *fail-fast* pada lingkungan produksi (throw error saat server boot jika `SESSION_SECRET` belum dikonfigurasi atau panjangnya kurang dari standar minimum).

### 2.5 Dependensi `xlsx` (`^0.18.5`)
- **Masalah:** Paket SheetJS di npm versi `0.18.5` sudah tidak diperbarui dan memiliki catatan kerentanan keamanan yang diketahui.
- **Rekomendasi:** Migrasikan fitur ekspor/impor Excel ke `exceljs` atau gunakan distribusi resmi SheetJS versi terbaru.

### 2.6 Validasi Input & Revokasi Sesi
- **Masalah:** Validasi input API masih dilakukan manual tanpa skema terpusat, dan token sesi stateless belum memiliki mekanisme `tokenVersion` untuk revokasi server-side.
- **Rekomendasi:**
  - Gunakan validator skema terpusat (mis. `zod`) di seluruh endpoint `POST`/`PUT`/`PATCH`.
  - Tambahkan kolom `token_version` di tabel `users` (atau pastikan middleware `requireAuth` memverifikasi status aktif dan versi token di DB) agar sesi lama langsung tidak berlaku saat ganti password atau penonaktifan akun.

---

## 3. Database & Arsitektur Produksi (Vercel)

### 3.1 SSE In-Memory Tidak Cocok untuk Vercel Serverless (`src/lib/realtime.ts`)
- **Masalah:** `connectedClients = new Map()` hanya hidup di satu instance serverless, dan koneksi diputus sesuai batas `maxDuration: 60` di `vercel.json`.
- **Rekomendasi:** Gunakan layanan pub/sub terkelola (Upstash Redis, Pusher, Ably, atau Firebase Realtime) untuk distribusi event lintas instance, atau fallback ke polling ringan yang terinterval.

### 3.2 Minim Indeks & Foreign Key (`src/db/schema.ts`)
- **Masalah:**
  - Belum ada definisi `index()` / `uniqueIndex()` eksplisit di 18 tabel.
  - Baru ditemukan **1 foreign key constraint** (`.references(() => workUnits.id, { onDelete: 'cascade' })`), sehingga integritas relasi antartabel lain bergantung penuh pada logika aplikasi.
- **Rekomendasi:**
  - Tambahkan indeks komposit pada jalur query utama:
    - `attendance_records(user_id, date)`
    - `journals(user_id, date)`
    - `leave_requests(status)`
    - `notifications(user_id, read)`
  - Tambahkan foreign key constraint pada kolom relasi utama (`user_id`, `placement_id`, `location_id`, dll.) agar integritas data terjaga di level PostgreSQL.

### 3.3 Penyimpanan Lampiran Base64 di PostgreSQL
- **Masalah:** Kombinasi tabel `file_attachments` dan `express.json({ limit: '6mb' })` berisiko membengkakkan ukuran database dan penggunaan memori serverless seiring bertambahnya lampiran jurnal/izin.
- **Rekomendasi:** Pindahkan penyimpanan file ke Object Storage (Cloudflare R2, Vercel Blob, S3, atau Firebase Storage), lalu simpan hanya metadata dan URL/key file di `file_attachments`.

---

## 4. Code Quality, Konfigurasi & Performa

### 4.1 TypeScript Belum Strict (`tsconfig.json`)
- **Masalah:** `"strict": true` (termasuk `strictNullChecks` dan `noImplicitAny`) belum aktif, dan `"types"` hanya memuat `["vite/client"]` tanpa `"node"`.
- **Rekomendasi:** Aktifkan `"strict": true` secara bertahap dan tambahkan `"node"` pada `"types"` untuk konfigurasi backend/server.

### 4.2 Code Splitting Bundle Frontend (`vite.config.ts`)
- **Masalah:** Pustaka berukuran besar (`jspdf`, `xlsx`, `recharts`, `firebase`, `motion`) belum dipisah menggunakan `manualChunks`.
- **Rekomendasi:** Konfigurasikan `build.rollupOptions.output.manualChunks` di `vite.config.ts` serta pertimbangkan dynamic `import()` untuk fitur ekspor PDF/Excel dan halaman analitik agar initial load lebih ringan.

### 4.3 Global Error Handler (`server.ts`)
- **Masalah:** Belum ada Express error-handling middleware terpusat di bagian akhir `server.ts`.
- **Rekomendasi:** Tambahkan middleware `(err, req, res, next)` untuk menyeragamkan format respons error JSON, mencatat log di server, dan mencegah detail stack trace bocor ke klien.

### 4.4 Kerapian `package.json` & Lockfile
- `name` masih default template (`"react-example"`, `"version": "0.0.0"`).
- Dependensi build/type/CLI (`@types/pg`, `@types/qrcode`, `@types/ws`, `@vitejs/plugin-react`, `@tailwindcss/vite`, `drizzle-kit`) masih berada di `dependencies`; pindahkan ke `devDependencies`.
- Belum ada skrip `"test"` dan `"db:push"`, padahal `README.md` menyarankan `npx tsx --test src/utils/*.test.ts`.
- Repositori menggunakan `bun.lock` (tanpa `package-lock.json`), sementara dokumentasi menulis `npm install`; samakan package manager yang menjadi standar.

---

## 5. Sinkronisasi Dokumentasi & `.env.example`

- **`.env.example` belum lengkap:** Saat ini hanya berisi `GEMINI_API_KEY`, `APP_URL`, `VITE_SHOW_DEMO_ACCOUNTS`, `RESEND_API_KEY`, dan `RESEND_FROM_EMAIL`. Variabel wajib yang disebut di README (`DATABASE_URL`, `SESSION_SECRET`, serta `SQL_HOST`, `SQL_USER`, `SQL_DB_NAME`, `PORT` jika masih digunakan) belum dicantumkan.
- **`README.md` belum sinkron dengan kode:**
  - Masih menulis **16 tabel**, padahal `src/db/schema.ts` memiliki **18 tabel** (`school_schedules` dan `daily_uniforms` belum diperbarui di dokumentasi).
  - Menyebut **Resend SDK** di `src/lib/`, tetapi tidak ada paket `resend` di `package.json` dan tidak ada file layanan email di folder `src/lib/` (hanya `firebase-admin.ts`, `firebase.ts`, `realtime.ts`, `security.ts`).

---

## 6. Checklist Prioritas Eksekusi

### Fase 1 — Perbaikan Keamanan Cepat (Quick Wins)
- [ ] Filter penerima SSE berdasarkan `role` dan kepemilikan data di `src/lib/realtime.ts`
- [ ] Hapus/batasi endpoint `POST /api/audit-logs` dan pindahkan pencatatan audit ke server-side
- [ ] Terapkan *fail-fast* untuk `SESSION_SECRET` di `src/lib/security.ts`
- [ ] Pasang `helmet`, `express-rate-limit` (login & reset password), dan `headers` keamanan di `vercel.json`
- [ ] Tambahkan global error-handling middleware di akhir `server.ts`

### Fase 2 — Database & Kestabilan Produksi
- [ ] Tambahkan `index()` / `uniqueIndex()` pada `attendance_records`, `journals`, `leave_requests`, `notifications` di `src/db/schema.ts`
- [ ] Tambahkan foreign key constraint pada kolom relasi utama
- [ ] Tambahkan validasi skema terpusat (`zod`) dan mekanisme revokasi sesi (`tokenVersion`)
- [ ] Rencanakan migrasi `xlsx` (`^0.18.5`) ke `exceljs` atau SheetJS resmi terbaru
- [ ] Rencanakan migrasi SSE in-memory ke pub/sub terkelola atau polling ringan
- [ ] Rencanakan pemindahan `file_attachments` base64 ke Object Storage

### Fase 3 — Performa, Kualitas Kode & Dokumentasi
- [ ] Konfigurasikan `manualChunks` di `vite.config.ts`
- [ ] Aktifkan `"strict": true` dan tambahkan `"node"` di `tsconfig.json`
- [ ] Rapikan `package.json` (`name`, pindahkan dev tools ke `devDependencies`, tambah skrip `test` & `db:push`, samakan lockfile)
- [ ] Lengkapi `.env.example` (`DATABASE_URL`, `SESSION_SECRET`, dll.)
- [ ] Perbarui `README.md` (18 tabel termasuk `school_schedules` & `daily_uniforms`, serta klarifikasi implementasi Resend)

---

## 7. Cakupan yang Belum Diperiksa Secara Mendetail

Pemeriksaan kali ini belum membuka isi detail file di dalam:
- `src/db/repository.ts` dan `src/db/index.ts`
- `src/middleware/auth.ts`
- `src/components/`, `src/pages/`, `src/context/`, `src/data/`, `src/types/`, `src/utils/` (termasuk unit test)
- `scripts/`, `public/`, `docs/`, `.branding-preview/`, `firebase-applet-config.json`, dan `metadata.json`
- Daftar lengkap seluruh 24 riwayat commit di `/commits/main`
