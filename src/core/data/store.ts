import {
  childrenOf,
  stampRecord,
  type CollectionName,
  type Entity,
  type EntityInput,
  type Filter,
} from '../../../shared/schema.ts';

export interface DataStore {
  list<K extends CollectionName>(collection: K, filter?: Filter): Promise<Entity<K>[]>;
  get<K extends CollectionName>(collection: K, id: string): Promise<Entity<K> | undefined>;
  put<K extends CollectionName>(collection: K, input: EntityInput<K>): Promise<Entity<K>>;
  /** Deletes the record and everything that belongs to it. */
  remove(collection: CollectionName, id: string): Promise<void>;
}

export class DataError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string) {
    super(`${status} ${code}`);
    this.status = status;
    this.code = code;
  }
}

export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'same-origin',
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new DataError(response.status, typeof payload?.error === 'string' ? payload.error : 'request_failed');
  }
  return (await response.json()) as T;
}

export function httpStore(onUnauthorized: () => void): DataStore {
  const call = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    try {
      return await api<T>(method, `/api/data/${path}`, body);
    } catch (error) {
      if (error instanceof DataError && error.status === 401) onUnauthorized();
      throw error;
    }
  };
  return {
    list: (collection, filter) =>
      call('GET', filter ? `${collection}?${new URLSearchParams({ [filter.key]: filter.value })}` : collection),
    get: async (collection, id) => {
      try {
        return await call('GET', `${collection}/${id}`);
      } catch (error) {
        if (error instanceof DataError && error.status === 404) return undefined;
        throw error;
      }
    },
    put: (collection, input) => call('PUT', `${collection}/${input.id}`, input),
    remove: async (collection, id) => {
      await call('DELETE', `${collection}/${id}`);
    },
  };
}

/** In-memory store with the same behaviour as the server, for tests. */
export function memoryStore(now: () => Date = () => new Date()): DataStore {
  const tables = new Map<CollectionName, Map<string, unknown>>();
  const table = (collection: CollectionName) => {
    if (!tables.has(collection)) tables.set(collection, new Map());
    return tables.get(collection)!;
  };
  const matching = (collection: CollectionName, filter?: Filter) =>
    [...table(collection).values()].filter(
      (record) => !filter || (record as Record<string, unknown>)[filter.key] === filter.value,
    );
  const removeTree = (collection: CollectionName, id: string) => {
    for (const child of childrenOf(collection)) {
      for (const record of matching(child.collection, { key: child.key, value: id })) {
        removeTree(child.collection, (record as { id: string }).id);
      }
    }
    table(collection).delete(id);
  };

  return {
    list: async <K extends CollectionName>(collection: K, filter?: Filter) =>
      matching(collection, filter) as Entity<K>[],
    get: async <K extends CollectionName>(collection: K, id: string) =>
      table(collection).get(id) as Entity<K> | undefined,
    put: async <K extends CollectionName>(collection: K, input: EntityInput<K>) => {
      const existing = table(collection).get(input.id) as Entity<K> | undefined;
      const record = stampRecord(collection, input, existing, now().toISOString());
      table(collection).set(record.id, record);
      return record;
    },
    remove: async (collection, id) => removeTree(collection, id),
  };
}
