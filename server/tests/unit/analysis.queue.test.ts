import { describe, expect, it } from "vitest";
import { AnalysisQueue } from "../../src/modules/analysis/analysis.queue";

const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));

describe("AnalysisQueue", () => {
  it("respects the concurrency limit", async () => {
    let active = 0;
    let peak = 0;
    const queue = new AnalysisQueue(async () => {
      active++;
      peak = Math.max(peak, active);
      await tick(10);
      active--;
    }, 2);

    ["a", "b", "c", "d", "e"].forEach((id) => queue.enqueue(id));
    await queue.onIdle();
    expect(peak).toBe(2);
  });

  it("ignores duplicates that are still waiting", async () => {
    const seen: string[] = [];
    const queue = new AnalysisQueue(async (id) => {
      seen.push(id);
      await tick();
    }, 1);

    queue.enqueue("a");
    queue.enqueue("b");
    queue.enqueue("b");
    await queue.onIdle();
    expect(seen).toEqual(["a", "b"]);
  });

  it("never runs the same lead twice at once, but runs it again afterwards", async () => {
    let running = 0;
    let overlap = false;
    let runs = 0;
    const queue = new AnalysisQueue(async () => {
      running++;
      if (running > 1) overlap = true;
      runs++;
      await tick(10);
      running--;
    }, 3);

    queue.enqueue("a");
    await tick(1);
    queue.enqueue("a"); // lead edited while being analysed
    await queue.onIdle();

    expect(overlap).toBe(false);
    expect(runs).toBe(2);
  });

  it("keeps going after a job throws", async () => {
    const done: string[] = [];
    const queue = new AnalysisQueue(async (id) => {
      if (id === "bad") throw new Error("boom");
      done.push(id);
    }, 1);

    queue.enqueue("bad");
    queue.enqueue("good");
    await queue.onIdle();
    expect(done).toEqual(["good"]);
  });
});
