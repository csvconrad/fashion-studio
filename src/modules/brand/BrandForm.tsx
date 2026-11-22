import { useState, type FormEvent } from 'react';
import { CURRENCIES, LOCALES, UNIT_SYSTEMS } from '../../../shared/schema.ts';
import { saveRecord, type Entity } from '../../core/data/index.ts';
import { useLocaleStore, useT } from '../../core/i18n/index.ts';
import { formatLength, formatMoney, formatPercent } from '../../core/units.ts';
import { Button, Field, Notice, inputClass } from '../../ui/index.tsx';

const QUEBEC_TAX_PERCENT = '14,975';

function parsePercent(text: string): number | null {
  const value = Number(text.trim().replace(',', '.'));
  return text.trim() !== '' && Number.isFinite(value) && value >= 0 && value <= 100 ? value / 100 : null;
}

export function BrandForm({ brand, submitLabel }: { brand?: Entity<'brand'>; submitLabel: string }) {
  const t = useT();
  const setLocale = useLocaleStore((s) => s.setLocale);
  const [name, setName] = useState(brand?.name ?? '');
  const [currency, setCurrency] = useState(brand?.currency ?? 'CAD');
  const [unitSystem, setUnitSystem] = useState(brand?.unitSystem ?? 'metric');
  const [locale, setLocaleValue] = useState(brand?.locale ?? useLocaleStore.getState().locale);
  const [taxPercent, setTaxPercent] = useState(
    brand ? String(Math.round(brand.taxRate * 1e7) / 1e5).replace('.', ',') : QUEBEC_TAX_PERCENT,
  );
  const [contact, setContact] = useState(brand?.contact ?? '');
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  const taxRate = parsePercent(taxPercent);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (taxRate === null) return;
    setState('saving');
    try {
      await saveRecord('brand', {
        id: brand?.id ?? crypto.randomUUID(),
        name,
        currency,
        unitSystem,
        locale,
        taxRate,
        contact,
      });
      setLocale(locale);
      setState('saved');
    } catch {
      setState('error');
    }
  }

  return (
    <form onSubmit={submit} onChange={() => setState('idle')} className="space-y-4">
      <Field label={t('brand.name')}>
        <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t('brand.currency')}>
          <select className={inputClass} value={currency} onChange={(e) => setCurrency(e.target.value as typeof currency)}>
            {CURRENCIES.map((code) => (
              <option key={code} value={code}>
                {t(`currency.${code}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('brand.unitSystem')}>
          <select className={inputClass} value={unitSystem} onChange={(e) => setUnitSystem(e.target.value as typeof unitSystem)}>
            {UNIT_SYSTEMS.map((system) => (
              <option key={system} value={system}>
                {t(`unit.${system}`)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('brand.locale')}>
          <select className={inputClass} value={locale} onChange={(e) => setLocaleValue(e.target.value as typeof locale)}>
            {LOCALES.map((code) => (
              <option key={code} value={code}>
                {t(`locale.${code}`)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label={t('brand.taxRate')} help={t('brand.taxRateHelp')}>
        <input
          className={`${inputClass} sm:w-40`}
          inputMode="decimal"
          value={taxPercent}
          onChange={(e) => setTaxPercent(e.target.value)}
          aria-invalid={taxRate === null}
        />
      </Field>
      <Field label={t('brand.contact')} help={t('brand.contactHelp')}>
        <textarea className={inputClass} rows={3} value={contact} onChange={(e) => setContact(e.target.value)} maxLength={500} />
      </Field>

      <dl className="grid gap-3 rounded-lg bg-stone-100 p-4 text-sm sm:grid-cols-3">
        <div className="sm:col-span-3 text-xs uppercase tracking-wider text-stone-500">{t('settings.preview')}</div>
        <div>
          <dt className="text-stone-500">{t('settings.previewPrice')}</dt>
          <dd className="font-medium">{formatMoney({ amount: 123450, currency }, locale)}</dd>
        </div>
        <div>
          <dt className="text-stone-500">{t('settings.previewLength')}</dt>
          <dd className="font-medium">{formatLength(6100, unitSystem, locale)}</dd>
        </div>
        <div>
          <dt className="text-stone-500">{t('settings.previewTax')}</dt>
          <dd className="font-medium">{taxRate === null ? '—' : formatPercent(taxRate, locale)}</dd>
        </div>
      </dl>

      {state === 'error' && <Notice tone="error">{t('common.saveError')}</Notice>}
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={state === 'saving' || taxRate === null}>
          {submitLabel}
        </Button>
        {state === 'saved' && (
          <span role="status" className="text-sm text-stone-600">
            {t('common.saved')}
          </span>
        )}
      </div>
    </form>
  );
}
