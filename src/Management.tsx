import { useState } from 'react';
import { Download, Plus } from 'lucide-react';
import {
  api,
  cash,
  categories,
  ComplaintFields,
  DocumentHead,
  Field,
  Form,
  Grid,
  Modal,
  Print,
  Status,
  Table,
  useClinic,
  useLoad,
  when,
  type R,
} from './ui';
export function Services() {
  const [edit, set] = useState<R>(),
    [log, toggle] = useState(false);
  const services = useLoad<R[]>('admin/services', true),
    audit = useLoad<R[]>('admin/audit', true);
  const rows = log ? audit : services;
  return (
    <section className="panel">
      <div className="bar">
        <div className="tabs">
          <button aria-pressed={!log} onClick={() => toggle(false)}>
            Services
          </button>
          <button aria-pressed={log} onClick={() => toggle(true)}>
            Change history
          </button>
        </div>
        <div className="tools">
          <a href="/rates/print" target="_blank" rel="noreferrer">
            A4 rate sheet
          </a>
          <button className="primary" onClick={() => set({ is_active: true })}>
            <Plus size={16} />
            Add service
          </button>
        </div>
      </div>
      {edit && (
        <Modal title={edit.id ? 'Edit service' : 'Add service'} close={() => set(undefined)}>
          <Form
            label="Save to rate card"
            save={async (b) => {
              await api(
                'admin/services',
                { ...b, id: edit.id, is_active: !!b.is_active },
                edit.id ? 'PATCH' : 'POST',
              );
              services.reload();
              audit.reload();
              set(undefined);
              toggle(false);
            }}
          >
            <Grid>
              <Field label="Category" name="category" options={categories} row={edit} />
              <Field label="Rate (₹)" type="number" name="rate_inr" step="0.01" min="0" row={edit} />
              {['en', 'mr', 'hi'].map((l, i) => (
                <div className="pair" key={l}>
                  <Field label={['English', 'मराठी', 'हिंदी'][i]} name={'name_' + l} row={edit} />
                  <Field
                    label={'Notes (' + l + ')'}
                    name={'notes_' + l}
                    required={false}
                    row={edit}
                    maxLength={240}
                  />
                </div>
              ))}
            </Grid>
            <label className="line">
              <input type="checkbox" name="is_active" defaultChecked={edit.is_active} />
              Publish and allow billing
            </label>
          </Form>
        </Modal>
      )}
      {rows.loading ||
        (log ? (
          <Table
            headers={['Changed', 'Service', 'Changed by', 'Previous rate', 'New rate', 'State']}
            empty={!rows.data?.length}
          >
            {rows.data?.map((r) => (
              <tr key={r.id}>
                <td>{when(r.changed_at)}</td>
                <td>{r.name_en}</td>
                <td>{r.name}</td>
                <td>{r.old_rate == null ? 'New' : cash(r.old_rate)}</td>
                <td>{cash(r.new_rate)}</td>
                <td><Status s={r.is_active ? 'Published' : 'Inactive'} /></td>
              </tr>
            ))}
          </Table>
        ) : (
          <Table headers={['Service', 'Category', 'Rate', 'Status', '']}>
            {rows.data?.map((r) => (
              <tr key={r.id}>
                <td>
                  <b>{r.name_en}</b>
                  <small>
                    {r.name_mr} · {r.name_hi}
                  </small>
                </td>
                <td>{r.category}</td>
                <td>{cash(r.rate_inr)}</td>
                <td>
                  <Status s={r.is_active ? 'Active' : 'Inactive'} />
                </td>
                <td>
                  <button onClick={() => set(r)}>Edit</button>
                </td>
              </tr>
            ))}
          </Table>
        ))}
    </section>
  );
}
export function Complaints() {
  const [edit, set] = useState<R>(),
    [status, pick] = useState(''),
    [from, start] = useState(''),
    [to, end] = useState('');
  const statuses = ['Open', 'In Progress', 'Resolved'];
  const path = 'admin/complaints?' + new URLSearchParams({ status, from, to });
  const { data = [], loading, reload } = useLoad<R[]>(path, true);
  return (
    <section className="panel paper report">
      <div className="only-print">
        <DocumentHead title="Complaint register" />
        <p>
          {from || 'Start'} – {to || 'Present'} · {status || 'All statuses'}
        </p>
      </div>
      <div className="bar no-print">
        <div className="tools">
          <select aria-label="Complaint status" value={status} onChange={(e) => pick(e.target.value)}>
            <option value="">All statuses</option>
            {statuses.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <label>
            From
            <input type="date" value={from} max={to} onChange={(e) => start(e.target.value)} />
          </label>
          <label>
            To
            <input type="date" value={to} min={from} onChange={(e) => end(e.target.value)} />
          </label>
        </div>
        <div className="tools">
          <button className="primary" onClick={() => set({})}>
            <Plus size={15} />
            Walk-in
          </button>
          <a className="btn" href={'/api/' + path + '&export=csv'} download>
            <Download size={15} /> CSV
          </a>
          <Print />
        </div>
      </div>
      <p className="no-print">
        <a href="/complaint" target="_blank" rel="noreferrer">
          Open private QR form
        </a>
      </p>
      {edit && (
        <Modal title={edit.ticket_no || 'Walk-in complaint'} close={() => set(undefined)}>
          <Form
            label={edit.id ? 'Save update' : 'Log complaint'}
            save={async (b) => {
              await api('admin/complaints', { ...b, id: edit.id }, edit.id ? 'PATCH' : 'POST');
              set(undefined);
              reload();
            }}
          >
            {edit.id ? (
              <>
                <p>
                  {edit.patient_name} · {edit.phone}
                </p>
                <p className="note">{edit.summary}</p>
                <Field label="Status" name="status" row={edit} options={statuses} />
                <Field
                  label="Resolution note (required to resolve)"
                  name="resolution_note"
                  required={false}
                  area
                  row={edit}
                  maxLength={2000}
                />
              </>
            ) : (
              <ComplaintFields />
            )}
          </Form>
        </Modal>
      )}
      {loading || (
        <Table headers={['Ticket', 'Contact', 'Concern', 'Status', 'Resolution']} empty={!data.length}>
          {data.map((r) => (
            <tr key={r.id}>
              <td>
                <button className="plain" onClick={() => set(r)}>
                  {r.ticket_no}
                </button>
                <small>
                  {when(r.created_at)} · {r.source}
                </small>
              </td>
              <td>
                {r.patient_name}
                <small>{r.phone}</small>
              </td>
              <td>
                {r.category}
                <small>{r.summary}</small>
              </td>
              <td>
                <Status s={r.status} />
                <button className="plain no-print" onClick={() => set(r)}>
                  Update
                </button>
              </td>
              <td>
                {r.resolution_note || '—'}
                {r.resolved_at && <small>{when(r.resolved_at)}</small>}
              </td>
            </tr>
          ))}
        </Table>
      )}
    </section>
  );
}
export function SettingsPage() {
  const { user, doctors, clinic, reload } = useClinic();
  const staff = useLoad<R[]>('admin/staff', true);
  const [modal, set] = useState<{ kind: 'profile' | 'doctors' | 'staff'; row: R }>();
  const kind = modal?.kind,
    r = modal?.row || {};
  const fields =
    kind === 'profile'
      ? [
          ['name', 'Clinic name'],
          ['category', 'Category'],
          ['reg_no', 'Registration number'],
          ['address', 'Address'],
          ['phone', 'Phone'],
          ['whatsapp', 'WhatsApp'],
          ['weekdays', 'OPD hours'],
          ['weekend', 'Other hours'],
          ['cert_url', 'Certificate link'],
          ['kyd_qr_url', 'Doctor QR image URL'],
          ['map_embed_url', 'Google Maps or OpenStreetMap embed URL'],
        ]
      : kind === 'doctors'
        ? [
            ['name', 'Doctor name'],
            ['qualification', 'Qualifications'],
            ['council_reg_no', 'Council number'],
            ['specialty', 'Specialty'],
            ['timings', 'Timings'],
            ['photo_url', 'Photo URL'],
            ['sort_order', 'Display order'],
          ]
        : [
            ['name', 'Display name'],
            ['login_id', 'Login ID'],
          ];
  return (
    <>
      <section className="panel">
        <div className="bar">
          <h2>{clinic.name}</h2>
          <button onClick={() => set({ kind: 'profile', row: { ...clinic, ...clinic.timings_json } })}>
            Edit profile
          </button>
        </div>
        <p>
          {clinic.address} · {clinic.phone} · {clinic.reg_no}
        </p>
      </section>
      <section className="panel">
        <div className="bar">
          <h2>Consulting doctors</h2>
          <button onClick={() => set({ kind: 'doctors', row: { sort_order: doctors.length + 1 } })}>
            Add doctor
          </button>
        </div>
        <Table headers={['Name', 'Timings', 'Council number', '']}>
          {doctors.map((d) => (
            <tr key={d.id}>
              <td>
                {d.name}
                <small>
                  {d.specialty} · {d.qualification}
                </small>
              </td>
              <td>{d.timings}</td>
              <td>{d.council_reg_no}</td>
              <td>
                <button onClick={() => set({ kind: 'doctors', row: d })}>Edit</button>
              </td>
            </tr>
          ))}
        </Table>
      </section>
      <section className="panel">
        <div className="bar">
          <h2>Staff accounts</h2>
          <button onClick={() => set({ kind: 'staff', row: { role: 'reception', is_active: true } })}>
            Add staff
          </button>
        </div>
        {staff.loading || (
          <Table headers={['Name', 'Login', 'Role', 'Status', '']}>
            {staff.data!.map((d) => (
              <tr key={d.id}>
                <td>{d.name}</td>
                <td>{d.login_id}</td>
                <td>{d.role}</td>
                <td><Status s={d.is_active ? 'Active' : 'Inactive'} /></td>
                <td>
                  {d.id === user.id ? (
                    'You'
                  ) : (
                    <button onClick={() => set({ kind: 'staff', row: d })}>Edit</button>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </section>
      {modal && (
        <Modal
          title={
            kind === 'profile'
              ? 'Clinic profile'
              : kind === 'doctors'
                ? 'Doctor details'
                : 'Staff account'
          }
          close={() => set(undefined)}
        >
          <Form
            save={async (b) => {
              await api(
                'admin/' + kind,
                { ...b, id: r.id, is_active: !!b.is_active },
                r.id ? 'PATCH' : 'POST',
              );
              set(undefined);
              reload();
              staff.reload();
            }}
          >
            <Grid>
              {fields.map(([k, l]) => (
                <Field
                  key={k}
                  label={l}
                  name={k}
                  maxLength={k.endsWith('_url') ? 600 : 120}
                  row={r}
                  required={!k.endsWith('_url')}
                  wide={k === 'map_embed_url'}
                />
              ))}
              {kind === 'staff' && (
                <>
                  <Field label="Role" name="role" row={r} options={['reception', 'owner']} />
                  <Field
                    label={r.id ? 'New password (optional)' : 'Password'}
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    minLength={12}
                    maxLength={128}
                    required={!r.id}
                  />
                  <label className="line">
                    <input type="checkbox" name="is_active" defaultChecked={r.is_active} />
                    Active
                  </label>
                </>
              )}
            </Grid>
          </Form>
        </Modal>
      )}
    </>
  );
}
