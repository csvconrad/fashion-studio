import {
  cloneElement,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactElement,
  type ReactNode,
} from 'react';
import { glossary, type GlossaryId } from '../core/i18n/glossary.ts';
import { useLocale, useT } from '../core/i18n/index.ts';

export const inputClass =
  'w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-900';

const buttonVariants = {
  primary: 'bg-stone-900 text-white hover:bg-stone-700',
  secondary: 'border border-stone-300 bg-white text-stone-800 hover:bg-stone-100 aria-pressed:border-stone-900 aria-pressed:bg-stone-900 aria-pressed:text-white',
  danger: 'border border-red-200 bg-white text-red-700 hover:bg-red-50',
};

export function Button({
  variant = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof buttonVariants }) {
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex items-center justify-center gap-2 rounded-md px-3.5 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900 disabled:cursor-not-allowed disabled:opacity-50 ${buttonVariants[variant]} ${className}`}
    />
  );
}

const POPOVER_WIDTH = 256;

/** A glossary term: a small "?" that opens the definition. */
export function Term({ id }: { id: GlossaryId }) {
  const locale = useLocale();
  const t = useT();
  // null when closed; otherwise the side of the button the popover is anchored to.
  const [anchor, setAnchor] = useState<'left' | 'right' | null>(null);
  const open = anchor !== null;
  const popoverId = useId();

  function toggle(button: HTMLButtonElement) {
    if (open) return setAnchor(null);
    // Keep the popover inside the dialog (or the window) that contains the button.
    const bounds = button.closest('dialog')?.getBoundingClientRect() ?? { right: window.innerWidth };
    setAnchor(button.getBoundingClientRect().left + POPOVER_WIDTH > bounds.right ? 'right' : 'left');
  }
  const entry = glossary[id][locale];
  return (
    <span className="relative inline-block align-middle">
      <button
        type="button"
        aria-label={t('glossary.define', { term: entry.term })}
        aria-expanded={open}
        aria-controls={popoverId}
        onClick={(event) => toggle(event.currentTarget)}
        onBlur={() => setAnchor(null)}
        className="ml-1 inline-flex h-4 w-4 items-center justify-center rounded-full border border-stone-400 text-[10px] font-semibold leading-none text-stone-500 hover:border-stone-900 hover:text-stone-900"
      >
        ?
      </button>
      {open && (
        <span
          id={popoverId}
          role="tooltip"
          style={{ width: POPOVER_WIDTH }}
          className={`absolute top-6 z-20 max-w-[80vw] rounded-md ${anchor === 'right' ? 'right-0' : 'left-0'} bg-stone-900 p-3 text-xs font-normal leading-relaxed text-stone-100 shadow-lg`}
        >
          <strong className="block text-white">{entry.term}</strong>
          {entry.definition}
        </span>
      )}
    </span>
  );
}

export function Field({
  label,
  term,
  help,
  error,
  children,
}: {
  label: string;
  term?: GlossaryId;
  help?: string;
  error?: string;
  /** A single form control; it receives the id that the label points to. */
  children: ReactElement<{ id?: string }>;
}) {
  const id = useId();
  return (
    <div>
      <div className="mb-1 text-sm font-medium text-stone-700">
        <label htmlFor={id}>{label}</label>
        {term && <Term id={term} />}
      </div>
      {cloneElement(children, { id })}
      {error ? (
        <p role="alert" className="mt-1 text-xs text-red-700">
          {error}
        </p>
      ) : (
        help && <p className="mt-1 text-xs text-stone-500">{help}</p>
      )}
    </div>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const t = useT();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="m-auto max-h-[92vh] w-[min(36rem,calc(100vw-2rem))] overflow-y-auto rounded-xl bg-white p-0 text-stone-900 shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
        <h2 className="font-display text-lg">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('common.close')}
          className="rounded p-1 text-stone-500 hover:bg-stone-100 hover:text-stone-900"
        >
          ✕
        </button>
      </div>
      <div className="p-5">{children}</div>
    </dialog>
  );
}

export function Notice({ tone = 'neutral', children }: { tone?: 'neutral' | 'error'; children: ReactNode }) {
  return (
    <p
      role={tone === 'error' ? 'alert' : undefined}
      className={`rounded-md px-3 py-2 text-sm ${tone === 'error' ? 'bg-red-50 text-red-800' : 'bg-stone-100 text-stone-600'}`}
    >
      {children}
    </p>
  );
}

export function EmptyState({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-stone-300 bg-white px-6 py-12 text-center">
      <h2 className="font-display text-xl">{title}</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-stone-600">{text}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function PageHeader({ title, eyebrow, actions }: { title: string; eyebrow?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1 text-xs uppercase tracking-wider text-stone-500">{eyebrow}</div>}
        <h1 className="font-display text-3xl leading-tight">{title}</h1>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

/** Shows the loading or error state of a query; renders nothing once data is there. */
export function QueryState({ loading, failed }: { loading: boolean; failed: boolean }) {
  const t = useT();
  if (failed) return <Notice tone="error">{t('common.loadError')}</Notice>;
  if (loading) return <p className="text-sm text-stone-500">{t('common.loading')}</p>;
  return null;
}
