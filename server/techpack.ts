import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import pdfmake from 'pdfmake';
import type { CollectionName, Entity, Locale } from '../shared/schema.ts';
import { applyColorway, constructionDrawing, resolveFills, technicalDrawing, withDimensions, withMarkers } from '../src/core/colorway.ts';
import { gradedValue } from '../src/core/grading.ts';
import { translate, type MessageKey } from '../src/core/i18n/translate.ts';
import { sortByOrder, type TechpackData } from '../src/core/techpack.ts';
import { formatLength, formatNumber } from '../src/core/units.ts';
import type { Db } from './db.ts';
import type { PackInfo } from './packs.ts';

type Node = Record<string, unknown> | string;

/** Gathers what the tech pack of a style is built from. Null when the style does not exist. */
export function collectTechpack(db: Db, styleId: string, filesDir?: string): TechpackData | null {
  const style = db.get('style', styleId) as Entity<'style'> | undefined;
  const collection = style && (db.get('collection', style.collectionId) as Entity<'collection'> | undefined);
  const brand = collection && (db.get('brand', collection.brandId) as Entity<'brand'> | undefined);
  if (!style || !collection || !brand) return null;
  const of = <K extends CollectionName>(name: K, key: string, value: string) => db.list(name, { key, value }) as Entity<K>[];
  return {
    brand,
    collection,
    style,
    sketches: sortByOrder(of('sketch', 'styleId', styleId)),
    colorways: sortByOrder(of('colorway', 'styleId', styleId)),
    colors: of('color', 'brandId', brand.id),
    // Motif images are embedded so that the PDF needs no other file; without a files folder they are left out.
    motifs: filesDir
      ? of('motif', 'brandId', brand.id).flatMap((motif) => {
          const name = motif.fileUrl.split('/').pop() ?? '';
          const path = join(filesDir, name);
          if (!existsSync(path)) return [];
          const type = name.endsWith('.png') ? 'image/png' : 'image/jpeg';
          return [{ id: motif.id, href: `data:${type};base64,${readFileSync(path).toString('base64')}`, width: motif.width, height: motif.height }];
        })
      : [],
    bom: sortByOrder(of('bomItem', 'styleId', styleId)),
    materials: of('material', 'brandId', brand.id),
    suppliers: of('supplier', 'brandId', brand.id),
    measurements: sortByOrder(of('measurement', 'styleId', styleId)),
  };
}

export type TechpackOptions = {
  locale: Locale;
  /** Version number, or null for a preview. */
  version: number | null;
  date: Date;
  note: string;
  pack: PackInfo | null;
  /** Where uploaded artwork is stored. */
  filesDir: string;
  /** What changed since the previous version, already worded; printed on the cover when not empty. */
  changes?: { since: number; lines: string[] };
};

const PAGE_WIDTH = 612 - 80;
const GREY = '#78716c';

/**
 * Builds the pdfmake document of a tech pack, section by section as listed in
 * docs/FICHE-TECHNIQUE.md. It never contains costs or prices.
 */
