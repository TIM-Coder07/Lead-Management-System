import { describe, expect, it } from "vitest";
import { categoryForScore, InvalidAiOutputError, parseAiOutput } from "../../src/modules/analysis/analysis.schema";

const valid = {
  category: "Hot",
  score: 85,
  summary: "Procurement manager asking for a bulk quote for 500 units this month.",
  nextAction: "Call today and send a volume pricing sheet.",
  signals: ["asks for quote", "500 units", "this month"],
};

describe("parseAiOutput", () => {
  it("accepts a valid JSON response", () => {
    expect(parseAiOutput(JSON.stringify(valid))).toEqual(valid);
  });

  it("strips markdown code fences some models add", () => {
    expect(parseAiOutput("```json\n" + JSON.stringify(valid) + "\n```").category).toBe("Hot");
  });

  it("rejects empty output", () => {
    expect(() => parseAiOutput("")).toThrow(InvalidAiOutputError);
    expect(() => parseAiOutput(undefined)).toThrow(InvalidAiOutputError);
  });

  it("rejects non JSON output", () => {
    expect(() => parseAiOutput("This lead looks hot!")).toThrow(/not valid JSON/);
  });

  it("rejects an unknown category", () => {
    expect(() => parseAiOutput(JSON.stringify({ ...valid, category: "Lukewarm" }))).toThrow(/validation/);
  });

  it("rejects an out of range score", () => {
    expect(() => parseAiOutput(JSON.stringify({ ...valid, score: 140 }))).toThrow(/validation/);
  });

  it("rejects missing required fields", () => {
    const { nextAction: _omit, ...rest } = valid;
    expect(() => parseAiOutput(JSON.stringify(rest))).toThrow(/nextAction/);
  });

  it("corrects a category that contradicts the score band", () => {
    const out = parseAiOutput(JSON.stringify({ ...valid, category: "Cold", score: 82 }));
    expect(out.category).toBe("Hot");
  });

  it("trims over long text instead of failing", () => {
    const out = parseAiOutput(
      JSON.stringify({ ...valid, summary: "x".repeat(900), signals: ["a", "b", "c", "d", "e", "f", "g"] }),
    );
    expect(out.summary).toHaveLength(400);
    expect(out.signals).toHaveLength(5);
  });

  it("defaults signals to an empty list", () => {
    const { signals: _omit, ...rest } = valid;
    expect(parseAiOutput(JSON.stringify(rest)).signals).toEqual([]);
  });
});

describe("categoryForScore", () => {
  it.each([
    [100, "Hot"],
    [70, "Hot"],
    [69, "Warm"],
    [40, "Warm"],
    [39, "Cold"],
    [0, "Cold"],
  ])("score %i is %s", (score, category) => {
    expect(categoryForScore(score)).toBe(category);
  });
});
