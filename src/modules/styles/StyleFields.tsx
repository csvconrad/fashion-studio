import { STYLE_STATUSES } from '../../../shared/schema.ts';
import { findPack, garmentPacks, type GarmentPack } from '../../core/garments/index.ts';
import { useLocale, useT } from '../../core/i18n/index.ts';
import { parseSizes } from '../../core/styles.ts';
import { Field, inputClass } from '../../ui/index.tsx';
import { effectiveBaseSize, type StyleValues } from './values.ts';

const FAMILIES: GarmentPack['family'][] = ['knit', 'woven', 'outerwear'];

export function StyleFields({
  values,
  onChange,
  full,
}: {
  values: StyleValues;
  onChange: (values: StyleValues) => void;
  /** Also shows progress, description and quality notes. */
  full: boolean;
}) {
  const t = useT();
  const locale = useLocale();
  const set = (patch: Partial<StyleValues>) => onChange({ ...values, ...patch });
  const sizes = parseSizes(values.sizesText);
  const knownType = findPack(values.garmentType) !== undefined;

  function changeGarmentType(garmentType: string) {
    const pack = findPack(garmentType);
    // On creation the size range follows the garment type; an existing style keeps its own.
    set(full || !pack ? { garmentType } : { garmentType, sizesText: pack.sizes.join(', '), baseSize: pack.baseSize });
  }

  return (
    <>
      <Field label={t('style.name')}>
        <input
          className={inputClass}
          value={values.name}
          onChange={(e) => set({ name: e.target.value })}
          placeholder={t('style.namePlaceholder')}
          required
          maxLength={120}
          autoFocus={!full}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('style.garmentType')}>
          <select className={inputClass} value={values.garmentType} onChange={(e) => changeGarmentType(e.target.value)}>
            {!knownType && <option value={values.garmentType}>{values.garmentType}</option>}
            {FAMILIES.map((family) => (
              <optgroup key={family} label={t(`family.${family}`)}>
                {garmentPacks
                  .filter((pack) => pack.family === family)
                  .map((pack) => (
                    <option key={pack.id} value={pack.id}>
                      {pack.labels[locale]}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </Field>
        <Field label={t('style.code')} help={t('style.codeHelp')}>
          <input
            className={inputClass}
            value={values.code}
            onChange={(e) => set({ code: e.target.value })}
            required
            maxLength={40}
          />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label={t('style.sizeRange')}
          help={t('style.sizeRangeHelp')}
          error={sizes ? undefined : t('style.sizeRangeError')}
        >
          <input
            className={inputClass}
            value={values.sizesText}
            onChange={(e) => set({ sizesText: e.target.value })}
            aria-invalid={!sizes}
          />
        </Field>
        <Field label={t('style.baseSize')} term="baseSize">
          <select
            className={inputClass}
            value={effectiveBaseSize(values) ?? ''}
            onChange={(e) => set({ baseSize: e.target.value })}
            disabled={!sizes}
          >
            {(sizes ?? []).map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {full && (
        <>
          <Field label={t('style.status')}>
            <select
              className={`${inputClass} sm:w-72`}
              value={values.status}
              onChange={(e) => set({ status: e.target.value as StyleValues['status'] })}
            >
              {STYLE_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {t(`styleStatus.${status}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('style.description')}>
            <textarea
              className={inputClass}
              rows={4}
              value={values.description}
              onChange={(e) => set({ description: e.target.value })}
              placeholder={t('style.descriptionPlaceholder')}
              maxLength={4000}
            />
          </Field>
          <Field label={t('style.qualityNotes')}>
            <textarea
              className={inputClass}
              rows={3}
              value={values.qualityNotes}
              onChange={(e) => set({ qualityNotes: e.target.value })}
              placeholder={t('style.qualityNotesPlaceholder')}
              maxLength={4000}
            />
          </Field>
        </>
      )}
    </>
  );
}
