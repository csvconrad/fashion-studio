import type { Locale } from '../shared/schema.ts';

/** The FreeSewing design drafted for each garment pack. A pack that is absent has no pattern. */
const DESIGNS: Record<string, { name: string; load: () => Promise<FreeSewingDesign> }> = {
  tshirt: { name: 'Teagan', load: async () => (await import('@freesewing/teagan')).Teagan },
  hoodie: { name: 'Hugo', load: async () => (await import('@freesewing/hugo')).Hugo },
  blouse: { name: 'Simon', load: async () => (await import('@freesewing/simon')).Simon },
  pants: { name: 'Charlie', load: async () => (await import('@freesewing/charlie')).Charlie },
  jogger: { name: 'Paco', load: async () => (await import('@freesewing/paco')).Paco },
  dress: { name: 'Sasha', load: async () => (await import('@freesewing/sasha')).Sasha },
  skirt: { name: 'Penelope', load: async () => (await import('@freesewing/penelope')).Penelope },
  jacket: { name: 'Jaeger', load: async () => (await import('@freesewing/jaeger')).Jaeger },
  coat: { name: 'Carlita', load: async () => (await import('@freesewing/carlita')).Carlita },
};

/** Fit and length options offered in the interface, when the design has them. */
const OFFERED_OPTIONS = ['chestEase', 'waistEase', 'hipsEase', 'seatEase', 'bicepsEase', 'lengthBonus', 'sleeveLengthBonus'];

/** Measured in degrees; every other body measurement is a length in millimetres. */
export const ANGLE_MEASUREMENTS = ['shoulderSlope'];

export type PatternOption = { name: string; default: number; min: number; max: number };
export type PatternDesign = {
  design: string;
  measurements: string[];
  optionalMeasurements: string[];
  /** Options in percent. */
  options: PatternOption[];
  /** Standard body measurements by size, limited to those this design uses. Lengths in millimetres. */
  standardSizes: { name: string; values: Record<string, number> }[];
};

const STANDARD_SIZES = [28, 30, 32, 34, 36, 38, 40, 42, 44, 46];

/** What the pattern of a garment pack needs. Null when the pack has no pattern. */
export async function describeDesign(packId: string): Promise<PatternDesign | null> {
  const entry = Object.hasOwn(DESIGNS, packId) ? DESIGNS[packId] : null;
  if (!entry) return null;
  const config = (await entry.load()).patternConfig;
  const models = (await import('@freesewing/models')) as unknown as Record<string, Record<string, number> | undefined>;
  const optional = config.optionalMeasurements ?? [];
  const used = [...config.measurements, ...optional];
  return {
    design: entry.name,
    measurements: config.measurements,
    optionalMeasurements: optional,
    options: OFFERED_OPTIONS.flatMap((name) => {
      const option = config.options[name];
      return typeof option === 'object' && option.pct !== undefined && option.menu
        ? [{ name, default: option.pct, min: option.min ?? 0, max: option.max ?? 100 }]
        : [];
    }),
    standardSizes: STANDARD_SIZES.flatMap((size) => {
      const model = models[`cisFemaleAdult${size}`];
      return model ? [{ name: String(size), values: Object.fromEntries(used.filter((key) => key in model).map((key) => [key, model[key]])) }] : [];
    }),
  };
}

// FreeSewing's own French file is not translated, so the usual cutting instructions are translated here.
const FRENCH: Record<string, string> = {
  cut: 'Couper',
  cutOnFold: 'Couper au pli',
  cutOnFoldAndGrainline: 'Couper au pli / Droit-fil',
  grainline: 'Droit-fil',
  fabric: 'tissu principal',
  lining: 'doublure',
  interfacing: 'entoilage',
  fusible: 'thermocollant',
  facing: 'parementure',
  ribbing: 'bord-côte',
  contrast: 'tissu contrastant',
  from: 'dans',
  mirrored: 'en miroir',
  onFold: 'au pli',
  onBias: 'dans le biais',
  onFoldAndBias: 'au pli, dans le biais',
  sewTogether: 'Assembler',
  theWhiteInsideOfThisBoxShouldMeasure: 'L’intérieur blanc de ce cadre doit mesurer',
  theBlackOutsideOfThisBoxShouldMeasure: 'L’extérieur noir de ce cadre doit mesurer',
  supportFreeSewingBecomeAPatron: 'Patron généré avec FreeSewing, logiciel libre',
  chestLine: 'ligne de poitrine',
  waistLine: 'ligne de taille',
  hipLine: 'ligne de hanches',
  seatLine: 'ligne de bassin',
  matchHere: 'raccorder ici',
  centerBack: 'milieu dos',
  canvas: 'toile tailleur',
  specialty: 'tissu spécial (voir les instructions)',
  cutUndercollarSmaller: 'couper le dessous de col légèrement plus petit',
  flatFelledSeamAllowance: 'valeur de couture rabattue',
  flbFacingSide: 'côté parementure',
  flbLiningSide: 'côté doublure',
};

