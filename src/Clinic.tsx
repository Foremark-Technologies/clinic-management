import { lazy, Suspense, useEffect, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Phone, MapPin, Clock3, ShieldCheck, LockKeyhole, Eye, EyeOff } from 'lucide-react';
import { clinicDisplayName, clinicWebsite, localWorkspace } from './site';
import {
  api,
  Brand,
  cash,
  categories,
  ComplaintFields,
  context,
  DocumentHead,
  Field,
  Form,
  Modal,
  Print,
  route,
  Table,
  useClinic,
  useLoad,
  when,
  type R,
} from './ui';
import rights from './data/rights.json';
const Staff = lazy(() => import('./Staff'));
type Lang = 'en' | 'mr' | 'hi';
export default function Clinic() {
  const profile = useLoad('public/profile', true);
  const auth = useLoad(route.startsWith('/admin') || route === '/login' ? 'auth/session' : '');
  const user = auth.data?.user;
  useEffect(() => {
    if (profile.data && !route.startsWith('/admin')) {
      const name = clinicDisplayName(profile.data.clinic.name);
      document.title = route === '/login' ? `Staff sign in · ${name}` : name;
    }
    if (!auth.data) return;
    if (!user && route.startsWith('/admin')) location.replace('/login');
    if (user && (route === '/login' || (route === '/admin' && user.role === 'reception')))
      location.replace(user.role === 'owner' ? '/admin' : '/admin/appointments');
  }, [profile.data, auth.data, user]);
  if (!profile.data) return <main className="wrap">{profile.loading}</main>;
  const { clinic, doctors } = profile.data;
  return (
    <context.Provider
      value={{ clinic, doctors, user, owner: user?.role === 'owner', reload: profile.reload }}
    >
      {route.startsWith('/admin') ? (
        <Suspense fallback={<p>Opening clinic…</p>}>{user ? <Staff /> : auth.loading}</Suspense>
      ) : route === '/login' ? (
        <Login />
      ) : (
        <Public />
      )}
    </context.Provider>
  );
}
function Login() {
  const [visible, setVisible] = useState(false);
  return (
    <main className="signin">
      <div>
        <Brand />
        <div>
          <h1>Staff sign in</h1>
          <p>
            {localWorkspace
              ? 'Local demo · Use the credentials from Clinic.cmd.'
              : 'Use your hosted staff account. Local demo passwords are separate.'}
          </p>
          <Form
            label="Sign in"
            save={async (data) => {
              await api('auth/login', data);
              const s = await api('auth/session');
              if (!s.user) throw new Error('Your browser did not keep the session. Allow cookies for this site and try again.');
              location.replace(s.user.role === 'owner' ? '/admin' : '/admin/appointments');
            }}
          >
            <Field label="Login ID" name="login_id" autoComplete="username" autoCapitalize="none" />
            <div className="passwordField">
              <Field label="Password" name="password" type={visible ? 'text' : 'password'}
                maxLength={128} autoComplete="current-password" autoCapitalize="none" spellCheck={false} />
              <button type="button" className="icon" aria-label={visible ? 'Hide password' : 'Show password'}
                onClick={() => setVisible(!visible)}>
                {visible ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </Form>
        </div>
        <a href={clinicWebsite}>
          <ArrowLeft size={16} /> Back to Carely
        </a>
      </div>
      <img src="/images/reception.jpg" alt="Clinic reception" />
    </main>
  );
}
function Public() {
  const { clinic: p } = useClinic();
  const pages = [
    ['/', 'Home'],
    ['/doctors', 'Doctors'],
    ['/rates', 'Rates'],
    ['/patients-rights', 'Patients’ rights'],
    ['/about', 'Contact'],
  ];
  return (
    <>
      <nav className="public no-print">
        <div className="wrap">
          <Brand />
          <div className="links">
            {pages.map(([url, label]) => (
              <a className={route === url ? 'current' : ''} key={url} href={new URL(url, clinicWebsite).href}>
                {label}
              </a>
            ))}
          </div>
          <a className="btn" href="/login">
            <LockKeyhole size={15} /> Staff login
          </a>
        </div>
      </nav>
      <main className="wrap publicMain">
        {route === '/complaint' ? (
          <Complaint />
        ) : route === '/patients-rights' || ['/rates', '/rates/print', '/services'].includes(route) ? (
          <Info />
        ) : ['/', '/doctors', '/about'].includes(route) ? (
          <Home />
        ) : (
          <div className="panel">
            <h1>Page unavailable</h1>
            <a href={clinicWebsite}>Go to clinic home</a>
          </div>
        )}
      </main>
      <footer className="wrap no-print">
        {p.name} · {p.reg_no} · Demonstration only. Use fictional information.
      </footer>
    </>
  );
}
function Home() {
  const { clinic: p, doctors } = useClinic();
  const [cert, show] = useState(false);
  return (
    <>
      {route === '/' && (
        <section className="hero">
          <div>
            <span className="tag">{p.category}</span>
            <h1>{p.name}</h1>
            <p>{p.address}</p>
            <p className="line">
              <Clock3 size={18} />
              {p.timings_json.weekdays} · {p.timings_json.weekend}
            </p>
            <div className="tools">
              <a className="btn primary" href="/rates">
                View service rates <ArrowUpRight size={17} />
              </a>
              <a className="btn" href={'tel:' + p.phone}>
                <Phone size={16} />
                {p.phone}
              </a>
            </div>
            <button className="plain" onClick={() => show(true)}>
              <ShieldCheck size={17} /> Registration {p.reg_no}
            </button>
          </div>
          <img src="/images/consultation.jpg" alt="Clinic consultation" />
        </section>
      )}
      {cert && (
        <Modal title="Sample registration" close={() => show(false)}>
          <h2>{p.name}</h2>
          <p>
            {p.category} · {p.reg_no}
          </p>
          <p>{p.address}</p>
          <p>Fictional registration for demonstration only.</p>
          {p.cert_url && (
            <a href={p.cert_url} target="_blank" rel="noreferrer">
              View certificate
            </a>
          )}
        </Modal>
      )}
      {route !== '/about' && (
        <>
          <h2>Consulting doctors</h2>
          <div className="grid">
            {doctors.map((d) => (
              <article className="doctor panel" key={d.id}>
                {d.photo_url && <img src={d.photo_url} alt="" />}
                <div>
                  <h3>{d.name}</h3>
                  <p>
                    {d.specialty} · {d.qualification}
                  </p>
                  <b>{d.timings}</b>
                  <small>Council registration {d.council_reg_no}</small>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
      {route !== '/doctors' && (
        <section className="contact panel">
          <div>
            <h2>Visit the clinic</h2>
            <p className="line">
              <MapPin size={18} />
              {p.address}
            </p>
            <p>
              {p.timings_json.weekdays} · {p.timings_json.weekend}
            </p>
            <div className="tools">
              <a href={'tel:' + p.phone}>{p.phone}</a>
              <a href={'https://wa.me/91' + p.whatsapp}>WhatsApp</a>
            </div>
          </div>
          {p.kyd_qr_url && <img width="120" alt="Know your doctor QR" src={p.kyd_qr_url} />}
          {p.map_embed_url ? (
            <iframe
              loading="lazy"
              title="Clinic location"
              src={p.map_embed_url}
              referrerPolicy="no-referrer"
            />
          ) : (
            <p className="muted">Sample location · Map available after setup</p>
          )}
        </section>
      )}
    </>
  );
}
function Complaint() {
  const [ticket, set] = useState('');
  return (
    <section className="panel narrow">
      {ticket ? (
        <>
          <h1>Complaint received</h1>
          <p>Keep this reference for follow-up with reception.</p>
          <h2>{ticket}</h2>
        </>
      ) : (
        <>
          <h1>Share a concern</h1>
          <p>Only clinic staff can read your submission. Use fictional details in this demo.</p>
          <Form
            label="Submit complaint"
            save={async (b) => set((await api('public/complaints', b)).ticket_no)}
          >
            <ComplaintFields />
          </Form>
        </>
      )}
    </section>
  );
}
const langs = { en: 'English', mr: 'मराठी', hi: 'हिंदी' };
const copy = {
  en: [
    'Service rates',
    'Patients’ rights',
    'Search services',
    'All',
    'Service',
    'Notes',
    'Charge',
    'Updated',
    'Print',
    'Consultation',
    'Diagnostics / Lab',
    'Procedures',
    'Day-Care / Bed',
  ],
  mr: [
    'सेवा दर',
    'रुग्णांचे हक्क',
    'सेवा शोधा',
    'सर्व',
    'सेवा',
    'टीप',
    'दर',
    'अद्ययावत',
    'छपाई',
    'सल्ला',
    'निदान / प्रयोगशाळा',
    'प्रक्रिया',
    'डे केअर / खाट',
  ],
  hi: [
    'सेवा शुल्क',
    'रोगी के अधिकार',
    'सेवा खोजें',
    'सभी',
    'सेवा',
    'टिप्पणी',
    'शुल्क',
    'अद्यतन',
    'प्रिंट',
    'परामर्श',
    'निदान / लैब',
    'प्रक्रियाएं',
    'डे केयर / बेड',
  ],
};
function Info() {
  const charter = route === '/patients-rights',
    wall = route === '/rates/print';
  const [lang, set] = useState<Lang>('en'),
    [q, search] = useState(''),
    [cat, pick] = useState('');
  const { data, loading } = useLoad(charter ? '' : 'public/rates', true);
  const t = copy[lang];
  const rows: R[] =
    data?.rates.filter(
      (s: R) =>
        (!cat || s.category === cat) &&
        Object.values(s).join(' ').toLowerCase().includes(q.toLowerCase().trim()),
    ) || [];
  return (
    <section className={'panel paper ' + (wall ? 'wall' : '')} lang={lang}>
      <div className="bar no-print">
        <h1>{wall ? 'Wall rate sheet' : t[charter ? 1 : 0]}</h1>
        <div className="tools">
          {!wall && (
            <div className="tabs">
              {(Object.keys(langs) as Lang[]).map((l) => (
                <button key={l} aria-pressed={lang === l} onClick={() => set(l)}>
                  {langs[l]}
                </button>
              ))}
            </div>
          )}
          {charter || wall ? (
            <Print label={t[8]} />
          ) : (
            <a className="btn" href="/rates/print">
              {t[8]} · A4
            </a>
          )}
        </div>
      </div>
      <div className="only-print">
        <DocumentHead title={charter ? t[1] : 'Service rates'} />
      </div>
      {charter ? (
        <ol className="rights">
          {rights.map((r) => (
            <li key={r.number}>
              <h3>{r.title[lang]}</h3>
              <div>{r.description[lang]}</div>
            </li>
          ))}
        </ol>
      ) : (
        loading || (
          <>
            <p>
              {t[7]} {when(data!.updated_at, false)} · INR
            </p>
            {!wall && (
              <div className="bar no-print">
                <div className="tabs">
                  {['', ...categories].map((v, i) => (
                    <button key={v} onClick={() => pick(v)} aria-pressed={cat === v}>
                      {i ? t[i + 8] : t[3]}
                    </button>
                  ))}
                </div>
                <input
                  type="search"
                  aria-label={t[2]}
                  placeholder={t[2]}
                  value={q}
                  onChange={(e) => search(e.target.value)}
                />
              </div>
            )}
            <Table
              headers={wall ? ['English', 'मराठी', 'हिंदी', '₹'] : [t[4], t[5], t[6]]}
              empty={!rows.length}
            >
              {rows.map((s) => (
                <tr key={s.id}>
                  {wall ? (
                    (Object.keys(langs) as Lang[]).map((l) => (
                      <td key={l} lang={l}>
                        {s['name_' + l]}
                        {s['notes_' + l] && <small>{s['notes_' + l]}</small>}
                      </td>
                    ))
                  ) : (
                    <>
                      <td>{s['name_' + lang]}</td>
                      <td>{s['notes_' + lang] || '—'}</td>
                    </>
                  )}
                  <td>
                    <b>{cash(s.rate_inr)}</b>
                  </td>
                </tr>
              ))}
            </Table>
          </>
        )
      )}
    </section>
  );
}
