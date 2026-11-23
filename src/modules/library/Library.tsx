import { useState, type FormEvent } from 'react';
import { CURRENCIES, MATERIAL_KINDS, MATERIAL_UNITS, type MaterialKind } from '../../../shared/schema.ts';
import { deleteRecord, saveRecord, uploadFile, useRecords, type Entity } from '../../core/data/index.ts';
import { prepareImage } from '../../core/images.ts';
import { useLocale, useT } from '../../core/i18n/index.ts';
import { formatLength, formatMoney, formatNumber } from '../../core/units.ts';
import { Button, EmptyState, Field, Modal, Notice, PageHeader, QueryState, inputClass } from '../../ui/index.tsx';
import { useBrand } from '../brand/context.ts';
import { AmountInput, LengthInput, NumberInput } from '../brand/inputs.tsx';
import { ColorLibrary } from './ColorLibrary.tsx';

type Material = Entity<'material'>;
type Supplier = Entity<'supplier'>;

function SupplierForm({ supplier, onClose }: { supplier?: Supplier; onClose: () => void }) {
  const t = useT();
  const brand = useBrand();
  const [draft, setDraft] = useState({
    name: supplier?.name ?? '',
    country: supplier?.country ?? '',
    contact: supplier?.contact ?? '',
    currency: supplier?.currency ?? brand.currency,
    leadTimeDays: supplier?.leadTimeDays ?? 0,
    notes: supplier?.notes ?? '',
  });
  const [failed, setFailed] = useState(false);
  const set = (patch: Partial<typeof draft>) => setDraft({ ...draft, ...patch });

  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      await saveRecord('supplier', { id: supplier?.id ?? crypto.randomUUID(), brandId: brand.id, ...draft });
      onClose();
    } catch {
      setFailed(true);
    }
  }

  async function remove() {
    if (!supplier || !window.confirm(t('library.deleteSupplierConfirm', { name: supplier.name }))) return;
    deleteRecord('supplier', supplier.id, onClose).catch(() => setFailed(true));
  }

  return (
    <Modal title={supplier ? supplier.name : t('library.newSupplier')} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label={t('supplier.name')}>
          <input className={inputClass} value={draft.name} onChange={(e) => set({ name: e.target.value })} required maxLength={120} autoFocus />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={t('supplier.country')}>
            <input className={inputClass} value={draft.country} onChange={(e) => set({ country: e.target.value })} maxLength={80} />
          </Field>
          <Field label={t('supplier.currency')}>
            <select className={inputClass} value={draft.currency} onChange={(e) => set({ currency: e.target.value as Supplier['currency'] })}>
              {CURRENCIES.map((code) => (
                <option key={code}>{code}</option>
              ))}
            </select>
          </Field>
          <Field label={t('supplier.leadTime')} term="leadTime">
            <NumberInput value={draft.leadTimeDays} onChange={(days) => set({ leadTimeDays: Math.min(999, Math.round(days)) })} />
          </Field>
        </div>
        <Field label={t('supplier.contact')}>
          <textarea className={inputClass} rows={2} value={draft.contact} onChange={(e) => set({ contact: e.target.value })} maxLength={500} />
        </Field>
        <Field label={t('library.notes')}>
          <textarea className={inputClass} rows={2} value={draft.notes} onChange={(e) => set({ notes: e.target.value })} maxLength={2000} />
        </Field>
        {failed && <Notice tone="error">{t('common.saveError')}</Notice>}
        <div className="flex gap-2 pt-2">
          {supplier && (
            <Button variant="danger" onClick={remove}>
              {t('common.delete')}
            </Button>
          )}
          <Button variant="secondary" onClick={onClose} className="ml-auto">
            {t('common.cancel')}
          </Button>
          <Button type="submit">{supplier ? t('common.save') : t('common.create')}</Button>
        </div>
      </form>
    </Modal>
  );
}

