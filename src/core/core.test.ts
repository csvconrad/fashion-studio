import { describe, expect, test } from 'vitest';
import { computeCost, lineCost, lineQuantity, marginForMultiplier, multiplierForMargin, type CostInput } from './costing.ts';
import { gradedValue, ungradedSizes, uniformGrades, uniformStep } from './grading.ts';
import { applyColorway, constructionDrawing, resolveFills, technicalDrawing, withDimensions, withMarkers, zoneIdFromLabel } from './colorway.ts';
import { checkTechpack, diffSnapshots, snapshotTechpack, type TechpackData } from './techpack.ts';
import { describeChange } from './i18n/translate.ts';
import { memoryStore } from './data/store.ts';
import { garmentPacks, garmentLabel, loadFlat, packBom, packComponents, packMeasurements, zoneLabel } from './garments/index.ts';
import { en } from './i18n/en.ts';
import { fr } from './i18n/fr.ts';
import { glossary } from './i18n/glossary.ts';
import { translate } from './i18n/index.ts';
import { extractPalette, readableOn } from './palette.ts';
import { fromStandardSize, printDocument, tiledPrintDocument, tileLayout } from './pattern.ts';
import { parseSizes, suggestStyleCode } from './styles.ts';
import { formatAmount, formatLength, formatMoney, formatNumber, formatPercent, parseAmount, parseLength, parseNumber } from './units.ts';

// Intl uses non-breaking spaces; compare with ordinary ones.
const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, ' ');

describe('units', () => {
  test('formats money per language and currency', () => {
    expect(plain(formatMoney({ amount: 123450, currency: 'CAD' }, 'fr'))).toBe('1 234,50 $');
    expect(plain(formatMoney({ amount: 123450, currency: 'CAD' }, 'en'))).toBe('$1,234.50');
    expect(plain(formatMoney({ amount: 2504, currency: 'EUR' }, 'fr'))).toBe('25,04 €');
  });

  test('formats the Quebec tax rate without losing precision', () => {
    expect(plain(formatPercent(0.14975, 'fr'))).toBe('14,975 %');
    expect(formatPercent(0.14975, 'en')).toBe('14.975%');
  });

  test('formats lengths in centimetres and in eighths of an inch', () => {
    expect(formatLength(6100, 'metric', 'fr')).toBe('61,0 cm');
    expect(formatLength(6100, 'metric', 'en')).toBe('61.0 cm');
    expect(formatLength(6100, 'imperial', 'fr')).toBe('24 po');
    expect(formatLength(6160, 'imperial', 'en')).toBe('24 1/4 in');
    expect(formatLength(191, 'imperial', 'en')).toBe('3/4 in');
    expect(formatLength(0, 'imperial', 'en')).toBe('0 in');
  });

  test('parses typed lengths', () => {
    expect(parseLength('61,5', 'metric')).toBe(6150);
    expect(parseLength(' 61.5 ', 'metric')).toBe(6150);
    expect(parseLength('24 1/8', 'imperial')).toBe(6128);
    expect(parseLength('3/4', 'imperial')).toBe(191);
    expect(parseLength('24 1/8', 'metric')).toBeNull();
    expect(parseLength('1/0', 'imperial')).toBeNull();
    expect(parseLength('abc', 'metric')).toBeNull();
  });
});

describe('i18n', () => {
  test('both languages define every message with the same placeholders', () => {
    const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
    for (const key of Object.keys(fr) as (keyof typeof fr)[]) {
      expect(en[key], key).toBeTruthy();
      expect(placeholders(en[key]), key).toEqual(placeholders(fr[key]));
    }
  });

  test('fills placeholders', () => {
    expect(translate('fr', 'collection.styleCountOther', { count: 3 })).toBe('3 modèles');
    expect(translate('en', 'tp.page', { page: 2, pages: 11 })).toBe('Page 2 / 11');
  });

  test('every glossary entry has a term and a definition in both languages', () => {
    for (const [id, entry] of Object.entries(glossary)) {
      for (const locale of ['fr', 'en'] as const) {
        expect(entry[locale].term, id).toBeTruthy();
        expect(entry[locale].definition, id).toBeTruthy();
      }
    }
  });
});

