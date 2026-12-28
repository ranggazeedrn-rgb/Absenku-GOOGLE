# DESIGN.md — Landing Page AbsenKu (Universitas Mayasari Bakti)

## 1. Identitas Produk & Arah Visual
- **Nama Produk:** AbsenKu — Portal Presensi & Monitoring PKL Digital
- **Institusi:** Universitas Mayasari Bakti (UMB), Tasikmalaya
- **Audiens Utama:** Siswa/Mahasiswa peserta PKL (Gelombang Desember & Januari), Dosen Pembimbing / Kaprodi, dan Admin Kampus.
- **Konsep Estetika:** *Clean Institutional SaaS* dengan bingkai kontainer membulat (`rounded-3xl`), navigasi *floating pill*, kartu metrik kontras tinggi (*Light Surface* vs *Deep Obsidian*), serta **ilustrasi vektor gedung kampus Universitas Mayasari Bakti** sebagai latar belakang utama (*full-bleed architectural backdrop*) pada area Hero.

---

## 2. Sistem Token Warna (Color Palette)
Palet mengadaptasi struktur kontras referensi visual ke identitas hijau emerald resmi Universitas Mayasari Bakti dan aplikasi AbsenKu:

| Token | Hex | Peran & Penggunaan |
| :--- | :--- | :--- |
| `--bg-canvas` | `#FFFFFF` | Latar belakang utama halaman luar dan permukaan kartu melayang (*floating bar*). |
| `--bg-surface` | `#F6F8F7` | Permukaan kartu fitur sekunder dan kartu bento terang dengan rona abu-hijau lembut. |
| `--brand-emerald` | `#047857` | Warna primer institusi (tombol utama, indikator aktif, aksen garis vertikal). |
| `--brand-emerald-soft` | `#ECFDF5` | Latar gradasi atmosferik Hero dan *badge* status aktif. |
| `--ink-obsidian` | `#09090B` | Teks judul utama, tombol kontras tinggi, dan permukaan kartu bento gelap (*featured card*). |
| `--ink-muted` | `#52525B` | Teks deskripsi, subjudul, dan metadata pendukung. |
| `--border-subtle` | `#E4E4E7` | Garis tepi tipis (`1px`) pemisah kartu dan input. |

---

## 3. Tipografi & Aturan Penulisan
- **Font Display & UI:** `Plus Jakarta Sans` (atau `Inter` sebagai fallback) untuk keterbacaan angka jadwal, jam kerja, dan hierarki judul yang tegas.
- **Skala Tipografi:**
  - **Hero Headline:** `clamp(2rem, 4.5vw, 3.5rem)`, `font-weight: 700`, `line-height: 1.12`, `letter-spacing: -0.03em`.
  - **Section Heading:** `clamp(1.5rem, 3vw, 2.25rem)`, `font-weight: 700`, `line-height: 1.2`, `letter-spacing: -0.02em`.
  - **Card Title:** `1.125rem` (`18px`), `font-weight: 600`.
  - **Body & Microcopy:** `0.9375rem` (`15px`) untuk paragraf (`max-width: 62ch`), `0.8125rem` (`13px`) untuk label navigasi dan keterangan jadwal.
- **Disiplin Penulisan:**
  - Gunakan *sentence case* untuk seluruh label dan tombol (hindari teks ALL-CAPS berlebihan).
  - Gunakan kata kerja aktif pada CTA (`Masuk ke Portal`, `Cek Jadwal`, `Lihat Aturan Seragam`).
  - Hindari penomoran dekoratif (`01 / 02 / 03`) pada kartu yang bukan merupakan urutan langkah kronologis.

---

## 4. Spesifikasi Background Vector Gedung Kampus (Hero Backdrop)
Ilustrasi vektor gedung kampus Universitas Mayasari Bakti ditempatkan sebagai **latar belakang struktural Hero**, bukan sekadar gambar sisipan di tengah teks:

1. **Penempatan & Layering (`z-index`):**
   - **Layer 0 (Base Gradient):** `linear-gradient(180deg, #ECFDF5 0%, #F0FDF4 45%, #FFFFFF 100%)` di dalam kontainer Hero (`rounded-[28px]`, `border: 1px solid #D1FAE5`).
   - **Layer 1 (Vector Gedung Kampus):** Elemen `<svg>` / komponen vektor gedung Universitas Mayasari Bakti diposisikan `position: absolute; inset: auto 0 0 0; width: 100%; height: 78%; object-fit: cover; object-position: bottom center; pointer-events: none;`.
   - **Layer 2 (Legibility Scrim / Mask):** Terapkan `opacity: 0.24` pada desktop dan `opacity: 0.18` pada mobile, dipadukan dengan `mask-image: linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.65) 35%, rgba(0,0,0,1) 85%, transparent 100%)` serta *radial glow* putih lembut di tengah (`radial-gradient(circle at 50% 42%, rgba(255,255,255,0.88) 0%, rgba(255,255,255,0.35) 60%, transparent 100%)`) agar teks judul tetap memiliki rasio kontras tinggi (minimal `7:1`).
   - **Layer 3 (Foreground Content):** Navbar *floating pill*, judul utama, tombol CTA, dan *Quick-Check Bar* berada di atas gedung dengan bayangan halus (`box-shadow: 0 20px 40px -15px rgba(4, 120, 87, 0.12)`).

