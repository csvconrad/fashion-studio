import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { createAi } from './ai.ts';
import { createApp } from './app.ts';
import { openDb } from './db.ts';

const password = process.env.APP_PASSWORD;
const secret = process.env.SESSION_SECRET;
if (!password || !secret) {
  console.error('APP_PASSWORD and SESSION_SECRET must be set (see .env.example).');
  process.exit(1);
}

const dataDir = resolve(process.env.DATA_DIR ?? './data');
const filesDir = join(dataDir, 'files');
mkdirSync(filesDir, { recursive: true });

const ai = createAi();
const app = createApp({ db: openDb(join(dataDir, 'atelier.db')), filesDir, password, secret, ai });

// In production the server also serves the built interface.
const webRoot = resolve('./dist');
const indexFile = join(webRoot, 'index.html');
if (existsSync(indexFile)) {
  const indexHtml = readFileSync(indexFile, 'utf8');
  app.use('*', serveStatic({ root: './dist' }));
  app.get('*', (c) => c.html(indexHtml));
}

const port = Number(process.env.PORT ?? 3000);
// HOST limits who can reach the port: 127.0.0.1 behind a reverse proxy. Unset, every interface listens.
serve({ fetch: app.fetch, port, hostname: process.env.HOST || undefined }, () => {
  console.log(`Atelier de Mode: http://localhost:${port} (data in ${dataDir}; assistant ${ai ? 'on' : 'off: OPENAI_API_KEY not set'})`);
});
