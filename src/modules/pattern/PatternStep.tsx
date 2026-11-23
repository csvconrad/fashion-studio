import { useEffect, useRef, useState } from 'react';
import { svgDataUri } from '../../core/colorway.ts';
import {
  deleteRecord,
  draftPattern,
  fetchPatternDesign,
  saveRecord,
  useRecords,
  DataError,
  type DraftedPattern,
  type Entity,
  type PatternDesign,
} from '../../core/data/index.ts';
import { isMessageKey, useLocale, useT } from '../../core/i18n/index.ts';
import { ANGLE_MEASUREMENTS, fromStandardSize, printDocument, tiledPrintDocument, tileLayout, type PaperSize } from '../../core/pattern.ts';
import { formatLength } from '../../core/units.ts';
import { Button, Field, Notice, QueryState, Term, inputClass } from '../../ui/index.tsx';
import { useBrand } from '../brand/context.ts';
import { LengthInput, NumberInput } from '../brand/inputs.tsx';

type BodySet = Entity<'bodyMeasurement'>;

function MeasurementEditor({ set, design, onClose }: { set: BodySet | null; design: PatternDesign; onClose: (savedId?: string) => void }) {
  const t = useT();
  const brand = useBrand();
  const [name, setName] = useState(set?.name ?? '');
  const [values, setValues] = useState<Record<string, number>>(set?.values ?? {});
  const [failed, setFailed] = useState(false);
  const label = (key: string) => (isMessageKey(`body.${key}`) ? t(`body.${key}` as 'body.chest') : key);

  async function save() {
    try {
      const saved = await saveRecord('bodyMeasurement', { id: set?.id ?? crypto.randomUUID(), brandId: brand.id, name, values });
      onClose(saved.id);
    } catch {
      setFailed(true);
    }
  }

  const field = (key: string, required: boolean) => (
    <label key={key} className="block text-xs text-stone-600">
      {label(key)}
      {required && <span className="text-red-700"> *</span>}
      {ANGLE_MEASUREMENTS.includes(key) ? (
        <NumberInput className="mt-1" aria-label={label(key)} value={values[key] ?? 0} onChange={(value) => setValues({ ...values, [key]: value })} />
      ) : (
        <LengthInput className="mt-1" aria-label={label(key)} value={values[key] ?? 0} onChange={(value) => setValues({ ...values, [key]: value })} />
      )}
    </label>
  );

  return (
    <section className="space-y-4 rounded-xl border border-stone-300 bg-white p-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('pattern.setName')}>
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder={t('pattern.setNamePlaceholder')} />
        </Field>
        <Field label={t('pattern.prefill')} help={t('pattern.prefillHelp')}>
          <select
            className={inputClass}
            value=""
            onChange={(e) => {
              const size = design.standardSizes.find((candidate) => candidate.name === e.target.value);
              if (size) setValues({ ...values, ...fromStandardSize(size.values) });
            }}
          >
            <option value="">—</option>
            {design.standardSizes.map((size) => (
              <option key={size.name} value={size.name}>
                {size.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {design.measurements.map((key) => field(key, true))}
        {design.optionalMeasurements.map((key) => field(key, false))}
      </div>
      <p className="text-xs text-stone-500">{t('pattern.measureHelp')}</p>
      {failed && <Notice tone="error">{t('common.saveError')}</Notice>}
      <div className="flex gap-2">
        {set && (
          <Button
            variant="danger"
            onClick={() => window.confirm(t('pattern.deleteSetConfirm', { name: set.name })) && deleteRecord('bodyMeasurement', set.id, () => onClose()).catch(() => setFailed(true))}
          >
            {t('common.delete')}
          </Button>
        )}
        <Button variant="secondary" className="ml-auto" onClick={() => onClose()}>
          {t('common.cancel')}
        </Button>
        <Button onClick={() => void save()} disabled={!name.trim()}>
          {t('common.save')}
        </Button>
      </div>
    </section>
  );
}

export function PatternStep({ style }: { style: Entity<'style'> }) {
  const t = useT();
  const locale = useLocale();
  const brand = useBrand();
  const sets = useRecords('bodyMeasurement', { key: 'brandId', value: brand.id });
  // undefined: loading; null: this garment type has no pattern.
  const [design, setDesign] = useState<PatternDesign | null>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [setId, setSetId] = useState('');
  // undefined: closed; null: creating; otherwise the set being edited.
  const [editing, setEditing] = useState<BodySet | null>();
  const [seam, setSeam] = useState(100);
  const [options, setOptions] = useState<Record<string, number>>({});
  const [pattern, setPattern] = useState<DraftedPattern | null>(null);
  const [state, setState] = useState<'idle' | 'drafting' | 'missing' | 'error'>('idle');
  const printFrame = useRef<HTMLIFrameElement>(null);
  // 'sheet' prints on one sheet the size of the pattern; a paper size prints it across ordinary sheets.
  const [paper, setPaper] = useState<'sheet' | PaperSize>(brand.unitSystem === 'imperial' ? 'Letter' : 'A4');

  useEffect(() => {
    let cancelled = false;
    fetchPatternDesign(style.garmentType).then(
      (value) => !cancelled && setDesign(value),
      () => !cancelled && setLoadFailed(true),
    );
    return () => {
      cancelled = true;
    };
  }, [style.garmentType]);

  if (loadFailed || sets.failed) return <Notice tone="error">{t('common.loadError')}</Notice>;
  if (design === undefined || !sets.data) return <QueryState loading failed={false} />;
  if (design === null) return <Notice>{t('pattern.unavailable')}</Notice>;

  const selected = sets.data.find((set) => set.id === setId) ?? sets.data[0];
  const optionLabel = (name: string) => (isMessageKey(`patternOption.${name}`) ? t(`patternOption.${name}` as 'patternOption.chestEase') : name);

  async function generate() {
    if (!selected) return;
    setState('drafting');
    try {
      setPattern(await draftPattern(style.id, { measurementId: selected.id, seamAllowance: seam, options, locale }));
      setState('idle');
    } catch (error) {
      setPattern(null);
      setState(error instanceof DataError && error.status === 422 ? 'missing' : 'error');
    }
  }

  function download() {
    if (!pattern) return;
    const url = URL.createObjectURL(new Blob([pattern.svg], { type: 'image/svg+xml' }));
    Object.assign(document.createElement('a'), { href: url, download: `${style.code}-patron.svg` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function print() {
    const frame = printFrame.current;
    if (!pattern || !frame) return;
    frame.onload = () => frame.contentWindow?.print();
    const title = `${style.code} ${style.name}`;
    frame.srcdoc =
      paper === 'sheet' ? printDocument(pattern.svg, pattern.width, pattern.height, title) : tiledPrintDocument(pattern.svg, pattern.width, pattern.height, title, paper);
  }

  return (
    <div className="max-w-4xl space-y-5">
      <p className="text-sm text-stone-600">
        {t('pattern.intro', { design: design.design })}
        <Term id="pattern" />
      </p>

      <section className="space-y-3">
        <h2 className="font-medium">{t('pattern.measurements')}</h2>
        {sets.data.length === 0 && editing === undefined && <Notice>{t('pattern.noSets')}</Notice>}
        {editing === undefined ? (
          <div className="flex flex-wrap items-center gap-2">
            {selected && (
              <select className={`${inputClass} !w-64`} aria-label={t('pattern.measurements')} value={selected.id} onChange={(e) => setSetId(e.target.value)}>
                {sets.data.map((set) => (
                  <option key={set.id} value={set.id}>
                    {set.name}
                  </option>
                ))}
              </select>
            )}
            {selected && (
              <Button variant="secondary" onClick={() => setEditing(selected)}>
                {t('pattern.editSet')}
              </Button>
            )}
            <Button variant={selected ? 'secondary' : 'primary'} onClick={() => setEditing(null)}>
              {t('pattern.newSet')}
            </Button>
          </div>
        ) : (
          <MeasurementEditor
            key={editing?.id ?? 'new'}
            set={editing}
            design={design}
            onClose={(savedId) => {
              if (savedId) setSetId(savedId);
              setEditing(undefined);
            }}
          />
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-medium">{t('pattern.settings')}</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="block text-xs text-stone-600">
            {t('pattern.seamAllowance')}
            <Term id="seamAllowance" />
            <LengthInput className="mt-1" aria-label={t('pattern.seamAllowance')} value={seam} onChange={setSeam} />
          </label>
          {design.options.map((option) => {
            const value = options[option.name] ?? option.default;
            return (
              <label key={option.name} className="block text-xs text-stone-600">
                {optionLabel(option.name)} : {value} %
                <input
                  type="range"
                  min={option.min}
                  max={option.max}
                  step={1}
                  value={value}
                  onChange={(e) => setOptions({ ...options, [option.name]: Number(e.target.value) })}
                  className="mt-2 w-full"
                />
              </label>
            );
          })}
        </div>
        <Button onClick={() => void generate()} disabled={!selected || state === 'drafting'}>
          {state === 'drafting' ? t('pattern.drafting') : t('pattern.generate')}
        </Button>
        {state === 'missing' && <Notice tone="error">{t('pattern.missing')}</Notice>}
        {state === 'error' && <Notice tone="error">{t('pattern.error')}</Notice>}
      </section>

      {pattern && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mr-auto font-medium">
              {t('pattern.sheet', { width: formatLength(pattern.width * 10, brand.unitSystem, locale), height: formatLength(pattern.height * 10, brand.unitSystem, locale) })}
            </h2>
            <Button variant="secondary" onClick={download}>
              {t('pattern.downloadSvg')}
            </Button>
            <select className={`${inputClass} !w-auto`} aria-label={t('pattern.paper')} value={paper} onChange={(e) => setPaper(e.target.value as typeof paper)}>
              {(['A4', 'Letter'] as const).map((size) => {
                const layout = tileLayout(pattern.width, pattern.height, size);
                return (
                  <option key={size} value={size}>
                    {t('pattern.paperTiled', { paper: size === 'A4' ? 'A4' : t('pattern.letter'), count: layout.columns * layout.rows })}
                  </option>
                );
              })}
              <option value="sheet">{t('pattern.paperSheet')}</option>
            </select>
            <Button variant="secondary" onClick={print}>
              {t('pattern.print')}
            </Button>
          </div>
          {pattern.warnings.length > 0 && <Notice>{t('pattern.warnings', { count: pattern.warnings.length })}</Notice>}
          <img src={svgDataUri(pattern.svg)} alt={t('pattern.preview')} className="w-full rounded-xl border border-stone-200 bg-white p-2" />
          <p className="text-xs text-stone-500">{t('pattern.printHelp')}</p>
        </section>
      )}
      <iframe ref={printFrame} title={t('pattern.print')} aria-hidden="true" className="hidden" />
    </div>
  );
}
