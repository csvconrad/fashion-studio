import { createHash, timingSafeEqual } from 'node:crypto';
import { Hono, type Context } from 'hono';
import { deleteCookie, getSignedCookie, setSignedCookie } from 'hono/cookie';
import { ZodError } from 'zod';
import { entities, isCollectionName, isFilterKey, stampRecord, type Filter } from '../shared/schema.ts';
import type { Db } from './db.ts';

const COOKIE = 'atelier_session';
const MAX_FAILURES = 10;
const FAILURE_WINDOW_MS = 15 * 60_000;
const SESSION_SECONDS = 60 * 60 * 24 * 30;

export type AppOptions = { db: Db; password: string; secret: string; now?: () => Date };

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

export function createApp({ db, password, secret, now = () => new Date() }: AppOptions) {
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

  app.use('/api/data/*', async (c, next) => {
    if (!(await isAuthenticated(c))) return c.json({ error: 'unauthorized' }, 401);
    await next();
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

    const parent = entities[collection].parent;
    if (parent) {
      const parentId = (record as unknown as Record<string, string>)[parent.key];
      if (!db.get(parent.collection, parentId)) return c.json({ error: 'unknown_parent' }, 400);
    }
    db.put(collection, record);
    return c.json(record);
  });

  app.delete('/api/data/:collection/:id', (c) => {
    const collection = c.req.param('collection');
    if (!isCollectionName(collection)) return c.json({ error: 'unknown_collection' }, 404);
    db.remove(collection, c.req.param('id'));
    return c.json({ deleted: true });
  });

  app.all('/api/*', (c) => c.json({ error: 'not_found' }, 404));

  return app;
}
