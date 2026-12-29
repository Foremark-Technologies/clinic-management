import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  CalendarDays,
  Users,
  ReceiptText,
  MessagesSquare,
  Settings,
  Tag,
  LogOut,
  LayoutDashboard,
  ArrowUpRight,
  Wallet,
  IndianRupee,
  Menu,
  Stethoscope,
  ChevronRight,
  Clock3,
  Search,
} from 'lucide-react';
import {
  api,
  Brand,
  cash,
  Field,
  Form,
  Grid,
  Modal,
  Status,
  Table,
  useClinic,
  useLoad,
  when,
  type R,
} from './ui';
import { Visit, Documents } from './Documents';
import AppointmentRequests from './AppointmentRequests';
import { Complaints, SettingsPage, Services } from './Management';
import { clinicDisplayName, clinicWebsite } from './site';
import { followStaffLink, navigate, useStaffPath } from './navigation';
const tools = [
  ['', 'Overview', LayoutDashboard, true],
  ['appointments', 'Appointments', CalendarDays, false],
  ['patients', 'Patients', Users, false],
  ['billing', 'Billing', ReceiptText, false],
  ['complaints', 'Complaints', MessagesSquare, false],
  ['rates', 'Rate card', Tag, true],
  ['settings', 'Clinic settings', Settings, true],
] as const;
function url(key: string) {
  return '/admin' + (key ? '/' + key : '');
}
export default function Staff() {
  const { owner, user, clinic } = useClinic();
  const [open, menu] = useState(false);
  const path = useStaffPath();
  const key = path.split('?')[0].split('/')[2] || '';
  const heading = useRef<HTMLHeadingElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const item = tools.find((i) => i[0] === key);
  const allowed = owner || (item && !item[3]);
  const title = item?.[1] || (key === 'visits' ? 'Visit note' : 'Page unavailable');
  const activePatient = new URLSearchParams(location.search).get('id');
  const newTokenUrl = key === 'patients'
    ? '/admin/patients?' + (activePatient ? 'id=' + encodeURIComponent(activePatient) + '&patient=' + encodeURIComponent(activePatient) + '&' : '') + 'new=1'
    : '/admin/appointments?new=1';
  useLayoutEffect(() => {
    menu(false);
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [path]);
  useEffect(() => {
    document.title = title + ' · ' + clinicDisplayName(clinic.name);
  }, [title, clinic.name]);
  useEffect(() => {
    if (!open) return;
    function closeMenu(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        menu(false);
        menuButton.current?.focus();
      }
    }
    window.addEventListener('keydown', closeMenu);
    return () => window.removeEventListener('keydown', closeMenu);
  }, [open]);
  useEffect(() => {
    const refresh = (e: PageTransitionEvent) => {
      if (e.persisted) location.reload();
    };
    window.addEventListener('pageshow', refresh);
    return () => window.removeEventListener('pageshow', refresh);
  }, []);
  return (
    <div className="shell" onClick={followStaffLink}>
      {open && <button className="drawerShade no-print" aria-label="Close menu" onClick={() => menu(false)} />}
      <aside id="staff-menu" className={open ? 'open' : ''}>
        <Brand />
        <nav aria-label="Workspace" onClick={() => menu(false)}>
          {tools
            .filter((i) => owner || !i[3])
            .map(([k, title, Icon]) => (
              <a key={k} href={url(k)} aria-current={k === key ? 'page' : undefined} className={k === key ? 'current' : ''}>
                <Icon size={18} />
                {title}
              </a>
            ))}
        </nav>
        <div className="account">
          <span className="avatar">{user.name[0]}</span>
          <div>
            <b>{user.name}</b>
            <small>{owner ? 'Owner' : 'Reception'}</small>
          </div>
          <button
            type="button"
            aria-label="Sign out"
            title="Sign out"
            onClick={async () => {
              await api('auth/logout', {});
              location.replace('/login');
            }}
          >
            <LogOut size={18} />
          </button>
        </div>
      </aside>
      <main className="workspace">
        <header className="top no-print">
          <button ref={menuButton} className="mobile icon" aria-label="Menu" aria-controls="staff-menu" aria-expanded={open} onClick={() => menu(!open)}>
            <Menu size={20} />
          </button>
          <div className="line">
            <CalendarDays size={17} />
            {when(clinic.today, false)}
          </div>
          <span>Not ready for real patient data</span>
          <a href={clinicWebsite} target="_blank" rel="noreferrer">
            Clinic site <ArrowUpRight size={15} />
          </a>
        </header>
        <div className="body" key={path}>
          <div className="bar title no-print">
            <h1 ref={heading} tabIndex={-1}>{title}</h1>
            {['', 'appointments', 'patients'].includes(key) && (
              <div className="tools"><a className="btn primary" href={newTokenUrl}><CalendarDays size={16} /> New token</a></div>
            )}
          </div>
          {!allowed ? (
            <p>This workspace requires an owner account.</p>
          ) : key === '' ? (
            <>
              <Overview />
              <Queue compact />
            </>
          ) : key === 'appointments' ? (
            <>
              <AppointmentRequests />
              <Queue />
            </>
          ) : key === 'patients' ? (
            <Patients />
          ) : key === 'visits' ? (
            <Visit />
          ) : key === 'billing' ? (
            <Documents billing />
          ) : key === 'complaints' ? (
            <Complaints />
          ) : key === 'rates' ? (
            <Services />
          ) : key === 'settings' ? (
            <SettingsPage />
          ) : (
            <p>Page unavailable.</p>
          )}
        </div>
      </main>
    </div>
  );
}
function Overview() {
  const { data: d, loading } = useLoad('admin/overview', true);
  if (!d) return loading;
  const cards = [
    {
      name: 'Patients today',
      value: d.patients,
      sub: 'Unique patients on today’s list',
      icon: Users,
      url: 'appointments',
    },
    {
      name: 'Collected today',
      value: cash(+d.cash + +d.card + +d.upi),
      sub: 'Cash ' + cash(d.cash) + ' · UPI ' + cash(d.upi) + ' · Card ' + cash(d.card),
      icon: Wallet,
      url: 'billing',
    },
    {
      name: 'Pending dues',
      value: cash(d.dues),
      sub: 'All outstanding bills',
      icon: IndianRupee,
      url: 'billing?status=Due',
    },
    {
      name: 'Open complaints',
      value: d.complaints,
      sub: 'Open and in progress',
      icon: MessagesSquare,
      url: 'complaints',
    },
  ];
  return (
    <div className="stats">
      {cards.map(({ name, value, sub, icon: Icon, url: key }) => (
        <a key={name} href={url(key)}>
          <div className="line">
            <Icon size={17} />
            {name}
          </div>
          <strong>{value}</strong>
          <small>{sub}</small>
        </a>
      ))}
    </div>
  );
}
function Queue({ compact = false }: { compact?: boolean }) {
  const { clinic, doctors, owner } = useClinic();
  const params = new URLSearchParams(location.search);
  const [day, date] = useState(params.get('date') || clinic.today);
  const [query, search] = useState('');
  const [doctor, setDoctor] = useState(''),
    [status, setStatus] = useState(''),
    adding = params.has('new');
  const {
    data = [],
    loading,
    reload,
  } = useLoad<R[]>('admin/appointments?date=' + encodeURIComponent(day), true);
  const needle = query.trim().toLowerCase();
  const rows = data.filter((r) => {
    if ((doctor && r.doctor_id !== +doctor) || (status && r.status !== status)) return false;
    if (needle.startsWith('#')) return Number(needle.slice(1)) === Number(r.token_no);
    return !needle || [r.name, r.patient_code, r.phone, r.token_no]
      .some((value) => String(value).toLowerCase().includes(needle));
  });
  const [err, fail] = useState(''),
    [cancel, ask] = useState<R>();
  const next: R = { Booked: 'Waiting', Waiting: 'In Consultation', 'In Consultation': 'Completed' };
  async function advance(id: number, status: string) {
    fail('');
    try {
      await api('admin/appointments', { id, status }, 'PATCH');
      reload();
    } catch (e) {
      fail((e as Error).message);
    }
  }
  return (
    <section className="panel flush queuePanel">
      <div className="bar pad">
        <h2 className="line">
          <Clock3 size={20} />
          {day === clinic.today ? 'Today’s queue' : 'Token queue'}{' '}
          <span className="count" aria-live="polite">({loading ? '…' : rows.length})</span>
        </h2>
        {compact ? (
          <a href={url('appointments')}>
            Full queue <ChevronRight size={15} />
          </a>
        ) : (
          <div className="tools queueFilters">
            <label className="queueSearch">
              <Search size={16} aria-hidden />
              <input type="search" aria-label="Search queue by name, patient code, phone or token"
                placeholder="Patient, phone or #token" autoComplete="off"
                value={query} onChange={(e) => search(e.target.value)} />
            </label>
            <input
              aria-label="Queue date"
              type="date"
              value={day}
              onChange={(e) => date(e.target.value || clinic.today)}
            />
            <select
              aria-label="Filter doctor"
              value={doctor}
              onChange={(e) => setDoctor(e.target.value)}
            >
              <option value="">All doctors</option>
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="">All statuses</option>
              {[...Object.keys(next), 'Completed', 'Cancelled'].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>
        )}
      </div>
      {!compact && (query || doctor || status) && (
        <button type="button" className="plain queueReset"
          onClick={() => { search(''); setDoctor(''); setStatus(''); }}>
          Clear filters
        </button>
      )}
      {adding && <NewToken day={day} initial={Number(params.get('patient')) || undefined} close={() => navigate('/admin/appointments?date=' + encodeURIComponent(day), true)} />}
      {cancel && (
        <Modal title="Cancel token?" close={() => ask(undefined)}>
          <p>
            {cancel.name} · {cancel.doctor} · #{cancel.token_no}
          </p>
          <Form
            label="Cancel token"
            save={async () => {
              await advance(cancel.id, 'Cancelled');
              ask(undefined);
            }}
          />
        </Modal>
      )}
      {err && <div role="alert">{err}</div>}
      {loading || (
        <Table
          headers={['Token', 'Patient', 'Doctor', 'Status', compact ? 'Workspace' : 'Next step', '']}
          empty={!rows.length}
        >
          {rows.map((r) => (
            <tr key={r.id}>
              <td>
                <span className="token"><span>#</span>{String(r.token_no).padStart(2, '0')}</span>
              </td>
              <td>
                <a href={'/admin/patients?id=' + r.patient_id}>{r.name}</a>
                <small>
                  {r.patient_code} · {r.age}y
                </small>
              </td>
              <td>{r.doctor}
                {r.scheduled_time && <small>{r.scheduled_time} IST · {r.mode === 'telehealth' ? 'Video' : 'In clinic'}</small>}
              </td>
              <td>
                <Status s={r.status} />
              </td>
              {compact ? (
                <td>
                  {r.status !== 'Cancelled' && (
                    <a href={owner ? '/admin/visits/' + r.id : '/admin/billing?patient=' + r.patient_id}>
                      {owner ? 'Visit note' : 'Bill'} <ChevronRight size={14} />
                    </a>
                  )}
                </td>
              ) : (
                <td>
                  {next[r.status] && (
                    <div className="tools">
                      <button onClick={() => advance(r.id, next[r.status])}>
                        {
                          (
                            {
                              Booked: 'Check in',
                              Waiting: 'Start visit',
                              'In Consultation': 'Complete',
                            } as R
                          )[r.status]
                        }
                      </button>
                      <button className="plain danger" onClick={() => ask(r)}>
                        Cancel
                      </button>
                    </div>
                  )}
                </td>
              )}
              <td>
                {!compact && r.status !== 'Cancelled' && (
                  <div className="tools">
                    {owner && (
                      <a href={'/admin/visits/' + r.id}>
                        <Stethoscope size={15} /> Visit
                      </a>
                    )}
                    <a href={'/admin/billing?patient=' + r.patient_id}>Bill</a>
                  </div>
                )}
              </td>
            </tr>
          ))}
        </Table>
      )}
    </section>
  );
}
function NewToken({ day, initial, close }: { day: string; initial?: number; close: () => void }) {
  const { doctors } = useClinic();
  const [query, setQuery] = useState('');
  const [name, setName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [age, setAge] = useState('');
  const [sex, setSex] = useState('');
  const [selected, setSelected] = useState<R>();
  const [saved, setSaved] = useState<R>();
  const [doctor, setDoctor] = useState('');
  const [date, setDate] = useState(day);
  const hasSearch = Boolean(query.trim() || age || sex);
  const { data, loading } = useLoad<R[]>(hasSearch ? 'admin/patients?q=' + encodeURIComponent(query.trim()) : '');
  const matches = data?.filter(p => (!age || String(p.age) === age) && (!sex || p.sex === sex));
  const initialPatient = useLoad(initial ? 'admin/patients/' + initial : '');
  const initialized = useRef(false);
  const suggestedInitial = useRef(false);
  const doctorTouched = useRef(false);
  useEffect(() => {
    const p = initialPatient.data?.patient;
    if (p && !initialized.current) {
      initialized.current = true;
      setSelected(p); setName(p.name); setPhoneNumber(p.phone || ''); setAge(''); setSex(''); setQuery(p.name);
      if (p.last_doctor_id && doctors.some(d => d.id === p.last_doctor_id)) setDoctor(String(p.last_doctor_id));
    }
  }, [initialPatient.data, doctors]);
  useEffect(() => {
    if (!initial || selected?.id !== initial || !data || suggestedInitial.current) return;
    const p = data.find(row => row.id === initial);
    if (!p) return;
    suggestedInitial.current = true;
    if (!doctorTouched.current && p.last_doctor_id && doctors.some(d => d.id === p.last_doctor_id)) setDoctor(String(p.last_doctor_id));
  }, [initial, selected?.id, data, doctors]);
  function selectPatient(p: R) {
    setSelected(p); setName(p.name); setPhoneNumber(p.phone || ''); setAge(''); setSex(''); setQuery(p.name);
    if (p.last_doctor_id && doctors.some(d => d.id === p.last_doctor_id)) setDoctor(String(p.last_doctor_id));
  }
  return <Modal title="New token" close={close} large>
    <p className="token-intro">Find a patient, then choose a doctor and visit date.</p>
    <Form label="Create token" cancel={close} save={async b => {
      let patientId = saved?.id || selected?.id;
      if (!patientId) {
        if (!data) throw Error('Wait for patient search to finish before registering.');
        if (matches?.length && !b.confirm_new_patient) throw Error('Select a matching patient or confirm that this is a new patient.');
        const p = await api('admin/patients', {name:name.trim(), phone:phoneNumber, age, sex, address:b.address || '', allergies_notes:''});
        patientId = p.id; setSaved(p);
      }
      const token = await api('admin/appointments', {patient_id:patientId, doctor_id:b.doctor_id, visit_date:b.visit_date});
      navigate('/admin/appointments?date=' + encodeURIComponent(b.visit_date), true);
      window.dispatchEvent(new CustomEvent('token-created', {detail: token}));
    }}>
      <div className="token-layout">
        <section className="token-patient-section" aria-labelledby="token-patient-title">
          <div className="token-section-heading"><span>01</span><div><h3 id="token-patient-title">Patient details</h3><p>Search for an existing patient or add a new one.</p></div></div>
          {saved ? <div className="token-selected"><strong>{saved.name}</strong> · {saved.patient_code}<small>Patient saved. Retry token creation without registering again.</small></div> : selected ? <div className="token-selected token-selection">
            <div><span className="token-selection-label">PATIENT SELECTED</span><strong>{selected.name}</strong><small>{selected.patient_code} · {selected.phone}</small>{selected.last_doctor && <small>Last doctor: {selected.last_doctor}</small>}</div>
            <button type="button" onClick={() => {setSelected(undefined);setName('');setPhoneNumber('');setQuery('');setAge('');setSex('');setDoctor('')}}>Change</button>
          </div> : <>
            <div className="token-fields-grid">
              <label>Patient name<input name="name" type="search" autoComplete="off" value={name} required placeholder="Name or patient ID" onChange={e => {const value = e.target.value; setName(value); setQuery(value); setSelected(undefined)}} /></label>
              <label>Phone<input name="phone" type="tel" autoComplete="off" inputMode="tel" value={phoneNumber} required placeholder="10-digit number" onChange={e => {const value = e.target.value; setPhoneNumber(value); setQuery(value || name); setSelected(undefined)}} /></label>
              <label>Age (years)<input name="age" type="number" min={0} max={125} value={age} required placeholder="Age" onChange={e => setAge(e.target.value)} /></label>
              <label>Sex<select name="sex" value={sex} required onChange={e => setSex(e.target.value)}><option value="">Select sex</option>{['Undisclosed','Female','Male','Other'].map(v => <option key={v}>{v}</option>)}</select></label>
            </div>
            {hasSearch && <div className="token-inline-matches" role="region" aria-label="Matching patients">
              <div className="token-inline-heading"><strong>Matching patients</strong><small>Select a record if the patient has visited before.</small></div>
              <div className="patient-picks">{loading || (matches?.length ? matches.slice(0,8).map(p => <button type="button" className="patient-pick" key={p.id} onClick={() => selectPatient(p)}><span><strong>{p.name}</strong><small>{p.phone} · {p.patient_code}{p.last_visit ? ' · Last visit ' + when(p.last_visit,false) : ''}</small></span></button>) : <p className="token-empty">No matching patients found.</p>)}</div>
            </div>}
            <details className="token-optional"><summary>Add address <span>Optional</span></summary><Field label="Address" name="address" maxLength={500} required={false} /></details>
            {matches && matches.length > 0 && hasSearch && <label className="token-confirm"><input type="checkbox" name="confirm_new_patient" /> <span>This is a new patient; I have checked the matching records.</span></label>}
          </>}
        </section>
        <section className="token-visit-section" aria-labelledby="token-visit-title">
          <div className="token-section-heading"><span>02</span><div><h3 id="token-visit-title">Visit details</h3><p>Assign the patient to a doctor.</p></div></div>
          <div className="token-fields-grid"><label>Consulting doctor<select name="doctor_id" value={doctor} onChange={e=>{doctorTouched.current = true;setDoctor(e.target.value)}} required><option value="">Choose doctor</option>{doctors.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label><label>Visit date<input name="visit_date" type="date" value={date} onChange={e=>setDate(e.target.value)} required /></label></div>
          <small className="token-visit-note">Tokens are numbered separately for each doctor and day.</small>
        </section>
      </div>
    </Form>
  </Modal>;
}
function PatientForm({ row, close }: { row: R; close: () => void }) {
  const { owner } = useClinic();
  return (
    <Modal title="Edit patient" close={close}>
      <Form
        label="Save changes"
        save={async (data) => {
          await api('admin/patients', { ...data, id: row.id }, 'PATCH');
          close();
        }}
      >
        <Grid>
          <Field label="Full name" name="name" row={row} />
          <Field label="Phone" name="phone" type="tel" row={row} />
          <Field label="Age in years" name="age" type="number" min={0} max={125} row={row} />
          <Field label="Sex" name="sex" options={['Undisclosed', 'Female', 'Male', 'Other']} row={row} />
          <Field label="Address" name="address" maxLength={500} row={row} required={false} wide />
          {owner && <Field label="Allergies and notes" name="allergies_notes" row={row} area required={false} wide />}
        </Grid>
      </Form>
    </Modal>
  );
}
function Patients() {
  const [q, search] = useState(''),
    [edit, set] = useState(false);
  const params = new URLSearchParams(location.search);
  const selected = params.get('id');
  const { clinic } = useClinic();
  const tokenDialog = params.has('new') ? <NewToken day={clinic.today} initial={Number(params.get('patient')) || undefined} close={() => navigate('/admin/patients' + (selected ? '?id=' + encodeURIComponent(selected) : ''), true)} /> : null;
  const { data = [], loading } = useLoad<R[]>(selected ? '' : 'admin/patients', true);
  const { owner } = useClinic();
  const details = useLoad(selected ? 'admin/patients/' + encodeURIComponent(selected) : '', true);
  const p = details.data?.patient;
  const list = data.filter((r) =>
    [r.name, r.phone, r.patient_code].join(' ').toLowerCase().includes(q.trim().toLowerCase()),
  );
  if (selected)
    return !p ? (
      details.loading
    ) : (
      <>
        {tokenDialog}
        <a className="back" href="/admin/patients">
          ‹ All patients
        </a>
        <section className="panel">
          <div className="bar">
            <h2>
              {p.name} <small>{p.patient_code}</small>
            </h2>
            <button onClick={() => set(true)}>Edit details</button>
          </div>
          <p>
            {p.age} years · {p.sex} · {p.phone} · {p.address}
          </p>
          {owner && <p><b>Allergies and notes</b> {p.allergies_notes || 'None recorded'}</p>}
          <div className="tools">
            <a className="btn primary" href={'/admin/patients?id=' + p.id + '&new=1&patient=' + p.id}>
              New token
            </a>
            <a className="btn" href={'/admin/billing?patient=' + p.id}>
              New bill
            </a>
          </div>
          {edit && <PatientForm row={p} close={() => set(false)} />}
        </section>
        <section className="panel">
          <h2>Patient history</h2>
          <Table headers={['Date', 'Record', 'Details', 'Amount']} empty={!details.data!.history.some((r: R) => r.type !== 'Estimate')}>
            {details.data!.history.filter((r: R) => r.type !== 'Estimate').map((r: R) => (
              <tr key={r.type + r.id}>
                <td>{when(r.created_at)}</td>
                <td>{r.type}</td>
                <td>
                  {(r.type === 'Visit' && !owner) || r.type === 'Estimate' ? (
                    r.label
                  ) : (
                    <a
                      href={
                        '/admin/' +
                        ({ Visit: 'visits/', Invoice: 'billing?id=', Estimate: 'estimates?id=' } as R)[
                          r.type
                        ] +
                        r.id
                      }
                    >
                      {r.label}
                    </a>
                  )}
                </td>
                <td>{r.total_inr != null ? cash(r.total_inr) : '—'}</td>
              </tr>
            ))}
          </Table>
        </section>
      </>
    );
  return (
    <section className="panel">
      {tokenDialog}
      <div className="bar">
        <h2>Patient directory</h2>
        <input
          type="search"
          aria-label="Find a patient"
          placeholder="Name, phone or code"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
      </div>
      {loading || (
        <Table headers={['Patient', 'Code', 'Age', 'Phone', '']} empty={!list.length}>
          {list.map((r) => (
            <tr key={r.id}>
              <td>
                <a href={'?id=' + r.id}>{r.name}</a>
              </td>
              <td>{r.patient_code}</td>
              <td>
                {r.age} · {r.sex}
              </td>
              <td>{r.phone}</td>
              <td>
                <a href={'/admin/patients?new=1&patient=' + r.id}>New token</a>
              </td>
            </tr>
          ))}
        </Table>
      )}
    </section>
  );
}
