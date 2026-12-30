import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import app from '../api/app';
import { openLocal } from './database';
import { requestSchema } from '../migrations/003_appointment_requests';

test('Carely requests are separate from booked visits until staff confirm a call', async () => {
  const seed = {
    SESSION_SECRET: randomUUID(), CSRF_SECRET: randomUUID(),
    DEMO_OWNER_LOGIN: 'owner', DEMO_OWNER_PASS: randomUUID(),
    DEMO_RECEPTION_LOGIN: 'reception', DEMO_RECEPTION_PASS: randomUUID(),
  };
  const { db, close } = await openLocal(seed);
  const site = 'https://dev.clinic-8aa.pages.dev';
  const origin = 'https://clinic-management-8sc.pages.dev';
  const inbox = '/admin/appointment-requests';
  const intake = '/public/appointment-requests';
  const path = (endpoint: string, body?: object, headers: Record<string,string> = {}, method = body ? 'POST' : 'GET') =>
    app.request(origin + '/api' + endpoint, {
      method, headers: { Origin: origin, 'Content-Type': 'application/json', ...headers },
      body: body ? JSON.stringify(body) : undefined,
    }, { ...seed, db, local: true });
  async function signIn(login_id: string, password: string) {
    const response = await path('/auth/login', { login_id, password });
    assert.equal(response.status, 200);
    return { Cookie: response.headers.get('set-cookie')!.split(';')[0], 'X-CSRF-Token': (await response.json()).csrf };
  }
  const day = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  const data = { name:'Sample Visitor', phone:'+91 98765 00001', mode:'in-clinic',
    requested_date:day, requested_time:'12:15', doctor_id:1, submission_id:randomUUID() };
  const cross = { Origin:site, 'Sec-Fetch-Site':'cross-site' };
  try {
    await db.query(requestSchema);
    await db.query("INSERT INTO doctors(name,qualification,council_reg_no,specialty,timings) VALUES ('Test Doctor','Test','TEST','Sample','Test')");
    const preflight = await path(intake, undefined, cross, 'OPTIONS');
    assert.equal(preflight.headers.get('access-control-allow-origin'), site);
    assert.equal((await path(intake, data, { Origin:'https://unrelated.invalid' })).status, 403);
    assert.equal((await path(inbox, undefined)).status, 401);
    assert.equal((await path('/admin/appointments', data, cross)).status, 403);
    assert.equal((await path(intake, {...data, requested_date:'2001-01-01'},cross)).status, 400);
    assert.equal((await path(intake, {...data, doctor_id:42},cross)).status, 400);
    for (const entry of [data, data, {...data, submission_id: randomUUID()}]) {
      const accepted = await path(intake, entry, cross);
      assert.equal(accepted.status, 202);
      assert.deepEqual(await accepted.json(), { received:true });
    }
    assert.deepEqual(await db.query('SELECT id FROM patients'), []);
    assert.deepEqual(await db.query('SELECT id FROM appointments'), []);
    const staff = await signIn('reception', seed.DEMO_RECEPTION_PASS);
    const owner = await signIn('owner', seed.DEMO_OWNER_PASS);
    const get = async (suffix = '') => (await path(inbox + suffix + (suffix ? '&' : '?') + 'summary=1', undefined, staff)).json();
    const pending = await get();
    assert.equal(pending.length, 1);
    assert.deepEqual(await get('?count=1'), [{ total: 1 }]);
    const {id} = pending[0];
    const detail = async (key: number) => (await get('?id=' + key))[0];
    assert.equal('matches' in pending[0], false);
    assert.equal('note' in pending[0], false);
    const missed = {id, outcome:'No answer', note:'Call later'};
    assert.equal((await path(inbox, missed, { Cookie: staff.Cookie })).status, 403);
    assert.equal((await path(inbox, missed, { ...staff, ...cross })).status, 403);
    assert.equal((await path(inbox, missed, staff)).status, 200);
    assert.equal((await get())[0].last_call.outcome, missed.outcome);
    assert.equal((await detail(id)).calls[0].note, missed.note);
    const confirm = {id, outcome:'Confirmed', age:'27', sex:'Undisclosed', visit_date:day, visit_time:'14:30'};
    const results = await Promise.all([path(inbox, confirm, staff), path(inbox, confirm, owner)]);
    assert.deepEqual(results.map(r => r.status).sort(), [200,409]);
    assert.equal((await get()).length, 0);
    const [record] = await get('?history=1');
    assert.equal((await detail(record.id)).calls.length, 2);
    assert.equal(record.time, '12:15');
    assert.equal(record.booked_time, '14:30');
    const [token] = await (await path('/admin/appointments?date='+day,undefined,owner)).json();
    assert.equal(token.status, 'Booked');
    assert.equal(token.scheduled_time, '14:30');
    assert.equal(token.token_no, 1);
    assert.equal((await path(intake, {...data, requested_time:'15:00',submission_id:randomUUID()},cross)).status, 202);
    const [next] = await get();
    assert.equal((await detail(next.id)).matches[0].id, token.patient_id);
    assert.equal((await path(inbox,{...confirm,id:next.id,patient_id:999,visit_time:'15:30'},owner)).status,409);
    assert.equal((await path(inbox,{...confirm,id:next.id},owner)).status, 409);
    assert.equal((await db.query('SELECT id FROM patients')).length, 1);
    assert.equal((await path(inbox,{...confirm,id:next.id,patient_id:token.patient_id,visit_time:'15:30'},owner)).status,200);
    assert.equal((await db.query('SELECT id FROM patients')).length, 1);
    assert.equal((await path(intake, data, cross)).status,429);
    await db.query('DELETE FROM requests');
    const retry = { ...data, note:'Ring after lunch', submission_id:randomUUID() };
    assert.equal((await path(intake,retry,cross)).status,202);
    const edits = [
      { ...retry, note:'Ring before lunch' },
      { ...retry, requested_time:'16:00' },
      { ...retry, submission_id:randomUUID(), mode:'telehealth' },
      { ...retry, submission_id:randomUUID(), note:'Ring before lunch' },
    ];
    const responses = await Promise.all(edits.map(update => path(intake,update,cross)));
    assert.deepEqual(responses.map(r => r.status), [409, 409, 409, 409]);
    for (const r of responses) {
      const result = await r.json();
      assert.equal(result.received, undefined);
      assert.ok(!JSON.stringify(result).includes(retry.note));
    }
    assert.equal((await path(intake,retry,cross)).status,202);
    const stored = await get();
    assert.equal(stored.length,1);
    assert.equal((await detail(stored[0].id)).note,retry.note);
    assert.equal(stored[0].mode,retry.mode);
    assert.equal(stored[0].time,retry.requested_time);
    assert.equal((await path(inbox,{id:(await get())[0].id,outcome:'Declined'},staff)).status,200);
    assert.equal((await get()).length,0);
    assert.equal((await db.query('SELECT id FROM appointments')).length,2);
  } finally {
    await close();
  }
});
