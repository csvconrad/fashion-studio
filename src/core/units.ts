import type { Currency, Locale, UnitSystem } from '../../shared/schema.ts';

/** Money is stored as integer hundredths with its currency. */
export type Money = { amount: number; currency: Currency };

/** Lengths are stored as integer tenths of a millimetre. */
export const UNITS_PER_CM = 100;
export const UNITS_PER_INCH = 254;

const intlLocale = (locale: Locale) => (locale === 'fr' ? 'fr-CA' : 'en-CA');

/** Amounts may carry fractions of a hundredth (unrounded calculations); they are rounded here, for display. */
export function formatMoney(money: Money, locale: Locale): string {
  return new Intl.NumberFormat(intlLocale(locale), { style: 'currency', currency: money.currency }).format(
    Math.round(money.amount) / 100,
  );
}

/** Parses an amount typed with a comma or a point ("12,50") into hundredths. Null when it is not an amount. */
export function parseAmount(text: string): number | null {
  const input = text.trim().replace(/\s/g, '').replace(',', '.');
  return /^\d+(\.\d{1,2})?$/.test(input) ? Math.round(Number(input) * 100) : null;
}

/** An amount as typed in a field: no currency symbol, decimals per language ("12,50"). */
export function formatAmount(amount: number, locale: Locale): string {
  return new Intl.NumberFormat(intlLocale(locale), { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false }).format(
    amount / 100,
  );
}

/** Parses a plain non-negative number typed with a comma or a point. Null when it is not one. */
export function parseNumber(text: string): number | null {
  const input = text.trim().replace(',', '.');
  return /^\d+(\.\d+)?$/.test(input) ? Number(input) : null;
}

export function formatNumber(value: number, locale: Locale, maximumFractionDigits = 3): string {
  return new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits, useGrouping: false }).format(value);
}

export function formatPercent(rate: number, locale: Locale): string {
  return new Intl.NumberFormat(intlLocale(locale), { style: 'percent', maximumFractionDigits: 3 }).format(rate);
}

/** Metric: centimetres with one decimal. Imperial: inches to the nearest eighth. */
export function formatLength(length: number, system: UnitSystem, locale: Locale): string {
  if (system === 'metric') {
    const cm = new Intl.NumberFormat(intlLocale(locale), {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format(length / UNITS_PER_CM);
    return `${cm} cm`;
  }
  const eighths = Math.round((length / UNITS_PER_INCH) * 8);
  const sign = eighths < 0 ? '-' : '';
  const whole = Math.floor(Math.abs(eighths) / 8);
  const rest = Math.abs(eighths) % 8;
  const divisor = rest % 4 === 0 ? 4 : rest % 2 === 0 ? 2 : 1;
  const fraction = rest === 0 ? '' : `${rest / divisor}/${8 / divisor}`;
  const value = [whole > 0 || rest === 0 ? String(whole) : '', fraction].filter(Boolean).join(' ');
  return `${sign}${value} ${locale === 'fr' ? 'po' : 'in'}`;
}

/**
 * Parses a length typed in the given unit system: a decimal with comma or
 * point ("61,5"), or for inches also a fraction ("24 1/8", "3/4").
 * Returns null when the text is not a length.
 */
export function parseLength(text: string, system: UnitSystem): number | null {
  const input = text.trim().replace(',', '.');
  const perUnit = system === 'metric' ? UNITS_PER_CM : UNITS_PER_INCH;
  if (/^-?\d+(\.\d+)?$/.test(input)) return Math.round(Number(input) * perUnit);
  if (system === 'imperial') {
    const match = /^(-)?(?:(\d+)\s+)?(\d+)\/(\d+)$/.exec(input);
    if (match && Number(match[4]) !== 0) {
      const value = Number(match[2] ?? 0) + Number(match[3]) / Number(match[4]);
      return Math.round((match[1] ? -value : value) * perUnit);
    }
  }
  return null;
}
