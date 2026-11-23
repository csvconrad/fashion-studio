import { useState } from 'react';
import type { SuggestionKind } from '../../../shared/ai.ts';
import { aiSuggest, type Suggestion } from '../../core/data/index.ts';

/** Asks the assistant for proposals of one kind and holds them until they are used or dismissed. */
export function useSuggestion<K extends SuggestionKind>(styleId: string, kind: K) {
  const [state, setState] = useState<Suggestion<K> | 'loading' | 'error' | null>(null);
  return {
    loading: state === 'loading',
    failed: state === 'error',
    result: typeof state === 'object' ? state : null,
    ask: async () => {
      setState('loading');
      try {
        setState(await aiSuggest(styleId, kind));
      } catch {
        setState('error');
      }
    },
    set: setState as (value: Suggestion<K> | null) => void,
  };
}
