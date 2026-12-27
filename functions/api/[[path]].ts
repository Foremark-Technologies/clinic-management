import app from '../../api/app';
import { neonDB, type Secrets } from '../../api/core';

type Bindings = Secrets & { DATABASE_URL: string };
export function onRequest({ request, env }: { request: Request; env: Bindings }) {
  if (
    !env.DATABASE_URL ||
    !env.SESSION_SECRET ||
    env.SESSION_SECRET.length < 32 ||
    !env.CSRF_SECRET ||
    env.CSRF_SECRET.length < 32 ||
    env.SESSION_SECRET === env.CSRF_SECRET
  ) {
    return Response.json(
      { error: 'Missing clinic configuration.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  return app.fetch(request, { ...env, db: neonDB(env.DATABASE_URL) });
}
