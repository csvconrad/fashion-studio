import { Suspense, lazy, useState, type FormEvent } from 'react';
import { Link, NavLink, Navigate, useNavigate, useParams } from 'react-router-dom';
import { aiSuggest, deleteRecord, useAiEnabled, useRecord, type Entity } from '../../core/data/index.ts';
import { garmentLabel } from '../../core/garments/index.ts';
import { useLocale, useT } from '../../core/i18n/index.ts';
import { Button, Notice, PageHeader, QueryState } from '../../ui/index.tsx';
import { Assistant } from '../assistant/Assistant.tsx';
import { ColorwaysStep } from '../colorways/ColorwaysStep.tsx';
import { CostingStep } from '../costing/CostingStep.tsx';
import { Board } from '../ideas/Board.tsx';
import { BomStep } from '../materials/BomStep.tsx';
import { MeasurementsStep } from '../measurements/MeasurementsStep.tsx';
import { PatternStep } from '../pattern/PatternStep.tsx';
import { TechpackStep } from '../techpack/TechpackStep.tsx';
import { TrackingStep } from '../tracking/TrackingStep.tsx';
import { StyleFields } from './StyleFields.tsx';
import { saveStyle, type StyleValues } from './values.ts';

// The drawing engine is large; it is loaded when the sketch step is first opened.
const SketchStep = lazy(() => import('../sketch/SketchStep.tsx').then((module) => ({ default: module.SketchStep })));

/** Steps of a style, in workflow order. */
const STEPS = ['overview', 'ideas', 'sketch', 'colorways', 'materials', 'measurements', 'costing', 'techpack', 'pattern', 'tracking'] as const;

function Overview({ style }: { style: Entity<'style'> }) {
  const t = useT();
  const navigate = useNavigate();
  const [values, setValues] = useState<StyleValues>({
    name: style.name,
    code: style.code,
    garmentType: style.garmentType,
    sizesText: style.sizeRange.join(', '),
    baseSize: style.baseSize,
    status: style.status,
    description: style.description,
    qualityNotes: style.qualityNotes,
  });
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const aiEnabled = useAiEnabled();
  const [drafting, setDrafting] = useState(false);
  const [drafted, setDrafted] = useState(false);

  /** Puts the assistant's quality requirements in the field; they are saved only with the form. */
  async function draftQuality() {
    setDrafting(true);
    try {
      const { text } = await aiSuggest(style.id, 'quality');
      setValues((current) => ({ ...current, qualityNotes: text.slice(0, 4000) }));
      setDrafted(true);
    } catch {
      setState('error');
    }
    setDrafting(false);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setState('saving');
    setDrafted(false);
    try {
      setState((await saveStyle(style.id, style.collectionId, values)) ? 'saved' : 'idle');
    } catch {
      setState('error');
    }
  }

  async function remove() {
    if (!window.confirm(t('style.deleteConfirm', { name: style.name }))) return;
    try {
      await deleteRecord('style', style.id, () => navigate(`/collections/${style.collectionId}`));
    } catch {
      setState('error');
    }
  }

  return (
    <form onSubmit={submit} onChange={() => setState('idle')} className="max-w-2xl space-y-4">
      <StyleFields values={values} onChange={setValues} full />
      {aiEnabled && (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" disabled={drafting} onClick={() => void draftQuality()}>
            {drafting ? t('estimate.loading') : t('proposals.askQuality')}
          </Button>
          {drafted && <span className="text-xs text-amber-700">{t('proposals.qualityDrafted')}</span>}
        </div>
      )}
      {state === 'error' && <Notice tone="error">{t('common.saveError')}</Notice>}
      <div className="flex flex-wrap items-center gap-3 pt-2">
        <Button type="submit" disabled={state === 'saving'}>
          {t('common.save')}
        </Button>
        {state === 'saved' && (
          <span role="status" className="text-sm text-stone-600">
            {t('common.saved')}
          </span>
        )}
        <Button variant="danger" onClick={remove} className="ml-auto">
          {t('common.delete')}
        </Button>
      </div>
    </form>
  );
}

export function StylePage() {
  const { id = '', step: stepId } = useParams();
  const t = useT();
  const locale = useLocale();
  const style = useRecord('style', id);
  const collection = useRecord('collection', style.data?.collectionId ?? '');
  const [assistantOpen, setAssistantOpen] = useState(false);

  if (style.data === undefined) return <QueryState loading={style.loading} failed={style.failed} />;
  if (style.data === null) return <Notice>{t('style.notFound')}</Notice>;
  const current = style.data;

  const step = STEPS.find((candidate) => candidate === stepId);
  if (!step) return <Navigate to={`/styles/${id}/overview`} replace />;

  return (
    <>
      <PageHeader
        title={current.name}
        eyebrow={
          <>
            <Link to={`/collections/${current.collectionId}`} className="hover:text-stone-900 hover:underline">
              {collection.data?.name ?? t('collections.title')}
            </Link>
            {' · '}
            {current.code}
            {' · '}
            {garmentLabel(current.garmentType, locale)}
          </>
        }
        actions={
          <Button variant="secondary" onClick={() => setAssistantOpen(true)}>
            {t('assistant.open')}
          </Button>
        }
      />
      {/* Kept mounted while closed so that the conversation survives. */}
      <div hidden={!assistantOpen}>
        <Assistant key={current.id} styleId={current.id} onClose={() => setAssistantOpen(false)} />
      </div>
      <nav className="-mx-4 mb-6 overflow-x-auto border-b border-stone-200 px-4 md:mx-0 md:px-0">
        <ol className="flex gap-1 whitespace-nowrap text-sm">
          {STEPS.map((candidate, index) => (
            <li key={candidate}>
              <NavLink
                to={`/styles/${id}/${candidate}`}
                className={({ isActive }) =>
                  `-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2.5 ${
                    isActive
                      ? 'border-stone-900 font-medium text-stone-900'
                      : 'border-transparent text-stone-500 hover:text-stone-900'
                  }`
                }
              >
                {index > 0 && <span className="text-xs text-stone-400">{index}</span>}
                {t(`step.${candidate}`)}
              </NavLink>
            </li>
          ))}
        </ol>
      </nav>
      {step === 'overview' && <Overview key={current.id} style={current} />}
      {step === 'ideas' && <Board key={current.id} ownerId={current.id} />}
      {step === 'sketch' && (
        <Suspense fallback={<QueryState loading failed={false} />}>
          <SketchStep key={current.id} style={current} />
        </Suspense>
      )}
      {step === 'colorways' && <ColorwaysStep key={current.id} style={current} />}
      {step === 'materials' && <BomStep key={current.id} style={current} />}
      {step === 'measurements' && <MeasurementsStep key={current.id} style={current} />}
      {step === 'costing' && <CostingStep key={current.id} style={current} />}
      {step === 'techpack' && <TechpackStep key={current.id} style={current} />}
      {step === 'pattern' && <PatternStep key={current.id} style={current} />}
      {step === 'tracking' && <TrackingStep key={current.id} style={current} />}
    </>
  );
}
