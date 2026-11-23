import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CURRENCIES, MATERIAL_KINDS, type Currency } from '../../../shared/schema.ts';
import { computeCost, marginForMultiplier, type CostLine } from '../../core/costing.ts';
import { deleteRecord, patchRecord, saveRecord, useRecords, type Entity } from '../../core/data/index.ts';
import { useLocale, useT } from '../../core/i18n/index.ts';
import type { GlossaryId } from '../../core/i18n/glossary.ts';
import { formatMoney, formatPercent, type Money } from '../../core/units.ts';
import { Button, Notice, QueryState, Term, inputClass } from '../../ui/index.tsx';
import { useBrand } from '../brand/context.ts';
import { AmountInput, NumberInput } from '../brand/inputs.tsx';

type Scenario = Entity<'costScenario'>;

function MoneyField({ label, value, onChange, term }: { label: string; value: Money; onChange: (value: Money) => void; term?: GlossaryId }) {
  return (
    <div>
      <div className="mb-1 text-xs text-stone-500">
        {label}
        {term && <Term id={term} />}
      </div>
      <div className="flex gap-1">
        <AmountInput aria-label={label} value={value.amount} onChange={(amount) => onChange({ ...value, amount })} />
        <select
          className={`${inputClass} !w-20`}
          aria-label={`${label} — ${value.currency}`}
          value={value.currency}
          onChange={(e) => onChange({ ...value, currency: e.target.value as Currency })}
        >
          {CURRENCIES.map((code) => (
            <option key={code}>{code}</option>
          ))}
        </select>
      </div>
    </div>
  );
}

