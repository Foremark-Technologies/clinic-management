# Clinic management demo

A standalone single-clinic application for testing appointment queues, patient records, visit documents, estimates, invoices, published rates and complaint handling. Use fictional data only. This demo is independent of any existing public clinic website.

## Local development

Use Node.js 24. Run `npm ci`, then `npm run dev`. Open [staff sign-in](http://127.0.0.1:5173/login). Run `npm run logins` in another terminal to display the locally generated credentials. On Windows, `Clinic.cmd` can start the server and show the local logins.

The local server uses PGlite. Keep the generated `.local` directory private and run only one local instance per database. Sample appointments belong to the day of initialization in India Standard Time. The owner sees the overview and controls prices, clinical notes and staff permissions. Reception starts with the appointment queue.

## Tests and build

Run `npm test` to run the integration suite with a temporary PostgreSQL database. Run `npm run build` to check the TypeScript targets and build the static site into `dist`. Run `npm run preview` with the development server stopped to check the built site locally.

## Hosting

Use Cloudflare Pages with the repository root, build command `npm run build` and output directory `dist`. The Pages Function under `functions/api` connects to Neon through the serverless HTTP driver. Use separate secrets and databases for production and previews.

For a new empty demo database, inject `DATABASE_URL`, `SESSION_SECRET`, `CSRF_SECRET`, `DEMO_OWNER_LOGIN`, `DEMO_OWNER_PASS`, `DEMO_RECEPTION_LOGIN` and `DEMO_RECEPTION_PASS` into a trusted setup process. Use distinct random secrets of at least 32 characters and unique credentials. Set `INIT_EMPTY_DEMO=yes` for that process only, then run `npm run db:setup` once. Use the matching first three values as encrypted Pages runtime secrets. Keep the session secret stable because it is also used for password verification.

Never commit credentials or database exports. Confirm the correct database and verify both staff roles before sharing a demo. No real payments or messaging integrations are included.
