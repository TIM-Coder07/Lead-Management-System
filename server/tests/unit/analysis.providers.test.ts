import { ApiError } from "@google/genai";
import { describe, expect, it, vi } from "vitest";
import { createAnalyzer } from "../../src/modules/analysis/analysis.service";
import { buildUserPrompt, classifyEmail, toAnalysisInput } from "../../src/modules/analysis/prompt";
import { GeminiProvider, thinkingConfigFor } from "../../src/modules/analysis/providers/gemini.provider";
import type { AnalysisProvider } from "../../src/modules/analysis/providers/provider.types";
import { RulesProvider } from "../../src/modules/analysis/providers/rules.provider";
import { IntegrationError } from "../../src/shared/AppError";

const input = toAnalysisInput({
  email: "buyer@acme-retail.com",
  phone: "+8801700000000",
  company: "Acme Retail",
  message: "We need a quote for 500 units, budget approved, delivery this month.",
  source: "web_form",
});

const goodJson = JSON.stringify({
  category: "Hot",
  score: 88,
  summary: "Retail buyer with approved budget wants 500 units delivered this month.",
  nextAction: "Call today and send a volume quote.",
  signals: ["quote for 500 units", "budget approved"],
});

const fakeGemini = (impl: () => Promise<{ text?: string }>) =>
  new GeminiProvider({
    apiKey: "fake",
    model: "gemini-test",
    timeoutMs: 1000,
    client: { models: { generateContent: vi.fn(impl) } } as any,
  });

describe("prompt / data minimisation", () => {
  it("never includes the name, full email or phone number", () => {
    const prompt = buildUserPrompt(input);
    expect(prompt).not.toContain("buyer@");
    expect(prompt).not.toContain("+8801700000000");
    expect(prompt).toContain("acme-retail.com");
    expect(prompt).toContain("<lead_message>");
  });

  it("classifies email domains", () => {
    expect(classifyEmail("a@gmail.com").type).toBe("free");
    expect(classifyEmail("a@mailinator.com").type).toBe("disposable");
    expect(classifyEmail("a@company.io").type).toBe("business");
  });
});

describe("GeminiProvider", () => {
  it("returns a validated result tagged with provider and model", async () => {
    const result = await fakeGemini(async () => ({ text: goodJson })).analyze(input);
    expect(result).toMatchObject({ category: "Hot", score: 88, provider: "gemini", model: "gemini-test" });
  });

  it("maps invalid model output to a retryable error", async () => {
    const err = await fakeGemini(async () => ({ text: "not json" })).analyze(input).catch((e) => e);
    expect(err).toBeInstanceOf(IntegrationError);
    expect(err).toMatchObject({ code: "INVALID_OUTPUT", retryable: true });
  });

  it("maps 429 to a retryable rate limit error", async () => {
    const err = await fakeGemini(async () => {
      throw new ApiError({ message: "quota", status: 429 });
    })
      .analyze(input)
      .catch((e) => e);
    expect(err).toMatchObject({ code: "RATE_LIMITED", retryable: true });
  });

  it("maps a bad API key to a non retryable error", async () => {
    const err = await fakeGemini(async () => {
      throw new ApiError({ message: "bad key", status: 403 });
    })
      .analyze(input)
      .catch((e) => e);
    expect(err).toMatchObject({ code: "AUTH", retryable: false });
  });

  it("times out a hanging request", async () => {
    const err = await fakeGemini(() => new Promise(() => {})).analyze(input).catch((e) => e);
    expect(err).toMatchObject({ code: "TIMEOUT", retryable: true });
  });
});

