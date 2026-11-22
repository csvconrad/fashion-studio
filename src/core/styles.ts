type Season = 'SS' | 'FW' | 'all';

/** Splits "XS, S, M" into sizes. Returns null when the list is empty or has duplicates. */
export function parseSizes(text: string): string[] | null {
  const sizes = text
    .split(/[,;\n]/)
    .map((size) => size.trim())
    .filter(Boolean);
  if (sizes.length === 0 || new Set(sizes).size !== sizes.length) return null;
  return sizes;
}

/** Suggests the next free style code of a collection, e.g. "FW27-003". */
export function suggestStyleCode(season: Season, year: number, existingCodes: string[]): string {
  const prefix = `${season === 'all' ? 'ST' : season}${String(year % 100).padStart(2, '0')}`;
  const taken = new Set(existingCodes);
  for (let n = existingCodes.length + 1; ; n++) {
    const code = `${prefix}-${String(n).padStart(3, '0')}`;
    if (!taken.has(code)) return code;
  }
}