describe('garment packs', () => {
  test('loads the nine packs with a base size inside their size range', () => {
    expect(garmentPacks.map((pack) => pack.id)).toEqual([
      'tshirt', 'hoodie', 'jogger', 'dress', 'skirt', 'blouse', 'pants', 'jacket', 'coat',
    ]);
    for (const pack of garmentPacks) expect(pack.sizes, pack.id).toContain(pack.baseSize);
    expect(garmentLabel('hoodie', 'fr')).toBe('Sweat à capuche');
    expect(garmentLabel('gone', 'fr')).toBe('gone');
  });
});

describe('styles', () => {
  test('parses a size list', () => {
    expect(parseSizes('XS, S ,M')).toEqual(['XS', 'S', 'M']);
    expect(parseSizes('34;36;38')).toEqual(['34', '36', '38']);
    expect(parseSizes('S, S')).toBeNull();
    expect(parseSizes(' , ')).toBeNull();
  });

  test('suggests the next free code', () => {
    expect(suggestStyleCode('FW', 2027, [])).toBe('FW27-001');
    expect(suggestStyleCode('all', 2027, ['ST27-001'])).toBe('ST27-002');
    expect(suggestStyleCode('SS', 2027, ['SS27-002', 'X'])).toBe('SS27-003');
  });
});

describe('memory store', () => {
  const BRAND = '11111111-1111-4111-8111-111111111111';
  const COLLECTION = '22222222-2222-4222-8222-222222222222';

  test('validates, stamps, filters and cascades like the server', async () => {
    let time = new Date('2026-11-22T10:00:00.000Z');
    const store = memoryStore(() => time);
    const brand = { id: BRAND, name: 'Aurore', currency: 'CAD', unitSystem: 'metric', locale: 'fr', taxRate: 0.14975, contact: '' } as const;
    const created = await store.put('brand', brand);
    expect(created.createdAt).toBe('2026-11-22T10:00:00.000Z');

    time = new Date('2026-11-23T10:00:00.000Z');
    const updated = await store.put('brand', { ...brand, name: 'Aurore II' });
    expect(updated.createdAt).toBe('2026-11-22T10:00:00.000Z');
    expect(updated.updatedAt).toBe('2026-11-23T10:00:00.000Z');

    await expect(store.put('brand', { ...brand, name: '' })).rejects.toThrow();

    await store.put('collection', { id: COLLECTION, brandId: BRAND, name: 'Hiver', season: 'FW', year: 2027, status: 'draft' });
    expect(await store.list('collection', { key: 'brandId', value: BRAND })).toHaveLength(1);
    expect(await store.list('collection', { key: 'brandId', value: COLLECTION })).toHaveLength(0);

    await store.remove('brand', BRAND);
    expect(await store.list('collection')).toEqual([]);
  });
});

describe('garment flats', () => {
  test('every zone drawn in a flat has a label in its pack, and both views share the zones they have in common', async () => {
    for (const pack of garmentPacks) {
      for (const view of ['front', 'back']) {
        const svg = await loadFlat(pack.id, view);
        if (!svg) continue;
        const ids = [...svg.matchAll(/id="(zone-[a-z0-9-]+)"/g)].map((match) => match[1]);
        expect(new Set(ids).size, `${pack.id}/${view} has duplicate zone ids`).toBe(ids.length);
        for (const id of ids) expect(pack.zones[id], `${pack.id}/${view} ${id}`).toBeDefined();
      }
    }
    for (const pack of garmentPacks) expect(await loadFlat(pack.id, 'front'), pack.id).toContain('zone-');
    expect(await loadFlat('gone', 'front')).toBeNull();
  });

  test('names a zone from the user label, then the pack, then the id', () => {
    expect(zoneLabel({ id: 'zone-body', label: 'Devant' }, 'tshirt', 'fr')).toBe('Devant');
    expect(zoneLabel({ id: 'zone-body', label: '' }, 'tshirt', 'en')).toBe('Body');
    expect(zoneLabel({ id: 'zone-empiecement', label: '' }, 'tshirt', 'fr')).toBe('empiecement');
  });
});

