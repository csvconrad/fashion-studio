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

export const BOARD_ITEM_KINDS = ['image', 'note', 'link', 'color'] as const;
export const SKETCH_VIEWS = ['front', 'back', 'detail'] as const;
export const ZONE_PATTERNS = ['none', 'stripes', 'dots', 'checks', 'motif'] as const;
export const PLACEMENT_TECHNIQUES = ['screenPrint', 'embroidery', 'heatTransfer', 'digitalPrint', 'patch'] as const;

const hex = z.string().regex(/^#[0-9a-f]{6}$/);
/** Path of a file stored by the server, or empty. */
const fileUrl = z.string().regex(/^(\/api\/files\/[\w-]+\.[a-z0-9]+)?$/);

/** A colour of the brand library. `reference` is free text, e.g. a Pantone or supplier code. */
export const colorSchema = z.object({
  ...record,
  brandId: z.uuid(),
  name,
  hex,
  reference: z.string().max(60),
});

/**
 * An element of an ideas board. The board belongs to a collection or to a style (`ownerId`).
 * `content` is the file path of an image, the text of a note, the URL of a link or the hex of a colour.
 */
export const boardItemSchema = z.object({
  ...record,
  ownerId: z.uuid(),
  kind: z.enum(BOARD_ITEM_KINDS),
  content: z.string().max(4000),
  label: z.string().max(200),
  x: z.number().finite(),
  y: z.number().finite(),
  w: z.number().min(20).max(4000),
  h: z.number().min(20).max(4000),
  z: z.number().int(),
  /** For a link: the preview image of the page, stored on the server. */
  preview: fileUrl.optional(),
});

/** An image of the brand that repeats as a pattern: a print drawn by the designer. */
export const motifSchema = z.object({
  ...record,
  brandId: z.uuid(),
  name,
  fileUrl: z.string().regex(/^\/api\/files\/[\w-]+\.(png|jpg)$/),
  /** Size of the image in pixels, for its proportions. */
  width: z.number().int().min(1),
  height: z.number().int().min(1),
});

const zoneId = z.string().regex(/^zone-[a-z0-9-]+$/).max(60);

/**
 * One drawing of a style. `doc` is the editable document (Paper.js JSON) and the source of truth;
 * `svg` and `zones` are derived from it at every save, for display outside the editor.
 */
export const sketchSchema = z.object({
  ...record,
  styleId: z.uuid(),
  view: z.enum(SKETCH_VIEWS),
  name: z.string().max(80),
  doc: z.string().max(8_000_000),
  svg: z.string().max(8_000_000),
  zones: z.array(z.object({ id: zoneId, label: z.string().max(60) })).max(100),
  order: z.number().int(),
});

const zoneFillSchema = z.object({
  colorId: z.uuid().nullable(),
  pattern: z.enum(ZONE_PATTERNS),
  secondColorId: z.uuid().nullable(),
  /** The imported motif repeated over the zone, when `pattern` is 'motif'. */
  motifId: z.uuid().nullable().optional(),
  scale: z.number().min(0.2).max(5),
});

/** A print or embroidery placed on a view. Position and size are fractions of the artboard width. */
const placementSchema = z.object({
  id: z.uuid(),
  name: z.string().max(80),
  technique: z.enum(PLACEMENT_TECHNIQUES),
  view: z.enum(['front', 'back']),
  fileUrl,
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  size: z.number().min(0.02).max(1),
  /** Real dimensions, in tenths of a millimetre. */
  width: z.number().int().min(0),
  height: z.number().int().min(0),
  note: z.string().max(500),
});

export const colorwaySchema = z.object({
  ...record,
  styleId: z.uuid(),
  name,
  zones: z.record(zoneId, zoneFillSchema),
  placements: z.array(placementSchema).max(30),
  order: z.number().int(),
});

export const MATERIAL_KINDS = ['fabric', 'trim', 'label', 'packaging'] as const;
export const MATERIAL_UNITS = ['m', 'yd', 'piece', 'kg', 'cone'] as const;
export type MaterialKind = (typeof MATERIAL_KINDS)[number];

const moneySchema = z.object({ amount: z.number().int().min(0), currency: z.enum(CURRENCIES) });
/** A length in tenths of a millimetre. */
const length = z.number().int();

export const supplierSchema = z.object({
  ...record,
  brandId: z.uuid(),
  name,
  country: z.string().max(80),
  contact: z.string().max(500),
  currency: z.enum(CURRENCIES),
  leadTimeDays: z.number().int().min(0).max(999),
  notes: z.string().max(2000),
});

/** A fabric, trim, label or packaging item of the brand library. */
export const materialSchema = z.object({
  ...record,
  brandId: z.uuid(),
  kind: z.enum(MATERIAL_KINDS),
  name,
  /** The supplier's own code for this material. */
  reference: z.string().max(80),
  composition: z.string().max(200),
  /** Grams per square metre; 0 when unknown or not applicable. */
  weightGsm: z.number().min(0).max(2000),
  /** Usable width of the roll; 0 when unknown or not applicable. */
  width: length.min(0),
  unit: z.enum(MATERIAL_UNITS),
  /** Price for one unit. */
  price: moneySchema,
  /** Minimum order quantity, in units; 0 when there is none. */
  moq: z.number().min(0),
  supplierId: z.uuid().nullable(),
  photoUrl: fileUrl,
  notes: z.string().max(2000),
});

/**
 * One line of a style's bill of materials. A line may wait for its material
 * (`materialId` null): `kind` then says what is expected there.
 */
export const bomItemSchema = z.object({
  ...record,
  styleId: z.uuid(),
  materialId: z.uuid().nullable(),
  kind: z.enum(MATERIAL_KINDS),
  placement: z.string().max(120),
  /** Quantity for one garment, in the material's unit. */
  consumption: z.number().min(0),
  /** Share lost when cutting, e.g. 0.05. */
  waste: z.number().min(0).max(1),
  /** Null when the line applies to every colorway. */
  colorwayId: z.uuid().nullable(),
  note: z.string().max(500),
  order: z.number().int(),
});

/**
 * A point of measure of a style. `base` is the value at the style's base size;
 * `grades` holds, for each other size, the difference from the base value.
 */
export const measurementSchema = z.object({
  ...record,
  styleId: z.uuid(),
  code: z.string().trim().min(1).max(8),
  label: z.string().trim().min(1).max(120),
  method: z.string().max(300),
  base: length.min(0),
  tolPlus: length.min(0),
  tolMinus: length.min(0),
  grades: z.record(z.string().max(12), length),
  /** Where the point is measured, drawn on a sketch: a line between two positions given as fractions of the artboard. */
  guide: z
    .object({ view: z.enum(['front', 'back']), x1: z.number().min(0).max(1), y1: z.number().min(0).max(1), x2: z.number().min(0).max(1), y2: z.number().min(0).max(1) })
    .nullable()
    .optional(),
  order: z.number().int(),
});

/**
 * The assumptions of one costing of a style: order size, factory price, shipping,
 * duties, exchange rates and price multipliers. The bill of materials is shared
 * by every scenario of the style.
 */
export const costScenarioSchema = z.object({
  ...record,
  styleId: z.uuid(),
  name,
  quantity: z.number().int().min(1).max(1_000_000),
  /** Null costs the lines common to every colorway only. */
  colorwayId: z.uuid().nullable(),
  /** Making price charged by the factory for one garment. */
  cmt: moneySchema,
  /** One-off development costs (pattern, grading, samples), spread over the quantity. */
  development: moneySchema,
  freightPerPiece: moneySchema,
  otherPerPiece: moneySchema,
  dutyRate: z.number().min(0).max(1),
  /** Value of one unit of each foreign currency in the brand's currency. */
  rates: z.partialRecord(z.enum(CURRENCIES), z.number().positive()),
  wholesaleMultiplier: z.number().min(1).max(20),
  retailMultiplier: z.number().min(1).max(20),
  /** Retail price set by hand, in hundredths of the brand's currency; null uses the multiplier. */
  retailOverride: z.number().int().min(0).nullable(),
  /** The scenario whose prices are shown in the line sheet. Absent on scenarios saved before this existed. */
  reference: z.boolean().optional(),
  order: z.number().int(),
});

export const TECHPACK_SECTIONS = ['style', 'sketch', 'colorways', 'materials', 'measurements'] as const;

/** A tech pack issued for a style: a numbered PDF that later edits of the style do not change. */
export const techpackVersionSchema = z.object({
  ...record,
  styleId: z.uuid(),
  number: z.number().int().min(1),
  locale: z.enum(LOCALES),
  note: z.string().max(500),
  fileUrl,
  /**
   * What the tech pack contained when it was issued, entry by entry, to tell what changed
   * in the next version. Absent on versions issued before this existed.
   */
  snapshot: z
    .record(z.string().max(80), z.object({ section: z.enum(TECHPACK_SECTIONS), label: z.string().max(200), value: z.string().max(4000) }))
    .optional(),
});

/**
 * A named set of body measurements, used to draft patterns. Values are keyed by
 * FreeSewing measurement name: lengths in tenths of a millimetre, `shoulderSlope` in degrees.
 */
export const bodyMeasurementSchema = z.object({
  ...record,
  brandId: z.uuid(),
  name,
  values: z.record(z.string().regex(/^[a-zA-Z]{1,40}$/), z.number().finite().min(0)),
});

export const SAMPLE_STAGES = ['proto', 'fit', 'preProduction', 'production'] as const;
export const SAMPLE_STATUSES = ['requested', 'received', 'approved', 'rejected'] as const;

/** A calendar date as YYYY-MM-DD, or empty. */
const day = z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/);

