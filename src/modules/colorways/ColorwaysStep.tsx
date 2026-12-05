import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { PLACEMENT_TECHNIQUES, ZONE_PATTERNS, type Placement, type ZoneFill } from '../../../shared/schema.ts';
import { applyColorway, resolveFills, svgDataUri, technicalDrawing } from '../../core/colorway.ts';
import { deleteRecord, patchRecord, saveRecord, uploadFile, useAiEnabled, useRecords, type Entity } from '../../core/data/index.ts';
import { zoneLabel } from '../../core/garments/index.ts';
import { prepareImage } from '../../core/images.ts';
import { useLocale, useT } from '../../core/i18n/index.ts';
import { Button, Field, Notice, QueryState, inputClass } from '../../ui/index.tsx';
import { useBrand } from '../brand/context.ts';
import { ColorLibrary } from '../library/ColorLibrary.tsx';
import { MotifGenerator, RenderPanel } from './Generated.tsx';
import { useMotifImages } from './motifs.ts';
import { LengthInput } from '../brand/inputs.tsx';

type Colorway = Entity<'colorway'>;
type Color = Entity<'color'>;

const EMPTY_FILL: ZoneFill = { colorId: null, pattern: 'none', secondColorId: null, scale: 1 };
const SAVE_DELAY_MS = 400;

function Swatches({
  colors,
  value,
  onChange,
  label,
}: {
  colors: Color[];
  value: string | null;
  onChange: (id: string | null) => void;
  label: string;
}) {
  const t = useT();
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      <button
        type="button"
        role="radio"
        aria-checked={value === null}
        title={t('colorways.noColor')}
        aria-label={t('colorways.noColor')}
        onClick={() => onChange(null)}
        className={`h-7 w-7 rounded-full border border-stone-300 bg-[linear-gradient(135deg,#fff_45%,#dc2626_45%,#dc2626_55%,#fff_55%)] ${value === null ? 'ring-2 ring-stone-900 ring-offset-2' : ''}`}
      />
      {colors.map((color) => (
        <button
          key={color.id}
          type="button"
          role="radio"
          aria-checked={value === color.id}
          title={color.reference ? `${color.name} — ${color.reference}` : color.name}
          aria-label={color.name}
          onClick={() => onChange(color.id)}
          style={{ background: color.hex }}
          className={`h-7 w-7 rounded-full border border-stone-300 ${value === color.id ? 'ring-2 ring-stone-900 ring-offset-2' : ''}`}
        />
      ))}
    </div>
  );
}

/** Choose one of the brand's imported motifs, or import a new one. */
function MotifPicker({ value, backdrop, onChange, onError }: { value: string | null; /** The colour of the zone. */ backdrop: string; onChange: (id: string) => void; onError: () => void }) {
  const t = useT();
  const brand = useBrand();
  const motifs = useRecords('motif', { key: 'brandId', value: brand.id });
  const ai = useAiEnabled();
  const [generating, setGenerating] = useState(false);

  async function add(file: File | undefined) {
    if (!file) return;
    try {
      const image = await prepareImage(file);
      const saved = await saveRecord('motif', {
        id: crypto.randomUUID(),
        brandId: brand.id,
        name: file.name.replace(/\.[^.]+$/, '').slice(0, 120) || t('pattern.motif'),
        fileUrl: await uploadFile(image.blob),
        width: image.width,
        height: image.height,
      });
      onChange(saved.id);
    } catch {
      onError();
    }
  }

  return (
    <div>
      <div role="radiogroup" aria-label={t('colorways.motifs')} className="flex flex-wrap gap-2">
        {(motifs.data ?? []).map((motif) => (
          <span key={motif.id} className="relative">
            <button
              type="button"
              role="radio"
              aria-checked={value === motif.id}
              aria-label={motif.name}
              title={motif.name}
              onClick={() => onChange(motif.id)}
              style={{ backgroundImage: `url(${motif.fileUrl})` }}
              className={`block h-12 w-12 rounded-md border border-stone-300 bg-cover bg-center ${value === motif.id ? 'ring-2 ring-stone-900 ring-offset-2' : ''}`}
            />
            <button
              type="button"
              aria-label={t('colorways.deleteMotif', { name: motif.name })}
              onClick={() => deleteRecord('motif', motif.id).catch(onError)}
              className="absolute -right-1.5 -top-1.5 h-4 w-4 rounded-full bg-stone-900 text-[9px] leading-none text-white"
            >
              ✕
            </button>
          </span>
        ))}
        <label className="flex h-12 cursor-pointer items-center rounded-md border border-dashed border-stone-300 px-3 text-xs text-stone-600 hover:border-stone-900">
          {t('colorways.addMotif')}
          <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => void add(e.target.files?.[0])} />
        </label>
        {ai && (
          <button
            type="button"
            aria-expanded={generating}
            onClick={() => setGenerating(!generating)}
            className="flex h-12 items-center rounded-md border border-dashed border-stone-300 px-3 text-xs text-stone-600 hover:border-stone-900"
          >
            {t('motif.generate')}
          </button>
        )}
      </div>
      <p className="mt-1 text-xs text-stone-500">{t('colorways.motifHelp')}</p>
      {ai && generating && (
        <MotifGenerator
          backdrop={backdrop}
          onKept={(id) => {
            setGenerating(false);
            onChange(id);
          }}
        />
      )}
    </div>
  );
}

