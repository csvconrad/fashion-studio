import { useEffect, useMemo, useState } from 'react';
import { create } from 'zustand';
import type { ChatMessage, CostEstimate, GeneratedImage, Suggestion, SuggestionKind } from '../../../shared/ai.ts';
import type { CollectionName, Entity, EntityInput, Filter } from '../../../shared/schema.ts';
import { api, DataError, httpStore } from './store.ts';

export type { CollectionName, Entity, EntityInput } from '../../../shared/schema.ts';
export { DataError } from './store.ts';

type SessionState = {
  status: 'loading' | 'in' | 'out';
  check: () => Promise<void>;
  login: (password: string) => Promise<'ok' | 'invalid' | 'locked' | 'error'>;
  logout: () => Promise<void>;
};

export const useSession = create<SessionState>((set) => ({
  status: 'loading',
  check: async () => {
    try {
      const { authenticated } = await api<{ authenticated: boolean }>('GET', '/api/session');
      set({ status: authenticated ? 'in' : 'out' });
    } catch {
      set({ status: 'out' });
    }
  },
  login: async (password) => {
    try {
      await api('POST', '/api/login', { password });
      set({ status: 'in' });
      return 'ok';
    } catch (error) {
      if (error instanceof DataError && error.status === 401) return 'invalid';
      if (error instanceof DataError && error.status === 429) return 'locked';
      return 'error';
    }
  },
  logout: async () => {
    await api('POST', '/api/logout').catch(() => undefined);
    set({ status: 'out' });
  },
}));

const store = httpStore(() => useSession.setState({ status: 'out' }));

// Bumped after every write so that mounted queries reload.
const useRevision = create<{ revision: number }>(() => ({ revision: 0 }));
const invalidate = () => useRevision.setState((s) => ({ revision: s.revision + 1 }));

// The newest version seen of every record, and the pending write of each, so that
// quick successive edits of one record build on each other instead of on a stale copy.
const latest = new Map<string, { updatedAt: string }>();
const writes = new Map<string, Promise<unknown>>();

// Edits shown at once, ahead of the server: the edited record replaces the loaded one
// in query results until a reload brings back a version at least as new.
type Shown = { record: { updatedAt: string }; saving: boolean };
const useEdits = create<{ shown: Record<string, Shown> }>(() => ({ shown: {} }));
const show = (key: string, value: Shown | undefined) =>
  useEdits.setState(({ shown }) => {
    const next = { ...shown };
    if (value) next[key] = value;
    else delete next[key];
    return { shown: next };
  });

function remember<T extends { id: string; updatedAt: string }>(collection: CollectionName, record: T): T {
  const key = `${collection}/${record.id}`;
  const known = latest.get(key);
  if (!known || record.updatedAt >= known.updatedAt) latest.set(key, record);
  const edit = useEdits.getState().shown[key];
  if (edit && !edit.saving && record.updatedAt >= edit.record.updatedAt) show(key, undefined);
  return record;
}

export async function saveRecord<K extends CollectionName>(collection: K, input: EntityInput<K>): Promise<Entity<K>> {
  const saved = remember(collection, await store.put(collection, input));
  invalidate();
  return saved;
}

/**
 * Changes some fields of a record. The change is applied to the newest version of
 * the record, after any earlier change still being saved, so two quick edits never
 * overwrite each other. Pass a function to compute the change from that version,
 * e.g. to add to a list.
 */
export function patchRecord<K extends CollectionName>(
  collection: K,
  id: string,
  patch: Partial<Entity<K>> | ((current: Entity<K>) => Partial<Entity<K>>),
): Promise<Entity<K>> {
  const key = `${collection}/${id}`;
  const run = async () => {
    const current = latest.get(key) as Entity<K> | undefined;
    if (!current) throw new DataError(404, 'not_loaded');
    const next = { ...current, ...(typeof patch === 'function' ? patch(current) : patch) };
    show(key, { record: next, saving: true });
    try {
      const saved = await store.put(collection, next);
      show(key, { record: saved, saving: false });
      remember(collection, saved);
      invalidate();
      return saved;
    } catch (error) {
      show(key, undefined);
      throw error;
    }
  };
  const queued = (writes.get(key) ?? Promise.resolve()).then(run, run);
  writes.set(key, queued);
  return queued;
}

// Records deleted in this session. A page still showing one gets "not found"
// without asking the server again. Ids are never reused.
const deleted = new Set<string>();

