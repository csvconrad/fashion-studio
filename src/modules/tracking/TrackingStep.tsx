import { useState, type FormEvent } from 'react';
import { SAMPLE_STAGES, SAMPLE_STATUSES } from '../../../shared/schema.ts';
import { deleteRecord, patchRecord, saveRecord, uploadFile, useRecords, type Entity } from '../../core/data/index.ts';
import { prepareImage } from '../../core/images.ts';
import { useT } from '../../core/i18n/index.ts';
import { Button, Notice, QueryState, Term, inputClass } from '../../ui/index.tsx';
import { useBrand } from '../brand/context.ts';

type Sample = Entity<'sample'>;

const STATUS_TONE: Record<Sample['status'], string> = {
  requested: 'bg-stone-100 text-stone-700',
  received: 'bg-amber-100 text-amber-800',
  approved: 'bg-emerald-100 text-emerald-800',
  rejected: 'bg-red-100 text-red-800',
};

function SampleCard({
  sample,
  style,
  colorways,
  suppliers,
  onError,
}: {
  sample: Sample;
  style: Entity<'style'>;
  colorways: Entity<'colorway'>[];
  suppliers: Entity<'supplier'>[];
  onError: () => void;
}) {
  const t = useT();
  const [correction, setCorrection] = useState('');
  const save = (patch: Partial<Sample> | ((current: Sample) => Partial<Sample>)) => patchRecord('sample', sample.id, patch).catch(onError);
  const open = sample.corrections.filter((item) => !item.done).length;
  const label = 'block text-xs text-stone-500';

  function addCorrection(event: FormEvent) {
    event.preventDefault();
    const text = correction.trim();
    if (!text) return;
    void save((current) => ({ corrections: [...current.corrections, { id: crypto.randomUUID(), text, done: false }] }));
    setCorrection('');
  }

  async function addPhotos(files: FileList | null) {
    try {
      const urls: string[] = [];
      for (const file of [...(files ?? [])].slice(0, 12 - sample.photos.length)) urls.push(await uploadFile((await prepareImage(file)).blob));
      if (urls.length > 0) await patchRecord('sample', sample.id, (current) => ({ photos: [...current.photos, ...urls].slice(0, 12) }));
    } catch {
      onError();
    }
  }

  return (
    <li data-testid="sample" className="space-y-4 rounded-xl border border-stone-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-medium">{t(`sampleStage.${sample.stage}`)}</h3>
        <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_TONE[sample.status]}`}>{t(`sampleStatus.${sample.status}`)}</span>
        {open > 0 && <span className="text-xs text-amber-700">{t(open === 1 ? 'tracking.openOne' : 'tracking.openOther', { count: open })}</span>}
        <Button
          variant="danger"
          className="ml-auto !px-2.5 !py-1 text-xs"
          onClick={() => window.confirm(t('tracking.deleteConfirm')) && deleteRecord('sample', sample.id).catch(onError)}
        >
          {t('common.delete')}
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <label className={label}>
          {t('tracking.stage')}
          <select className={`${inputClass} mt-1`} value={sample.stage} onChange={(e) => void save({ stage: e.target.value as Sample['stage'] })}>
            {SAMPLE_STAGES.map((stage) => (
              <option key={stage} value={stage}>
                {t(`sampleStage.${stage}`)}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          {t('tracking.status')}
          <select className={`${inputClass} mt-1`} value={sample.status} onChange={(e) => void save({ status: e.target.value as Sample['status'] })}>
            {SAMPLE_STATUSES.map((status) => (
              <option key={status} value={status}>
                {t(`sampleStatus.${status}`)}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          {t('tracking.requestedOn')}
          <input type="date" className={`${inputClass} mt-1`} value={sample.requestedOn} onChange={(e) => void save({ requestedOn: e.target.value })} />
        </label>
        <label className={label}>
          {t('tracking.receivedOn')}
          <input type="date" className={`${inputClass} mt-1`} value={sample.receivedOn} onChange={(e) => void save({ receivedOn: e.target.value })} />
        </label>
        <label className={label}>
          {t('tracking.size')}
          <select className={`${inputClass} mt-1`} value={sample.size} onChange={(e) => void save({ size: e.target.value })}>
            {[...new Set([...style.sizeRange, sample.size])].filter(Boolean).map((size) => (
              <option key={size}>{size}</option>
            ))}
          </select>
        </label>
        <label className={label}>
          {t('bom.colorway')}
          <select className={`${inputClass} mt-1`} value={sample.colorwayId ?? ''} onChange={(e) => void save({ colorwayId: e.target.value || null })}>
            <option value="">—</option>
            {colorways.map((colorway) => (
              <option key={colorway.id} value={colorway.id}>
                {colorway.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <label className={label}>
            {t('tracking.workshop')}
            <select className={`${inputClass} mt-1`} value={sample.supplierId ?? ''} onChange={(e) => void save({ supplierId: e.target.value || null })}>
              <option value="">—</option>
              {suppliers.map((supplier) => (
                <option key={supplier.id} value={supplier.id}>
                  {supplier.name}
                </option>
              ))}
            </select>
          </label>
          <label className={label}>
            {t('tracking.comments')}
            <textarea
              key={sample.comments}
              className={`${inputClass} mt-1`}
              rows={4}
              maxLength={4000}
              defaultValue={sample.comments}
              placeholder={t('tracking.commentsPlaceholder')}
              onBlur={(e) => e.target.value !== sample.comments && void save({ comments: e.target.value })}
            />
          </label>
        </div>

        <div>
          <div className={label}>{t('tracking.corrections')}</div>
          <ul className="mt-1 space-y-1">
            {sample.corrections.map((item) => (
              <li key={item.id} className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={item.done}
                  aria-label={item.text}
                  onChange={(e) => {
                    const done = e.target.checked;
                    void save((current) => ({ corrections: current.corrections.map((other) => (other.id === item.id ? { ...other, done } : other)) }));
                  }}
                />
                <span className={`flex-1 ${item.done ? 'text-stone-400 line-through' : ''}`}>{item.text}</span>
                <button
                  type="button"
                  aria-label={t('tracking.removeCorrection', { text: item.text })}
                  onClick={() => void save((current) => ({ corrections: current.corrections.filter((other) => other.id !== item.id) }))}
                  className="rounded px-1.5 text-stone-400 hover:bg-stone-100 hover:text-red-700"
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
          <form onSubmit={addCorrection} className="mt-2 flex gap-2">
            <input
              className={inputClass}
              value={correction}
              onChange={(e) => setCorrection(e.target.value)}
              maxLength={300}
              placeholder={t('tracking.correctionPlaceholder')}
              aria-label={t('tracking.addCorrection')}
            />
            <Button type="submit" variant="secondary" disabled={!correction.trim() || sample.corrections.length >= 60}>
              {t('tracking.add')}
            </Button>
          </form>
          <p className="mt-1 text-xs text-stone-500">{t('tracking.correctionsHelp')}</p>
        </div>
      </div>

      <div>
        <div className="flex flex-wrap gap-2">
          {sample.photos.map((url) => (
            <div key={url} className="relative">
              <a href={url} target="_blank" rel="noreferrer">
                <img src={url} alt="" className="h-24 w-24 rounded-md border border-stone-200 object-cover" />
              </a>
              <button
                type="button"
                aria-label={t('tracking.removePhoto')}
                onClick={() => void save((current) => ({ photos: current.photos.filter((other) => other !== url) }))}
                className="absolute -right-1.5 -top-1.5 h-5 w-5 rounded-full bg-stone-900 text-[10px] leading-none text-white"
              >
                ✕
              </button>
            </div>
          ))}
          {sample.photos.length < 12 && (
            <label className="flex h-24 w-24 cursor-pointer items-center justify-center rounded-md border border-dashed border-stone-300 text-center text-xs text-stone-500 hover:border-stone-900">
              {t('tracking.addPhotos')}
              <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => void addPhotos(e.target.files)} />
            </label>
          )}
        </div>
      </div>
    </li>
  );
}

export function TrackingStep({ style }: { style: Entity<'style'> }) {
  const t = useT();
  const brand = useBrand();
  const samples = useRecords('sample', { key: 'styleId', value: style.id });
  const colorways = useRecords('colorway', { key: 'styleId', value: style.id });
  const suppliers = useRecords('supplier', { key: 'brandId', value: brand.id });
  const [failed, setFailed] = useState(false);

  if (!samples.data || !colorways.data || !suppliers.data) {
    return <QueryState loading failed={samples.failed || colorways.failed || suppliers.failed} />;
  }

  const sorted = [...samples.data].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  // The first sample is a prototype; each new one starts at the stage of the latest.
  const add = () =>
    saveRecord('sample', {
      id: crypto.randomUUID(),
      styleId: style.id,
      stage: sorted[0]?.stage ?? 'proto',
      status: 'requested',
      requestedOn: new Date().toLocaleDateString('en-CA'),
      receivedOn: '',
      size: style.baseSize,
      colorwayId: null,
      supplierId: sorted[0]?.supplierId ?? null,
      comments: '',
      corrections: [],
      photos: [],
    }).catch(() => setFailed(true));

  return (
    <div className="space-y-4">
      <p className="max-w-3xl text-sm text-stone-600">
        {t('tracking.intro')}
        <Term id="protoSample" />
      </p>
      {failed && <Notice tone="error">{t('common.saveError')}</Notice>}
      <Button onClick={() => void add()}>{t('tracking.new')}</Button>
      {sorted.length === 0 && <p className="text-sm text-stone-500">{t('tracking.empty')}</p>}
      <ul className="space-y-4">
        {sorted.map((sample) => (
          <SampleCard key={sample.id} sample={sample} style={style} colorways={colorways.data ?? []} suppliers={suppliers.data ?? []} onError={() => setFailed(true)} />
        ))}
      </ul>
    </div>
  );
}
