import { beforeEach, describe, expect, test } from 'vitest';
import { createApp } from './app.ts';
import { openDb } from './db.ts';

const BRAND = '11111111-1111-4111-8111-111111111111';
const COLLECTION = '22222222-2222-4222-8222-222222222222';
const STYLE = '33333333-3333-4333-8333-333333333333';

const brand = { name: 'Aurore', currency: 'CAD', unitSystem: 'metric', locale: 'fr', taxRate: 0.14975, contact: '' };
const collection = { brandId: BRAND, name: 'Hiver', season: 'FW', year: 2027, status: 'draft' };
const style = {
  collectionId: COLLECTION,
  code: 'FW27-001',
  name: 'Sweat Aurore',
  garmentType: 'hoodie',
  sizeRange: ['S', 'M', 'L'],
  baseSize: 'M',
  status: 'idea',
  description: '',
  qualityNotes: '',
};

let app: ReturnType<typeof createApp>;
let cookie: string;
let clock: Date;

const call = (method: string, path: string, body?: unknown, auth = true) =>
  app.request(path, {
    method,
    headers: { 'content-type': 'application/json', ...(auth ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

beforeEach(async () => {
  clock = new Date('2026-11-22T10:00:00.000Z');
  app = createApp({ db: openDb(':memory:'), password: 'secret-pw', secret: 'test-secret', now: () => clock });
  const login = await call('POST', '/api/login', { password: 'secret-pw' }, false);
  cookie = login.headers.get('set-cookie')!.split(';')[0];
});

describe('session', () => {
  test('rejects a wrong password and data access without a session', async () => {
    expect((await call('POST', '/api/login', { password: 'nope' }, false)).status).toBe(401);
    expect((await call('GET', '/api/data/brand', undefined, false)).status).toBe(401);
    expect(await (await call('GET', '/api/session', undefined, false)).json()).toEqual({ authenticated: false });
    expect(await (await call('GET', '/api/session')).json()).toEqual({ authenticated: true });
  });

  test('locks login after repeated failures, then unlocks', async () => {
    for (let i = 0; i < 10; i++) await call('POST', '/api/login', { password: 'nope' }, false);
    expect((await call('POST', '/api/login', { password: 'secret-pw' }, false)).status).toBe(429);
    clock = new Date(clock.getTime() + 16 * 60_000);
    expect((await call('POST', '/api/login', { password: 'secret-pw' }, false)).status).toBe(200);
  });

  test('session cookie is not Secure over plain http, Secure behind an https proxy', async () => {
    const plain = await call('POST', '/api/login', { password: 'secret-pw' }, false);
    expect(plain.headers.get('set-cookie')).not.toMatch(/Secure/i);
    const proxied = await app.request('/api/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-proto': 'https' },
      body: JSON.stringify({ password: 'secret-pw' }),
    });
    expect(proxied.headers.get('set-cookie')).toMatch(/Secure/i);
  });
});

describe('data', () => {
  test('stores, stamps and lists records', async () => {
    const created = await (await call('PUT', `/api/data/brand/${BRAND}`, { ...brand, createdAt: 'ignored' })).json();
    expect(created).toMatchObject({ id: BRAND, name: 'Aurore', createdAt: clock.toISOString() });

    clock = new Date('2026-11-23T10:00:00.000Z');
    const updated = (await (await call('PUT', `/api/data/brand/${BRAND}`, { ...brand, name: 'Aurore II' })).json()) as {
      createdAt: string;
      updatedAt: string;
    };
    expect(updated.createdAt).toBe('2026-11-22T10:00:00.000Z');
    expect(updated.updatedAt).toBe('2026-11-23T10:00:00.000Z');
    expect(await (await call('GET', '/api/data/brand')).json()).toEqual([updated]);
  });

  test('rejects invalid records, unknown parents, collections and filters', async () => {
    expect((await call('PUT', `/api/data/brand/${BRAND}`, { ...brand, currency: 'XXX' })).status).toBe(400);
    expect((await call('PUT', `/api/data/collection/${COLLECTION}`, collection)).status).toBe(400);
    expect((await call('GET', '/api/data/secrets')).status).toBe(404);
    expect((await call('GET', '/api/data/collection?name=Hiver')).status).toBe(400);

    await call('PUT', `/api/data/brand/${BRAND}`, brand);
    await call('PUT', `/api/data/collection/${COLLECTION}`, collection);
    const badBase = await call('PUT', `/api/data/style/${STYLE}`, { ...style, baseSize: 'XXL' });
    expect(badBase.status).toBe(400);
  });

  test('filters by parent and deletes in cascade', async () => {
    await call('PUT', `/api/data/brand/${BRAND}`, brand);
    await call('PUT', `/api/data/collection/${COLLECTION}`, collection);
    await call('PUT', `/api/data/style/${STYLE}`, style);

    const styles = await (await call('GET', `/api/data/style?collectionId=${COLLECTION}`)).json();
    expect(styles).toHaveLength(1);
    expect(await (await call('GET', `/api/data/style?collectionId=${BRAND}`)).json()).toEqual([]);

    await call('DELETE', `/api/data/brand/${BRAND}`);
    expect(await (await call('GET', '/api/data/collection')).json()).toEqual([]);
    expect((await call('GET', `/api/data/style/${STYLE}`)).status).toBe(404);
  });
});