/** `leave` runs once the record is gone and before queries reload; use it to navigate away. */
export async function deleteRecord(collection: CollectionName, id: string, leave?: () => void): Promise<void> {
  await store.remove(collection, id);
  deleted.add(`${collection}/${id}`);
  leave?.();
  invalidate();
}

/** Title and preview image (already stored on the server) of a web page; empty when the page offers none. */
export function linkPreview(url: string): Promise<{ title: string; imageUrl: string | null }> {
  return api<{ title: string; imageUrl: string | null }>('POST', '/api/link-preview', { url }).catch(() => ({ title: '', imageUrl: null }));
}

const dataUris = new Map<string, Promise<string>>();

/** A stored file as a data URI, to embed it in an SVG. Each file is fetched once. */
export function fetchDataUri(url: string): Promise<string> {
  let pending = dataUris.get(url);
  if (!pending) {
    pending = fetch(url, { credentials: 'same-origin' }).then(async (response) => {
      if (!response.ok) throw new DataError(response.status, 'file_failed');
      const blob = await response.blob();
      return new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
    });
    pending.catch(() => dataUris.delete(url));
    dataUris.set(url, pending);
  }
  return pending;
}

/** Stores an image on the server and returns its path. */
export async function uploadFile(blob: Blob): Promise<string> {
  const response = await fetch('/api/files', {
    method: 'POST',
    headers: { 'content-type': blob.type },
    body: blob,
    credentials: 'same-origin',
  });
  if (response.status === 401) useSession.setState({ status: 'out' });
  if (!response.ok) throw new DataError(response.status, 'upload_failed');
  return ((await response.json()) as { url: string }).url;
}

export type PatternDesign = {
  design: string;
  measurements: string[];
  optionalMeasurements: string[];
  options: { name: string; default: number; min: number; max: number }[];
  standardSizes: { name: string; values: Record<string, number> }[];
};
export type DraftedPattern = { svg: string; width: number; height: number; warnings: string[] };

/** What the pattern of a garment type needs, or null when that type has no pattern. */
export async function fetchPatternDesign(packId: string): Promise<PatternDesign | null> {
  try {
    return await api<PatternDesign>('GET', `/api/pattern/design/${encodeURIComponent(packId)}`);
  } catch (error) {
    if (error instanceof DataError && error.status === 404) return null;
    throw error;
  }
}

/** Drafts the pattern of a style. `seamAllowance` is in tenths of a millimetre, options in percent. */
export function draftPattern(
  styleId: string,
  request: { measurementId: string; seamAllowance: number; options: Record<string, number>; locale: string },
): Promise<DraftedPattern> {
  return api<DraftedPattern>('POST', `/api/pattern/${styleId}`, request);
}

/** Issues the next version of a style's tech pack; the server renders and stores the PDF. */
export async function issueTechpack(styleId: string, locale: string, note: string): Promise<Entity<'techpackVersion'>> {
  const version = await api<Entity<'techpackVersion'>>('POST', `/api/techpack/${styleId}`, { locale, note });
  invalidate();
  return version;
}

export type { ChatMessage, CostEstimate, Suggestion } from '../../../shared/ai.ts';

let aiStatus: Promise<boolean> | undefined;

/** Whether the server has an AI assistant configured. Asked once per page load. */
export function useAiEnabled(): boolean | undefined {
  const [enabled, setEnabled] = useState<boolean>();
  useEffect(() => {
    aiStatus ??= api<{ enabled: boolean }>('GET', '/api/ai/status').then(
      (status) => status.enabled,
      () => false,
    );
    let cancelled = false;
    void aiStatus.then((value) => !cancelled && setEnabled(value));
    return () => {
      cancelled = true;
    };
  }, []);
  return enabled;
}

