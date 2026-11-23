import type { ReactNode } from 'react';
import { useT } from '../../core/i18n/index.ts';
import { Button, Notice } from '../../ui/index.tsx';

/** A list of proposals, each added on request. Added items leave the list; nothing is added otherwise. */
export function ProposalList<T>({
  title,
  items,
  describe,
  onAdd,
  onClose,
}: {
  title: string;
  items: T[];
  describe: (item: T) => { name: string; detail: string; reasoning: string };
  onAdd: (item: T) => Promise<unknown>;
  onClose: (remaining: T[] | null) => void;
}) {
  const t = useT();
  const add = async (list: T[]) => {
    for (const item of list) await onAdd(item);
    const remaining = items.filter((item) => !list.includes(item));
    onClose(remaining.length > 0 ? remaining : null);
  };
  let body: ReactNode = <p className="text-stone-600">{t('proposals.none')}</p>;
  if (items.length > 0) {
    body = (
      <ul className="divide-y divide-amber-200">
        {items.map((item, index) => {
          const { name, detail, reasoning } = describe(item);
          return (
            <li key={index} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2">
              <span className="font-medium">{name}</span>
              <span className="text-stone-700">{detail}</span>
              <span className="min-w-0 flex-1 text-xs text-stone-600">{reasoning}</span>
              <Button variant="secondary" className="!px-2.5 !py-1 text-xs" onClick={() => void add([item])}>
                {t('proposals.add')}
              </Button>
            </li>
          );
        })}
      </ul>
    );
  }
  return (
    <section data-testid="proposals" className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium">{title}</h3>
        <div className="flex gap-2">
          {items.length > 1 && (
            <Button variant="secondary" onClick={() => void add(items)}>
              {t('proposals.addAll')}
            </Button>
          )}
          <Button variant="secondary" onClick={() => onClose(null)}>
            {t('estimate.dismiss')}
          </Button>
        </div>
      </div>
      <p className="text-xs text-stone-600">{t('proposals.warning')}</p>
      {body}
    </section>
  );
}

export function ProposalError() {
  const t = useT();
  return <Notice tone="error">{t('estimate.error')}</Notice>;
}