const humanize = (key: string) => key.replace(/([a-z])([A-Z0-9])/g, '$1 $2').toLowerCase();

async function translator(locale: Locale): Promise<(text: unknown) => string> {
  const english = (await import('@freesewing/plugin-annotations')).i18n.en;
  return (value) =>
    // Designs pass keys ("teagan:chestLine"), sometimes repeated along a line, and also plain
    // values such as piece counts. Every key found in the text is replaced; the rest is kept.
    String(value).replace(/\b([a-z][a-z0-9-]*):([A-Za-z][A-Za-z0-9]*)\b/g, (match, _namespace: string, key: string) => {
      if (locale === 'fr' && FRENCH[key]) return FRENCH[key];
      return english[match] ?? humanize(key);
    });
}

export type PatternRequest = {
  /** Lengths in millimetres, angles in degrees. */
  measurements: Record<string, number>;
  /** Seam allowance in millimetres; 0 for none. */
  seamAllowance: number;
  /** In percent, keyed by option name. */
  options: Record<string, number>;
  locale: Locale;
};

export type PatternResult =
  | { ok: true; svg: string; width: number; height: number; warnings: string[] }
  | { ok: false; error: 'no_design' }
  | { ok: false; error: 'missing_measurements'; missing: string[] }
  | { ok: false; error: 'draft_failed'; details: string[] };

/** Drafts the pattern of a garment pack at full scale (1 SVG unit = 1 mm). */
export async function draftPattern(packId: string, request: PatternRequest): Promise<PatternResult> {
  const design = await describeDesign(packId);
  if (!design) return { ok: false, error: 'no_design' };
  const missing = design.measurements.filter((name) => !(request.measurements[name] > 0));
  if (missing.length > 0) return { ok: false, error: 'missing_measurements', missing };

  const known = new Set([...design.measurements, ...design.optionalMeasurements]);
  const measurements = Object.fromEntries(Object.entries(request.measurements).filter(([name, value]) => known.has(name) && value > 0));
  // Options outside the design's own range are clamped rather than trusted.
  const options = Object.fromEntries(
    design.options.flatMap((option) => {
      const value = request.options[option.name];
      return typeof value === 'number' && Number.isFinite(value) ? [[option.name, Math.min(option.max, Math.max(option.min, value)) / 100]] : [];
    }),
  );

  const Design = await DESIGNS[packId].load();
  const { pluginTheme } = await import('@freesewing/plugin-theme');
  const { pluginI18n } = await import('@freesewing/plugin-i18n');
  try {
    const pattern = new Design({ measurements, sa: Math.min(50, Math.max(0, request.seamAllowance)), options })
      .use(pluginTheme)
      .use(pluginI18n, await translator(request.locale));
    pattern.draft();
    const logs = pattern.getLogs();
    const errors = [...(logs.pattern?.error ?? []), ...(logs.sets ?? []).flatMap((set) => set.error ?? [])].map(String);
    const svg = pattern.render();
    const size = /width="([\d.]+)mm"[^>]*height="([\d.]+)mm"/.exec(svg);
    if (!size) return { ok: false, error: 'draft_failed', details: errors.length > 0 ? errors : ['no pattern was produced'] };
    return { ok: true, svg, width: Number(size[1]), height: Number(size[2]), warnings: errors };
  } catch (error) {
    return { ok: false, error: 'draft_failed', details: [String(error)] };
  }
}
