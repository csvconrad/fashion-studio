import type { Money } from './units.ts';

/** Quantity of material to buy for one garment: what the garment uses plus what is lost when cutting. */
export function lineQuantity(line: { consumption: number; waste: number }): number {
  return line.consumption * (1 + line.waste);
}

/**
 * Cost of one bill of materials line for one garment, in the material's own
 * currency and in hundredths, not rounded. See docs/COUTS.md, section 1.
 */
export function lineCost(line: { consumption: number; waste: number }, unitPrice: Money): Money {
  return { amount: lineQuantity(line) * unitPrice.amount, currency: unitPrice.currency };
}
