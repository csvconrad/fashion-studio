import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { svgDataUri, technicalDrawing, withDimensions } from '../../core/colorway.ts';
import { deleteRecord, patchRecord, saveRecord, useAiEnabled, useRecordFields, useRecords, type Entity } from '../../core/data/index.ts';
import { packMeasurements } from '../../core/garments/index.ts';
import { gradedValue, ungradedSizes, uniformGrades, uniformStep } from '../../core/grading.ts';
import { useLocale, useT } from '../../core/i18n/index.ts';
import { Button, Notice, QueryState, Term, inputClass } from '../../ui/index.tsx';
import { ProposalError, ProposalList } from '../assistant/Proposals.tsx';
import { useSuggestion } from '../assistant/suggestions.ts';
import { LengthInput } from '../brand/inputs.tsx';
import { formatLength } from '../../core/units.ts';
import { useBrand } from '../brand/context.ts';

type Measurement = Entity<'measurement'>;

/** Next free letter code: A, B, … Z, then A2, B2… */
function nextCode(taken: string[]): string {
  for (let n = 0; ; n++) {
    const code = String.fromCharCode(65 + (n % 26)) + (n >= 26 ? String(Math.floor(n / 26) + 1) : '');
    if (!taken.includes(code)) return code;
  }
}

type Guide = NonNullable<Measurement['guide']>;

