import { useState } from 'react';
import { MAX_RENDER_COUNT } from '../../../shared/ai.ts';
import { applyColorway, resolveFills, technicalDrawing } from '../../core/colorway.ts';
import { aiMotif, aiRender, DataError, saveRecord, uploadFile, useRecords, type Entity, type Generated } from '../../core/data/index.ts';
import { prepareImage, svgToPng } from '../../core/images.ts';
import { useT } from '../../core/i18n/index.ts';
import { Button, Field, Notice, Term, inputClass } from '../../ui/index.tsx';
import { useBrand } from '../brand/context.ts';
import { useMotifImages } from './motifs.ts';

type Problem = 'refused' | 'failed' | 'save';
const PROBLEM_TEXT = { refused: 'render.refused', failed: 'render.failed', save: 'common.saveError' } as const;

/** Runs a request to the image model and keeps track of whether it is running and how it went wrong. */
function useGeneration() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [images, setImages] = useState<Generated[]>([]);

  async function run(request: () => Promise<Generated[]>) {
    setBusy(true);
    setProblem(null);
    try {
      setImages(await request());
    } catch (error) {
      setProblem(error instanceof DataError && error.code === 'refused' ? 'refused' : 'failed');
    } finally {
      setBusy(false);
    }
  }
  return { busy, problem, setProblem, images, setImages, run };
}

/** The coloured sketch with its placed artwork, as the picture sent to the image model. */
async function colouredSketch(svg: string, sketch: Entity<'sketch'>, colorway: Entity<'colorway'>): Promise<Blob> {
  const artwork = colorway.placements.filter((placement) => placement.view === sketch.view && placement.fileUrl);
  return svgToPng(svg, 2, async (context, width, height) => {
    for (const placement of artwork) {
      const image = new Image();
      image.src = placement.fileUrl;
      await image.decode();
      const w = placement.size * width;
      const h = (w * image.naturalHeight) / image.naturalWidth;
      context.drawImage(image, placement.x * width - w / 2, placement.y * height - h / 2, w, h);
    }
  });
}

/**
 * Realistic pictures of a colorway, drawn by the image model from the coloured sketch.
 * They are only shown; the ones the user keeps go to the ideas board of the style.
 */
