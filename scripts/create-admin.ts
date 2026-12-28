import 'dotenv/config';
import crypto from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { createPool, db } from '../src/db/index.js';
import { users } from '../src/db/schema.js';
import { hashPassword } from '../src/lib/security.js';
import { getAllRoles } from '../src/db/repository.js';

function readOption(name: string): string | undefined {
  const args = process.argv.slice(2);
  const flag = `--${name}`;
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === flag) {
      const value = args[i + 1];
      return value && !value.startsWith('--') ? value : undefined;
    }
    if (args[i].startsWith(`${flag}=`)) {
      return args[i].slice(flag.length + 1);
    }
  }
  return undefined;
}

function makeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AD';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function printUsage(): void {
  console.log(`Pemakaian:
  ADMIN_EMAIL=admin@domain.ac.id ADMIN_PASSWORD="kata-sandi-kuat" ADMIN_NAME="Admin Kampus" \\
    npx tsx scripts/create-admin.ts

  atau via argumen:
  npx tsx scripts/create-admin.ts --email admin@domain.ac.id --password "kata-sandi-kuat" [--name "Admin Kampus"]

Kata sandi minimal 12 karakter. Gunakan variabel lingkungan agar kata sandi tidak tersimpan di riwayat shell.`);
}

async function main(): Promise<void> {
  if (process.argv.includes('--help') || process.argv.includes('-h')) {
    printUsage();
    return;
  }

  const email = (readOption('email') ?? process.env['ADMIN_EMAIL'] ?? '').trim().toLowerCase();
  const password = readOption('password') ?? process.env['ADMIN_PASSWORD'] ?? '';
  const nameOption = readOption('name') ?? process.env['ADMIN_NAME'];

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Email admin tidak valid. Isi --email atau ADMIN_EMAIL.');
  }
  if (password.length < 12) {
    throw new Error('Kata sandi admin minimal 12 karakter. Isi --password atau ADMIN_PASSWORD.');
  }
  const name = (nameOption ?? '').trim() || 'Administrator Kampus';

  await getAllRoles();

  const existingRows = await db
    .select()
    .from(users)
    .where(sql`lower(${users.email}) = ${email}`)
    .limit(1);
  const existing = existingRows[0];

  if (existing) {
    const nextName = nameOption?.trim() || existing.name;
    await db
      .update(users)
      .set({
        name: nextName,
        passwordHash: hashPassword(password),
        role: 'admin',
        customRoleId: 'role-admin',
        permissionOverrides: null,
        active: true,
        avatarInitials: makeInitials(nextName),
        tokenVersion: sql`${users.tokenVersion} + 1`,
      })
      .where(eq(users.id, existing.id));
    console.log(`Akun admin berhasil direset: ${email} (id: ${existing.id}). Sesi lama telah dicabut.`);
    return;
  }

  const id = `usr-admin-${crypto.randomUUID().slice(0, 8)}`;
  await db.insert(users).values({
    id,
    name,
    email,
    passwordHash: hashPassword(password),
    role: 'admin',
    customRoleId: 'role-admin',
    permissionOverrides: null,
    phone: '-',
    active: true,
    avatarInitials: makeInitials(name),
  });
  console.log(`Akun admin berhasil dibuat: ${email} (id: ${id}).`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      await createPool().end();
    } catch {
      // Abaikan jika pool belum sempat dibuat (mis. argumen tidak valid).
    }
  });
