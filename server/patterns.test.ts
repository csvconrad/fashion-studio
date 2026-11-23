import { describe, expect, test } from 'vitest';
import { describeDesign, draftPattern } from './patterns.ts';

const PACKS = ['tshirt', 'hoodie', 'blouse', 'pants', 'jogger', 'skirt', 'jacket', 'coat'];

async function size38(packId: string) {
  const design = (await describeDesign(packId))!;
  return design.standardSizes.find((size) => size.name === '38')!.values;
}

describe('patterns', () => {
  test('eight packs have a design whose standard sizes cover its required measurements; the dress has none', async () => {
    for (const packId of PACKS) {
      const design = (await describeDesign(packId))!;
      expect(design.measurements.length, packId).toBeGreaterThan(3);
      expect(design.standardSizes.length, packId).toBe(10);
      for (const name of design.measurements) expect(design.standardSizes[0].values[name], `${packId} ${name}`).toBeGreaterThan(0);
    }
    expect(await describeDesign('dress')).toBeNull();
    expect(await describeDesign('constructor')).toBeNull();
  });

  test('every design drafts without warnings at a standard size', async () => {
    for (const packId of PACKS) {
      const result = await draftPattern(packId, { measurements: await size38(packId), seamAllowance: 10, options: {}, locale: 'fr' });
      expect(result.ok, packId).toBe(true);
      if (result.ok) {
        expect(result.warnings, packId).toEqual([]);
        expect(result.width, packId).toBeGreaterThan(300);
        // No raw translation key may be left in the text printed on the pattern.
        expect(result.svg, packId).not.toMatch(/>[^<]*\b[a-z-]+:[a-zA-Z]+[^<]*<\/(text|tspan|textPath)>/);
      }
    }
  }, 30_000);

  test('the t-shirt pattern is in French or English, grows with the body and with ease', async () => {
    const measurements = await size38('tshirt');
    const draft = async (extra: Partial<Parameters<typeof draftPattern>[1]> = {}) => {
      const result = await draftPattern('tshirt', { measurements, seamAllowance: 10, options: {}, locale: 'fr', ...extra });
      if (!result.ok) throw new Error(JSON.stringify(result));
      return result;
    };
    const french = await draft();
    expect(french.svg).toContain('Couper');
    expect(french.svg).toContain('Droit-fil');
    expect((await draft({ locale: 'en' })).svg).toContain('Grainline');

    const larger = await draft({ measurements: { ...measurements, chest: measurements.chest + 120, hips: measurements.hips + 120, waist: measurements.waist + 120 } });
    expect(larger.width).toBeGreaterThan(french.width + 30);
    const looser = await draft({ options: { chestEase: 20 } });
    expect(looser.width).toBeGreaterThan(french.width);
    // Out-of-range options are clamped to the design's limits, not applied as given.
    expect((await draft({ options: { chestEase: 5000 } })).width).toBeLessThan(french.width * 1.5);
  }, 30_000);

  test('says which measurements are missing and when a pack has no pattern', async () => {
    const measurements = { ...(await size38('tshirt')) };
    delete measurements.chest;
    measurements.neck = 0;
    expect(await draftPattern('tshirt', { measurements, seamAllowance: 10, options: {}, locale: 'fr' })).toEqual({
      ok: false,
      error: 'missing_measurements',
      missing: ['chest', 'neck'],
    });
    expect(await draftPattern('dress', { measurements, seamAllowance: 10, options: {}, locale: 'fr' })).toEqual({ ok: false, error: 'no_design' });
  });
});
