import type { Locale } from '../shared/schema.ts';
import { gradedValue } from '../src/core/grading.ts';
import { translate } from '../src/core/i18n/translate.ts';
import { checkTechpack, type TechpackData } from '../src/core/techpack.ts';
import { formatLength } from '../src/core/units.ts';
import type { PackInfo } from './packs.ts';

const LANGUAGE: Record<Locale, string> = { fr: 'French', en: 'English' };

/**
 * A plain-text description of a style for the model: what it is, its materials,
 * its measurements and what the tech pack checks still report. It carries no
 * price and no personal data beyond the brand name.
 */
export function describeStyle(data: TechpackData, pack: PackInfo | null): string {
  const { brand, style, collection } = data;
  const locale = brand.locale;
  const t = (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) => translate(locale, key, vars);
  const length = (value: number) => formatLength(value, brand.unitSystem, locale);

  const bom = data.bom.map((line) => {
    const material = data.materials.find((candidate) => candidate.id === line.materialId);
    const what = material
      ? [material.name, material.composition, material.weightGsm > 0 && `${material.weightGsm} g/m²`, material.width > 0 && `width ${length(material.width)}`]
          .filter(Boolean)
          .join(', ')
      : `no material chosen yet (${t(`materialKind.${line.kind}`)})`;
    const unit = material ? t(`unitShort.${material.unit}`) : '';
    return `- [${line.id}] ${line.placement || '(no placement)'}: ${what}; consumption ${line.consumption} ${unit}; waste ${Math.round(line.waste * 100)} %`;
  });
  const measurements = data.measurements.map(
    (point) =>
      `- ${point.code} ${point.label}: ${style.sizeRange.map((size) => `${size} ${gradedValue(point, size, style.baseSize) === null ? '?' : length(gradedValue(point, size, style.baseSize)!)}`).join(', ')}`,
  );
  const issues = checkTechpack(data).map(
    (issue) => `- ${issue.blocking ? 'BLOCKING' : 'to review'}: ${t(`techpack.issue.${issue.code}`, { detail: issue.detail })}`,
  );
  const zones = [...new Set(data.sketches.flatMap((sketch) => sketch.zones.map((zone) => zone.label || pack?.zones[zone.id]?.[locale] || zone.id)))];

  return [
    `Style: ${style.name} (${style.code}), ${pack?.labels[locale] ?? style.garmentType}`,
    `Collection: ${collection.name}, ${t(`season.${collection.season}`)} ${collection.year}`,
    `Sizes: ${style.sizeRange.join(', ')}; base size ${style.baseSize}`,
    `Status: ${t(`styleStatus.${style.status}`)}`,
    style.description.trim() && `Description: ${style.description}`,
    style.qualityNotes.trim() && `Quality requirements: ${style.qualityNotes}`,
    zones.length > 0 && `Colour zones of the sketch: ${zones.join(', ')}`,
    `Colorways: ${data.colorways.map((colorway) => colorway.name).join(', ') || 'none'}`,
    `Bill of materials:\n${bom.join('\n') || '(empty)'}`,
    `Measurement chart (finished garment, flat):\n${measurements.join('\n') || '(empty)'}`,
    `Tech pack checks:\n${issues.join('\n') || 'nothing missing'}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function assistantSystemPrompt(data: TechpackData, pack: PackInfo | null): string {
  return `You are the assistant built into Atelier de Mode, a tool a beginner fashion designer uses to take a garment from idea to tech pack: sketches, colorways, bill of materials, measurement chart, costing, and the tech pack sent to the factory. She is starting her own brand and has no formal fashion training, so she relies on you to explain the trade as she goes.

Answer in ${LANGUAGE[data.brand.locale]}, in plain prose a motivated beginner can follow. When a trade term comes up, say what it means in a few words the first time. Be concrete: refer to her actual style below, name the step of the tool where something is done (Ideas, Sketch, Colorways, Materials, Measurements, Costs and prices, Tech pack), and give typical values with their usual range when that helps. Keep answers short unless she asks for depth.

You can only see what is described below; you cannot see her sketches or change anything in the tool, so describe what she should do rather than claiming to have done it. Supplier prices, factory quotes, duty rates and regulations vary by supplier and country and change over time: give orders of magnitude when useful, say plainly that they need confirming with the supplier, factory or a customs broker, and never present a figure as a quote.

Here is the style she has open.

${describeStyle(data, pack)}`;
}

export function estimateSystemPrompt(locale: Locale): string {
  return `You estimate material consumption and sewing time for garments, for a beginner designer preparing her first costing. Your estimates fill in a costing she will then check against a sewn prototype and a factory quote, so they should be realistic central values for the base size rather than cautious extremes.

For each bill of materials line you are given, estimate the quantity one garment needs at the base size, in the unit stated on that line, before cutting waste (waste is added separately). Use the fabric width when it is given: narrower fabric needs more length. For trims counted in pieces, give the count. Return every line you were given, keyed by its id exactly as written between square brackets, and no others.

Estimate the sewing time for one garment in an industrial workshop, in minutes, covering cutting, sewing and finishing.

Write each reasoning in one or two sentences, and list as caveats what you could not take into account (for example, a missing fabric width, an unusual construction, or details only visible on the sketch). Write reasoning and caveats in ${LANGUAGE[locale]}.`;
}

const SUGGESTION_TASKS = {
  bom: `Propose the bill of materials lines this garment needs and does not have yet: fabrics, trims, labels and packaging. Do not repeat a line that is already there, even under another name. For each line give where it goes on the garment, its family, and the quantity one garment needs at the base size: metres for a fabric, a count for anything else. If the bill of materials already looks complete, return no lines.`,
  measurements: `Propose the points of measure a factory needs to make this garment and that the chart does not have yet. Do not repeat a point that is already there. Each point is a measurement of the finished garment laid flat, in centimetres: give its name, how to take it in one sentence, its value at the base size, its tolerance, and how much it grows from one size to the next. If the chart already looks complete, return no points.`,
  quality: `Write the quality requirements she should give the factory for this garment: what it must withstand in wear and care, and the tests worth asking for given its fabrics. Write five to eight short lines of plain text, one requirement per line, without headings or bullet characters. Keep what is already written when it is sound, and fold it in.`,
};

export function suggestionSystemPrompt(kind: keyof typeof SUGGESTION_TASKS, locale: Locale): string {
  return `You help a beginner fashion designer complete the technical file of a garment she will have made by a factory. She reviews everything you propose and keeps only what she wants, so propose what a competent product developer would expect to find, with realistic central values rather than cautious extremes.

${SUGGESTION_TASKS[kind]}

Give each reasoning in one sentence. Write all text in ${LANGUAGE[locale]}.`;
}

/**
 * What the image model is asked to draw from a coloured sketch. Like every text sent
 * to a model, it carries no price, supplier or contact.
 */
export function renderPrompt(data: TechpackData, pack: PackInfo | null, note: string): string {
  const { style } = data;
  const fabrics = data.bom.flatMap((line) => {
    const material = line.kind === 'fabric' ? data.materials.find((candidate) => candidate.id === line.materialId) : undefined;
    if (!material) return [];
    const what = [material.name, material.composition, material.weightGsm > 0 && `${material.weightGsm} g/m²`].filter(Boolean).join(', ');
    return [`- ${line.placement || 'main fabric'}: ${what}`];
  });
  return [
    `The attached image is a flat technical sketch of a garment: ${pack?.labels.en ?? style.garmentType}${style.description.trim() ? ` (${style.description.trim()})` : ''}.`,
    'Turn it into a realistic product photograph of that same garment, as a brand would show it in a catalogue: the garment alone, seen from the same side as the sketch, on an invisible mannequin so that it keeps its volume, against a plain light grey studio background with soft even light.',
    'Stay faithful to the sketch: keep its silhouette, proportions, seams, pockets, closures and details, and the colours and patterns of every area exactly where they are. Add what a sketch cannot show: the texture and drape of the fabric, stitching, natural folds and soft shadows.',
    fabrics.length > 0 && `Fabrics:\n${fabrics.join('\n')}`,
    note.trim() && `The designer adds: ${note.trim()}`,
    'Show no person, no text, no label, no logo and no watermark, unless it is drawn on the sketch.',
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** What the image model is asked to draw for a repeating motif. */
export function motifPrompt(description: string): string {
  return `Draw one square tile of a repeating textile print: ${description.trim()}

The tile will be repeated side by side to cover fabric, so it must join with itself without a visible seam on all four edges: elements that cross an edge continue on the opposite one. Draw it flat and evenly lit, as artwork for a printer and not as a photograph of fabric: no folds, no shadows, no border, no text and no watermark.

Background: when the description names a background colour, fill the whole tile with that colour, fully opaque. When it names none, leave the background transparent, so that the colour of the garment shows between the elements.`;
}
