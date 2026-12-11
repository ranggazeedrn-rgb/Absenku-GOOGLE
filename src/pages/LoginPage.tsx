import React, { useState } from 'react';
import { Eye, EyeOff, GraduationCap, Loader2, ShieldCheck, UserCheck } from 'lucide-react';
import { useApp } from '../context/AppContext.js';
import { BottomSheet } from '../components/ui/BottomSheet.js';
import { CampusBuildingVector } from '../components/ui/CampusBuildingVector.js';
import { AbsenKuLogo } from '../components/ui/AbsenKuLogo.js';

const DEMO_ACCOUNTS = [
  {
    shortLabel: 'Mahasiswa',
    label: 'Mahasiswa PKL',
    email: 'siswa1@absenku.test',
    roleHint: 'Rizky Pratama · NIM 2401001 · UPT TIPD',
    Icon: GraduationCap,
  },
  {
    shortLabel: 'Pembimbing',
    label: 'Dosen Pembimbing',
    email: 'pembimbing@absenku.test',
    roleHint: 'Budi Santoso, S.Kom., M.T.',
    Icon: UserCheck,
  },
  {
    shortLabel: 'Admin',
    label: 'Admin Kampus',
    email: 'admin@absenku.test',
    roleHint: 'Hendra Wijaya, M.Kom.',
    Icon: ShieldCheck,
  },
];

const UMB_LOGO_SRC = '/assets/aistudio/images_34862ec9.png';

