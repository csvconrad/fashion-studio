import { describe, expect, test } from 'vitest';
import { memoryStore } from './data/store.ts';
import { garmentPacks, garmentLabel } from './garments/index.ts';
import { en } from './i18n/en.ts';
import { fr } from './i18n/fr.ts';
import { glossary } from './i18n/glossary.ts';
import { translate } from './i18n/index.ts';
import { parseSizes, suggestStyleCode } from './styles.ts';
import { formatLength, formatMoney, formatPercent, parseLength } from './units.ts';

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
    expect(translate('en', 'step.soon', { phase: 5 })).toBe('This step arrives in phase 5 of the roadmap.');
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
