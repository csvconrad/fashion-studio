import OpenAI, { toFile } from 'openai';
import { zodTextFormat } from 'openai/helpers/zod';
import type { z } from 'zod';
import {
  costEstimateSchema,
  suggestionSchemas,
  type ChatMessage,
  type CostEstimate,
  type GeneratedImage,
  type Suggestion,
  type SuggestionKind,
} from '../shared/ai.ts';

const MODEL = process.env.OPENAI_MODEL || 'gpt-6.2-sol';
const IMAGE_MODEL = process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2.6-sunburst';
// Medium keeps an image at a few cents; the higher settings cost several times more.
const IMAGE_QUALITY = 'medium';

/** The model declined to answer. */
export class AiRefusal extends Error {}

export type Ai = {
  /** Streams the reply to a conversation; `onText` receives each piece of text as it arrives. */
  chat(system: string, messages: ChatMessage[], onText: (text: string) => void): Promise<void>;
  /** Estimates material consumption and sewing time for a style described in `prompt`. */
  estimate(system: string, prompt: string): Promise<CostEstimate>;
  /** Proposes additions to a style described in `prompt`: bill of materials lines, points of measure or quality requirements. */
  suggest<K extends SuggestionKind>(kind: K, system: string, prompt: string): Promise<Suggestion<K>>;
  /** Draws `count` realistic pictures of the garment shown on `sketch` (a PNG), following `prompt`. */
  render(prompt: string, sketch: Uint8Array, count: number): Promise<GeneratedImage[]>;
  /** Draws one square tile of a repeating motif described by `prompt`. */
  motif(prompt: string): Promise<GeneratedImage[]>;
};

/** The assistant backed by the OpenAI API, or null when no API key is configured. */
export function createAi(): Ai | null {
  if (process.env.ATELIER_FAKE_AI === '1') return fakeAi;
  if (!process.env.OPENAI_API_KEY) return null;
  const client = new OpenAI();

  type Output = { type: string; content?: { type: string }[] }[];
  const refused = (output: Output) => output.some((item) => item.type === 'message' && item.content?.some((part) => part.type === 'refusal'));

  /** One request whose answer must match `schema`. */
  async function structured<S extends z.ZodType>(name: string, schema: S, system: string, prompt: string): Promise<z.infer<S>> {
    const response = await client.responses.parse({
      model: MODEL,
      max_output_tokens: 16000,
      reasoning: { effort: 'medium' },
      store: false,
      instructions: system,
      input: prompt,
      text: { format: zodTextFormat(schema, name) },
    });
    if (refused(response.output)) throw new AiRefusal();
    if (!response.output_parsed) throw new Error('the model returned no usable answer');
    return response.output_parsed as z.infer<S>;
  }

  /** Image requests are declined with an error, not with an answer. */
  async function images(request: () => Promise<{ data?: { b64_json?: string }[] }>): Promise<GeneratedImage[]> {
    try {
      const response = await request();
      const found = (response.data ?? []).flatMap((image) => (image.b64_json ? [{ type: 'image/png' as const, base64: image.b64_json }] : []));
      if (found.length === 0) throw new Error('the model returned no image');
      return found;
    } catch (error) {
      if (error instanceof OpenAI.APIError && (error.code === 'moderation_blocked' || error.code === 'content_policy_violation')) throw new AiRefusal();
      throw error;
    }
  }

  return {
    async chat(system, messages, onText) {
      const stream = client.responses.stream({
        model: MODEL,
        max_output_tokens: 16000,
        // Explanations and reviews for a beginner: short, direct answers.
        reasoning: { effort: 'low' },
        store: false,
        instructions: system,
        input: messages,
      });
      for await (const event of stream) {
        if (event.type === 'response.output_text.delta') onText(event.delta);
      }
      if (refused((await stream.finalResponse()).output)) throw new AiRefusal();
    },

    estimate: (system, prompt) => structured('estimate', costEstimateSchema, system, prompt),
    suggest: (kind, system, prompt) => structured(kind, suggestionSchemas[kind], system, prompt) as Promise<Suggestion<typeof kind>>,

    render: async (prompt, sketch, count) =>
      images(async () =>
        client.images.edit({
          model: IMAGE_MODEL,
          image: await toFile(sketch, 'sketch.png', { type: 'image/png' }),
          prompt,
          n: count,
          size: '1024x1536',
          quality: IMAGE_QUALITY,
          output_format: 'png',
        }),
      ),
    motif: (prompt) =>
      // Always transparent: the colour of the zone the motif covers is its background.
      images(() =>
        client.images.generate({ model: IMAGE_MODEL, prompt, n: 1, size: '1024x1024', quality: IMAGE_QUALITY, output_format: 'png', background: 'transparent' }),
      ),
  };
}

// A grey square of one pixel.
const FAKE_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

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
  render: async (_prompt, _sketch, count) => Array.from({ length: count }, () => ({ type: 'image/png' as const, base64: FAKE_PNG })),
  motif: async () => [{ type: 'image/png' as const, base64: FAKE_PNG }],
};