describe('palette', () => {
  const pixels = (...groups: [number, number, number, number, number][]) =>
    groups.flatMap(([r, g, b, a, n]) => Array.from({ length: n }, () => [r, g, b, a]).flat());

  test('finds the dominant colours, most frequent first, ignoring transparent pixels', () => {
    const image = pixels([255, 0, 0, 255, 60], [0, 0, 255, 255, 30], [0, 255, 0, 0, 500]);
    expect(extractPalette(image, 2)).toEqual(['#ff0000', '#0000ff']);
    expect(extractPalette(image, 5)).toEqual(['#ff0000', '#0000ff']);
    expect(extractPalette(pixels([0, 0, 0, 0, 10]))).toEqual([]);
  });

  test('picks a readable text colour', () => {
    expect(readableOn('#ffffff')).toBe('#000000');
    expect(readableOn('#1c1917')).toBe('#ffffff');
  });
});

describe('colorway', () => {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><g><path id="zone-body" d="M0 0Z" fill="#ffffff" stroke="#000"/>' +
    '<path id="zone-body-2" d="M0 0Z"/><path id="zone-hem" d="M0 0Z" fill="none"/></g></svg>';
  const plain = (color: string) => ({ color, pattern: 'none' as const, second: '#ffffff', scale: 1 });

  test('fills only the named zones', () => {
    const out = applyColorway(svg, { 'zone-body': plain('#e11d48') });
    expect(out).toContain('<path id="zone-body" d="M0 0Z" stroke="#000" fill="#e11d48"/>');
    expect(out).toContain('<path id="zone-body-2" d="M0 0Z"/>');
    expect(out).toContain('<path id="zone-hem" d="M0 0Z" fill="none"/>');
  });

  test('adds a fill to a zone that had none and defines patterns once', () => {
    const out = applyColorway(svg, {
      'zone-body-2': plain('#111111'),
      'zone-hem': { color: '#000000', pattern: 'stripes', second: '#ffffff', scale: 2 },
    });
    expect(out).toContain('<path id="zone-body-2" d="M0 0Z" fill="#111111"/>');
    expect(out).toContain('<path id="zone-hem" d="M0 0Z" fill="url(#cw-zone-hem)"/>');
    expect(out).toContain('<defs><pattern id="cw-zone-hem" width="48" height="48"');
    expect(out.match(/<defs>/g)).toHaveLength(1);
  });

  test('an imported motif repeats its image over the zone colour, keeping its proportions', () => {
    const image = { id: 'm', href: 'data:image/png;base64,AAAA', width: 200, height: 100 };
    const out = applyColorway(svg, { 'zone-body': { color: '#112233', pattern: 'motif', second: '#ffffff', scale: 0.5, image } });
    expect(out).toContain('xmlns:xlink="http://www.w3.org/1999/xlink"');
    expect(out).toContain('<pattern id="cw-zone-body" width="60" height="30" patternUnits="userSpaceOnUse"><rect width="60" height="30" fill="#112233"/>');
    expect(out).toContain('<image href="data:image/png;base64,AAAA" xlink:href="data:image/png;base64,AAAA" width="60" height="30"');
    expect(out).toContain('fill="url(#cw-zone-body)"');
  });

  test('a motif zone without its motif falls back to the plain colour', () => {
    const A = '11111111-1111-4111-8111-111111111111';
    const M = '22222222-2222-4222-8222-222222222222';
    const zones = { 'zone-a': { colorId: A, pattern: 'motif' as const, secondColorId: null, motifId: M, scale: 1 } };
    const colors = [{ id: A, hex: '#aa0000' }];
    expect(resolveFills({ zones }, colors)['zone-a'].pattern).toBe('none');
    const image = { id: M, href: 'data:,', width: 10, height: 10 };
    expect(resolveFills({ zones }, colors, [image])['zone-a']).toMatchObject({ pattern: 'motif', image });
  });

  test('ignores zones that the sketch does not have', () => {
    expect(applyColorway(svg, { 'zone-gone': plain('#000000') })).toBe(svg);
  });

  test('resolves colour ids, dropping unset and deleted colours', () => {
    const A = '11111111-1111-4111-8111-111111111111';
    const B = '22222222-2222-4222-8222-222222222222';
    const zone = (colorId: string | null, pattern: 'none' | 'dots', secondColorId: string | null) => ({ colorId, pattern, secondColorId, scale: 1 });
    const fills = resolveFills(
      { zones: { 'zone-a': zone(A, 'dots', B), 'zone-b': zone(null, 'none', null), 'zone-c': zone(B, 'none', null), 'zone-d': zone(A, 'dots', B.replace('2', '9')) } },
      [{ id: A, hex: '#aa0000' }],
    );
    expect(fills).toEqual({
      // The second colour B was deleted: the zone falls back to a plain fill.
      'zone-a': { color: '#aa0000', pattern: 'none', second: '#ffffff', scale: 1 },
      'zone-d': { color: '#aa0000', pattern: 'none', second: '#ffffff', scale: 1 },
    });
  });

  test('keeps only the technical drawing of an exported sketch', () => {
    const layered =
      '<svg viewBox="0 0 1 1"><g data-paper-layer="" id="garment"><g><path id="zone-a"/></g></g>' +
      '<g data-paper-layer="" id="sketch"><path d="M0 0"/></g><g id="notes"><g><text>Note</text></g></g></svg>';
    expect(technicalDrawing(layered)).toBe('<svg viewBox="0 0 1 1"><g data-paper-layer="" id="garment"><g><path id="zone-a"/></g></g></svg>');
    const template = '<svg viewBox="0 0 1 1"><path id="zone-a"/></svg>';
    expect(technicalDrawing(template)).toBe(template);
  });

  test('builds unique zone ids from labels', () => {
    expect(zoneIdFromLabel('Empiècement dos', [])).toBe('zone-empiecement-dos');
    expect(zoneIdFromLabel('Corps', ['zone-corps', 'zone-corps-2'])).toBe('zone-corps-3');
    expect(zoneIdFromLabel('***', [])).toBe('zone-zone');
  });
});