describe("createAnalyzer (primary + fallback)", () => {
  const fallback = new RulesProvider();

  it("uses the rules provider when no AI is configured, and says why", async () => {
    const result = await createAnalyzer({ fallback })(input);
    expect(result.provider).toBe("rules");
    expect(result.fallbackReason).toMatch(/GEMINI_API_KEY/);
  });

  it("retries retryable failures then succeeds", async () => {
    const analyze = vi
      .fn()
      .mockRejectedValueOnce(new IntegrationError("gemini", "busy", { retryable: true, retryAfterMs: 1 }))
      .mockResolvedValueOnce({ ...JSON.parse(goodJson), provider: "gemini" });
    const primary: AnalysisProvider = { name: "gemini", analyze };

    const result = await createAnalyzer({ primary, fallback })(input);
    expect(analyze).toHaveBeenCalledTimes(2);
    expect(result.provider).toBe("gemini");
  });

  it("does not retry a non retryable failure and falls back", async () => {
    const analyze = vi.fn().mockRejectedValue(new IntegrationError("gemini", "Gemini rejected the API key", { retryable: false }));
    const result = await createAnalyzer({ primary: { name: "gemini", analyze }, fallback })(input);
    expect(analyze).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ provider: "rules", fallbackReason: "Gemini rejected the API key" });
  });
});

describe("RulesProvider", () => {
  const rules = new RulesProvider();

  it("rates a clear buying request as Hot", async () => {
    expect((await rules.analyze(input)).category).toBe("Hot");
  });

  it("rates a vague free email request as Cold", async () => {
    const result = await rules.analyze(
      toAnalysisInput({ email: "kid@gmail.com", message: "hi, student here, just looking", source: "web_form" }),
    );
    expect(result.category).toBe("Cold");
  });

  it("keeps score and category consistent", async () => {
    const result = await rules.analyze(toAnalysisInput({ email: "a@corp.com", message: "Tell me about your product range" }));
    expect(result.score).toBeGreaterThanOrEqual(0);
    expect(result.score).toBeLessThanOrEqual(100);
    expect(["Hot", "Warm", "Cold"]).toContain(result.category);
  });
});

describe("thinkingConfigFor", () => {
  it("uses a low thinking level for Gemini 3+ and turns thinking off for 2.5 Flash", () => {
    expect(thinkingConfigFor("gemini-3.8-flash")).toEqual({ thinkingLevel: "LOW" });
    expect(thinkingConfigFor("gemini-2.5-flash")).toEqual({ thinkingBudget: 0 });
    expect(thinkingConfigFor("gemini-2.0-flash")).toBeUndefined();
  });
});

describe("GeminiProvider backup models", () => {
  const providerWith = (generateContent: ReturnType<typeof vi.fn>) =>
    new GeminiProvider({
      apiKey: "fake",
      model: "main-model",
      fallbackModels: ["backup-1", "backup-2"],
      timeoutMs: 1000,
      client: { models: { generateContent } } as any,
    });

  it("switches to the next model when the main one is overloaded or out of quota", async () => {
    const generateContent = vi
      .fn()
      .mockRejectedValueOnce(new ApiError({ message: "high demand", status: 503 }))
      .mockRejectedValueOnce(new ApiError({ message: "quota", status: 429 }))
      .mockResolvedValueOnce({ text: goodJson });

    const result = await providerWith(generateContent).analyze(input);
    expect(generateContent.mock.calls.map((c) => c[0].model)).toEqual(["main-model", "backup-1", "backup-2"]);
    expect(result).toMatchObject({ provider: "gemini", model: "backup-2" });
  });

  it("does not try other models when the API key is wrong", async () => {
    const generateContent = vi.fn().mockRejectedValue(new ApiError({ message: "bad key", status: 403 }));
    const err = await providerWith(generateContent).analyze(input).catch((e) => e);
    expect(generateContent).toHaveBeenCalledTimes(1);
    expect(err).toMatchObject({ code: "AUTH" });
  });

  it("throws the last error when every model fails", async () => {
    const generateContent = vi.fn().mockRejectedValue(new ApiError({ message: "high demand", status: 503 }));
    const err = await providerWith(generateContent).analyze(input).catch((e) => e);
    expect(generateContent).toHaveBeenCalledTimes(3);
    expect(err).toMatchObject({ code: "UPSTREAM", retryable: true });
  });
});