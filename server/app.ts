import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Hono, type Context } from 'hono';
import { stream } from 'hono/streaming';
import { deleteCookie, getSignedCookie, setSignedCookie } from 'hono/cookie';
import { ZodError } from 'zod';
import { entities, isCollectionName, isFilterKey, LOCALES, requiredRefs, stampRecord, type Filter, type Locale } from '../shared/schema.ts';
import { chatRequestSchema, motifRequestSchema, renderRequestSchema, SUGGESTION_KINDS, type GeneratedImage } from '../shared/ai.ts';
import { describeChange } from '../src/core/i18n/translate.ts';
import { checkTechpack, diffSnapshots, snapshotTechpack, type Snapshot } from '../src/core/techpack.ts';
import { assistantSystemPrompt, describeStyle, estimateSystemPrompt, motifPrompt, renderPrompt, suggestionSystemPrompt } from './ai-context.ts';
import { AiRefusal, type Ai } from './ai.ts';
import { fetchLinkPreview, type LinkPreview } from './link-preview.ts';
import { packInfo } from './packs.ts';
import { ANGLE_MEASUREMENTS, describeDesign, draftPattern } from './patterns.ts';
import { buildTechpack, collectTechpack, renderPdf } from './techpack.ts';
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
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const FILE_NAME = /^[\w-]+\.(png|jpg|webp|gif|pdf)$/;
const FILE_URL = /\/api\/files\/([\w-]+\.[a-z0-9]+)/g;

export type AppOptions = {
  db: Db;
  filesDir: string;
  password: string;
  secret: string;
  now?: () => Date;
  packsDir?: string;
  /** The AI assistant; null when it is not configured. */
  ai?: Ai | null;
  /** Fetches the title and image of a web page; replaceable in tests. */
  linkPreview?: (url: string) => Promise<LinkPreview | null>;
};

const fileNames = (json: string) => new Set([...json.matchAll(FILE_URL)].map((match) => match[1]));

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