/** The sketch with the measurement lines; drag on it to place the line of the chosen point. */
function GuideDiagram({ style, points, onPlace }: { style: Entity<'style'>; points: Measurement[]; onPlace: (point: Measurement, guide: Guide | null) => void }) {
  const t = useT();
  const sketches = useRecordFields('sketch', ['styleId', 'view', 'svg']);
  const [view, setView] = useState<Guide['view']>('front');
  const [activeId, setActiveId] = useState('');
  const [draft, setDraft] = useState<Guide | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const sketch = sketches.data?.find((candidate) => candidate.styleId === style.id && candidate.view === view);
  const active = points.find((point) => point.id === activeId) ?? points[0];
  if (!sketch || !active) return null;

  const lines = points.flatMap((point) => {
    const guide = point.id === active.id && draft ? draft : point.guide;
    return guide && guide.view === view ? [{ ...guide, label: point.code }] : [];
  });

  function start(event: ReactPointerEvent) {
    event.preventDefault();
    const rect = box.current!.getBoundingClientRect();
    const at = (e: { clientX: number; clientY: number }) => ({
      x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
    });
    const from = at(event);
    let latest: Guide = { view, x1: from.x, y1: from.y, x2: from.x, y2: from.y };
    const move = (e: PointerEvent) => {
      const to = at(e);
      latest = { ...latest, x2: to.x, y2: to.y };
      setDraft(latest);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setDraft(null);
      // A click without a drag places nothing.
      if (Math.hypot(latest.x2 - latest.x1, latest.y2 - latest.y1) > 0.01) onPlace(active, latest);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  return (
    <section className="rounded-xl border border-stone-200 bg-white p-4">
      <h3 className="font-medium">{t('pom.diagram')}</h3>
      <p className="mb-3 text-xs text-stone-500">{t('pom.diagramHelp')}</p>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <select className={`${inputClass} !w-72`} aria-label={t('pom.diagramPoint')} value={active.id} onChange={(e) => setActiveId(e.target.value)}>
          {points.map((point) => (
            <option key={point.id} value={point.id}>
              {point.code} — {point.label}
              {point.guide ? ' ✓' : ''}
            </option>
          ))}
        </select>
        {(['front', 'back'] as const).map((id) => (
          <Button key={id} variant="secondary" aria-pressed={view === id} onClick={() => setView(id)}>
            {t(`sketch.view.${id}`)}
          </Button>
        ))}
        {active.guide && (
          <Button variant="secondary" onClick={() => onPlace(active, null)}>
            {t('pom.diagramRemove', { code: active.code })}
          </Button>
        )}
      </div>
      <div ref={box} data-testid="pom-diagram" onPointerDown={start} className="mx-auto max-w-md cursor-crosshair touch-none overflow-hidden rounded-lg border border-stone-200">
        <img src={svgDataUri(withDimensions(technicalDrawing(sketch.svg), lines))} alt={t('pom.diagram')} draggable={false} className="block w-full" />
      </div>
    </section>
  );
}

export function MeasurementsStep({ style }: { style: Entity<'style'> }) {
  const t = useT();
  const locale = useLocale();
  const query = useRecords('measurement', { key: 'styleId', value: style.id });
  const [failed, setFailed] = useState(false);
  const brand = useBrand();
  const aiEnabled = useAiEnabled();
  const proposals = useSuggestion(style.id, 'measurements');
  // Codes given to points added from proposals before the list has reloaded.
  const addedCodes = useRef<string[]>([]);

  if (!query.data) return <QueryState loading failed={query.failed} />;

  const sizes = style.sizeRange;
  const points = [...query.data].sort((a, b) => a.order - b.order);
  const template = packMeasurements(style.garmentType);
  const nextOrder = Math.max(-1, ...points.map((point) => point.order)) + 1;
  const save = (point: Measurement, patch: Partial<Measurement> | ((current: Measurement) => Partial<Measurement>)) =>
    patchRecord('measurement', point.id, patch).catch(() => setFailed(true));

  async function applyTemplate() {
    try {
      for (const [index, point] of template.entries()) {
        await saveRecord('measurement', {
          id: crypto.randomUUID(),
          styleId: style.id,
          code: point.code,
          label: point.labels[locale],
          method: point.method[locale],
          base: point.base,
          tolPlus: point.tolerance,
          tolMinus: point.tolerance,
          grades: uniformGrades(sizes, style.baseSize, point.step) ?? {},
          guide: point.guide ?? null,
          order: nextOrder + index,
        });
      }
    } catch {
      setFailed(true);
    }
  }

  function add() {
    saveRecord('measurement', {
      id: crypto.randomUUID(),
      styleId: style.id,
      code: nextCode(points.map((point) => point.code)),
      label: t('pom.newLabel'),
      method: '',
      base: 0,
      tolPlus: 100,
      tolMinus: 100,
      grades: {},
      order: nextOrder,
    }).catch(() => setFailed(true));
  }

  const addButton = (
    <Button variant="secondary" onClick={add}>
      {t('pom.add')}
    </Button>
  );
  const move = (index: number, by: -1 | 1) => {
    const [a, b] = [points[index], points[index + by]];
    if (a && b) void Promise.all([patchRecord('measurement', a.id, { order: b.order }), patchRecord('measurement', b.id, { order: a.order })]).catch(() => setFailed(true));
  };
  const incomplete = points.filter((point) => ungradedSizes(point, sizes, style.baseSize).length > 0);
  const head = 'px-2 py-2 text-left text-xs font-medium text-stone-500';
  // Widths carry `!` because the shared input style sets a full width.
  const cell = 'px-1 py-1 align-top';

  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-stone-600">
        {t('pom.intro')}
        <Term id="pom" />
      </p>
      {failed && <Notice tone="error">{t('common.saveError')}</Notice>}

      {points.length === 0 ? (
        <div className="rounded-xl border border-dashed border-stone-300 bg-white px-6 py-10 text-center">
          <p className="mx-auto max-w-md text-sm text-stone-600">{t('pom.empty')}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {template.length > 0 && <Button onClick={() => void applyTemplate()}>{t('pom.useTemplate')}</Button>}
            {addButton}
          </div>
        </div>
      ) : (
        <>
          {incomplete.length > 0 && (
            <Notice>{t('pom.incomplete', { codes: incomplete.map((point) => point.code).join(', ') })}</Notice>
          )}
          <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white px-2">
            <table className="w-full min-w-max border-collapse text-sm">
              <thead>
                <tr className="border-b border-stone-200">
                  <th className={head}>{t('pom.code')}</th>
                  <th className={head}>{t('pom.label')}</th>
                  <th className={head}>
                    {t('pom.tolerance')}
                    <Term id="tolerance" />
                  </th>
                  <th className={head}>
                    {t('pom.step')}
                    <Term id="grading" />
                  </th>
                  {sizes.map((size) => (
                    <th key={size} className={`${head} ${size === style.baseSize ? 'bg-stone-100 text-stone-900' : ''}`}>
                      {size}
                      {size === style.baseSize && <Term id="baseSize" />}
                    </th>
                  ))}
                  <th />
                </tr>
              </thead>
              <tbody>
                {points.map((point, index) => {
                  const step = uniformStep(point, sizes, style.baseSize);
                  const named = { code: point.code };
                  return (
                    <tr key={point.id} data-testid="pom-row" className="border-b border-stone-100 last:border-0">
                      <td className={cell}>
                        <input
                          key={point.code}
                          className={`${inputClass} !w-14`}
                          defaultValue={point.code}
                          aria-label={t('pom.code')}
                          maxLength={8}
                          onBlur={(e) => {
                            const code = e.target.value.trim();
                            if (code && code !== point.code) void save(point, { code });
                            else e.target.value = point.code;
                          }}
                        />
                      </td>
                      <td className={cell}>
                        <input
                          key={point.label}
                          className={`${inputClass} block !w-64`}
                          defaultValue={point.label}
                          aria-label={t('pom.labelOf', named)}
                          maxLength={120}
                          onBlur={(e) => {
                            const label = e.target.value.trim();
                            if (label && label !== point.label) void save(point, { label });
                            else e.target.value = point.label;
                          }}
                        />
                        <input
                          key={`method-${point.method}`}
                          className="mt-1 block !w-64 rounded border border-transparent px-3 py-1 text-xs text-stone-500 hover:border-stone-200 focus:border-stone-900 focus:outline-none"
                          defaultValue={point.method}
                          placeholder={t('pom.methodPlaceholder')}
                          aria-label={t('pom.methodOf', named)}
                          maxLength={300}
                          onBlur={(e) => e.target.value !== point.method && void save(point, { method: e.target.value })}
                        />
                      </td>
                      <td className={cell}>
                        <div className="flex items-center gap-1">
                          <span className="text-stone-400">−</span>
                          <LengthInput className="!w-20" value={point.tolMinus} aria-label={t('pom.tolMinusOf', named)} onChange={(tolMinus) => void save(point, { tolMinus })} />
                          <span className="text-stone-400">+</span>
                          <LengthInput className="!w-20" value={point.tolPlus} aria-label={t('pom.tolPlusOf', named)} onChange={(tolPlus) => void save(point, { tolPlus })} />
                        </div>
                      </td>
                      <td className={cell}>
                        <LengthInput
                          className="!w-24"
                          value={step ?? 0}
                          blank={step === null}
                          signed
                          placeholder={t('pom.stepVaries')}
                          aria-label={t('pom.stepOf', named)}
                          onChange={(value) => void save(point, { grades: uniformGrades(sizes, style.baseSize, value) ?? {} })}
                        />
                      </td>
                      {sizes.map((size) => {
                        const value = gradedValue(point, size, style.baseSize);
                        const isBase = size === style.baseSize;
                        return (
                          <td key={size} className={`${cell} ${isBase ? 'bg-stone-100' : ''}`}>
                            <LengthInput
                              className={`!w-24 ${isBase ? 'font-medium' : ''}`}
                              value={value ?? 0}
                              blank={value === null}
                              placeholder="—"
                              aria-label={t('pom.valueOf', { code: point.code, size })}
                              onChange={(next) =>
                                void save(point, (current) => (isBase ? { base: next } : { grades: { ...current.grades, [size]: next - current.base } }))
                              }
                            />
                          </td>
                        );
                      })}
                      <td className={`${cell} whitespace-nowrap`}>
                        <button type="button" disabled={index === 0} aria-label={t('common.moveUp', { name: point.code })} onClick={() => move(index, -1)} className="rounded px-1.5 py-2 text-stone-400 hover:bg-stone-100 hover:text-stone-900 disabled:opacity-30">
                          ↑
                        </button>
                        <button type="button" disabled={index === points.length - 1} aria-label={t('common.moveDown', { name: point.code })} onClick={() => move(index, 1)} className="rounded px-1.5 py-2 text-stone-400 hover:bg-stone-100 hover:text-stone-900 disabled:opacity-30">
                          ↓
                        </button>
                        <button
                          type="button"
                          aria-label={t('pom.delete', named)}
                          onClick={() => deleteRecord('measurement', point.id).catch(() => setFailed(true))}
                          className="rounded px-2 py-2 text-stone-400 hover:bg-stone-100 hover:text-red-700"
                        >
                          ✕
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap gap-2">
            {addButton}
            {aiEnabled && (
              <Button variant="secondary" disabled={proposals.loading} onClick={() => void proposals.ask()}>
                {proposals.loading ? t('estimate.loading') : t('proposals.askPom')}
              </Button>
            )}
          </div>
          {proposals.failed && <ProposalError />}
          {proposals.result && (
            <ProposalList
              title={t('proposals.pomTitle')}
              items={proposals.result.points}
              describe={(point) => ({
                name: point.label,
                detail: `${formatLength(Math.round(point.baseCm * 100), brand.unitSystem, locale)} ± ${formatLength(Math.round(point.toleranceCm * 100), brand.unitSystem, locale)}`,
                reasoning: point.reasoning,
              })}
              onAdd={async (point) => {
                // Codes are taken from what is stored now, so that points added in a row get different letters.
                const taken = (await saveRecord('measurement', {
                  id: crypto.randomUUID(),
                  styleId: style.id,
                  code: nextCode([...points.map((existing) => existing.code), ...addedCodes.current]),
                  label: point.label.slice(0, 120) || t('pom.newLabel'),
                  method: point.method.slice(0, 300),
                  base: Math.max(0, Math.round(point.baseCm * 100)),
                  tolPlus: Math.max(0, Math.round(point.toleranceCm * 100)),
                  tolMinus: Math.max(0, Math.round(point.toleranceCm * 100)),
                  grades: uniformGrades(sizes, style.baseSize, Math.round(point.stepCm * 100)) ?? {},
                  order: Date.now() % 1_000_000_000,
                })).code;
                addedCodes.current.push(taken);
              }}
              onClose={(remaining) => proposals.set(remaining && { points: remaining })}
            />
          )}
          <p className="max-w-3xl text-xs text-stone-500">{t('pom.help')}</p>
          <GuideDiagram style={style} points={points} onPlace={(point, guide) => void save(point, { guide })} />
        </>
      )}
    </div>
  );
}
