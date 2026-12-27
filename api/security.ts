import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { type Ctx, Problem, need, str } from './core';
const encoder = new TextEncoder();
const bytes = (s: string) => encoder.encode(s);
const hex = (v: ArrayBuffer) =>
  Array.from(new Uint8Array(v), (x) => x.toString(16).padStart(2, '0')).join('');
const unhex = (s: string) => Uint8Array.from(s.match(/../g) ?? [], (x) => parseInt(x, 16));
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)).buffer);
const key = (secret: string) =>
  crypto.subtle.importKey('raw', bytes(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ]);
async function sign(secret: string, value: string) {
  return hex(await crypto.subtle.sign('HMAC', await key(secret), bytes(value)));
}
async function verify(secret: string, value: string, sig: string) {
  return (
    /^[0-9a-f]{64}$/.test(sig) &&
    crypto.subtle.verify('HMAC', await key(secret), unhex(sig), bytes(value))
  );
}
// Per-record salt and an independent secret pepper. Keep SESSION_SECRET stable for password verification.
async function passwordKey(password: string, salt: string) {
  const material = await crypto.subtle.importKey('raw', bytes(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  return hex(
    await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', iterations: 100000, salt: unhex(salt) },
      material,
      256,
    ),
  );
}
export async function hashPassword(password: string, pepper: string) {
  need(
    typeof password === 'string' && password.length >= 12 && password.length <= 128,
    'Use 12–128 characters for the password.',
  );
  const salt = random();
  return salt + '.' + (await sign(pepper, 'password:' + (await passwordKey(password, salt))));
}
const cookie = 'clinic_session';
const safeUser = (u: Record<string, any>) => ({ id: u.id, role: u.role, name: u.name });
export async function limit(c: Ctx, area: string, max: number) {
  const ip = c.env.local ? 'local' : c.req.header('cf-connecting-ip') || 'unknown';
  const bucket = await sign(c.env.CSRF_SECRET, area + '/' + ip);
  const [row] = await c.env.db.query(
    `INSERT INTO requests VALUES($1,now(),1)
 ON CONFLICT (bucket) DO UPDATE SET hits=CASE WHEN requests.since<now()-interval '10 min' THEN 1 ELSE requests.hits+1 END,
 since=CASE WHEN requests.since<now()-interval '10 min' THEN now() ELSE requests.since END RETURNING hits`,
    [bucket],
  );
  if (row.hits > max) throw new Problem('Too many attempts. Try again in ten minutes.', 429);
}
export async function login(c: Ctx) {
  await limit(c, 'login', 12);
  const { login_id, password } = c.var.body;
  const [u] = await c.env.db.query('SELECT * FROM users WHERE login_id=$1 AND is_active', [
    str(login_id, 64).toLowerCase(),
  ]);
  need(typeof password === 'string' && password.length <= 128, 'Enter your password.');
  const [salt, hash] = (u?.password_hash || random() + '.' + random()).split('.');
  const valid = await verify(
    c.env.SESSION_SECRET,
    'password:' + (await passwordKey(password, salt)),
    hash,
  );
  if (!valid || !u) throw new Problem('Login or password incorrect.', 401);
  const sid = random();
  await c.env.db.query(
    `WITH expired AS (DELETE FROM sessions WHERE expires<=now()),
 stale AS (DELETE FROM requests WHERE since<now()-interval '1 day')
 INSERT INTO sessions VALUES ($1,$2,now()+interval '8 hours')`,
    [sid, u.id],
  );
  setCookie(c, cookie, sid + '.' + (await sign(c.env.SESSION_SECRET, sid)), {
    httpOnly: true,
    sameSite: 'Lax',
    secure: true,
    maxAge: 28800,
    path: '/',
  });
  return c.json({ user: safeUser(u), csrf: await sign(c.env.CSRF_SECRET, sid) });
}
export async function session(c: Ctx, optional = false) {
  const [sid, sig] = (getCookie(c, cookie) || '').split('.');
  if (sid && sig && (await verify(c.env.SESSION_SECRET, sid, sig))) {
    const [u] = await c.env.db.query(
      'SELECT u.id,u.name,u.role FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.id=$1 AND s.expires>now() AND u.is_active',
      [sid],
    );
    if (u) {
      if (
        c.req.method !== 'GET' &&
        !(await verify(c.env.CSRF_SECRET, sid, c.req.header('x-csrf-token') || ''))
      )
        throw new Problem('Reload this page to renew your session.', 403);
      c.set('sid', sid);
      c.set('user', u);
      return { user: safeUser(u), csrf: await sign(c.env.CSRF_SECRET, sid) };
    }
  }
  if (!optional) throw new Problem('Sign in to continue.', 401);
  return { user: null };
}
export async function logout(c: Ctx) {
  await session(c);
  await c.env.db.query('DELETE FROM sessions WHERE id=$1', [c.var.sid]);
  deleteCookie(c, cookie, { path: '/', secure: true, sameSite: 'Lax', httpOnly: true });
  return c.json({ ok: true });
}
