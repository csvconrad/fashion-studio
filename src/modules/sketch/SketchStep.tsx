import { useEffect, useRef, useState } from 'react';
import { svgDataUri } from '../../core/colorway.ts';
import { deleteRecord, saveRecord, useRecords, type Entity } from '../../core/data/index.ts';
import { loadFlat, packComponents } from '../../core/garments/index.ts';
import { isMessageKey, useLocale, useT, type MessageKey } from '../../core/i18n/index.ts';
import { Button, Notice, QueryState, inputClass } from '../../ui/index.tsx';
import { ARTBOARD, LAYERS, SketchEngine, TOOLS, type EngineState, type ToolId } from './engine.ts';

type Sketch = Entity<'sketch'>;

const BLANK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ARTBOARD.width} ${ARTBOARD.height}"></svg>`;
const SHORTCUTS: Record<ToolId, string> = { select: 'V', node: 'A', pen: 'P', line: 'L', rect: 'R', ellipse: 'E', freehand: 'B', note: 'N' };
const SAVE_DELAY_MS = 1200;

// Styles whose front and back sketches are being created, so that it happens once.
const creating = new Set<string>();

async function createInitialSketches(style: Entity<'style'>): Promise<void> {
  if (creating.has(style.id)) return;
  creating.add(style.id);
  try {
    for (const [order, view] of (['front', 'back'] as const).entries()) {
      const template = await loadFlat(style.garmentType, view);
      const zones = [...(template ?? '').matchAll(/id="(zone-[a-z0-9-]+)"/g)].map((match) => ({ id: match[1], label: '' }));
      // The template is shown as it is until the sketch is first edited; `doc` stays empty until then.
      await saveRecord('sketch', {
        id: crypto.randomUUID(),
        styleId: style.id,
        view,
        name: '',
        doc: '',
        svg: template ?? BLANK_SVG,
        zones,
        order,
      });
    }
  } finally {
    creating.delete(style.id);
  }
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function svgToPng(svg: string, scale = 2): Promise<Blob> {
  const image = new Image();
  image.src = svgDataUri(svg.replace('<svg ', `<svg width="${ARTBOARD.width}" height="${ARTBOARD.height}" `));
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = ARTBOARD.width * scale;
  canvas.height = ARTBOARD.height * scale;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('png'))), 'image/png'));
}

