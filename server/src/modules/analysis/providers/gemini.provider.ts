import { ApiError, GoogleGenAI, ThinkingLevel, type ThinkingConfig } from "@google/genai";
import { logger } from "../../../config/logger";
import { IntegrationError } from "../../../shared/AppError";
import { withTimeout } from "../../../shared/timeout";
import { aiOutputJsonSchema, InvalidAiOutputError, parseAiOutput, type AnalysisResult } from "../analysis.schema";
import { buildUserPrompt, SYSTEM_INSTRUCTION, type AnalysisInput } from "../prompt";
import type { AnalysisProvider } from "./provider.types";

type GeminiOptions = {
  apiKey: string;
  model: string;
  /** Backup models tried in order when the main one is overloaded, rate limited, slow or missing */
  fallbackModels?: string[];
  timeoutMs: number;
  client?: Pick<GoogleGenAI, "models">;
};

/** Errors where a different model has a real chance of succeeding (each model has its own capacity and quota) */
const SWITCH_MODEL_CODES = new Set(["UPSTREAM", "RATE_LIMITED", "TIMEOUT", "CONFIG"]);

/**
 * Google Gemini via the official SDK, using structured output
 * (responseMimeType + responseJsonSchema) so the model is constrained to our JSON shape.
 * The response is still validated with Zod before it is stored.
 *
 * Model fallback: Gemini models are sometimes overloaded (503) or out of free quota (429).
 * The main model is tried first, then each backup model in order. The stored result
 * records which model actually answered.
 */
export class GeminiProvider implements AnalysisProvider {
  readonly name = "gemini" as const;
  private readonly client: Pick<GoogleGenAI, "models">;
  private readonly models: string[];

  constructor(private readonly opts: GeminiOptions) {
    this.client = opts.client ?? new GoogleGenAI({ apiKey: opts.apiKey });
    this.models = [...new Set([opts.model, ...(opts.fallbackModels ?? [])])];
  }

  async analyze(input: AnalysisInput): Promise<AnalysisResult> {
    let lastError: IntegrationError | undefined;

    for (const [index, model] of this.models.entries()) {
      try {
        return await this.analyzeWith(model, input);
      } catch (err) {
        const error = toIntegrationError(err);
        lastError = error;
        const hasNext = index < this.models.length - 1;

        // Bad API key or bad request: every other model would fail the same way
        if (!hasNext || !SWITCH_MODEL_CODES.has(error.code ?? "")) throw error;

        logger.warn({ model, next: this.models[index + 1], code: error.code }, "Gemini model unavailable, trying backup model");
      }
    }

    throw lastError ?? new IntegrationError("gemini", "No Gemini model configured", { code: "CONFIG" });
  }

  private async analyzeWith(model: string, input: AnalysisInput): Promise<AnalysisResult> {
    const controller = new AbortController();

    try {
      const response = await withTimeout(
        this.client.models.generateContent({
          model,
          contents: buildUserPrompt(input),
          config: {
            systemInstruction: SYSTEM_INSTRUCTION,
            responseMimeType: "application/json",
            responseJsonSchema: aiOutputJsonSchema,
            temperature: 0.2,
            // Thinking tokens count toward this limit, so leave room for them plus the JSON
            maxOutputTokens: 2048,
            thinkingConfig: thinkingConfigFor(model),
            abortSignal: controller.signal,
          },
        }),
        this.opts.timeoutMs,
        "Gemini request",
      );

      const output = parseAiOutput(response.text);
      return { ...output, provider: "gemini", model };
    } catch (err) {
      controller.abort();
      throw toIntegrationError(err);
    }
  }
}

/**
 * Newer Gemini models "think" before answering, which by default can take 20+ seconds.
 * Scoring one lead is a simple classification task, so thinking is kept low:
 * much faster and cheaper, with no real loss in quality for this job.
 * Gemini 3+ uses thinkingLevel, Gemini 2.5 Flash uses thinkingBudget (0 = off).
 */
export function thinkingConfigFor(model: string): ThinkingConfig | undefined {
  const name = model.toLowerCase();
  if (/^gemini-2\.5-flash/.test(name)) return { thinkingBudget: 0 };
  if (/^gemini-([3-9]|\d{2,})/.test(name)) return { thinkingLevel: ThinkingLevel.LOW };
  return undefined; // older or unknown models: use the model default
}

/** Classifies SDK errors so the caller knows whether a retry makes sense */
export function toIntegrationError(err: unknown): IntegrationError {
  if (err instanceof IntegrationError) return err;

  if (err instanceof InvalidAiOutputError) {
    // LLM output is non deterministic, a second attempt often succeeds
    return new IntegrationError("gemini", err.message, { code: "INVALID_OUTPUT", retryable: true, cause: err });
  }

  if ((err as Error)?.name === "TimeoutError") {
    return new IntegrationError("gemini", "Gemini request timed out", { code: "TIMEOUT", retryable: true, cause: err });
  }

  if (err instanceof ApiError) {
    const status = err.status;
    if (status === 429) {
      return new IntegrationError("gemini", "Gemini rate limit or quota exceeded", { status, code: "RATE_LIMITED", retryable: true });
    }
    if (status === 503) {
      return new IntegrationError("gemini", "Gemini model is overloaded (503)", { status, code: "UPSTREAM", retryable: true });
    }
    if (status >= 500) {
      return new IntegrationError("gemini", `Gemini server error (${status})`, { status, code: "UPSTREAM", retryable: true });
    }
    if (status === 401 || status === 403) {
      return new IntegrationError("gemini", "Gemini rejected the API key", { status, code: "AUTH", retryable: false });
    }
    if (status === 404) {
      return new IntegrationError("gemini", "Gemini model not found, check GEMINI_MODEL", { status, code: "CONFIG", retryable: false });
    }
    return new IntegrationError("gemini", `Gemini request rejected (${status})`, { status, code: "BAD_REQUEST", retryable: false });
  }

  return new IntegrationError("gemini", `Gemini call failed: ${(err as Error)?.message ?? "unknown error"}`, {
    code: "NETWORK",
    retryable: true,
    cause: err,
  });
}