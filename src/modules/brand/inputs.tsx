import type { InputHTMLAttributes } from 'react';
import { useLocale } from '../../core/i18n/index.ts';
import { formatAmount, formatLength, formatNumber, parseAmount, parseLength, parseNumber } from '../../core/units.ts';
import { inputClass } from '../../ui/index.tsx';
import { useBrand } from './context.ts';

type Extra = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'defaultValue' | 'onBlur'>;

/**
 * A text field that holds a formatted value and reports a parsed one when the
 * user leaves it. Text that does not parse is discarded and the field shows the
 * last valid value again.
 */
function CommitInput<T>({
  shown,
  parse,
  value,
  onChange,
  className = '',
  ...rest
}: { shown: string; parse: (text: string) => T | null; value: T; onChange: (value: T) => void } & Extra) {
  return (
    <input
      key={shown}
      inputMode="decimal"
      {...rest}
      className={`${inputClass} ${className}`}
      defaultValue={shown}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      onBlur={(e) => {
        const parsed = parse(e.target.value);
        if (parsed !== null && parsed !== value) onChange(parsed);
        else e.target.value = shown;
      }}
    />
  );
}

/** A length in the brand's unit. Empty means 0 unless `signed`, where the sign is kept ("-2,5"). */
export function LengthInput({
  value,
  onChange,
  signed = false,
  blank = false,
  ...rest
}: { value: number; onChange: (value: number) => void; signed?: boolean; /** Show nothing instead of the value. */ blank?: boolean } & Extra) {
  const brand = useBrand();
  const locale = useLocale();
  const shown = blank || (!signed && value === 0) ? '' : formatLength(value, brand.unitSystem, locale);
  return (
    <CommitInput
      {...rest}
      shown={shown}
      value={blank ? Number.NaN : value}
      onChange={onChange}
      placeholder={rest.placeholder ?? formatLength(0, brand.unitSystem, locale)}
      parse={(text) => {
        const body = text.replace(/\s*(cm|po|in)\s*$/i, '').trim();
        if (body === '') return blank || signed ? null : 0;
        const parsed = parseLength(body, brand.unitSystem);
        return parsed === null || (!signed && parsed < 0) ? null : parsed;
      }}
    />
  );
}

/** A non-negative number; `scale` converts between what is shown and what is stored (100 for a percentage). */
export function NumberInput({ value, onChange, scale = 1, ...rest }: { value: number; onChange: (value: number) => void; scale?: number } & Extra) {
  const locale = useLocale();
  return (
    <CommitInput
      {...rest}
      shown={formatNumber(Math.round(value * scale * 1e6) / 1e6, locale)}
      value={value}
      onChange={onChange}
      parse={(text) => {
        const parsed = text.trim() === '' ? 0 : parseNumber(text);
        return parsed === null ? null : parsed / scale;
      }}
    />
  );
}

/** An amount of money in hundredths, shown without its currency. */
export function AmountInput({
  value,
  onChange,
  emptyWhenZero = false,
  ...rest
}: { value: number; onChange: (value: number) => void; /** Show an empty field, and its placeholder, for zero. */ emptyWhenZero?: boolean } & Extra) {
  const locale = useLocale();
  return (
    <CommitInput
      {...rest}
      shown={emptyWhenZero && value === 0 ? '' : formatAmount(value, locale)}
      value={value}
      onChange={onChange}
      parse={(text) => (text.trim() === '' ? 0 : parseAmount(text))}
    />
  );
}
