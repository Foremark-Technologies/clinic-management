# Clinic management — integration working copy

This is a single-clinic management application under development, **not ready for real patient data or deployment**. The public website integration is being developed separately; verify hosted URLs, permissions and the complete integration before release.

## Appointment requests

Open **Appointments → Website requests** as reception or owner. Call the patient using the displayed number, then select **Record call**. No answer keeps the request open. Declining closes it. Confirming records the agreed date and time in India, links or registers the patient and issues one booked token. **Resolved** shows the call history. No calls or messages are sent automatically.

The booking form on Carely uses the public doctor IDs. Only the Carely production and dev preview origins, plus local sites during local testing, may submit cross-origin requests. Use fictional details only.

The additive migration in `migrations/003_appointment_requests.ts` runs during local startup and database setup. Existing hosted databases apply it on the first queue or request access. It adds two tables and a nullable visit time. Existing untimed appointments retain their tokens.

Use the name or callback number to find a request under **Needs a call** or **Resolved**. An identical submission can be retried safely. If a retry conflicts with a request already on file, the website asks the visitor to call reception. Staff can agree a new appointment time during that call.

Run `npm test` to check request handling, confirmation conflicts, search, pagination and response sizes against a disposable local database. The tests generate their own fictional records and leave the clinic database alone.

## Changes in this package

- Patient search and registration within New token; matching results, optional age/sex narrowing and last-doctor suggestion. New token opened from Patients remains there until submitted. Estimates are hidden in the interface; existing estimate records and API are retained.
- Itemised billing with local PDF, recent patients on the right in New bill, and voiding limited to outstanding bills. Paid bills require a separate payment reversal process that is not implemented.
- Register complaint terminology and reception restrictions around patient allergy notes.
- Preserves the repository's newer public-doctor APIs, doctor administration, website-facing features, translations and migrations.

## Local setup

Use Node.js 24. Run `npm ci`, then `npm run dev`. Local development uses a private PGlite database in `.local/`; `npm run logins` displays locally generated development credentials. A newly created local database contains an unconfigured clinic profile, no patients, doctors, services or financial records, and two generated local accounts. Configure the clinic profile, doctors and rates to exercise workflows using fictional data. Existing databases are **not purged** by this package. Do not commit `.local/` or enter real data.

The explicitly guarded `npm run db:setup` is for a separate **empty** database only; it does not clean or migrate an existing database. Review `scripts/setup.ts` and `scripts/database.ts` and provide the required unique credentials and secrets securely. No production database has been configured or tested by this package.

`npm run build` runs type checks and builds the static app. At the requester's direction, fictional seed records and the upstream automated test suite have been removed from this delivered copy. Restore and update independent tests before release. Invoices and PDFs are marked demonstration-only and are not valid financial documents.

## Review before use

Complete security, privacy, clinical, operational, hosting and legal reviews before any real use. Confirm both hosted URLs and the website integration. Latest upstream rate-card translation can send entered text to external providers; review data handling, consent, confidentiality and translation accuracy, and do not enter patient information there. Never commit secrets or database exports.
