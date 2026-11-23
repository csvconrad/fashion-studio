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
