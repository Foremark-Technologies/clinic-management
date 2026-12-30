import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type FormEvent,
  type InputHTMLAttributes,
} from 'react';
import {
  Activity, Ban, CalendarDays, Check, Clock3, Inbox, Minus, PenLine,
  Printer, Stethoscope, X, type LucideIcon,
} from 'lucide-react';
import { clinicDisplayName, clinicWebsite } from './site';
export type R = Record<string, any>;
export const route = location.pathname.replace(/\/+$/, '') || '/';
export const categories = ['Consultation', 'Diagnostics / Lab', 'Procedures', 'Day-Care / Bed'];
export const context = createContext<{
  clinic: R;
  doctors: R[];
  user: R;
  owner: boolean;
  reload: () => void;
}>({ clinic: {}, doctors: [], user: {}, owner: false, reload: () => {} });
export const useClinic = () => useContext(context);
export const cash = (n: unknown) =>
  Number(n).toLocaleString('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
export const when = (s: string, time = true) =>
  s
    ? new Date(s).toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        ...(time ? { hour: 'numeric', minute: '2-digit' } : {}),
      })
    : '—';
let csrf = '';
export async function api<T = R>(path: string, body?: R, method = body ? 'POST' : 'GET', signal?: AbortSignal): Promise<T> {
  const resp = await fetch('/api/' + path, {
    method,
    signal,
    headers: body ? { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const value = await resp.json().catch(() => ({ error: 'The clinic API is unavailable.' }));
  if (resp.status === 401 && route.startsWith('/admin')) location.replace('/login');
  if (!resp.ok || value.error) throw new Error(value.error || 'Could not complete this request.');
  if (value.csrf) csrf = value.csrf;
  return value;
}
export function useLoad<T = R>(path: string, live = false, delay = 0, term = '') {
  const key = JSON.stringify([path,term]);
  const [result, set] = useState<{ url: string; data?: T; error?: string }>({ url: '' });
  const [rev, tick] = useState(0);
  const reload = useCallback(() => tick((n) => n + 1), []);
  useEffect(() => {
    if (!path) {
      set(previous => previous.url ? { url: '' } : previous);
      return;
    }
    let active = true;
    let request: AbortController | undefined;
    async function refresh() {
      if (!active) return;
      request?.abort();
      const controller = new AbortController();
      request = controller;
      try {
        const data = await api<T>(path, term ? { q:term } : undefined, term ? 'POST' : 'GET', controller.signal);
        if (!controller.signal.aborted) set({ url: key, data });
      } catch (e) {
        if (!controller.signal.aborted) set({ url: key, error: (e as Error).message });
      } finally {
        if (request === controller) request = undefined;
      }
    }
    // A transient mount can disappear before the browser sends the request.
    const start = delay ? setTimeout(refresh, delay) : undefined;
    if (!delay) queueMicrotask(refresh);
    const onFocus = () => {
      if (document.visibilityState === 'visible' && !request) refresh();
    };
    if (live) window.addEventListener('focus', onFocus);
    const timer = live ? setInterval(onFocus, 30000) : undefined;
    const channel = live && 'BroadcastChannel' in window ? new BroadcastChannel('clinic-changes') : null;
    if (channel) channel.onmessage = refresh;
    return () => {
      active = false;
      clearTimeout(start);
      request?.abort();
      clearInterval(timer);
      channel?.close();
      window.removeEventListener('focus', onFocus);
    };
  }, [path, rev, live, delay, term, key]);
  const { data, error } = result.url === key ? result : { data: undefined, error: undefined };
  return {
    data,
    reload,
    loading: path && !data ? (
      error ? (
        <div role="alert">
          {error} <button onClick={reload}>Retry</button>
        </div>
      ) : (
        <div className="requestProgress" role="status">
          <span>Loading…</span>
        </div>
      )
    ) : null,
  };
}
export function broadcast() {
  if ('BroadcastChannel' in window) {
    const channel = new BroadcastChannel('clinic-changes');
    channel.postMessage('refresh');
    channel.close();
  }
}
export function Brand() {
  const { clinic } = useClinic();
  return (
    <a href={clinicWebsite} className="brand" aria-label="Carely Health Clinic website">
      <span className="mark">
        <Activity size={24} strokeWidth={2.6} />
      </span>
      <span>{clinicDisplayName(clinic.name)}</span>
    </a>
  );
}
export function Form({
  save,
  children,
  label = 'Save',
  cancel,
}: {
  save: (data: R) => Promise<unknown>;
  children?: ReactNode;
  label?: string;
  cancel?: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await save(Object.fromEntries(new FormData(e.currentTarget)));
      broadcast();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit}>
      {children}
      {error && <div role="alert">{error}</div>}
      <div className="actions">
        {cancel && (
          <button type="button" onClick={cancel}>
            Cancel
          </button>
        )}
        <button className="primary" disabled={busy}>
          {busy ? (label === 'Sign in' ? 'Signing in…' : 'Saving…') : label}
        </button>
      </div>
    </form>
  );
}
type FieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  name: string;
  row?: R;
  options?: string[];
  area?: boolean;
  wide?: boolean;
};
export function Field({
  label,
  name,
  row = {},
  options,
  area,
  wide,
  required = true,
  ...rest
}: FieldProps) {
  const init = {
    name,
    required,
    defaultValue: rest.value === undefined ? (row[name] ?? rest.defaultValue ?? '') : undefined,
  };
  return (
    <label className={wide ? 'wide' : ''}>
      {label}
      {area ? (
        <textarea {...init} rows={3} maxLength={rest.maxLength ?? 1500} />
      ) : options ? (
        <select {...init}>
          {options.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      ) : (
        <input {...init} maxLength={120} {...rest} />
      )}
    </label>
  );
}
export function Modal({
  title,
  close,
  children,
  large = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  large?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog aria-label={title} ref={ref} onCancel={close} className={large ? 'large' : ''}>
      <div className="bar">
        <h2>{title}</h2>
        <button aria-label="Close" className="icon" onClick={close}>
          <X size={18} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Grid({ children }: { children: ReactNode }) {
  return <div className="grid">{children}</div>;
}
export function Print({ label = 'Print / Save PDF' }: { label?: string }) {
  return (
    <button type="button" className="no-print" onClick={() => window.print()}>
      <Printer size={16} />
      {label}
    </button>
  );
}
export function DocumentHead({ title }: { title: string }) {
  const { clinic: p } = useClinic();
  return (
    <header className="paperHead">
      <div>
        <h2>{p.name}</h2>
        <div>
          {p.address} · {p.phone}
        </div>
        <div>Registration {p.reg_no} · Demo document</div>
      </div>
      <h2>{title}</h2>
    </header>
  );
}
const statusIcons: Partial<Record<string, LucideIcon>> = {
  Booked: CalendarDays,
  Waiting: Clock3,
  'In Consultation': Stethoscope,
  Completed: Check,
  Cancelled: Ban,
  Paid: Check,
  Due: Clock3,
  Void: Ban,
  Open: Inbox,
  'In Progress': Clock3,
  Resolved: Check,
  Active: Check,
  Inactive: Minus,
  Published: Check,
  Signed: PenLine,
  Pending: Clock3,
};

export function Status({ s }: { s: string }) {
  const Icon = statusIcons[s];
  return (
    <span className="recordStatus" data-status={s}>
      {Icon && <Icon aria-hidden="true" size={15} strokeWidth={Icon === Check ? 2.5 : 1.8} />}
      {s === 'In Consultation' ? 'In consultation' : s === 'In Progress' ? 'In progress' : s}
    </span>
  );
}
export function Table({
  headers,
  children,
  empty = false,
}: {
  headers: string[];
  children: ReactNode;
  empty?: boolean;
}) {
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            {headers.map((h, i) => (
              <th key={i}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {empty ? (
            <tr>
              <td className="empty" colSpan={headers.length}>
                No records to show.
              </td>
            </tr>
          ) : (
            children
          )}
        </tbody>
      </table>
    </div>
  );
}
export function PageNav({ page, setPage, rows }: {
  page: number; setPage: (value: number) => void; rows: R[];
}) {
  if (page === 1 && !rows[0]?.more) return null;
  return <div className="actions no-print">
    {page > 1 && <button type="button" onClick={() => setPage(page - 1)}>Previous</button>}
    <span aria-live="polite">Page {page}</span>
    {rows[0]?.more && <button type="button" onClick={() => setPage(page + 1)}>Next</button>}
  </div>;
}
export function PatientSelect({ initial }: { initial?: number }) {
  const { data = [], loading } = useLoad<R[]>('admin/patients?limit=8');
  const [q, search] = useState('');
  const [selected, set] = useState(initial ? String(initial) : '');
  const [showMore, setShowMore] = useState(false);
  const term = q.trim();
  const target = term ? 'admin/patients/search'
    : initial && selected === String(initial) ? 'admin/patients?id=' + initial : '';
  const results = useLoad<R[]>(target, false, term ? 250 : 0, term);
  const filtered = term ? results.data ?? [] : [...(results.data ?? []), ...data.filter(
    p => !results.data?.some(match => match.id === p.id))];
  if (loading) return loading;
  return (
    <div className="billing-patient-picker">
      <div className="billing-patient-fields">
        <label>Find patient<input type="search" maxLength={120} placeholder="Name, phone or patient ID" value={q} onChange={(e) => {search(e.target.value); set('')}} /></label>
        <label>Select patient<select name="patient_id" required value={selected} onChange={(e) => set(e.target.value)}><option value="">Choose patient</option>{filtered.map(p => <option key={p.id} value={p.id}>{p.name} · {p.patient_code}</option>)}</select></label>
      </div>
      {results.loading || (term && !filtered.length ? <small>No matching patients. Check the name, phone or patient ID.</small>
        : term && filtered[0]?.more && <small>Showing the first 25 matches. Narrow your search to see others.</small>)}
      <div className="billing-recent" role="region" aria-label="Recent patients">
        <div className="billing-recent-header"><div><strong>Recent patients</strong><small>Select a patient, or use the search.</small></div></div>
        <div className="billing-recent-list">{data.slice(0, showMore ? 8 : 3).map(p => <button type="button" key={p.id} aria-pressed={selected === String(p.id)} className={'billing-recent-patient' + (selected === String(p.id) ? ' selected' : '')} onClick={() => {search(''); set(String(p.id))}}>
          <span className="billing-recent-person"><strong>{p.name}</strong><small>{p.phone} · {p.patient_code}</small></span>
          <span className="billing-recent-meta">{selected === String(p.id) ? 'Selected' : p.last_visit ? when(p.last_visit,false) : 'No visits'}</span>
        </button>)}{!data.length && <p>No recent patients yet.</p>}</div>
        {data.length > 3 && <button type="button" className="billing-recent-toggle" onClick={() => setShowMore(!showMore)}>{showMore ? 'Show fewer' : 'Show more recent patients'}</button>}
      </div>
    </div>
  );
}
export function ComplaintFields() {
  return (
    <Grid>
      <Field name="patient_name" label="Patient or relative name" />
      <Field name="phone" label="Phone" type="tel" />
      <Field
        name="category"
        label="Category"
        options={['Billing', 'Delay', 'Staff', 'Records', 'Other']}
        wide
      />
      <Field label="What happened?" name="summary" maxLength={2000} area wide />
    </Grid>
  );
}
