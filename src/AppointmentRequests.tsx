import { useEffect, useState } from 'react';
import { ChevronDown, Phone, PhoneCall, RefreshCw } from 'lucide-react';
import { api, Field, Form, Grid, Modal, useClinic, useLoad, when, type R } from './ui';
import './appointmentRequests.css';

type VisitRequest = {
  id: number; name: string; phone: string; mode: 'telehealth' | 'in-clinic';
  day: string; time: string; doctor: string; created_at: string;
  status: 'Pending' | 'Confirmed' | 'Declined'; total: number;
  booked_day: string; booked_time: string; token_no: number; token_status: string;
  last_call?: { outcome: string; at: string };
};
type VisitDetails = VisitRequest & {
  note: string;
  calls: { at: string; staff: string; outcome: string; note: string }[];
  matches: { id: number; code: string; name: string; age: number }[] | null;
};
const endpoint = 'admin/appointment-requests';
const visit = (day: string, time: string) => when(day + 'T' + time + ':00+05:30');
const mode = (row: VisitRequest) => row.mode === 'telehealth' ? 'Video' : 'In clinic';

export default function AppointmentRequests() {
  const [open, setOpen] = useState(false);
  const [history, setHistory] = useState(false);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const term = open ? search.trim() : '';
  const [selected, select] = useState<VisitRequest>();
  const detail = useLoad<VisitDetails[]>(selected ? endpoint + '?id=' + selected.id : '');
  const [saved, setSaved] = useState<{ text: string; day?: string }>();
  const { data = [], reload, loading } = useLoad<VisitRequest[]>(
    endpoint + (term ? '/search' : '') +
      (open ? '?summary=1&history=' + Number(history) + '&page=' + page : '?count=1'),
    true, term ? 250 : 0, term,
  );
  const total = data[0]?.total ?? 0;
  useEffect(() => {
    if (!loading && !total && page > 1) setPage(page - 1);
  }, [total, page, loading]);

  function changeTab(value: boolean) {
    setHistory(value);
    setPage(1);
  }

  return (
    <section className="panel callbacks no-print" aria-label="Website requests">
      <div className="bar">
        <button className="plain callbackToggle" aria-expanded={open} onClick={() => {
          if (open) { changeTab(false); setSearch(''); }
          setOpen(!open);
        }}>
          <PhoneCall size={18} /> Website requests
          {!loading && !history && !term && <span>{total} awaiting a call</span>}
          <ChevronDown size={16} />
        </button>
        <button className="plain" aria-label="Refresh website requests" onClick={reload}><RefreshCw size={16} /></button>
      </div>
      {saved && <p role="status">{saved.text}{' '}
        {saved.day && <a href={'/admin/appointments?date=' + saved.day}>View queue</a>}
      </p>}
      {open && <>
        <div className="bar callbackTabs">
          <div className="tabs">
            <button aria-pressed={!history} onClick={() => changeTab(false)}>Needs a call</button>
            <button aria-pressed={history} onClick={() => changeTab(true)}>Resolved</button>
          </div>
          <input type="search" aria-label="Find a website request" placeholder="Search by name or phone"
            maxLength={120} value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} />
          <small>All dates · India time</small>
        </div>
      </>}
      {loading || (open && <>
        {!total && <p>{term ? 'No matching requests in this tab.' : history ? 'No resolved requests yet.' : 'No calls waiting.'}</p>}
        {data.map(row => (
          <div className="callbackRow" key={row.id}>
            <div><strong>{row.name}</strong><small>
              <a href={'tel:+91' + row.phone}><Phone size={13} /> {row.phone}</a>
            </small></div>
            <div>{visit(row.day, row.time)}<small>{row.doctor} · {mode(row)}</small></div>
            <div>{history ? row.status : row.last_call?.outcome || 'New request'}
              <small>{row.token_no ? '#' + row.token_no + ' · ' + visit(row.booked_day, row.booked_time) + ' · ' + row.token_status
                : row.last_call ? 'Last call ' + when(row.last_call.at) : 'Received ' + when(row.created_at)}</small>
            </div>
            <button onClick={() => { select(row); setSaved(undefined); }}>
              {history ? 'View record' : 'Record call'}
            </button>
          </div>
        ))}
        {total > 20 && <div className="tools">
          {page > 1 && <button onClick={() => setPage(page - 1)}>Previous</button>}
          Page {page} of {Math.ceil(total / 20)}
          {page * 20 < total && <button onClick={() => setPage(page + 1)}>Next</button>}
        </div>}
      </>)}
      {selected && !detail.data?.[0] && <Modal title="Website request" close={() => select(undefined)}>
        {detail.loading || <p>Request no longer available.</p>}
      </Modal>}
      {selected && detail.data?.[0] && <CallRecord row={detail.data[0]} close={() => select(undefined)}
        onSaved={(result,day) => {
          setSaved(result.token_no ? { text: 'Confirmed · Token #' + result.token_no + ' for ' + selected.name + '.', day }
            : { text: result.outcome === 'Declined' ? 'Declined visit recorded.' : 'Call recorded. Request kept open.' });
          select(undefined);
          reload();
        }} />}
    </section>
  );
}

