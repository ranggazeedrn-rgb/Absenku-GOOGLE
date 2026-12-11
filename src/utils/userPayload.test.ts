import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RepositoryError,
  extractPgErrorCode,
  mapDatabaseError,
  sanitizeAdminUserPayload,
  toNullableString,
} from './userPayload.js';

test('toNullableString converts empty, whitespace, and non-strings to null', () => {
  assert.equal(toNullableString(''), null);
  assert.equal(toNullableString('   '), null);
  assert.equal(toNullableString(undefined), null);
  assert.equal(toNullableString(null), null);
  assert.equal(toNullableString('  unit-1  '), 'unit-1');
});

test('sanitizeAdminUserPayload converts empty optional & FK fields to null and normalizes email', () => {
  const result = sanitizeAdminUserPayload({
    id: '',
    name: '  Budi Santoso  ',
    email: '  Budi.Santoso@UMB.ac.id  ',
    password: '   ',
    role: 'siswa',
    customRoleId: '',
    nis: ' 2401099 ',
    kelas: '',
    jurusan: '  ',
    schoolOrigin: 'SMK N 1 Tasikmalaya',
    studentInfo: '',
    phone: '',
    cohortId: '',
    pembimbingId: '   ',
    locationId: '',
  });

  assert.equal(result.id, null);
  assert.equal(result.name, 'Budi Santoso');
  assert.equal(result.email, 'budi.santoso@umb.ac.id');
  assert.equal(result.password, null);
  assert.equal(result.customRoleId, null);
  assert.equal(result.nis, '2401099');
  assert.equal(result.kelas, null);
  assert.equal(result.jurusan, null);
  assert.equal(result.studentInfo, null);
  assert.equal(result.phone, '-');
  assert.equal(result.cohortId, null);
  assert.equal(result.pembimbingId, null);
  assert.equal(result.locationId, null);
});

test('sanitizeAdminUserPayload nullifies student-only fields when role is pembimbing or admin', () => {
  const result = sanitizeAdminUserPayload({
    name: 'Dr. Andi Wijaya',
    email: 'andi@absenku.test',
    role: 'pembimbing',
    roleId: 'role-koordinator-unit',
    nis: '123456',
    cohortId: 'coh-1',
    workUnitId: 'unit-1',
    supervisorId: 'pem-1',
    phone: '081234567890',
  });

  assert.equal(result.role, 'pembimbing');
  assert.equal(result.customRoleId, 'role-koordinator-unit');
  assert.equal(result.nis, null);
  assert.equal(result.cohortId, null);
  assert.equal(result.locationId, null);
  assert.equal(result.pembimbingId, null);
  assert.equal(result.password, null);
});

test('sanitizeAdminUserPayload validates email and minimum password length', () => {
  assert.throws(
    () =>
      sanitizeAdminUserPayload({
        name: 'Test User',
        email: 'bukan-email',
        role: 'siswa',
      }),
    (err: unknown) => err instanceof RepositoryError && err.statusCode === 400
  );

  assert.throws(
    () =>
      sanitizeAdminUserPayload({
        name: 'Test User',
        email: 'test@absenku.test',
        role: 'siswa',
        password: '123',
      }),
    (err: unknown) => err instanceof RepositoryError && err.statusCode === 400
  );
});

test('extractPgErrorCode and mapDatabaseError decode Drizzle-wrapped PG errors', () => {
  const wrappedUnique = new Error('Failed query: insert into "users" ...', {
    cause: { code: '23505', constraint: 'users_email_unique' },
  });
  assert.equal(extractPgErrorCode(wrappedUnique).code, '23505');
  const mappedUnique = mapDatabaseError(wrappedUnique);
  assert.equal(mappedUnique.statusCode, 409);
  assert.match(mappedUnique.message, /Email sudah terdaftar/i);

  const wrappedFk = new Error('Failed query', {
    cause: { code: '23503', constraint: 'users_cohort_id_fkey' },
  });
  const mappedFk = mapDatabaseError(wrappedFk);
  assert.equal(mappedFk.statusCode, 400);
  assert.match(mappedFk.message, /Data relasi/i);

  const wrappedNotNull = new Error('Failed query', {
    cause: { code: '23502', column: 'name' },
  });
  const mappedNotNull = mapDatabaseError(wrappedNotNull);
  assert.equal(mappedNotNull.statusCode, 400);
  assert.match(mappedNotNull.message, /Kolom wajib/i);
});