/** Sends a conversation about a style to the assistant; `onText` receives the reply as it is written. */
export async function aiChat(styleId: string, messages: ChatMessage[], onText: (text: string) => void): Promise<'done' | 'refused' | 'failed'> {
  const response = await fetch(`/api/ai/chat/${styleId}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ messages }),
    credentials: 'same-origin',
  }).catch(() => null);
  if (response?.status === 401) useSession.setState({ status: 'out' });
  if (!response?.ok || !response.body) return 'failed';

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = '';
  let outcome: 'done' | 'refused' | 'failed' = 'failed';
  for (;;) {
    const { value, done } = await reader.read().catch(() => ({ value: undefined, done: true }));
    pending += value ?? '';
    const lines = pending.split('\n');
    pending = lines.pop() ?? '';
    for (const line of lines.filter(Boolean)) {
      const event = JSON.parse(line) as { text?: string; done?: boolean; error?: string };
      if (event.text) onText(event.text);
      if (event.done) outcome = 'done';
      if (event.error === 'refused') outcome = 'refused';
    }
    if (done) return outcome;
  }
}

/** Asks the assistant to propose additions to a style. Nothing is saved by this call. */
export function aiSuggest<K extends SuggestionKind>(styleId: string, kind: K): Promise<Suggestion<K>> {
  return api<Suggestion<K>>('POST', `/api/ai/suggest/${styleId}/${kind}`);
}

/** Asks the assistant for consumption and sewing-time estimates. Nothing is saved by this call. */
export function aiEstimate(styleId: string): Promise<CostEstimate> {
  return api<CostEstimate>('POST', `/api/ai/estimate/${styleId}`);
}

/** A picture drawn by the image model, not stored anywhere yet. */
export type Generated = { id: string; blob: Blob; url: string };

async function generatedImages(path: string, body: unknown): Promise<Generated[]> {
  const { images } = await api<{ images: GeneratedImage[] }>('POST', path, body);
  return Promise.all(
    images.map(async (image) => {
      const url = `data:${image.type};base64,${image.base64}`;
      return { id: crypto.randomUUID(), blob: await (await fetch(url)).blob(), url };
    }),
  );
}

/** Asks for realistic pictures of a style from a coloured sketch (a PNG). Nothing is saved by this call. */
export async function aiRender(styleId: string, sketch: Blob, note: string, count: number): Promise<Generated[]> {
  const bytes = new Uint8Array(await sketch.arrayBuffer());
  let binary = '';
  for (let start = 0; start < bytes.length; start += 0x8000) binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  return generatedImages(`/api/ai/render/${styleId}`, { sketch: btoa(binary), note, count });
}

/** Asks for a repeating motif from a description. Nothing is saved by this call. */
export function aiMotif(description: string): Promise<Generated[]> {
  return generatedImages('/api/ai/motif', { description });
}

type Query<T> = { data: T | undefined; loading: boolean; failed: boolean };

function useQuery<T>(key: string, load: () => Promise<T>): Query<T> {
  const revision = useRevision((s) => s.revision);
  const [state, setState] = useState<{ key: string; data: T | undefined; failed: boolean; done: boolean }>({
    key,
    data: undefined,
    failed: false,
    done: false,
  });

  useEffect(() => {
    let cancelled = false;
    load().then(
      (data) => !cancelled && setState({ key, data, failed: false, done: true }),
      () => !cancelled && setState({ key, data: undefined, failed: true, done: true }),
    );
    return () => {
      cancelled = true;
    };
    // `load` is rebuilt on every render; `key` identifies the query.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, revision]);

  // Results of a previous query must not be shown under a new key.
  const current = state.key === key ? state : { data: undefined, failed: false, done: false };
  return { data: current.data, loading: !current.done, failed: current.failed };
}

export function useRecords<K extends CollectionName>(collection: K, filter?: Filter): Query<Entity<K>[]> {
  const shown = useEdits((state) => state.shown);
  const query = useQuery(`${collection}?${filter?.key ?? ''}=${filter?.value ?? ''}`, async () =>
    (await store.list(collection, filter)).map((record) => remember(collection, record)),
  );
  // The same list object is returned until its content changes, so that it can be an effect dependency.
  const loaded = query.data;
  const data = useMemo(
    () => loaded?.map((record) => (shown[`${collection}/${record.id}`]?.record as Entity<K> | undefined) ?? record),
    [loaded, shown, collection],
  );
  return { ...query, data };
}

/**
 * Lists only some fields of every record of a collection, for records too heavy to
 * load whole (sketches). The result cannot be edited with `patchRecord`.
 */
export function useRecordFields<K extends CollectionName, F extends keyof Entity<K> & string>(
  collection: K,
  fields: readonly F[],
): Query<Pick<Entity<K>, F | 'id'>[]> {
  const list = fields.join(',');
  return useQuery(`${collection}#${list}`, () => api<Pick<Entity<K>, F | 'id'>[]>('GET', `/api/data/${collection}?_fields=${list}`));
}

/** `data` is `null` once loaded when the record does not exist. An empty id loads nothing. */
export function useRecord<K extends CollectionName>(collection: K, id: string): Query<Entity<K> | null> {
  const key = `${collection}/${id}`;
  const edited = useEdits((state) => state.shown[key]);
  const query = useQuery(key, async () => {
    if (!id || deleted.has(key)) return null;
    const record = await store.get(collection, id);
    return record ? remember(collection, record) : null;
  });
  return query.data && edited ? { ...query, data: edited.record as Entity<K> } : query;
}
