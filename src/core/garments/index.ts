import { z } from 'zod';
import type { Locale } from '../../../shared/schema.ts';

const packSchema = z.object({
  id: z.string().min(1),
  family: z.enum(['knit', 'woven', 'outerwear']),
  order: z.number(),
  labels: z.object({ fr: z.string().min(1), en: z.string().min(1) }),
  sizes: z.array(z.string().min(1)).min(1),
  baseSize: z.string().min(1),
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
