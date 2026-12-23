// Netlify Server entry: runs the existing Express + WebSocket backend (server.ts) on Netlify.
// The static frontend in dist/ is served by Netlify's CDN; this server only handles /api and /ws.
import path from 'node:path';
import type { Config } from '@netlify/server';

process.env.NODE_ENV = 'production';
// Only /tmp is writable on Netlify. Durable data lives in Supabase when it is configured.
process.env.ROMIO_DATA_DIR ||= '/tmp/romio-data';
// Only used by `netlify dev`, where the server also receives page routes. In production,
// page routes are rewritten to index.html by netlify.toml and never reach the server.
process.env.ROMIO_DIST_DIR ||= path.resolve(import.meta.dirname, '../../dist');

// Imported after the env setup above; server.ts starts listening on process.env.PORT itself.
await import('../../server.ts');

export const config: Config = {
  path: ['/api/*', '/ws'],
};
