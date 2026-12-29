import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import {
  type Ctx,
  type Env,
  type Row,
  Problem,
  choice,
  date,
  found,
  id,
  link,
  money,
  need,
  owner,
  phone,
  photoLink,
  str,
} from './core';
import { hashPassword, limit, login, logout, session } from './security';
import { BillingService } from './BillingService';
import { isBookingOrigin, listRequests, prepareRequests, recordCall, requestVisit } from './appointmentRequests';
const app = new Hono<Env>().basePath('/api');
export default app;
const categories = ['Consultation', 'Diagnostics / Lab', 'Procedures', 'Day-Care / Bed'];
const query = (c: Ctx, sql: string, args: unknown[] = []) => c.env.db.query(sql, args);
const one = async (c: Ctx, sql: string, args: unknown[] = []) => found((await query(c, sql, args))[0]);
let doctorsReady = false;
async function ensureDoctorsSchema(c: Ctx) {
  if (doctorsReady) return;
  for (const col of [
    "slug text DEFAULT ''",
    "experience text DEFAULT ''",
    "languages text DEFAULT 'English'",
    "consultation_fee text DEFAULT '₹500'",
    "bio text DEFAULT ''",
    "focus_areas text DEFAULT ''",
    'is_active boolean NOT NULL DEFAULT true',
  ]) {
    await query(c, `ALTER TABLE doctors ADD COLUMN IF NOT EXISTS ${col}`);
  }
  doctorsReady = true;
}
app.onError((e, c) => {
  if (e instanceof Problem) return c.json({ error: e.message }, e.code);
  const code = (e as Error & { code?: string }).code;
  if (code === '23505') return c.json({ error: 'That entry already exists.' }, 409);
  if (code === '23503' || code?.startsWith('22') || code === '23514')
    return c.json({ error: 'Check amounts, dates and linked records.' }, 400);
  console.error('Request failed', c.req.path, code || e.name);
  return c.json({ error: 'Could not complete the request. Please try again.' }, 500);
});
app.use('*', async (c, next) => {
  c.header('Cache-Control', 'private, no-store');
  c.header('X-Robots-Tag', 'noindex, nofollow');
  c.header('X-Content-Type-Options', 'nosniff');
  await next();
});
app.use(
  '*',
  bodyLimit({ maxSize: 524288, onError: (c) => c.json({ error: 'Request too large.' }, 413) }),
);
const requestPath = '/api/public/appointment-requests';
app.use('/public/*', async (c, next) => {
  if (c.req.path === requestPath) {
    const origin = c.req.header('origin') || '';
    c.header('Vary', 'Origin');
    if (!isBookingOrigin(c, origin)) throw new Problem('Invalid booking origin.', 403);
    c.header('Access-Control-Allow-Origin', origin);
  } else c.header('Access-Control-Allow-Origin', '*');
  c.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  c.header('Access-Control-Allow-Headers', 'Content-Type');
  if (c.req.method === 'OPTIONS') return c.body(null, 204);
  await next();
});
app.use('*', async (c, next) => {
  if (c.req.method !== 'GET') {
    const origin = c.req.header('origin');
    if (
      (c.req.path !== requestPath && ((origin && origin !== new URL(c.req.url).origin) ||
        c.req.header('sec-fetch-site') === 'cross-site')) ||
      c.req.header('content-type')?.split(';')[0] !== 'application/json'
    )
      throw new Problem('Invalid request origin or format.', 403);
    const b = await c.req.json().catch(() => null);
    need(b && typeof b === 'object' && !Array.isArray(b), 'Send a JSON object.');
    c.set('body', b);
  }
  await next();
});
app.post('/auth/login', login);
app.post('/login', login);
app.get('/auth/session', async (c) => c.json(await session(c, true)));
app.post('/auth/logout', logout);
app.post('/logout', logout);
app.get('/public/profile', async (c) => {
  await ensureDoctorsSchema(c);
  const [clinic, doctors] = await Promise.all([
    one(c, 'SELECT *,clinic_today()::text AS today FROM clinic_profile WHERE id=1'),
    query(c, 'SELECT * FROM doctors WHERE is_active = true ORDER BY sort_order,id'),
  ]);
  return c.json({ clinic, doctors });
});
app.get('/public/doctors', async (c) => {
  await ensureDoctorsSchema(c);
  return c.json({
    doctors: await query(c, 'SELECT * FROM doctors WHERE is_active = true ORDER BY sort_order,id'),
  });
});
app.get('/public/rates', async (c) => {
  const lang = choice(c.req.query('lang') || 'en', ['en', 'mr', 'hi']);
  const category = c.req.query('category') || '';
  const search = str(c.req.query('q'), 120, false);
  const rates = await query(
    c,
    `SELECT * FROM services WHERE is_active AND ($1='' OR category=$1)
 AND strpos(lower(concat_ws(' ',name_en,name_mr,name_hi,notes_en,notes_mr,notes_hi)),lower($2))>0 ORDER BY id`,
    [category, search],
  );
  return c.json({
    rates: rates.map((r) => ({ ...r, name: r['name_' + lang], notes: r['notes_' + lang] })),
    ...(await one(c, 'SELECT max(updated_at) AS updated_at FROM services')),
  });
});
async function complaint(c: Ctx, walk = false) {
  if (!walk) await limit(c, 'complaint', 6);
  const b = c.var.body;
  return one(
    c,
    `INSERT INTO complaints(patient_name,phone,category,summary,source) VALUES($1,$2,$3,$4,$5) RETURNING ticket_no`,
    [
      str(b.patient_name),
      phone(b.phone),
      choice(b.category, ['Billing', 'Delay', 'Staff', 'Records', 'Other']),
      str(b.summary, 2000),
      walk ? 'Walk-in' : 'QR',
    ],
  );
}
app.post('/public/complaints', async (c) => c.json(await complaint(c), 201));
app.post('/public/appointment-requests', requestVisit);
app.use('/admin/*', async (c, next) => {
  await session(c);
  if (!/^\/api\/admin\/(patients(\/\d+)?|appointments|appointment-requests|estimates|invoices|complaints)$/.test(c.req.path))
    owner(c);
  await next();
});
app.get('/admin/overview', async (c) =>
  c.json(
    await one(
      c,
      `WITH totals AS (
 SELECT coalesce(sum(total_inr) FILTER(WHERE status='Due'),0) AS dues,
 coalesce(sum(total_inr) FILTER(WHERE payment_mode='Cash' AND status='Paid' AND (paid_at AT TIME ZONE 'Asia/Kolkata')::date=clinic_today()),0) AS cash,
 coalesce(sum(total_inr) FILTER(WHERE payment_mode='UPI' AND status='Paid' AND (paid_at AT TIME ZONE 'Asia/Kolkata')::date=clinic_today()),0) AS upi,
 coalesce(sum(total_inr) FILTER(WHERE payment_mode='Card' AND status='Paid' AND (paid_at AT TIME ZONE 'Asia/Kolkata')::date=clinic_today()),0) AS card FROM invoices)
 SELECT *, (SELECT count(DISTINCT patient_id)::int FROM appointments WHERE visit_date=clinic_today() AND status!='Cancelled') AS patients,
 (SELECT count(*)::int FROM complaints WHERE status!='Resolved') AS complaints FROM totals`,
    ),
  ),
);
app.get('/admin/services', async (c) => c.json(await query(c, 'SELECT * FROM services ORDER BY id')));
async function translateText(text: string, sl: string, tl: string): Promise<string> {
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=${tl}&dt=t&q=${encodeURIComponent(text)}`;
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (res.ok) {
      const data = (await res.json()) as unknown[];
      const segs = Array.isArray(data[0]) ? (data[0] as unknown[][]) : [];
      const out = segs
        .map((s) => (typeof s[0] === 'string' ? s[0] : ''))
        .join('')
        .trim();
      if (out) return out;
    }
  } catch {
    // Fall through to MyMemory
  }
  try {
    const res = await fetch(
      `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${sl}|${tl}`,
    );
    if (!res.ok) return '';
    const data = (await res.json()) as { responseData?: { translatedText?: string } };
    return (data.responseData?.translatedText || '').trim();
  } catch {
    return '';
  }
}
app.post('/admin/translate', async (c) => {
  const b = c.var.body;
  const source = choice(b.source, ['en', 'mr', 'hi']);
  const text = str(b.text, 240, false);
  const out: Record<string, string> = { en: '', mr: '', hi: '', [source]: text };
  if (!text) return c.json(out);
  const targets = (['en', 'mr', 'hi'] as const).filter((l) => l !== source);
  const results = await Promise.all(targets.map((tl) => translateText(text, source, tl)));
  targets.forEach((tl, i) => {
    out[tl] = results[i] || '';
  });
  return c.json(out);
});
app.get('/admin/audit', async (c) =>
  c.json(
    await query(
      c,
      `SELECT l.*,s.name_en,u.name FROM rate_audit_logs l JOIN services s ON l.service_id=s.id
 JOIN users u ON l.changed_by=u.id ORDER BY l.id DESC`,
    ),
  ),
);
app.on(['POST', 'PATCH'], '/admin/services', async (c) => {
  const b = c.var.body,
    edit = c.req.method === 'PATCH';
  const prev = edit ? await one(c, 'SELECT * FROM services WHERE id=$1', [id(b.id)]) : {};
  const r: Row = { is_active: true, ...prev, ...b };
  need(typeof r.is_active === 'boolean');
  const args = [
    choice(r.category, categories),
    str(r.name_en),
    str(r.name_mr),
    str(r.name_hi),
    money(r.rate_inr),
    str(r.notes_en, 240, false),
    str(r.notes_mr, 240, false),
    str(r.notes_hi, 240, false),
    r.is_active,
    c.var.user.id,
  ];
  if (edit) args.push(id(b.id), prev.updated_at);
  const change = edit
    ? `previous AS (SELECT * FROM services WHERE id=$11 AND date_trunc('milliseconds',updated_at)=date_trunc('milliseconds',$12::timestamptz) FOR UPDATE),
 changed AS (UPDATE services s SET category=$1,name_en=$2,name_mr=$3,name_hi=$4,rate_inr=$5,notes_en=$6,notes_mr=$7,notes_hi=$8,is_active=$9,updated_at=now()
 FROM previous p WHERE s.id=p.id RETURNING s.*,p.rate_inr AS old_rate,p.is_active AS was_active)`
    : `changed AS (INSERT INTO services(category,name_en,name_mr,name_hi,rate_inr,notes_en,notes_mr,notes_hi,is_active)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *,NULL::numeric AS old_rate,NULL::boolean AS was_active)`;
  return c.json(
    await one(
      c,
      `WITH ${change}, logged AS (INSERT INTO rate_audit_logs(service_id,changed_by,old_rate,new_rate,was_active,is_active)
 SELECT id,$10,old_rate,rate_inr,was_active,is_active FROM changed RETURNING service_id) SELECT changed.* FROM changed JOIN logged ON changed.id=logged.service_id`,
      args,
    ),
  );
});
app.get('/admin/patients', async (c) => {
  const q = str(c.req.query('q'), 120, false);
  return c.json(
    await query(
      c,
      `SELECT p.id,p.name,p.phone,p.patient_code,p.age,p.sex,
 lastvisit.visit_date::text AS last_visit,lastvisit.doctor_id AS last_doctor_id,d.name AS last_doctor
 FROM patients p LEFT JOIN LATERAL (SELECT a.visit_date,a.doctor_id FROM appointments a
 WHERE a.patient_id=p.id AND a.visit_date<=clinic_today() AND a.status NOT IN ('Booked','Cancelled') ORDER BY a.visit_date DESC,a.id DESC LIMIT 1) lastvisit ON true
 LEFT JOIN doctors d ON d.id=lastvisit.doctor_id
 WHERE strpos(lower(concat_ws(' ',p.name,p.phone,p.patient_code)),lower($1))>0 ORDER BY lastvisit.visit_date DESC NULLS LAST,p.id DESC`,
      [q],
    ),
  );
});
app.get('/admin/patients/:id', async (c) => {
  const params = [id(c.req.param('id'))];
  const [patient, history] = await Promise.all([
    one(c, c.var.user.role === 'owner' ? 'SELECT * FROM patients WHERE id=$1' : 'SELECT id,name,phone,patient_code,age,sex,address,created_at FROM patients WHERE id=$1', params),
    query(
      c,
      `
 SELECT 'Visit' AS type,a.id,d.name AS label,v.created_at,NULL::numeric AS total_inr FROM visits v
 JOIN appointments a ON a.id=v.appointment_id JOIN doctors d ON d.id=a.doctor_id WHERE v.patient_id=$1
 UNION ALL SELECT 'Estimate',id,estimate_no,created_at,total_inr FROM estimates WHERE patient_id=$1
 UNION ALL SELECT 'Invoice',id,invoice_no||' · '||status,created_at,total_inr FROM invoices WHERE patient_id=$1 ORDER BY created_at DESC`,
      params,
    ),
  ]);
  return c.json({ patient, history });
});
app.on(['POST', 'PATCH'], '/admin/patients', async (c) => {
  const b = c.var.body,
    edit = c.req.method === 'PATCH';
  const previous = edit ? await one(c, 'SELECT * FROM patients WHERE id=$1', [id(b.id)]) : {};
  const r = edit ? { ...previous, ...b } : { ...b };
  if (c.var.user.role !== 'owner') r.allergies_notes = edit ? previous.allergies_notes : '';
  const args = [
    str(r.name),
    phone(r.phone),
    id(r.age, 0, 125),
    choice(r.sex, ['Female', 'Male', 'Other', 'Undisclosed']),
    str(r.address, 500, false),
    str(r.allergies_notes, 1500, false),
  ];
  return c.json(
    await one(
      c,
      edit
        ? 'UPDATE patients SET name=$1,phone=$2,age=$3,sex=$4,address=$5,allergies_notes=$6 WHERE id=$7 RETURNING id,name,phone,patient_code,age,sex,address,created_at'
        : 'INSERT INTO patients(name,phone,age,sex,address,allergies_notes) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,name,phone,patient_code,age,sex,address,created_at',
      edit ? [...args, id(b.id)] : args,
    ),
  );
});
app.delete('/admin/doctors', async (c) => {
  await ensureDoctorsSchema(c);
  const doctorId = id(c.var.body.id);
  try {
    return c.json(await one(c, 'DELETE FROM doctors WHERE id=$1 RETURNING id', [doctorId]));
  } catch (e) {
    if ((e as Error & { code?: string }).code === '23503')
      return c.json(
        await one(c, 'UPDATE doctors SET is_active=false WHERE id=$1 RETURNING id', [doctorId]),
      );
    throw e;
  }
});
app.get('/admin/appointment-requests', listRequests);
app.post('/admin/appointment-requests', recordCall);
app.get('/admin/appointments', async (c) => {
  await prepareRequests(c);
  const day = c.req.query('date');
  return c.json(
    await query(
      c,
      `SELECT a.*,a.visit_date::text AS day,p.name,p.phone,p.patient_code,p.age,p.sex,d.name AS doctor,
        to_char(a.visit_time,'HH24:MI') AS scheduled_time,r.mode FROM appointments a
 JOIN patients p ON p.id=a.patient_id JOIN doctors d ON d.id=a.doctor_id
 LEFT JOIN appointment_requests r ON r.appointment_id=a.id
 WHERE visit_date=coalesce($1::date,clinic_today()) ORDER BY a.id`,
      [day ? date(day) : null],
    ),
  );
});
app.post('/admin/appointments', async (c) => {
  const b = c.var.body;
  return c.json(
    await one(c, 'SELECT * FROM new_token($1,$2,coalesce($3::date,clinic_today()))', [
      id(b.patient_id),
      id(b.doctor_id),
      b.visit_date ? date(b.visit_date) : null,
    ]),
    201,
  );
});
app.patch('/admin/appointments', async (c) => {
  const { id: n, status } = c.var.body;
  return c.json(
    await one(
      c,
      `UPDATE appointments SET status=$2 WHERE id=$1 AND (
 (status='Booked' AND $2='Waiting') OR (status='Waiting' AND $2='In Consultation') OR
 (status='In Consultation' AND $2='Completed') OR ($2='Cancelled' AND status NOT IN ('Completed','Cancelled'))) RETURNING *`,
      [id(n), str(status)],
    ),
  );
});
app.get('/admin/visits/:id', async (c) => {
  const args = [id(c.req.param('id'))];
  const appointment = await one(
    c,
    `SELECT a.*,a.visit_date::text AS day,p.name,p.phone,p.patient_code,p.age,p.sex,p.allergies_notes,d.name AS doctor,d.council_reg_no
 FROM appointments a JOIN patients p ON p.id=a.patient_id JOIN doctors d ON d.id=a.doctor_id WHERE a.id=$1`,
    args,
  );
  const [visit] = await query(
    c,
    'SELECT *,follow_up::text AS next_date FROM visits WHERE appointment_id=$1',
    args,
  );
  return c.json({ appointment, visit: visit || null });
});
app.on(['POST', 'PATCH'], '/admin/visits', async (c) => {
  const b = c.var.body;
  need(Array.isArray(b.rx_json) && b.rx_json.length <= 25);
  const meds = b.rx_json.map((m: Row) => ({
    name: str(m?.name),
    dose: str(m.dose),
    frequency: str(m.frequency),
    days: id(m.days, 1, 365),
  }));
  const vitals = Object.fromEntries(
    ['bp', 'pulse', 'temperature', 'spo2', 'weight'].map((k) => [k, str(b.vitals_json?.[k], 32, false)]),
  );
  return c.json(
    await one(
      c,
      `INSERT INTO visits(appointment_id,patient_id,doctor_id,vitals_json,diagnosis,rx_json,follow_up,discharge_summary)
 SELECT id,patient_id,doctor_id,$2::jsonb,$3,$4::jsonb,$5,$6 FROM appointments WHERE id=$1 AND status!='Cancelled'
 ON CONFLICT(appointment_id) DO UPDATE SET vitals_json=excluded.vitals_json,diagnosis=excluded.diagnosis,rx_json=excluded.rx_json,
 follow_up=excluded.follow_up,discharge_summary=excluded.discharge_summary,updated_at=now() RETURNING *`,
      [
        id(b.appointment_id),
        JSON.stringify(vitals),
        str(b.diagnosis, 1500),
        JSON.stringify(meds),
        b.follow_up ? date(b.follow_up) : null,
        str(b.discharge_summary, 4000, false),
      ],
    ),
  );
});
for (const kind of ['invoices', 'estimates'] as const) {
  app.get('/admin/' + kind, async (c) =>
    c.json(
      await query(
        c,
        `SELECT d.*,p.name,p.patient_code,p.phone FROM ${kind} d JOIN patients p ON p.id=d.patient_id ORDER BY d.id DESC`,
      ),
    ),
  );
  app.post('/admin/' + kind, async (c) => c.json(await new BillingService(c).create(kind), 201));
}
app.patch('/admin/invoices', async (c) => c.json(await new BillingService(c).update()));
app.patch('/admin/estimates', async (c) =>
  c.json(
    await one(
      c,
      'UPDATE estimates SET consented_at=now() WHERE id=$1 AND consented_at IS NULL RETURNING *',
      [id(c.var.body.id)],
    ),
  ),
);
app.post('/admin/complaints', async (c) => c.json(await complaint(c, true), 201));
app.get('/admin/complaints', async (c) => {
  const { status, from, to } = c.req.query();
  const rows = await query(
    c,
    `SELECT * FROM complaints WHERE ($1='' OR status=$1)
 AND ($2::date IS NULL OR (created_at AT TIME ZONE 'Asia/Kolkata')::date >= $2)
 AND ($3::date IS NULL OR (created_at AT TIME ZONE 'Asia/Kolkata')::date <= $3) ORDER BY id DESC`,
    [status || '', from ? date(from) : null, to ? date(to) : null],
  );
  if (c.req.query('export') !== 'csv') return c.json(rows);
  const cols = [
    'ticket_no',
    'created_at',
    'source',
    'patient_name',
    'phone',
    'category',
    'summary',
    'status',
    'resolution_note',
    'resolved_at',
  ];
  function csv(x: unknown) {
    const s = x instanceof Date ? x.toISOString() : String(x ?? '');
    return (
      '"' +
      (/^[\s\u0000-\u001f]*[=+@\-＝＋－＠]|^[\r\n\t]/u.test(s) ? "'" : '') +
      s.replaceAll('"', '""') +
      '"'
    );
  }
  c.header('Content-Disposition', 'attachment; filename="complaints.csv"');
  return c.body(
    '\uFEFF' + [cols.join(','), ...rows.map((r) => cols.map((k) => csv(r[k])).join(','))].join('\r\n'),
    200,
    { 'Content-Type': 'text/csv; charset=utf-8' },
  );
});
app.patch('/admin/complaints', async (c) => {
  const b = c.var.body,
    status = choice(b.status, ['Open', 'In Progress', 'Resolved']);
  const note = str(b.resolution_note, 2000, status === 'Resolved');
  return c.json(
    await one(
      c,
      `UPDATE complaints SET status=$2,resolution_note=$3,resolved_at=CASE WHEN $2='Resolved' THEN coalesce(resolved_at,now()) END WHERE id=$1 RETURNING *`,
      [id(b.id), status, note],
    ),
  );
});
app.patch('/admin/profile', async (c) => {
  const b = c.var.body;
  return c.json(
    await one(
      c,
      `UPDATE clinic_profile SET name=$1,category=$2,reg_no=$3,address=$4,phone=$5,whatsapp=$6,cert_url=$7,kyd_qr_url=$8,map_embed_url=$9,
 timings_json=$10::jsonb,updated_at=now() WHERE id=1 RETURNING *`,
      [
        str(b.name),
        str(b.category),
        str(b.reg_no),
        str(b.address, 500),
        phone(b.phone),
        phone(b.whatsapp),
        link(b.cert_url),
        link(b.kyd_qr_url),
        link(b.map_embed_url, true),
        JSON.stringify({ weekdays: str(b.weekdays), weekend: str(b.weekend) }),
      ],
    ),
  );
});
function doctorSlug(raw: unknown, name: string) {
  const base = str(raw, 120, false) || name;
  return base
    .toLowerCase()
    .replace(/^dr\.?\s+/i, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
app.get('/admin/doctors', async (c) => {
  await ensureDoctorsSchema(c);
  return c.json(await query(c, 'SELECT * FROM doctors ORDER BY sort_order,id'));
});
app.on(['POST', 'PATCH'], '/admin/doctors', async (c) => {
  await ensureDoctorsSchema(c);
  const b = c.var.body,
    edit = c.req.method === 'PATCH';
  const name = str(b.name);
  const args = [
    name,
    doctorSlug(b.slug, name),
    str(b.qualification),
    str(b.council_reg_no),
    str(b.specialty),
    str(b.timings),
    photoLink(b.photo_url),
    str(b.experience, 60, false),
    str(b.languages, 160, false) || 'English',
    str(b.consultation_fee, 40, false) || '₹500',
    str(b.bio, 600, false),
    str(b.focus_areas, 400, false),
    b.is_active !== false,
    id(b.sort_order ?? 0, 0),
  ];
  return c.json(
    await one(
      c,
      edit
        ? `UPDATE doctors SET name=$1,slug=$2,qualification=$3,council_reg_no=$4,specialty=$5,timings=$6,photo_url=$7,
 experience=$8,languages=$9,consultation_fee=$10,bio=$11,focus_areas=$12,is_active=$13,sort_order=$14 WHERE id=$15 RETURNING *`
        : `INSERT INTO doctors(name,slug,qualification,council_reg_no,specialty,timings,photo_url,experience,languages,consultation_fee,bio,focus_areas,is_active,sort_order)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
      edit ? [...args, id(b.id)] : args,
    ),
  );
});
app.delete('/admin/doctors', async (c) => {
  await ensureDoctorsSchema(c);
  const doctorId = id(c.var.body.id);
  try {
    return c.json(await one(c, 'DELETE FROM doctors WHERE id=$1 RETURNING id', [doctorId]));
  } catch (e) {
    if ((e as Error & { code?: string }).code === '23503')
      return c.json(
        await one(c, 'UPDATE doctors SET is_active=false WHERE id=$1 RETURNING id', [doctorId]),
      );
    throw e;
  }
});
app.get('/admin/staff', async (c) =>
  c.json(await query(c, 'SELECT id,name,login_id,role,is_active FROM users ORDER BY id')),
);
app.on(['POST', 'PATCH'], '/admin/staff', async (c) => {
  const b = c.var.body,
    edit = c.req.method === 'PATCH';
  need(!edit || id(b.id) !== c.var.user.id, 'Use a second owner account to change this account.');
  const loginId = str(b.login_id, 64).toLowerCase();
  need(/^[a-z0-9._@-]+$/.test(loginId), 'Use letters, numbers, dots, dashes or @ in the login.');
  const hash = edit && !b.password ? null : await hashPassword(b.password, c.env.SESSION_SECRET);
  const args = [
    str(b.name),
    loginId,
    choice(b.role, ['reception', 'owner']),
    hash,
    b.is_active !== false,
  ];
  return c.json(
    await one(
      c,
      edit
        ? `WITH revoked AS (DELETE FROM sessions WHERE user_id=$6)
 UPDATE users SET name=$1,login_id=$2,role=$3,password_hash=coalesce($4,password_hash),is_active=$5 WHERE id=$6 RETURNING id`
        : 'INSERT INTO users(name,login_id,role,password_hash,is_active) VALUES ($1,$2,$3,$4,$5) RETURNING id',
      edit ? [...args, id(b.id)] : args,
    ),
  );
});
app.delete('/admin/doctors', async (c) => {
  await ensureDoctorsSchema(c);
  const doctorId = id(c.var.body.id);
  try {
    return c.json(await one(c, 'DELETE FROM doctors WHERE id=$1 RETURNING id', [doctorId]));
  } catch (e) {
    if ((e as Error & { code?: string }).code === '23503')
      return c.json(
        await one(c, 'UPDATE doctors SET is_active=false WHERE id=$1 RETURNING id', [doctorId]),
      );
    throw e;
  }
});
app.notFound((c) => c.json({ error: 'Route unavailable.' }, 404));
