import React, { useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  User,
  UserCheck,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useApp } from '../context/AppContext.js';
import { BottomSheet } from '../components/ui/BottomSheet.js';
import { CampusBuildingVector } from '../components/ui/CampusBuildingVector.js';
import { BrandLogo } from '../components/ui/BrandLogo.js';
import { SMOOTH_EASE } from '../components/ui/MotionPrimitives.js';
import { OtpInput, type OtpInputStatus } from '../components/ui/otp-input.js';

const DEMO_ACCOUNTS = [
  {
    shortLabel: 'Siswa',
    label: 'Siswa PKL',
    email: 'siswa1@absenku.test',
    roleHint: 'Rizky Pratama · NIS 2401001 · UPT TIPD',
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
  return import.meta.env.VITE_SHOW_DEMO_ACCOUNTS === 'true' && !import.meta.env.PROD;
}

export function LoginPage() {
  const { login, showToast } = useApp();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Self-service password reset modal state (OTP email / Admin approval flow)
  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetStep, setResetStep] = useState<1 | 2 | 3 | 4>(1);
  const [resetIdentifier, setResetIdentifier] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetOtpStatus, setResetOtpStatus] = useState<OtpInputStatus>('idle');
  const [newResetPassword, setNewResetPassword] = useState('');
  const [confirmResetPassword, setConfirmResetPassword] = useState('');
  const [showNewResetPassword, setShowNewResetPassword] = useState(false);
  const [showConfirmResetPassword, setShowConfirmResetPassword] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState('');
  const [resetSuccess, setResetSuccess] = useState('');

  const showDemoBox = shouldShowDemoAccounts();
  const passwordHasMinLength = newResetPassword.length >= 8;
  const passwordMatches =
    confirmResetPassword.length > 0 && newResetPassword === confirmResetPassword;
  const passwordHasMismatch =
    confirmResetPassword.length > 0 && !passwordMatches;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!identifier.trim()) {
      setErrorMsg('Masukkan email kampus atau NIS Anda.');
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
    setResetToken('');
    setResetOtpStatus('idle');
    setNewResetPassword('');
    setConfirmResetPassword('');
    setShowNewResetPassword(false);
    setShowConfirmResetPassword(false);
    setResetStep(1);
    setForgotOpen(true);
  };

  const triggerSendResetEmail = async (switchToConfirm: boolean) => {
    setResetError('');
    setResetSuccess('');
    if (!resetIdentifier.trim()) {
      setResetError('Masukkan email kampus atau NIS akun Anda.');
      return;
    }
    setResetBusy(true);
    try {
      const res = await fetch('/api/auth/password-reset/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: resetIdentifier.trim() }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setResetError(json.error ?? 'Gagal mengirim permintaan reset kata sandi.');
      } else {
        setResetSuccess(
          json.message ??
            'Jika akun terdaftar dan aktif, kode verifikasi telah dikirim ke email Anda atau diteruskan ke Admin UPT TIPD.'
        );
        setResetToken('');
        if (switchToConfirm) {
          setResetStep(2);
          setResetCode('');
          setResetOtpStatus('idle');
        }
      }
    } catch {
      setResetError('Tidak dapat terhubung ke server. Coba lagi sesaat lagi.');
    } finally {
      setResetBusy(false);
    }
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    await triggerSendResetEmail(true);
  };

  const handleResendOtp = async () => {
    setResetCode('');
    setResetToken('');
    setResetOtpStatus('idle');
    await triggerSendResetEmail(false);
  };

  const handleVerifyOtp = async (codeValue: string) => {
    const trimmedCode = codeValue.trim();
    if (!trimmedCode || trimmedCode.length < 6) return;
    if (resetBusy || resetOtpStatus === 'verifying' || resetOtpStatus === 'success') return;

    setResetError('');
    setResetOtpStatus('verifying');
    setResetBusy(true);
    try {
      const res = await fetch('/api/auth/password-reset/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: resetIdentifier.trim(),
          code: trimmedCode,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        resetToken?: string;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setResetError(json.error ?? 'Kode verifikasi tidak valid. Silakan coba lagi.');
        setResetOtpStatus('error');
        setResetToken('');
        setResetBusy(false);
      } else {
        setResetToken(json.resetToken ?? '');
        setResetOtpStatus('success');
        window.setTimeout(() => {
          setResetStep(3);
          setResetOtpStatus('idle');
          setResetError('');
          setResetBusy(false);
        }, 600);
      }
    } catch {
      setResetError('Tidak dapat terhubung ke server. Coba lagi sesaat lagi.');
      setResetOtpStatus('error');
      setResetToken('');
      setResetBusy(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError('');
    if (!resetIdentifier.trim()) {
      setResetError('Masukkan email kampus atau NIS akun Anda.');
      setResetStep(1);
      return;
    }
    if (resetCode.trim().length < 6) {
      setResetError('Kode verifikasi tidak tersedia. Silakan verifikasi ulang.');
      setResetStep(2);
      setResetOtpStatus('idle');
      return;
    }
    if (newResetPassword.length < 8) {
      setResetError('Kata sandi baru minimal 8 karakter.');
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
          resetToken: resetToken.trim(),
        }),
      });
      const json = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok) {
        setResetError(json.error ?? 'Gagal memperbarui kata sandi. Silakan coba lagi.');
      } else {
        setIdentifier(resetIdentifier.trim());
        setPassword('');
        showToast('Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi baru.');
        setNewResetPassword('');
        setConfirmResetPassword('');
        setResetCode('');
        setResetToken('');
        setResetOtpStatus('idle');
        setResetSuccess('');
        setResetStep(4);
      }
    } catch {
      setResetError('Tidak dapat terhubung ke server. Coba lagi sesaat lagi.');
    } finally {
      setResetBusy(false);
    }
  };

  const handleResetStepJump = (step: 1 | 2 | 3) => {
    if (resetStep === 4 || step >= resetStep) return;
    setResetError('');
    setResetSuccess('');
    if (step < 3) {
      setResetCode('');
      setResetToken('');
      setResetOtpStatus('idle');
    }
    if (step === 1) {
      setNewResetPassword('');
      setConfirmResetPassword('');
      setShowNewResetPassword(false);
      setShowConfirmResetPassword(false);
    }
    setResetStep(step);
  };

  const handleEnterNow = () => {
    setForgotOpen(false);
    setResetStep(1);
    setResetCode('');
    setResetToken('');
    setResetOtpStatus('idle');
    setNewResetPassword('');
    setConfirmResetPassword('');
    setResetError('');
    setResetSuccess('');
  };

  const selectedDemo = DEMO_ACCOUNTS.find((a) => a.email === identifier.toLowerCase());

  return (
    <div className="min-h-dvh bg-white flex flex-col lg:flex-row">
      {/* Desktop Left Showcase: Seamless borderless editorial canvas dissolving into white */}
      <div className="hidden lg:flex lg:w-[49%] xl:w-[50%] relative overflow-hidden bg-[linear-gradient(155deg,#e9f6ef_0%,#f3faf6_56%,#fafdfc_84%,#ffffff_100%)]">
        {/* Soft atmospheric daylight bloom */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 -left-24 w-96 h-96 rounded-full bg-brand-200/35 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-10 right-12 w-72 h-72 rounded-full bg-emerald-100/50 blur-3xl"
        />

        <motion.div
          initial={{ opacity: 0, x: -12 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.45, ease: SMOOTH_EASE }}
          className="w-full px-10 py-8 xl:px-14 xl:py-10 flex flex-col justify-between relative z-10"
        >
          {/* Top Brand Lockup */}
          <div className="flex items-center justify-between gap-3">
            <BrandLogo variant="full" size="md" showTagline />
            <img
              src={UMB_LOGO_SRC}
              alt="Logo Universitas Mayasari Bakti"
              loading="eager"
              decoding="async"
              className="w-10 h-10 rounded-full object-contain bg-white/85 p-1 ring-1 ring-brand-900/10 shrink-0"
            />
          </div>

          {/* Borderless Campus Building Vector seamlessly integrated into the showcase canvas */}
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.55, delay: 0.08, ease: SMOOTH_EASE }}
            className="my-auto w-full max-w-[650px] mx-auto"
          >
            <CampusBuildingVector
              variant="desktop"
              className="w-full h-auto block select-none"
            />
          </motion.div>

          {/* Editorial Bottom Copy */}
          <div className="max-w-lg space-y-3">
            <h1 className="text-[28px] xl:text-[31px] font-extrabold leading-[1.18] tracking-tight text-slate-900 text-balance">
              Kehadiran, jurnal, dan izin PKL dalam satu tempat
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed max-w-md">
              Sistem presensi barcode unit kerja khusus siswa PKL di lingkungan Kampus Universitas Mayasari Bakti.
            </p>
            <div className="pt-3 border-t border-brand-900/10 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold text-brand-800/85">
              <span>Presensi Barcode Unit</span>
              <span aria-hidden="true" className="text-brand-800">·</span>
              <span>Jurnal Harian Terverifikasi</span>
              <span aria-hidden="true" className="text-brand-800">·</span>
              <span>Persetujuan Pembimbing</span>
            </div>
          </div>
        </motion.div>
      </div>

      {/* Mobile Top Header + Borderless Campus Vector seamlessly fading into the white form */}
      <div className="lg:hidden relative bg-gradient-to-b from-[#e8f5ee] via-[#f4fbf7] to-white pt-5 pb-2 px-5 overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-16 w-64 h-64 rounded-full bg-brand-200/35 blur-3xl"
        />

        <div className="max-w-md mx-auto space-y-2.5 relative z-10">
          <div className="flex items-center justify-between gap-2.5">
            <BrandLogo variant="full" size="sm" showTagline />
            <img
              src={UMB_LOGO_SRC}
              alt="Logo Universitas Mayasari Bakti"
              loading="eager"
              decoding="async"
              className="w-8 h-8 rounded-full object-contain bg-white/85 p-0.5 ring-1 ring-brand-900/10 shrink-0"
            />
          </div>

          <h1 className="text-lg font-extrabold leading-snug tracking-tight text-slate-900 text-balance">
            Kehadiran, jurnal, dan izin PKL dalam satu tempat
          </h1>

          {/* Borderless mobile vector sitting directly over soft mist-to-white gradient */}
          <div className="-mx-1">
            <CampusBuildingVector
              variant="mobile"
              className="w-full max-w-[430px] mx-auto h-auto block select-none"
            />
          </div>
        </div>
      </div>

      {/* Form Panel */}
      <main className="flex-1 lg:w-[51%] xl:w-[50%] flex items-start lg:items-center justify-center px-5 pb-6 pt-1 lg:px-14 lg:py-12 relative z-10 bg-white">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, delay: 0.06, ease: SMOOTH_EASE }}
          className="w-full max-w-[404px] space-y-5 lg:space-y-6"
        >
          <div className="space-y-1.5">
            <h2 className="text-2xl sm:text-[26px] font-extrabold text-slate-900 tracking-tight">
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
                Email Kampus atau NIS
              </label>
              <div className="relative group">
                <User
                  aria-hidden="true"
                  className="w-4 h-4 text-slate-400 group-focus-within:text-brand-600 transition-colors pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2"
                />
                <input
                  id="login-identifier"
                  type="text"
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Masukkan email kampus atau NIS"
                  className="w-full min-h-[48px] pl-10 pr-4 rounded-xl bg-slate-50/75 border border-slate-200/90 hover:border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand-600/10 focus:border-brand-600 transition-colors"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="login-password"
                className="block text-xs font-semibold text-slate-700"
              >
                Kata Sandi
              </label>
              <div className="relative group">
                <Lock
                  aria-hidden="true"
                  className="w-4 h-4 text-slate-400 group-focus-within:text-brand-600 transition-colors pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2"
                />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan kata sandi"
                  className="w-full min-h-[48px] pl-10 pr-12 rounded-xl bg-slate-50/75 border border-slate-200/90 hover:border-slate-300 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand-600/10 focus:border-brand-600 transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={
                    showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'
                  }
                  className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-brand-600 transition-colors"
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
              <label
                htmlFor="login-remember-me"
                className="inline-flex items-center gap-2 min-h-[44px] cursor-pointer select-none"
              >
                <input
                  id="login-remember-me"
                  name="rememberMe"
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
                className="min-h-[44px] px-2 text-xs sm:text-sm font-semibold text-brand-700 hover:text-brand-800 focus-visible:outline-2 focus-visible:outline-brand-600 rounded-lg transition-colors"
              >
                Lupa kata sandi?
              </button>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full min-h-[50px] rounded-xl bg-brand-600 hover:bg-brand-700 active:scale-[0.99] disabled:bg-brand-400 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-md shadow-brand-700/15 hover:shadow-lg hover:shadow-brand-700/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 transition-colors"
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
                      className={`min-h-[48px] px-2 py-2 rounded-xl border text-center flex flex-col items-center justify-center gap-1 transition-colors interactive-press ${
                        selected
                          ? 'bg-brand-50/90 border-brand-500/70 text-brand-900 ring-1 ring-brand-500/20'
                          : 'bg-slate-50/60 border-slate-200/80 hover:border-slate-300 hover:bg-white text-slate-700'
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

          <div className="text-center pt-1 space-y-1">
            <p className="text-xs text-slate-500">
              Universitas Mayasari Bakti · Portal Presensi PKL
            </p>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Butuh bantuan? Hubungi{' '}
              <a
                href="mailto:support@absenkupkl.my.id"
                className="font-semibold text-brand-700 hover:text-brand-800 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-brand-600 rounded"
              >
                support@absenkupkl.my.id
              </a>
            </p>
          </div>
        </motion.div>
      </main>

      {/* Self-Service Password Reset Flow via Admin Approval */}
      <BottomSheet
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        title="Reset Kata Sandi Akun"
        subtitle="Kode verifikasi satu kali dikirim ke email Anda atau melalui persetujuan Admin UPT TIPD"
      >
        <div className="space-y-4">
          {resetStep <= 3 && (
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100">
              {(
                [
                  { step: 1 as const, label: 'Ajukan Reset' },
                  { step: 2 as const, label: 'Verifikasi Kode' },
                  { step: 3 as const, label: 'Kata Sandi Baru' },
                ]
              ).map((item) => {
                const isActive = resetStep === item.step;
                const isCompleted = item.step < resetStep;
                const canJump = item.step < resetStep;
                return (
                  <button
                    key={item.step}
                    type="button"
                    disabled={!canJump}
                    onClick={() => handleResetStepJump(item.step)}
                    aria-pressed={isActive}
                    className={`min-h-[44px] px-1 py-1 rounded-lg text-[11px] sm:text-xs font-bold leading-tight transition-colors disabled:cursor-default ${
                      isActive
                        ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200/80'
                        : isCompleted
                          ? 'text-brand-700 hover:text-brand-900'
                          : 'text-slate-400'
                    }`}
                  >
                    {item.step}. {item.label}
                  </button>
                );
              })}
            </div>
          )}

          {resetError && !(resetStep === 2 && resetOtpStatus === 'error') && (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-800"
            >
              {resetError}
            </div>
          )}

          {resetStep === 1 && (
            <form onSubmit={handleRequestReset} className="space-y-3.5" noValidate>
              <p className="text-xs text-slate-600 leading-relaxed">
                Masukkan email kampus atau NIS yang terdaftar. Kode verifikasi dikirim ke email Anda
                bila layanan email aktif, atau diteruskan ke panel Admin UPT TIPD untuk ditinjau.
              </p>

              <div className="space-y-1">
                <label
                  htmlFor="reset-req-id"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Email Kampus atau NIS
                </label>
                <input
                  id="reset-req-id"
                  type="text"
                  value={resetIdentifier}
                  onChange={(e) => setResetIdentifier(e.target.value)}
                  placeholder="Masukkan email kampus atau NIS"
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
                  <Mail className="w-4 h-4" />
                )}
                <span>Kirim Kode Reset</span>
              </button>
            </form>
          )}

          {resetStep === 2 && (
            <div className="space-y-3.5">
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-900 flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                <p className="leading-relaxed">
                  {resetSuccess ||
                    'Kode verifikasi 6 digit telah dikirim ke email terdaftar atau diteruskan ke Administrator Kampus. Masukkan kode untuk melanjutkan.'}
                </p>
              </div>

              <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2.5">
                <Mail className="w-4 h-4 text-brand-600 shrink-0" aria-hidden="true" />
                <p className="min-w-0 text-xs text-slate-600 leading-relaxed break-all">
                  Kode dikirim ke{' '}
                  <span className="font-semibold text-slate-900">{resetIdentifier.trim()}</span>
                  <span aria-hidden="true" className="text-slate-400">
                    {' '}
                    ·{' '}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setResetStep(1);
                      setResetError('');
                      setResetCode('');
                      setResetToken('');
                      setResetOtpStatus('idle');
                    }}
                    className="min-h-[32px] px-1 font-bold text-brand-700 hover:text-brand-800 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-brand-600 rounded"
                  >
                    Ubah
                  </button>
                </p>
              </div>

              <OtpInput
                length={6}
                numeric={true}
                resendIn={60}
                value={resetCode}
                onChange={(next) => {
                  setResetCode(next);
                  if (next.length > 0) {
                    setResetError('');
                    if (resetOtpStatus === 'error') {
                      setResetOtpStatus('idle');
                    }
                  }
                }}
                onComplete={(value) => void handleVerifyOtp(value)}
                status={resetOtpStatus}
                onResend={handleResendOtp}
                errorMessage={resetError || undefined}
                autoFocus
              />
            </div>
          )}

          {resetStep === 3 && (
            <form onSubmit={handleConfirmReset} className="space-y-3.5" noValidate>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label
                    htmlFor="reset-new-pw"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Kata Sandi Baru
                  </label>
                  <div className="relative">
                    <input
                      id="reset-new-pw"
                      type={showNewResetPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={newResetPassword}
                      onChange={(e) => setNewResetPassword(e.target.value)}
                      placeholder="Min. 8 karakter"
                      className="w-full min-h-[46px] pl-3.5 pr-12 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewResetPassword((value) => !value)}
                      aria-label={
                        showNewResetPassword
                          ? 'Sembunyikan kata sandi baru'
                          : 'Tampilkan kata sandi baru'
                      }
                      className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-brand-600 transition-colors"
                    >
                      {showNewResetPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="reset-conf-pw"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Ulangi Kata Sandi
                  </label>
                  <div className="relative">
                    <input
                      id="reset-conf-pw"
                      type={showConfirmResetPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={confirmResetPassword}
                      onChange={(e) => setConfirmResetPassword(e.target.value)}
                      placeholder="Ulangi kata sandi"
                      className="w-full min-h-[46px] pl-3.5 pr-12 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmResetPassword((value) => !value)}
                      aria-label={
                        showConfirmResetPassword
                          ? 'Sembunyikan konfirmasi kata sandi'
                          : 'Tampilkan konfirmasi kata sandi'
                      }
                      className="absolute right-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-brand-600 transition-colors"
                    >
                      {showConfirmResetPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <div
                className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2.5 space-y-1.5"
                aria-live="polite"
              >
                <p className="text-[11px] font-semibold text-slate-500">Validasi kata sandi</p>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  <li
                    className={`flex items-center gap-1.5 text-[11px] font-semibold ${
                      passwordHasMinLength ? 'text-emerald-700' : 'text-slate-500'
                    }`}
                  >
                    {passwordHasMinLength ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <Circle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>Minimal 8 karakter</span>
                  </li>
                  <li
                    className={`flex items-center gap-1.5 text-[11px] font-semibold ${
                      passwordMatches
                        ? 'text-emerald-700'
                        : passwordHasMismatch
                          ? 'text-rose-600'
                          : 'text-slate-500'
                    }`}
                  >
                    {passwordMatches ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <Circle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>
                      {passwordMatches
                        ? 'Kedua kata sandi cocok'
                        : passwordHasMismatch
                          ? 'Kedua kata sandi belum cocok'
                          : 'Kedua kata sandi harus sama'}
                    </span>
                  </li>
                </ul>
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
                <span>{resetBusy ? 'Menyimpan...' : 'Simpan Kata Sandi Baru'}</span>
              </button>
            </form>
          )}

          {resetStep === 4 && (
            <motion.div
              initial={{ opacity: 0, y: 8, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.28, ease: SMOOTH_EASE }}
              className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-5 py-7 text-center space-y-4"
            >
              <div className="mx-auto w-14 h-14 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-lg shadow-emerald-700/20">
                <CheckCircle2 className="w-7 h-7" aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base font-extrabold text-slate-900">
                  Kata sandi berhasil diperbarui
                </h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Akun{' '}
                  <span className="font-semibold text-slate-800 break-all">
                    {resetIdentifier.trim()}
                  </span>{' '}
                  sudah dapat masuk menggunakan kata sandi baru Anda.
                </p>
              </div>
              <button
                type="button"
                onClick={handleEnterNow}
                className="w-full min-h-[48px] rounded-xl bg-brand-600 hover:bg-brand-700 active:scale-[0.99] text-white text-sm font-bold flex items-center justify-center gap-2 shadow-md shadow-brand-700/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 transition-colors"
              >
                Masuk Sekarang
              </button>
            </motion.div>
          )}

          <p className="text-center text-[11px] leading-relaxed text-slate-500 pt-1">
            Tidak menerima kode? Hubungi{' '}
            <a
              href="mailto:support@absenkupkl.my.id"
              className="font-semibold text-brand-700 hover:text-brand-800 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-brand-600 rounded"
            >
              support@absenkupkl.my.id
            </a>
          </p>
        </div>
      </BottomSheet>
    </div>
  );
}