function ScenarioCard({
  scenario,
  lines,
  colorways,
  onDuplicate,
  onError,
  onReference,
}: {
  scenario: Scenario;
  lines: (CostLine & { colorwayId: string | null })[];
  colorways: Entity<'colorway'>[];
  onDuplicate: () => void;
  onError: () => void;
  /** Makes this scenario the reference one, in place of any other. */
  onReference: () => void;
}) {
  const t = useT();
  const locale = useLocale();
  const brand = useBrand();
  const save = (patch: Partial<Scenario> | ((current: Scenario) => Partial<Scenario>)) => patchRecord('costScenario', scenario.id, patch).catch(onError);

  const used = lines.filter((line) => line.colorwayId === null || line.colorwayId === scenario.colorwayId);
  const cost = computeCost({ ...scenario, currency: brand.currency, lines: used, taxRate: brand.taxRate });
  const money = (amount: number) => formatMoney({ amount, currency: brand.currency }, locale);
  const foreign = [
    ...new Set(
      [...used.map((line) => line.price), scenario.cmt, scenario.development, scenario.freightPerPiece, scenario.otherPerPiece]
        .filter((value) => value.amount > 0 && value.currency !== brand.currency)
        .map((value) => value.currency),
    ),
  ];

  const row = (label: string, amount: number, options: { strong?: boolean; term?: GlossaryId; note?: string; id?: string } = {}) => (
    <div className={`flex items-baseline justify-between gap-3 py-1 ${options.strong ? 'border-t border-stone-200 pt-2 font-medium text-stone-900' : 'text-stone-600'}`}>
      <span>
        {label}
        {options.term && <Term id={options.term} />}
      </span>
      <span className="text-right tabular-nums">
        <span data-testid={options.id}>{money(amount)}</span>
        {options.note && <span className="block text-xs font-normal text-stone-500">{options.note}</span>}
      </span>
    </div>
  );

  return (
    <section data-testid="scenario" className="w-[22rem] shrink-0 space-y-4 rounded-xl border border-stone-200 bg-white p-4">
      <input
        key={scenario.name}
        className={`${inputClass} font-medium`}
        defaultValue={scenario.name}
        aria-label={t('costing.name')}
        maxLength={120}
        onBlur={(e) => {
          const name = e.target.value.trim();
          if (name && name !== scenario.name) void save({ name });
          else e.target.value = scenario.name;
        }}
      />

      <div className="grid grid-cols-2 gap-3">
        <label className="block text-xs text-stone-500">
          {t('costing.quantity')}
          <NumberInput className="mt-1" value={scenario.quantity} onChange={(quantity) => void save({ quantity: Math.max(1, Math.round(quantity)) })} />
        </label>
        <label className="block text-xs text-stone-500">
          {t('bom.colorway')}
          <select className={`${inputClass} mt-1`} value={scenario.colorwayId ?? ''} onChange={(e) => void save({ colorwayId: e.target.value || null })}>
            <option value="">{t('costing.commonLines')}</option>
            {colorways.map((colorway) => (
              <option key={colorway.id} value={colorway.id}>
                {colorway.name}
              </option>
            ))}
          </select>
        </label>
        <MoneyField label={t('costing.cmt')} term="cmt" value={scenario.cmt} onChange={(cmt) => void save({ cmt })} />
        <MoneyField label={t('costing.development')} value={scenario.development} onChange={(development) => void save({ development })} />
        <MoneyField label={t('costing.freight')} value={scenario.freightPerPiece} onChange={(freightPerPiece) => void save({ freightPerPiece })} />
        <MoneyField label={t('costing.other')} value={scenario.otherPerPiece} onChange={(otherPerPiece) => void save({ otherPerPiece })} />
        <label className="block text-xs text-stone-500">
          {t('costing.duty')}
          <NumberInput className="mt-1" value={scenario.dutyRate} scale={100} onChange={(dutyRate) => void save({ dutyRate: Math.min(1, dutyRate) })} />
        </label>
        {foreign.map((currency) => (
          <label key={currency} className="block text-xs text-stone-500">
            {t('costing.rate', { from: currency, to: brand.currency })}
            <NumberInput
              className={`mt-1 ${scenario.rates[currency] === undefined ? 'border-amber-400 bg-amber-50' : ''}`}
              value={scenario.rates[currency] ?? 0}
              onChange={(rate) => rate > 0 && void save((current) => ({ rates: { ...current.rates, [currency]: rate } }))}
            />
          </label>
        ))}
        <label className="block text-xs text-stone-500">
          {t('costing.wholesaleMultiplier')}
          <Term id="multiplier" />
          <NumberInput className="mt-1" value={scenario.wholesaleMultiplier} onChange={(value) => void save({ wholesaleMultiplier: Math.min(20, Math.max(1, value)) })} />
        </label>
        <label className="block text-xs text-stone-500">
          {t('costing.retailMultiplier')}
          <NumberInput className="mt-1" value={scenario.retailMultiplier} onChange={(value) => void save({ retailMultiplier: Math.min(20, Math.max(1, value)) })} />
        </label>
        <label className="col-span-2 block text-xs text-stone-500">
          {t('costing.retailOverride', { currency: brand.currency })}
          <AmountInput
            className="mt-1"
            emptyWhenZero
            placeholder={t('costing.retailOverridePlaceholder')}
            value={scenario.retailOverride ?? 0}
            onChange={(amount) => void save({ retailOverride: amount > 0 ? amount : null })}
          />
        </label>
      </div>

      {cost.missingRates.length > 0 && <Notice>{t('costing.missingRates', { currencies: cost.missingRates.join(', ') })}</Notice>}

      <div className="text-sm">
        {MATERIAL_KINDS.filter((kind) => cost.materials[kind] > 0).map((kind) => (
          <div key={kind}>{row(t(`costing.materials.${kind}`), cost.materials[kind])}</div>
        ))}
        {row(t('costing.cmt'), cost.cmt)}
        {row(t('costing.developmentPerPiece'), cost.developmentPerPiece)}
        {row(t('costing.costOfGoods'), cost.costOfGoods, { strong: true, term: 'costOfGoods', id: 'cost-of-goods' })}
        {row(t('costing.freight'), cost.freight)}
        {row(t('costing.dutyAmount'), cost.duty)}
        {cost.other > 0 && row(t('costing.other'), cost.other)}
        {row(t('costing.landedCost'), cost.landedCost, { strong: true, term: 'landedCost', id: 'landed-cost' })}
        {row(t('costing.wholesalePrice'), cost.wholesalePrice, {
          strong: true,
          term: 'wholesalePrice',
          id: 'wholesale-price',
          note: t('costing.marginNote', { margin: formatPercent(Math.round(cost.wholesaleMargin * 1000) / 1000, locale) }),
        })}
        {row(t('costing.retailPrice'), cost.retailPrice, {
          strong: true,
          term: 'retailPrice',
          id: 'retail-price',
          note: t('costing.retailNote', {
            shop: formatPercent(Math.round(cost.retailerMargin * 1000) / 1000, locale),
            direct: formatPercent(Math.round(cost.directMargin * 1000) / 1000, locale),
          }),
        })}
        {row(t('costing.retailWithTax'), cost.retailPriceWithTax, { id: 'retail-with-tax' })}
        {row(t('costing.orderCost', { quantity: scenario.quantity }), cost.orderCost, { strong: true, id: 'order-cost' })}
      </div>
      <p className="text-xs text-stone-500">
        {t('costing.multiplierHelp', {
          wholesale: formatPercent(Math.round(marginForMultiplier(scenario.wholesaleMultiplier) * 1000) / 1000, locale),
        })}
        <Term id="margin" />
      </p>

      <label className="flex items-center gap-2 text-sm">
        <input type="radio" name="reference-scenario" checked={Boolean(scenario.reference)} onChange={onReference} />
        {t('costing.reference')}
      </label>
      <div className="flex gap-2">
        <Button variant="secondary" onClick={onDuplicate}>
          {t('costing.duplicate')}
        </Button>
        <Button
          variant="danger"
          className="ml-auto"
          onClick={() => window.confirm(t('costing.deleteConfirm', { name: scenario.name })) && deleteRecord('costScenario', scenario.id).catch(onError)}
        >
          {t('common.delete')}
        </Button>
      </div>
    </section>
  );
}