export function LoginPage() {
  const { login, showToast } = useApp();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [forgotOpen, setForgotOpen] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!identifier.trim()) {
      setErrorMsg('Masukkan email kampus atau NIM Anda.');
      return;
    }
    if (!password) {
      setErrorMsg('Masukkan kata sandi Anda.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await login(identifier, password);
      if (!res.ok) {
        setErrorMsg(res.error ?? 'Gagal masuk.');
      } else {
        showToast('Selamat datang di AbsenKu UMB.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleSelectDemo = (email: string) => {
    setIdentifier(email);
    setPassword('password');
    setErrorMsg('');
  };

  const selectedDemo = DEMO_ACCOUNTS.find((a) => a.email === identifier.toLowerCase());

  return (
    <div className="min-h-dvh bg-white flex flex-col lg:flex-row">
      {/* Desktop Left Panel: Minimalist modern showcase canvas */}
      <div className="hidden lg:flex lg:w-[46%] xl:w-[48%] p-6 bg-white">
        <div className="w-full rounded-[28px] bg-[#f3f8f5] border border-brand-200/60 p-10 flex flex-col justify-between relative overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-28 -right-28 w-80 h-80 rounded-full bg-brand-300/20 blur-3xl"
          />

          {/* Top Brand Lockup */}
          <div className="relative z-10 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <AbsenKuLogo size="md" />
              <div>
                <span className="text-lg font-extrabold tracking-tight text-slate-900 block leading-none">
                  AbsenKu
                </span>
                <span className="text-xs font-semibold text-brand-700 mt-1 block">
                  Universitas Mayasari Bakti
                </span>
              </div>
            </div>
            <img
              src={UMB_LOGO_SRC}
              alt="Logo Universitas Mayasari Bakti"
              className="w-9 h-9 rounded-full object-contain bg-white p-0.5 shadow-xs ring-1 ring-slate-200/80 shrink-0"
            />
          </div>

          {/* Vector Campus Building Illustration */}
          <div className="relative z-10 my-auto py-8">
            <div className="rounded-2xl overflow-hidden bg-white p-2 shadow-[0_20px_48px_rgba(6,78,59,0.08)] border border-white">
              <CampusBuildingVector className="w-full h-auto rounded-xl" />
            </div>
          </div>

          {/* Minimalist Bottom Copy */}
          <div className="relative z-10 max-w-md space-y-2">
            <h1 className="text-[28px] font-extrabold leading-[1.2] tracking-tight text-slate-900 text-balance">
              Kehadiran, jurnal, dan izin PKL dalam satu tempat
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Sistem presensi barcode unit kerja khusus mahasiswa PKL di lingkungan Kampus Universitas Mayasari Bakti.
            </p>
          </div>
        </div>
      </div>

      {/* Mobile Top Gradient + Vector Building seamlessly blending into form below (zero border) */}
      <div className="lg:hidden relative absenku-gradient-soft text-white pt-7 pb-14 px-5 overflow-hidden">
        <div className="max-w-md mx-auto space-y-3.5 relative z-10">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <AbsenKuLogo size="sm" className="ring-1 ring-white/25" />
              <div>
                <span className="text-base font-extrabold tracking-tight block leading-none">
                  AbsenKu
                </span>
                <span className="text-[11px] font-medium text-emerald-100 block mt-0.5">
                  Universitas Mayasari Bakti
                </span>
              </div>
            </div>
            <img
              src={UMB_LOGO_SRC}
              alt="Logo Universitas Mayasari Bakti"
              className="w-8 h-8 rounded-full object-contain bg-white p-0.5 shadow-xs shrink-0"
            />
          </div>

          <h1 className="text-lg font-bold leading-snug tracking-tight text-balance">
            Kehadiran, jurnal, dan izin PKL dalam satu tempat
          </h1>

          <div className="rounded-2xl overflow-hidden bg-white p-1.5 shadow-sm">
            <CampusBuildingVector className="w-full h-auto rounded-xl" />
          </div>
        </div>

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-b from-transparent via-white/80 to-white"
        />
      </div>

      {/* Minimalist Form Panel */}
      <main className="flex-1 flex items-start lg:items-center justify-center px-5 pb-10 pt-2 lg:px-14 lg:py-12 -mt-6 lg:mt-0 relative z-10 bg-white">
        <div className="w-full max-w-[400px] space-y-6">
          <div className="space-y-1.5">
            <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight">
              Masuk ke Akun
            </h2>
            <p className="text-sm text-slate-500">
              Portal PKL Kampus Universitas Mayasari Bakti
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm font-medium text-rose-800"
              >
                {errorMsg}
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="login-identifier"
                className="block text-xs font-semibold text-slate-700"
              >
                Email atau NIM
              </label>
              <input
                id="login-identifier"
                type="text"
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="siswa1@absenku.test atau 2401001"
                className="w-full min-h-[48px] px-4 rounded-xl bg-slate-50/70 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-brand-600 transition-colors"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="login-password"
                className="block text-xs font-semibold text-slate-700"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan kata sandi"
                  className="w-full min-h-[48px] pl-4 pr-12 rounded-xl bg-slate-50/70 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-600 focus:border-brand-600 transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-brand-600"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 min-h-[44px] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 accent-brand-600 focus:ring-brand-600"
                />
                <span className="text-xs sm:text-sm text-slate-600 font-medium">Ingat saya</span>
              </label>

              <button
                type="button"
                onClick={() => setForgotOpen(true)}
                className="min-h-[44px] px-2 text-xs sm:text-sm font-semibold text-brand-700 hover:text-brand-800 focus-visible:outline-2 focus-visible:outline-brand-600 rounded-lg"
              >
                Lupa password?
              </button>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full min-h-[48px] rounded-xl bg-brand-600 hover:bg-brand-700 disabled:bg-brand-400 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm shadow-brand-600/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 transition-colors"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Memverifikasi...</span>
                </>
              ) : (
                <span>Masuk</span>
              )}
            </button>
          </form>

          {/* Compact Minimalist Demo Account Switcher */}
          <div className="pt-4 border-t border-slate-100 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500">Akun Demo Cepat</span>
              <span className="text-[11px] font-mono text-slate-400">sandi: password</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {DEMO_ACCOUNTS.map((acc) => {
                const Icon = acc.Icon;
                const selected = identifier.toLowerCase() === acc.email;
                return (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => handleSelectDemo(acc.email)}
                    aria-label={`Isi akun demo ${acc.label} (${acc.email})`}
                    className={`min-h-[48px] px-2 py-2 rounded-xl border text-center flex flex-col items-center justify-center gap-1 transition-colors ${
                      selected
                        ? 'bg-brand-50 border-brand-400 text-brand-800'
                        : 'bg-slate-50/60 border-slate-200/80 hover:border-brand-200 hover:bg-white text-slate-700'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${selected ? 'text-brand-600' : 'text-slate-500'}`} />
                    <span className="text-xs font-semibold leading-none">{acc.shortLabel}</span>
                  </button>
                );
              })}
            </div>
            {selectedDemo && (
              <p className="text-xs text-slate-500 text-center">
                {selectedDemo.email} · {selectedDemo.roleHint}
              </p>
            )}
          </div>
        </div>
      </main>

      <BottomSheet
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        title="Bantuan Lupa Password"
        subtitle="Pemulihan akses akun AbsenKu Universitas Mayasari Bakti"
      >
        <div className="space-y-3 text-sm text-slate-700 leading-relaxed">
          <p>
            Pengaturan ulang kata sandi akun mahasiswa dan dosen pembimbing dikelola oleh
            administrator PKL Universitas Mayasari Bakti.
          </p>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
            <p className="font-semibold text-slate-900">Langkah Pemulihan:</p>
            <p className="text-xs text-slate-600">
              1. Hubungi admin kampus dengan menyebutkan Nama Lengkap dan NIM/Email terdaftar.
            </p>
            <p className="text-xs text-slate-600">
              2. Untuk akun demo pada prototipe ini, kata sandi bawaan adalah{' '}
              <span className="font-mono font-semibold text-slate-900">password</span>.
            </p>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
}