describe('amounts and numbers', () => {
  test('parses and formats typed amounts', () => {
    expect(parseAmount('9')).toBe(900);
    expect(parseAmount('12,5')).toBe(1250);
    expect(parseAmount(' 1 234.56 ')).toBe(123456);
    expect(parseAmount('12,555')).toBeNull();
    expect(parseAmount('-3')).toBeNull();
    expect(parseAmount('')).toBeNull();
    expect(formatAmount(1250, 'fr')).toBe('12,50');
    expect(formatAmount(123456, 'en')).toBe('1234.56');
  });

  test('parses and formats plain numbers', () => {
    expect(parseNumber('1,2')).toBe(1.2);
    expect(parseNumber('0.05')).toBe(0.05);
    expect(parseNumber('1e3')).toBeNull();
    expect(formatNumber(1.2, 'fr')).toBe('1,2');
    expect(formatNumber(1.23456, 'en')).toBe('1.235');
  });

  test('rounds unrounded amounts only when displaying', () => {
    expect(plain(formatMoney({ amount: 1134.4, currency: 'CAD' }, 'fr'))).toBe('11,34 $');
  });
});

describe('bill of materials line (docs/COUTS.md, example 1)', () => {
  test('jersey: 1.2 m with 5 % waste at 9.00 $ per metre costs 11.34 $', () => {
    const line = { consumption: 1.2, waste: 0.05 };
    expect(lineQuantity(line)).toBeCloseTo(1.26, 10);
    const cost = lineCost(line, { amount: 900, currency: 'CAD' });
    expect(cost.currency).toBe('CAD');
    expect(cost.amount).toBeCloseTo(1134, 8);
  });
});

describe('grading', () => {
  const sizes = ['XS', 'S', 'M', 'L', 'XL'];
  const chest = { base: 5200, grades: { XS: -500, S: -250, L: 250, XL: 500 } };

  test('a uniform step grades every size around the base', () => {
    expect(uniformGrades(sizes, 'M', 250)).toEqual(chest.grades);
    expect(uniformGrades(sizes, 'XS', 100)).toEqual({ S: 100, M: 200, L: 300, XL: 400 });
    expect(uniformGrades(sizes, '38', 100)).toBeNull();
  });

  test('gives the value at each size, null where not graded', () => {
    expect(sizes.map((size) => gradedValue(chest, size, 'M'))).toEqual([4700, 4950, 5200, 5450, 5700]);
    expect(gradedValue({ base: 5200, grades: {} }, 'L', 'M')).toBeNull();
    expect(ungradedSizes({ base: 5200, grades: { S: -250 } }, sizes, 'M')).toEqual(['XS', 'L', 'XL']);
    expect(ungradedSizes(chest, sizes, 'M')).toEqual([]);
  });

  test('recognises a uniform grading', () => {
    expect(uniformStep(chest, sizes, 'M')).toBe(250);
    expect(uniformStep({ base: 5200, grades: { ...chest.grades, XL: 600 } }, sizes, 'M')).toBeNull();
    expect(uniformStep({ base: 5200, grades: { S: -250 } }, sizes, 'M')).toBeNull();
    expect(uniformStep({ base: 100, grades: {} }, ['M'], 'M')).toBeNull();
  });
});

