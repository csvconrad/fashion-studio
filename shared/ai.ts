import { z } from 'zod';

/** What the cost assistant returns. Every number is an estimate for the user to check, never applied silently. */
export const costEstimateSchema = z.object({
  lines: z.array(
    z.object({
      /** Id of the bill of materials line the estimate is for. */
      lineId: z.string(),
      /** Estimated quantity for one garment at the base size, in the line's unit. */
      consumption: z.number(),
      reasoning: z.string(),
    }),
  ),
  /** Estimated sewing time for one garment, in minutes. */
  sewingMinutes: z.number(),
  sewingReasoning: z.string(),
  /** What the estimate does not account for. */
  caveats: z.array(z.string()),
});

export type CostEstimate = z.infer<typeof costEstimateSchema>;

export type ChatMessage = { role: 'user' | 'assistant'; content: string };

export const chatRequestSchema = z.object({
  messages: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().min(1).max(8000) }))
    .min(1)
    .max(40),
});

/**
 * Proposals the assistant can make for a style. Each is shown to the user, who adds
 * what she wants; nothing is created by the request itself.
 */
export const suggestionSchemas = {
  /** Bill of materials lines the style seems to lack. */
  bom: z.object({
    lines: z.array(
      z.object({
        placement: z.string(),
        kind: z.enum(['fabric', 'trim', 'label', 'packaging']),
        /** For one garment: metres for a fabric, a count for anything else. */
        consumption: z.number(),
        reasoning: z.string(),
      }),
    ),
  }),
  /** Points of measure the chart seems to lack, for the finished garment laid flat, in centimetres. */
  measurements: z.object({
    points: z.array(
      z.object({ label: z.string(), method: z.string(), baseCm: z.number(), toleranceCm: z.number(), stepCm: z.number(), reasoning: z.string() }),
    ),
  }),
  /** Quality requirements to give the factory. */
  quality: z.object({ text: z.string() }),
};

export type SuggestionKind = keyof typeof suggestionSchemas;
export type Suggestion<K extends SuggestionKind> = z.infer<(typeof suggestionSchemas)[K]>;
export const SUGGESTION_KINDS = Object.keys(suggestionSchemas) as SuggestionKind[];

/** A picture drawn by the image model. It is only shown: the interface stores what the user keeps. */
export type GeneratedImage = { type: 'image/png'; base64: string };

export const MAX_RENDER_COUNT = 3;

/** A realistic picture of a style, drawn from one of its coloured sketches. */
export const renderRequestSchema = z.object({
  /** The coloured sketch as a PNG, base64-encoded. */
  sketch: z.base64().min(1).max(8_000_000),
  /** What the user wants to see, in her own words; may be empty. */
  note: z.string().max(500),
  count: z.number().int().min(1).max(MAX_RENDER_COUNT),
});

/** A repeating motif described in words. */
export const motifRequestSchema = z.object({ description: z.string().trim().min(1).max(500) });