/** A sample of a style made by a workshop, with what was found when it was checked. */
export const sampleSchema = z.object({
  ...record,
  styleId: z.uuid(),
  stage: z.enum(SAMPLE_STAGES),
  status: z.enum(SAMPLE_STATUSES),
  requestedOn: day,
  receivedOn: day,
  size: z.string().max(12),
  colorwayId: z.uuid().nullable(),
  /** The workshop that made it, from the supplier library. */
  supplierId: z.uuid().nullable(),
  comments: z.string().max(4000),
  /** Changes to carry over to the tech pack; `done` once they have been. */
  corrections: z.array(z.object({ id: z.uuid(), text: z.string().trim().min(1).max(300), done: z.boolean() })).max(60),
  photos: z.array(z.string().regex(/^\/api\/files\/[\w-]+\.[a-z0-9]+$/)).max(12),
});

export type ZoneFill = z.infer<typeof zoneFillSchema>;
export type Placement = z.infer<typeof placementSchema>;

type ParentRef = { collection: CollectionName; key: string };

type EntityDef = {
  schema: z.ZodType<{ id: string }>;
  /** The collections a record may belong to; it must belong to one of them. */
  parents: ParentRef[];
  /** Other records it points to. When set they must exist, and deleting one deletes this record. */
  requires?: ParentRef[];
};

