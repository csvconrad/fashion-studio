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
