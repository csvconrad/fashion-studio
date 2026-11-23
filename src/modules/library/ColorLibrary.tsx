import { useState, type FormEvent } from 'react';
import { deleteRecord, patchRecord, saveRecord, type Entity } from '../../core/data/index.ts';
import { useT } from '../../core/i18n/index.ts';
import { Button, Notice, inputClass } from '../../ui/index.tsx';
import { useBrand } from '../brand/context.ts';

type Color = Entity<'color'>;

/** The brand's colours: add, rename, recolour, reference and delete. Used in the library and beside colorways. */
export function ColorLibrary({ colors }: { colors: Color[] }) {
  const t = useT();
  const brand = useBrand();
  const [name, setName] = useState('');
  const [hex, setHex] = useState('#1d4ed8');
  const [reference, setReference] = useState('');
  const [failed, setFailed] = useState(false);

  async function add(event: FormEvent) {
    event.preventDefault();
    try {
      await saveRecord('color', { id: crypto.randomUUID(), brandId: brand.id, name, hex, reference });
      setName('');
      setReference('');
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }

  return (
    <section className="rounded-xl border border-stone-200 bg-white p-4">
      <h3 className="font-medium">{t('colorways.library')}</h3>
      <p className="mb-3 text-xs text-stone-500">{t('colorways.libraryHelp')}</p>
      <ul className="mb-4 space-y-1.5">
        {colors.map((color) => (
          <li key={color.id} className="flex items-center gap-2 text-sm">
            <input
              type="color"
              value={color.hex}
              aria-label={t('colorways.colorValueOf', { name: color.name })}
              onChange={(e) => patchRecord('color', color.id, { hex: e.target.value }).catch(() => setFailed(true))}
              className="h-7 w-8 shrink-0 rounded border border-stone-300"
            />
            <input
              key={color.name}
              defaultValue={color.name}
              aria-label={t('colorways.colorNameOf', { name: color.name })}
              maxLength={120}
              onBlur={(e) => {
                const name = e.target.value.trim();
                if (name && name !== color.name) patchRecord('color', color.id, { name }).catch(() => setFailed(true));
                else e.target.value = color.name;
              }}
              className="min-w-0 flex-1 rounded border border-transparent px-1.5 py-0.5 hover:border-stone-200 focus:border-stone-900 focus:outline-none"
            />
            <input
              key={`ref-${color.reference}`}
              defaultValue={color.reference}
              placeholder={color.hex.toUpperCase()}
              aria-label={t('colorways.colorReferenceOf', { name: color.name })}
              maxLength={60}
              onBlur={(e) => e.target.value !== color.reference && patchRecord('color', color.id, { reference: e.target.value }).catch(() => setFailed(true))}
              className="w-32 rounded border border-transparent px-1.5 py-0.5 text-xs text-stone-500 hover:border-stone-200 focus:border-stone-900 focus:outline-none"
            />
            <button
              type="button"
              aria-label={t('colorways.deleteColor', { name: color.name })}
              onClick={() => deleteRecord('color', color.id).catch(() => setFailed(true))}
              className="rounded px-1.5 text-stone-400 hover:bg-stone-100 hover:text-red-700"
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="grid grid-cols-[auto_1fr] items-end gap-2">
        <input type="color" value={hex} onChange={(e) => setHex(e.target.value)} aria-label={t('colorways.colorValue')} className="h-9 w-11 rounded border border-stone-300" />
        <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('colorways.colorName')} aria-label={t('colorways.colorName')} required maxLength={120} />
        <input className={`${inputClass} col-span-2`} value={reference} onChange={(e) => setReference(e.target.value)} placeholder={t('colorways.colorReference')} aria-label={t('colorways.colorReference')} maxLength={60} />
        <Button type="submit" variant="secondary" className="col-span-2">
          {t('colorways.addColor')}
        </Button>
      </form>
      {failed && <Notice tone="error">{t('common.saveError')}</Notice>}
    </section>
  );
}