export const entities = {
  brand: { schema: brandSchema, parents: [] as ParentRef[] },
  collection: { schema: collectionSchema, parents: [{ collection: 'brand', key: 'brandId' }] as ParentRef[] },
  style: { schema: styleSchema, parents: [{ collection: 'collection', key: 'collectionId' }] as ParentRef[] },
  color: { schema: colorSchema, parents: [{ collection: 'brand', key: 'brandId' }] as ParentRef[] },
  motif: { schema: motifSchema, parents: [{ collection: 'brand', key: 'brandId' }] as ParentRef[] },
  boardItem: {
    schema: boardItemSchema,
    parents: [
      { collection: 'collection', key: 'ownerId' },
      { collection: 'style', key: 'ownerId' },
    ] as ParentRef[],
  },
  sketch: { schema: sketchSchema, parents: [{ collection: 'style', key: 'styleId' }] as ParentRef[] },
  colorway: { schema: colorwaySchema, parents: [{ collection: 'style', key: 'styleId' }] as ParentRef[] },
  supplier: { schema: supplierSchema, parents: [{ collection: 'brand', key: 'brandId' }] as ParentRef[] },
  material: { schema: materialSchema, parents: [{ collection: 'brand', key: 'brandId' }] as ParentRef[] },
  bomItem: {
    schema: bomItemSchema,
    parents: [{ collection: 'style', key: 'styleId' }] as ParentRef[],
    requires: [{ collection: 'material', key: 'materialId' }] as ParentRef[],
  },
  measurement: { schema: measurementSchema, parents: [{ collection: 'style', key: 'styleId' }] as ParentRef[] },
  costScenario: { schema: costScenarioSchema, parents: [{ collection: 'style', key: 'styleId' }] as ParentRef[] },
  bodyMeasurement: { schema: bodyMeasurementSchema, parents: [{ collection: 'brand', key: 'brandId' }] as ParentRef[] },
  sample: { schema: sampleSchema, parents: [{ collection: 'style', key: 'styleId' }] as ParentRef[] },
  techpackVersion: { schema: techpackVersionSchema, parents: [{ collection: 'style', key: 'styleId' }] as ParentRef[] },
} satisfies Record<string, EntityDef>;

const definitions: Record<CollectionName, EntityDef> = entities;

export type CollectionName =
  | 'brand'
  | 'collection'
  | 'style'
  | 'color'
  | 'boardItem'
  | 'sketch'
  | 'colorway'
  | 'supplier'
  | 'material'
  | 'bomItem'
  | 'measurement'
  | 'costScenario'
  | 'techpackVersion'
  | 'bodyMeasurement'
  | 'sample'
  | 'motif';
export type Entity<K extends CollectionName> = z.infer<(typeof entities)[K]['schema']>;
export type EntityInput<K extends CollectionName> = Omit<Entity<K>, 'createdAt' | 'updatedAt'>;
export type Filter = { key: string; value: string };

export function isCollectionName(value: string): value is CollectionName {
  return Object.hasOwn(entities, value);
}

export function childrenOf(parent: CollectionName): { collection: CollectionName; key: string }[] {
  return (Object.keys(definitions) as CollectionName[]).flatMap((collection) =>
    [...definitions[collection].parents, ...(definitions[collection].requires ?? [])]
      .filter((ref) => ref.collection === parent)
      .map((ref) => ({ collection, key: ref.key })),
  );
}

export function requiredRefs(collection: CollectionName): ParentRef[] {
  return definitions[collection].requires ?? [];
}

export function isFilterKey(collection: CollectionName, key: string): boolean {
  return entities[collection].parents.some((ref) => ref.key === key);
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