function Editor({ sketch, packId, fileName }: { sketch: Sketch; packId: string; fileName: string }) {
  const t = useT();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<SketchEngine | null>(null);
  const [state, setState] = useState<EngineState | null>(null);
  const [saving, setSaving] = useState<'saved' | 'pending' | 'error'>('saved');
  // The editor owns the document from mount to unmount; later copies of the record are ignored.
  const initial = useRef(sketch);
  const noteDefault = t('sketch.noteDefault');
  const locale = useLocale();
  // Interchangeable pieces of this garment type, by category; detail views have none.
  const components = sketch.view === 'detail' ? [] : packComponents(packId);
  const categories = [...new Set(components.map((component) => component.category))];

  useEffect(() => {
    const canvas = canvasRef.current!;
    const base = initial.current;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let queue: Promise<unknown> = Promise.resolve();
    let disposed = false;

    const save = () => {
      timer = undefined;
      const out = engine.export();
      queue = queue.then(() =>
        saveRecord('sketch', { id: base.id, styleId: base.styleId, view: base.view, name: base.name, order: base.order, ...out }).then(
          () => !disposed && !timer && setSaving('saved'),
          () => !disposed && setSaving('error'),
        ),
      );
    };
    const engine = new SketchEngine(canvas, {
      onState: setState,
      onChange: () => {
        setSaving('pending');
        clearTimeout(timer);
        timer = setTimeout(save, SAVE_DELAY_MS);
      },
      defaultNoteText: noteDefault,
    });
    engineRef.current = engine;

    const observer = new ResizeObserver(() => {
      engine.resize();
      engine.fit();
    });
    observer.observe(canvas);

    const template = base.doc || base.view === 'detail' ? Promise.resolve(null) : loadFlat(packId, base.view);
    void template.then((svg) => !disposed && engine.load(base.doc, svg));

    return () => {
      disposed = true;
      observer.disconnect();
      if (timer) {
        clearTimeout(timer);
        save();
      }
      engine.destroy();
      engineRef.current = null;
    };
  }, [packId, noteDefault]);

  const engine = engineRef.current;
  const selection = state?.selection;
  const has = (selection?.count ?? 0) > 0;

  async function exportFile(kind: 'svg' | 'png') {
    if (!engine) return;
    const { svg } = engine.export();
    download(kind === 'svg' ? new Blob([svg], { type: 'image/svg+xml' }) : await svgToPng(svg), `${fileName}.${kind}`);
  }

  const bar = 'flex flex-wrap items-center gap-1.5';
  const small = '!px-2.5 !py-1.5 text-xs';

  return (
    <div className="space-y-3">
      <div className={`${bar} justify-between`}>
        <div className={bar}>
          <Button variant="secondary" className={small} disabled={!state?.canUndo} onClick={() => engine?.undo()}>
            {t('sketch.undo')}
          </Button>
          <Button variant="secondary" className={small} disabled={!state?.canRedo} onClick={() => engine?.redo()}>
            {t('sketch.redo')}
          </Button>
          <span className="mx-1 h-5 w-px bg-stone-300" />
          <Button variant="secondary" className={small} disabled={!has} onClick={() => engine?.duplicate()}>
            {t('sketch.duplicate')}
          </Button>
          <Button variant="secondary" className={small} disabled={!has} onClick={() => engine?.flip()}>
            {t('sketch.flip')}
          </Button>
          <Button variant="secondary" className={small} disabled={!has} onClick={() => engine?.mirror()} title={t('sketch.mirrorHelp')}>
            {t('sketch.mirror')}
          </Button>
          <Button variant="secondary" className={small} disabled={!has} onClick={() => engine?.arrange('front')}>
            {t('sketch.toFront')}
          </Button>
          <Button variant="secondary" className={small} disabled={!has} onClick={() => engine?.arrange('back')}>
            {t('sketch.toBack')}
          </Button>
          <Button variant="danger" className={small} disabled={!has} onClick={() => engine?.deleteSelection()}>
            {t('common.delete')}
          </Button>
        </div>
        <div className={bar}>
          <Button variant="secondary" className={small} onClick={() => engine?.zoomBy(1 / 1.25)} aria-label={t('sketch.zoomOut')}>
            −
          </Button>
          <span className="w-12 text-center text-xs tabular-nums text-stone-600">{Math.round((state?.zoom ?? 1) * 100)} %</span>
          <Button variant="secondary" className={small} onClick={() => engine?.zoomBy(1.25)} aria-label={t('sketch.zoomIn')}>
            +
          </Button>
          <Button variant="secondary" className={small} onClick={() => engine?.fit()}>
            {t('sketch.fit')}
          </Button>
          <Button variant="secondary" className={small} aria-pressed={state?.grid ?? false} onClick={() => engine?.toggleGrid()}>
            {t('sketch.grid')}
          </Button>
          <Button variant="secondary" className={small} onClick={() => engine?.addGuide('x')} title={t('sketch.guideHelp')}>
            {t('sketch.guideVertical')}
          </Button>
          <Button variant="secondary" className={small} onClick={() => engine?.addGuide('y')} title={t('sketch.guideHelp')}>
            {t('sketch.guideHorizontal')}
          </Button>
          {(state?.guides ?? 0) > 0 && (
            <Button variant="secondary" className={small} onClick={() => engine?.clearGuides()}>
              {t('sketch.guidesClear')}
            </Button>
          )}
          <span className="mx-1 h-5 w-px bg-stone-300" />
          <Button variant="secondary" className={small} onClick={() => void exportFile('svg')}>
            SVG
          </Button>
          <Button variant="secondary" className={small} onClick={() => void exportFile('png')}>
            PNG
          </Button>
          <span role="status" className={`ml-2 text-xs ${saving === 'error' ? 'text-red-700' : 'text-stone-500'}`}>
            {t(`sketch.save.${saving}`)}
          </span>
        </div>
      </div>

      <div className="flex gap-3">
        <div role="toolbar" aria-label={t('sketch.tools')} className="flex w-36 shrink-0 flex-col gap-1">
          {TOOLS.map((tool) => (
            <button
              key={tool}
              type="button"
              aria-pressed={state?.tool === tool}
              onClick={() => engine?.setTool(tool)}
              className={`flex items-center justify-between rounded-md px-3 py-2 text-left text-sm ${
                state?.tool === tool ? 'bg-stone-900 text-white' : 'bg-white text-stone-700 hover:bg-stone-100'
              }`}
            >
              {t(`sketch.tool.${tool}`)}
              <kbd className="text-[10px] opacity-60">{SHORTCUTS[tool]}</kbd>
            </button>
          ))}
        </div>

        <div className="min-w-0 flex-1">
          {/* The border sits on the wrapper: a border on the canvas itself would offset the pointer from the drawing. */}
          <div className="overflow-hidden rounded-xl border border-stone-200">
            <canvas ref={canvasRef} data-testid="sketch-canvas" className="block h-[68vh] w-full touch-none bg-stone-200" />
          </div>
          <p className="mt-2 text-xs text-stone-500">{state && t(`sketch.hint.${state.tool}`)}</p>
        </div>

        <div className="w-56 shrink-0 space-y-5 text-sm">
          <section>
            <h3 className="mb-2 text-xs uppercase tracking-wider text-stone-500">{t('sketch.properties')}</h3>
            {!has && <p className="text-xs text-stone-500">{t('sketch.nothingSelected')}</p>}
            {selection?.noteText != null && (
              <label className="block">
                <span className="mb-1 block text-xs text-stone-600">{t('sketch.noteText')}</span>
                <input
                  key={selection.noteText}
                  className={inputClass}
                  defaultValue={selection.noteText}
                  onBlur={(e) => e.target.value !== selection.noteText && engine?.setNoteText(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                  maxLength={200}
                  autoFocus
                />
              </label>
            )}
            {selection?.strokeWidth != null && (
              <div className="space-y-2">
                <label className="block">
                  <span className="mb-1 block text-xs text-stone-600">{t('sketch.strokeWidth')}</span>
                  <select
                    className={inputClass}
                    value={selection.strokeWidth}
                    onChange={(e) => engine?.setStroke({ width: Number(e.target.value) })}
                  >
                    {[...new Set([1, 1.5, 2, 3, 4, selection.strokeWidth])].sort().map((width) => (
                      <option key={width} value={width}>
                        {width}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={selection.dashed} onChange={(e) => engine?.setStroke({ dashed: e.target.checked })} />
                  {t('sketch.dashed')}
                </label>
              </div>
            )}
            {selection?.fill != null && selection.strokeWidth != null && (
              <div className="mt-3 flex items-center gap-2">
                <span className="text-xs text-stone-600">{t('sketch.fill')}</span>
                <Button variant="secondary" className={small} aria-pressed={selection.fill === ''} onClick={() => engine?.setFill(null)}>
                  {t('sketch.fillNone')}
                </Button>
                <input
                  type="color"
                  aria-label={t('sketch.fill')}
                  value={selection.fill || '#ffffff'}
                  onChange={(e) => engine?.setFill(e.target.value)}
                  className="h-8 w-10 rounded border border-stone-300"
                />
              </div>
            )}
            {selection?.canBeZone && (
              <div className="mt-4 space-y-2 rounded-md bg-stone-100 p-3">
                <label className="flex items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={selection.zoneId !== null}
                    onChange={(e) => engine?.setZone(e.target.checked ? t('sketch.zoneDefault') : null)}
                  />
                  {t('sketch.zone')}
                </label>
                <p className="text-xs text-stone-500">{t('sketch.zoneHelp')}</p>
                {selection.zoneId !== null && (
                  <input
                    key={selection.zoneId + selection.zoneLabel}
                    className={inputClass}
                    defaultValue={selection.zoneLabel}
                    placeholder={t('sketch.zoneName')}
                    aria-label={t('sketch.zoneName')}
                    onBlur={(e) => e.target.value !== selection.zoneLabel && engine?.setZone(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                    maxLength={60}
                  />
                )}
              </div>
            )}
          </section>

          {categories.length > 0 && (
            <section>
              <h3 className="mb-2 text-xs uppercase tracking-wider text-stone-500">{t('sketch.parts')}</h3>
              {categories.map((category) => (
                <div key={category} className="mb-2">
                  <div className="mb-1 text-xs text-stone-600">
                    {isMessageKey(`sketch.part.${category}`) ? t(`sketch.part.${category}` as MessageKey) : category}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {components
                      .filter((component) => component.category === category)
                      .map((component) => (
                        <Button
                          key={component.id}
                          variant="secondary"
                          className={small}
                          onClick={() => engine?.applyComponent({ removes: component.removes, svg: component.views[sketch.view] ?? null, below: component.below })}
                        >
                          {component.labels[locale]}
                        </Button>
                      ))}
                  </div>
                </div>
              ))}
              <p className="mt-1 text-xs text-stone-500">{t('sketch.partsHelp')}</p>
            </section>
          )}

          <section>
            <h3 className="mb-2 text-xs uppercase tracking-wider text-stone-500">{t('sketch.layers')}</h3>
            {[...LAYERS].reverse().map((layer) => (
              <label key={layer} className="flex items-center gap-2 py-0.5">
                <input type="checkbox" checked={state?.visible[layer] ?? true} onChange={() => engine?.toggleLayer(layer)} />
                {t(`sketch.layer.${layer}`)}
              </label>
            ))}
            <p className="mt-1 text-xs text-stone-500">{t('sketch.layersHelp')}</p>
          </section>
        </div>
      </div>
    </div>
  );
}

export function SketchStep({ style }: { style: Entity<'style'> }) {
  const t = useT();
  const query = useRecords('sketch', { key: 'styleId', value: style.id });
  const [activeId, setActiveId] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 1024px)').matches);

  useEffect(() => {
    const media = window.matchMedia('(min-width: 1024px)');
    const update = () => setWide(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  const isEmpty = query.data?.length === 0;
  useEffect(() => {
    if (isEmpty) createInitialSketches(style).catch(() => setFailed(true));
  }, [isEmpty, style]);

  const sketches = [...(query.data ?? [])].sort((a, b) => a.order - b.order);
  const active = sketches.find((sketch) => sketch.id === activeId) ?? sketches[0];
  const title = (sketch: Sketch) => sketch.name || t(`sketch.view.${sketch.view}` as MessageKey);

  async function addDetail() {
    const id = crypto.randomUUID();
    const count = sketches.filter((sketch) => sketch.view === 'detail').length;
    try {
      await saveRecord('sketch', {
        id,
        styleId: style.id,
        view: 'detail',
        name: `${t('sketch.view.detail')} ${count + 1}`,
        doc: '',
        svg: BLANK_SVG,
        zones: [],
        order: Math.max(0, ...sketches.map((sketch) => sketch.order)) + 1,
      });
      setActiveId(id);
    } catch {
      setFailed(true);
    }
  }

  function removeDetail(sketch: Sketch) {
    if (!window.confirm(t('sketch.deleteConfirm', { name: title(sketch) }))) return;
    deleteRecord('sketch', sketch.id, () => setActiveId(null)).catch(() => setFailed(true));
  }

  if (!query.data || !active) {
    return failed ? <Notice tone="error">{t('common.saveError')}</Notice> : <QueryState loading failed={query.failed} />;
  }

  return (
    <div className="space-y-4">
      {failed && <Notice tone="error">{t('common.saveError')}</Notice>}
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" className="flex gap-1 rounded-lg bg-stone-200 p-1 text-sm">
          {sketches.map((sketch) => (
            <button
              key={sketch.id}
              role="tab"
              type="button"
              aria-selected={sketch.id === active.id}
              onClick={() => setActiveId(sketch.id)}
              className={`rounded-md px-3 py-1.5 ${sketch.id === active.id ? 'bg-white font-medium shadow-sm' : 'text-stone-600 hover:text-stone-900'}`}
            >
              {title(sketch)}
            </button>
          ))}
        </div>
        <Button variant="secondary" onClick={() => void addDetail()}>
          {t('sketch.addDetail')}
        </Button>
        {active.view === 'detail' && (
          <Button variant="danger" onClick={() => removeDetail(active)}>
            {t('sketch.deleteDetail')}
          </Button>
        )}
      </div>

      {wide ? (
        <Editor key={active.id} sketch={active} packId={style.garmentType} fileName={`${style.code}-${active.view}`} />
      ) : (
        <>
          <Notice>{t('sketch.phoneNotice')}</Notice>
          <img src={svgDataUri(active.svg)} alt={title(active)} className="w-full rounded-xl border border-stone-200 bg-white" />
        </>
      )}
    </div>
  );
}
