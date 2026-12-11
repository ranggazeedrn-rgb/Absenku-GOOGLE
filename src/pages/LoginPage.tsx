import React, { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Loader2,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useApp } from '../context/AppContext.js';
import { BottomSheet } from '../components/ui/BottomSheet.js';
import { CampusBuildingVector } from '../components/ui/CampusBuildingVector.js';
import { AbsenKuLogo } from '../components/ui/AbsenKuLogo.js';
import { SMOOTH_EASE } from '../components/ui/MotionPrimitives.js';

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

function shouldShowDemoAccounts(): boolean {
  const flag = import.meta.env.VITE_SHOW_DEMO_ACCOUNTS;
  if (flag === 'false') return false;
  if (flag === 'true') return true;
  return !import.meta.env.PROD;
}

export function LoginPage() {
  const { login, showToast } = useApp();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Self-service password reset modal state
  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetTab, setResetTab] = useState<'request' | 'confirm'>('request');
  const [resetIdentifier, setResetIdentifier] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newResetPassword, setNewResetPassword] = useState('');
  const [confirmResetPassword, setConfirmResetPassword] = useState('');
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState('');
  const [resetSuccess, setResetSuccess] = useState('');

  const showDemoBox = shouldShowDemoAccounts();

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

  const openForgotModal = () => {
    setResetIdentifier(identifier);
    setResetError('');
    setResetSuccess('');
    setResetCode('');
    setNewResetPassword('');
    setConfirmResetPassword('');
    setResetTab('request');
    setForgotOpen(true);
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError('');
    setResetSuccess('');
    if (!resetIdentifier.trim()) {
      setResetError('Masukkan email kampus atau NIM akun Anda.');
      return;
    }
    setResetBusy(true);
    try {
      const res = await fetch('/api/auth/password-reset/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: resetIdentifier.trim() }),
      });
      const json = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok) {
        setResetError(json.error ?? 'Gagal mengirim permintaan reset kata sandi.');
      } else {
        setResetSuccess(
          json.message ??
            'Permintaan reset telah dikirim ke Admin Kampus. Setelah disetujui, masukkan kode satu kali di tab Konfirmasi Kode.'
        );
      }
    } catch {
      setResetError('Tidak dapat terhubung ke server. Coba lagi sesaat lagi.');
    } finally {
      setResetBusy(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError('');
    setResetSuccess('');
    if (!resetIdentifier.trim()) {
      setResetError('Masukkan email kampus atau NIM akun Anda.');
      return;
    }
    if (resetCode.trim().length < 6) {
      setResetError('Masukkan kode reset satu kali dari Admin Kampus.');
      return;
    }
    if (newResetPassword.length < 6) {
      setResetError('Kata sandi baru minimal 6 karakter.');
      return;
    }
    if (newResetPassword !== confirmResetPassword) {
      setResetError('Konfirmasi kata sandi baru tidak cocok.');
      return;
    }

    setResetBusy(true);
    try {
      const res = await fetch('/api/auth/password-reset/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: resetIdentifier.trim(),
          code: resetCode.trim(),
          newPassword: newResetPassword,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok) {
        setResetError(json.error ?? 'Kode reset tidak valid atau sudah kedaluwarsa.');
      } else {
        setIdentifier(resetIdentifier.trim());
        setPassword('');
        showToast('Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi baru.');
        setForgotOpen(false);
      }
    } catch {
      setResetError('Tidak dapat terhubung ke server.');
    } finally {
      setResetBusy(false);
    }
  };

  const selectedDemo = DEMO_ACCOUNTS.find((a) => a.email === identifier.toLowerCase());

  return (
    <div className="min-h-dvh bg-white flex flex-col lg:flex-row">
      {/* Desktop Left Panel: Minimalist modern showcase canvas */}
      <div className="hidden lg:flex lg:w-[46%] xl:w-[48%] p-6 bg-white">
        <motion.div
          initial={{ opacity: 0, x: -16 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.42, ease: SMOOTH_EASE }}
          className="w-full rounded-[28px] bg-[#f3f8f5] border border-brand-200/60 p-10 flex flex-col justify-between relative overflow-hidden"
        >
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
        </motion.div>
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
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, delay: 0.06, ease: SMOOTH_EASE }}
          className="w-full max-w-[400px] space-y-6"
        >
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
                onClick={openForgotModal}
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

          {/* Compact Minimalist Demo Account Switcher (hidden automatically in Production Mode) */}
          {showDemoBox && (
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
          )}
        </motion.div>
      </main>

      {/* Self-Service Password Reset Flow (2 Tabs: Request + Confirm Code) */}
      <BottomSheet
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        title="Pemulihan Kata Sandi"
        subtitle="Ajukan reset mandiri atau masukkan kode satu kali dari Admin Kampus"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100">
            <button
              type="button"
              onClick={() => {
                setResetTab('request');
                setResetError('');
                setResetSuccess('');
              }}
              className={`min-h-[40px] rounded-lg text-xs font-bold transition-colors ${
                resetTab === 'request'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              1. Ajukan Reset
            </button>
            <button
              type="button"
              onClick={() => {
                setResetTab('confirm');
                setResetError('');
                setResetSuccess('');
              }}
              className={`min-h-[40px] rounded-lg text-xs font-bold transition-colors ${
                resetTab === 'confirm'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              2. Konfirmasi Kode
            </button>
          </div>

          {resetError && (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-800"
            >
              {resetError}
            </div>
          )}

          {resetSuccess && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-3 text-xs font-medium text-emerald-900 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div className="space-y-2">
                <p>{resetSuccess}</p>
                <button
                  type="button"
                  onClick={() => {
                    setResetTab('confirm');
                    setResetSuccess('');
                  }}
                  className="text-brand-700 font-bold underline"
                >
                  Sudah punya kode? Lanjut ke Konfirmasi Kode
                </button>
              </div>
            </div>
          )}

          {resetTab === 'request' ? (
            <form onSubmit={handleRequestReset} className="space-y-3.5" noValidate>
              <p className="text-xs text-slate-600 leading-relaxed">
                Masukkan email kampus atau NIM terdaftar. Admin Kampus akan menyetujui permintaan
                Anda dan memberikan kode reset satu kali yang berlaku selama 30 menit.
              </p>

              <div className="space-y-1">
                <label
                  htmlFor="reset-req-id"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Email Kampus atau NIM
                </label>
                <input
                  id="reset-req-id"
                  type="text"
                  value={resetIdentifier}
                  onChange={(e) => setResetIdentifier(e.target.value)}
                  placeholder="Contoh: siswa1@absenku.test atau 2401001"
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>

              <button
                type="submit"
                disabled={resetBusy}
                className="w-full min-h-[48px] rounded-xl bg-brand-600 hover:bg-brand-700 disabled:bg-brand-400 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
              >
                {resetBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <KeyRound className="w-4 h-4" />
                )}
                <span>Kirim Permintaan Reset</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleConfirmReset} className="space-y-3" noValidate>
              <div className="space-y-1">
                <label
                  htmlFor="reset-conf-id"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Email Kampus atau NIM
                </label>
                <input
                  id="reset-conf-id"
                  type="text"
                  value={resetIdentifier}
                  onChange={(e) => setResetIdentifier(e.target.value)}
                  placeholder="siswa1@absenku.test atau 2401001"
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="reset-conf-code"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Kode Reset Satu Kali (dari Admin)
                </label>
                <input
                  id="reset-conf-code"
                  type="text"
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value.toUpperCase())}
                  placeholder="Contoh: AB12-CD34"
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 font-mono text-sm font-bold uppercase tracking-wider focus:outline-none focus:ring-2 focus:ring-brand-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label
                    htmlFor="reset-new-pw"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Kata Sandi Baru
                  </label>
                  <input
                    id="reset-new-pw"
                    type="password"
                    value={newResetPassword}
                    onChange={(e) => setNewResetPassword(e.target.value)}
                    placeholder="Min. 6 karakter"
                    className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="reset-conf-pw"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Ulangi Kata Sandi
                  </label>
                  <input
                    id="reset-conf-pw"
                    type="password"
                    value={confirmResetPassword}
                    onChange={(e) => setConfirmResetPassword(e.target.value)}
                    placeholder="Ulangi kata sandi"
                    className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={resetBusy}
                className="w-full min-h-[48px] rounded-xl bg-brand-600 hover:bg-brand-700 disabled:bg-brand-400 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
              >
                {resetBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                <span>Simpan Kata Sandi Baru</span>
              </button>
            </form>
          )}
        </div>
      </BottomSheet>
    </div>
  );
}
