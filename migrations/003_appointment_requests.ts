// One transactional, additive migration. Also works on a previously initialized clinic.
export const requestSchema = `
DO $schema$
BEGIN
  IF to_regclass('public.appointment_requests') IS NULL THEN
    PERFORM pg_advisory_xact_lock(381007, 3);
    IF to_regclass('public.appointment_requests') IS NULL THEN
      ALTER TABLE appointments ADD COLUMN IF NOT EXISTS visit_time time;
      CREATE UNIQUE INDEX IF NOT EXISTS appointments_timed_slot
        ON appointments (doctor_id, visit_date, visit_time)
        WHERE visit_time IS NOT NULL AND status <> 'Cancelled';

      CREATE TABLE appointment_requests (
        id serial PRIMARY KEY,
        submission_id uuid UNIQUE NOT NULL,
        name text NOT NULL, phone text NOT NULL,
        doctor_id integer NOT NULL REFERENCES doctors,
        requested_date date NOT NULL, requested_time time NOT NULL,
        mode text NOT NULL CHECK (mode IN ('in-clinic', 'telehealth')),
        note text NOT NULL DEFAULT '',
        created_at timestamptz NOT NULL DEFAULT now(),
        status text NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Confirmed', 'Declined')),
        appointment_id integer UNIQUE REFERENCES appointments,
        CHECK ((status = 'Confirmed') = (appointment_id IS NOT NULL))
      );
      CREATE UNIQUE INDEX pending_appointment_request
        ON appointment_requests (doctor_id, requested_date, requested_time, phone, lower(name))
        WHERE status = 'Pending';
      CREATE INDEX requests_by_status ON appointment_requests (status, requested_date, requested_time);

      CREATE TABLE appointment_calls (
        id serial PRIMARY KEY,
        request_id integer NOT NULL REFERENCES appointment_requests,
        staff_id integer NOT NULL REFERENCES users,
        outcome text NOT NULL CHECK (outcome IN ('No answer', 'Confirmed', 'Declined')),
        note text NOT NULL DEFAULT '',
        called_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX calls_by_request ON appointment_calls (request_id, id DESC);
    END IF;
  END IF;
END
$schema$;`;
