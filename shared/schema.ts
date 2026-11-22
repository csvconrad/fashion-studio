import { z } from 'zod';

export const CURRENCIES = ['CAD', 'USD', 'EUR'] as const;
export const LOCALES = ['fr', 'en'] as const;
export const UNIT_SYSTEMS = ['metric', 'imperial'] as const;
export const SEASONS = ['SS', 'FW', 'all'] as const;
export const COLLECTION_STATUSES = ['draft', 'active', 'archived'] as const;
export const STYLE_STATUSES = ['idea', 'design', 'sampling', 'ready'] as const;

export type Currency = (typeof CURRENCIES)[number];
export type Locale = (typeof LOCALES)[number];
export type UnitSystem = (typeof UNIT_SYSTEMS)[number];

const record = {
  id: z.uuid(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
};

const name = z.string().trim().min(1).max(120);

export const brandSchema = z.object({
  ...record,
  name,
  currency: z.enum(CURRENCIES),
  unitSystem: z.enum(UNIT_SYSTEMS),
  locale: z.enum(LOCALES),
  taxRate: z.number().min(0).max(1),
  contact: z.string().max(500),
});

export const collectionSchema = z.object({
  ...record,
  brandId: z.uuid(),
  name,
  season: z.enum(SEASONS),
  year: z.number().int().min(2000).max(2100),
  status: z.enum(COLLECTION_STATUSES),
});

export const styleSchema = z
  .object({
    ...record,
    collectionId: z.uuid(),
    code: z.string().trim().min(1).max(40),
    name,
    garmentType: z.string().min(1).max(40),
    sizeRange: z.array(z.string().trim().min(1).max(12)).min(1).max(30),
    baseSize: z.string().trim().min(1).max(12),
    status: z.enum(STYLE_STATUSES),
    description: z.string().max(4000),
    qualityNotes: z.string().max(4000),
  })
  .refine((s) => s.sizeRange.includes(s.baseSize), {
    path: ['baseSize'],
    message: 'baseSize must be one of sizeRange',
  })
  .refine((s) => new Set(s.sizeRange).size === s.sizeRange.length, {
    path: ['sizeRange'],
    message: 'sizeRange must not contain duplicates',
  });

type ParentRef = { collection: CollectionName; key: string } | null;

export const entities = {
  brand: { schema: brandSchema, parent: null as ParentRef },
  collection: { schema: collectionSchema, parent: { collection: 'brand', key: 'brandId' } as ParentRef },
  style: { schema: styleSchema, parent: { collection: 'collection', key: 'collectionId' } as ParentRef },
};

export type CollectionName = 'brand' | 'collection' | 'style';
export type Entity<K extends CollectionName> = z.infer<(typeof entities)[K]['schema']>;
export type EntityInput<K extends CollectionName> = Omit<Entity<K>, 'createdAt' | 'updatedAt'>;
export type Filter = { key: string; value: string };

export function isCollectionName(value: string): value is CollectionName {
  return Object.hasOwn(entities, value);
}

export function childrenOf(parent: CollectionName): { collection: CollectionName; key: string }[] {
  return (Object.keys(entities) as CollectionName[]).flatMap((collection) => {
    const ref = entities[collection].parent;
    return ref && ref.collection === parent ? [{ collection, key: ref.key }] : [];
  });
}

export function isFilterKey(collection: CollectionName, key: string): boolean {
  return entities[collection].parent?.key === key;
}

type Stamped = { createdAt: string; updatedAt: string };

/**
 * Validates an incoming record and sets its timestamps. Timestamps sent by the
 * caller are ignored. Throws a ZodError when the record is invalid.
 */
export function stampRecord<K extends CollectionName>(
  collection: K,
  input: unknown,
  existing: Stamped | undefined,
  now: string,
): Entity<K> {
  const candidate = {
    ...(typeof input === 'object' && input !== null ? input : {}),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  return entities[collection].schema.parse(candidate) as Entity<K>;
}
