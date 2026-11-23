import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MATERIAL_KINDS } from '../../../shared/schema.ts';
import { lineCost } from '../../core/costing.ts';
import { aiEstimate, deleteRecord, patchRecord, saveRecord, useAiEnabled, useRecords, type CostEstimate, type Entity } from '../../core/data/index.ts';
import { packBom } from '../../core/garments/index.ts';
import { useLocale, useT } from '../../core/i18n/index.ts';
import { formatMoney, formatNumber } from '../../core/units.ts';
import { Button, Notice, QueryState, Term, inputClass } from '../../ui/index.tsx';
import { ProposalError, ProposalList } from '../assistant/Proposals.tsx';
import { useSuggestion } from '../assistant/suggestions.ts';
import { useBrand } from '../brand/context.ts';
import { NumberInput } from '../brand/inputs.tsx';

type Line = Entity<'bomItem'>;

export function BomStep({ style }: { style: Entity<'style'> }) {
  const t = useT();
  const locale = useLocale();
  const brand = useBrand();
  const lines = useRecords('bomItem', { key: 'styleId', value: style.id });
  const materials = useRecords('material', { key: 'brandId', value: brand.id });
  const colorways = useRecords('colorway', { key: 'styleId', value: style.id });
  const [failed, setFailed] = useState(false);
  const aiEnabled = useAiEnabled();
  const proposals = useSuggestion(style.id, 'bom');
  const [estimate, setEstimate] = useState<CostEstimate | 'loading' | 'error' | null>(null);

  if (!lines.data || !materials.data || !colorways.data) {
    return <QueryState loading failed={lines.failed || materials.failed || colorways.failed} />;
  }

  const library = materials.data;
  const styleColorways = colorways.data;
  const sorted = [...lines.data].sort((a, b) => a.order - b.order);
  const template = packBom(style.garmentType);
  const nextOrder = Math.max(-1, ...sorted.map((line) => line.order)) + 1;
  const save = (line: Line, patch: Partial<Line>) => patchRecord('bomItem', line.id, patch).catch(() => setFailed(true));
  const blank = (order: number) => ({
    id: crypto.randomUUID(),
    styleId: style.id,
    materialId: null,
    kind: 'fabric' as const,
    placement: '',
    consumption: 0,
    waste: 0,
    colorwayId: null,
    note: '',
    order,
  });

  async function applyTemplate() {
    try {
      for (const [index, line] of template.entries()) {
        await saveRecord('bomItem', {
          ...blank(nextOrder + index),
          kind: line.kind,
          placement: line.placement[locale],
          consumption: line.consumption,
          waste: line.waste,
        });
      }
    } catch {
      setFailed(true);
    }
  }

  const addButton = (
    <Button variant="secondary" onClick={() => saveRecord('bomItem', blank(nextOrder)).catch(() => setFailed(true))}>
      {t('bom.addLine')}
    </Button>
  );
  const waiting = sorted.filter((line) => !line.materialId).length;
  /** Swaps a line with its neighbour. */
  const move = (index: number, by: -1 | 1) => {
    const [a, b] = [sorted[index], sorted[index + by]];
    if (a && b) void Promise.all([patchRecord('bomItem', a.id, { order: b.order }), patchRecord('bomItem', b.id, { order: a.order })]).catch(() => setFailed(true));
  };

  async function askEstimate() {
    setEstimate('loading');
    try {
      setEstimate(await aiEstimate(style.id));
    } catch {
      setEstimate('error');
    }
  }
  const suggestions = typeof estimate === 'object' && estimate ? estimate.lines.flatMap((suggestion) => {
    const line = sorted.find((candidate) => candidate.id === suggestion.lineId);
    return line ? [{ ...suggestion, line }] : [];
  }) : [];

  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-stone-600">
        {t('bom.intro')}
        <Term id="bom" />
      </p>
      {failed && <Notice tone="error">{t('common.saveError')}</Notice>}

      {sorted.length === 0 ? (
        <div className="rounded-xl border border-dashed border-stone-300 bg-white px-6 py-10 text-center">
          <p className="mx-auto max-w-md text-sm text-stone-600">{t('bom.empty')}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {template.length > 0 && <Button onClick={() => void applyTemplate()}>{t('bom.useTemplate')}</Button>}
            {addButton}
          </div>
        </div>
      ) : (
        <>
          {waiting > 0 && <Notice>{t(waiting === 1 ? 'bom.waitingOne' : 'bom.waitingOther', { count: waiting })}</Notice>}
          <ul className="space-y-2">
            {sorted.map((line, index) => {
              const material = library.find((candidate) => candidate.id === line.materialId);
              return (
                <li key={line.id} data-testid="bom-line" className="grid items-end gap-3 rounded-xl border border-stone-200 bg-white p-3 sm:grid-cols-2 xl:grid-cols-[1.3fr_1.6fr_7rem_5rem_9rem_6rem_auto]">
                  <label className="block text-xs text-stone-500">
                    {t('bom.placement')}
                    <input
                      key={line.placement}
                      className={`${inputClass} mt-1`}
                      defaultValue={line.placement}
                      maxLength={120}
                      onBlur={(e) => e.target.value !== line.placement && void save(line, { placement: e.target.value })}
                    />
                  </label>
                  <label className="block text-xs text-stone-500">
                    {t('bom.material')}
                    <select
                      className={`${inputClass} mt-1 ${material ? '' : 'border-amber-400 bg-amber-50'}`}
                      value={line.materialId ?? ''}
                      onChange={(e) => {
                        const chosen = library.find((candidate) => candidate.id === e.target.value);
                        void save(line, { materialId: chosen?.id ?? null, kind: chosen?.kind ?? line.kind });
                      }}
                    >
                      <option value="">{t('bom.toChoose', { kind: t(`materialKind.${line.kind}`) })}</option>
                      {MATERIAL_KINDS.map((kind) => {
                        const options = library.filter((candidate) => candidate.kind === kind);
                        return (
                          options.length > 0 && (
                            <optgroup key={kind} label={t(`materialKind.${kind}`)}>
                              {options.map((option) => (
                                <option key={option.id} value={option.id}>
                                  {option.name}
                                </option>
                              ))}
                            </optgroup>
                          )
                        );
                      })}
                    </select>
                  </label>
                  <label className="block text-xs text-stone-500">
                    {t('bom.consumption')}
                    {material && ` (${t(`unitShort.${material.unit}`)})`}
                    <NumberInput className="mt-1" value={line.consumption} onChange={(consumption) => void save(line, { consumption })} />
                  </label>
                  <label className="block text-xs text-stone-500">
                    {t('bom.waste')}
                    <NumberInput className="mt-1" value={line.waste} scale={100} onChange={(waste) => void save(line, { waste: Math.min(1, waste) })} />
                  </label>
                  <label className="block text-xs text-stone-500">
                    {t('bom.colorway')}
                    <select className={`${inputClass} mt-1`} value={line.colorwayId ?? ''} onChange={(e) => void save(line, { colorwayId: e.target.value || null })}>
                      <option value="">{t('bom.allColorways')}</option>
                      {styleColorways.map((colorway) => (
                        <option key={colorway.id} value={colorway.id}>
                          {colorway.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="text-xs text-stone-500">
                    {t('bom.lineCost')}
                    <div data-testid="line-cost" className="mt-1 py-2 text-sm font-medium text-stone-900">
                      {material ? formatMoney(lineCost(line, material.price), locale) : '—'}
                    </div>
                  </div>
                  <div className="mb-1 flex justify-self-end">
                  <button type="button" disabled={index === 0} aria-label={t('common.moveUp', { name: line.placement })} onClick={() => move(index, -1)} className="rounded px-1.5 py-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-900 disabled:opacity-30">
                    ↑
                  </button>
                  <button type="button" disabled={index === sorted.length - 1} aria-label={t('common.moveDown', { name: line.placement })} onClick={() => move(index, 1)} className="rounded px-1.5 py-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-900 disabled:opacity-30">
                    ↓
                  </button>
                  <button
                    type="button"
                    aria-label={t('bom.deleteLine', { name: line.placement })}
                    onClick={() => deleteRecord('bomItem', line.id).catch(() => setFailed(true))}
                    className="rounded px-2 py-1.5 text-stone-400 hover:bg-stone-100 hover:text-red-700"
                  >
                    ✕
                  </button>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center gap-3">
            {addButton}
            {aiEnabled && (
              <Button variant="secondary" disabled={proposals.loading} onClick={() => void proposals.ask()}>
                {proposals.loading ? t('estimate.loading') : t('proposals.askBom')}
              </Button>
            )}
            {aiEnabled && (
              <Button variant="secondary" disabled={estimate === 'loading'} onClick={() => void askEstimate()}>
                {estimate === 'loading' ? t('estimate.loading') : t('estimate.ask')}
              </Button>
            )}
            <Link to="/library" className="text-sm text-stone-600 underline hover:text-stone-900">
              {t('bom.openLibrary')}
            </Link>
          </div>
          {proposals.failed && <ProposalError />}
          {proposals.result && (
            <ProposalList
              title={t('proposals.bomTitle')}
              items={proposals.result.lines}
              describe={(line) => ({ name: line.placement, detail: `${t(`materialKind.${line.kind}`)} · ${formatNumber(line.consumption, locale)}`, reasoning: line.reasoning })}
              onAdd={(line) =>
                saveRecord('bomItem', {
                  ...blank(Date.now() % 1_000_000_000),
                  kind: line.kind,
                  placement: line.placement.slice(0, 120),
                  consumption: Math.max(0, line.consumption),
                  waste: line.kind === 'fabric' ? 0.05 : 0,
                })
              }
              onClose={(remaining) => proposals.set(remaining && { lines: remaining })}
            />
          )}
          {estimate === 'error' && <Notice tone="error">{t('estimate.error')}</Notice>}
          {typeof estimate === 'object' && estimate && (
            <section data-testid="estimate" className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-medium">{t('estimate.title')}</h3>
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    onClick={() => void Promise.all(suggestions.map(({ line, consumption }) => save(line, { consumption }))).then(() => setEstimate(null))}
                  >
                    {t('estimate.applyAll')}
                  </Button>
                  <Button variant="secondary" onClick={() => setEstimate(null)}>
                    {t('estimate.dismiss')}
                  </Button>
                </div>
              </div>
              <p className="text-xs text-stone-600">{t('estimate.warning')}</p>
              <ul className="divide-y divide-amber-200">
                {suggestions.map(({ line, consumption, reasoning }) => (
                  <li key={line.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2">
                    <span className="font-medium">{line.placement || '—'}</span>
                    <span className="tabular-nums text-stone-700">
                      {formatNumber(line.consumption, locale)} → <strong>{formatNumber(consumption, locale)}</strong>
                    </span>
                    <span className="min-w-0 flex-1 text-xs text-stone-600">{reasoning}</span>
                    <Button variant="secondary" className="!px-2.5 !py-1 text-xs" disabled={line.consumption === consumption} onClick={() => void save(line, { consumption })}>
                      {t('estimate.apply')}
                    </Button>
                  </li>
                ))}
              </ul>
              <p>
                <strong>{t('estimate.sewing', { minutes: formatNumber(estimate.sewingMinutes, locale, 0) })}</strong> {estimate.sewingReasoning}
              </p>
              {estimate.caveats.length > 0 && (
                <ul className="list-disc pl-5 text-xs text-stone-600">
                  {estimate.caveats.map((caveat) => (
                    <li key={caveat}>{caveat}</li>
                  ))}
                </ul>
              )}
            </section>
          )}
          <p className="max-w-3xl text-xs text-stone-500">
            {t('bom.costHelp')}
            <Term id="wastage" />
          </p>
        </>
      )}
    </div>
  );
}
