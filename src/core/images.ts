// Browser-only helpers for images added by the user.

import { svgDataUri } from './colorway.ts';

const MAX_SIDE = 2000;

export type PreparedImage = { blob: Blob; width: number; height: number };

/**
 * Downscales a photo to at most 2000 px on its longest side before upload.
 * PNG stays PNG (transparency); everything else becomes JPEG. GIFs are sent as they are.
 * Throws when the file is not an image the browser can read.
 */
export async function prepareImage(file: Blob): Promise<PreparedImage> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    const ratio = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const width = Math.round(bitmap.width * ratio);
    const height = Math.round(bitmap.height * ratio);
    if (file.type === 'image/gif') return { blob: file, width, height };

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, width, height);
    const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.88));
    if (!blob) throw new Error('image could not be encoded');
    return { blob, width, height };
  } finally {
    bitmap.close();
  }
}

/** RGBA pixels of a small copy of the image, enough to extract its palette. */
export async function samplePixels(url: string, side = 64): Promise<Uint8ClampedArray> {
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(image, 0, 0, side, side);
  return context.getImageData(0, 0, side, side).data;
}

/**
 * Draws an SVG on a white background and returns it as a PNG, `scale` times the size
 * of its viewBox. `overlay` may draw on top before the picture is encoded.
 */
export async function svgToPng(
  svg: string,
  scale = 2,
  overlay?: (context: CanvasRenderingContext2D, width: number, height: number) => Promise<void>,
): Promise<Blob> {
  const box = /viewBox="[\d.-]+[ ,]+[\d.-]+[ ,]+([\d.]+)[ ,]+([\d.]+)"/.exec(svg);
  if (!box) throw new Error('the drawing has no viewBox');
  const [width, height] = [Number(box[1]), Number(box[2])];
  const image = new Image();
  // An SVG without a size of its own is not drawn at a dependable size by every browser.
  image.src = svgDataUri(svg.replace('<svg ', `<svg width="${width}" height="${height}" `));
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  await overlay?.(context, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('image could not be encoded'))), 'image/png'));
}
