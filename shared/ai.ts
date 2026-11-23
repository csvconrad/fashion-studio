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
