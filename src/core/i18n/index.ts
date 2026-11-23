import { useCallback } from 'react';
import { create } from 'zustand';
import { LOCALES, type Locale } from '../../../shared/schema.ts';
import { translate, type Translate } from './translate.ts';

export type { MessageKey } from './fr.ts';
export { describeChange, isMessageKey, translate, type Translate } from './translate.ts';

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
