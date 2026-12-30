import { type Ctx, type Row, choice, id, patientSearch, str } from './core';

// Fetch one extra row instead of counting or transferring every match on every poll.
function windowFor(c: Ctx) {
  const size = id(c.req.query('limit') ?? 25, 1, 50);
  const page = id(c.req.query('page') ?? 1, 1, 100000);
  return {
    bounds: [size + 1, size * (page - 1)],
    send(rows: Row[]) {
      if (rows.length > size) {
        rows.pop();
        rows[0].more = true;
      }
      return c.json(rows);
    },
  };
}

export async function patients(c: Ctx) {
  const page = windowFor(c);
  const { age, sex, id: patient } = c.req.query();
  const q = c.req.method === 'POST' ? c.var.body.q : c.req.query('q');
  // Find each patient's last visit once, instead of scanning all appointments per patient.
  const rows = await c.env.db.query(
    `SELECT p.id,p.name,p.phone,p.patient_code,p.age,p.sex,
        v.visit_date::text AS last_visit,v.doctor_id AS last_doctor_id,d.name AS last_doctor
     FROM patients p
     LEFT JOIN (
       SELECT DISTINCT ON (patient_id) patient_id,visit_date,doctor_id FROM appointments
       WHERE status NOT IN ('Booked','Cancelled') AND visit_date<=clinic_today()
         AND ($4::int IS NULL OR patient_id=$4)
       ORDER BY patient_id,visit_date DESC,id DESC
     ) v ON v.patient_id=p.id
     LEFT JOIN doctors d ON d.id=v.doctor_id
     WHERE ($4::int IS NULL OR p.id=$4)
       AND ($1='' OR strpos(lower(concat_ws(' ',p.name,p.phone,p.patient_code)),lower($1))>0)
       AND ($2::int IS NULL OR p.age=$2) AND ($3='' OR p.sex=$3)
     ORDER BY v.visit_date DESC NULLS LAST,p.id DESC LIMIT $5 OFFSET $6`,
    [patientSearch(q), age ? id(age,0,125) : null,
      sex ? choice(sex,['Male','Female','Other','Undisclosed']) : '', patient ? id(patient) : null,
      ...page.bounds],
  );
  return page.send(rows);
}

export async function documents(c: Ctx, kind: 'invoices' | 'estimates') {
  const { id: selected, status } = c.req.query();
  const q = c.req.method === 'POST' ? c.var.body.q : c.req.query('q');
  if (selected) {
    return c.json(await c.env.db.query(
      `SELECT d.*,p.name,p.patient_code,p.phone FROM ${kind} d JOIN patients p ON p.id=d.patient_id
       WHERE d.id=$1`, [id(selected)]));
  }
  const page = windowFor(c);
  const invoice = kind === 'invoices';
  const number = invoice ? 'invoice_no' : 'estimate_no';
  const fields = invoice ? 'd.status,d.payment_mode' : 'd.consented_at';
  const columns = c.req.query('page') || c.req.method === 'POST'
    ? `d.id,d.${number},d.created_at,d.total_inr,${fields},p.name,p.patient_code`
    : 'd.*,p.name,p.patient_code,p.phone';
  const filter = invoice && status ? choice(status,['Paid','Due','Void']) : '';
  const rows = await c.env.db.query(
    `SELECT ${columns}
       FROM ${kind} d JOIN patients p ON p.id=d.patient_id
       WHERE ($1='' OR strpos(lower(concat_ws(' ',d.${number},p.name,p.patient_code)),lower($1))>0)
       AND ($2='' OR ${invoice ? 'd.status=$2' : 'true'})
       ORDER BY d.id DESC LIMIT $3 OFFSET $4`,
    [str(q,120,false),filter,...page.bounds],
  );
  return page.send(rows);
}
