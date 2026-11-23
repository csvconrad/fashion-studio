import type { Entity } from '../../shared/schema.ts';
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