export function createApp({ db, filesDir, password, secret, now = () => new Date(), packsDir, ai = null, linkPreview = fetchLinkPreview }: AppOptions) {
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

  for (const path of ['/api/data/*', '/api/files', '/api/files/*', '/api/techpack/*', '/api/ai/*', '/api/pattern/*', '/api/link-preview']) {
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
    const extension = name.split('.')[1];
    const type = extension === 'pdf' ? 'application/pdf' : Object.keys(IMAGE_TYPES).find((key) => IMAGE_TYPES[key] === extension)!;
    return c.body(new Uint8Array(bytes), 200, {
      'content-type': type,
      'cache-control': 'private, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
    });
  });


  async function techpackPdf(styleId: string, locale: Locale, version: number | null, note: string, previous?: { number: number; snapshot?: Snapshot }) {
    const data = collectTechpack(db, styleId, filesDir);
    if (!data) return null;
    const snapshot = snapshotTechpack(data);
    const changes = previous?.snapshot
      ? { since: previous.number, lines: diffSnapshots(previous.snapshot, snapshot).map((change) => describeChange(locale, change)) }
      : undefined;
    const document = buildTechpack(data, { locale, version, note, date: now(), pack: packInfo(data.style.garmentType, packsDir), filesDir, changes });
    return { data, snapshot, pdf: await renderPdf(document, filesDir) };
  }

  /** The tech pack as it stands, without issuing a version. */
  app.get('/api/techpack/:styleId/preview', async (c) => {
    const result = await techpackPdf(c.req.param('styleId'), parseLocale(c.req.query('locale')), null, '');
    if (!result) return c.json({ error: 'not_found' }, 404);
    return c.body(new Uint8Array(result.pdf), 200, { 'content-type': 'application/pdf', 'cache-control': 'no-store' });
  });

  /** Issues the next numbered version: renders the PDF, stores it and records it. */
  app.post('/api/techpack/:styleId', async (c) => {
    const styleId = c.req.param('styleId');
    const body = await c.req.json().catch(() => null);
    const data = collectTechpack(db, styleId);
    if (!data) return c.json({ error: 'not_found' }, 404);
    if (checkTechpack(data).some((issue) => issue.blocking)) return c.json({ error: 'incomplete' }, 409);

    const versions = db.list('techpackVersion', { key: 'styleId', value: styleId }) as { number: number; snapshot?: Snapshot }[];
    const previous = versions.reduce<(typeof versions)[number] | undefined>((last, version) => (!last || version.number > last.number ? version : last), undefined);
    const number = (previous?.number ?? 0) + 1;
    const locale = parseLocale(body?.locale);
    const note = typeof body?.note === 'string' ? body.note.slice(0, 500) : '';
    const result = await techpackPdf(styleId, locale, number, note, previous);
    if (!result) return c.json({ error: 'not_found' }, 404);

    const name = `${randomUUID()}.pdf`;
    await writeFile(join(filesDir, name), result.pdf);
    const record = stampRecord('techpackVersion', { id: randomUUID(), styleId, number, locale, note, fileUrl: `/api/files/${name}`, snapshot: result.snapshot }, undefined, now().toISOString());
    db.put('techpackVersion', record);
    return c.json(record);
  });

  const parseLocale = (value: unknown): Locale => LOCALES.find((locale) => locale === value) ?? 'fr';

  /** What the pattern of a garment pack needs: measurements, options, standard sizes. */
  app.get('/api/pattern/design/:packId', async (c) => {
    const design = await describeDesign(c.req.param('packId'));
    return design ? c.json(design) : c.json({ error: 'no_design' }, 404);
  });

  /** Drafts the pattern of a style from a saved set of body measurements. Nothing is stored. */
  app.post('/api/pattern/:styleId', async (c) => {
    const style = db.get('style', c.req.param('styleId')) as { garmentType: string } | undefined;
    const body = await c.req.json().catch(() => null);
    const set = typeof body?.measurementId === 'string' ? (db.get('bodyMeasurement', body.measurementId) as { values: Record<string, number> } | undefined) : undefined;
    if (!style || !set) return c.json({ error: 'not_found' }, 404);
    const seam = Number(body.seamAllowance);
    const options = typeof body.options === 'object' && body.options !== null ? (body.options as Record<string, number>) : {};
    const result = await draftPattern(style.garmentType, {
      // Stored lengths are tenths of a millimetre; FreeSewing works in millimetres.
      measurements: Object.fromEntries(Object.entries(set.values).map(([name, value]) => [name, ANGLE_MEASUREMENTS.includes(name) ? value : value / 10])),
      seamAllowance: Number.isFinite(seam) ? seam / 10 : 10,
      options,
      locale: parseLocale(body.locale),
    });
    if (result.ok) return c.json(result);
    if (result.error === 'draft_failed') console.error('pattern draft failed:', result.details);
    return c.json(result, result.error === 'no_design' ? 404 : result.error === 'missing_measurements' ? 422 : 500);
  });

  /** Title and preview image of a link added to an ideas board. The image is copied to the server. */
  app.post('/api/link-preview', async (c) => {
    const body = await c.req.json().catch(() => null);
    if (typeof body?.url !== 'string' || body.url.length > 2000) return c.json({ error: 'invalid_body' }, 400);
    const preview = await linkPreview(body.url).catch(() => null);
    if (!preview) return c.json({ title: '', imageUrl: null });
    let imageUrl: string | null = null;
    if (preview.image) {
      const name = `${randomUUID()}.${preview.image.extension}`;
      await writeFile(join(filesDir, name), preview.image.bytes);
      imageUrl = `/api/files/${name}`;
    }
    return c.json({ title: preview.title, imageUrl });
  });

  app.get('/api/ai/status', (c) => c.json({ enabled: ai !== null }));

  /**
   * Streams the assistant's reply as lines of JSON: `{"text": "..."}` for each piece
   * of text, then `{"done": true}`, or `{"error": "refused" | "failed"}`.
   */
  app.post('/api/ai/chat/:styleId', async (c) => {
    if (!ai) return c.json({ error: 'not_configured' }, 503);
    const data = collectTechpack(db, c.req.param('styleId'));
    if (!data) return c.json({ error: 'not_found' }, 404);
    const request = chatRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!request.success || request.data.messages.at(-1)?.role !== 'user') return c.json({ error: 'invalid_body' }, 400);

    const system = assistantSystemPrompt(data, packInfo(data.style.garmentType, packsDir));
    c.header('content-type', 'application/x-ndjson; charset=utf-8');
    c.header('cache-control', 'no-store');
    return stream(c, async (out) => {
      const send = (event: object) => out.write(`${JSON.stringify(event)}\n`);
      try {
        await ai.chat(system, request.data.messages, (text) => void send({ text }));
        await send({ done: true });
      } catch (error) {
        if (!(error instanceof AiRefusal)) console.error('assistant request failed:', error);
        await send({ error: error instanceof AiRefusal ? 'refused' : 'failed' });
      }
    });
  });

  /** Estimates consumption per bill of materials line and sewing time. Nothing is written: the interface applies what the user accepts. */
  app.post('/api/ai/estimate/:styleId', async (c) => {
    if (!ai) return c.json({ error: 'not_configured' }, 503);
    const data = collectTechpack(db, c.req.param('styleId'));
    if (!data) return c.json({ error: 'not_found' }, 404);
    if (data.bom.length === 0) return c.json({ error: 'empty_bom' }, 409);
    try {
      const estimate = await ai.estimate(estimateSystemPrompt(data.brand.locale), describeStyle(data, packInfo(data.style.garmentType, packsDir)));
      // Only lines that exist are kept, whatever the model returned.
      const known = new Set(data.bom.map((line) => line.id));
      return c.json({ ...estimate, lines: estimate.lines.filter((line) => known.has(line.lineId) && line.consumption >= 0) });
    } catch (error) {
      if (error instanceof AiRefusal) return c.json({ error: 'refused' }, 422);
      console.error('estimate request failed:', error);
      return c.json({ error: 'failed' }, 502);
    }
  });

  /** Proposes additions to a style. Nothing is written: the interface creates what the user accepts. */
  app.post('/api/ai/suggest/:styleId/:kind', async (c) => {
    if (!ai) return c.json({ error: 'not_configured' }, 503);
    const kind = SUGGESTION_KINDS.find((candidate) => candidate === c.req.param('kind'));
    const data = collectTechpack(db, c.req.param('styleId'));
    if (!kind || !data) return c.json({ error: 'not_found' }, 404);
    try {
      return c.json(await ai.suggest(kind, suggestionSystemPrompt(kind, data.brand.locale), describeStyle(data, packInfo(data.style.garmentType, packsDir))));
    } catch (error) {
      if (error instanceof AiRefusal) return c.json({ error: 'refused' }, 422);
      console.error('suggestion request failed:', error);
      return c.json({ error: 'failed' }, 502);
    }
  });

  /** Runs an image request and reports a refusal or a failure the way the other AI routes do. */
  async function generated(c: Context, request: () => Promise<GeneratedImage[]>) {
    try {
      return c.json({ images: await request() });
    } catch (error) {
      if (error instanceof AiRefusal) return c.json({ error: 'refused' }, 422);
      console.error('image request failed:', error);
      return c.json({ error: 'failed' }, 502);
    }
  }

  /** Draws realistic pictures of a style from a coloured sketch. Nothing is stored: the interface keeps what the user chooses. */
  app.post('/api/ai/render/:styleId', async (c) => {
    if (!ai) return c.json({ error: 'not_configured' }, 503);
    const data = collectTechpack(db, c.req.param('styleId'));
    if (!data) return c.json({ error: 'not_found' }, 404);
    const request = renderRequestSchema.safeParse(await c.req.json().catch(() => null));
    const sketch = request.success ? Buffer.from(request.data.sketch, 'base64') : null;
    if (!request.success || !sketch?.subarray(0, 8).equals(PNG_SIGNATURE)) return c.json({ error: 'invalid_body' }, 400);
    const prompt = renderPrompt(data, packInfo(data.style.garmentType, packsDir), request.data.note);
    return generated(c, () => ai.render(prompt, sketch, request.data.count));
  });

  /** Draws a repeating motif from a description. Nothing is stored. */
  app.post('/api/ai/motif', async (c) => {
    if (!ai) return c.json({ error: 'not_configured' }, 503);
    const request = motifRequestSchema.safeParse(await c.req.json().catch(() => null));
    if (!request.success) return c.json({ error: 'invalid_body' }, 400);
    return generated(c, () => ai.motif(motifPrompt(request.data.description)));
  });

  app.get('/api/data/:collection', (c) => {
    const collection = c.req.param('collection');
    if (!isCollectionName(collection)) return c.json({ error: 'unknown_collection' }, 404);

    // `_fields=a,b` returns only those fields (plus the id), to list heavy records cheaply.
    const { _fields: fieldList, ...rest } = c.req.query();
    const fields = fieldList?.split(',');
    if (fields && !fields.every((field) => /^[a-zA-Z]+$/.test(field))) return c.json({ error: 'invalid_fields' }, 400);
    const query = Object.entries(rest);
    if (query.length > 1) return c.json({ error: 'invalid_filter' }, 400);
    let filter: Filter | undefined;
    if (query.length === 1) {
      const [key, value] = query[0];
      if (!isFilterKey(collection, key)) return c.json({ error: 'invalid_filter' }, 400);
      filter = { key, value };
    }
    const records = db.list(collection, filter) as Record<string, unknown>[];
    if (!fields) return c.json(records);
    return c.json(records.map((record) => Object.fromEntries(['id', ...fields].flatMap((field) => (field in record ? [[field, record[field]]] : [])))));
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
