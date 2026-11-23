import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Hono, type Context } from 'hono';
import { deleteCookie, getSignedCookie, setSignedCookie } from 'hono/cookie';
import { ZodError } from 'zod';
import { entities, isCollectionName, isFilterKey, requiredRefs, stampRecord, type Filter } from '../shared/schema.ts';
import type { Db } from './db.ts';

const COOKIE = 'atelier_session';
const MAX_FAILURES = 10;
const FAILURE_WINDOW_MS = 15 * 60_000;
const SESSION_SECONDS = 60 * 60 * 24 * 30;

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
// SVG is left out on purpose: served from this origin it could run scripts.
const IMAGE_TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};
const FILE_NAME = /^[\w-]+\.(png|jpg|webp|gif)$/;
const FILE_URL = /\/api\/files\/([\w-]+\.[a-z0-9]+)/g;

export type AppOptions = { db: Db; filesDir: string; password: string; secret: string; now?: () => Date };

const fileNames = (json: string) => new Set([...json.matchAll(FILE_URL)].map((match) => match[1]));

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

export function createApp({ db, filesDir, password, secret, now = () => new Date() }: AppOptions) {
  const app = new Hono();
  // Tied to the password so that changing it ends existing sessions.
  const sessionValue = digest(`session:${password}`).toString('hex');
  let failures: number[] = [];

  const isAuthenticated = async (c: Context) => (await getSignedCookie(c, secret, COOKIE)) === sessionValue;

  const isHttps = (c: Context) =>
    c.req.header('x-forwarded-proto') === 'https' || new URL(c.req.url).protocol === 'https:';

  app.get('/api/session', async (c) => c.json({ authenticated: await isAuthenticated(c) }));

  app.post('/api/login', async (c) => {
    const time = now().getTime();
    failures = failures.filter((t) => time - t < FAILURE_WINDOW_MS);
    if (failures.length >= MAX_FAILURES) return c.json({ error: 'too_many_attempts' }, 429);

    const body = await c.req.json().catch(() => null);
    const given = typeof body?.password === 'string' ? body.password : '';
    if (!timingSafeEqual(digest(given), digest(password))) {
      failures.push(time);
      return c.json({ error: 'invalid_password' }, 401);
    }
    await setSignedCookie(c, COOKIE, sessionValue, secret, {
      httpOnly: true,
      sameSite: 'Strict',
      secure: isHttps(c),
      path: '/',
      maxAge: SESSION_SECONDS,
    });
    return c.json({ authenticated: true });
  });

  app.post('/api/logout', (c) => {
    deleteCookie(c, COOKIE, { path: '/' });
    return c.json({ authenticated: false });
  });

  for (const path of ['/api/data/*', '/api/files', '/api/files/*']) {
    app.use(path, async (c, next) => {
      if (!(await isAuthenticated(c))) return c.json({ error: 'unauthorized' }, 401);
      await next();
    });
  }

  /** Deletes stored files that no record refers to any more. */
  async function releaseFiles(names: Iterable<string>) {
    for (const name of names) {
      if (FILE_NAME.test(name) && !db.references(`/api/files/${name}`)) {
        await unlink(join(filesDir, name)).catch(() => undefined);
      }
    }
  }

  app.post('/api/files', async (c) => {
    const extension = IMAGE_TYPES[c.req.header('content-type') ?? ''];
    if (!extension) return c.json({ error: 'unsupported_type' }, 415);
    if (Number(c.req.header('content-length') ?? 0) > MAX_UPLOAD_BYTES) return c.json({ error: 'too_large' }, 413);
    const bytes = Buffer.from(await c.req.arrayBuffer());
    if (bytes.length === 0) return c.json({ error: 'empty' }, 400);
    if (bytes.length > MAX_UPLOAD_BYTES) return c.json({ error: 'too_large' }, 413);
    const name = `${randomUUID()}.${extension}`;
    await writeFile(join(filesDir, name), bytes);
    return c.json({ url: `/api/files/${name}` });
  });

  app.get('/api/files/:name', async (c) => {
    const name = c.req.param('name');
    if (!FILE_NAME.test(name)) return c.json({ error: 'not_found' }, 404);
    const bytes = await readFile(join(filesDir, name)).catch(() => null);
    if (!bytes) return c.json({ error: 'not_found' }, 404);
    const type = Object.keys(IMAGE_TYPES).find((key) => IMAGE_TYPES[key] === name.split('.')[1])!;
    return c.body(new Uint8Array(bytes), 200, {
      'content-type': type,
      'cache-control': 'private, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
    });
  });

  app.get('/api/data/:collection', (c) => {
    const collection = c.req.param('collection');
    if (!isCollectionName(collection)) return c.json({ error: 'unknown_collection' }, 404);

    const query = Object.entries(c.req.query());
    if (query.length > 1) return c.json({ error: 'invalid_filter' }, 400);
    let filter: Filter | undefined;
    if (query.length === 1) {
      const [key, value] = query[0];
      if (!isFilterKey(collection, key)) return c.json({ error: 'invalid_filter' }, 400);
      filter = { key, value };
    }
    return c.json(db.list(collection, filter));
  });

  app.get('/api/data/:collection/:id', (c) => {
    const collection = c.req.param('collection');
    if (!isCollectionName(collection)) return c.json({ error: 'unknown_collection' }, 404);
    const found = db.get(collection, c.req.param('id'));
    return found ? c.json(found) : c.json({ error: 'not_found' }, 404);
  });

  app.put('/api/data/:collection/:id', async (c) => {
    const collection = c.req.param('collection');
    if (!isCollectionName(collection)) return c.json({ error: 'unknown_collection' }, 404);
    const id = c.req.param('id');
    const body = await c.req.json().catch(() => null);
    if (typeof body !== 'object' || body === null) return c.json({ error: 'invalid_body' }, 400);

    const existing = db.get(collection, id) as { createdAt: string; updatedAt: string } | undefined;
    let record;
    try {
      record = stampRecord(collection, { ...body, id }, existing, now().toISOString());
    } catch (error) {
      if (error instanceof ZodError) return c.json({ error: 'invalid_record', issues: error.issues }, 400);
      throw error;
    }

    const parents = entities[collection].parents;
    const fields = record as unknown as Record<string, string>;
    if (parents.length > 0 && !parents.some((ref) => db.get(ref.collection, fields[ref.key]))) {
      return c.json({ error: 'unknown_parent' }, 400);
    }
    if (requiredRefs(collection).some((ref) => fields[ref.key] && !db.get(ref.collection, fields[ref.key]))) {
      return c.json({ error: 'unknown_reference' }, 400);
    }
    db.put(collection, record);
    if (existing) await releaseFiles(fileNames(JSON.stringify(existing)));
    return c.json(record);
  });

  app.delete('/api/data/:collection/:id', async (c) => {
    const collection = c.req.param('collection');
    if (!isCollectionName(collection)) return c.json({ error: 'unknown_collection' }, 404);
    const removed = db.remove(collection, c.req.param('id'));
    await releaseFiles(removed.flatMap((json) => [...fileNames(json)]));
    return c.json({ deleted: true });
  });

  app.all('/api/*', (c) => c.json({ error: 'not_found' }, 404));

  return app;
}
