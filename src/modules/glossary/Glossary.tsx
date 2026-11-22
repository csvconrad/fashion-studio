import { useState } from 'react';
import { glossaryEntries } from '../../core/i18n/glossary.ts';
import { useLocale, useT } from '../../core/i18n/index.ts';
import { PageHeader, inputClass } from '../../ui/index.tsx';

const normalize = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export function Glossary() {
  const t = useT();
  const locale = useLocale();
  const [query, setQuery] = useState('');
  const needle = normalize(query.trim());
  const entries = glossaryEntries(locale).filter(
    (entry) => !needle || normalize(`${entry.term} ${entry.other} ${entry.definition}`).includes(needle),
  );

  return (
    <div className="max-w-3xl">
      <PageHeader title={t('glossary.title')} />
      <p className="mb-4 text-stone-600">{t('glossary.intro')}</p>
      <input
        className={`${inputClass} mb-6`}
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t('glossary.search')}
        aria-label={t('glossary.search')}
      />
      {entries.length === 0 && <p className="text-sm text-stone-500">{t('glossary.none')}</p>}
      <dl className="divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
        {entries.map((entry) => (
          <div key={entry.id} className="px-5 py-4">
            <dt className="flex flex-wrap items-baseline justify-between gap-x-4">
              <span className="font-medium">{entry.term}</span>
              <span className="text-xs text-stone-500">
                {t('glossary.otherLanguage')} : {entry.other}
              </span>
            </dt>
            <dd className="mt-1 text-sm text-stone-600">{entry.definition}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
