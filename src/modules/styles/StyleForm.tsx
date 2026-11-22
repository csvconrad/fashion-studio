import { useState, type FormEvent } from 'react';
import type { Entity } from '../../core/data/index.ts';
import { garmentPacks } from '../../core/garments/index.ts';
import { useT } from '../../core/i18n/index.ts';
import { suggestStyleCode } from '../../core/styles.ts';
import { Button, Modal, Notice } from '../../ui/index.tsx';
import { StyleFields } from './StyleFields.tsx';
import { saveStyle, type StyleValues } from './values.ts';

/** Dialog that creates a style in a collection. */
export function StyleForm({
  collection,
  existingCodes,
  onDone,
  onClose,
}: {
  collection: Entity<'collection'>;
  existingCodes: string[];
  onDone: (saved: Entity<'style'>) => void;
  onClose: () => void;
}) {
  const t = useT();
  const [values, setValues] = useState<StyleValues>(() => {
    const pack = garmentPacks[0];
    return {
      name: '',
      code: suggestStyleCode(collection.season, collection.year, existingCodes),
      garmentType: pack.id,
      sizesText: pack.sizes.join(', '),
      baseSize: pack.baseSize,
      status: 'idea',
      description: '',
      qualityNotes: '',
    };
  });
  const [state, setState] = useState<'idle' | 'saving' | 'error'>('idle');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setState('saving');
    try {
      const saved = await saveStyle(crypto.randomUUID(), collection.id, values);
      if (saved) onDone(saved);
      else setState('idle');
    } catch {
      setState('error');
    }
  }

  return (
    <Modal title={t('styles.new')} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <StyleFields values={values} onChange={setValues} full={false} />
        {state === 'error' && <Notice tone="error">{t('common.saveError')}</Notice>}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" disabled={state === 'saving'}>
            {t('common.create')}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