describe('garment pack starting points', () => {
  test('every pack proposes points of measure with unique codes and a bill of materials with a main fabric', () => {
    for (const pack of garmentPacks) {
      const pom = packMeasurements(pack.id);
      expect(pom.length, pack.id).toBeGreaterThanOrEqual(4);
      expect(new Set(pom.map((point) => point.code)).size, pack.id).toBe(pom.length);
      const bom = packBom(pack.id);
      expect(bom[0].kind, pack.id).toBe('fabric');
      expect(bom.some((line) => line.kind === 'label'), pack.id).toBe(true);
    }
    for (const pack of garmentPacks) {
      for (const point of packMeasurements(pack.id)) {
        const guide = point.guide!;
        expect(guide, `${pack.id} ${point.code}`).toBeDefined();
        for (const value of [guide.x1, guide.y1, guide.x2, guide.y2]) expect(value > 0 && value < 1, `${pack.id} ${point.code}`).toBe(true);
      }
    }
    expect(packMeasurements('gone')).toEqual([]);
    expect(packBom('gone')).toEqual([]);
  });
});

describe('costing (docs/COUTS.md)', () => {
  const cad = (amount: number) => ({ amount, currency: 'CAD' as const });
  const sundries = { kind: 'trim' as const, consumption: 1, waste: 0, price: cad(270) };
  const local: CostInput = {
    currency: 'CAD',
    rates: {},
    lines: [{ kind: 'fabric', consumption: 1.2, waste: 0.05, price: cad(900) }, sundries],
    quantity: 100,
    cmt: cad(800),
    development: cad(30000),
    freightPerPiece: cad(0),
    otherPerPiece: cad(0),
    dutyRate: 0,
    wholesaleMultiplier: 2,
    retailMultiplier: 2,
    retailOverride: null,
    taxRate: 0.14975,
  };

  test('example 1: t-shirt made locally, 100 pieces', () => {
    const cost = computeCost(local);
    expect(cost.materials.fabric).toBeCloseTo(1134, 8);
    expect(cost.developmentPerPiece).toBe(300);
    expect(cost.costOfGoods).toBeCloseTo(2504, 8);
    expect(cost.landedCost).toBeCloseTo(2504, 8);
    expect(cost.wholesalePrice).toBeCloseTo(5008, 8);
    expect(cost.retailPrice).toBeCloseTo(10016, 8);
    expect(Math.round(cost.retailPriceWithTax)).toBe(11516);
    expect(cost.wholesaleMargin).toBeCloseTo(0.5, 10);
    expect(cost.directMargin).toBeCloseTo(0.75, 10);
    expect(cost.orderCost).toBeCloseTo(250400, 6);
    expect(cost.missingRates).toEqual([]);
  });

  test('example 2: same t-shirt, 500 pieces abroad', () => {
    const cost = computeCost({
      ...local,
      rates: { USD: 1.4 },
      lines: [{ kind: 'fabric', consumption: 1.2, waste: 0.05, price: { amount: 400, currency: 'USD' } }, sundries],
      quantity: 500,
      cmt: cad(350),
      freightPerPiece: cad(120),
      dutyRate: 0.18,
    });
    expect(cost.materials.fabric).toBeCloseTo(705.6, 8);
    expect(cost.costOfGoods).toBeCloseTo(1385.6, 8);
    expect(cost.duty).toBeCloseTo(238.608, 8);
    expect(Math.round(cost.landedCost)).toBe(1744);
    expect(Math.round(cost.wholesalePrice)).toBe(3488);
    expect(Math.round(cost.retailPrice)).toBe(6977);
  });

  test('a retail price set by hand replaces the multiplier and changes the margins', () => {
    const cost = computeCost({ ...local, retailOverride: 9900 });
    expect(cost.retailPrice).toBe(9900);
    expect(cost.retailerMargin).toBeCloseTo((9900 - 5008) / 9900, 10);
    expect(cost.directMargin).toBeCloseTo((9900 - 2504) / 9900, 10);
  });

  test('reports currencies without an exchange rate and counts them at 1', () => {
    const cost = computeCost({ ...local, cmt: { amount: 350, currency: 'USD' }, freightPerPiece: { amount: 0, currency: 'EUR' } });
    expect(cost.missingRates).toEqual(['USD']);
    expect(cost.cmt).toBe(350);
  });

  test('an empty costing gives zeros, not NaN', () => {
    const cost = computeCost({ ...local, lines: [], cmt: cad(0), development: cad(0) });
    expect([cost.landedCost, cost.wholesalePrice, cost.wholesaleMargin, cost.directMargin]).toEqual([0, 0, 0, 0]);
  });

  test('margin and multiplier convert both ways', () => {
    expect(multiplierForMargin(0.5)).toBe(2);
    expect(multiplierForMargin(0.6)).toBeCloseTo(2.5, 10);
    expect(marginForMultiplier(2.5)).toBeCloseTo(0.6, 10);
  });
});