function MaterialForm({
  material,
  suppliers,
  usedBy,
  onClose,
}: {
  material?: Material;
  suppliers: Supplier[];
  /** Number of bill of materials lines that use this material. */
  usedBy: number;
  onClose: () => void;
}) {
  const t = useT();
  const brand = useBrand();
  const [draft, setDraft] = useState<Omit<Material, 'id' | 'brandId' | 'createdAt' | 'updatedAt'>>({
    kind: material?.kind ?? 'fabric',
    name: material?.name ?? '',
    reference: material?.reference ?? '',
    composition: material?.composition ?? '',
    weightGsm: material?.weightGsm ?? 0,
    width: material?.width ?? 0,
    unit: material?.unit ?? 'm',
    price: material?.price ?? { amount: 0, currency: brand.currency },
    moq: material?.moq ?? 0,
    supplierId: material?.supplierId ?? null,
    photoUrl: material?.photoUrl ?? '',
    notes: material?.notes ?? '',
  });
  const [failed, setFailed] = useState(false);
  const set = (patch: Partial<typeof draft>) => setDraft({ ...draft, ...patch });
  const isFabric = draft.kind === 'fabric';

  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      await saveRecord('material', { id: material?.id ?? crypto.randomUUID(), brandId: brand.id, ...draft });
      onClose();
    } catch {
      setFailed(true);
    }
  }

  async function remove() {
    if (!material) return;
    const message = usedBy > 0 ? t('library.deleteMaterialUsed', { name: material.name, count: usedBy }) : t('library.deleteMaterialConfirm', { name: material.name });
    if (window.confirm(message)) deleteRecord('material', material.id, onClose).catch(() => setFailed(true));
  }

  async function setPhoto(file: File | undefined) {
    if (!file) return;
    try {
      set({ photoUrl: await uploadFile((await prepareImage(file)).blob) });
    } catch {
      setFailed(true);
    }
  }

  return (
    <Modal title={material ? material.name : t('library.newMaterial')} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
          <Field label={t('material.kind')}>
            <select
              className={inputClass}
              value={draft.kind}
              onChange={(e) => {
                const kind = e.target.value as MaterialKind;
                // A new material takes the usual unit of its kind.
                set(material ? { kind } : { kind, unit: kind === 'fabric' ? 'm' : 'piece' });
              }}
            >
              {MATERIAL_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`materialKind.${kind}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('material.name')}>
            <input className={inputClass} value={draft.name} onChange={(e) => set({ name: e.target.value })} required maxLength={120} autoFocus />
          </Field>
        </div>
        <Field label={t('material.composition')} term="fiberContent">
          <input className={inputClass} value={draft.composition} onChange={(e) => set({ composition: e.target.value })} maxLength={200} placeholder={t('material.compositionPlaceholder')} />
        </Field>
        {isFabric && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('material.weight')} term="fabricWeight">
              <NumberInput value={draft.weightGsm} onChange={(weightGsm) => set({ weightGsm: Math.min(2000, weightGsm) })} />
            </Field>
            <Field label={t('material.width')} term="fabricWidth">
              <LengthInput value={draft.width} onChange={(width) => set({ width })} />
            </Field>
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-4">
          <Field label={t('material.price')}>
            <AmountInput value={draft.price.amount} onChange={(amount) => set({ price: { ...draft.price, amount } })} />
          </Field>
          <Field label={t('material.currency')}>
            <select className={inputClass} value={draft.price.currency} onChange={(e) => set({ price: { ...draft.price, currency: e.target.value as Material['price']['currency'] } })}>
              {CURRENCIES.map((code) => (
                <option key={code}>{code}</option>
              ))}
            </select>
          </Field>
          <Field label={t('material.unit')}>
            <select className={inputClass} value={draft.unit} onChange={(e) => set({ unit: e.target.value as Material['unit'] })}>
              {MATERIAL_UNITS.map((unit) => (
                <option key={unit} value={unit}>
                  {t(`unitName.${unit}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('material.moq')} term="moq">
            <NumberInput value={draft.moq} onChange={(moq) => set({ moq })} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('material.supplier')}>
            <select
              className={inputClass}
              value={draft.supplierId ?? ''}
              onChange={(e) => {
                const supplier = suppliers.find((candidate) => candidate.id === e.target.value);
                // A material priced at zero takes the currency of its supplier.
                set({ supplierId: supplier?.id ?? null, ...(supplier && draft.price.amount === 0 ? { price: { amount: 0, currency: supplier.currency } } : {}) });
              }}
            >
              <option value="">{t('material.noSupplier')}</option>
              {suppliers.map((supplier) => (
                <option key={supplier.id} value={supplier.id}>
                  {supplier.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('material.reference')} help={t('material.referenceHelp')}>
            <input className={inputClass} value={draft.reference} onChange={(e) => set({ reference: e.target.value })} maxLength={80} />
          </Field>
        </div>
        <div className="flex items-center gap-4">
          {draft.photoUrl && <img src={draft.photoUrl} alt="" className="h-16 w-16 rounded-md border border-stone-200 object-cover" />}
          <div className="min-w-0 flex-1">
            <Field label={t('material.photo')}>
              <input type="file" accept="image/*" onChange={(e) => void setPhoto(e.target.files?.[0])} className="block w-full text-sm" />
            </Field>
          </div>
        </div>
        <Field label={t('library.notes')}>
          <textarea className={inputClass} rows={2} value={draft.notes} onChange={(e) => set({ notes: e.target.value })} maxLength={2000} />
        </Field>
        {failed && <Notice tone="error">{t('common.saveError')}</Notice>}
        <div className="flex gap-2 pt-2">
          {material && (
            <Button variant="danger" onClick={remove}>
              {t('common.delete')}
            </Button>
          )}
          <Button variant="secondary" onClick={onClose} className="ml-auto">
            {t('common.cancel')}
          </Button>
          <Button type="submit">{material ? t('common.save') : t('common.create')}</Button>
        </div>
      </form>
    </Modal>
  );
}

export function Library() {
  const t = useT();
  const locale = useLocale();
  const brand = useBrand();
  const byBrand = { key: 'brandId', value: brand.id };
  const materials = useRecords('material', byBrand);
  const suppliers = useRecords('supplier', byBrand);
  const lines = useRecords('bomItem');
  const [tab, setTab] = useState<'materials' | 'suppliers' | 'colors'>('materials');
  const colors = useRecords('color', byBrand);
  const [kind, setKind] = useState<MaterialKind | 'all'>('all');
  // undefined: closed; null: creating; otherwise the id being edited.
  const [editing, setEditing] = useState<string | null | undefined>(undefined);

  const supplierName = (id: string | null) => suppliers.data?.find((supplier) => supplier.id === id)?.name;
  const shownMaterials = (materials.data ?? []).filter((material) => kind === 'all' || material.kind === kind).sort((a, b) => a.name.localeCompare(b.name, locale));
  const editedMaterial = materials.data?.find((material) => material.id === editing);
  const editedSupplier = suppliers.data?.find((supplier) => supplier.id === editing);
  const newButton = tab !== 'colors' && <Button onClick={() => setEditing(null)}>{t(tab === 'materials' ? 'library.newMaterial' : 'library.newSupplier')}</Button>;
  const tabClass = (active: boolean) =>
    `-mb-px border-b-2 px-3 py-2.5 ${active ? 'border-stone-900 font-medium text-stone-900' : 'border-transparent text-stone-500 hover:text-stone-900'}`;

  return (
    <>
      <PageHeader title={t('nav.library')} eyebrow={brand.name} actions={newButton} />
      <div role="tablist" className="mb-6 flex gap-1 border-b border-stone-200 text-sm">
        {(['materials', 'suppliers', 'colors'] as const).map((id) => (
          <button key={id} role="tab" type="button" aria-selected={tab === id} onClick={() => { setTab(id); setEditing(undefined); }} className={tabClass(tab === id)}>
            {t(`library.${id}`)}
          </button>
        ))}
      </div>

      {tab === 'materials' && (
        <>
          <QueryState loading={materials.loading} failed={materials.failed} />
          {materials.data?.length === 0 && <EmptyState title={t('library.noMaterialsTitle')} text={t('library.noMaterialsText')} action={newButton} />}
          {(materials.data?.length ?? 0) > 0 && (
            <div className="mb-4 flex flex-wrap gap-1.5 text-sm">
              {(['all', ...MATERIAL_KINDS] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={kind === id}
                  onClick={() => setKind(id)}
                  className={`rounded-full border px-3 py-1 ${kind === id ? 'border-stone-900 bg-stone-900 text-white' : 'border-stone-300 bg-white hover:bg-stone-100'}`}
                >
                  {id === 'all' ? t('library.allKinds') : t(`materialKind.${id}`)}
                </button>
              ))}
            </div>
          )}
          <ul className="grid gap-3 lg:grid-cols-2">
            {shownMaterials.map((material) => (
              <li key={material.id}>
                <button type="button" onClick={() => setEditing(material.id)} className="flex w-full items-center gap-4 rounded-xl border border-stone-200 bg-white p-3 text-left hover:shadow-md">
                  {material.photoUrl ? (
                    <img src={material.photoUrl} alt="" className="h-16 w-16 shrink-0 rounded-md object-cover" />
                  ) : (
                    <div className="h-16 w-16 shrink-0 rounded-md bg-stone-100" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-xs uppercase tracking-wider text-stone-500">{t(`materialKind.${material.kind}`)}</div>
                    <div className="truncate font-medium">{material.name}</div>
                    <div className="truncate text-xs text-stone-600">
                      {[
                        material.composition,
                        material.weightGsm > 0 && `${formatNumber(material.weightGsm, locale)} g/m²`,
                        material.width > 0 && formatLength(material.width, brand.unitSystem, locale),
                        supplierName(material.supplierId),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </div>
                  <div className="shrink-0 text-right text-sm">
                    <div className="font-medium">{formatMoney(material.price, locale)}</div>
                    <div className="text-xs text-stone-500">{t('library.perUnit', { unit: t(`unitShort.${material.unit}`) })}</div>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {tab === 'suppliers' && (
        <>
          <QueryState loading={suppliers.loading} failed={suppliers.failed} />
          {suppliers.data?.length === 0 && <EmptyState title={t('library.noSuppliersTitle')} text={t('library.noSuppliersText')} action={newButton} />}
          <ul className="grid gap-3 lg:grid-cols-2">
            {[...(suppliers.data ?? [])].sort((a, b) => a.name.localeCompare(b.name, locale)).map((supplier) => (
              <li key={supplier.id}>
                <button type="button" onClick={() => setEditing(supplier.id)} className="w-full rounded-xl border border-stone-200 bg-white p-4 text-left hover:shadow-md">
                  <div className="font-medium">{supplier.name}</div>
                  <div className="text-xs text-stone-600">
                    {[supplier.country, supplier.currency, supplier.leadTimeDays > 0 && t('library.leadTimeDays', { days: supplier.leadTimeDays })].filter(Boolean).join(' · ')}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {tab === 'colors' && (
        <div className="max-w-xl">
          <QueryState loading={colors.loading} failed={colors.failed} />
          {colors.data && <ColorLibrary colors={colors.data} />}
        </div>
      )}

      {editing !== undefined && tab === 'materials' && (editing === null || editedMaterial) && (
        <MaterialForm
          key={editing ?? 'new'}
          material={editedMaterial}
          suppliers={suppliers.data ?? []}
          usedBy={(lines.data ?? []).filter((line) => line.materialId === editing).length}
          onClose={() => setEditing(undefined)}
        />
      )}
      {editing !== undefined && tab === 'suppliers' && (editing === null || editedSupplier) && (
        <SupplierForm key={editing ?? 'new'} supplier={editedSupplier} onClose={() => setEditing(undefined)} />
      )}
    </>
  );
}
