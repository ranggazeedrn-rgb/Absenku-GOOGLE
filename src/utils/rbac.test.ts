import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_ROLES,
  getEffectiveRoleName,
  hasPermission,
  resolveEffectivePermissions,
} from './rbac.js';
import type { CustomRole, User } from '../types/absenku.js';

const sampleStudent: User = {
  id: 'sis-1',
  name: 'Rizky Pratama',
  email: 'siswa1@absenku.test',
  role: 'siswa',
  phone: '08520001',
  active: true,
  avatarInitials: 'RP',
};

const sampleSupervisor: User = {
  id: 'pem-2',
  name: 'Siti Rahmawati',
  email: 'pembimbing2@absenku.test',
  role: 'pembimbing',
  phone: '08120002',
  active: true,
  avatarInitials: 'SR',
};

const primaryAdmin: User = {
  id: 'adm-1',
  name: 'Hendra Wijaya',
  email: 'admin@absenku.test',
  role: 'admin',
  phone: '08110001',
  active: true,
  avatarInitials: 'HW',
};

test('default system roles resolve baseline permissions accurately', () => {
  assert.equal(hasPermission(sampleStudent, INITIAL_ROLES, 'siswa-absen'), true);
  assert.equal(hasPermission(sampleStudent, INITIAL_ROLES, 'admin-peran'), false);
  assert.equal(hasPermission(sampleSupervisor, INITIAL_ROLES, 'pembimbing-verifikasi'), true);
  assert.equal(hasPermission(sampleSupervisor, INITIAL_ROLES, 'admin-pengguna'), false);
  assert.equal(hasPermission(primaryAdmin, INITIAL_ROLES, 'admin-peran'), true);
});

test('custom role assignment grants tailored menu set', () => {
  const customRoles: CustomRole[] = [
    ...INITIAL_ROLES,
    {
      id: 'role-staff-baak',
      name: 'Staff Akademik BAAK',
      description: 'Hanya memantau siswa dan rekap tanpa verifikasi.',
      baseRole: 'pembimbing',
      permissions: ['pembimbing-beranda', 'pembimbing-siswa', 'pembimbing-rekap', 'pembimbing-profil'],
      isSystem: false,
      active: true,
    },
  ];
  const assignedUser: User = {
    ...sampleSupervisor,
    customRoleId: 'role-staff-baak',
  };

  assert.equal(getEffectiveRoleName(assignedUser, customRoles), 'Staff Akademik BAAK');
  assert.equal(hasPermission(assignedUser, customRoles, 'pembimbing-siswa'), true);
  assert.equal(hasPermission(assignedUser, customRoles, 'pembimbing-verifikasi'), false);
});

test('per-user grant and revoke overrides apply cleanly on top of role permissions', () => {
  const customizedSupervisor: User = {
    ...sampleSupervisor,
    permissionOverrides: {
      grant: ['admin-laporan'],
      revoke: ['pembimbing-rekap'],
    },
  };

  const perms = resolveEffectivePermissions(customizedSupervisor, INITIAL_ROLES);
  assert.equal(perms.has('admin-laporan'), true);
  assert.equal(perms.has('pembimbing-rekap'), false);
  assert.equal(perms.has('pembimbing-verifikasi'), true);
});

test('primary admin retains role management access even if revoked', () => {
  const lockedAdmin: User = {
    ...primaryAdmin,
    permissionOverrides: {
      grant: [],
      revoke: ['admin-peran', 'action.manage_roles'],
    },
  };

  assert.equal(hasPermission(lockedAdmin, INITIAL_ROLES, 'admin-peran'), true);
  assert.equal(hasPermission(lockedAdmin, INITIAL_ROLES, 'action.manage_roles'), true);
});
