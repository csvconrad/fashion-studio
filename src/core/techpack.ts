import type { Entity, TECHPACK_SECTIONS } from '../../shared/schema.ts';
import { resolveFills, type MotifImage } from './colorway.ts';
import { ungradedSizes } from './grading.ts';

/** Everything a tech pack is built from. Gathered by the interface for the checks and by the server for the PDF. */
export type TechpackData = {
  brand: Entity<'brand'>;
  collection: Entity<'collection'>;
  style: Entity<'style'>;
  sketches: Entity<'sketch'>[];
  colorways: Entity<'colorway'>[];
  colors: Entity<'color'>[];
  /** Imported motifs with their image embedded; the interface may leave it empty, the checks do not need it. */
  motifs?: MotifImage[];
  bom: Entity<'bomItem'>[];
  materials: Entity<'material'>[];
  suppliers: Entity<'supplier'>[];
  measurements: Entity<'measurement'>[];
};

export const ISSUE_CODES = [
  'noFront',
  'noBack',
  'emptyBom',
  'noMeasurements',
  'bomWaiting',
  'fabricNoComposition',
  'fabricNoWeight',
  'noCareLabel',
  'noColorway',
  'zoneUncoloured',
  'measurementEmpty',
  'noMeasurementGuides',
  'noTolerance',
  'gradingIncomplete',
  'noConstructionNotes',
] as const;

export type Issue = {
  code: (typeof ISSUE_CODES)[number];
  /** A blocking issue prevents issuing a version; a warning does not. */
  blocking: boolean;
  /** The step of the style where it is fixed. */
  step: 'sketch' | 'colorways' | 'materials' | 'measurements';
  /** What is concerned: names, codes or a count, already joined for display. */
  detail: string;
};

const DRAWN = /<(path|text|rect|ellipse|circle|line|polygon|polyline)\b/;

export const sortByOrder = <T extends { order: number }>(items: T[]): T[] => [...items].sort((a, b) => a.order - b.order);

/** The checks of docs/FICHE-TECHNIQUE.md, in the order of the steps. */
export function checkTechpack(data: TechpackData): Issue[] {
  const issues: Issue[] = [];
  const add = (code: Issue['code'], step: Issue['step'], blocking: boolean, detail: string | number = '') =>
    issues.push({ code, step, blocking, detail: String(detail) });

  const view = (name: 'front' | 'back') => data.sketches.find((sketch) => sketch.view === name);
  if (!DRAWN.test(view('front')?.svg ?? '')) add('noFront', 'sketch', true);
  if (!DRAWN.test(view('back')?.svg ?? '')) add('noBack', 'sketch', true);
  if (!data.sketches.some((sketch) => sketch.svg.includes('<text'))) add('noConstructionNotes', 'sketch', false);

  if (data.colorways.length === 0) {
    add('noColorway', 'colorways', false);
  } else {
    const zoneIds = new Set(data.sketches.filter((sketch) => sketch.view !== 'detail').flatMap((sketch) => sketch.zones.map((zone) => zone.id)));
    const incomplete = data.colorways.filter((colorway) => {
      const fills = resolveFills(colorway, data.colors);
      return [...zoneIds].some((id) => !fills[id]);
    });
    if (incomplete.length > 0) add('zoneUncoloured', 'colorways', false, incomplete.map((colorway) => colorway.name).join(', '));
  }

  if (data.bom.length === 0) {
    add('emptyBom', 'materials', true);
  } else {
    const waiting = data.bom.filter((line) => !data.materials.some((material) => material.id === line.materialId)).length;
    if (waiting > 0) add('bomWaiting', 'materials', false, waiting);
    const fabrics = data.materials.filter((material) => material.kind === 'fabric' && data.bom.some((line) => line.materialId === material.id));
    const names = (list: typeof fabrics) => list.map((material) => material.name).join(', ');
    const noComposition = fabrics.filter((material) => !material.composition.trim());
    const noWeight = fabrics.filter((material) => material.weightGsm === 0);
    if (noComposition.length > 0) add('fabricNoComposition', 'materials', false, names(noComposition));
    if (noWeight.length > 0) add('fabricNoWeight', 'materials', false, names(noWeight));
    if (!data.bom.some((line) => line.kind === 'label')) add('noCareLabel', 'materials', false);
  }

  if (data.measurements.length === 0) {
    add('noMeasurements', 'measurements', true);
  } else {
    const codes = (list: typeof data.measurements) => sortByOrder(list).map((point) => point.code).join(', ');
    const unset = data.measurements.filter((point) => point.base === 0);
    if (unset.length > 0) add('measurementEmpty', 'measurements', false, codes(unset));
    if (!data.measurements.some((point) => point.guide)) add('noMeasurementGuides', 'measurements', false);
    const noTolerance = data.measurements.filter((point) => point.tolPlus === 0 && point.tolMinus === 0);
    const ungraded = data.measurements.filter((point) => ungradedSizes(point, data.style.sizeRange, data.style.baseSize).length > 0);
    if (noTolerance.length > 0) add('noTolerance', 'measurements', false, codes(noTolerance));
    if (ungraded.length > 0) add('gradingIncomplete', 'measurements', false, codes(ungraded));
  }
  return issues;
}