/** A view of the style with the colorway applied and its placements, which can be dragged into position. */
function Preview({
  sketch,
  colorway,
  colors,
  selectedPlacement,
  onSelect,
  onMove,
  title,
}: {
  sketch: Entity<'sketch'>;
  colorway: Colorway;
  colors: Color[];
  selectedPlacement: string | null;
  onSelect: (id: string) => void;
  onMove: (id: string, x: number, y: number) => void;
  title: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const motifs = useMotifImages();
  const src = svgDataUri(applyColorway(technicalDrawing(sketch.svg), resolveFills(colorway, colors, motifs)));

  function drag(event: ReactPointerEvent, placement: Placement) {
    event.preventDefault();
    onSelect(placement.id);
    const rect = box.current!.getBoundingClientRect();
    const clamp = (value: number) => Math.min(1, Math.max(0, value));
    const move = (e: PointerEvent) => onMove(placement.id, clamp((e.clientX - rect.left) / rect.width), clamp((e.clientY - rect.top) / rect.height));
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  return (
    <figure>
      <div ref={box} className="relative overflow-hidden rounded-xl border border-stone-200 bg-white">
        <img src={src} alt={title} draggable={false} className="block w-full" />
        {colorway.placements
          .filter((placement) => placement.view === sketch.view)
          .map((placement) => (
            <div
              key={placement.id}
              onPointerDown={(e) => drag(e, placement)}
              title={placement.name}
              style={{ left: `${placement.x * 100}%`, top: `${placement.y * 100}%`, width: `${placement.size * 100}%` }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none ${selectedPlacement === placement.id ? 'outline-2 outline-offset-2 outline-blue-600' : ''}`}
            >
              {placement.fileUrl ? (
                <img src={placement.fileUrl} alt={placement.name} draggable={false} className="block w-full" />
              ) : (
                <div className="flex aspect-square items-center justify-center border border-dashed border-stone-500 bg-white/70 p-1 text-center text-[10px] text-stone-700">
                  {placement.name}
                </div>
              )}
            </div>
          ))}
      </div>
      <figcaption className="mt-1 text-center text-xs text-stone-500">{title}</figcaption>
    </figure>
  );
}

function ColorwayEditor({
  style,
  colorway,
  sketches,
  zones,
  colors,
}: {
  style: Entity<'style'>;
  colorway: Colorway;
  sketches: Entity<'sketch'>[];
  zones: { id: string; name: string }[];
  colors: Color[];
}) {
  const t = useT();
  // Edits apply to a local draft at once and are saved shortly after, so sliders and drags stay smooth.
  const [draft, setDraft] = useState(colorway);
  const [failed, setFailed] = useState(false);
  const [openZone, setOpenZone] = useState<string | null>(null);
  const [placementId, setPlacementId] = useState<string | null>(null);
  const ai = useAiEnabled();
  const pending = useRef<Colorway | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const flush = useRef(() => {
    clearTimeout(timer.current);
    const value = pending.current;
    pending.current = null;
    // Only what this editor owns is sent, so that a rename made meanwhile is kept.
    if (value) patchRecord('colorway', value.id, { zones: value.zones, placements: value.placements }).catch(() => setFailed(true));
  });
  useEffect(() => {
    const save = flush.current;
    return () => save();
  }, []);

  function change(next: Colorway) {
    setDraft(next);
    pending.current = next;
    clearTimeout(timer.current);
    timer.current = setTimeout(flush.current, SAVE_DELAY_MS);
  }

  const fillOf = (zoneId: string) => draft.zones[zoneId] ?? EMPTY_FILL;
  const setFill = (zoneId: string, patch: Partial<ZoneFill>) =>
    change({ ...draft, zones: { ...draft.zones, [zoneId]: { ...fillOf(zoneId), ...patch } } });
  const setPlacement = (id: string, patch: Partial<Placement>) =>
    change({ ...draft, placements: draft.placements.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  const colorOf = (id: string | null) => colors.find((color) => color.id === id);
  const placement = draft.placements.find((p) => p.id === placementId) ?? null;

  function addPlacement() {
    const id = crypto.randomUUID();
    change({
      ...draft,
      placements: [
        ...draft.placements,
        { id, name: t('colorways.placementDefault', { n: draft.placements.length + 1 }), technique: 'screenPrint', view: 'front', fileUrl: '', x: 0.5, y: 0.4, size: 0.18, width: 0, height: 0, note: '' },
      ],
    });
    setPlacementId(id);
  }

  async function setArtwork(id: string, file: File | undefined) {
    if (!file) return;
    try {
      const image = await prepareImage(file);
      setPlacement(id, { fileUrl: await uploadFile(image.blob) });
    } catch {
      setFailed(true);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          {sketches.map((sketch) => (
            <Preview
              key={sketch.id}
              sketch={sketch}
              colorway={draft}
              colors={colors}
              selectedPlacement={placementId}
              onSelect={setPlacementId}
              onMove={(id, x, y) => setPlacement(id, { x, y })}
              title={t(`sketch.view.${sketch.view}`)}
            />
          ))}
        </div>

        <section className="rounded-xl border border-stone-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <h3 className="font-medium">{t('colorways.placements')}</h3>
            <Button variant="secondary" onClick={addPlacement} disabled={draft.placements.length >= 30}>
              {t('colorways.addPlacement')}
            </Button>
          </div>
          <p className="mb-3 text-xs text-stone-500">{t('colorways.placementsHelp')}</p>
          <div className="flex flex-wrap gap-1.5">
            {draft.placements.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={p.id === placementId}
                onClick={() => setPlacementId(p.id)}
                className={`rounded-full border px-3 py-1 text-sm ${p.id === placementId ? 'border-stone-900 bg-stone-900 text-white' : 'border-stone-300 hover:bg-stone-100'}`}
              >
                {p.name}
              </button>
            ))}
          </div>
          {placement && (
            <div key={placement.id} className="mt-4 grid gap-3 sm:grid-cols-2">
              <Field label={t('colorways.placementName')}>
                <input className={inputClass} value={placement.name} onChange={(e) => setPlacement(placement.id, { name: e.target.value })} maxLength={80} />
              </Field>
              <Field label={t('colorways.technique')}>
                <select className={inputClass} value={placement.technique} onChange={(e) => setPlacement(placement.id, { technique: e.target.value as Placement['technique'] })}>
                  {PLACEMENT_TECHNIQUES.map((technique) => (
                    <option key={technique} value={technique}>
                      {t(`technique.${technique}`)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t('colorways.placementView')}>
                <select className={inputClass} value={placement.view} onChange={(e) => setPlacement(placement.id, { view: e.target.value as Placement['view'] })}>
                  <option value="front">{t('sketch.view.front')}</option>
                  <option value="back">{t('sketch.view.back')}</option>
                </select>
              </Field>
              <Field label={t('colorways.placementSize')}>
                <input
                  type="range"
                  min={0.02}
                  max={0.8}
                  step={0.01}
                  value={placement.size}
                  onChange={(e) => setPlacement(placement.id, { size: Number(e.target.value) })}
                  className="w-full"
                />
              </Field>
              <div>
                <span className="mb-1 block text-sm font-medium text-stone-700">{t('colorways.realSize')}</span>
                <div className="flex items-center gap-2">
                  <LengthInput value={placement.width} onChange={(width) => setPlacement(placement.id, { width })} aria-label={t('colorways.realWidth')} />
                  <span className="text-stone-400">×</span>
                  <LengthInput value={placement.height} onChange={(height) => setPlacement(placement.id, { height })} aria-label={t('colorways.realHeight')} />
                </div>
                <p className="mt-1 text-xs text-stone-500">{t('colorways.realSizeHelp')}</p>
              </div>
              <Field label={t('colorways.artwork')}>
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => void setArtwork(placement.id, e.target.files?.[0])} className="block w-full text-sm" />
              </Field>
              <div className="sm:col-span-2">
                <Field label={t('colorways.placementNote')}>
                  <input className={inputClass} value={placement.note} onChange={(e) => setPlacement(placement.id, { note: e.target.value })} maxLength={500} placeholder={t('colorways.placementNotePlaceholder')} />
                </Field>
              </div>
              <div>
                <Button
                  variant="danger"
                  onClick={() => {
                    change({ ...draft, placements: draft.placements.filter((p) => p.id !== placement.id) });
                    setPlacementId(null);
                  }}
                >
                  {t('colorways.deletePlacement')}
                </Button>
              </div>
            </div>
          )}
        </section>

        {ai && <RenderPanel style={style} colorway={draft} sketches={sketches} colors={colors} />}
      </div>

      <div className="space-y-4">
        {failed && <Notice tone="error">{t('common.saveError')}</Notice>}
        <section className="rounded-xl border border-stone-200 bg-white p-4">
          <h3 className="mb-3 font-medium">{t('colorways.zones')}</h3>
          {colors.length === 0 && <Notice>{t('colorways.noColors')}</Notice>}
          <ul className="divide-y divide-stone-100">
            {zones.map((zone) => {
              const fill = fillOf(zone.id);
              const color = colorOf(fill.colorId);
              const open = openZone === zone.id;
              return (
                <li key={zone.id} className="py-2">
                  <button type="button" aria-expanded={open} onClick={() => setOpenZone(open ? null : zone.id)} className="flex w-full items-center gap-3 text-left text-sm">
                    <span className="h-6 w-6 shrink-0 rounded-full border border-stone-300" style={{ background: color?.hex ?? 'transparent' }} />
                    <span className="flex-1">{zone.name}</span>
                    <span className="text-xs text-stone-500">{color?.name ?? t('colorways.noColor')}</span>
                  </button>
                  {open && (
                    <div className="mt-3 space-y-3 pl-9">
                      <Swatches colors={colors} value={color ? fill.colorId : null} onChange={(colorId) => setFill(zone.id, { colorId })} label={t('colorways.zoneColor', { zone: zone.name })} />
                      {color && (
                        <>
                          <label className="block text-xs text-stone-600">
                            {t('colorways.pattern')}
                            <select className={`${inputClass} mt-1`} value={fill.pattern} onChange={(e) => setFill(zone.id, { pattern: e.target.value as ZoneFill['pattern'] })}>
                              {ZONE_PATTERNS.map((pattern) => (
                                <option key={pattern} value={pattern}>
                                  {t(`pattern.${pattern}`)}
                                </option>
                              ))}
                            </select>
                          </label>
                          {fill.pattern === 'motif' && (
                            <MotifPicker value={fill.motifId ?? null} backdrop={color.hex} onChange={(motifId) => setFill(zone.id, { motifId })} onError={() => setFailed(true)} />
                          )}
                          {fill.pattern !== 'none' && (
                            <>
                              {fill.pattern !== 'motif' && (
                                <Swatches colors={colors} value={colorOf(fill.secondColorId) ? fill.secondColorId : null} onChange={(secondColorId) => setFill(zone.id, { secondColorId })} label={t('colorways.secondColor', { zone: zone.name })} />
                              )}
                              <label className="block text-xs text-stone-600">
                                {t('colorways.patternScale')}
                                <input type="range" min={0.2} max={5} step={0.1} value={fill.scale} onChange={(e) => setFill(zone.id, { scale: Number(e.target.value) })} className="mt-1 w-full" />
                              </label>
                            </>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
        <ColorLibrary colors={colors} />
      </div>
    </div>
  );
}

export function ColorwaysStep({ style }: { style: Entity<'style'> }) {
  const t = useT();
  const locale = useLocale();
  const brand = useBrand();
  const sketchQuery = useRecords('sketch', { key: 'styleId', value: style.id });
  const colorwayQuery = useRecords('colorway', { key: 'styleId', value: style.id });
  const colorQuery = useRecords('color', { key: 'brandId', value: brand.id });
  const [activeId, setActiveId] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  if (!sketchQuery.data || !colorwayQuery.data || !colorQuery.data) {
    return <QueryState loading failed={sketchQuery.failed || colorwayQuery.failed || colorQuery.failed} />;
  }

  const sketches = sketchQuery.data.filter((sketch) => sketch.view !== 'detail').sort((a, b) => a.order - b.order);
  const zones = [...new Map(sketches.flatMap((sketch) => sketch.zones).map((zone) => [zone.id, zone])).values()].map((zone) => ({
    id: zone.id,
    name: zoneLabel(zone, style.garmentType, locale),
  }));
  if (zones.length === 0) return <Notice>{t('colorways.noZones')}</Notice>;

  const colorways = [...colorwayQuery.data].sort((a, b) => a.order - b.order);
  const active = colorways.find((colorway) => colorway.id === activeId) ?? colorways[0];
  const nextOrder = Math.max(0, ...colorways.map((colorway) => colorway.order)) + 1;

  async function create(from?: Colorway) {
    const id = crypto.randomUUID();
    try {
      await saveRecord('colorway', {
        id,
        styleId: style.id,
        name: from ? t('colorways.copyOf', { name: from.name }) : t('colorways.defaultName', { n: colorways.length + 1 }),
        zones: from?.zones ?? {},
        placements: (from?.placements ?? []).map((placement) => ({ ...placement, id: crypto.randomUUID() })),
        order: nextOrder,
      });
      setActiveId(id);
    } catch {
      setFailed(true);
    }
  }

  return (
    <div className="space-y-4">
      {failed && <Notice tone="error">{t('common.saveError')}</Notice>}
      <div className="flex flex-wrap items-center gap-2">
        {colorways.length > 0 && (
          <div role="tablist" className="flex flex-wrap gap-1 rounded-lg bg-stone-200 p-1 text-sm">
            {colorways.map((colorway) => (
              <button
                key={colorway.id}
                role="tab"
                type="button"
                aria-selected={colorway.id === active?.id}
                onClick={() => setActiveId(colorway.id)}
                className={`rounded-md px-3 py-1.5 ${colorway.id === active?.id ? 'bg-white font-medium shadow-sm' : 'text-stone-600 hover:text-stone-900'}`}
              >
                {colorway.name}
              </button>
            ))}
          </div>
        )}
        <Button variant={colorways.length === 0 ? 'primary' : 'secondary'} onClick={() => void create()}>
          {t('colorways.new')}
        </Button>
        {active && (
          <>
            <Button variant="secondary" onClick={() => void create(active)}>
              {t('colorways.duplicate')}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (window.confirm(t('colorways.deleteConfirm', { name: active.name }))) {
                  deleteRecord('colorway', active.id, () => setActiveId(null)).catch(() => setFailed(true));
                }
              }}
            >
              {t('common.delete')}
            </Button>
          </>
        )}
      </div>

      {!active && <Notice>{t('colorways.empty')}</Notice>}
      {active && (
        <>
          <input
            key={active.id}
            className={`${inputClass} max-w-sm`}
            defaultValue={active.name}
            aria-label={t('colorways.name')}
            maxLength={120}
            onBlur={(e) => {
              const name = e.target.value.trim();
              if (name && name !== active.name) patchRecord('colorway', active.id, { name }).catch(() => setFailed(true));
              else e.target.value = active.name;
            }}
          />
          <ColorwayEditor key={active.id} style={style} colorway={active} sketches={sketches} zones={zones} colors={colorQuery.data} />
        </>
      )}
    </div>
  );
}
