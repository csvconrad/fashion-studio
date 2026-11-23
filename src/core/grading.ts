import type { Entity } from '../../shared/schema.ts';

type Measurement = Pick<Entity<'measurement'>, 'base' | 'grades'>;

/**
 * Differences from the base value for every size, when each size step adds the
 * same amount: sizes below the base get negative differences. The base size is
 * left out. Returns null when the base size is not in the range.
 */
export function uniformGrades(sizes: string[], baseSize: string, step: number): Record<string, number> | null {
  const baseIndex = sizes.indexOf(baseSize);
  if (baseIndex < 0) return null;
  return Object.fromEntries(
    sizes.flatMap((size, index) => (index === baseIndex ? [] : [[size, (index - baseIndex) * step]])),
  );
}

/** Value of a point of measure at a size, or null when that size has not been graded yet. */
export function gradedValue(measurement: Measurement, size: string, baseSize: string): number | null {
  if (size === baseSize) return measurement.base;
  const difference = measurement.grades[size];
  return difference === undefined ? null : measurement.base + difference;
}

/** The step shared by every size, when the grading is uniform; null when it is not, or incomplete. */
export function uniformStep(measurement: Measurement, sizes: string[], baseSize: string): number | null {
  const baseIndex = sizes.indexOf(baseSize);
  const first = sizes.findIndex((_, index) => index !== baseIndex);
  if (baseIndex < 0 || first < 0) return null;
  const difference = measurement.grades[sizes[first]];
  if (difference === undefined) return null;
  const step = difference / (first - baseIndex);
  const expected = uniformGrades(sizes, baseSize, step)!;
  return sizes.every((size) => size === baseSize || measurement.grades[size] === expected[size]) ? step : null;
}

/** Sizes of the range that a point of measure has no value for. */
export function ungradedSizes(measurement: Measurement, sizes: string[], baseSize: string): string[] {
  return sizes.filter((size) => gradedValue(measurement, size, baseSize) === null);
}
