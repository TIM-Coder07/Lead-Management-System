import { ApiError, GoogleGenAI } from "@google/genai";
import { IntegrationError } from "../../../shared/AppError";
import { withTimeout } from "../../../shared/timeout";
import { aiOutputJsonSchema, InvalidAiOutputError, parseAiOutput, type AnalysisResult } from "../analysis.schema";
import { buildUserPrompt, SYSTEM_INSTRUCTION, type AnalysisInput } from "../prompt";
import type { AnalysisProvider } from "./provider.types";

type GeminiOptions = { apiKey: string; model: string; timeoutMs: number; client?: Pick<GoogleGenAI, "models"> };

/**
 * Google Gemini via the official SDK, using structured output
 * (responseMimeType + responseJsonSchema) so the model is constrained to our JSON shape.
 * The response is still validated with Zod before it is stored.
 */
export class GeminiProvider implements AnalysisProvider {
  readonly name = "gemini" as const;
  private readonly client: Pick<GoogleGenAI, "models">;

  constructor(private readonly opts: GeminiOptions) {
    this.client = opts.client ?? new GoogleGenAI({ apiKey: opts.apiKey });
  }

  async analyze(input: AnalysisInput): Promise<AnalysisResult> {
    const controller = new AbortController();

    try {
      const response = await withTimeout(
        this.client.models.generateContent({
          model: this.opts.model,
          contents: buildUserPrompt(input),
          config: {
            systemInstruction: SYSTEM_INSTRUCTION,
            responseMimeType: "application/json",
            responseJsonSchema: aiOutputJsonSchema,
            temperature: 0.2,
            maxOutputTokens: 1024,
            abortSignal: controller.signal,
          },
        }),
        this.opts.timeoutMs,
        "Gemini request",
      );

      const output = parseAiOutput(response.text);
      return { ...output, provider: "gemini", model: this.opts.model };
    } catch (err) {
      controller.abort();
      throw toIntegrationError(err);
    }
  }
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
