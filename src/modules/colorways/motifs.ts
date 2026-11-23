import { useEffect, useState } from 'react';
import type { MotifImage } from '../../core/colorway.ts';
import { fetchDataUri, useRecords } from '../../core/data/index.ts';
import { useBrand } from '../brand/context.ts';

/** The brand's imported motifs with their image loaded, ready for `resolveFills`. Motifs still loading are left out. */
export function useMotifImages(): MotifImage[] {
  const brand = useBrand();
  const motifs = useRecords('motif', { key: 'brandId', value: brand.id });
  const [images, setImages] = useState<MotifImage[]>([]);
  const list = motifs.data;

  useEffect(() => {
    if (!list) return;
    let cancelled = false;
    void Promise.all(
      list.map((motif) =>
        fetchDataUri(motif.fileUrl).then(
          (href) => [{ id: motif.id, href, width: motif.width, height: motif.height }],
          () => [],
        ),
      ),
    ).then((loaded) => !cancelled && setImages(loaded.flat()));
    return () => {
      cancelled = true;
    };
  }, [list]);

  return images;
}