---

## 5. Arsitektur Tata Letak & Wireframe

### Desktop Layout (`>= 1024px`)
```text
+-----------------------------------------------------------------------+
|  [Outer White Canvas #FFFFFF - Padding 20px]                          |
|  +-----------------------------------------------------------------+  |
|  | [HERO CONTAINER - rounded-3xl + Vector Gedung Kampus Backdrop]  |  |
|  |                                                                 |  |
|  |  [Logo AbsenKu]      ( Beranda | Fitur | Unit | Jadwal )  [Masuk]|  |
|  |                                                                 |  |
|  |                    (o)(o)(o) 3 Peran Terintegrasi               |  |
|  |           Kehadiran, jurnal, dan izin PKL                       |  |
|  |                  dalam satu portal kampus                       |  |
|  |      Pantau presensi berbasis lokasi, laporan harian,           |  |
|  |      dan jadwal gelombang PKL Universitas Mayasari Bakti.         |  |
|  |                                                                 |  |
|  |                   [ Masuk ke Portal PKL  (->) ]                 |  |
|  |                                                                 |  |
|  |   +---------------------------------------------------------+   |  |
|  |   | Cek Jadwal PKL & Seragam Hari Ini                       |   |  |
|  |   | [Asal Sekolah v] | [Gelombang & Periode] | [Seragam] [->]|   |  |
|  |   +---------------------------------------------------------+   |  |
|  +-----------------------------------------------------------------+  |
|                                                                       |
|  +---------------+ +---------------+ +---------------+ +-----------+  |
|  | [Icon GPS]    | | [Icon Jurnal] | | [Icon Izin]   | | [Badge]   |  |
|  | Presensi GPS  | | Jurnal Harian | | Pengajuan     | | | Sistem  |  |
|  | & QR Dinamis  | | Terstruktur   | | Izin Digital  | | | Terpadu |  |
|  | Validasi      | | Log aktivitas | | Izin sakit &  | | | UMB PKL |  |
|  | radius unit.  | | & verifikasi. | | lampiran.     | | [Masuk ->]|  |
|  +---------------+ +---------------+ +---------------+ +-----------+  |
|                                                                       |
|  [Badge: Ekosistem Kampus]                                            |
|  Unit Penempatan &                             Menghubungkan siswa    |
|  Standar Pelaksanaan PKL                       dengan unit kerja UMB. |
|                                                                       |
|  +---------------------------------+ +-----------------------------+  |
|  | [Icon]                          | | [Icon] (DARK OBSIDIAN CARD) |  |
|  | 4 Fakultas & 9 Program Studi    | | Jam Kerja & Seragam Harian  |  |
|  | Vokasi, Teknik, FEB, Hukum.     | | 08:00-16:00, istirahat 1j,  |  |
|  | (Fak)(Fak)(Fak)(Fak)       [↗]  | | aturan Senin-Jumat.    [↗]  |  |
|  +---------------------------------+ +-----------------------------+  |
|  +---------------------------------+ +-----------------------------+  |
|  | [Icon]                          | | [Icon]                      |  |
|  | 5+ Unit Kerja Penempatan        | | Monitoring Multi-Peran      |  |
|  | TIPD, BAAK, LPPM, Perpus, Lab.  | | Siswa, Pembimbing, Admin.   |  |
|  | (Unit)(Unit)(Unit)         [↗]  | | (Siswa)(Dosen)(Admin)  [↗]  |  |
|  +---------------------------------+ +-----------------------------+  |
|                                                                       |
|  -------------------------------------------------------------------  |
|  Universitas Mayasari Bakti · Portal Presensi & Monitoring PKL        |
+-----------------------------------------------------------------------+
```

### Mobile Layout (`360px – 430px`)
- **Navbar:** Ringkas 1 baris — Logo monogram **A** + teks lengkap `AbsenKu` & `Universitas Mayasari Bakti` (tanpa pemotongan `truncate`) di kiri, tombol pill `Masuk` di kanan.
- **Hero:** Kontainer `rounded-2xl` dengan vektor gedung kampus di bagian bawah backdrop; judul 3 baris rata tengah; tombol CTA penuh (`w-full sm:w-auto`).
- **Quick-Check Card:** Bertumpuk vertikal (`grid-cols-1`) tepat di bawah Hero dengan dropdown pilihan sekolah dan kartu otomatis seragam hari ini.
- **Feature Grid & Bento Grid:** Berubah menjadi `grid-cols-1` dengan jarak `gap-4` yang lega untuk ibu jari.