export function buildTechpack(data: TechpackData, options: TechpackOptions): Record<string, unknown> {
  const { brand, collection, style } = data;
  const { locale, pack } = options;
  const t = (key: MessageKey, vars?: Record<string, string | number>) => translate(locale, key, vars);
  const length = (value: number) => formatLength(value, brand.unitSystem, locale);
  const dash = (text: string | undefined | null | false) => (text && text.trim() ? text : '—');
  /** A dimension that may not have been entered. */
  const size = (value: number) => (value > 0 ? length(value) : '—');

  const versionLabel = options.version === null ? t('tp.preview') : t('tp.version', { n: options.version });
  const date = new Intl.DateTimeFormat(locale === 'fr' ? 'fr-CA' : 'en-CA', { dateStyle: 'long' }).format(options.date);
  const season = `${t(`season.${collection.season}`)} ${collection.year}`;
  const garment = pack?.labels[locale] ?? style.garmentType;
  const zoneName = (zone: { id: string; label: string }) => zone.label || pack?.zones[zone.id]?.[locale] || zone.id.replace(/^zone-/, '');

  const views = data.sketches.filter((sketch) => sketch.view !== 'detail');
  const details = data.sketches.filter((sketch) => sketch.view === 'detail');
  const viewTitle = (sketch: Entity<'sketch'>) => sketch.name || t(`sketch.view.${sketch.view}`);
  const zones = [...new Map(views.flatMap((sketch) => sketch.zones).map((zone) => [zone.id, zone])).values()];
  const material = (id: string | null) => data.materials.find((candidate) => candidate.id === id);
  const supplier = (id: string | null | undefined) => data.suppliers.find((candidate) => candidate.id === id)?.name;
  const colorOf = (id: string | null) => data.colors.find((candidate) => candidate.id === id);

  const section = (title: string, first = false): Node => ({ text: title, style: 'h2', ...(first ? {} : { pageBreak: 'before' }) });
  const figure = (svg: string, width: number, caption: string): Node => ({
    stack: [
      { svg, width },
      { text: caption, style: 'caption' },
    ],
    alignment: 'center',
  });
  const pair = (items: Node[]): Node => ({ columns: items.map((item) => ({ width: '*', ...(item as object) })), columnGap: 16, margin: [0, 0, 0, 12] });
  const table = (widths: (string | number)[], head: string[], rows: Node[][]): Node => ({
    table: { headerRows: 1, widths, body: [head.map((text) => ({ text, style: 'th' })), ...rows] },
    layout: 'lightHorizontalLines',
    style: 'table',
  });
  const empty = (): Node => ({ text: t('tp.none'), color: GREY, italics: true });

  const content: Node[] = [];

  // 1. Cover
  content.push(
    { text: t('step.techpack').toUpperCase(), style: 'eyebrow' },
    { text: style.name, style: 'h1' },
    { text: `${style.code} · ${garment}`, color: GREY, margin: [0, 0, 0, 16] },
    {
      table: {
        widths: [120, '*'],
        body: [
          [t('tp.collection'), `${collection.name} — ${season}`],
          [t('style.sizeRange'), style.sizeRange.join(' · ')],
          [t('style.baseSize'), style.baseSize],
          [t('tp.versionLabel'), `${versionLabel}${options.note ? ` — ${options.note}` : ''}`],
          [t('tp.date'), date],
          [t('tp.contact'), `${brand.name}${brand.contact ? `\n${brand.contact}` : ''}`],
          ...(style.description.trim() ? [[t('style.description'), style.description]] : []),
        ].map(([label, value]) => [{ text: label, color: GREY }, value]),
      },
      layout: 'noBorders',
      style: 'table',
      margin: [0, 0, 0, 20],
    },
  );
  if (options.changes && options.changes.lines.length > 0) {
    content.push({ text: t('techpack.changesSince', { n: options.changes.since }), style: 'h3' }, { ul: options.changes.lines, style: 'table', margin: [0, 0, 0, 14] });
  }
  if (views.length > 0) content.push(pair(views.map((sketch) => figure(technicalDrawing(sketch.svg), 200, viewTitle(sketch)))));

  // 2. Technical sketches
  content.push(section(t('tp.sketches')));
  if (views.length + details.length === 0) content.push(empty());
  for (const sketch of [...views, ...details]) content.push(figure(technicalDrawing(sketch.svg), 330, viewTitle(sketch)));

  // 3. Construction: the drawings with their annotations
  const annotated = data.sketches.filter((sketch) => sketch.svg.includes('<text'));
  content.push(section(t('tp.construction')));
  if (annotated.length === 0) content.push({ text: t('tp.noAnnotations'), color: GREY, italics: true });
  for (const sketch of annotated) content.push(figure(constructionDrawing(sketch.svg), 470, viewTitle(sketch)));

  // 4. Bill of materials
  const bomRow = (line: Entity<'bomItem'>): Node[] => {
    const used = material(line.materialId);
    const colorway = data.colorways.find((candidate) => candidate.id === line.colorwayId);
    return [
      dash(line.placement),
      used
        ? { stack: [used.name, ...(used.reference ? [{ text: used.reference, color: GREY }] : [])] }
        : { text: t('bom.toChoose', { kind: t(`materialKind.${line.kind}`) }), italics: true },
      {
        stack: [
          dash(used?.composition),
          ...(used && (used.weightGsm > 0 || used.width > 0)
            ? [{ text: [used.weightGsm > 0 && `${formatNumber(used.weightGsm, locale)} g/m²`, used.width > 0 && length(used.width)].filter(Boolean).join(' · '), color: GREY }]
            : []),
        ],
      },
      dash(supplier(used?.supplierId)),
      colorway ? colorway.name : t('bom.allColorways'),
      used ? `${formatNumber(line.consumption, locale)} ${t(`unitShort.${used.unit}`)}` : formatNumber(line.consumption, locale),
    ];
  };
  const bomHead = [t('bom.placement'), t('bom.material'), t('tp.composition'), t('material.supplier'), t('bom.colorway'), t('bom.consumption')];
  const bomWidths = ['auto', '*', '*', 'auto', 'auto', 'auto'];
  content.push(section(t('tp.bom')));
  content.push(data.bom.length > 0 ? table(bomWidths, bomHead, data.bom.map(bomRow)) : empty());

  // 5. Colorways
  content.push(section(t('step.colorways')));
  if (data.colorways.length === 0) content.push(empty());
  data.colorways.forEach((colorway, index) => {
    const fills = resolveFills(colorway, data.colors, data.motifs);
    content.push({ text: colorway.name, style: 'h3', ...(index > 0 ? { pageBreak: 'before' } : {}) });
    if (views.length > 0) content.push(pair(views.map((sketch) => figure(applyColorway(technicalDrawing(sketch.svg), fills), 190, viewTitle(sketch)))));
    content.push(
      table(
        ['*', '*', 'auto', 'auto'],
        [t('colorways.zones'), t('tp.color'), t('tp.reference'), t('colorways.pattern')],
        zones.map((zone) => {
          const fill = colorway.zones[zone.id];
          const color = colorOf(fill?.colorId ?? null);
          const second = colorOf(fill?.secondColorId ?? null);
          const patterned = color && second && fill.pattern !== 'none';
          return [
            zoneName(zone),
            color
              ? { columns: [{ canvas: [{ type: 'rect', x: 0, y: 1, w: 9, h: 9, color: color.hex, lineColor: '#a8a29e' }], width: 14 }, color.name] }
              : { text: t('colorways.noColor'), italics: true },
            dash(color && (color.reference || color.hex.toUpperCase())),
            patterned ? `${t(`pattern.${fill.pattern}`)} — ${second.name}` : t('pattern.none'),
          ];
        }),
      ),
    );
  });

  // 6. Placements
  const placed = data.colorways.filter((colorway) => colorway.placements.length > 0);
  if (placed.length > 0) {
    content.push(section(t('colorways.placements')));
    for (const colorway of placed) {
      const fills = resolveFills(colorway, data.colors, data.motifs);
      content.push({ text: colorway.name, style: 'h3' });
      const marked = views.filter((sketch) => colorway.placements.some((placement) => placement.view === sketch.view));
      content.push(
        pair(
          marked.map((sketch) => {
            const markers = colorway.placements
              .map((placement, index) => ({ ...placement, label: String(index + 1) }))
              .filter((placement) => placement.view === sketch.view);
            return figure(withMarkers(applyColorway(technicalDrawing(sketch.svg), fills), markers), 190, viewTitle(sketch));
          }),
        ),
      );
      content.push(
        table(
          ['auto', '*', 'auto', 'auto', 'auto', '*'],
          ['N°', t('colorways.placementName'), t('colorways.technique'), t('colorways.placementView'), t('tp.dimensions'), t('colorways.placementNote')],
          colorway.placements.map((placement, index) => [
            String(index + 1),
            placement.name,
            t(`technique.${placement.technique}`),
            t(`sketch.view.${placement.view}`),
            placement.width > 0 || placement.height > 0 ? `${size(placement.width)} × ${size(placement.height)}` : '—',
            dash(placement.note),
          ]),
        ),
      );
      const artworks = colorway.placements
        .map((placement, index) => ({ label: `${index + 1}. ${placement.name}`, path: join(options.filesDir, placement.fileUrl.split('/').pop() ?? '') }))
        // The PDF engine reads PNG and JPEG only.
        .filter((artwork) => /\.(png|jpg)$/.test(artwork.path) && existsSync(artwork.path));
      if (artworks.length > 0) {
        content.push({
          columns: artworks.map((artwork) => ({ width: 110, stack: [{ image: artwork.path, fit: [100, 100] }, { text: artwork.label, style: 'caption' }] })),
          columnGap: 12,
          margin: [0, 12, 0, 12],
        });
      }
    }
  }

  // 7. Measurement chart
  content.push(section(t('tp.measurements')));
  content.push({ text: t('tp.measurementsNote', { size: style.baseSize }), color: GREY, margin: [0, 0, 0, 8] });
  // Where each point is measured, on the views that carry measurement lines.
  const guided = views.filter((sketch) => data.measurements.some((point) => point.guide?.view === sketch.view));
  if (guided.length > 0) {
    content.push(
      pair(
        guided.map((sketch) =>
          figure(
            withDimensions(
              technicalDrawing(sketch.svg),
              data.measurements.flatMap((point) => (point.guide?.view === sketch.view ? [{ ...point.guide, label: point.code }] : [])),
            ),
            guided.length > 1 ? 240 : 330,
            viewTitle(sketch),
          ),
        ),
      ),
    );
  }
  content.push(
    data.measurements.length > 0
      ? table(
          ['auto', '*', 'auto', 'auto', 'auto'],
          [t('pom.code'), t('pom.label'), t('tp.tolMinus'), t('tp.tolPlus'), style.baseSize],
          data.measurements.map((point) => [
            point.code,
            { stack: [point.label, ...(point.method ? [{ text: point.method, color: GREY }] : [])] },
            `− ${length(point.tolMinus)}`,
            `+ ${length(point.tolPlus)}`,
            { text: length(point.base), bold: true },
          ]),
        )
      : empty(),
  );

  // 8. Grading
  content.push(section(t('tp.grading')));
  content.push(
    data.measurements.length > 0
      ? table(
          ['auto', '*', ...style.sizeRange.map(() => 'auto')],
          [t('pom.code'), t('pom.label'), ...style.sizeRange],
          data.measurements.map((point) => [
            point.code,
            point.label,
            ...style.sizeRange.map((size) => {
              const value = gradedValue(point, size, style.baseSize);
              return { text: value === null ? '—' : length(value), bold: size === style.baseSize };
            }),
          ]),
        )
      : empty(),
  );

  // 9. Labelling and packaging
  const finishing = data.bom.filter((line) => line.kind === 'label' || line.kind === 'packaging');
  content.push(section(t('tp.finishing')));
  content.push(
    finishing.length > 0
      ? table(
          ['*', '*', '*', '*'],
          [t('bom.placement'), t('bom.material'), t('tp.composition'), t('library.notes')],
          finishing.map((line) => {
            const used = material(line.materialId);
            return [dash(line.placement), used ? used.name : { text: t('bom.toChoose', { kind: t(`materialKind.${line.kind}`) }), italics: true }, dash(used?.composition), dash(line.note || used?.notes)];
          }),
        )
      : empty(),
  );

  // 10. Quality
  content.push({ text: t('style.qualityNotes'), style: 'h2', margin: [0, 24, 0, 8] });
  content.push(style.qualityNotes.trim() ? style.qualityNotes : empty());

  return {
    pageSize: 'LETTER',
    pageMargins: [40, 64, 40, 48],
    info: { title: `${t('step.techpack')} ${style.code} ${style.name}`, author: brand.name },
    defaultStyle: { font: 'Roboto', fontSize: 10, lineHeight: 1.2 },
    styles: {
      eyebrow: { fontSize: 9, color: GREY, characterSpacing: 2 },
      h1: { fontSize: 26, margin: [0, 4, 0, 2] },
      h2: { fontSize: 15, bold: true, margin: [0, 0, 0, 10] },
      h3: { fontSize: 11, bold: true, margin: [0, 6, 0, 8] },
      th: { bold: true, fillColor: '#f5f5f4' },
      table: { fontSize: 8.5 },
      caption: { fontSize: 8, color: GREY, margin: [0, 2, 0, 10] },
    },
    header: {
      margin: [40, 26, 40, 0],
      columns: [
        { text: brand.name.toUpperCase(), bold: true, fontSize: 8, characterSpacing: 1.5 },
        { text: `${style.code} · ${style.name} · ${season} · ${versionLabel}`, alignment: 'right', fontSize: 8, color: GREY },
      ],
    },
    footer: (page: number, pages: number) => ({
      margin: [40, 16, 40, 0],
      columns: [
        { text: date, fontSize: 8, color: GREY },
        { text: t('tp.page', { page, pages }), alignment: 'right', fontSize: 8, color: GREY },
      ],
    }),
    content,
    // Content width, for callers that size things to the page.
    pageWidth: PAGE_WIDTH,
  };
}

let configuredFor: string | null = null;

/** Renders a pdfmake document. Files may be read from the fonts folder and `filesDir` only; nothing is fetched. */
export async function renderPdf(document: Record<string, unknown>, filesDir: string): Promise<Buffer> {
  if (configuredFor !== filesDir) {
    const fonts = join(dirname(createRequire(import.meta.url).resolve('pdfmake/package.json')), 'fonts', 'Roboto');
    pdfmake.setFonts({
      Roboto: {
        normal: join(fonts, 'Roboto-Regular.ttf'),
        bold: join(fonts, 'Roboto-Medium.ttf'),
        italics: join(fonts, 'Roboto-Italic.ttf'),
        bolditalics: join(fonts, 'Roboto-MediumItalic.ttf'),
      },
    });
    pdfmake.setLocalAccessPolicy((path) => path.startsWith(fonts) || path.startsWith(filesDir));
    pdfmake.setUrlAccessPolicy(() => false);
    configuredFor = filesDir;
  }
  return pdfmake.createPdf(document).getBuffer();
}
