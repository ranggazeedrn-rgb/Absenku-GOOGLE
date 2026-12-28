import test from 'node:test';
import assert from 'node:assert/strict';
import { locationToRouteId, pathToRouteId, routeIdToPath } from './routing.js';

test('routeIdToPath returns hash routes and pathToRouteId is bidirectional', () => {
  const routes = [
    'siswa-beranda',
    'siswa-absen',
    'siswa-jurnal',
    'siswa-riwayat',
    'siswa-izin',
    'siswa-profil',
    'pembimbing-beranda',
    'pembimbing-verifikasi',
    'admin-dasbor',
    'admin-pengguna',
    'admin-peran',
  ];
  for (const r of routes) {
    const path = routeIdToPath(r);
    assert.ok(path.startsWith('#/'));
    assert.equal(pathToRouteId(path), r);
    assert.equal(pathToRouteId(`${path}/`), r);
  }
});

test('short student hashes match explicit route contract', () => {
  assert.equal(routeIdToPath('siswa-beranda'), '#/beranda');
  assert.equal(routeIdToPath('siswa-absen'), '#/absen');
  assert.equal(routeIdToPath('siswa-jurnal'), '#/jurnal');
  assert.equal(routeIdToPath('siswa-izin'), '#/izin');
  assert.equal(routeIdToPath('siswa-riwayat'), '#/riwayat');
  assert.equal(routeIdToPath('siswa-profil'), '#/profil');
  assert.equal(routeIdToPath('login'), '#/login');
  assert.equal(routeIdToPath('pembimbing-rekap'), '#/pembimbing/rekap');
  assert.equal(routeIdToPath('admin-laporan'), '#/admin/laporan');
});

test('pathToRouteId accepts legacy paths, absolute URLs, queries and trailing slashes', () => {
  assert.equal(pathToRouteId('/siswa/beranda'), 'siswa-beranda');
  assert.equal(pathToRouteId('/siswa/absen'), 'siswa-absen');
  assert.equal(pathToRouteId('/admin/dasbor/'), 'admin-dasbor');
  assert.equal(pathToRouteId('https://absenku.example/#/admin/lokasi'), 'admin-lokasi');
  assert.equal(pathToRouteId('https://absenku.example/admin/pengguna'), 'admin-pengguna');
  assert.equal(pathToRouteId('#/pembimbing/rekap?tab=1'), 'pembimbing-rekap');
  assert.equal(pathToRouteId('#/absen/'), 'siswa-absen');
  assert.equal(pathToRouteId('#/login'), 'login');
  assert.equal(locationToRouteId('', '/siswa/jurnal'), 'siswa-jurnal');
  assert.equal(locationToRouteId('#/admin/audit', '/'), 'admin-audit');
});

test('pathToRouteId returns null for unknown or root paths', () => {
  assert.equal(pathToRouteId('/tidak-ada'), null);
  assert.equal(pathToRouteId('#/tidak-ada'), null);
  assert.equal(pathToRouteId('/'), null);
  assert.equal(pathToRouteId('#/'), null);
  assert.equal(pathToRouteId(''), null);
});
