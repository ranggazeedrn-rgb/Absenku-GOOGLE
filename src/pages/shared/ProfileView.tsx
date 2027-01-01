import React, { useState } from 'react';
import {
  Building2,
  GraduationCap,
  Info,
  KeyRound,
  LogOut,
  Mail,
  Phone,
  Shield,
  UserCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.js';
import { StatusBadge } from '../../components/ui/StatusBadge.js';
import { Dialog } from '../../components/ui/Dialog.js';
import { StudentPklCard } from '../../components/ui/StudentPklCard.js';

export function ProfileView() {
  const { currentUser, locations, users, changePassword, logout } = useApp();
  const [oldPass, setOldPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [passError, setPassError] = useState('');
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  if (!currentUser) return null;

  const location = locations.find((l) => l.id === currentUser.locationId);
  const supervisor = users.find((u) => u.id === currentUser.pembimbingId);

  const handlePassSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassError('');
    if (!oldPass || !newPass || !confirmPass) {
      setPassError('Lengkapi seluruh kolom kata sandi.');
      return;
    }
    if (newPass.length < 8) {
      setPassError('Kata sandi baru minimal 8 karakter.');
      return;
    }
    if (newPass !== confirmPass) {
      setPassError('Konfirmasi kata sandi baru tidak cocok.');
      return;
    }
    const res = await changePassword(oldPass, newPass);
    if (!res.ok) {
      setPassError(res.error ?? 'Gagal mengganti kata sandi.');
      return;
    }
    setOldPass('');
    setNewPass('');
    setConfirmPass('');
  };

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <div className="qr-no-print bg-white rounded-2xl shadow-xs border border-slate-200/70 p-5 flex items-center gap-4">
        <div className="w-16 h-16 rounded-2xl absenku-gradient text-white text-xl font-extrabold flex items-center justify-center shrink-0 shadow-sm">
          {currentUser.avatarInitials}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-lg font-bold text-slate-900 truncate">{currentUser.name}</h2>
            <StatusBadge status={currentUser.active ? 'aktif' : 'nonaktif'} size="xs" />
          </div>
          <p className="text-sm text-slate-600 mt-0.5">
            {currentUser.role === 'siswa'
              ? `Siswa PKL · ${currentUser.schoolOrigin ?? 'Sekolah Mitra'} · NIS ${currentUser.nis ?? '-'}`
              : currentUser.role === 'pembimbing'
              ? `${currentUser.jabatan ?? 'Dosen Pembimbing'}${currentUser.programStudi ? ` ${currentUser.programStudi}` : ''} · ${currentUser.fakultas ?? currentUser.jurusan ?? 'Universitas Mayasari Bakti'}`
              : 'Administrator PKL Kampus UMB'}
          </p>
        </div>
      </div>

      {currentUser.role === 'siswa' && <StudentPklCard student={currentUser} />}

      <div className="qr-no-print bg-white rounded-2xl shadow-xs border border-slate-200/70 p-5 space-y-3.5">
        <h3 className="text-sm font-bold text-slate-900">Informasi Diri</h3>
        <div className="divide-y divide-slate-100 text-sm">
          <div className="py-2.5 flex items-center justify-between gap-3">
            <span className="text-slate-500 flex items-center gap-2">
              <Mail className="w-4 h-4" /> Email
            </span>
            <span className="font-medium text-slate-900 truncate">{currentUser.email}</span>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-3">
            <span className="text-slate-500 flex items-center gap-2">
              <Phone className="w-4 h-4" /> No. Telepon
            </span>
            <span className="font-medium text-slate-900 tabular-nums">{currentUser.phone}</span>
          </div>
          {currentUser.role === 'siswa' && (
            <>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-slate-500 flex items-center gap-2">
                  <GraduationCap className="w-4 h-4" /> Asal Sekolah
                </span>
                <span className="font-medium text-slate-900 text-right">
                  {currentUser.schoolOrigin ?? '-'}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-slate-500 flex items-center gap-2">
                  <Building2 className="w-4 h-4" /> Unit Kerja Kampus
                </span>
                <span className="font-medium text-slate-900 text-right">
                  {location?.name ?? 'Belum ditempatkan'}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-slate-500 flex items-center gap-2">
                  <UserCheck className="w-4 h-4" /> Pembimbing Unit
                </span>
                <span className="font-medium text-slate-900 text-right">
                  {supervisor?.name ?? '-'}
                </span>
              </div>
            </>
          )}
          {currentUser.role === 'pembimbing' && (currentUser.fakultas || currentUser.jabatan || currentUser.programStudi) ? (
            <>
              {currentUser.fakultas && (
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <span className="text-slate-500 flex items-center gap-2">
                    <Building2 className="w-4 h-4" /> Fakultas
                  </span>
                  <span className="font-medium text-slate-900 text-right">{currentUser.fakultas}</span>
                </div>
              )}
              {currentUser.jabatan && (
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <span className="text-slate-500 flex items-center gap-2">
                    <Shield className="w-4 h-4" /> Jabatan
                  </span>
                  <span className="font-medium text-slate-900 text-right">{currentUser.jabatan}</span>
                </div>
              )}
              {currentUser.programStudi && (
                <div className="py-2.5 flex items-center justify-between gap-3">
                  <span className="text-slate-500 flex items-center gap-2">
                    <GraduationCap className="w-4 h-4" /> Program Studi
                  </span>
                  <span className="font-medium text-slate-900 text-right">{currentUser.programStudi}</span>
                </div>
              )}
            </>
          ) : (
            currentUser.jurusan && (
              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-slate-500 flex items-center gap-2">
                  <Shield className="w-4 h-4" /> Jurusan / Unit
                </span>
                <span className="font-medium text-slate-900 text-right">{currentUser.jurusan}</span>
              </div>
            )
          )}
        </div>
        {currentUser.role === 'siswa' && currentUser.studentInfo && (
          <div className="rounded-xl bg-slate-50 border border-slate-200/70 p-3.5 space-y-1">
            <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-brand-600" /> Informasi Tentang Siswa
            </span>
            <p className="text-xs text-slate-600 leading-relaxed">{currentUser.studentInfo}</p>
          </div>
        )}
      </div>

      <form
        onSubmit={handlePassSubmit}
        className="qr-no-print bg-white rounded-2xl shadow-xs border border-slate-200/70 p-5 space-y-4"
      >
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-brand-600" />
          <h3 className="text-sm font-bold text-slate-900">Ganti Password</h3>
        </div>

        {passError && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800"
          >
            {passError}
          </div>
        )}

        <div className="space-y-3">
          <div>
            <label htmlFor="old-pass" className="block text-xs font-semibold text-slate-700 mb-1">
              Password Saat Ini
            </label>
            <input
              id="old-pass"
              type="password"
              value={oldPass}
              onChange={(e) => setOldPass(e.target.value)}
              className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="new-pass" className="block text-xs font-semibold text-slate-700 mb-1">
                Password Baru
              </label>
              <input
                id="new-pass"
                type="password"
                value={newPass}
                onChange={(e) => setNewPass(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>
            <div>
              <label
                htmlFor="confirm-pass"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Konfirmasi Password Baru
              </label>
              <input
                id="confirm-pass"
                type="password"
                value={confirmPass}
                onChange={(e) => setConfirmPass(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-600"
              />
            </div>
          </div>
        </div>

        <button
          type="submit"
          className="min-h-[48px] px-5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold transition-colors"
        >
          Simpan Password Baru
        </button>
      </form>

      <button
        type="button"
        onClick={() => setLogoutConfirmOpen(true)}
        className="qr-no-print w-full min-h-[48px] rounded-2xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-sm font-bold flex items-center justify-center gap-2 transition-colors"
      >
        <LogOut className="w-4 h-4" />
        <span>Keluar dari Akun</span>
      </button>

      <Dialog
        open={logoutConfirmOpen}
        onClose={() => setLogoutConfirmOpen(false)}
        onConfirm={logout}
        title="Keluar dari AbsenKu?"
        description="Anda akan kembali ke halaman masuk dan perlu memilih atau memasukkan akun kembali."
        confirmLabel="Ya, Keluar"
        tone="danger"
      />
    </div>
  );
}
