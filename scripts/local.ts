import { getRequestListener } from '@hono/node-server';
import { createServer, preview, type Plugin } from 'vite';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { config, openLocal } from './database';
import app from '../api/app';
const settings = config();
const { db, close } = await openLocal(settings, '.local/pg');
const api = getRequestListener((req) => app.fetch(req, { ...settings, db, local: true }));
function routes(req: IncomingMessage, res: ServerResponse, next: () => void) {
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(req.headers.host || '')) {
    res.writeHead(403).end();
    return;
  }
  if (/^\/api\//.test(req.url || '')) return api(req, res);
  if (/^\/(login|complaint|admin)([/?]|$)/.test(req.url || ''))
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  next();
}
const plugin: Plugin = {
  name: 'clinic-local',
  configureServer(s) {
    s.middlewares.use(routes);
  },
  configurePreviewServer(s) {
    s.middlewares.use(routes);
  },
};
const options = { port: Number(process.env.PORT || 5173), host: '127.0.0.1', strictPort: true };
const vite = process.argv.includes('--preview')
  ? await preview({ plugins: [plugin], preview: options })
  : await createServer({
      plugins: [plugin],
      server: {
        ...options,
        fs: {
          deny: ['.env', '.env.*', '**/.local/**', '**/.git/**', '**/.dev.vars*', '**/*.{crt,pem}'],
        },
        watch: { ignored: ['**/.local/**'] },
      },
    }).then((s) => s.listen());
vite.printUrls();
console.log('Staff sign-in at /login. Run npm run logins for local credentials.');
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, async () => {
    await vite.close();
    await close();
    process.exit();
  });
