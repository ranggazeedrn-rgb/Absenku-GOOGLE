# Konteks Arsitektur & Deployment Produksi — AbsenKu PKL

## 1. Ringkasan Infrastruktur Aktif
- **Frontend:** React 19, Vite, Tailwind CSS v4, TypeScript.
- **Backend:** Express.js (`server.ts`) berjalan sebagai **Vercel Serverless Function** (`nodejs26.x`, `"type": "module"` di `package.json`).
- **Database:** PostgreSQL Serverless di **Neon.tech** (nama database: `AbsenKu`, region `ap-southeast-1`) menggunakan **Drizzle ORM** (`drizzle-orm/node-postgres` + `pg`).
- **Domain Produksi:** `https://absenku-rangga.vercel.app`

## 2. Riwayat Kendala & Perubahan Wajib (JANGAN DIUBAH / DI-REVERT)
Selama proses deployment dari lokal ke Vercel + Neon, beberapa penyesuaian arsitektur telah dilakukan agar aplikasi berjalan stabil di lingkungan serverless:

1. **Entry Point Serverless Vercel (`api/index.ts` & `server.ts`):**
   - `api/index.ts` mengimpor instance Express dari `../server.js` dan mengekspornya sebagai default (`export default app;`).
   - `server.ts` memiliki `export default app;` di baris paling bawah, dan `app.listen(...)` dibungkus dalam `if (!process.env.VERCEL)` agar tidak bentrok dengan runtime serverless Vercel.
   - `setupVite()` di `server.ts` hanya mengimpor `vite` saat `NODE_ENV !== 'production'`, dan melayani folder `dist/` secara statis saat `production`.

2. **Aturan Ekstensi Impor Node.js ESM (`.js`):**
   - Karena `package.json` menggunakan `"type": "module"`, Node.js 26 di Vercel mewajibkan **semua impor relatif internal** (`./` dan `../`) di `server.ts`, `api/`, dan `src/` menggunakan ekstensi **`.js`** secara eksplisit (termasuk file seperti `src/data/mockData.ts`, `src/db/index.ts`, `src/db/repository.ts`, `src/middleware/auth.ts`, `src/lib/security.ts`).
   - **Larangan:** Jangan mengubah impor relatif backend kembali menjadi `.ts` atau tanpa ekstensi, karena akan memicu crash `ERR_MODULE_NOT_FOUND` di Vercel.

3. **Kompatibilitas CommonJS/ESM pada `package.json`:**
   - `package.json` menggunakan `"overrides": { "jose": "^5.9.6" }` untuk mencegah error `ERR_REQUIRE_ESM` antara `firebase-admin` / `jwks-rsa` (CommonJS) dan `jose` v6+ (ESM-only).

4. **Koneksi Database Neon & Autentikasi Stateless:**
   - Koneksi pool (`src/db/index.ts`) terhubung ke database `/AbsenKu` menggunakan `DATABASE_URL` (`?sslmode=require` tanpa `channel_binding=require`).
   - Ke-18 tabel skema Drizzle (`roles`, `work_units`, `cohorts`, `school_schedules`, `daily_uniforms`, `users`, `placements`, `holidays`, `attendance_records`, `journals`, `leave_requests`, `notifications`, `audit_logs`, `app_settings`, `pkl_evaluations`, `file_attachments`, `password_reset_requests`, `unit_qr_tokens`) sudah dibuat di database `AbsenKu` dan diinisialisasi melalui `ensureDatabaseSeeded()`. Seed data demo hanya berjalan bila `SEED_DEMO_DATA=true` dan `NODE_ENV !== 'production'`.
   - Autentikasi sesi menggunakan HMAC-SHA256 stateless token (`src/lib/security.ts`) dengan `SESSION_SECRET` dari environment variable Vercel (tidak menyimpan sesi di memori lokal atau file disk karena filesystem Vercel bersifat *read-only* kecuali `/tmp`).
