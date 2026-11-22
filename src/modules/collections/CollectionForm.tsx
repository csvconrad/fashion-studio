import { useState, type FormEvent } from 'react';
import { COLLECTION_STATUSES, SEASONS } from '../../../shared/schema.ts';
import { saveRecord, type Entity } from '../../core/data/index.ts';
import { useT } from '../../core/i18n/index.ts';
import { Button, Field, Modal, Notice, inputClass } from '../../ui/index.tsx';

export function CollectionForm({
  brandId,
  collection,
  onDone,
  onClose,
}: {
  brandId: string;
  collection?: Entity<'collection'>;
  onDone: (saved: Entity<'collection'>) => void;
  onClose: () => void;
}) {
  const t = useT();
  const [name, setName] = useState(collection?.name ?? '');
  const [season, setSeason] = useState(collection?.season ?? 'FW');
  const [year, setYear] = useState(String(collection?.year ?? new Date().getFullYear()));
  const [status, setStatus] = useState(collection?.status ?? 'draft');
  const [state, setState] = useState<'idle' | 'saving' | 'error'>('idle');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setState('saving');
    try {
      onDone(
        await saveRecord('collection', {
          id: collection?.id ?? crypto.randomUUID(),
          brandId,
          name,
          season,
          year: Number(year),
          status,
        }),
      );
    } catch {
      setState('error');
    }
  }

  return (
    <Modal title={collection ? t('collection.edit') : t('collections.new')} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label={t('collection.name')}>
          <input
            className={inputClass}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('collection.namePlaceholder')}
            required
            maxLength={120}
            autoFocus
          />
        </Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label={t('collection.season')}>
            <select className={inputClass} value={season} onChange={(e) => setSeason(e.target.value as typeof season)}>
              {SEASONS.map((value) => (
                <option key={value} value={value}>
                  {t(`season.${value}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('collection.year')}>
            <input
              className={inputClass}
              type="number"
              min={2000}
              max={2100}
              step={1}
              value={year}
              onChange={(e) => setYear(e.target.value)}
              required
            />
          </Field>
        </div>
        {collection && (
          <Field label={t('collection.status')}>
            <select className={inputClass} value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
              {COLLECTION_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {t(`collectionStatus.${value}`)}
                </option>
              ))}
            </select>
          </Field>
        )}
        {state === 'error' && <Notice tone="error">{t('common.saveError')}</Notice>}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" disabled={state === 'saving'}>
            {collection ? t('common.save') : t('common.create')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
