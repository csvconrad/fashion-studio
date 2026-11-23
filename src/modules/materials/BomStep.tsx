import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MATERIAL_KINDS } from '../../../shared/schema.ts';
import { lineCost } from '../../core/costing.ts';
import { deleteRecord, saveRecord, useRecords, type Entity } from '../../core/data/index.ts';
import { packBom } from '../../core/garments/index.ts';
import { useLocale, useT } from '../../core/i18n/index.ts';
import { formatMoney } from '../../core/units.ts';
import { Button, Notice, QueryState, Term, inputClass } from '../../ui/index.tsx';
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

  if (!lines.data || !materials.data || !colorways.data) {
    return <QueryState loading failed={lines.failed || materials.failed || colorways.failed} />;
  }

  const library = materials.data;
  const styleColorways = colorways.data;
  const sorted = [...lines.data].sort((a, b) => a.order - b.order);
  const template = packBom(style.garmentType);
  const nextOrder = Math.max(-1, ...sorted.map((line) => line.order)) + 1;
  const save = (line: Line, patch: Partial<Line>) => saveRecord('bomItem', { ...line, ...patch }).catch(() => setFailed(true));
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
            {sorted.map((line) => {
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
                  <button
                    type="button"
                    aria-label={t('bom.deleteLine', { name: line.placement })}
                    onClick={() => deleteRecord('bomItem', line.id).catch(() => setFailed(true))}
                    className="mb-1 justify-self-end rounded px-2 py-1.5 text-stone-400 hover:bg-stone-100 hover:text-red-700"
                  >
                    ✕
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center gap-3">
            {addButton}
            <Link to="/library" className="text-sm text-stone-600 underline hover:text-stone-900">
              {t('bom.openLibrary')}
            </Link>
          </div>
          <p className="max-w-3xl text-xs text-stone-500">
            {t('bom.costHelp')}
            <Term id="wastage" />
          </p>
        </>
      )}
    </div>
  );
}
