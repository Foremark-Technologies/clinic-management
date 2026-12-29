import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { hashPassword } from '../api/security';
import { requestSchema } from '../migrations/003_appointment_requests';
import type { DB, Secrets } from '../api/core';

export const files = ['migrations/001_clinic.sql', 'scripts/clinic-bootstrap.sql'];
export type Seed = Secrets &
  Record<
    'DEMO_OWNER_LOGIN' | 'DEMO_OWNER_PASS' | 'DEMO_RECEPTION_LOGIN' | 'DEMO_RECEPTION_PASS',
    string
  >;
export async function insertLogins(db: DB, s: Seed) {
  for (const role of ['owner', 'reception'] as const) {
    const [login, pass] =
      role === 'owner'
        ? [s.DEMO_OWNER_LOGIN, s.DEMO_OWNER_PASS]
        : [s.DEMO_RECEPTION_LOGIN, s.DEMO_RECEPTION_PASS];
    if (!login || !pass || s.SESSION_SECRET.length < 32)
      throw Error('Supply both demo logins, passwords and strong secrets.');
    const hash = await hashPassword(pass, s.SESSION_SECRET);
    await db.query('INSERT INTO users(name,login_id,password_hash,role) VALUES($1,$2,$3,$4)', [
      role === 'owner' ? 'Clinic owner' : 'Front desk',
      login.trim().toLowerCase(),
      hash,
      role,
    ]);
  }
}
export function config(): Seed {
  const path = '.local/demo.json';
  if (!existsSync(path)) {
    mkdirSync('.local', { recursive: true });
    const secret = (size = 32) => randomBytes(size).toString('base64url');
    const s: Seed = {
      SESSION_SECRET: secret(),
      CSRF_SECRET: secret(),
      DEMO_OWNER_LOGIN: 'owner',
      DEMO_OWNER_PASS: secret(12),
      DEMO_RECEPTION_LOGIN: 'reception',
      DEMO_RECEPTION_PASS: secret(12),
    };
    writeFileSync(path, JSON.stringify(s, null, 2), { mode: 0o600, flag: 'wx' });
  }
  return JSON.parse(readFileSync(path, 'utf8'));
}
export async function openLocal(s: Seed, path?: string) {
  const pg = await PGlite.create(path);
  const db: DB = {
    query: async (sql, args) => (await pg.query(sql, args)).rows as Record<string, unknown>[],
  };
  const [check] = await db.query("SELECT to_regclass('public.clinic_profile') AS ready");
  if (!check.ready) {
    await pg.transaction(async (tx) => {
      for (const file of files) await tx.exec(readFileSync(file, 'utf8'));
      await insertLogins(
        { query: async (sql, args) => (await tx.query(sql, args)).rows as Record<string, unknown>[] },
        s,
      );
    });
  } else {
    await pg.exec(readFileSync('migrations/002_doctors_public_fields.sql', 'utf8'));
  }
  await pg.exec(requestSchema);
  return { db, close: () => pg.close() };
}
