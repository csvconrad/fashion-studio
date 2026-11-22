type Rgb = [number, number, number];

const toHex = ([r, g, b]: Rgb) =>
  `#${[r, g, b].map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('')}`;

/**
 * Extracts the dominant colours of an image from its RGBA pixels (median cut).
 * Transparent pixels are ignored. Returns up to `count` hex colours, most frequent first.
 */
export function extractPalette(rgba: ArrayLike<number>, count = 5): string[] {
  const pixels: Rgb[] = [];
  const step = Math.max(1, Math.floor(rgba.length / 4 / 10_000));
  for (let i = 0; i + 3 < rgba.length; i += 4 * step) {
    if (rgba[i + 3] >= 128) pixels.push([rgba[i], rgba[i + 1], rgba[i + 2]]);
  }
  if (pixels.length === 0) return [];

  const range = (box: Rgb[], channel: number) => {
    let min = 255;
    let max = 0;
    for (const pixel of box) {
      if (pixel[channel] < min) min = pixel[channel];
      if (pixel[channel] > max) max = pixel[channel];
    }
    return max - min;
  };
  const widest = (box: Rgb[]) => [0, 1, 2].reduce((best, c) => (range(box, c) > range(box, best) ? c : best), 0);

  const boxes: Rgb[][] = [pixels];
  while (boxes.length < count) {
    // Split the box with the largest colour spread; stop when every box is a single colour.
    let target = -1;
    let spread = 0;
    boxes.forEach((box, index) => {
      const value = range(box, widest(box));
      if (box.length > 1 && value > spread) [target, spread] = [index, value];
    });
    if (target < 0) break;
    const box = boxes[target];
    const channel = widest(box);
    box.sort((a, b) => a[channel] - b[channel]);
    // Cut between two different values so that identical pixels stay together.
    let cut = Math.floor(box.length / 2);
    while (cut < box.length && box[cut][channel] === box[cut - 1][channel]) cut++;
    if (cut === box.length) {
      cut = Math.floor(box.length / 2);
      while (cut > 1 && box[cut][channel] === box[cut - 1][channel]) cut--;
    }
    boxes.splice(target, 1, box.slice(0, cut), box.slice(cut));
  }

  return boxes
    .sort((a, b) => b.length - a.length)
    .map((box) => toHex([0, 1, 2].map((c) => box.reduce((sum, p) => sum + p[c], 0) / box.length) as Rgb));
}

/** Black or white, whichever reads better on the given background. */
export function readableOn(hex: string): '#000000' | '#ffffff' {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? '#000000' : '#ffffff';
}
