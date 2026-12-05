import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { patchRecord, saveRecord, type EntityInput } from './index.ts';

const SAMPLE = '12121212-1212-4121-8121-121212121212';
const STYLE = '34343434-3434-4343-8343-343434343434';
const sample: EntityInput<'sample'> = {
  id: SAMPLE, styleId: STYLE, stage: 'proto', status: 'requested', requestedOn: '', receivedOn: '', size: 'M',
  colorwayId: null, supplierId: null, comments: '', corrections: [], photos: [],
};

let stored: Record<string, unknown>;
let clock: number;

beforeEach(() => {
  clock = Date.parse('2026-11-22T10:00:00.000Z');
  // A server that answers after a delay, slower for earlier requests, to provoke races.
  let delay = 30;
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string);
    const wait = delay;
    delay = Math.max(0, delay - 10);
    await new Promise((resolve) => setTimeout(resolve, wait));
    stored = { ...body, createdAt: '2026-11-22T10:00:00.000Z', updatedAt: new Date((clock += 1000)).toISOString() };
    return new Response(JSON.stringify(stored), { status: 200 });
  });
});
afterEach(() => vi.unstubAllGlobals());

test('quick successive edits of one record all survive', async () => {
  await saveRecord('sample', sample);
  const id = (n: number) => `${String(n).repeat(8)}-0000-4000-8000-000000000000`;
  const add = (n: number, text: string) =>
    patchRecord('sample', SAMPLE, (current) => ({ corrections: [...current.corrections, { id: id(n), text, done: false }] }));

  // Fired together, before any of them has been answered.
  await Promise.all([patchRecord('sample', SAMPLE, { status: 'received' }), add(1, 'Raccourcir les manches'), patchRecord('sample', SAMPLE, { comments: 'Trop long' }), add(2, 'Élargir le bas')]);

  expect(stored).toMatchObject({ status: 'received', comments: 'Trop long' });
  expect((stored.corrections as { text: string }[]).map((item) => item.text)).toEqual(['Raccourcir les manches', 'Élargir le bas']);
});

test('a failed edit does not block the next one', async () => {
  await saveRecord('sample', sample);
  vi.stubGlobal('fetch', async () => new Response('{"error":"invalid_record"}', { status: 400 }));
  await expect(patchRecord('sample', SAMPLE, { size: 'L' })).rejects.toThrow();
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) =>
    new Response(JSON.stringify({ ...JSON.parse(init.body as string), createdAt: '2026-11-22T10:00:00.000Z', updatedAt: '2026-11-22T11:00:00.000Z' }), { status: 200 }),
  );
  await expect(patchRecord('sample', SAMPLE, { size: 'S' })).resolves.toMatchObject({ size: 'S' });
});

test('refuses to edit a record that was never loaded', async () => {
  await expect(patchRecord('sample', STYLE, { size: 'L' })).rejects.toThrow('not_loaded');
});
