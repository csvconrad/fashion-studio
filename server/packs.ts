import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Locale } from '../shared/schema.ts';

type Text = Record<Locale, string>;
export type PackInfo = { labels: Text; zones: Record<string, Text> };

const cache = new Map<string, PackInfo | null>();

/** Labels of a garment pack, read from its manifest. Null when the pack does not exist. */
export function packInfo(id: string, packsDir = resolve(process.env.PACKS_DIR ?? './garment-packs')): PackInfo | null {
  const key = `${packsDir}/${id}`;
  if (!cache.has(key)) {
    let info: PackInfo | null = null;
    if (/^[a-z0-9-]+$/.test(id)) {
      try {
        const manifest = JSON.parse(readFileSync(join(packsDir, id, 'pack.json'), 'utf8')) as PackInfo;
        info = { labels: manifest.labels, zones: manifest.zones ?? {} };
      } catch {
        info = null;
      }
    }
    cache.set(key, info);
  }
  return cache.get(key) ?? null;
}
