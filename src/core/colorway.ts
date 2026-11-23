import type { Entity } from '../../shared/schema.ts';

export type ResolvedFill = {
  color: string;
  pattern: 'none' | 'stripes' | 'dots' | 'checks';
  second: string;
  scale: number;
};

const PATTERN_SIZE = 24;
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function patternDef(id: string, fill: ResolvedFill): string {
  const s = Math.round(PATTERN_SIZE * fill.scale * 100) / 100;
  const h = s / 2;
  const motif = {
    stripes: `<rect width="${s}" height="${h}" fill="${fill.second}"/>`,
    dots: `<circle cx="${h}" cy="${h}" r="${s / 4}" fill="${fill.second}"/>`,
    checks: `<rect width="${h}" height="${h}" fill="${fill.second}"/><rect x="${h}" y="${h}" width="${h}" height="${h}" fill="${fill.second}"/>`,
    none: '',
  }[fill.pattern];
  return `<pattern id="${id}" width="${s}" height="${s}" patternUnits="userSpaceOnUse"><rect width="${s}" height="${s}" fill="${fill.color}"/>${motif}</pattern>`;
}

/**
 * Colours the zones of a sketch. Zones are the elements whose id is a key of `fills`;
 * zones without an entry keep their own fill. Works on the SVG text exported by the
 * editor, so it runs the same in the browser and on the server.
 */
export function applyColorway(svg: string, fills: Record<string, ResolvedFill>): string {
  const defs: string[] = [];
  let result = svg;
  for (const [zoneId, fill] of Object.entries(fills)) {
    const tag = new RegExp(`<[a-zA-Z]+\\b[^>]*\\bid="${escapeRegExp(zoneId)}"[^>]*>`);
    result = result.replace(tag, (element) => {
      let value = fill.color;
      if (fill.pattern !== 'none') {
        const patternId = `cw-${zoneId}`;
        defs.push(patternDef(patternId, fill));
        value = `url(#${patternId})`;
      }
      const withoutFill = element.replace(/\sfill="[^"]*"/, '');
      return withoutFill.replace(/(\/?>)$/, ` fill="${value}"$1`);
    });
  }
  if (defs.length === 0) return result;
  return result.replace(/<svg\b[^>]*>/, (open) => `${open}<defs>${defs.join('')}</defs>`);
}

/**
 * Keeps only the technical drawing of a sketch, dropping the freehand sketch and the
 * annotations. The editor exports its layers in order (garment, sketch, notes), so
 * everything from the sketch layer on is cut. An SVG without layers is returned as is.
 */
export function technicalDrawing(svg: string): string {
  const start = svg.search(/<g\b[^>]*\bid="sketch"[^>]*>/);
  const end = svg.lastIndexOf('</svg>');
  return start < 0 || end < start ? svg : svg.slice(0, start) + svg.slice(end);
}

/** Keeps the technical drawing and the annotations of a sketch, dropping only the freehand sketch. */
export function constructionDrawing(svg: string): string {
  const start = svg.search(/<g\b[^>]*\bid="sketch"[^>]*>/);
  const notes = svg.search(/<g\b[^>]*\bid="notes"[^>]*>/);
  return start < 0 || notes < start ? svg : svg.slice(0, start) + svg.slice(notes);
}

/**
 * Draws a numbered marker on a sketch at each given position (fractions of the
 * artboard), to locate prints and embroideries.
 */
export function withMarkers(svg: string, markers: { x: number; y: number; label: string }[]): string {
  const box = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
  const end = svg.lastIndexOf('</svg>');
  if (!box || end < 0 || markers.length === 0) return svg;
  const [width, height] = [Number(box[1]), Number(box[2])];
  const drawn = markers
    .map(({ x, y, label }) => {
      const cx = Math.round(x * width);
      const cy = Math.round(y * height);
      return (
        `<circle cx="${cx}" cy="${cy}" r="26" fill="#ffffff" stroke="#1c1917" stroke-width="3"/>` +
        `<text x="${cx}" y="${cy + 10}" text-anchor="middle" font-size="28" font-family="Roboto" fill="#1c1917">${label.replace(/[<&>]/g, '')}</text>`
      );
    })
    .join('');
  return svg.slice(0, end) + drawn + svg.slice(end);
}

/** Turns the stored zone choices of a colorway into colours, skipping zones whose colour is unset or was deleted. */
export function resolveFills(
  colorway: Pick<Entity<'colorway'>, 'zones'>,
  colors: Pick<Entity<'color'>, 'id' | 'hex'>[],
): Record<string, ResolvedFill> {
  const hexOf = new Map(colors.map((color) => [color.id, color.hex]));
  const fills: Record<string, ResolvedFill> = {};
  for (const [zoneId, zone] of Object.entries(colorway.zones)) {
    const color = zone.colorId ? hexOf.get(zone.colorId) : undefined;
    if (!color) continue;
    const second = zone.secondColorId ? hexOf.get(zone.secondColorId) : undefined;
    fills[zoneId] = {
      color,
      second: second ?? '#ffffff',
      pattern: second || zone.pattern === 'none' ? zone.pattern : 'none',
      scale: zone.scale,
    };
  }
  return fills;
}

/** An SVG as an image source. Shown through <img>, an SVG cannot run scripts. */
export function svgDataUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Builds a zone id from a label typed by the user, unique among `taken`. */
export function zoneIdFromLabel(label: string, taken: Iterable<string>): string {
  const slug =
    label
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'zone';
  const used = new Set(taken);
  let id = `zone-${slug}`;
  for (let n = 2; used.has(id); n++) id = `zone-${slug}-${n}`;
  return id;
}
