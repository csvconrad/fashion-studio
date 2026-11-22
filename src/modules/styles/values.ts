import { saveRecord, type Entity } from '../../core/data/index.ts';
import { parseSizes } from '../../core/styles.ts';

export type StyleValues = {
  name: string;
  code: string;
  garmentType: string;
  sizesText: string;
  baseSize: string;
  status: Entity<'style'>['status'];
  description: string;
  qualityNotes: string;
};

/** The base size actually used: the chosen one if still in the range, otherwise the middle size. */
export function effectiveBaseSize(values: StyleValues): string | null {
  const sizes = parseSizes(values.sizesText);
  if (!sizes) return null;
  return sizes.includes(values.baseSize) ? values.baseSize : sizes[Math.floor(sizes.length / 2)];
}

/** Saves the form values as a style. Returns null when the size range is invalid. */
export async function saveStyle(
  id: string,
  collectionId: string,
  values: StyleValues,
): Promise<Entity<'style'> | null> {
  const sizeRange = parseSizes(values.sizesText);
  const baseSize = effectiveBaseSize(values);
  if (!sizeRange || !baseSize) return null;
  return saveRecord('style', {
    id,
    collectionId,
    code: values.code,
    name: values.name,
    garmentType: values.garmentType,
    sizeRange,
    baseSize,
    status: values.status,
    description: values.description,
    qualityNotes: values.qualityNotes,
  });
}