describe('sketch variants for the tech pack', () => {
  const layered =
    '<svg viewBox="0 0 800 900"><g id="garment"><path id="zone-a"/></g><g id="sketch"><path d="M0 0"/></g><g id="notes"><text>Note</text></g></svg>';

  test('the construction drawing keeps annotations and drops the freehand sketch', () => {
    expect(constructionDrawing(layered)).toBe('<svg viewBox="0 0 800 900"><g id="garment"><path id="zone-a"/></g><g id="notes"><text>Note</text></g></svg>');
    expect(constructionDrawing('<svg viewBox="0 0 1 1"><path/></svg>')).toBe('<svg viewBox="0 0 1 1"><path/></svg>');
  });

  test('markers are drawn at fractions of the artboard', () => {
    const out = withMarkers(layered, [{ x: 0.5, y: 0.4, label: '1' }]);
    expect(out).toContain('<circle cx="400" cy="360" r="26"');
    expect(out).toContain('>1</text></svg>');
    expect(withMarkers(layered, [])).toBe(layered);
  });

  test('measurement lines run between two positions with ticks and the code at the middle', () => {
    const out = withDimensions(layered, [{ x1: 0.25, y1: 0.5, x2: 0.75, y2: 0.5, label: 'A' }]);
    // A horizontal line from x=200 to x=600 at y=450, with vertical ticks.
    expect(out).toContain('M200 450L600 450M200 442L200 458M600 442L600 458');
    expect(out).toContain('<text x="400" y="457"');
    expect(out).toContain('>A</text></svg>');
    expect(withDimensions(layered, [])).toBe(layered);
  });
});

