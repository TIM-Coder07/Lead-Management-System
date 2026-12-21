import { categoryForScore, type AnalysisResult } from "../analysis.schema";
import type { AnalysisInput } from "../prompt";
import type { AnalysisProvider } from "./provider.types";

const HIGH_INTENT = [
  "price", "pricing", "quote", "quotation", "buy", "purchase", "order", "demo", "budget",
  "contract", "invoice", "wholesale", "bulk", "urgent", "asap", "this week", "this month", "timeline", "trial",
];
const LOW_INTENT = ["student", "assignment", "research", "just looking", "curious", "job", "internship", "unsubscribe", "seo services"];

/**
 * Deterministic keyword scorer. Used when no AI key is configured or when Gemini
 * is down after retries, so every lead still gets a category instead of nothing.
 * Results are clearly marked provider "rules" in the UI and database.
 */
export class RulesProvider implements AnalysisProvider {
  readonly name = "rules" as const;

  async analyze(input: AnalysisInput): Promise<AnalysisResult> {
    const text = (input.message ?? "").toLowerCase();
    const signals: string[] = [];
    let score = 30;

    const highHits = HIGH_INTENT.filter((k) => text.includes(k));
    if (highHits.length) {
      score += Math.min(highHits.length * 10, 35);
      signals.push(`Intent keywords: ${highHits.slice(0, 4).join(", ")}`);
    }

    const lowHits = LOW_INTENT.filter((k) => text.includes(k));
    if (lowHits.length) {
      score -= 20;
      signals.push(`Low intent keywords: ${lowHits.slice(0, 3).join(", ")}`);
    }

    if (input.emailType === "business") {
      score += 15;
      signals.push(`Business email domain (${input.emailDomain})`);
    } else if (input.emailType === "disposable") {
      score -= 25;
      signals.push("Disposable email address");
    }

    if (input.company) {
      score += 10;
      signals.push(`Company provided: ${input.company}`);
    }
    if (input.hasPhone) {
      score += 5;
      signals.push("Phone number provided");
    }
    if (text.length > 0 && text.length < 20) {
      score -= 10;
      signals.push("Very short message");
    }

    score = Math.max(0, Math.min(100, Math.round(score)));
    const category = categoryForScore(score);

    return {
      category,
      score,
      summary: buildSummary(input, category),
      nextAction: NEXT_ACTION[category],
      signals: signals.slice(0, 5),
      provider: "rules",
      model: "keyword-rules-v1",
    };
  }
}

const NEXT_ACTION = {
  Hot: "Call or email within 1 business hour, confirm requirements and send pricing.",
  Warm: "Send a tailored follow up email with product info and offer a short discovery call.",
  Cold: "Add to the nurture email list and revisit if they engage again.",
} as const;

function buildSummary(input: AnalysisInput, category: string): string {
  const who = input.company ? `Lead from ${input.company}` : "Lead without a company name";
  const msg = input.message ? `wrote: "${input.message.slice(0, 120)}${input.message.length > 120 ? "..." : ""}"` : "left no message";
  return `${who} (${input.emailType} email) ${msg}. Rated ${category} by keyword rules.`.slice(0, 400);
}