function CallRecord({ row, close, onSaved }: {
  row: VisitDetails; close: () => void; onSaved: (result: R, day: string) => void;
}) {
  const { clinic } = useClinic();
  const [outcome, setOutcome] = useState('');
  const [patient, setPatient] = useState(row.matches?.length ? '' : 'new');
  const confirm = outcome === 'Confirmed';
  return <Modal title={row.status === 'Pending' ? 'Record a phone call' : 'Request record'} close={close}>
    <div className="callbackDetail">
      <div className="bar"><strong>{row.name}</strong>
        <a href={'tel:+91' + row.phone}><Phone size={15} /> {row.phone}</a>
      </div>
      Requested {visit(row.day, row.time)} IST
      <small>{row.doctor} · {mode(row)} · Received {when(row.created_at)}</small>
      {row.note && <p>{row.note}</p>}
      {row.token_no && <p>Agreed {visit(row.booked_day, row.booked_time)} · Token #{row.token_no} · {row.token_status}</p>}
    </div>
    {row.calls.map((call, index) => <div key={index} className="callEntry">
      <strong>{call.outcome}</strong> · {call.staff} · {when(call.at)}
      {call.note && <small>{call.note}</small>}
    </div>)}
    {row.status === 'Pending' && <Form
      label={confirm ? 'Confirm and issue token' : 'Save call'}
      cancel={close}
      save={async fields => {
        const result = await api(endpoint, { ...fields, id: row.id,
          patient_id: confirm && patient !== 'new' ? patient : null });
        onSaved(result, fields.visit_date);
      }}>
      <Grid>
        <label className="wide">Call outcome
          <select name="outcome" required value={outcome} onChange={e => setOutcome(e.target.value)}>
            <option value="">Choose what happened</option>
            <option value="Confirmed">Patient confirmed by phone</option>
            <option value="No answer">No answer · call again</option>
            <option value="Declined">Patient declined · close request</option>
          </select>
        </label>
        {confirm && <>
          <Field label="Agreed date" name="visit_date" type="date" min={clinic.today} defaultValue={row.day} />
          <Field label="Agreed time (IST)" name="visit_time" type="time" defaultValue={row.time} />
          {!!row.matches?.length && <label className="wide">Verify who is visiting
            <select required value={patient} onChange={e => setPatient(e.target.value)}>
              <option value="">Choose the patient after checking by phone</option>
              {row.matches.map(p => <option key={p.id} value={p.id}>{p.name} · {p.age}y · {p.code}</option>)}
              <option value="new">Register a different patient</option>
            </select>
          </label>}
          {patient === 'new' && <>
            <small className="wide">Register {row.name} with the details collected on the call.</small>
            <Field label="Age" name="age" type="number" min={0} max={125} />
            <Field label="Sex" name="sex" options={['Undisclosed','Female','Male','Other']} defaultValue="Undisclosed" />
          </>}
        </>}
        <Field label="Call notes (optional)" name="note" maxLength={500} required={false} area wide />
      </Grid>
    </Form>}
  </Modal>;
}
