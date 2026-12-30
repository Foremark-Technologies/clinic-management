import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import app from '../api/app';
import type { Row } from '../api/core';
import { openLocal } from './database';

test('large clinic lists stay bounded and reception can find older records', async () => {
  const seed = {
    SESSION_SECRET: randomUUID(), CSRF_SECRET: randomUUID(),
    DEMO_OWNER_LOGIN: 'owner', DEMO_OWNER_PASS: randomUUID(),
    DEMO_RECEPTION_LOGIN: 'reception', DEMO_RECEPTION_PASS: randomUUID(),
  };
  const { db, close } = await openLocal(seed);
  const local = { ...seed, db, local: true };
  try {
    await db.query("INSERT INTO doctors(name,qualification,council_reg_no,specialty,timings) VALUES ('Dr Example','MBBS','TEST','Test','Morning')");
    await db.query(`INSERT INTO patients(patient_code,name,phone,age,sex)
      SELECT 'TEST-'||i,'Sample '||i,(8000000000+i)::text,25,'Undisclosed' FROM generate_series(1,2000) i`);
    await db.query(`INSERT INTO appointments(patient_id,doctor_id,token_no,visit_date,status)
      SELECT i,1,i,clinic_today()-(i%90),'Completed' FROM generate_series(1,2000) i`);
    await db.query(`INSERT INTO invoices(invoice_no,patient_id,status,items_json,total_inr)
      SELECT 'BILL-'||i,(i%2000)+1,'Due','[{"name":"Example","rate_inr":50,"qty":1}]',50 FROM generate_series(1,5000) i`);
    await db.query(`INSERT INTO estimates(estimate_no,patient_id,items_json,total_inr)
      SELECT 'EST-'||i,i,'[{"name":"Example","rate_inr":50,"qty":1}]',50 FROM generate_series(1,60) i`);
    await db.query(`INSERT INTO appointment_requests(submission_id,name,phone,doctor_id,requested_date,requested_time,mode,status)
      SELECT md5(i::text)::uuid,'Example '||i,(8000000000+i)::text,1,clinic_today()+(i%90),'10:20','in-clinic',
        CASE WHEN i%5=0 THEN 'Pending' ELSE 'Declined' END FROM generate_series(1,25000) i`);
    await db.query(`INSERT INTO appointment_calls(request_id,staff_id,outcome,note)
      SELECT i,1,'No answer',repeat('test ',45) FROM generate_series(1,25000) i`);
    const login = await app.request('/api/auth/login', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({login_id:'reception', password:seed.DEMO_RECEPTION_PASS}),
    }, local);
    assert.equal(login.status,200);
    const Cookie = login.headers.get('set-cookie')!.split(';')[0];
    const headers = { Cookie, 'X-CSRF-Token':(await login.json()).csrf, 'Content-Type':'application/json' };
    const request = (path:string, q?:string) => app.request('/api/admin/'+path, {
      headers, method:q ? 'POST' : 'GET', body:q ? JSON.stringify({q}) : undefined,
    }, local);
    async function list(path:string, q?:string): Promise<Row[]> {
      const response = await request(path,q);
      assert.equal(response.status,200,path);
      const body = await response.text();
      assert.ok(Buffer.byteLength(body) < 12000, path + ' returned an oversized page');
      return JSON.parse(body);
    }
    for (const kind of ['patients','invoices','estimates']) {
      const first = await list(kind+'?page=1');
      const second = await list(kind+'?page=2');
      assert.equal(first.length,25);
      assert.equal(first[0].more,true);
      assert.equal(new Set([...first,...second].map(r => r.id)).size,50);
      assert.ok(first.every(r => !('items_json' in r) && !('allergies_notes' in r)));
      assert.equal((await request(kind+'?limit=500')).status,400);
      assert.equal((await request(kind+'?page=0')).status,400);
    }
    assert.equal((await list('estimates?page=3'))[0].more,undefined);
    assert.equal((await list('patients?id=1'))[0].last_doctor,'Dr Example');
    assert.equal((await list('patients/search?age=25&sex=Undisclosed','+91 80000 00001'))[0].id,1);
    assert.deepEqual(await list('patients/search?age=26','8000000001'),[]);
    assert.equal((await list('patients/search?limit=8','sample')).length,8);
    assert.deepEqual(await list('invoices/search?status=Paid','BILL-1'),[]);
    for (const [kind,code] of [['invoices','bill-1'],['estimates','est-1']]) {
      const matches = await list(kind+'/search',code);
      assert.ok(matches.length && matches.every(r => !('items_json' in r)));
      assert.equal((await list(kind+'?id=1'))[0].items_json[0].name,'Example');
    }
    for (const history of [0,1]) {
      const suffix = '?summary=1&history='+history;
      const queue = await list('appointment-requests'+suffix);
      assert.equal(queue.length,20);
      assert.equal(queue[0].total,history ? 20000 : 5000);
      assert.equal(queue[0].last_call.outcome,'No answer');
      assert.ok(queue.every(r => !('calls' in r) && !('matches' in r) && !('note' in r)));
      const results = await list('appointment-requests/search'+suffix,history ? 'example 24999' : '+91 80000 25000');
      assert.equal(results.length,1);
      assert.equal(results[0].id,history ? 24999 : 25000);
      const [detail] = await list('appointment-requests?id='+results[0].id);
      assert.equal(detail.calls[0].note, 'test '.repeat(45));
    }
  } finally {
    await close();
  }
});
