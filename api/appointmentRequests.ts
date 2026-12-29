import { choice, date, id, need, phone, Problem, str, type Ctx } from './core';
import { limit } from './security';
import { requestSchema } from '../migrations/003_appointment_requests';

const carely = new Set(['https://clinic-8aa.pages.dev', 'https://dev.clinic-8aa.pages.dev']);
export function isBookingOrigin(c: Ctx, origin: string) {
  return carely.has(origin) || (c.env.local && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin));
}

// The Pages Function serves one clinic. Do not run schema checks on each poll.
let ready: Promise<unknown> | undefined;
export function prepareRequests(c: Ctx) {
  if (c.env.local) return; // openLocal applies the same migration to new and existing stores.
  return ready ??= c.env.db.query(requestSchema).catch((error) => {
    ready = undefined;
    throw error;
  });
}

function future(day: unknown, time: unknown) {
  const d = date(day);
  need(typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time), 'Choose a valid time.');
  const instant = Date.parse(d + 'T' + time + ':00+05:30');
  need(instant > Date.now(), 'Choose a future date and time in India.');
  return [d, time];
}

export async function requestVisit(c: Ctx) {
  await limit(c, 'appointment-request', 6);
  const b = c.var.body;
  const [day, time] = future(b.requested_date, b.requested_time);
  need(typeof b.submission_id === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(b.submission_id));
  const args = [b.submission_id, str(b.name), phone(b.phone), id(b.doctor_id), day, time,
    choice(b.mode, ['in-clinic', 'telehealth']), str(b.note, 300, false)];
  await prepareRequests(c);
  // Identical retries get the same generic response. No patient search or booking lookup is public.
  const [doctor] = await c.env.db.query(
    `WITH available AS (SELECT id FROM doctors WHERE id=$4 AND is_active),
      added AS (INSERT INTO appointment_requests
        (submission_id,name,phone,doctor_id,requested_date,requested_time,mode,note)
        SELECT $1,$2,$3,id,$5,$6,$7,$8 FROM available ON CONFLICT DO NOTHING)
      SELECT id FROM available`, args);
  need(doctor, 'That doctor is unavailable. Refresh and choose a doctor.');
  return c.json({ received: true }, 202);
}

export async function listRequests(c: Ctx) {
  const history = c.req.query('history') === '1';
  const page = id(c.req.query('page') || 1, 1, 100000);
  await prepareRequests(c);
  if (c.req.query('count') === '1') {
    return c.json(await c.env.db.query(
      "SELECT count(*)::int AS total FROM appointment_requests WHERE status='Pending'",
    ));
  }
  const rows = await c.env.db.query(
    `SELECT r.id, r.name, r.phone, r.mode, r.note, r.created_at, r.status, r.doctor_id,
       r.requested_date::text AS day, to_char(r.requested_time, 'HH24:MI') AS time,
       d.name AS doctor, a.token_no, a.visit_date::text AS booked_day,
       to_char(a.visit_time, 'HH24:MI') AS booked_time, a.status AS token_status,
       count(*) OVER ()::int AS total,
       COALESCE((SELECT json_agg(json_build_object('outcome',l.outcome,'note',l.note,
          'staff',u.name,'at',l.called_at) ORDER BY l.id DESC)
          FROM appointment_calls l JOIN users u ON u.id=l.staff_id WHERE l.request_id=r.id),'[]') AS calls,
       CASE WHEN r.status='Pending' THEN COALESCE((SELECT json_agg(json_build_object(
          'id',p.id,'code',p.patient_code,'name',p.name,'age',p.age))
          FROM patients p WHERE p.phone=r.phone),'[]') END AS matches
     FROM appointment_requests r JOIN doctors d ON d.id=r.doctor_id
     LEFT JOIN appointments a ON a.id=r.appointment_id
     WHERE (r.status <> 'Pending')=$1
     ORDER BY CASE WHEN $1 THEN r.id END DESC, r.requested_date, r.requested_time, r.id
     LIMIT 20 OFFSET $2`, [history, (page - 1) * 20]);
  return c.json(rows);
}

export async function recordCall(c: Ctx) {
  const b = c.var.body;
  const outcome = choice(b.outcome, ['Confirmed', 'No answer', 'Declined']);
  const confirm = outcome === 'Confirmed';
  const args: unknown[] = [id(b.id), c.var.user.id, outcome, str(b.note, 500, false)];
  if (confirm) {
    const [day, time] = future(b.visit_date, b.visit_time);
    const existing = b.patient_id ? id(b.patient_id) : null;
    args.push(day, time, existing, existing ? null : id(b.age, 0, 125),
      existing ? null : choice(b.sex, ['Female', 'Male', 'Other', 'Undisclosed']));
  }
  await prepareRequests(c);
  // Lock the pending request, register or match the patient, allocate the token and
  // log the call in one statement. A slot conflict rolls every write back.
  const booking = confirm ? `, eligible AS (
      SELECT r.* FROM pending r JOIN doctors d ON d.id=r.doctor_id AND d.is_active
      WHERE $7::int IS NULL OR EXISTS (SELECT 1 FROM patients WHERE id=$7 AND phone=r.phone)
    ), registered AS (
      INSERT INTO patients(name,phone,age,sex,address,allergies_notes)
        SELECT name,phone,$8,$9,'','' FROM eligible WHERE $7::int IS NULL RETURNING id
    ), booked AS (
      INSERT INTO appointments(patient_id,doctor_id,token_no,visit_date,visit_time,status)
      SELECT coalesce($7,(SELECT id FROM registered)),doctor_id,
        allocate('queue/'||to_char($5::date,'YYYYMMDD')||'/'||doctor_id),$5,$6,'Booked'
      FROM eligible RETURNING id,token_no
    )` : '';
  try {
    const [call] = await c.env.db.query(
      `WITH pending AS (
         SELECT * FROM appointment_requests WHERE id=$1 AND status='Pending' FOR UPDATE
       )${booking}, updated AS (
         UPDATE appointment_requests r
         SET status=CASE WHEN $3='No answer' THEN 'Pending' ELSE $3 END
           ${confirm ? ', appointment_id=booked.id' : ''}
         FROM pending p ${confirm ? 'CROSS JOIN booked' : ''} WHERE r.id=p.id RETURNING r.id
       )
       INSERT INTO appointment_calls(request_id,staff_id,outcome,note)
       SELECT id,$2,$3,$4 FROM updated RETURNING outcome
       ${confirm ? ', (SELECT token_no FROM booked) AS token_no' : ''}`, args);
    if (!call) throw new Problem('Request changed or no longer available. Refresh and check the patient and doctor.', 409);
    return c.json(call);
  } catch (error) {
    if ((error as { code?: string }).code === '23505')
      throw new Problem('This doctor already has a booking at that time. Agree another time with the patient.', 409);
    throw error;
  }
}
