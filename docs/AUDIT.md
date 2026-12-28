# Catatan Audit — Pembersihan Demo/Mock & Radius Geofence

Dokumen ini adalah catatan internal yang dipindahkan dari `public/assets/aistudio/Audit_Absenku_4f425479.md` (dan duplikat `DEPLOYMENT_CONTEXT_f1dd3db5.md`) agar tidak disajikan sebagai aset publik. Audit bersifat read-only saat disusun; status di bawah mencerminkan hasil Fase 1.

- **Repositori:** `ranggazeedrn-rgb/Absenku-GOOGLE`
- **Branch:** `main` (baseline Part B: `b632fc0`)
- **Stack:** React 19, TypeScript, Vite, Tailwind CSS v4, Express, Drizzle ORM, PostgreSQL (Neon), Firebase/Admin, Vercel Serverless.

## 1. Temuan Demo/Mock/Placeholder (Part A) & Status Fase 1

| File | Temuan | Risiko | Status |
|---|---|---|---|
| `public/assets/aistudio/` | Dokumen audit & deployment internal berada di folder publik | Informasi internal dapat diunduh publik | ✅ Dihapus dari `public/`; catatan dipindahkan ke `docs/AUDIT.md` |
| `.branding-preview/` | Preview konsep logo tidak direferensikan | Artifact ikut repo | ✅ Dihapus |
| `src/data/mockData.ts` | `createInitialSnapshot()` dead code | Potensi salah pakai seed demo | ✅ Dihapus |
| `src/context/AppContext.tsx`, `AdminDasbor.tsx`, `PembimbingBeranda.tsx`, `StateViews.tsx` | State demo `simulatedError`, `triggerSkeletonDemo`, `isSimulatingLoad`, skeleton demo mati | API demo mati di context | ✅ Dihapus beserta pemanggilnya |
| `src/db/repository.ts` | Fallback ID demo `'unit-1'`, `'pem-1'`, `'coh-1'` pada check-in, jurnal, izin, approval | Data tercatat ke entity demo | ✅ Dihapus; diganti validasi relasi + error jelas |
| `src/db/repository.ts` | Fallback email `${uid}@absenku.test` + auto-placement demo untuk user Firebase baru | Email palsu & penempatan salah | ✅ Dihapus; wajib email terverifikasi + valid; penempatan tidak diisi otomatis |
| `src/db/repository.ts` | Seed demo hanya dicegah oleh `NODE_ENV !== 'production'` | Salah set env → akun demo `password` masuk produksi | ✅ Guard diperketat: `SEED_DEMO_DATA === 'true'` **dan** `NODE_ENV !== 'production'` |
| `.env.example`, `LoginPage.tsx` | Default `VITE_SHOW_DEMO_ACCOUNTS="true"` + hint/autofill password `password` | Kredensial demo tampil di produksi | ✅ Default `"false"`; LoginPage opt-in eksplisit (`true` + non-production) dan placeholder generik |
| `AdminPengguna.tsx`, `attendanceLogic.ts`, `server.ts`, `repository.ts` | `SAMPLE_CSV` terisi & default demo (`081200000000`, `XII RPL 1`, `SMK Mitra UMB`, `-`) | Admin tak sengaja impor data contoh; data impor palsu | ✅ Textarea awal kosong; default demo dihapus |
| `package.json` | `name: "react-example"`, dependency `@google/genai` tak terpakai | Identitas template & dependency tak perlu | ⏳ Fase 2 |
| `metadata.json` | `MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API` tanpa kode Gemini | Klaim kemampuan palsu | ⏳ Fase 2 |
| `firebase-applet-config.json`, `src/lib/firebase*.ts` | Config project Firebase AI Studio (`constant-layout-tlkqp`) | Auth Google mengarah ke project demo | ⏳ Fase 2 (migrasi auth) |
| `src/pages/LoginPage.tsx`, `public/assets/aistudio/images_34862ec9.png` | Logo UMB di path `aistudio` | Path template membingungkan | ⏳ Fase 2 (rename aset) |
| `src/pages/AdminLokasi.tsx`, `server.ts` | Fallback koordinat unit baru `-7.3308 / 108.2236` | Geofence unit baru di lokasi demo | ⏳ Fase 2 |
| `AdminSystemPages.tsx`, `AdminLaporan.tsx`, `PembimbingRekap.tsx` | Backup client-side tanpa restore; audit log client no-op; nama penandatangan PDF hardcoded | Backup/audit/laporan tidak akurat | ⏳ Fase 2/3 |
| `AbsenSheet.tsx`, `UnitBarcodeGraphic.tsx` | Simulasi scan dev-only + fallback barcode demo `UMB-UNIT-01` | Barcode salah saat data kosong | ⏳ Fase 2 (guard dev sudah baik) |
| `src/pages/admin/AdminPengguna.tsx`, `scripts/create-admin.ts` | Kebijakan password min 6 vs 12 | Kebijakan lemah/tidak konsisten | ⏳ Fase 2 |
| `src/context/AppContext.tsx` | State `settings` awal `INITIAL_SETTINGS` mock sebelum bootstrap | Flash default singkat | ⏳ Fase 2 (minor) |

