import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToRouteId, routeIdToPath } from './routing.js';

test('routeIdToPath and pathToRouteId are bidirectional', () => {
  const routes = [
    'siswa-beranda',
    'siswa-jurnal',
    'siswa-riwayat',
    'pembimbing-verifikasi',
    'admin-dasbor',
    'admin-pengguna',
    'admin-peran',
  ];
  for (const r of routes) {
    const path = routeIdToPath(r);
    assert.ok(path.startsWith('/'));
    assert.equal(pathToRouteId(path), r);
    assert.equal(pathToRouteId(`${path}/`), r);
  }
});

test('pathToRouteId returns null for unknown paths', () => {
  assert.equal(pathToRouteId('/tidak-ada'), null);
  assert.equal(pathToRouteId('/'), null);
});
