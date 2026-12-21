import type { AnalysisResult } from "../analysis.schema";
import type { AnalysisInput } from "../prompt";

/** Any AI backend (Gemini today, OpenAI or Claude tomorrow) implements this one method. */
export interface AnalysisProvider {
  readonly name: AnalysisResult["provider"];
  analyze(input: AnalysisInput): Promise<AnalysisResult>;
}
