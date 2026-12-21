import { z } from "zod";
import { LEAD_CATEGORIES, type LeadCategory } from "../leads/lead.constants";

/**
 * Contract for what the AI must return. The model is asked for exactly this JSON,
 * and its answer is never trusted until it passes this schema.
 */
export const aiOutputSchema = z.object({
  category: z.enum(LEAD_CATEGORIES),
  score: z.number().int().min(0).max(100),
  // Over-long text is trimmed rather than rejected: a slightly long summary is still useful
  summary: z.string().trim().min(10).transform((s) => s.slice(0, 400)),
  nextAction: z.string().trim().min(5).transform((s) => s.slice(0, 300)),
  signals: z
    .array(z.string().trim().min(1).transform((s) => s.slice(0, 120)))
    .default([])
    .transform((list) => list.slice(0, 5)),
});

export type AiOutput = z.infer<typeof aiOutputSchema>;

export type AnalysisResult = AiOutput & {
  provider: "gemini" | "rules";
  model?: string;
  fallbackReason?: string;
};

/** Same contract as JSON Schema, sent to Gemini so it generates valid output in the first place */
export const aiOutputJsonSchema = {
  type: "object",
  properties: {
    category: { type: "string", enum: [...LEAD_CATEGORIES], description: "Hot, Warm or Cold" },
    score: { type: "integer", minimum: 0, maximum: 100, description: "Purchase intent, 0 to 100" },
    summary: { type: "string", description: "1 to 2 sentence summary of the lead, max 400 characters" },
    nextAction: { type: "string", description: "One concrete next step for the sales rep, max 300 characters" },
    signals: {
      type: "array",
      items: { type: "string" },
      maxItems: 5,
      description: "Short evidence phrases that drove the score",
    },
  },
  required: ["category", "score", "summary", "nextAction", "signals"],
};

/** Business rule: category must agree with the score bands */
export function categoryForScore(score: number): LeadCategory {
  if (score >= 70) return "Hot";
  if (score >= 40) return "Warm";
  return "Cold";
}

export class InvalidAiOutputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidAiOutputError";
  }
}

/**
 * Turns raw model text into a validated result.
 * - tolerates ```json fences some models add
 * - rejects anything that does not match the schema
 * - fixes a category that contradicts the score, so the data stays consistent
 */
export function parseAiOutput(rawText: string | undefined): AiOutput {
  if (!rawText?.trim()) throw new InvalidAiOutputError("AI returned an empty response");

  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");

  let json: unknown;
  try {
    json = JSON.parse(cleaned);
  } catch {
    throw new InvalidAiOutputError("AI response was not valid JSON");
  }

  const result = aiOutputSchema.safeParse(json);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new InvalidAiOutputError(`AI response failed validation (${issues})`);
  }

  const output = result.data;
  const expected = categoryForScore(output.score);
  if (output.category !== expected) {
    return { ...output, category: expected };
  }
  return output;
}
