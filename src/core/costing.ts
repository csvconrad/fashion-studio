import type { Currency, MaterialKind } from '../../shared/schema.ts';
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

export type CostLine = { kind: MaterialKind; consumption: number; waste: number; price: Money };

export type CostInput = {
  /** Currency of the result; amounts in other currencies are converted with `rates`. */
  currency: Currency;
  /** Value of one unit of a foreign currency in `currency`. */
  rates: Partial<Record<Currency, number>>;
  lines: CostLine[];
  quantity: number;
  cmt: Money;
  development: Money;
  freightPerPiece: Money;
  otherPerPiece: Money;
  dutyRate: number;
  wholesaleMultiplier: number;
  retailMultiplier: number;
  /** Retail price set by hand, in hundredths of `currency`. */
  retailOverride: number | null;
  taxRate: number;
};

export type CostResult = {
  /** Material cost per piece, by family. */
  materials: Record<MaterialKind, number>;
  materialsTotal: number;
  cmt: number;
  developmentPerPiece: number;
  costOfGoods: number;
  freight: number;
  duty: number;
  other: number;
  landedCost: number;
  wholesalePrice: number;
  retailPrice: number;
  retailPriceWithTax: number;
  /** Share of the wholesale price kept by the brand. */
  wholesaleMargin: number;
  /** Share of the retail price kept by the shop that bought at wholesale. */
  retailerMargin: number;
  /** Share of the retail price kept by the brand when it sells directly. */
  directMargin: number;
  /** Landed cost of the whole order. */
  orderCost: number;
  /** Currencies used by the inputs that have no exchange rate; they are counted at a rate of 1. */
  missingRates: Currency[];
};

const share = (price: number, cost: number) => (price > 0 ? (price - cost) / price : 0);

/**
 * Costs one garment and derives its prices. Every amount of the result is per piece
 * (except `orderCost`), in hundredths of `input.currency`, and not rounded.
 * The formulas are those of docs/COUTS.md.
 */
export function computeCost(input: CostInput): CostResult {
  const missing = new Set<Currency>();
  const convert = (money: Money): number => {
    if (money.currency === input.currency || money.amount === 0) return money.amount;
    const rate = input.rates[money.currency];
    if (rate === undefined) missing.add(money.currency);
    return money.amount * (rate ?? 1);
  };

  const materials: Record<MaterialKind, number> = { fabric: 0, trim: 0, label: 0, packaging: 0 };
  for (const line of input.lines) materials[line.kind] += convert(lineCost(line, line.price));
  const materialsTotal = materials.fabric + materials.trim + materials.label + materials.packaging;

  const cmt = convert(input.cmt);
  const developmentPerPiece = convert(input.development) / input.quantity;
  const costOfGoods = materialsTotal + cmt + developmentPerPiece;

  const freight = convert(input.freightPerPiece);
  const other = convert(input.otherPerPiece);
  // Development is paid at home: it is not part of the value declared at customs.
  const duty = (costOfGoods - developmentPerPiece) * input.dutyRate;
  const landedCost = costOfGoods + freight + duty + other;

  const wholesalePrice = landedCost * input.wholesaleMultiplier;
  const retailPrice = input.retailOverride ?? wholesalePrice * input.retailMultiplier;

  return {
    materials,
    materialsTotal,
    cmt,
    developmentPerPiece,
    costOfGoods,
    freight,
    duty,
    other,
    landedCost,
    wholesalePrice,
    retailPrice,
    retailPriceWithTax: retailPrice * (1 + input.taxRate),
    wholesaleMargin: share(wholesalePrice, landedCost),
    retailerMargin: share(retailPrice, wholesalePrice),
    directMargin: share(retailPrice, landedCost),
    orderCost: landedCost * input.quantity,
    missingRates: [...missing],
  };
}

/** The multiplier that gives a target margin: a 50 % margin is a multiplier of 2. */
export function multiplierForMargin(margin: number): number {
  return 1 / (1 - margin);
}

/** The margin a multiplier gives: a multiplier of 2.5 is a 60 % margin. */
export function marginForMultiplier(multiplier: number): number {
  return 1 - 1 / multiplier;
}
