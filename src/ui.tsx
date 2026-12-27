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
import { Activity, Printer, X } from 'lucide-react';
import { clinicDisplayName, clinicWebsite } from './site';
export type R = Record<string, any>;
export const route = location.pathname.replace(/\/+$/, '') || '/';
export const params = new URLSearchParams(location.search);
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
export async function api<T = R>(path: string, body?: R, method = body ? 'POST' : 'GET'): Promise<T> {
  const resp = await fetch('/api/' + path, {
    method,
    headers: body ? { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const value = await resp.json().catch(() => ({ error: 'The clinic API is unavailable.' }));
  if (resp.status === 401 && route.startsWith('/admin')) location.replace('/login');
  if (!resp.ok || value.error) throw new Error(value.error || 'Could not complete this request.');
  if (value.csrf) csrf = value.csrf;
  return value;
}
export function useLoad<T = R>(path: string, live = false) {
  const [result, set] = useState<{ url: string; data?: T; error?: string }>({ url: '' });
  const [rev, tick] = useState(0);
  const reload = useCallback(() => tick((n) => n + 1), []);
  useEffect(() => {
    if (!path) return;
    let active = true;
    const refresh = () =>
      api<T>(path)
        .then((data) => {
          if (active) set({ url: path, data });
        })
        .catch((e) => {
          if (active) set({ url: path, error: e.message });
        });
    refresh();
    const onFocus = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    if (live) window.addEventListener('focus', onFocus);
    const timer = live ? setInterval(onFocus, 30000) : undefined;
    const channel = live && 'BroadcastChannel' in window ? new BroadcastChannel('clinic-changes') : null;
    if (channel) channel.onmessage = refresh;
    return () => {
      active = false;
      clearInterval(timer);
      channel?.close();
      window.removeEventListener('focus', onFocus);
    };
  }, [path, rev, live]);
  const { data, error } = result.url === path ? result : { data: undefined, error: undefined };
  return {
    data,
    reload,
    loading: !data ? (
      error ? (
        <div role="alert">
          {error} <button onClick={reload}>Retry</button>
        </div>
      ) : (
        <p className="muted" role="status">
          Loading…
        </p>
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
export function Status({ s }: { s: string }) {
  return <span className={'tag ' + s.replace(/ /g, '')}>{s}</span>;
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
export function PatientSelect({ initial }: { initial?: number }) {
  const { data = [], loading } = useLoad<R[]>('admin/patients');
  const [q, search] = useState(''),
    [selected, set] = useState(initial || '');
  if (loading) return loading;
  return (
    <div className="split">
      <label>
        Find patient
        <input
          type="search"
          placeholder="Name, phone or patient code"
          value={q}
          onChange={(e) => {
            search(e.target.value);
            set('');
          }}
        />
      </label>
      <label>
        Patient
        <select name="patient_id" required value={selected} onChange={(e) => set(e.target.value)}>
          <option value="">Select a patient</option>
          {data
            .filter((p) =>
              [p.name, p.phone, p.patient_code].join(' ').toLowerCase().includes(q.trim().toLowerCase()),
            )
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.patient_code}
              </option>
            ))}
        </select>
      </label>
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