---

## 6. Spesifikasi Komponen & Data Aktual

### A. Floating Quick-Check Bar (Interaktif Tanpa Login)
Memungkinkan siswa atau guru pendamping mengecek jadwal gelombang dan seragam langsung dari halaman depan sebelum login:
1. **Dropdown Asal Sekolah (`schoolSchedules`):**
   - `SMK Muhammadiyah` (Gelombang 1: 7 Des 2026 – 7 Apr 2027)
   - `SMK Bantar Kalong` (Gelombang 1: 7 Des 2026 – 7 Apr 2027)
   - `SMK Al-Khoiriyah` (Gelombang 1: 7 Des 2026 – 7 Apr 2027)
   - `SMK Cipatujah` (Gelombang 2: 11 Jan 2027 – 11 Mei 2027)
   - `SMKN 4 Tasikmalaya` (Gelombang 2: 11 Jan 2027 – 11 Mei 2027)
2. **Info Seragam Otomatis (`dailyUniforms`):**
   - Mendeteksi hari sistem (`Senin`–`Jumat`; jika akhir pekan menampilkan jadwal `Senin`):
     - **Senin:** Kemeja putih, dasi hitam, celana/rok kain hitam (non-jeans), kerudung hitam (perempuan).
     - **Selasa:** Seragam praktek sekolah dengan bawahan hitam atau abu-abu.
     - **Rabu:** Baju batik (batik sekolah atau kemeja batik bebas).
     - **Kamis:** Pakaian kasual berkerah/rapi (bukan kaos oblong).
     - **Jumat:** Baju koko/gamis (laki-laki) dan baju muslim (perempuan).
3. **Tombol Aksi:** Tombol gelap `#09090B` (`Masuk Portal`) yang mengarahkan ke `/login`.

### B. Feature Split Grid (3 Kartu + 1 Blok Ringkasan)
- **Kartu 1 — Presensi GPS & QR Dinamis:** Check-in dan check-out tervalidasi radius lokasi kampus serta pemindaian kode QR unit kerja.
- **Kartu 2 — Jurnal Kegiatan Harian:** Pencatatan log aktivitas praktik kerja harian lengkap dengan durasi dan persetujuan pembimbing.
- **Kartu 3 — Pengajuan Izin & Cuti:** Formulir izin sakit atau keperluan sekolah dengan unggah dokumen bukti secara digital.
- **Blok Kanan (Highlight Statement):** Garis vertikal emerald `3px` di sisi kiri kalimat utama: *"Dirancang khusus untuk tata kelola presensi dan pembimbingan PKL di lingkungan Universitas Mayasari Bakti."*

### C. Bento Grid 2x2 (Kontras Light & Obsidian)
1. **Kartu 1 (`#F6F8F7`):** **4 Fakultas & 9 Program Studi** — Mencakup Fakultas Vokasi, Teknik, Ekonomi & Bisnis, dan Hukum beserta jajaran Dekan serta Kaprodi.
2. **Kartu 2 (`#09090B` — Dark Featured Card):** **Jam Kerja & Kedisiplinan** — Jam operasional `08:00 – 16:00 WIB` (istirahat `12:00 – 13:00`), wajib mengenakan *name tag*, serta larangan merokok, bermain game/TikTok, dan panggilan video pribadi saat jam kerja.
3. **Kartu 3 (`#F6F8F7`):** **Unit Kerja & Laboratorium** — Penempatan mahasiswa/siswa di TIPD, BAAK, LPPM, Perpustakaan, DKM Masjid, hingga Laboratorium Mekatronika & Kelistrikan.
4. **Kartu 4 (`#F6F8F7`):** **Akses Terpadu 3 Peran** — Antarmuka khusus sesuai hak akses untuk Siswa/Mahasiswa PKL, Dosen Pembimbing/Kaprodi, dan Admin Kampus.

---

## 7. Panduan Implementasi Teknis
- **Routing:**
  - `/` menampilkan `LandingPage.tsx` jika pengguna belum login (`!currentUser`), atau otomatis *redirect* ke dashboard sesuai role jika sesi login sudah aktif.
  - `/login` menampilkan halaman Login dengan tombol kembali ke `/`.
- **Komponen Logo:** Gunakan komponen `BrandLogo` (monogram huruf **A** emerald) secara konsisten pada navbar Landing Page, halaman Login, header mobile, dan sidebar desktop setelah login, dengan memastikan teks `Universitas Mayasari Bakti` tampil penuh tanpa `truncate`.
- **Sumber Data:** Hubungkan widget *Quick-Check Bar* pada Landing Page ke data `schoolSchedules` dan `dailyUniforms` di `AppContext` (dengan *fallback* statis di atas agar tetap tampil instan sebelum fetch selesai).