## 2. Radius Geofence Kampus (Part B)

Sudah diimplementasikan dan di-commit pada `b632fc0`:

- Kolom `app_settings.geofence_radius_meters` (`integer`, not null, default `100`).
- Admin dapat mengubah radius **20–5000 m** melalui `PUT /api/admin/settings` (`requireRole('admin')` + permission `admin-pengaturan`).
- Validasi integer 20–5000 di repository/API; nilai disimpan dan disinkronkan ke `work_units.radius_meters`; audit log ditulis.
- Check-in/check-out membaca radius dari DB; fallback hardcoded `100` di `src/utils/geofence.ts` dihapus.
- Migrasi manual Neon:

```sql
ALTER TABLE app_settings
  ADD COLUMN IF NOT EXISTS geofence_radius_meters integer NOT NULL DEFAULT 100;
```

## 3. Verifikasi Temuan Audit Lama

| Temuan | Status | Bukti |
|---|---|---|
| SSE bocor antar pengguna | ✅ Diperbaiki | `src/lib/realtime.ts` memfilter penerima |
| `POST /api/audit-logs` dapat dipalsukan | ✅ Diblokir | `server.ts` mengembalikan 403 |
| Rate limit & security headers | ✅ Diperbaiki | `server.ts`: helmet, cors, rate limiter |
| `SESSION_SECRET` fallback hardcoded | ✅ Fail-fast | `src/lib/security.ts` |
| Revokasi sesi `tokenVersion` | ✅ Diperbaiki | `src/db/schema.ts`, `src/middleware/auth.ts` |
| Global error handler | ✅ Diperbaiki | `server.ts` |
| Indeks & FK | ✅ Diperbaiki | `src/db/schema.ts` |
| `.env.example` lengkap | ✅ Diperbaiki | `.env.example` |
| README sinkron | ✅ Diperbaiki | `README.md` |
| `xlsx ^0.18.5` berisiko | ❌ Belum | `package.json` |
| SSE in-memory multi-instance | ⚠️ Masih | `src/lib/realtime.ts` |
| Lampiran base64 di PostgreSQL | ❌ Belum | `src/db/schema.ts` |
| `tsconfig.json` strict | ❌ Belum | `tsconfig.json` |
| `manualChunks` Vite | ❌ Belum | `vite.config.ts` |

## 4. Catatan Lain

- `docs/DEPLOYMENT_CONTEXT.md` diperbarui: skema kini **18 tabel** dan seeding demo memerlukan `SEED_DEMO_DATA=true` (non-production).
- Verifikasi build/tipe penuh belum dijalankan karena `node_modules` tidak diinstal sesuai batasan tugas; `node --check` dan `git diff --check` digunakan untuk pemeriksaan statis.
