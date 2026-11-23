import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { applyColorway, resolveFills, svgDataUri, technicalDrawing } from '../../core/colorway.ts';
import { computeCost } from '../../core/costing.ts';
import { useRecord, useRecords, type Entity } from '../../core/data/index.ts';
import { garmentLabel } from '../../core/garments/index.ts';
import { useLocale, useT } from '../../core/i18n/index.ts';
import { sortByOrder } from '../../core/techpack.ts';
import { formatMoney } from '../../core/units.ts';
import { Button, Notice, QueryState } from '../../ui/index.tsx';
import { useBrand } from '../brand/context.ts';
import { useMotifImages } from '../colorways/motifs.ts';

function Item({
  style,
  colors,
  materials,
  showWholesale,
}: {
  style: Entity<'style'>;
  colors: Entity<'color'>[];
  materials: Entity<'material'>[];
  showWholesale: boolean;
}) {
  const t = useT();
  const locale = useLocale();
  const brand = useBrand();
  const byStyle = { key: 'styleId', value: style.id };
  const sketches = useRecords('sketch', byStyle);
  const colorways = useRecords('colorway', byStyle);
  const bom = useRecords('bomItem', byStyle);
  const scenarios = useRecords('costScenario', byStyle);
  const motifs = useMotifImages();

  const front = sketches.data?.find((sketch) => sketch.view === 'front');
  const list = sortByOrder(colorways.data ?? []);
  // Prices come from the style's reference costing scenario, or its first one.
  const ordered = sortByOrder(scenarios.data ?? []);
  const scenario = ordered.find((candidate) => candidate.reference) ?? ordered[0];
  const lines = (bom.data ?? []).flatMap((line) => {
    const material = materials.find((candidate) => candidate.id === line.materialId);
    return material && (line.colorwayId === null || line.colorwayId === scenario?.colorwayId)
      ? [{ kind: material.kind, consumption: line.consumption, waste: line.waste, price: material.price }]
      : [];
  });
  const cost = scenario && computeCost({ ...scenario, currency: brand.currency, lines, taxRate: brand.taxRate });
  const money = (amount: number) => formatMoney({ amount, currency: brand.currency }, locale);
  const swatches = (colorway: Entity<'colorway'>) => [...new Set(Object.values(resolveFills(colorway, colors)).map((fill) => fill.color))];

  return (
    <article data-testid="linesheet-item" className="break-inside-avoid rounded-xl border border-stone-200 bg-white p-4">
      {front ? (
        <img
          src={svgDataUri(applyColorway(technicalDrawing(front.svg), list[0] ? resolveFills(list[0], colors, motifs) : {}))}
          alt={style.name}
          className="mx-auto h-64 w-auto"
        />
      ) : (
        <div className="h-64 rounded-lg bg-stone-100" />
      )}
      <div className="mt-3 flex items-baseline justify-between gap-3">
        <h2 className="font-display text-xl">{style.name}</h2>
        <span className="text-xs text-stone-500">{style.code}</span>
      </div>
      <p className="text-xs text-stone-500">
        {garmentLabel(style.garmentType, locale)} · {style.sizeRange.join(' · ')}
      </p>
      {style.description && <p className="mt-2 text-sm text-stone-700">{style.description}</p>}
      <ul className="mt-3 space-y-1 text-sm">
        {list.map((colorway) => (
          <li key={colorway.id} className="flex items-center gap-2">
            <span className="flex">
              {swatches(colorway).map((hex) => (
                <span key={hex} className="-ml-1 h-4 w-4 rounded-full border border-white first:ml-0" style={{ background: hex, printColorAdjust: 'exact' }} />
              ))}
            </span>
            {colorway.name}
          </li>
        ))}
      </ul>
      <dl className="mt-3 flex gap-6 border-t border-stone-200 pt-3 text-sm">
        {showWholesale && (
          <div>
            <dt className="text-xs text-stone-500">{t('costing.wholesalePrice')}</dt>
            <dd data-testid="linesheet-wholesale" className="font-medium">{cost ? money(cost.wholesalePrice) : '—'}</dd>
          </div>
        )}
        <div>
          <dt className="text-xs text-stone-500">{t('costing.retailPrice')}</dt>
          <dd data-testid="linesheet-retail" className="font-medium">{cost ? money(cost.retailPrice) : '—'}</dd>
        </div>
      </dl>
    </article>
  );
}

/** A printable catalogue of a collection: one card per style with its sketch, colorways and prices. */
export function LineSheet() {
  const { id = '' } = useParams();
  const t = useT();
  const brand = useBrand();
  const byBrand = { key: 'brandId', value: brand.id };
  const collection = useRecord('collection', id);
  const styles = useRecords('style', { key: 'collectionId', value: id });
  const colors = useRecords('color', byBrand);
  const materials = useRecords('material', byBrand);
  const [showWholesale, setShowWholesale] = useState(true);

  if (collection.data === undefined || !styles.data || !colors.data || !materials.data) {
    return <QueryState loading={collection.loading || styles.loading} failed={collection.failed || styles.failed || colors.failed || materials.failed} />;
  }
  if (collection.data === null) return <Notice>{t('collection.notFound')}</Notice>;
  const current = collection.data;

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-3 print:hidden">
        <Link to={`/collections/${id}`} className="text-sm text-stone-600 underline hover:text-stone-900">
          ← {current.name}
        </Link>
        <label className="ml-auto flex items-center gap-2 text-sm">
          <input type="checkbox" checked={showWholesale} onChange={(e) => setShowWholesale(e.target.checked)} />
          {t('linesheet.showWholesale')}
        </label>
        <Button onClick={() => window.print()}>{t('linesheet.print')}</Button>
      </div>
      <header className="mb-6">
        <p className="text-xs uppercase tracking-widest text-stone-500">{brand.name}</p>
        <h1 className="font-display text-3xl">{current.name}</h1>
        <p className="text-sm text-stone-600">
          {t(`season.${current.season}`)} {current.year}
        </p>
      </header>
      {styles.data.length === 0 && <Notice>{t('styles.emptyTitle')}</Notice>}
      <div className="grid gap-4 sm:grid-cols-2 print:grid-cols-2">
        {styles.data.map((style) => (
          <Item key={style.id} style={style} colors={colors.data ?? []} materials={materials.data ?? []} showWholesale={showWholesale} />
        ))}
      </div>
      <p className="mt-6 text-xs text-stone-500 print:hidden">{t('linesheet.help')}</p>
      {brand.contact && <p className="mt-6 whitespace-pre-line text-xs text-stone-600">{brand.contact}</p>}
    </>
  );
}
