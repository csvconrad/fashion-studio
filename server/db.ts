import Database from 'better-sqlite3';
import { childrenOf, type CollectionName, type Filter } from '../shared/schema.ts';

type Row = { data: string };

export type Db = ReturnType<typeof openDb>;

export function openDb(path: string) {
  const sqlite = new Database(path);
  sqlite.pragma('journal_mode = WAL');
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS records (
      collection TEXT NOT NULL,
      id TEXT NOT NULL,
      data TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (collection, id)
    )
  `);

  const selectAll = sqlite.prepare<[string], Row>(
    'SELECT data FROM records WHERE collection = ? ORDER BY created_at, id',
  );
  const selectFiltered = sqlite.prepare<[string, string, string], Row>(
    `SELECT data FROM records WHERE collection = ? AND json_extract(data, '$.' || ?) = ?
     ORDER BY created_at, id`,
  );
  const selectOne = sqlite.prepare<[string, string], Row>(
    'SELECT data FROM records WHERE collection = ? AND id = ?',
  );
  const upsert = sqlite.prepare(
    `INSERT INTO records (collection, id, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (collection, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
  );
  const deleteOne = sqlite.prepare('DELETE FROM records WHERE collection = ? AND id = ?');

  function list(collection: CollectionName, filter?: Filter): unknown[] {
    const rows = filter
      ? selectFiltered.all(collection, filter.key, filter.value)
      : selectAll.all(collection);
    return rows.map((row) => JSON.parse(row.data));
  }

  function removeTree(collection: CollectionName, id: string): void {
    for (const child of childrenOf(collection)) {
      const rows = list(child.collection, { key: child.key, value: id }) as { id: string }[];
      for (const row of rows) removeTree(child.collection, row.id);
    }
    deleteOne.run(collection, id);
  }

  return {
    list,
    get(collection: CollectionName, id: string): unknown | undefined {
      const row = selectOne.get(collection, id);
      return row ? JSON.parse(row.data) : undefined;
    },
    put(collection: CollectionName, record: { id: string; createdAt: string; updatedAt: string }): void {
      upsert.run(collection, record.id, JSON.stringify(record), record.createdAt, record.updatedAt);
    },
    /** Deletes a record and everything that belongs to it. */
    remove: sqlite.transaction(removeTree),
    close: () => sqlite.close(),
  };
}
