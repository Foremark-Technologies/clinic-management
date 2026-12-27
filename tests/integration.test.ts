import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import app from '../api/app';
import { openLocal } from '../scripts/database';

test('Both roles, database invariants and the public API', async (t) => {
  const env = {
    SESSION_SECRET: randomUUID(),
    CSRF_SECRET: randomUUID(),
    DEMO_OWNER_LOGIN: 'owner',
    DEMO_OWNER_PASS: randomUUID(),
    DEMO_RECEPTION_LOGIN: 'reception',
    DEMO_RECEPTION_PASS: randomUUID(),
  };
  const { db, close } = await openLocal(env);
  t.after(close);
  function agent() {
    let cookie = '',
      token = '';
    return async (path: string, body?: unknown, method = body ? 'POST' : 'GET', status = 200) => {
      const response = await app.request(
        'https://local.test/api/' + path,
        {
          method,
          headers: { cookie, 'x-csrf-token': token, 'content-type': 'application/json' },
          body: body ? JSON.stringify(body) : undefined,
        },
        { ...env, local: true, db },
      );
      const raw = await response.text();
      assert.equal(response.status, status, path + ' ' + raw.slice(0, 200));
      if (path.endsWith('csv')) return raw;
      const value = JSON.parse(raw);
      if (value.csrf && response.headers.has('set-cookie')) {
        const header = response.headers.get('set-cookie')!;
        for (const attr of ['HttpOnly', 'Secure', 'SameSite=Lax']) assert.ok(header.includes(attr));
        cookie = header.split(';')[0];
        token = value.csrf;
      }
      return value;
    };
  }
  const owner = agent(),
    desk = agent(),
    pub = agent();
  await pub('admin/patients', undefined, 'GET', 401);
  await owner('auth/login', { login_id: 'owner', password: env.DEMO_OWNER_PASS });
  await desk('login', { login_id: 'reception', password: env.DEMO_RECEPTION_PASS });
  const csrfTest = await app.request(
    'https://local.test/api/login',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ login_id: 'owner', password: env.DEMO_OWNER_PASS }),
    },
    { ...env, local: true, db },
  );
  const badWrite = await app.request(
    'https://local.test/api/admin/services',
    {
      method: 'PATCH',
      headers: {
        cookie: csrfTest.headers.get('set-cookie')!.split(';')[0],
        'content-type': 'application/json',
      },
      body: JSON.stringify({ id: 1, rate_inr: 1 }),
    },
    { ...env, local: true, db },
  );
  assert.equal(badWrite.status, 403);
  assert.equal((await owner('admin/overview')).patients, 4);
  assert.equal((await desk('admin/patients')).length, 6);
  for (const route of ['staff', 'profile', 'services', 'visits', 'audit', 'overview', 'doctors'])
    await desk('admin/' + route, {}, 'PATCH', 403);
  await desk('admin/invoices', { id: 1, status: 'Void', void_reason: 'test' }, 'PATCH', 403);
  const rates = await pub('public/rates?lang=mr');
  assert.equal(rates.rates.length, 15);
  assert.equal(rates.rates[0].name, rates.rates[0].name_mr);
  await owner('admin/services', { id: 1, rate_inr: 475 }, 'PATCH');
  assert.equal(Number((await pub('public/rates')).rates[0].rate_inr), 475);
  assert.equal(Number((await owner('admin/audit'))[0].old_rate), 450);
  assert.equal(
    (await desk('admin/invoices')).find((i: { id: number }) => i.id === 1).items_json[0].rate_inr,
    450,
  );
  const bill = { patient_id: 2, items: [{ service_id: 1, qty: 2 }] };
  for (const type of ['estimates', 'invoices']) {
    await desk(
      'admin/' + type,
      { ...bill, items: [{ service_id: 1, qty: 1, unit_price: 1 }] },
      'POST',
      409,
    );
    const doc = await desk('admin/' + type, { ...bill, total_inr: 1 }, 'POST', 201);
    assert.equal(Number(doc.total_inr), 950);
  }
  await desk('admin/invoices', { ...bill, misc_amount: 10 }, 'POST', 400);
  const paid = await desk('admin/invoices', { id: 5, status: 'Paid', payment_mode: 'UPI' }, 'PATCH');
  assert.equal(paid.status, 'Paid');
  await owner('admin/invoices', { id: 5, status: 'Void' }, 'PATCH', 400);
  await owner('admin/invoices', { id: 5, status: 'Void', void_reason: 'Duplicate' }, 'PATCH');
  await desk('admin/invoices', { id: 5, status: 'Paid', payment_mode: 'Cash' }, 'PATCH', 409);
  const apt = await desk('admin/appointments', { patient_id: 3, doctor_id: 2 }, 'POST', 201);
  assert.equal(apt.token_no, 2);
  await desk('admin/appointments', { id: apt.id, status: 'Completed' }, 'PATCH', 409);
  for (const status of ['Waiting', 'In Consultation', 'Completed'])
    await desk('admin/appointments', { id: apt.id, status }, 'PATCH');
  await owner('admin/visits', {
    appointment_id: apt.id,
    vitals_json: { bp: '120/80' },
    diagnosis: 'Demo',
    rx_json: [],
    discharge_summary: 'Example',
  });
  assert.equal((await owner('admin/visits/' + apt.id)).visit.diagnosis, 'Demo');
  await desk('admin/visits/' + apt.id, undefined, 'GET', 403);
  const ticket = await pub(
    'public/complaints',
    { patient_name: '=1+1', phone: '0000000001', category: 'Other', summary: 'demo' },
    'POST',
    201,
  );
  assert.deepEqual(ticket, { ticket_no: 'CMP-0003' });
  await pub('public/complaints', undefined, 'GET', 404);
  assert.match(await desk('admin/complaints?export=csv'), /"'=1\+1"/);
  await desk('admin/complaints', { id: 3, status: 'Resolved', resolution_note: 'Demo' }, 'PATCH');
  const card = await owner('admin/services', {
    category: 'Procedures',
    name_en: 'Example',
    name_mr: 'नमुना',
    name_hi: 'नमूना',
    rate_inr: 392.25,
  });
  await owner('admin/services', { id: card.id, is_active: false }, 'PATCH');
  assert.equal((await pub('public/rates?q=Example')).rates.length, 0);
  await desk('admin/invoices', { ...bill, items: [{ service_id: card.id, qty: 1 }] }, 'POST', 409);
  assert.equal((await owner('admin/audit')).length, 3);
  const p = await desk('admin/patients', {
    name: 'Test Example',
    phone: '0000000098',
    age: 18,
    sex: 'Other',
  });
  await desk('admin/patients', { id: p.id, age: 20 }, 'PATCH');
  assert.equal((await desk('admin/patients?q=' + p.patient_code))[0].age, 20);
  assert.ok((await desk('admin/patients/3')).history.some((x: { type: string }) => x.type === 'Visit'));
  const slots = await Promise.all(
    [1, 2, 3].map(() =>
      desk(
        'admin/appointments',
        { patient_id: p.id, doctor_id: 1, visit_date: '2030-04-01' },
        'POST',
        201,
      ),
    ),
  );
  assert.deepEqual(slots.map((s) => s.token_no).sort(), [1, 2, 3]);
  const entry = { name: 'Stand-in', login_id: 'standin', password: randomUUID(), role: 'reception' };
  const account = await owner('admin/staff', entry);
  const other = agent();
  await other('login', { login_id: entry.login_id, password: entry.password });
  await owner('admin/staff', { ...entry, id: account.id, password: '', is_active: false }, 'PATCH');
  await other('admin/patients', undefined, 'GET', 401);
  const contact = await pub('public/profile');
  await owner(
    'admin/profile',
    { ...contact.clinic, ...contact.clinic.timings_json, name: 'Fictional test site' },
    'PATCH',
  );
  assert.equal((await pub('public/profile')).clinic.name, 'Fictional test site');
  await owner('admin/doctors', { ...contact.doctors[0], timings: 'Saturday' }, 'PATCH');
  assert.equal((await pub('public/profile')).doctors[0].timings, 'Saturday');
  for (let i = 0; i < 6; i++)
    await pub(
      'public/complaints',
      { patient_name: 'Example', phone: '0000000001', category: 'Staff', summary: 'Demo' },
      'POST',
      i === 5 ? 429 : 201,
    );
  for (let i = 0; i < 9; i++)
    await pub('login', { login_id: 'fake', password: randomUUID() }, 'POST', i === 8 ? 429 : 401);
  await desk('auth/logout', {});
  await desk('admin/patients', undefined, 'GET', 401);
});