describe('tech pack checks', () => {
  const id = (n: number) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
  const stamp = { createdAt: '2026-11-22T10:00:00.000Z', updatedAt: '2026-11-22T10:00:00.000Z' };
  const drawing = '<svg viewBox="0 0 800 900"><g id="garment"><path id="zone-body" d="M0 0Z"/></g><g id="sketch"/><g id="notes"><text>Surpiqûre</text></g></svg>';
  const sketch = (n: number, view: 'front' | 'back', svg: string) => ({ ...stamp, id: id(n), styleId: id(3), view, name: '', doc: '', svg, zones: [{ id: 'zone-body', label: '' }], order: n });
  const complete: TechpackData = {
    brand: { ...stamp, id: id(1), name: 'Aurore', currency: 'CAD', unitSystem: 'metric', locale: 'fr', taxRate: 0.14975, contact: '' },
    collection: { ...stamp, id: id(2), brandId: id(1), name: 'Hiver', season: 'FW', year: 2027, status: 'draft' },
    style: { ...stamp, id: id(3), collectionId: id(2), code: 'FW27-001', name: 'Sweat', garmentType: 'hoodie', sizeRange: ['S', 'M', 'L'], baseSize: 'M', status: 'design', description: '', qualityNotes: '' },
    sketches: [sketch(4, 'front', drawing), sketch(5, 'back', drawing)],
    colors: [{ ...stamp, id: id(6), brandId: id(1), name: 'Rouge', hex: '#e11d48', reference: '' }],
    colorways: [{ ...stamp, id: id(7), styleId: id(3), name: 'Cerise', zones: { 'zone-body': { colorId: id(6), pattern: 'none', secondColorId: null, scale: 1 } }, placements: [], order: 0 }],
    suppliers: [],
    materials: [{ ...stamp, id: id(8), brandId: id(1), kind: 'fabric', name: 'Molleton', reference: '', composition: '100 % coton', weightGsm: 320, width: 18000, unit: 'm', price: { amount: 1450, currency: 'CAD' }, moq: 0, supplierId: null, photoUrl: '', notes: '' }],
    bom: [
      { ...stamp, id: id(9), styleId: id(3), materialId: id(8), kind: 'fabric', placement: 'Corps', consumption: 2, waste: 0.05, colorwayId: null, note: '', order: 0 },
      { ...stamp, id: id(0), styleId: id(3), materialId: id(8), kind: 'label', placement: 'Étiquette', consumption: 1, waste: 0, colorwayId: null, note: '', order: 1 },
    ],
    measurements: [{ ...stamp, id: id(2), styleId: id(3), code: 'A', label: 'Poitrine', method: '', base: 5800, tolPlus: 100, tolMinus: 100, grades: { S: -300, L: 300 }, guide: { view: 'front', x1: 0.3, y1: 0.3, x2: 0.7, y2: 0.3 }, order: 0 }],
  };
  const codes = (data: TechpackData) => checkTechpack(data).map((issue) => `${issue.blocking ? '!' : ''}${issue.code}`);

  test('a complete style has no issue', () => {
    expect(checkTechpack(complete)).toEqual([]);
  });

  test('the change log names what was added, removed or changed between two versions, and nothing else', () => {
    const before = snapshotTechpack(complete);
    expect(diffSnapshots(before, snapshotTechpack(structuredClone(complete)))).toEqual([]);

    const after = snapshotTechpack({
      ...complete,
      style: { ...complete.style, sizeRange: ['S', 'M', 'L', 'XL'] },
      sketches: [{ ...complete.sketches[0], svg: complete.sketches[0].svg.replace('M0 0Z', 'M0 0L5 5Z') }, complete.sketches[1]],
      bom: [{ ...complete.bom[0], consumption: 1.9 }],
      materials: [{ ...complete.materials[0], price: { amount: 9999, currency: 'CAD' } }],
      measurements: [...complete.measurements, { ...complete.measurements[0], id: id(5), code: 'B', label: 'Longueur' }],
    });
    const lines = diffSnapshots(before, after).map((change) => describeChange('fr', change));
    expect(lines).toEqual([
      'Résumé — modifié : Gamme de tailles',
      'Croquis — modifié : Face',
      'Matières — modifié : Corps',
      'Matières — retiré : Étiquette',
      // Adding a size changes the graded values printed for the existing point too.
      'Mesures — modifié : A Poitrine',
      'Mesures — ajouté : B Longueur',
    ]);
    // A price change alone is not a tech pack change: prices are never printed.
    expect(diffSnapshots(before, snapshotTechpack({ ...complete, materials: [{ ...complete.materials[0], price: { amount: 1, currency: 'CAD' } }] }))).toEqual([]);
    expect(describeChange('en', { section: 'colorways', kind: 'added', label: 'Navy' })).toBe('Colorways — added: Navy');
  });

  test('an empty style is blocked on sketches, materials and measurements', () => {
    const blank = '<svg viewBox="0 0 800 900"></svg>';
    const empty = { ...complete, sketches: [sketch(4, 'front', blank)], colorways: [], bom: [], measurements: [] };
    expect(codes(empty)).toEqual(['!noFront', '!noBack', 'noConstructionNotes', 'noColorway', '!emptyBom', '!noMeasurements']);
  });

  test('warns about what a factory would ask about, naming what is concerned', () => {
    const issues = checkTechpack({
      ...complete,
      colorways: [{ ...complete.colorways[0], zones: {} }],
      materials: [{ ...complete.materials[0], composition: ' ', weightGsm: 0 }],
      bom: [complete.bom[0], { ...complete.bom[0], id: id(0), materialId: null }],
      measurements: [{ ...complete.measurements[0], tolPlus: 0, tolMinus: 0, grades: { S: -300 }, guide: null }],
    });
    expect(issues.every((issue) => !issue.blocking)).toBe(true);
    expect(Object.fromEntries(issues.map((issue) => [issue.code, issue.detail]))).toEqual({
      zoneUncoloured: 'Cerise',
      bomWaiting: '1',
      fabricNoComposition: 'Molleton',
      fabricNoWeight: 'Molleton',
      noCareLabel: '',
      noMeasurementGuides: '',
      noTolerance: 'A',
      gradingIncomplete: 'A',
    });
  });
});