export function CostingStep({ style }: { style: Entity<'style'> }) {
  const t = useT();
  const brand = useBrand();
  const byStyle = { key: 'styleId', value: style.id };
  const scenarios = useRecords('costScenario', byStyle);
  const bom = useRecords('bomItem', byStyle);
  const colorways = useRecords('colorway', byStyle);
  const materials = useRecords('material', { key: 'brandId', value: brand.id });
  const [failed, setFailed] = useState(false);

  if (!scenarios.data || !bom.data || !colorways.data || !materials.data) {
    return <QueryState loading failed={scenarios.failed || bom.failed || colorways.failed || materials.failed} />;
  }

  const library = materials.data;
  const lines = bom.data.flatMap((line) => {
    const material = library.find((candidate) => candidate.id === line.materialId);
    return material ? [{ kind: material.kind, consumption: line.consumption, waste: line.waste, price: material.price, colorwayId: line.colorwayId }] : [];
  });
  const waiting = bom.data.length - lines.length;
  const sorted = [...scenarios.data].sort((a, b) => a.order - b.order);
  const nextOrder = Math.max(-1, ...sorted.map((scenario) => scenario.order)) + 1;
  const zero = { amount: 0, currency: brand.currency };

  function create(from?: Scenario) {
    saveRecord('costScenario', {
      ...(from ?? {
        styleId: style.id,
        quantity: 100,
        colorwayId: null,
        cmt: zero,
        development: zero,
        freightPerPiece: zero,
        otherPerPiece: zero,
        dutyRate: 0,
        rates: {},
        wholesaleMultiplier: 2,
        retailMultiplier: 2,
        retailOverride: null,
      }),
      id: crypto.randomUUID(),
      name: from ? t('colorways.copyOf', { name: from.name }) : t('costing.defaultName', { n: sorted.length + 1 }),
      // The first scenario is the reference until another is chosen; a copy never takes it over.
      reference: sorted.length === 0,
      order: nextOrder,
    }).catch(() => setFailed(true));
  }

  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-stone-600">{t('costing.intro')}</p>
      {failed && <Notice tone="error">{t('common.saveError')}</Notice>}
      {bom.data.length === 0 && (
        <Notice>
          {t('costing.noBom')}{' '}
          <Link to={`/styles/${style.id}/materials`} className="underline">
            {t('step.materials')}
          </Link>
        </Notice>
      )}
      {waiting > 0 && <Notice>{t(waiting === 1 ? 'costing.waitingOne' : 'costing.waitingOther', { count: waiting })}</Notice>}

      <div className="flex gap-4 overflow-x-auto pb-2">
        {sorted.map((scenario) => (
          <ScenarioCard key={scenario.id} scenario={scenario} lines={lines} colorways={colorways.data ?? []} onDuplicate={() => create(scenario)}
            onError={() => setFailed(true)}
            onReference={() =>
              void Promise.all(sorted.map((other) => patchRecord('costScenario', other.id, { reference: other.id === scenario.id }))).catch(() => setFailed(true))
            }
          />
        ))}
        <button
          type="button"
          onClick={() => create()}
          className="flex min-h-40 w-56 shrink-0 items-center justify-center rounded-xl border border-dashed border-stone-300 text-sm text-stone-600 hover:border-stone-900 hover:text-stone-900"
        >
          {t('costing.new')}
        </button>
      </div>
      <p className="max-w-3xl text-xs text-stone-500">{t('costing.disclaimer')}</p>
    </div>
  );
}
