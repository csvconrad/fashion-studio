import { useCallback } from 'react';
import { create } from 'zustand';
import { LOCALES, type Locale } from '../../../shared/schema.ts';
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

const STORAGE_KEY = 'atelier.locale';

function storedLocale(): Locale {
  try {
    const value = globalThis.localStorage?.getItem(STORAGE_KEY);
    return LOCALES.find((locale) => locale === value) ?? 'fr';
  } catch {
    return 'fr';
  }
}

// The brand record is the source of truth; this copy lets the login screen
// open in the last language used.
export const useLocaleStore = create<{ locale: Locale; setLocale: (locale: Locale) => void }>((set) => ({
  locale: storedLocale(),
  setLocale: (locale) => {
    try {
      globalThis.localStorage?.setItem(STORAGE_KEY, locale);
    } catch {
      // Storage unavailable: the language still applies for this session.
    }
    set({ locale });
  },
}));

export function useLocale(): Locale {
  return useLocaleStore((s) => s.locale);
}

export function useT(): Translate {
  const locale = useLocale();
  return useCallback((key, vars) => translate(locale, key, vars), [locale]);
}
