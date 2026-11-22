// Browser-only helpers for images added by the user.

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
