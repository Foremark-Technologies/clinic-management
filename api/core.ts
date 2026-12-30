import { neon } from '@neondatabase/serverless';
import type { Context } from 'hono';

export type Row = Record<string, any>;
export interface DB {
  query: (sql: string, params?: unknown[]) => Promise<Row[]>;
}
export type Secrets = { SESSION_SECRET: string; CSRF_SECRET: string };
export type Env = {
  Bindings: Secrets & { db: DB; local?: boolean };
  Variables: { user: Row; sid: string; body: Row };
};
export type Ctx = Context<Env>;
export function neonDB(url: string): DB {
  const sql = neon(url);
  return { query: async (text, args = []) => (await sql.query(text, args)) as Row[] };
}
export class Problem extends Error {
  constructor(
    message: string,
    public code: 400 | 401 | 403 | 404 | 409 | 429 = 400,
  ) {
    super(message);
  }
}
export function need(value: unknown, message = 'Check the required fields.'): asserts value {
  if (!value) throw new Problem(message);
}
export function found(row: Row | undefined) {
  if (!row) throw new Problem('Record unavailable. Refresh to see the latest changes.', 409);
  return row;
}
export function str(value: unknown, len = 120, required = true): string {
  if (!required && value == null) return '';
  need(
    typeof value === 'string' &&
      value.trim().length <= len &&
      (!required || value.trim()) &&
      !value.includes('\0'),
    'Enter valid text up to ' + len + ' characters.',
  );
  return value.trim();
}
export function choice(value: unknown, options: readonly string[]) {
  need(typeof value === 'string' && options.includes(value), 'Choose an available option.');
  return value;
}
export function id(n: unknown, min = 1, max = 2147483647) {
  need(
    (typeof n === 'number' || typeof n === 'string') &&
      /^\d+$/.test(String(n)) &&
      Number(n) >= min &&
      Number(n) <= max,
    'Enter a whole number between ' + min + ' and ' + max + '.',
  );
  return Number(n);
}
export function money(n: unknown) {
  need(
    (typeof n === 'number' || typeof n === 'string') && /^\d{1,8}(\.\d{1,2})?$/.test(String(n)),
    'Enter a non-negative amount with up to two decimal places.',
  );
  return Number(n);
}
export function date(s: unknown) {
  need(
    typeof s === 'string' &&
      /^\d{4}-\d\d-\d\d$/.test(s) &&
      Number.isFinite(Date.parse(s)) &&
      new Date(s).toISOString().startsWith(s),
    'Enter a valid date.',
  );
  return s;
}
// A number pasted from the booking form can include the country code and spaces.
export function patientSearch(value: unknown) {
  const term = str(value, 120, false);
  const compact = term.replace(/[ ()-]/g, '');
  return /^(\+91)?\d{10}$/.test(compact) ? compact.slice(-10) : term;
}
export function phone(value: unknown) {
  const p = str(value, 20).replace(/[ ()-]/g, '');
  need(/^(\+91)?\d{10}$/.test(p), 'Use a 10-digit phone number.');
  return p.replace(/^\+91/, '');
}
export function owner(c: Ctx) {
  if (c.var.user.role !== 'owner') throw new Problem('Only the owner can do that.', 403);
}
export function link(value: unknown, frame = false) {
  const s = str(value, 600, false);
  if (!s || (!frame && /^\/images\/[a-z\d._-]+$/i.test(s))) return s;
  need(
    /^https:\/\/[\w.-]+\//.test(s) &&
      (!frame ||
        /^https:\/\/www\.(openstreetmap\.org\/export\/embed\.html|google\.com\/maps\/embed)/.test(s)),
    'Use a valid HTTPS link or supported map embed.',
  );
  return s;
}
export function photoLink(value: unknown) {
  const s = str(value, 250000, false);
  if (!s) return '/images/doctor-default.svg';
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(s)) return s;
  return link(s);
}
