// React-free part of the translations, usable on the server.
import type { Locale } from '../../../shared/schema.ts';
import { en } from './en.ts';
import { fr, type MessageKey } from './fr.ts';

export type { MessageKey } from './fr.ts';
export type Translate = (key: MessageKey, vars?: Record<string, string | number>) => string;

const dictionaries: Record<Locale, Record<MessageKey, string>> = { fr, en };

/** Translates into an explicit language, independent of the interface (used by the tech pack). */
export function translate(locale: Locale, key: MessageKey, vars: Record<string, string | number> = {}): string {
  return dictionaries[locale][key].replace(/\{(\w+)\}/g, (placeholder, name: string) =>
    name in vars ? String(vars[name]) : placeholder,
  );
}

export function isMessageKey(key: string): key is MessageKey {
  return Object.hasOwn(fr, key);
}

const STYLE_FIELDS: Record<string, MessageKey> = {
  name: 'style.name',
  sizes: 'style.sizeRange',
  description: 'style.description',
  quality: 'style.qualityNotes',
};
const VIEWS: Record<string, MessageKey> = { front: 'sketch.view.front', back: 'sketch.view.back', detail: 'sketch.view.detail' };

/** One line of a tech pack change log, e.g. "Nomenclature — modifié : Corps et manches". */
export function describeChange(
  locale: Locale,
  change: { section: 'style' | 'sketch' | 'colorways' | 'materials' | 'measurements'; kind: 'added' | 'removed' | 'changed'; label: string },
): string {
  const section = translate(locale, change.section === 'style' ? 'step.overview' : (`step.${change.section}` as MessageKey));
  const known = change.section === 'style' ? STYLE_FIELDS[change.label] : change.section === 'sketch' ? VIEWS[change.label] : undefined;
  const label = known ? translate(locale, known) : change.label;
  return translate(locale, `techpack.change.${change.kind}`, { section, label });
}