describe('pattern helpers', () => {
  test('standard sizes become stored values: lengths in tenths of a millimetre, angles unchanged', () => {
    expect(fromStandardSize({ chest: 1034, neck: 363.5, shoulderSlope: 13 })).toEqual({ chest: 10340, neck: 3635, shoulderSlope: 13 });
  });

  test('the print page is the size of the pattern and cannot run what the pattern contains', () => {
    const page = printDocument('<svg><script>alert(1)</script></svg>', 1010.25, 677.75, 'FW27 <Sweat>');
    expect(page).toContain('@page{size:1010.25mm 677.75mm;margin:0}');
    expect(page).toContain('<title>FW27 &lt;Sweat&gt;</title>');
    expect(page).not.toContain('<script>');
    expect(page).toContain('<img src="data:image/svg+xml');
  });
});

describe('interchangeable pieces', () => {
  test('each component removes pieces its own category adds, and every zone it adds has a label', async () => {
    for (const pack of garmentPacks) {
      const components = packComponents(pack.id);
      for (const component of components) {
        const siblings = components.filter((other) => other.category === component.category);
        for (const [view, svg] of Object.entries(component.views)) {
          const ids = [...svg.matchAll(/id="((?:zone|part)-[a-z0-9-]+)"/g)].map((match) => match[1]);
          expect(ids.length, `${pack.id}/${component.id}/${view}`).toBeGreaterThan(0);
          for (const id of ids) {
            // Whatever a component adds, every component of its category must be able to take away again.
            for (const sibling of siblings) expect(sibling.removes, `${pack.id}/${sibling.id} must remove ${id}`).toContain(id);
            if (id.startsWith('zone-')) expect(pack.zones[id], `${pack.id} ${id}`).toBeDefined();
          }
        }
      }
    }
    expect(packComponents('tshirt').map((component) => component.id)).toEqual(['neck-crew', 'neck-v', 'pocket-none', 'pocket-chest', 'sleeves-short', 'sleeves-long']);
    for (const pack of garmentPacks) expect(packComponents(pack.id).length, pack.id).toBeGreaterThan(0);
    expect(packComponents('gone')).toEqual([]);
  });

  test('the default pieces of a template are the ones its first components restore', async () => {
    const front = (await loadFlat('tshirt', 'front'))!;
    for (const id of ['zone-body', 'zone-neckband', 'zone-sleeve-right', 'part-sleeve-hem-right', 'part-sleeve-hem-left']) expect(front).toContain(`id="${id}"`);
    expect((await loadFlat('hoodie', 'front'))!).toContain('id="part-pocket-stitch"');
  });
});

describe('tiled pattern printing', () => {
  test('the sheet count covers the whole pattern with a 10 mm border on each sheet', () => {
    // A4 leaves 190 × 277 mm per sheet.
    expect(tileLayout(1010.25, 677.75, 'A4')).toMatchObject({ columns: 6, rows: 3 });
    expect(tileLayout(190, 277, 'A4')).toMatchObject({ columns: 1, rows: 1 });
    expect(tileLayout(190.1, 277, 'A4')).toMatchObject({ columns: 2, rows: 1 });
    expect(tileLayout(1010.25, 677.75, 'Letter')).toMatchObject({ columns: 6, rows: 3 });
  });

  test('each sheet shows its own rectangle of the full-scale pattern, labelled for assembly', () => {
    const page = tiledPrintDocument('<svg></svg>', 400, 300, 'FW27', 'A4');
    expect(page).toContain('@page{size:210mm 297mm;margin:0}');
    expect(page.match(/<section>/g)).toHaveLength(6);
    expect(page).toContain('img{position:absolute;width:400mm;height:300mm');
    expect(page).toContain('style="left:0mm;top:0mm"');
    expect(page).toContain('style="left:-380mm;top:-277mm"');
    expect(page).toContain('FW27 — A1 (1/6)');
    expect(page).toContain('FW27 — B3 (6/6)');
  });
});
