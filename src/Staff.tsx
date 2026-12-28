import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  CalendarDays,
  Users,
  FileText,
  ReceiptText,
  MessagesSquare,
  Settings,
  Tag,
  LogOut,
  LayoutDashboard,
  Plus,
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
  PatientSelect,
  Status,
  Table,
  useClinic,
  useLoad,
  when,
  type R,
} from './ui';
import { Visit, Documents } from './Documents';
import { Complaints, SettingsPage, Services } from './Management';
import { clinicDisplayName, clinicWebsite } from './site';
import { followStaffLink, navigate, useStaffPath } from './navigation';
const tools = [
  ['', 'Overview', LayoutDashboard, true],
  ['appointments', 'Appointments', CalendarDays, false],
  ['patients', 'Patients', Users, false],
  ['estimates', 'Estimates', FileText, false],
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
  const [newPatient, create] = useState(false);
  const title = item?.[1] || (key === 'visits' ? 'Visit note' : 'Page unavailable');
  useLayoutEffect(() => {
    menu(false);
    create(false);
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
          <span>Demo workspace</span>
          <a href={clinicWebsite} target="_blank" rel="noreferrer">
            Clinic site <ArrowUpRight size={15} />
          </a>
        </header>
        <div className="body" key={path}>
          <div className="bar title no-print">
            <h1 ref={heading} tabIndex={-1}>{title}</h1>
            {['', 'appointments', 'patients'].includes(key) && (
              <div className="tools">
                <button onClick={() => create(true)} className={key === 'patients' ? 'primary' : ''}>
                  <Plus size={16} />
                  Register patient
                </button>
                {key !== 'patients' && (
                  <a className="btn primary" href="/admin/appointments?new=1">
                    <CalendarDays size={16} />
                    New token
                  </a>
                )}
              </div>
            )}
          </div>
          {newPatient && <PatientForm close={() => create(false)} />}
          {!allowed ? (
            <p>This workspace requires an owner account.</p>
          ) : key === '' ? (
            <>
              <Overview />
              <Queue compact />
            </>
          ) : key === 'appointments' ? (
            <Queue />
          ) : key === 'patients' ? (
            <Patients />
          ) : key === 'visits' ? (
            <Visit />
          ) : key === 'billing' || key === 'estimates' ? (
            <Documents billing={key === 'billing'} />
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
      {adding && (
        <Modal title="Assign a token" close={() => navigate('/admin/appointments?date=' + encodeURIComponent(day), true)}>
          <Form
            label="Assign token"
            save={async (b) => {
              await api('admin/appointments', b);
              navigate('/admin/appointments?date=' + encodeURIComponent(b.visit_date), true);
            }}
          >
            <PatientSelect initial={Number(params.get('patient'))} />
            <Grid>
              <label>
                Consulting doctor
                <select name="doctor_id" required>
                  {doctors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
              <Field name="visit_date" label="Visit date" type="date" defaultValue={day} />
            </Grid>
            <small>Tokens are numbered separately for each doctor and day.</small>
          </Form>
        </Modal>
      )}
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
              <td>{r.doctor}</td>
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
                    <a href={'/admin/estimates?patient=' + r.patient_id}>Estimate</a>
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
function PatientForm({ row = {}, close }: { row?: R; close: () => void }) {
  return (
    <Modal title={row.id ? 'Edit patient' : 'Register patient'} close={close}>
      <Form
        label={row.id ? 'Save changes' : 'Register patient'}
        save={async (data) => {
          const p = await api('admin/patients', { ...data, id: row.id }, row.id ? 'PATCH' : 'POST');
          if (row.id) close();
          else navigate('/admin/patients?id=' + p.id);
        }}
      >
        <Grid>
          <Field label="Full name" name="name" row={row} />
          <Field label="Phone" name="phone" type="tel" row={row} />
          <Field label="Age in years" name="age" type="number" min={0} max={125} row={row} />
          <Field label="Sex" name="sex" options={['Undisclosed', 'Female', 'Male', 'Other']} row={row} />
          <Field label="Address" name="address" maxLength={500} row={row} required={false} wide />
          <Field
            label="Allergies and notes"
            name="allergies_notes"
            row={row}
            area
            required={false}
            wide
          />
        </Grid>
      </Form>
    </Modal>
  );
}
function Patients() {
  const [q, search] = useState(''),
    [edit, set] = useState(false);
  const selected = new URLSearchParams(location.search).get('id');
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
          <p>
            <b>Allergies and notes</b> {p.allergies_notes || 'None recorded'}
          </p>
          <div className="tools">
            <a className="btn primary" href={'/admin/appointments?new=1&patient=' + p.id}>
              New token
            </a>
            <a className="btn" href={'/admin/estimates?patient=' + p.id}>
              Estimate
            </a>
            <a className="btn" href={'/admin/billing?patient=' + p.id}>
              New bill
            </a>
          </div>
          {edit && <PatientForm row={p} close={() => set(false)} />}
        </section>
        <section className="panel">
          <h2>Patient history</h2>
          <Table headers={['Date', 'Record', 'Details', 'Amount']} empty={!details.data!.history.length}>
            {details.data!.history.map((r: R) => (
              <tr key={r.type + r.id}>
                <td>{when(r.created_at)}</td>
                <td>{r.type}</td>
                <td>
                  {r.type === 'Visit' && !owner ? (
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
                <a href={'/admin/appointments?new=1&patient=' + r.id}>New token</a>
              </td>
            </tr>
          ))}
        </Table>
      )}
    </section>
  );
}
