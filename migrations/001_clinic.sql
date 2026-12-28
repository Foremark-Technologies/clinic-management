-- Run once on an empty Postgres branch. All business dates use India Standard Time.
CREATE FUNCTION clinic_today() RETURNS date LANGUAGE sql STABLE AS $$
 SELECT (current_timestamp AT TIME ZONE 'Asia/Kolkata')::date
$$;
CREATE TABLE clinic_profile(
 id smallint PRIMARY KEY CHECK (id=1), name text NOT NULL, category text NOT NULL, reg_no text NOT NULL,
 cert_url text DEFAULT '', kyd_qr_url text DEFAULT '', address text NOT NULL, phone text NOT NULL,
 whatsapp text NOT NULL, map_embed_url text DEFAULT '', timings_json jsonb NOT NULL, updated_at timestamptz DEFAULT now()
);
CREATE TABLE users(
 id serial PRIMARY KEY, name text NOT NULL, login_id text UNIQUE NOT NULL, password_hash text NOT NULL,
 role text NOT NULL CHECK(role IN ('owner','reception')), is_active boolean NOT NULL DEFAULT true, created_at timestamptz DEFAULT now()
);
CREATE TABLE sessions(id text PRIMARY KEY, user_id int NOT NULL REFERENCES users, expires timestamptz NOT NULL);
CREATE TABLE requests(bucket text PRIMARY KEY, since timestamptz NOT NULL, hits int NOT NULL);
CREATE TABLE doctors(
 id serial PRIMARY KEY,name text NOT NULL,slug text DEFAULT '',qualification text NOT NULL,council_reg_no text NOT NULL,
 specialty text NOT NULL,timings text NOT NULL,photo_url text DEFAULT '',experience text DEFAULT '',
 languages text DEFAULT 'English',consultation_fee text DEFAULT '₹500',bio text DEFAULT '',
 focus_areas text DEFAULT '',is_active boolean NOT NULL DEFAULT true,sort_order int DEFAULT 0
);
CREATE TABLE services(
 id serial PRIMARY KEY,category text NOT NULL CHECK(category IN ('Consultation','Diagnostics / Lab','Procedures','Day-Care / Bed')),
 name_en text NOT NULL,name_mr text NOT NULL,name_hi text NOT NULL,
 rate_inr numeric(10,2) NOT NULL CHECK(rate_inr>=0), notes_en text DEFAULT '', notes_mr text DEFAULT '',notes_hi text DEFAULT '',
 is_active boolean NOT NULL DEFAULT true,updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE rate_audit_logs(
 id serial PRIMARY KEY,service_id int NOT NULL REFERENCES services, changed_by int NOT NULL REFERENCES users,
 old_rate numeric(10,2),new_rate numeric(10,2) NOT NULL,was_active boolean,is_active boolean NOT NULL, changed_at timestamptz DEFAULT now()
);
CREATE TABLE counters(key text PRIMARY KEY, value integer NOT NULL);
CREATE FUNCTION allocate(k text) RETURNS integer LANGUAGE sql VOLATILE AS $$
 INSERT INTO counters VALUES(k,1) ON CONFLICT (key) DO UPDATE SET value=counters.value+1 RETURNING value
$$;
CREATE FUNCTION numbered(k text) RETURNS text LANGUAGE sql VOLATILE AS $$
 SELECT k||lpad(n,greatest(4,length(n)),'0') FROM (SELECT allocate(k)::text n) t
$$;
CREATE FUNCTION financial_year() RETURNS text LANGUAGE sql STABLE AS $$
 SELECT 'FY'||to_char(clinic_today()-interval '3 months','YY')||'-'||to_char(clinic_today()+interval '9 months','YY')||'/'
$$;
CREATE TABLE patients(
 id serial PRIMARY KEY,patient_code text UNIQUE NOT NULL DEFAULT numbered('PT-'),name text NOT NULL,phone text NOT NULL,
 age int NOT NULL CHECK(age BETWEEN 0 AND 125),sex text NOT NULL,address text,allergies_notes text,created_at timestamptz DEFAULT now()
);
CREATE INDEX patients_phone ON patients(phone);
CREATE TABLE appointments(
 id serial PRIMARY KEY, patient_id int NOT NULL REFERENCES patients,doctor_id int NOT NULL REFERENCES doctors,
 token_no int NOT NULL,visit_date date NOT NULL,status text NOT NULL CHECK(status IN ('Booked','Waiting','In Consultation','Completed','Cancelled')),
 created_at timestamptz DEFAULT now(),UNIQUE(visit_date,doctor_id,token_no)
);
CREATE FUNCTION new_token(p int,d int,dt date,st text DEFAULT 'Booked') RETURNS appointments LANGUAGE sql AS $$
 INSERT INTO appointments(patient_id,doctor_id,token_no,visit_date,status)
 VALUES(p,d,allocate('queue/'||to_char(dt,'YYYYMMDD')||'/'||d),dt,st) RETURNING *
$$;
CREATE TABLE visits(
 id serial PRIMARY KEY,appointment_id int UNIQUE NOT NULL REFERENCES appointments,patient_id int NOT NULL REFERENCES patients,
 doctor_id int NOT NULL REFERENCES doctors,vitals_json jsonb NOT NULL, diagnosis text NOT NULL, rx_json jsonb NOT NULL,
 follow_up date, discharge_summary text, created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now()
);
CREATE TABLE estimates(
 id serial PRIMARY KEY, estimate_no text NOT NULL UNIQUE DEFAULT numbered('EST-'),patient_id int NOT NULL REFERENCES patients,
 items_json jsonb NOT NULL,total_inr numeric(10,2) NOT NULL CHECK(total_inr>=0),consented_at timestamptz,created_at timestamptz DEFAULT now()
);
CREATE TABLE invoices(
 id serial PRIMARY KEY,invoice_no text NOT NULL UNIQUE DEFAULT numbered(financial_year()),patient_id int NOT NULL REFERENCES patients,
 items_json jsonb NOT NULL,misc_amount numeric(10,2) NOT NULL DEFAULT 0 CHECK(misc_amount>=0),misc_note text NOT NULL DEFAULT '',
 discount_inr numeric(10,2) NOT NULL DEFAULT 0 CHECK(discount_inr>=0),total_inr numeric(10,2) NOT NULL CHECK(total_inr>=0),
 payment_mode text CHECK(payment_mode IN ('Cash','UPI','Card')),status text NOT NULL CHECK(status IN ('Paid','Due','Void')),
 created_at timestamptz NOT NULL DEFAULT now(), paid_at timestamptz,void_reason text,voided_by int REFERENCES users,voided_at timestamptz,
 CHECK(misc_amount=0 OR length(trim(misc_note))>0),
 CHECK(status!='Paid' OR (payment_mode IS NOT NULL AND paid_at IS NOT NULL)),
 CHECK(status!='Void' OR (voided_by IS NOT NULL AND length(trim(coalesce(void_reason,'')))>0))
);
CREATE TABLE complaints(
 id serial PRIMARY KEY,ticket_no text UNIQUE NOT NULL DEFAULT numbered('CMP-'),patient_name text NOT NULL,phone text NOT NULL,
 category text NOT NULL CHECK(category IN ('Billing','Delay','Staff','Records','Other')),summary text NOT NULL,
 source text NOT NULL DEFAULT 'QR', status text NOT NULL DEFAULT 'Open' CHECK(status IN ('Open','In Progress','Resolved')),
 resolution_note text NOT NULL DEFAULT '',created_at timestamptz NOT NULL DEFAULT now(),resolved_at timestamptz
);
CREATE INDEX complaints_date ON complaints(created_at);
CREATE INDEX invoices_patient ON invoices(patient_id);
CREATE INDEX estimates_patient ON estimates(patient_id);
CREATE INDEX visits_patient ON visits(patient_id);

-- Resolve and lock each service in a single transaction with the document insert.
CREATE FUNCTION issue_document(kind text, patient int, lines jsonb, misc numeric, note text, discount numeric, mode text)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
 s services%rowtype;
 item jsonb;
 snapshot jsonb := '[]';
 qty int;
 total numeric(10,2) := 0;
 result jsonb;
BEGIN
 IF jsonb_array_length(lines) NOT BETWEEN 1 AND 40 THEN RAISE EXCEPTION 'Invalid items'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(lines) ORDER BY (value->>'service_id')::int LOOP
   SELECT * INTO s FROM services WHERE id=(item->>'service_id')::int AND is_active FOR SHARE;
   IF NOT FOUND THEN RAISE EXCEPTION 'Inactive service'; END IF;
   IF (item->>'expected')::numeric IS DISTINCT FROM s.rate_inr AND item->>'expected' IS NOT NULL THEN
     RAISE EXCEPTION 'Rate mismatch';
   END IF;
   qty := (item->>'qty')::integer;
   IF qty NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Invalid quantity'; END IF;
   snapshot := snapshot || jsonb_build_object('service_id',s.id,'name',s.name_en,'rate_inr',s.rate_inr,'qty',qty);
   total := total+s.rate_inr*qty;
 END LOOP;
 IF kind='estimates' THEN
   INSERT INTO estimates(patient_id,items_json,total_inr) VALUES(patient,snapshot,total) RETURNING to_jsonb(estimates) INTO result;
 ELSIF kind='invoices' THEN
   IF total+misc<discount THEN RAISE EXCEPTION 'Excess discount'; END IF;
   INSERT INTO invoices(patient_id,items_json,total_inr,misc_amount,misc_note,discount_inr,payment_mode,status,paid_at)
   VALUES(patient,snapshot,total+misc-discount,misc,note,discount,mode,CASE WHEN mode IS NULL THEN 'Due' ELSE 'Paid' END,
   CASE WHEN mode IS NOT NULL THEN now() END) RETURNING to_jsonb(invoices) INTO result;
 ELSE RAISE EXCEPTION 'Invalid document'; END IF;
 RETURN result;
END $$;
