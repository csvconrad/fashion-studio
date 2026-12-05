import { existsSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, test } from 'vitest';
import { AiRefusal, type Ai } from './ai.ts';
import { createApp } from './app.ts';
import { packInfo } from './packs.ts';
import { buildTechpack, collectTechpack } from './techpack.ts';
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
let filesDir: string;
let db: ReturnType<typeof openDb>;

const call = (method: string, path: string, body?: unknown, auth = true) =>
  app.request(path, {
    method,
    headers: { 'content-type': 'application/json', ...(auth ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

beforeEach(async () => {
  clock = new Date('2026-11-22T10:00:00.000Z');
  filesDir = mkdtempSync(join(tmpdir(), 'atelier-test-'));
  db = openDb(':memory:');
  app = createApp({ db, filesDir, password: 'secret-pw', secret: 'test-secret', now: () => clock });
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
    expect(await (await call('GET', `/api/data/style?collectionId=${COLLECTION}&_fields=code,sizeRange,nope`)).json()).toEqual([
      { id: STYLE, code: 'FW27-001', sizeRange: ['S', 'M', 'L'] },
    ]);
    expect((await call('GET', '/api/data/style?_fields=co-de')).status).toBe(400);

    await call('DELETE', `/api/data/brand/${BRAND}`);
    expect(await (await call('GET', '/api/data/collection')).json()).toEqual([]);
    expect((await call('GET', `/api/data/style/${STYLE}`)).status).toBe(404);
  });
});

describe('files and boards', () => {
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  const upload = (type: string, body: Uint8Array, auth = true) =>
    app.request('/api/files', { method: 'POST', headers: { 'content-type': type, ...(auth ? { cookie } : {}) }, body });
  const item = (id: string, ownerId: string, content: string) =>
    call('PUT', `/api/data/boardItem/${id}`, { ownerId, kind: 'image', content, label: '', x: 0, y: 0, w: 200, h: 200, z: 1 });
  const ITEM_A = '44444444-4444-4444-8444-444444444444';
  const ITEM_B = '55555555-5555-4555-8555-555555555555';

  test('stores images, refuses other types and anonymous access', async () => {
    expect((await upload('image/png', PNG, false)).status).toBe(401);
    expect((await upload('image/svg+xml', PNG)).status).toBe(415);
    expect((await upload('image/png', new Uint8Array())).status).toBe(400);

    const { url } = (await (await upload('image/png', PNG)).json()) as { url: string };
    expect(url).toMatch(/^\/api\/files\/[\w-]+\.png$/);
    const served = await call('GET', url);
    expect(served.headers.get('content-type')).toBe('image/png');
    expect(new Uint8Array(await served.arrayBuffer())).toEqual(PNG);
    expect((await call('GET', url, undefined, false)).status).toBe(401);
    expect((await call('GET', '/api/files/..%2Fatelier.db')).status).toBe(404);
  });

  test('a board item belongs to a collection or a style, and its file is deleted with its last reference', async () => {
    await call('PUT', `/api/data/brand/${BRAND}`, brand);
    await call('PUT', `/api/data/collection/${COLLECTION}`, collection);
    await call('PUT', `/api/data/style/${STYLE}`, style);
    const { url } = (await (await upload('image/png', PNG)).json()) as { url: string };
    const file = join(filesDir, url.split('/').pop()!);

    expect((await item(ITEM_A, BRAND, url)).status).toBe(400);
    expect((await item(ITEM_A, COLLECTION, url)).status).toBe(200);
    expect((await item(ITEM_B, STYLE, url)).status).toBe(200);
    expect(await (await call('GET', `/api/data/boardItem?ownerId=${STYLE}`)).json()).toHaveLength(1);

    await call('DELETE', `/api/data/boardItem/${ITEM_A}`);
    expect(existsSync(file)).toBe(true);
    await call('DELETE', `/api/data/collection/${COLLECTION}`);
    expect(await (await call('GET', '/api/data/boardItem')).json()).toEqual([]);
    expect(readdirSync(filesDir)).toEqual([]);
  });

  test('replacing the image of a record deletes the old file', async () => {
    await call('PUT', `/api/data/brand/${BRAND}`, brand);
    await call('PUT', `/api/data/collection/${COLLECTION}`, collection);
    const first = (await (await upload('image/png', PNG)).json()) as { url: string };
    const second = (await (await upload('image/png', PNG)).json()) as { url: string };
    await item(ITEM_A, COLLECTION, first.url);
    await item(ITEM_A, COLLECTION, second.url);
    expect(readdirSync(filesDir)).toEqual([second.url.split('/').pop()]);
  });
});

describe('references', () => {
  const MATERIAL = '66666666-6666-4666-8666-666666666666';
  const LINE_A = '77777777-7777-4777-8777-777777777777';
  const LINE_B = '88888888-8888-4888-8888-888888888888';
  const material = {
    brandId: BRAND, kind: 'fabric', name: 'Jersey', reference: '', composition: '100 % coton', weightGsm: 180, width: 15000,
    unit: 'm', price: { amount: 900, currency: 'CAD' }, moq: 0, supplierId: null, photoUrl: '', notes: '',
  };
  const line = (materialId: string | null) => ({
    styleId: STYLE, materialId, kind: 'fabric', placement: 'Corps', consumption: 1.2, waste: 0.05, colorwayId: null, note: '', order: 0,
  });

  test('a bill of materials line may wait for its material, must point to a real one, and goes with it', async () => {
    await call('PUT', `/api/data/brand/${BRAND}`, brand);
    await call('PUT', `/api/data/collection/${COLLECTION}`, collection);
    await call('PUT', `/api/data/style/${STYLE}`, style);

    expect((await call('PUT', `/api/data/bomItem/${LINE_A}`, line(null))).status).toBe(200);
    expect((await call('PUT', `/api/data/bomItem/${LINE_B}`, line(MATERIAL))).status).toBe(400);
    await call('PUT', `/api/data/material/${MATERIAL}`, material);
    expect((await call('PUT', `/api/data/bomItem/${LINE_B}`, line(MATERIAL))).status).toBe(200);

    await call('DELETE', `/api/data/material/${MATERIAL}`);
    const left = (await (await call('GET', `/api/data/bomItem?styleId=${STYLE}`)).json()) as { id: string }[];
    expect(left.map((item) => item.id)).toEqual([LINE_A]);
  });
});

describe('tech pack', () => {
  const uuid = (n: number) => `${String(n).repeat(8)}-aaaa-4aaa-8aaa-${String(n).repeat(12)}`;
  const drawing =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 900"><g id="garment"><path id="zone-body" d="M300 200h200v400h-200z" fill="#ffffff" stroke="#1c1917" stroke-width="2"/></g>' +
    '<g id="sketch"><path d="M10 10l20 20" stroke="#1c1917"/></g><g id="notes"><text x="520" y="300" font-size="13" fill="#1c1917">Surpiqûre 2 aiguilles</text></g></svg>';

  async function seed() {
    await call('PUT', `/api/data/brand/${BRAND}`, brand);
    await call('PUT', `/api/data/collection/${COLLECTION}`, collection);
    await call('PUT', `/api/data/style/${STYLE}`, { ...style, qualityNotes: 'Lavage 30 °C sans boulochage.' });
    for (const [order, view] of ['front', 'back'].entries()) {
      await call('PUT', `/api/data/sketch/${uuid(order + 1)}`, { styleId: STYLE, view, name: '', doc: '', svg: drawing, zones: [{ id: 'zone-body', label: '' }], order });
    }
    await call('PUT', `/api/data/color/${uuid(3)}`, { brandId: BRAND, name: 'Rouge cerise', hex: '#e11d48', reference: '18-1764 TCX' });
    await call('PUT', `/api/data/colorway/${uuid(4)}`, {
      styleId: STYLE, name: 'Cerise', order: 0,
      zones: { 'zone-body': { colorId: uuid(3), pattern: 'none', secondColorId: null, scale: 1 } },
      placements: [{ id: uuid(9), name: 'Logo poitrine', technique: 'embroidery', view: 'front', fileUrl: '', x: 0.5, y: 0.35, size: 0.2, width: 800, height: 300, note: 'Centré' }],
    });
    await call('PUT', `/api/data/material/${uuid(5)}`, {
      brandId: BRAND, kind: 'fabric', name: 'Molleton gratté', reference: 'ML-320', composition: '80 % coton, 20 % polyester', weightGsm: 320, width: 18000,
      unit: 'm', price: { amount: 1450, currency: 'CAD' }, moq: 0, supplierId: null, photoUrl: '', notes: '',
    });
    await call('PUT', `/api/data/bomItem/${uuid(6)}`, { styleId: STYLE, materialId: uuid(5), kind: 'fabric', placement: 'Corps et manches', consumption: 1.8, waste: 0.08, colorwayId: null, note: '', order: 0 });
    await call('PUT', `/api/data/bomItem/${uuid(7)}`, { styleId: STYLE, materialId: null, kind: 'label', placement: 'Étiquette de composition', consumption: 1, waste: 0, colorwayId: null, note: '', order: 1 });
    await call('PUT', `/api/data/measurement/${uuid(8)}`, { styleId: STYLE, code: 'A', label: 'Largeur de poitrine', method: 'À plat', base: 5800, tolPlus: 100, tolMinus: 100, grades: { S: -300, L: 300 }, guide: { view: 'front', x1: 0.4, y1: 0.3, x2: 0.6, y2: 0.3 }, order: 0 });
  }

  const textOf = (node: unknown): string => JSON.stringify(node);
  const build = (locale: 'fr' | 'en') =>
    buildTechpack(collectTechpack(db, STYLE)!, { locale, version: 2, note: '', date: clock, pack: packInfo('hoodie'), filesDir });

  test('the document carries every section in the requested language and never a price', async () => {
    await seed();
    const french = textOf(build('fr'));
    for (const expected of ['Sweat Aurore', 'FW27-001', 'Sweat à capuche', 'Version 2', 'Nomenclature', 'Molleton gratté', 'ML-320', '320 g/m²', '180,0 cm', '1,8 m',
      'À choisir (Étiquette)', 'Cerise', 'Rouge cerise', '18-1764 TCX', 'Corps', 'Logo poitrine', 'Broderie', '8,0 cm × 3,0 cm', 'Tableau de mesures', '55,0 cm', '61,0 cm',
      'Étiquetage et emballage', 'Lavage 30 °C sans boulochage.']) {
      expect(french, expected).toContain(expected);
    }
    const english = textOf(build('en'));
    for (const expected of ['Bill of materials', 'Hoodie', 'To choose (Label)', 'Embroidery', 'Measurement chart', '58.0 cm', 'Body']) expect(english, expected).toContain(expected);
    for (const forbidden of ['14,50', '14.50', '1450', 'CAD']) expect(french, forbidden).not.toContain(forbidden);
  });

  test('sketch pages show the technical drawing; only the construction page shows annotations; freehand is never shown', async () => {
    await seed();
    const svgs = [...textOf(build('fr')).matchAll(/"svg":"((?:[^"\\]|\\.)*)"/g)].map((match) => match[1]);
    expect(svgs.length).toBeGreaterThanOrEqual(8);
    expect(svgs.filter((svg) => svg.includes('Surpiqûre'))).toHaveLength(2);
    expect(svgs.some((svg) => svg.includes('M10 10l20 20'))).toBe(false);
    expect(svgs.filter((svg) => svg.includes('#e11d48')).length).toBeGreaterThanOrEqual(3);
    expect(svgs.filter((svg) => svg.includes('<circle')).length).toBe(1);
    // The measurement diagram: one drawing, of the front, carrying the line of point A.
    const diagrams = svgs.filter((svg) => svg.includes('#2563eb'));
    expect(diagrams).toHaveLength(1);
    expect(diagrams[0]).toContain('M320 270L480 270');
    expect(diagrams[0]).toContain('>A</text>');
  });

  test('an imported motif is embedded in the tech pack PDF', async () => {
    await seed();
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    const upload = await app.request('/api/files', { method: 'POST', headers: { 'content-type': 'image/png', cookie }, body: png });
    const { url } = (await upload.json()) as { url: string };
    const MOTIF = uuid(0).replace(/^0/, 'b');
    expect((await call('PUT', `/api/data/motif/${MOTIF}`, { brandId: BRAND, name: 'Fleurs', fileUrl: url, width: 1, height: 1 })).status).toBe(200);
    const withoutMotif = Buffer.from(await (await call('GET', `/api/techpack/${STYLE}/preview`)).arrayBuffer());
    await call('PUT', `/api/data/colorway/${uuid(4)}`, {
      styleId: STYLE, name: 'Cerise', order: 0, placements: [],
      zones: { 'zone-body': { colorId: uuid(3), pattern: 'motif', secondColorId: null, motifId: MOTIF, scale: 1 } },
    });
    const withMotif = Buffer.from(await (await call('GET', `/api/techpack/${STYLE}/preview`)).arrayBuffer());
    const images = (pdf: Buffer) => (pdf.toString('latin1').match(/\/Subtype\s*\/Image/g) ?? []).length;
    expect(images(withoutMotif)).toBe(0);
    expect(images(withMotif)).toBeGreaterThan(0);
  }, 20_000);

  test('preview returns a PDF; issuing numbers versions, stores the files and is refused while the style is incomplete', async () => {
    await call('PUT', `/api/data/brand/${BRAND}`, brand);
    await call('PUT', `/api/data/collection/${COLLECTION}`, collection);
    await call('PUT', `/api/data/style/${STYLE}`, style);
    expect((await call('POST', `/api/techpack/${STYLE}`, { locale: 'fr' })).status).toBe(409);
    expect((await call('GET', `/api/techpack/${STYLE}/preview`, undefined, false)).status).toBe(401);
    expect((await call('GET', `/api/techpack/${uuid(0)}/preview`)).status).toBe(404);

    await seed();
    const preview = await call('GET', `/api/techpack/${STYLE}/preview?locale=en`);
    expect(preview.headers.get('content-type')).toBe('application/pdf');
    expect(Buffer.from(await preview.arrayBuffer()).subarray(0, 5).toString()).toBe('%PDF-');
    expect(readdirSync(filesDir)).toEqual([]);

    const first = (await (await call('POST', `/api/techpack/${STYLE}`, { locale: 'fr', note: 'Premier envoi' })).json()) as { number: number; fileUrl: string; id: string };
    const second = (await (await call('POST', `/api/techpack/${STYLE}`, { locale: 'en' })).json()) as { number: number; locale: string };
    expect([first.number, second.number, second.locale]).toEqual([1, 2, 'en']);

    // The third version records what changed since the second.
    await call('PUT', `/api/data/bomItem/${uuid(6)}`, { styleId: STYLE, materialId: uuid(5), kind: 'fabric', placement: 'Corps et manches', consumption: 2.1, waste: 0.08, colorwayId: null, note: '', order: 0 });
    const third = (await (await call('POST', `/api/techpack/${STYLE}`, { locale: 'fr' })).json()) as { id: string; snapshot: Record<string, { value: string }> };
    expect(third.snapshot[`materials.${uuid(6)}`].value).toContain('2.1');
    const stored = (await (await call('GET', `/api/data/techpackVersion?styleId=${STYLE}`)).json()) as { number: number; snapshot: Record<string, { value: string }> }[];
    const changed = Object.keys(third.snapshot).filter((key) => stored.find((version) => version.number === 2)!.snapshot[key]?.value !== third.snapshot[key].value);
    expect(changed).toEqual([`materials.${uuid(6)}`]);
    await call('DELETE', `/api/data/techpackVersion/${third.id}`);
    const file = await call('GET', first.fileUrl);
    expect(file.headers.get('content-type')).toBe('application/pdf');
    expect(readdirSync(filesDir)).toHaveLength(2);

    await call('DELETE', `/api/data/techpackVersion/${first.id}`);
    expect(readdirSync(filesDir)).toHaveLength(1);
  }, 20_000);
});

describe('assistant', () => {
  const LINE = '99999999-aaaa-4aaa-8aaa-999999999999';
  let seen: { system: string; messages: unknown; prompt: string; sketch?: Uint8Array; count?: number };
  let behaviour: 'ok' | 'refuse' | 'crash';
  const fake: Ai = {
    async chat(system, messages, onText) {
      seen = { ...seen, system, messages };
      onText('Le grammage est ');
      if (behaviour === 'refuse') throw new AiRefusal();
      if (behaviour === 'crash') throw new Error('network down');
      onText('le poids du tissu.');
    },
    async estimate(system, prompt) {
      seen = { ...seen, system, prompt };
      if (behaviour === 'refuse') throw new AiRefusal();
      return {
        lines: [
          { lineId: LINE, consumption: 1.9, reasoning: 'Coupe ample.' },
          { lineId: 'invented-line', consumption: 3, reasoning: '' },
          { lineId: LINE, consumption: -1, reasoning: '' },
        ],
        sewingMinutes: 38,
        sewingReasoning: 'Capuche doublée.',
        caveats: ['Laize inconnue.'],
      };
    },
    async suggest(kind, system, prompt) {
      seen = { ...seen, system, prompt };
      if (behaviour === 'refuse') throw new AiRefusal();
      const answers = { bom: { lines: [] }, measurements: { points: [] }, quality: { text: 'Lavage à 30 °C.' } };
      return answers[kind] as never;
    },
    async render(prompt, sketch, count) {
      seen = { ...seen, prompt, sketch, count };
      if (behaviour === 'refuse') throw new AiRefusal();
      if (behaviour === 'crash') throw new Error('network down');
      return Array.from({ length: count }, () => ({ type: 'image/png' as const, base64: 'AAAA' }));
    },
    async motif(prompt) {
      seen = { ...seen, prompt };
      if (behaviour === 'refuse') throw new AiRefusal();
      return [{ type: 'image/png' as const, base64: 'BBBB' }];
    },
  };
  let ask: (method: string, path: string, body?: unknown) => Promise<Response>;

  beforeEach(async () => {
    behaviour = 'ok';
    seen = { system: '', messages: null, prompt: '' };
    const withAi = createApp({ db, filesDir, password: 'secret-pw', secret: 'test-secret', now: () => clock, ai: fake });
    ask = async (method, path, body) =>
      withAi.request(path, { method, headers: { 'content-type': 'application/json', cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
    await call('PUT', `/api/data/brand/${BRAND}`, brand);
    await call('PUT', `/api/data/collection/${COLLECTION}`, collection);
    await call('PUT', `/api/data/style/${STYLE}`, style);
  });

  const events = async (response: Response) => (await response.text()).trim().split('\n').map((line) => JSON.parse(line));
  const question = { messages: [{ role: 'user', content: 'C’est quoi le grammage ?' }] };

  test('is reported off and refuses requests when not configured', async () => {
    expect(await (await call('GET', '/api/ai/status')).json()).toEqual({ enabled: false });
    expect((await call('POST', `/api/ai/chat/${STYLE}`, question)).status).toBe(503);
    expect((await call('POST', `/api/ai/estimate/${STYLE}`)).status).toBe(503);
    expect((await call('GET', '/api/ai/status', undefined, false)).status).toBe(401);
  });

  test('streams the reply and gives the model the style, in the brand language, without prices', async () => {
    await call('PUT', `/api/data/bomItem/${LINE}`, { styleId: STYLE, materialId: null, kind: 'fabric', placement: 'Corps', consumption: 0, waste: 0.05, colorwayId: null, note: '', order: 0 });
    expect(await (await ask('GET', '/api/ai/status')).json()).toEqual({ enabled: true });
    const response = await ask('POST', `/api/ai/chat/${STYLE}`, question);
    expect(await events(response)).toEqual([{ text: 'Le grammage est ' }, { text: 'le poids du tissu.' }, { done: true }]);
    expect(seen.messages).toEqual(question.messages);
    for (const expected of ['Answer in French', 'Sweat Aurore (FW27-001), Sweat à capuche', 'base size M', `[${LINE}] Corps`, 'BLOCKING: Le croquis de face est vide.']) {
      expect(seen.system, expected).toContain(expected);
    }
    expect(seen.system).not.toMatch(/CAD|\$/);
  });

  test('reports a refusal or a failure at the end of the stream', async () => {
    behaviour = 'refuse';
    expect(await events(await ask('POST', `/api/ai/chat/${STYLE}`, question))).toEqual([{ text: 'Le grammage est ' }, { error: 'refused' }]);
    behaviour = 'crash';
    expect((await events(await ask('POST', `/api/ai/chat/${STYLE}`, question))).at(-1)).toEqual({ error: 'failed' });
  });

  test('rejects malformed conversations and unknown styles', async () => {
    expect((await ask('POST', `/api/ai/chat/${STYLE}`, { messages: [] })).status).toBe(400);
    expect((await ask('POST', `/api/ai/chat/${STYLE}`, { messages: [{ role: 'assistant', content: 'Bonjour' }] })).status).toBe(400);
    expect((await ask('POST', `/api/ai/chat/${STYLE}`, { messages: [{ role: 'system', content: 'x' }] })).status).toBe(400);
    expect((await ask('POST', `/api/ai/chat/${BRAND}`, question)).status).toBe(404);
  });

  test('proposes additions by kind, in the brand language, and writes nothing', async () => {
    expect(await (await ask('POST', `/api/ai/suggest/${STYLE}/quality`)).json()).toEqual({ text: 'Lavage à 30 °C.' });
    expect(seen.system).toContain('quality requirements');
    expect(seen.system).toContain('in French');
    expect(seen.prompt).toContain('Sweat Aurore');
    expect(await (await ask('POST', `/api/ai/suggest/${STYLE}/bom`)).json()).toEqual({ lines: [] });
    expect(seen.system).toContain('bill of materials lines');
    expect((await ask('POST', `/api/ai/suggest/${STYLE}/prices`)).status).toBe(404);
    expect((await call('POST', `/api/ai/suggest/${STYLE}/bom`)).status).toBe(503);
    expect(await (await call('GET', `/api/data/style/${STYLE}`)).json()).toMatchObject({ qualityNotes: '' });
    behaviour = 'refuse';
    expect((await ask('POST', `/api/ai/suggest/${STYLE}/measurements`)).status).toBe(422);
  });

  test('estimates only for existing lines and writes nothing', async () => {
    expect((await ask('POST', `/api/ai/estimate/${STYLE}`)).status).toBe(409);
    const line = { styleId: STYLE, materialId: null, kind: 'fabric', placement: 'Corps', consumption: 0, waste: 0.05, colorwayId: null, note: '', order: 0 };
    await call('PUT', `/api/data/bomItem/${LINE}`, line);
    const estimate = await (await ask('POST', `/api/ai/estimate/${STYLE}`)).json();
    expect(estimate).toEqual({
      lines: [{ lineId: LINE, consumption: 1.9, reasoning: 'Coupe ample.' }],
      sewingMinutes: 38,
      sewingReasoning: 'Capuche doublée.',
      caveats: ['Laize inconnue.'],
    });
    expect(seen.prompt).toContain(`[${LINE}] Corps`);
    expect(seen.system).toContain('in French');
    expect(await (await call('GET', `/api/data/bomItem/${LINE}`)).json()).toMatchObject({ consumption: 0 });
    behaviour = 'refuse';
    expect((await ask('POST', `/api/ai/estimate/${STYLE}`)).status).toBe(422);
  });

  test('draws renders from a PNG sketch, describing the style without prices or suppliers, and stores nothing', async () => {
    const SUPPLIER = '99999999-bbbb-4bbb-8bbb-999999999999';
    const FABRIC = '99999999-cccc-4ccc-8ccc-999999999999';
    await call('PUT', `/api/data/supplier/${SUPPLIER}`, { brandId: BRAND, name: 'Tissus Dupont', country: 'Canada', contact: 'jean@dupont.example', currency: 'CAD', leadTimeDays: 10, notes: '' });
    await call('PUT', `/api/data/material/${FABRIC}`, {
      brandId: BRAND, kind: 'fabric', name: 'Molleton brossé', reference: 'MB-320', composition: '80 % coton, 20 % polyester', weightGsm: 320, width: 18000,
      unit: 'm', price: { amount: 1450, currency: 'CAD' }, moq: 0, supplierId: SUPPLIER, photoUrl: '', notes: '',
    });
    await call('PUT', `/api/data/bomItem/${LINE}`, { styleId: STYLE, materialId: FABRIC, kind: 'fabric', placement: 'Corps', consumption: 1.5, waste: 0.05, colorwayId: null, note: '', order: 0 });
    const files = readdirSync(filesDir).length;
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('sketch')]);
    const body = { sketch: png.toString('base64'), note: 'aspect délavé', count: 2 };

    const response = await ask('POST', `/api/ai/render/${STYLE}`, body);
    expect(await response.json()).toEqual({ images: [{ type: 'image/png', base64: 'AAAA' }, { type: 'image/png', base64: 'AAAA' }] });
    expect(Buffer.from(seen.sketch!).equals(png)).toBe(true);
    expect(seen.count).toBe(2);
    for (const expected of ['flat technical sketch of a garment: Hoodie', 'Corps: Molleton brossé, 80 % coton, 20 % polyester, 320 g/m²', 'The designer adds: aspect délavé']) {
      expect(seen.prompt, expected).toContain(expected);
    }
    expect(seen.prompt).not.toMatch(/CAD|\$|14[.,]50|Dupont|MB-320|example/);
    expect(readdirSync(filesDir)).toHaveLength(files);

    expect((await ask('POST', `/api/ai/render/${STYLE}`, { ...body, count: 4 })).status).toBe(400);
    expect((await ask('POST', `/api/ai/render/${STYLE}`, { ...body, sketch: Buffer.from('not a png at all').toString('base64') })).status).toBe(400);
    expect((await ask('POST', `/api/ai/render/${BRAND}`, body)).status).toBe(404);
    expect((await call('POST', `/api/ai/render/${STYLE}`, body)).status).toBe(503);
    behaviour = 'refuse';
    expect((await ask('POST', `/api/ai/render/${STYLE}`, body)).status).toBe(422);
    behaviour = 'crash';
    expect((await ask('POST', `/api/ai/render/${STYLE}`, body)).status).toBe(502);
  });

  test('draws a motif from a description and stores nothing', async () => {
    const files = readdirSync(filesDir).length;
    expect(await (await ask('POST', '/api/ai/motif', { description: 'petites fleurs blanches' })).json()).toEqual({ images: [{ type: 'image/png', base64: 'BBBB' }] });
    expect(seen.prompt).toContain('repeating textile print: petites fleurs blanches');
    expect(readdirSync(filesDir)).toHaveLength(files);
    expect(await (await call('GET', '/api/data/motif')).json()).toEqual([]);
    expect((await ask('POST', '/api/ai/motif', { description: '  ' })).status).toBe(400);
    expect((await call('POST', '/api/ai/motif', { description: 'pois' })).status).toBe(503);
    behaviour = 'refuse';
    expect((await ask('POST', '/api/ai/motif', { description: 'pois' })).status).toBe(422);
  });
});

describe('pattern routes', () => {
  const SET = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa';

  test('describes a design, drafts from saved measurements converted to millimetres, and reports what is missing', async () => {
    await call('PUT', `/api/data/brand/${BRAND}`, brand);
    await call('PUT', `/api/data/collection/${COLLECTION}`, collection);
    await call('PUT', `/api/data/style/${STYLE}`, style);
    expect((await call('GET', '/api/pattern/design/unknown')).status).toBe(404);
    expect((await call('GET', '/api/pattern/design/hoodie', undefined, false)).status).toBe(401);

    const design = (await (await call('GET', '/api/pattern/design/hoodie')).json()) as {
      design: string; measurements: string[]; standardSizes: { name: string; values: Record<string, number> }[];
    };
    expect(design.design).toBe('Hugo');
    const standard = design.standardSizes.find((size) => size.name === '38')!.values;
    const values = Object.fromEntries(Object.entries(standard).map(([name, value]) => [name, name === 'shoulderSlope' ? value : value * 10]));

    await call('PUT', `/api/data/bodyMeasurement/${SET}`, { brandId: BRAND, name: 'Mannequin 38', values });
    const drafted = await call('POST', `/api/pattern/${STYLE}`, { measurementId: SET, seamAllowance: 100, options: {}, locale: 'fr' });
    expect(drafted.status).toBe(200);
    const pattern = (await drafted.json()) as { svg: string; width: number; warnings: string[] };
    expect(pattern.warnings).toEqual([]);
    expect(pattern.svg).toContain('Couper');
    // A hoodie for a 103 cm chest is about a metre wide on the sheet, not ten metres or ten centimetres.
    expect(pattern.width).toBeGreaterThan(700);
    expect(pattern.width).toBeLessThan(1500);

    const partial = Object.fromEntries(Object.entries(values).filter(([name]) => name !== 'chest'));
    await call('PUT', `/api/data/bodyMeasurement/${SET}`, { brandId: BRAND, name: 'Mannequin 38', values: partial });
    const incomplete = await call('POST', `/api/pattern/${STYLE}`, { measurementId: SET, seamAllowance: 100, options: {} });
    expect(incomplete.status).toBe(422);
    expect(await incomplete.json()).toMatchObject({ error: 'missing_measurements', missing: ['chest'] });
    expect((await call('POST', `/api/pattern/${STYLE}`, { measurementId: BRAND })).status).toBe(404);
  }, 20_000);
});

describe('link preview route', () => {
  test('returns the title and a stored copy of the image, or nothing when the page gives none', async () => {
    const withPreview = createApp({
      db, filesDir, password: 'secret-pw', secret: 'test-secret',
      linkPreview: async (url) => (url.includes('empty') ? null : { title: 'Molleton', image: { bytes: Buffer.from('IMG'), extension: 'jpg' } }),
    });
    const post = (body: unknown, auth = true) =>
      withPreview.request('/api/link-preview', { method: 'POST', headers: { 'content-type': 'application/json', ...(auth ? { cookie } : {}) }, body: JSON.stringify(body) });
    expect((await post({ url: 'https://a.example/' }, false)).status).toBe(401);
    expect((await post({ url: 42 })).status).toBe(400);
    expect(await (await post({ url: 'https://a.example/empty' })).json()).toEqual({ title: '', imageUrl: null });

    const preview = (await (await post({ url: 'https://a.example/molleton' })).json()) as { title: string; imageUrl: string };
    expect(preview.title).toBe('Molleton');
    expect(preview.imageUrl).toMatch(/^\/api\/files\/[\w-]+\.jpg$/);
    expect(readdirSync(filesDir)).toEqual([preview.imageUrl.split('/').pop()]);
  });
});
