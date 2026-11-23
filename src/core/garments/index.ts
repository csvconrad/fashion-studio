import { z } from 'zod';
import { MATERIAL_KINDS, type Locale } from '../../../shared/schema.ts';

const packSchema = z.object({
  id: z.string().min(1),
  family: z.enum(['knit', 'woven', 'outerwear']),
  order: z.number(),
  labels: z.object({ fr: z.string().min(1), en: z.string().min(1) }),
  sizes: z.array(z.string().min(1)).min(1),
  baseSize: z.string().min(1),
  /** Labels of the colour zones drawn in the flats, by zone id. */
  zones: z.record(z.string(), z.object({ fr: z.string().min(1), en: z.string().min(1) })),
});

export type GarmentPack = z.infer<typeof packSchema>;

const manifests = import.meta.glob('../../../garment-packs/*/pack.json', { eager: true, import: 'default' });

export const garmentPacks: GarmentPack[] = Object.values(manifests)
  .map((manifest) => packSchema.parse(manifest))
  .sort((a, b) => a.order - b.order);

export function findPack(id: string): GarmentPack | undefined {
  return garmentPacks.find((pack) => pack.id === id);
}

/** Falls back to the raw identifier when a style refers to a pack that no longer exists. */
export function garmentLabel(id: string, locale: Locale): string {
  return findPack(id)?.labels[locale] ?? id;
}

const flats = import.meta.glob('../../../garment-packs/*/flats/*.svg', { query: '?raw', import: 'default' });

/** Loads the template drawing of a pack for a view, or null when the pack has none. */
export async function loadFlat(packId: string, view: string): Promise<string | null> {
  const load = flats[`../../../garment-packs/${packId}/flats/${view}.svg`];
  return load ? ((await load()) as string) : null;
}

/** Display name of a zone: the label typed by the user, else the pack's label, else the id. */
export function zoneLabel(zone: { id: string; label: string }, packId: string, locale: Locale): string {
  return zone.label || findPack(packId)?.zones[zone.id]?.[locale] || zone.id.replace(/^zone-/, '');
}

const text = z.object({ fr: z.string().min(1), en: z.string().min(1) });

const pomSchema = z.array(
  z.object({
    code: z.string().min(1),
    labels: text,
    method: text,
    /** Indicative value at the pack's base size, tolerance and difference per size, in tenths of a millimetre. */
    base: z.number().int().positive(),
    tolerance: z.number().int().positive(),
    step: z.number().int().positive(),
    /** Where the point is measured on the pack's own template, as fractions of the artboard. */
    guide: z.object({ view: z.enum(['front', 'back']), x1: z.number(), y1: z.number(), x2: z.number(), y2: z.number() }).optional(),
  }),
);
const bomSchema = z.array(
  z.object({
    placement: text,
    kind: z.enum(MATERIAL_KINDS),
    /** Indicative quantity for one garment, in the usual unit of that kind of material. */
    consumption: z.number().min(0),
    waste: z.number().min(0).max(1),
  }),
);

export type PackMeasurement = z.infer<typeof pomSchema>[number];
export type PackBomLine = z.infer<typeof bomSchema>[number];

const pomFiles = import.meta.glob('../../../garment-packs/*/pom.json', { eager: true, import: 'default' });
const bomFiles = import.meta.glob('../../../garment-packs/*/bom.json', { eager: true, import: 'default' });

/** Typical points of measure of a garment type, as a starting point. Empty when the pack has none. */
export function packMeasurements(packId: string): PackMeasurement[] {
  const file = pomFiles[`../../../garment-packs/${packId}/pom.json`];
  return file ? pomSchema.parse(file) : [];
}

/** Typical bill of materials of a garment type, as a starting point. Empty when the pack has none. */
export function packBom(packId: string): PackBomLine[] {
  const file = bomFiles[`../../../garment-packs/${packId}/bom.json`];
  return file ? bomSchema.parse(file) : [];
}

const componentSchema = z.object({
  id: z.string().min(1),
  /** Components of one category replace each other (one neckline, one kind of sleeve). */
  category: z.string().min(1),
  order: z.number(),
  labels: text,
  /** Names of the drawing's items this component takes the place of. */
  removes: z.array(z.string().regex(/^(zone|part)-[a-z0-9-]+$/)),
  /** Whether new pieces go under the rest of the drawing (sleeves) rather than where the removed ones were. */
  below: z.boolean(),
  /** SVG elements to add, by view. A view that is absent only has the removals applied. */
  views: z.record(z.string(), z.string()),
});

export type GarmentComponent = z.infer<typeof componentSchema>;

const componentFiles = import.meta.glob('../../../garment-packs/*/components/*.json', { eager: true, import: 'default' });

/** Interchangeable pieces of a garment type (necklines, sleeves, pockets), grouped by category. */
export function packComponents(packId: string): GarmentComponent[] {
  return Object.entries(componentFiles)
    .filter(([path]) => path.startsWith(`../../../garment-packs/${packId}/components/`))
    .map(([, file]) => componentSchema.parse(file))
    .sort((a, b) => a.category.localeCompare(b.category) || a.order - b.order);
}
