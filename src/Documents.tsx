import { useState } from 'react';
import { navigate } from './navigation';
import { Download, Plus, Trash2 } from 'lucide-react';
import { downloadBillPdf } from './billPdf';
import {
  api,
  cash,
  DocumentHead,
  Field,
  Form,
  Grid,
  Modal,
  PageNav,
  PatientSelect,
  Print,
  Status,
  Table,
  useClinic,
  useLoad,
  when,
  type R,
} from './ui';
const modes = ['UPI', 'Cash', 'Card'];
export function Documents({ billing }: { billing: boolean }) {
  const { owner, clinic } = useClinic();
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState('');
  const params = new URLSearchParams(location.search);
  const path = 'admin/' + (billing ? 'invoices' : 'estimates');
  const [page, setPage] = useState(1);
  const [adding, set] = useState(params.has('patient'));
  const [filter, pick] = useState(params.get('status') || ''),
    [q, search] = useState(''),
    [action, show] = useState('');
  const label = billing ? 'bill' : 'estimate';
  const selected = params.get('id');
  const term = selected ? '' : q.trim();
  const query = new URLSearchParams(selected ? { id: selected } :
    { status: filter, page: String(page) });
  const { data: list = [], loading, reload } = useLoad<R[]>(
    path + (term ? '/search?' : '?') + query, true, term ? 250 : 0, term);
  const row = selected ? list[0] : undefined;
  if (selected && !row) return loading || <p>Record unavailable. <a href={location.pathname}>Back to list</a></p>;
  if (row)
    return (
      <>
        <div className="bar no-print">
          <a href={location.pathname}>‹ All {label}s</a>
          <div className="tools">
            {row.status === 'Due' && (
              <button className="primary" onClick={() => show('Record payment')}>
                Record payment
              </button>
            )}
            {billing && owner && row.status === 'Due' && (
              <button className="danger" onClick={() => show('Void invoice')}>
                Void invoice
              </button>
            )}
            {!billing && !row.consented_at && (
              <button onClick={() => show('Record signed consent')}>Record signed consent</button>
            )}
            {billing && <button disabled={pdfBusy} onClick={async () => {setPdfBusy(true);setPdfError('');try{await downloadBillPdf(row,clinic)}catch(e){setPdfError((e as Error).message)}finally{setPdfBusy(false)}}}><Download size={16} /> {pdfBusy ? 'Preparing PDF…' : 'Download PDF'}</button>}
            <Print label="Print" />
          </div>
        </div>
        {action && (
          <Modal title={action} close={() => show('')}>
            <p>
              {row.name} · {row.invoice_no || row.estimate_no} · {cash(row.total_inr)}
            </p>
            <Form
              label={action}
              save={async (b) => {
                await api(
                  path,
                  { ...b, id: row.id, status: action === 'Void invoice' ? 'Void' : 'Paid' },
                  'PATCH',
                );
                show('');
                reload();
              }}
            >
              {action === 'Void invoice' ? (
                <Field label="Reason for voiding this invoice" name="void_reason" maxLength={500} area />
              ) : billing ? (
                <Field label="Payment received via" options={modes} name="payment_mode" />
              ) : (
                <label className="line">
                  <input type="checkbox" required /> I have the signed written estimate.
                </label>
              )}
            </Form>
          </Modal>
        )}
        {pdfError && <p role="alert">{pdfError}</p>}
        <article className="panel paper invoice-paper">
          <DocumentHead title={billing ? 'Itemised bill' : 'Written estimate'} />
          <div className="invoice-meta">
            <div><small>PATIENT</small><h2>{row.name}</h2><p>Patient ID: {row.patient_code}<br />Phone: {row.phone}</p></div>
            <div><small>INVOICE DETAILS</small><h2>{row.invoice_no || row.estimate_no}</h2><p>Issued: {when(row.created_at)}</p>{billing && <Status s={row.status} />}</div>
          </div>
          <Table headers={['Service / item', 'Qty', 'Rate', 'Amount']}>
            {row.items_json.map((s: R) => (
              <tr key={s.service_id}>
                <td>{s.name}</td>
                <td>{s.qty}</td>
                <td>{cash(s.rate_inr)}</td>
                <td>{cash(s.qty * s.rate_inr)}</td>
              </tr>
            ))}
            <tr><td colSpan={3}>Services subtotal</td><td>{cash(row.items_json.reduce((n: number, item: R) => n + Number(item.rate_inr) * Number(item.qty), 0))}</td></tr>
            {Number(row.misc_amount) > 0 && (
              <tr>
                <td colSpan={3}>Consumables · {row.misc_note}</td>
                <td>{cash(row.misc_amount)}</td>
              </tr>
            )}
            {Number(row.discount_inr) > 0 && (
              <tr>
                <td colSpan={3}>Discount</td>
                <td>−{cash(row.discount_inr)}</td>
              </tr>
            )}
            <tr>
              <td colSpan={3}>
                <b>Total</b>
              </td>
              <td>
                <b>{cash(row.total_inr)}</b>
              </td>
            </tr>
          </Table>
          {billing ? (
            <div className="invoice-payment"><strong>Payment details</strong><p>{row.status === 'Void' ? 'VOID — Not payable · Reason: ' + row.void_reason : row.status === 'Due' ? 'Outstanding: ' + cash(row.total_inr) : 'Paid: ' + cash(row.total_inr) + ' via ' + row.payment_mode + ' · ' + when(row.paid_at)}</p><small>Demonstration only — not a valid financial document.</small></div>
          ) : (
            <>
              <p>
                We will seek fresh consent before providing any additional non-emergency services or
                incurring charges beyond this estimate.
              </p>
              {row.consented_at && <p>Signed consent recorded {when(row.consented_at)}</p>}
              <div className="signatures">
                <span>Patient or representative signature</span>
                <span>Doctor signature</span>
              </div>
            </>
          )}
        </article>
      </>
    );
  return (
    <section className="panel">
      <div className="bar">
        <div className="tools">
          <input
            aria-label="Search records"
            type="search"
            placeholder="Patient or number"
            maxLength={120}
            value={q}
            onChange={(e) => { search(e.target.value); setPage(1); }}
          />
          {billing && (
            <select aria-label="Payment status" value={filter} onChange={(e) => { pick(e.target.value); setPage(1); }}>
              <option value="">All statuses</option>
              {['Due', 'Paid', 'Void'].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          )}
        </div>
        <button className="primary" onClick={() => set(true)}>
          <Plus size={16} />
          New {label}
        </button>
      </div>
      {adding && <Composer billing={billing} close={() => set(false)} />}
      {loading || <Table
        headers={[
          billing ? 'Invoice' : 'Estimate',
          'Patient',
          'Date',
          'Total',
          billing ? 'Status' : 'Consent',
          '',
        ]}
        empty={!list.length}
      >
        {list.map((r) => (
          <tr key={r.id}>
            <td>
              <a href={'?id=' + r.id}>{r.invoice_no || r.estimate_no}</a>
            </td>
            <td>
              {r.name}
              <small>{r.patient_code}</small>
            </td>
            <td>{when(r.created_at)}</td>
            <td>
              <b>{cash(r.total_inr)}</b>
            </td>
            <td>
              <Status s={billing ? r.status : r.consented_at ? 'Signed' : 'Pending'} />
              {billing && r.payment_mode && <span className="paymentMethod">{r.payment_mode}</span>}
            </td>
            <td>
              <a href={'?id=' + r.id}>View {label}</a>
            </td>
          </tr>
        ))}
      </Table>}
      {!loading && <PageNav page={page} setPage={setPage} rows={list} />}
    </section>
  );
}
function Composer({ billing, close }: { billing: boolean; close: () => void }) {
  const params = new URLSearchParams(location.search);
  const { data, loading } = useLoad('public/rates');
  const [items, update] = useState<R[]>([]),
    [misc, setMisc] = useState(''),
    [discount, setDiscount] = useState(''),
    [paid, pay] = useState('Due');
  const total =
    items.reduce((n, r) => n + Math.round(100 * r.rate_inr) * r.qty, 0) / 100 +
    Number(misc) -
    Number(discount);
  return (
    <Modal title={billing ? 'New itemised bill' : 'New written estimate'} close={close} large>
      {loading || (
        <Form
          label={billing ? 'Issue bill' : 'Create estimate'}
          save={async (b) => {
            if (!items.length) throw Error('Add at least one service.');
            const result = await api('admin/' + (billing ? 'invoices' : 'estimates'), {
              ...b,
              misc_amount: misc || 0,
              discount_inr: discount || 0,
              items: items.map((r) => ({ service_id: r.id, qty: r.qty, rate_inr: r.rate_inr })),
            });
            navigate('/admin/' + (billing ? 'billing' : 'estimates') + '?id=' + result.id);
          }}
        >
          <div className="billing-compose-layout">
          <PatientSelect initial={Number(params.get('patient'))} />
          <div className="billing-compose-fields">
          <label>
            Add service
            <select value="" onChange={(e) => update([...items, { ...data!.rates.find((s: R) => s.id === +e.target.value), qty: 1 }])}>
              <option disabled value="">Choose from the rate card</option>
              {data!.rates.map((r: R) => <option key={r.id} value={r.id} disabled={items.some((i) => i.id === r.id)}>{r.name_en} · {cash(r.rate_inr)}</option>)}
            </select>
          </label>
          {items.map((r) => (
            <div className="item" key={r.id}>
              <span>{r.name_en}<small>{cash(r.rate_inr)} each</small></span>
              <input type="number" aria-label={'Quantity for ' + r.name_en} min={1} max={100} required value={r.qty} onChange={(e) => update(items.map((s) => (s === r ? { ...r, qty: e.target.value } : s)))} />
              <b>{cash(r.qty * r.rate_inr)}</b>
              <button className="icon" type="button" aria-label="Remove item" onClick={() => update(items.filter((s) => s !== r))}><Trash2 size={16} /></button>
            </div>
          ))}
          {billing && (
            <Grid>
              <Field label="Consumables (₹)" name="misc_amount" type="number" min="0" step="0.01" placeholder="0" required={false} value={misc} onChange={(e) => setMisc(e.target.value)} />
              <Field label="Discount (₹)" name="discount_inr" type="number" min="0" step="0.01" placeholder="0" required={false} value={discount} onChange={(e) => setDiscount(e.target.value)} />
              {Number(misc) > 0 && <Field label="Consumables description" name="misc_note" wide />}
              <label>Payment status<select name="status" value={paid} onChange={(e) => pay(e.target.value)}><option>Due</option><option>Paid</option></select></label>
              {paid === 'Paid' && <Field label="Payment method" name="payment_mode" options={modes} />}
            </Grid>
          )}
          <div className="bar total"><b>Total</b><h2>{cash(total)}</h2></div>
          </div>
          </div>
        </Form>
      )}
    </Modal>
  );
}
const vitals = [
  ['bp', 'BP (mmHg)'],
  ['pulse', 'Pulse (bpm)'],
  ['temperature', 'Temp (°C)'],
  ['spo2', 'SpO₂ (%)'],
  ['weight', 'Weight (kg)'],
];
export function Visit() {
  const key = location.pathname.split('/').filter(Boolean).pop();
  const { data, loading, reload } = useLoad('admin/visits/' + key);
  const [view, set] = useState('Edit note');
  const [size, paper] = useState('A4');
  if (!data) return loading;
  const { appointment: a, visit: v } = data;
  return (
    <>
      <div className="bar no-print">
        <a href={'/admin/appointments?date=' + a.day}>‹ Token queue</a>
        {v && (
          <div className="tools">
            <div className="tabs">
              {['Edit note', 'Prescription', 'Discharge summary'].map((x) => (
                <button aria-pressed={view === x} key={x} onClick={() => set(x)}>
                  {x}
                </button>
              ))}
            </div>
            {view !== 'Edit note' && (
              <>
                <select aria-label="Paper size" value={size} onChange={(e) => paper(e.target.value)}>
                  <option>A4</option>
                  <option>A5</option>
                </select>
                <Print />
              </>
            )}
          </div>
        )}
      </div>
      <article className={'panel paper ' + size}>
        <DocumentHead title={view === 'Edit note' ? 'Visit note' : view} />
        <h2>
          {a.name} · {a.patient_code}
        </h2>
        <p>
          {a.age}y · {a.sex} · {when(a.day, false)} · {a.doctor} · {a.council_reg_no}
        </p>
        <p>
          <b>Allergies and notes</b> {a.allergies_notes || 'None recorded'}
        </p>
        {view === 'Edit note' || !v ? (
          <VisitEditor
            key={v?.updated_at || 'new'}
            a={a}
            v={v || {}}
            done={() => {
              reload();
              set('Prescription');
            }}
          />
        ) : (
          <>
            <div className="metrics">
              {vitals.map(([k, l]) => (
                <div key={k}>
                  {l}
                  <b>{v.vitals_json[k] || '—'}</b>
                </div>
              ))}
            </div>
            <h3>Diagnosis</h3>
            <p className="note">{v.diagnosis}</p>
            {view === 'Discharge summary' && (
              <>
                <h3>Discharge summary</h3>
                <p className="note">{v.discharge_summary || '—'}</p>
              </>
            )}
            <Table headers={['Medicine', 'Dose', 'Frequency', 'Days']} empty={!v.rx_json.length}>
              {v.rx_json.map((m: R, i: number) => (
                <tr key={i}>
                  <td>{m.name}</td>
                  <td>{m.dose}</td>
                  <td>{m.frequency}</td>
                  <td>{m.days}</td>
                </tr>
              ))}
            </Table>
            <p>Follow-up · {when(v.next_date, false)}</p>
            <div className="signatures">
              <span>Doctor signature</span>
            </div>
          </>
        )}
      </article>
    </>
  );
}
function VisitEditor({ a, v, done }: { a: R; v: R; done: () => void }) {
  const [rows, set] = useState<R[]>((v.rx_json || []).map((r: R, i: number) => ({ ...r, key: i })));
  return (
    <Form
      label="Save visit note"
      save={async (b) => {
        const rx_json = rows.map((r) =>
          Object.fromEntries(['name', 'dose', 'frequency', 'days'].map((k) => [k, b[k + r.key]])),
        );
        await api(
          'admin/visits',
          {
            appointment_id: a.id,
            vitals_json: Object.fromEntries(vitals.map(([k]) => [k, b[k]])),
            diagnosis: b.diagnosis,
            rx_json,
            follow_up: b.follow_up,
            discharge_summary: b.discharge_summary,
          },
          v.id ? 'PATCH' : 'POST',
        );
        done();
      }}
    >
      <div className="metrics">
        {vitals.map(([k, l]) => (
          <Field key={k} name={k} label={l} row={v.vitals_json} required={false} maxLength={32} />
        ))}
      </div>
      <Field area label="Diagnosis" name="diagnosis" row={v} />
      <div className="bar">
        <h3>Medicines</h3>
        <button type="button" onClick={() => set([...rows, { key: crypto.randomUUID() }])}>
          <Plus size={15} />
          Add medicine
        </button>
      </div>
      {rows.map((r) => (
        <div className="med" key={r.key}>
          {['name', 'dose', 'frequency', 'days'].map((k) => (
            <Field
              key={k}
              name={k + r.key}
              defaultValue={r[k]}
              label={k[0].toUpperCase() + k.slice(1)}
              type={k === 'days' ? 'number' : 'text'}
              min="1"
              max="365"
            />
          ))}
          <button
            type="button"
            aria-label="Remove medicine"
            onClick={() => set(rows.filter((x) => x !== r))}
          >
            <Trash2 size={15} />
          </button>
        </div>
      ))}
      <Field
        label="Discharge summary"
        name="discharge_summary"
        maxLength={4000}
        required={false}
        area
        row={v}
      />
      <Field
        label="Follow-up date"
        name="follow_up"
        type="date"
        defaultValue={v.next_date || ''}
        required={false}
      />
    </Form>
  );
}
