import { svgDataUri } from './colorway.ts';

/** Measured in degrees; every other body measurement is a length. */
export const ANGLE_MEASUREMENTS = ['shoulderSlope'];

/**
 * An HTML page that prints a pattern at full scale on a single sheet of its own
 * size. The pattern is shown through <img>, so nothing in it can run.
 */
export function printDocument(svg: string, widthMm: number, heightMm: number, title: string): string {
  const escaped = title.replace(/[&<>"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[character]!);
  return (
    `<!doctype html><html><head><meta charset="utf-8"><title>${escaped}</title>` +
    `<style>@page{size:${widthMm}mm ${heightMm}mm;margin:0}html,body{margin:0}img{display:block;width:${widthMm}mm;height:${heightMm}mm}</style>` +
    `</head><body><img src="${svgDataUri(svg)}" alt=""></body></html>`
  );
}

/** Body measurements of a standard size (millimetres, degrees for angles) as stored values (tenths of a millimetre). */
export function fromStandardSize(values: Record<string, number>): Record<string, number> {
  return Object.fromEntries(
    Object.entries(values).map(([name, value]) => [name, ANGLE_MEASUREMENTS.includes(name) ? value : Math.round(value * 10)]),
  );
}

export const PAPER_SIZES = { A4: { width: 210, height: 297 }, Letter: { width: 215.9, height: 279.4 } } as const;
export type PaperSize = keyof typeof PAPER_SIZES;

/** Unprintable border kept on every sheet, in millimetres. */
const TILE_MARGIN = 10;

/** How many sheets a pattern needs on a given paper, and the part of the pattern each sheet shows. */
export function tileLayout(widthMm: number, heightMm: number, paper: PaperSize) {
  const page = PAPER_SIZES[paper];
  const tile = { width: page.width - 2 * TILE_MARGIN, height: page.height - 2 * TILE_MARGIN };
  return { page, tile, columns: Math.max(1, Math.ceil(widthMm / tile.width)), rows: Math.max(1, Math.ceil(heightMm / tile.height)) };
}

/**
 * An HTML page that prints a pattern at full scale across sheets of ordinary paper.
 * Each sheet shows one rectangle of the pattern inside a frame to trim along, and is
 * labelled with its row letter and column number (A1, A2… B1…) for assembly.
 */
export function tiledPrintDocument(svg: string, widthMm: number, heightMm: number, title: string, paper: PaperSize): string {
  const { page, tile, columns, rows } = tileLayout(widthMm, heightMm, paper);
  const escaped = title.replace(/[&<>"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[character]!);
  const source = svgDataUri(svg);
  const sheets: string[] = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const label = `${String.fromCharCode(65 + (row % 26))}${column + 1}`;
      sheets.push(
        `<section><div class="tile"><img src="${source}" alt="" style="left:${-column * tile.width}mm;top:${-row * tile.height}mm"></div>` +
          `<p>${escaped} — ${label} (${row * columns + column + 1}/${rows * columns})</p></section>`,
      );
    }
  }
  return (
    `<!doctype html><html><head><meta charset="utf-8"><title>${escaped}</title><style>` +
    `@page{size:${page.width}mm ${page.height}mm;margin:0}html,body{margin:0}` +
    `section{position:relative;width:${page.width}mm;height:${page.height}mm;page-break-after:always;overflow:hidden}` +
    `.tile{position:absolute;left:${TILE_MARGIN}mm;top:${TILE_MARGIN}mm;width:${tile.width}mm;height:${tile.height}mm;overflow:hidden;outline:0.2mm dashed #888}` +
    `img{position:absolute;width:${widthMm}mm;height:${heightMm}mm;max-width:none}` +
    `p{position:absolute;left:${TILE_MARGIN}mm;bottom:2mm;margin:0;font:8pt sans-serif;color:#555}` +
    `</style></head><body>${sheets.join('')}</body></html>`
  );
}