export function RenderPanel({
  style,
  colorway,
  sketches,
  colors,
}: {
  style: Entity<'style'>;
  colorway: Entity<'colorway'>;
  sketches: Entity<'sketch'>[];
  colors: Entity<'color'>[];
}) {
  const t = useT();
  const motifs = useMotifImages();
  const board = useRecords('boardItem', { key: 'ownerId', value: style.id });
  const [view, setView] = useState(sketches[0].id);
  const [note, setNote] = useState('');
  const [count, setCount] = useState(1);
  const [kept, setKept] = useState<string[]>([]);
  const { busy, problem, setProblem, images, setImages, run } = useGeneration();
  const sketch = sketches.find((candidate) => candidate.id === view) ?? sketches[0];

  function generate() {
    setKept([]);
    void run(async () => {
      const svg = applyColorway(technicalDrawing(sketch.svg), resolveFills(colorway, colors, motifs));
      return aiRender(style.id, await colouredSketch(svg, sketch, colorway), note, count);
    });
  }

  async function keep(image: Generated) {
    try {
      const prepared = await prepareImage(image.blob);
      const items = board.data ?? [];
      const w = 240;
      await saveRecord('boardItem', {
        id: crypto.randomUUID(),
        ownerId: style.id,
        kind: 'image',
        content: await uploadFile(prepared.blob),
        label: t('render.boardLabel', { name: colorway.name }).slice(0, 200),
        // Below everything already on the board, so that it covers nothing.
        x: 24,
        y: Math.max(0, ...items.map((item) => item.y + item.h)) + 24,
        w,
        h: Math.max(20, Math.round((w * prepared.height) / prepared.width)),
        z: Math.max(0, ...items.map((item) => item.z)) + 1,
      });
      setKept((ids) => [...ids, image.id]);
    } catch {
      setProblem('save');
    }
  }

  return (
    <section className="rounded-xl border border-stone-200 bg-white p-4">
      <h3 className="font-medium">
        {t('render.title')} <Term id="render" />
      </h3>
      <p className="mb-3 mt-1 text-xs text-stone-500">{t('render.help')}</p>
      <div className="grid gap-3 sm:grid-cols-[8rem_minmax(0,1fr)_8rem]">
        <Field label={t('render.view')}>
          <select className={inputClass} value={sketch.id} onChange={(e) => setView(e.target.value)}>
            {sketches.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {t(`sketch.view.${candidate.view}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('render.note')}>
          <input className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder={t('render.notePlaceholder')} />
        </Field>
        <Field label={t('render.count')}>
          <select className={inputClass} value={count} onChange={(e) => setCount(Number(e.target.value))}>
            {Array.from({ length: MAX_RENDER_COUNT }, (_, index) => index + 1).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <Button onClick={generate} disabled={busy || board.data === undefined}>
          {t('render.generate')}
        </Button>
        {busy && (
          <span role="status" className="text-xs text-stone-500">
            {t('render.busy')}
          </span>
        )}
      </div>
      {problem && (
        <div className="mt-3">
          <Notice tone="error">{t(PROBLEM_TEXT[problem])}</Notice>
        </div>
      )}
      {images.length > 0 && (
        <ul className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
          {images.map((image, index) => (
            <li key={image.id}>
              <figure>
                <img src={image.url} alt={t('render.alt', { n: index + 1 })} className="block w-full rounded-lg border border-stone-200" />
                <figcaption className="mt-1 text-center text-xs text-stone-500">{t('render.generated')}</figcaption>
              </figure>
              <div className="mt-2 flex flex-wrap justify-center gap-2">
                {kept.includes(image.id) ? (
                  <span role="status" className="text-xs text-stone-600">
                    {t('render.kept')}
                  </span>
                ) : (
                  <>
                    <Button variant="secondary" className="!px-2.5 !py-1.5 text-xs" onClick={() => void keep(image)}>
                      {t('render.keep')}
                    </Button>
                    <Button variant="secondary" className="!px-2.5 !py-1.5 text-xs" onClick={() => setImages(images.filter((other) => other !== image))}>
                      {t('render.discard')}
                    </Button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** A repeating motif drawn by the image model from a description; it joins the brand's motifs only when kept. */
export function MotifGenerator({ backdrop, onKept }: { /** The colour of the zone the motif will cover. */ backdrop: string; onKept: (motifId: string) => void }) {
  const t = useT();
  const brand = useBrand();
  const [description, setDescription] = useState('');
  const { busy, problem, setProblem, images, setImages, run } = useGeneration();
  const image = images.at(0);

  async function keep(generated: Generated) {
    try {
      const prepared = await prepareImage(generated.blob);
      const saved = await saveRecord('motif', {
        id: crypto.randomUUID(),
        brandId: brand.id,
        name: description.trim().slice(0, 120) || t('pattern.motif'),
        fileUrl: await uploadFile(prepared.blob),
        width: prepared.width,
        height: prepared.height,
      });
      setImages([]);
      setDescription('');
      onKept(saved.id);
    } catch {
      setProblem('save');
    }
  }

  return (
    <div className="mt-3 space-y-2 rounded-md border border-stone-200 p-3">
      <label className="block text-xs text-stone-600">
        {t('motif.describe')}
        <input className={`${inputClass} mt-1`} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} placeholder={t('motif.describePlaceholder')} />
      </label>
      <p className="text-xs text-stone-500">{t('motif.help')}</p>
      <Button variant="secondary" className="!px-2.5 !py-1.5 text-xs" disabled={busy || description.trim() === ''} onClick={() => void run(() => aiMotif(description))}>
        {t('motif.generate')}
      </Button>
      {busy && (
        <p role="status" className="text-xs text-stone-500">
          {t('render.busy')}
        </p>
      )}
      {problem && <Notice tone="error">{t(PROBLEM_TEXT[problem])}</Notice>}
      {image && (
        <figure>
          {/* Shown as a repeat over the colour of the zone, the way it will cover it. */}
          <div role="img" aria-label={t('motif.alt')} className="h-32 rounded-md border border-stone-200" style={{ backgroundColor: backdrop, backgroundImage: `url(${image.url})`, backgroundSize: '4rem' }} />
          <figcaption className="mt-1 text-xs text-stone-500">{t('render.generated')}</figcaption>
          <div className="mt-2 flex gap-2">
            <Button variant="secondary" className="!px-2.5 !py-1.5 text-xs" onClick={() => void keep(image)}>
              {t('motif.keep')}
            </Button>
            <Button variant="secondary" className="!px-2.5 !py-1.5 text-xs" onClick={() => setImages([])}>
              {t('render.discard')}
            </Button>
          </div>
        </figure>
      )}
    </div>
  );
}
