import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { svgDataUri, technicalDrawing } from '../../core/colorway.ts';
import { deleteRecord, useRecord, useRecordFields, useRecords, type Entity } from '../../core/data/index.ts';
import { garmentLabel } from '../../core/garments/index.ts';
import { useLocale, useT, type Translate } from '../../core/i18n/index.ts';
import { Button, EmptyState, Notice, PageHeader, QueryState } from '../../ui/index.tsx';
import { useBrand } from '../brand/context.ts';
import { Board } from '../ideas/Board.tsx';
import { StyleForm } from '../styles/StyleForm.tsx';
import { CollectionForm } from './CollectionForm.tsx';

const seasonLine = (collection: Entity<'collection'>, t: Translate) =>
  `${t(`season.${collection.season}`)} ${collection.year}`;

const styleCount = (count: number, t: Translate) =>
  t(count === 1 ? 'collection.styleCountOne' : 'collection.styleCountOther', { count });

function Badge({ children }: { children: string }) {
  return <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-600">{children}</span>;
}

export function Collections() {
  const t = useT();
  const brand = useBrand();
  const navigate = useNavigate();
  const collections = useRecords('collection', { key: 'brandId', value: brand.id });
  const styles = useRecords('style');
  const [creating, setCreating] = useState(false);

  const sorted = [...(collections.data ?? [])].sort(
    (a, b) => b.year - a.year || b.createdAt.localeCompare(a.createdAt),
  );
  const countFor = (id: string) => (styles.data ?? []).filter((style) => style.collectionId === id).length;
  const newButton = <Button onClick={() => setCreating(true)}>{t('collections.new')}</Button>;

  return (
    <>
      <PageHeader title={t('collections.title')} eyebrow={brand.name} actions={sorted.length > 0 && newButton} />
      <QueryState loading={collections.loading} failed={collections.failed} />
      {collections.data && sorted.length === 0 && (
        <EmptyState title={t('collections.emptyTitle')} text={t('collections.emptyText')} action={newButton} />
      )}
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {sorted.map((collection) => (
          <li key={collection.id}>
            <Link
              to={`/collections/${collection.id}`}
              className="block rounded-xl border border-stone-200 bg-white p-5 transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-stone-900"
            >
              <div className="text-xs uppercase tracking-wider text-stone-500">{seasonLine(collection, t)}</div>
              <div className="mt-1 font-display text-2xl">{collection.name}</div>
              <div className="mt-4 flex items-center justify-between text-sm text-stone-600">
                <span>{styleCount(countFor(collection.id), t)}</span>
                <Badge>{t(`collectionStatus.${collection.status}`)}</Badge>
              </div>
            </Link>
          </li>
        ))}
      </ul>
      {creating && (
        <CollectionForm
          brandId={brand.id}
          onClose={() => setCreating(false)}
          onDone={(saved) => navigate(`/collections/${saved.id}`)}
        />
      )}
    </>
  );
}

export function CollectionPage() {
  const { id = '' } = useParams();
  const t = useT();
  const locale = useLocale();
  const brand = useBrand();
  const navigate = useNavigate();
  const collection = useRecord('collection', id);
  const styles = useRecords('style', { key: 'collectionId', value: id });
  const sketches = useRecordFields('sketch', ['styleId', 'view', 'svg']);
  const frontOf = (styleId: string) => sketches.data?.find((sketch) => sketch.styleId === styleId && sketch.view === 'front');
  const [dialog, setDialog] = useState<'edit' | 'style' | null>(null);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const [tab, setTab] = useState<'styles' | 'ideas'>('styles');

  if (collection.data === undefined) return <QueryState loading={collection.loading} failed={collection.failed} />;
  if (collection.data === null) return <Notice>{t('collection.notFound')}</Notice>;
  const current = collection.data;

  async function remove() {
    if (!window.confirm(t('collection.deleteConfirm', { name: current.name }))) return;
    try {
      await deleteRecord('collection', current.id, () => navigate('/'));
    } catch {
      setDeleteFailed(true);
    }
  }

  const newStyle = <Button onClick={() => setDialog('style')}>{t('styles.new')}</Button>;

  return (
    <>
      <PageHeader
        title={current.name}
        eyebrow={
          <>
            <Link to="/" className="hover:text-stone-900 hover:underline">
              {t('collections.title')}
            </Link>
            {' · '}
            {seasonLine(current, t)}
            {' · '}
            {t(`collectionStatus.${current.status}`)}
          </>
        }
        actions={
          <>
            <Link to={`/collections/${current.id}/catalogue`} className="inline-flex items-center rounded-md border border-stone-300 bg-white px-3.5 py-2 text-sm font-medium text-stone-800 hover:bg-stone-100">
              {t('linesheet.open')}
            </Link>
            <Button variant="secondary" onClick={() => setDialog('edit')}>
              {t('collection.edit')}
            </Button>
            <Button variant="danger" onClick={remove}>
              {t('common.delete')}
            </Button>
            {(styles.data?.length ?? 0) > 0 && newStyle}
          </>
        }
      />
      {deleteFailed && <Notice tone="error">{t('common.saveError')}</Notice>}
      <div role="tablist" className="mb-6 flex gap-1 border-b border-stone-200 text-sm">
        {(['styles', 'ideas'] as const).map((id) => (
          <button
            key={id}
            role="tab"
            type="button"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`-mb-px border-b-2 px-3 py-2.5 ${
              tab === id ? 'border-stone-900 font-medium text-stone-900' : 'border-transparent text-stone-500 hover:text-stone-900'
            }`}
          >
            {t(id === 'styles' ? 'collection.tabStyles' : 'collection.tabIdeas')}
          </button>
        ))}
      </div>
      {tab === 'ideas' && <Board key={current.id} ownerId={current.id} />}
      {tab === 'styles' && <QueryState loading={styles.loading} failed={styles.failed} />}
      {tab === 'styles' && styles.data?.length === 0 && (
        <EmptyState title={t('styles.emptyTitle')} text={t('styles.emptyText')} action={newStyle} />
      )}
      <ul className={`grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 ${tab === 'styles' ? '' : 'hidden'}`}>
        {styles.data?.map((style) => (
          <li key={style.id}>
            <Link
              to={`/styles/${style.id}`}
              className="block rounded-xl border border-stone-200 bg-white p-4 transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-stone-900"
            >
              <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg bg-stone-100 font-display text-stone-400">
                {frontOf(style.id) ? (
                  <img src={svgDataUri(technicalDrawing(frontOf(style.id)!.svg))} alt="" className="h-full w-full bg-white object-contain" />
                ) : (
                  garmentLabel(style.garmentType, locale)
                )}
              </div>
              <div className="mt-3 text-xs text-stone-500">{style.code}</div>
              <div className="font-medium">{style.name}</div>
              <div className="mt-2 flex items-center justify-between text-xs text-stone-600">
                <span>{style.sizeRange.join(' · ')}</span>
                <Badge>{t(`styleStatus.${style.status}`)}</Badge>
              </div>
            </Link>
          </li>
        ))}
      </ul>
      {dialog === 'edit' && (
        <CollectionForm
          brandId={brand.id}
          collection={current}
          onClose={() => setDialog(null)}
          onDone={() => setDialog(null)}
        />
      )}
      {dialog === 'style' && (
        <StyleForm
          collection={current}
          existingCodes={(styles.data ?? []).map((style) => style.code)}
          onClose={() => setDialog(null)}
          onDone={(saved) => navigate(`/styles/${saved.id}`)}
        />
      )}
    </>
  );
}
