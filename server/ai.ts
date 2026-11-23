import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import type { z } from 'zod';
import { costEstimateSchema, suggestionSchemas, type ChatMessage, type CostEstimate, type Suggestion, type SuggestionKind } from '../shared/ai.ts';

const MODEL = 'claude-opus-5-5';
// Lets the API re-run a request on its recommended fallback model when a safety classifier declines it.
const BETAS = ['server-side-fallback-2026-07-01'];

/** The model declined to answer. */
export class AiRefusal extends Error {}

export type Ai = {
  /** Streams the reply to a conversation; `onText` receives each piece of text as it arrives. */
  chat(system: string, messages: ChatMessage[], onText: (text: string) => void): Promise<void>;
  /** Estimates material consumption and sewing time for a style described in `prompt`. */
  estimate(system: string, prompt: string): Promise<CostEstimate>;
  /** Proposes additions to a style described in `prompt`: bill of materials lines, points of measure or quality requirements. */
  suggest<K extends SuggestionKind>(kind: K, system: string, prompt: string): Promise<Suggestion<K>>;
};

/** The assistant backed by the Claude API, or null when no API credentials are configured. */
export function createAi(): Ai | null {
  if (process.env.ATELIER_FAKE_AI === '1') return fakeAi;
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) return null;
  const client = new Anthropic();

  /** One request whose answer must match `schema`. */
  async function structured<S extends z.ZodType>(schema: S, system: string, prompt: string): Promise<z.infer<S>> {
    const response = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      betas: BETAS,
      fallbacks: 'default',
      output_config: { effort: 'medium', format: zodOutputFormat(schema) },
      system,
      messages: [{ role: 'user', content: prompt }],
    });
    if (response.stop_reason === 'refusal') throw new AiRefusal();
    if (!response.parsed_output) throw new Error('the model returned no usable answer');
    return response.parsed_output as z.infer<S>;
  }

  return {
    async chat(system, messages, onText) {
      const stream = client.beta.messages.stream({
        model: MODEL,
        max_tokens: 64000,
        betas: BETAS,
        fallbacks: 'default',
        // Explanations and reviews for a beginner: short, direct answers.
        output_config: { effort: 'low' },
        system,
        messages,
      });
      for await (const event of stream) {
        if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') onText(event.delta.text);
      }
      if ((await stream.finalMessage()).stop_reason === 'refusal') throw new AiRefusal();
    },

    estimate: (system, prompt) => structured(costEstimateSchema, system, prompt),
    suggest: (kind, system, prompt) => structured(suggestionSchemas[kind], system, prompt) as Promise<Suggestion<typeof kind>>,
  };
}

/**
 * A canned assistant with no network access, used by the end-to-end tests
 * (ATELIER_FAKE_AI=1) to exercise the interface. Never use it for real work.
 */
const fakeAi: Ai = {
  async chat(_system, messages, onText) {
    for (const piece of ['Réponse d’essai', ' à : ', messages.at(-1)!.content]) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      onText(piece);
    }
  },
  async estimate(_system, prompt) {
    const ids = [...prompt.matchAll(/^- \[([0-9a-f-]{36})\]/gm)].map((match) => match[1]);
    return {
      lines: ids.map((lineId) => ({ lineId, consumption: 1.5, reasoning: 'Estimation d’essai.' })),
      sewingMinutes: 30,
      sewingReasoning: 'Temps d’essai.',
      caveats: ['Valeurs factices pour les tests.'],
    };
  },
  async suggest(kind) {
    const canned = {
      bom: { lines: [{ placement: 'Renfort d’encolure', kind: 'trim', consumption: 0.4, reasoning: 'Proposition d’essai.' }] },
      measurements: { points: [{ label: 'Largeur de capuche', method: 'À plat.', baseCm: 26, toleranceCm: 1, stepCm: 0.5, reasoning: 'Proposition d’essai.' }] },
      quality: { text: 'Exigences d’essai : lavage à 30 °C.' },
    };
    return canned[kind] as Suggestion<typeof kind>;
  },
};
