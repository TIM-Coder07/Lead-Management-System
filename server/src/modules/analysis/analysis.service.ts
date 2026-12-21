import { env } from "../../config/env";
import { logger } from "../../config/logger";
import { notifyHotLead } from "../../integrations/telegram/telegram.notifier";
import { IntegrationError } from "../../shared/AppError";
import { retry } from "../../shared/retry";
import * as leadRepository from "../leads/lead.repository";
import { AnalysisQueue } from "./analysis.queue";
import type { AnalysisResult } from "./analysis.schema";
import { toAnalysisInput, type AnalysisInput } from "./prompt";
import { GeminiProvider } from "./providers/gemini.provider";
import type { AnalysisProvider } from "./providers/provider.types";
import { RulesProvider } from "./providers/rules.provider";

/**
 * Primary AI provider with retries, then the rule based scorer as a safety net.
 * Every lead ends up with a category; when the fallback was used the reason is stored.
 */
export function createAnalyzer({
  primary,
  fallback,
  retries = 2,
}: {
  primary?: AnalysisProvider;
  fallback: AnalysisProvider;
  retries?: number;
}) {
  return async function analyze(input: AnalysisInput): Promise<AnalysisResult> {
    if (!primary) {
      const result = await fallback.analyze(input);
      return { ...result, fallbackReason: "No AI provider configured (GEMINI_API_KEY is empty)" };
    }

    try {
      return await retry(() => primary.analyze(input), {
        retries,
        onRetry: (err, attempt, delayMs) =>
          logger.warn({ attempt, delayMs, code: (err as IntegrationError)?.code }, `${primary.name} failed, retrying`),
      });
    } catch (err) {
      const reason = err instanceof IntegrationError ? err.message : "AI provider failed";
      logger.error({ code: (err as IntegrationError)?.code }, `${primary.name} unavailable, using rules fallback`);
      const result = await fallback.analyze(input);
      return { ...result, fallbackReason: reason };
    }
  };
}

const analyze = createAnalyzer({
  primary: env.GEMINI_API_KEY
    ? new GeminiProvider({
        apiKey: env.GEMINI_API_KEY,
        model: env.GEMINI_MODEL,
        fallbackModels: env.GEMINI_FALLBACK_MODELS,
        timeoutMs: env.AI_TIMEOUT_MS,
      })
    : undefined,
  fallback: new RulesProvider(),
  // Each attempt already walks through every backup model, so one extra round is enough
  // and avoids burning free quota on repeated calls.
  retries: env.GEMINI_FALLBACK_MODELS.length ? 1 : 2,
});

/** Background job: analyse one lead, save the result, alert sales if it is Hot */
export async function processLead(leadId: string): Promise<void> {
  const lead = await leadRepository.claimAnalysis(leadId);
  if (!lead) return; // deleted, or already handled by another run

  const requestedAt = lead.analysis?.requestedAt ?? undefined;

  try {
    const result = await analyze(toAnalysisInput(lead));
    const saved = await leadRepository.completeAnalysis(leadId, requestedAt, result);

    if (!saved) {
      logger.info({ leadId }, "Lead changed during analysis, result discarded (a newer run is queued)");
      return;
    }

    logger.info({ leadId, category: result.category, score: result.score, provider: result.provider }, "Lead analysed");

    // Alert once per lead, the first time it becomes Hot
    if (result.category === "Hot" && saved.telegramNotification?.status !== "sent") {
      const outcome = await notifyHotLead({
        id: leadId,
        name: saved.name,
        company: saved.company,
        score: result.score,
        summary: result.summary,
        nextAction: result.nextAction,
      });
      await leadRepository.setTelegramNotification(leadId, outcome.status, outcome.error);
    }
  } catch (err) {
    logger.error({ err, leadId }, "Lead analysis failed");
    await leadRepository.failAnalysis(leadId, requestedAt, (err as Error)?.message ?? "Analysis failed");
  }
}

export const analysisQueue = new AnalysisQueue(processLead, env.ANALYSIS_CONCURRENCY);

/** Marks the lead as pending and queues it. Returns false if the lead does not exist. */
export async function scheduleAnalysis(leadId: string): Promise<boolean> {
  const requested = await leadRepository.requestAnalysis(leadId);
  if (!requested) return false;
  analysisQueue.enqueue(leadId);
  return true;
}

/** On startup, pick up analyses interrupted by a crash or restart */
export async function recoverUnfinishedAnalyses(): Promise<number> {
  await leadRepository.resetStuckProcessing();
  const ids = await leadRepository.findUnfinishedAnalysisIds();
  ids.forEach((id) => analysisQueue.enqueue(id));
  return ids.length;
}