export type Snapshot = NonNullable<Entity<'techpackVersion'>['snapshot']>;
export type Change = { section: (typeof TECHPACK_SECTIONS)[number]; kind: 'added' | 'removed' | 'changed'; label: string };

/** A short fingerprint of a long text (FNV-1a), enough to tell that a drawing changed. */
function fingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(16);
}

/**
 * What a tech pack contains, as one entry per thing a factory would notice changing:
 * each sketch, colorway, bill of materials line and point of measure, plus the style's
 * own details. Costs and anything not printed in the tech pack are left out.
 */
export function snapshotTechpack(data: TechpackData): Snapshot {
  const snapshot: Snapshot = {};
  const put = (key: string, section: Change['section'], label: string, value: unknown) => {
    snapshot[key] = { section, label: label.slice(0, 200), value: (typeof value === 'string' ? value : JSON.stringify(value)).slice(0, 4000) };
  };
  const { style } = data;
  put('style.name', 'style', 'name', `${style.name} ${style.code}`);
  put('style.sizes', 'style', 'sizes', `${style.sizeRange.join(',')} base ${style.baseSize}`);
  put('style.description', 'style', 'description', style.description);
  put('style.quality', 'style', 'quality', style.qualityNotes);

  for (const sketch of data.sketches) put(`sketch.${sketch.id}`, 'sketch', sketch.name || sketch.view, fingerprint(sketch.svg));

  const colorName = (id: string | null | undefined) => data.colors.find((color) => color.id === id)?.name ?? '';
  for (const colorway of data.colorways) {
    put(`colorways.${colorway.id}`, 'colorways', colorway.name, {
      name: colorway.name,
      zones: Object.entries(colorway.zones)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([zone, fill]) => [zone, colorName(fill.colorId), fill.pattern, colorName(fill.secondColorId), fill.motifId ?? '', fill.scale]),
      placements: colorway.placements.map((p) => [p.name, p.technique, p.view, p.width, p.height, p.note, p.fileUrl, Math.round(p.x * 100), Math.round(p.y * 100)]),
    });
  }

  for (const line of data.bom) {
    const material = data.materials.find((candidate) => candidate.id === line.materialId);
    put(`materials.${line.id}`, 'materials', line.placement || material?.name || '—', [
      line.placement, material?.name ?? '', material?.reference ?? '', material?.composition ?? '', material?.weightGsm ?? 0, material?.width ?? 0,
      line.consumption, line.colorwayId ?? '', line.note,
    ]);
  }

  for (const point of data.measurements) {
    put(`measurements.${point.id}`, 'measurements', `${point.code} ${point.label}`, [
      point.code, point.label, point.method, point.base, point.tolMinus, point.tolPlus,
      style.sizeRange.map((size) => point.grades[size] ?? null), point.guide ?? null,
    ]);
  }
  return snapshot;
}

/** What differs between two snapshots, in the order of the tech pack's sections. */
export function diffSnapshots(before: Snapshot, after: Snapshot): Change[] {
  const changes: Change[] = [];
  for (const [key, entry] of Object.entries(after)) {
    const old = before[key];
    if (!old) changes.push({ section: entry.section, kind: 'added', label: entry.label });
    else if (old.value !== entry.value) changes.push({ section: entry.section, kind: 'changed', label: entry.label });
  }
  for (const [key, entry] of Object.entries(before)) {
    if (!after[key]) changes.push({ section: entry.section, kind: 'removed', label: entry.label });
  }
  const order = ['style', 'sketch', 'colorways', 'materials', 'measurements'];
  return changes.sort((a, b) => order.indexOf(a.section) - order.indexOf(b.section));
}
