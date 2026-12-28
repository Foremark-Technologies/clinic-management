import { useRef, useState } from 'react';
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
const langs = ['en', 'mr', 'hi'] as const;
type Lang = (typeof langs)[number];
type ServiceCopy = Record<`${'name' | 'notes'}_${Lang}`, string>;
const emptyCopy = (r: R = {}): ServiceCopy => ({
  name_en: r.name_en || '',
  name_mr: r.name_mr || '',
  name_hi: r.name_hi || '',
  notes_en: r.notes_en || '',
  notes_mr: r.notes_mr || '',
  notes_hi: r.notes_hi || '',
});
export function Services() {
  const [edit, set] = useState<R>(),
    [log, toggle] = useState(false);
  const [copy, setCopy] = useState<ServiceCopy>(emptyCopy());
  const [translating, setTranslating] = useState(false);
  const timers = useRef<{ name?: number; notes?: number }>({});
  const seq = useRef({ name: 0, notes: 0 });
  const services = useLoad<R[]>('admin/services', true),
    audit = useLoad<R[]>('admin/audit', true);
  const rows = log ? audit : services;

  function openService(row: R) {
    clearTimeout(timers.current.name);
    clearTimeout(timers.current.notes);
    setCopy(emptyCopy(row));
    setTranslating(false);
    set(row);
  }

  function updateField(kind: 'name' | 'notes', lang: Lang, value: string) {
    const key = `${kind}_${lang}` as keyof ServiceCopy;
    setCopy((prev) => ({ ...prev, [key]: value }));
    clearTimeout(timers.current[kind]);
    const trimmed = value.trim();
    if (!trimmed) return;
    const id = ++seq.current[kind];
    timers.current[kind] = window.setTimeout(async () => {
      setTranslating(true);
      try {
        let res: Partial<Record<Lang, string>> = {};
        try {
          res = await api<Record<Lang, string>>('admin/translate', {
            source: lang,
            text: trimmed,
          });
        } catch {
          res = {};
        }
        const missing = langs.filter((l) => l !== lang && !res[l]);
        if (missing.length > 0) {
          await Promise.all(
            missing.map(async (tl) => {
              try {
                const r = await fetch(
                  `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${lang}&tl=${tl}&dt=t&q=${encodeURIComponent(trimmed)}`,
                );
                if (!r.ok) return;
                const d = (await r.json()) as unknown[];
                const segs = Array.isArray(d[0]) ? (d[0] as unknown[][]) : [];
                const txt = segs
                  .map((s) => (typeof s[0] === 'string' ? s[0] : ''))
                  .join('')
                  .trim();
                if (txt) res[tl] = txt;
              } catch {
                // Ignore browser fallback error
              }
            }),
          );
        }
        if (seq.current[kind] !== id) return;
        setCopy((prev) => {
          const next = { ...prev };
          for (const l of langs) {
            if (l !== lang && res[l]) next[`${kind}_${l}`] = res[l]!;
          }
          return next;
        });
      } finally {
        if (seq.current[kind] === id) setTranslating(false);
      }
    }, 450);
  }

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
          <button className="primary" onClick={() => openService({ is_active: true })}>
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
              {langs.map((l, i) => (
                <div className="pair" key={l}>
                  <Field
                    label={['English', 'मराठी', 'हिंदी'][i]}
                    name={'name_' + l}
                    value={copy[`name_${l}`]}
                    onChange={(e) => updateField('name', l, e.target.value)}
                  />
                  <Field
                    label={'Notes (' + l + ')'}
                    name={'notes_' + l}
                    value={copy[`notes_${l}`]}
                    onChange={(e) => updateField('notes', l, e.target.value)}
                    required={false}
                    maxLength={240}
                  />
                </div>
              ))}
            </Grid>
            {translating && (
              <p className="muted" style={{ margin: '4px 0 0', fontSize: 12 }}>
                Translating…
              </p>
            )}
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
                  <button onClick={() => openService(r)}>Edit</button>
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
            Register complaint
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
        <Modal title={edit.ticket_no || 'Register complaint'} close={() => set(undefined)}>
          <Form
            label={edit.id ? 'Save update' : 'Register complaint'}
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
  const [photo, setPhoto] = useState('');
  const [photoErr, setPhotoErr] = useState('');
  const kind = modal?.kind,
    r = modal?.row || {};

  function openDoctorModal(row: R) {
    setPhoto(row.photo_url || '');
    setPhotoErr('');
    set({ kind: 'doctors', row });
  }

  function resizePhoto(file: File) {
    setPhotoErr('');
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const max = 400;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        setPhoto(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => setPhotoErr('Could not read that image file.');
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  }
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
          <button onClick={() => openDoctorModal({ sort_order: doctors.length + 1 })}>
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
                <div className="tools">
                  <button onClick={() => openDoctorModal(d)}>Edit</button>
                  <button
                    onClick={async () => {
                      if (!confirm(`Remove ${d.name}?`)) return;
                      await api('admin/doctors', { id: d.id }, 'DELETE');
                      reload();
                    }}
                  >
                    Delete
                  </button>
                </div>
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
              {fields.map(([k, l]) =>
                kind === 'doctors' && k === 'photo_url' ? (
                  <Field
                    key={k}
                    label={l}
                    name={k}
                    maxLength={250000}
                    value={photo}
                    onChange={(e) => setPhoto(e.target.value)}
                    placeholder="Leave blank for default silhouette"
                    required={false}
                  />
                ) : (
                  <Field
                    key={k}
                    label={l}
                    name={k}
                    maxLength={k.endsWith('_url') ? 600 : 120}
                    row={r}
                    required={!k.endsWith('_url')}
                    wide={k === 'map_embed_url'}
                  />
                ),
              )}
              {kind === 'doctors' && (
                <label className="wide">
                  Upload photo (optional — default shadow image used if empty)
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginTop: '0.25rem' }}>
                    <img
                      src={photo || '/images/doctor-default.svg'}
                      alt="Doctor preview"
                      style={{
                        width: 48,
                        height: 48,
                        borderRadius: 8,
                        objectFit: 'cover',
                        border: '1px solid #E5E0D8',
                      }}
                    />
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) resizePhoto(f);
                      }}
                    />
                  </div>
                  {photoErr && <small style={{ color: '#b91c1c' }}>{photoErr}</small>}
                </label>
              )}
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
