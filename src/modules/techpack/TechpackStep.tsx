import { useState } from 'react';
import { Link } from 'react-router-dom';
import { LOCALES, type Locale } from '../../../shared/schema.ts';
import { deleteRecord, issueTechpack, useRecord, useRecords, type Entity } from '../../core/data/index.ts';
import { describeChange, useLocale, useT } from '../../core/i18n/index.ts';
import { checkTechpack, diffSnapshots, snapshotTechpack } from '../../core/techpack.ts';
import { Button, Notice, QueryState, Term, inputClass } from '../../ui/index.tsx';
import { useBrand } from '../brand/context.ts';

export function TechpackStep({ style }: { style: Entity<'style'> }) {
  const t = useT();
  const uiLocale = useLocale();
  const brand = useBrand();
  const byStyle = { key: 'styleId', value: style.id };
  const byBrand = { key: 'brandId', value: brand.id };
  const collection = useRecord('collection', style.collectionId);
  const sketches = useRecords('sketch', byStyle);
  const colorways = useRecords('colorway', byStyle);
  const bom = useRecords('bomItem', byStyle);
  const measurements = useRecords('measurement', byStyle);
  const versions = useRecords('techpackVersion', byStyle);
  const colors = useRecords('color', byBrand);
  const materials = useRecords('material', byBrand);
  const suppliers = useRecords('supplier', byBrand);
  const [locale, setLocale] = useState<Locale>(brand.locale);
  const [note, setNote] = useState('');
  const [state, setState] = useState<'idle' | 'issuing' | 'error'>('idle');

  const queries = [sketches, colorways, bom, measurements, versions, colors, materials, suppliers];
  if (!collection.data || queries.some((query) => !query.data)) {
    return <QueryState loading failed={collection.failed || queries.some((query) => query.failed)} />;
  }

  const data = {
    brand,
    collection: collection.data,
    style,
    sketches: sketches.data!,
    colorways: colorways.data!,
    colors: colors.data!,
    bom: bom.data!,
    materials: materials.data!,
    suppliers: suppliers.data!,
    measurements: measurements.data!,
  };
  const issues = checkTechpack(data);
  const blocking = issues.filter((issue) => issue.blocking);
  const warnings = issues.filter((issue) => !issue.blocking);
  const issued = [...versions.data!].sort((a, b) => b.number - a.number);
  const nextNumber = (issued[0]?.number ?? 0) + 1;
  // What the next version would change, and what each issued version changed from the one before.
  const pending = issued[0]?.snapshot ? diffSnapshots(issued[0].snapshot, snapshotTechpack(data)) : null;
  const changesOf = (index: number) => {
    const [version, previous] = [issued[index], issued[index + 1]];
    return version.snapshot && previous?.snapshot ? { since: previous.number, list: diffSnapshots(previous.snapshot, version.snapshot) } : null;
  };
  const date = new Intl.DateTimeFormat(uiLocale === 'fr' ? 'fr-CA' : 'en-CA', { dateStyle: 'long', timeStyle: 'short' });

  async function issue() {
    setState('issuing');
    try {
      await issueTechpack(style.id, locale, note.trim());
      setNote('');
      setState('idle');
    } catch {
      setState('error');
    }
  }

  const list = (items: typeof issues, tone: string) => (
    <ul className="space-y-1.5">
      {items.map((item) => (
        <li key={item.code} className="flex items-baseline gap-2 text-sm">
          <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${tone}`} />
          <span className="flex-1">{t(`techpack.issue.${item.code}`, { detail: item.detail })}</span>
          <Link to={`/styles/${style.id}/${item.step}`} className="shrink-0 text-xs text-stone-600 underline hover:text-stone-900">
            {t(`step.${item.step}`)}
          </Link>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="max-w-3xl space-y-6">
      <p className="text-sm text-stone-600">
        {t('techpack.intro')}
        <Term id="techPack" />
      </p>

      <section className="rounded-xl border border-stone-200 bg-white p-5">
        <h2 className="mb-3 font-medium">{t('techpack.checks')}</h2>
        {issues.length === 0 && <p className="text-sm text-emerald-700">{t('techpack.complete')}</p>}
        {blocking.length > 0 && (
          <div className="mb-4">
            <h3 className="mb-2 text-xs uppercase tracking-wider text-red-700">{t('techpack.blocking')}</h3>
            {list(blocking, 'bg-red-600')}
          </div>
        )}
        {warnings.length > 0 && (
          <div>
            <h3 className="mb-2 text-xs uppercase tracking-wider text-amber-700">{t('techpack.warnings')}</h3>
            {list(warnings, 'bg-amber-500')}
          </div>
        )}
      </section>

      <section className="space-y-4 rounded-xl border border-stone-200 bg-white p-5">
        <h2 className="font-medium">{t('techpack.generate')}</h2>
        <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
          <label className="block text-xs text-stone-500">
            {t('techpack.language')}
            <select className={`${inputClass} mt-1`} value={locale} onChange={(e) => setLocale(e.target.value as Locale)}>
              {LOCALES.map((code) => (
                <option key={code} value={code}>
                  {t(`locale.${code}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs text-stone-500">
            {t('techpack.note')}
            <input className={`${inputClass} mt-1`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder={t('techpack.notePlaceholder')} />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <a
            href={`/api/techpack/${style.id}/preview?locale=${locale}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center rounded-md border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium hover:bg-stone-100"
          >
            {t('techpack.preview')}
          </a>
          <Button onClick={() => void issue()} disabled={blocking.length > 0 || state === 'issuing'}>
            {t('techpack.issue', { n: nextNumber })}
          </Button>
          {blocking.length > 0 && <span className="text-xs text-stone-500">{t('techpack.blockedHelp')}</span>}
        </div>
        {pending && (
          <div data-testid="pending-changes" className="rounded-md bg-stone-100 p-3 text-sm">
            <div className="mb-1 text-xs uppercase tracking-wider text-stone-500">{t('techpack.pending')}</div>
            {pending.length === 0 ? (
              <p className="text-stone-600">{t('techpack.noChanges', { n: issued[0].number })}</p>
            ) : (
              <ul className="list-disc pl-5">
                {pending.map((change, index) => (
                  <li key={index}>{describeChange(uiLocale, change)}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        <p className="text-xs text-stone-500">{t('techpack.issueHelp')}</p>
        {state === 'error' && <Notice tone="error">{t('techpack.error')}</Notice>}
      </section>

      <section>
        <h2 className="mb-3 font-medium">{t('techpack.versions')}</h2>
        {issued.length === 0 && <p className="text-sm text-stone-500">{t('techpack.noVersions')}</p>}
        <ul className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white empty:hidden">
          {issued.map((version, index) => (
            <li key={version.id} data-testid="version" className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              <a href={version.fileUrl} target="_blank" rel="noreferrer" className="font-medium underline">
                {t('tp.version', { n: version.number })}
              </a>
              <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs uppercase text-stone-600">{version.locale}</span>
              <span className="text-stone-500">{date.format(new Date(version.createdAt))}</span>
              <span className="min-w-0 flex-1 truncate text-stone-600">{version.note}</span>
              <button
                type="button"
                aria-label={t('techpack.deleteVersion', { n: version.number })}
                onClick={() =>
                  window.confirm(t('techpack.deleteConfirm', { n: version.number })) &&
                  deleteRecord('techpackVersion', version.id).catch(() => setState('error'))
                }
                className="rounded px-2 py-1 text-stone-400 hover:bg-stone-100 hover:text-red-700"
              >
                ✕
              </button>
              {changesOf(index) && (
                <details className="w-full text-xs text-stone-600">
                  <summary className="cursor-pointer">
                    {t('techpack.changesSince', { n: changesOf(index)!.since })} ({changesOf(index)!.list.length})
                  </summary>
                  <ul className="mt-1 list-disc pl-5">
                    {changesOf(index)!.list.map((change, at) => (
                      <li key={at}>{describeChange(uiLocale, change)}</li>
                    ))}
                  </ul>
                </details>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
