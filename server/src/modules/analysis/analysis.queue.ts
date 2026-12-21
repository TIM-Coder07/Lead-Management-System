import { logger } from "../../config/logger";

type Worker = (leadId: string) => Promise<void>;

/**
 * Small in-process job queue so the API can answer immediately (lead saved, analysis "pending")
 * while the slow AI call runs in the background with limited concurrency.
 *
 * - The same lead is never processed by two workers at once.
 * - Enqueuing a lead that is already waiting is a no-op.
 * - Enqueuing a lead that is currently running schedules one more run after it finishes
 *   (needed when the lead is edited mid-analysis).
 *
 * Trade-off: jobs live in memory. Unfinished work is recovered on startup from the
 * database (analysis.status pending/processing). A multi-instance deployment would
 * swap this for BullMQ + Redis without touching the rest of the code.
 */
export class AnalysisQueue {
  private readonly waiting: string[] = [];
  private readonly running = new Set<string>();
  private idleResolvers: Array<() => void> = [];

  constructor(
    private readonly worker: Worker,
    private readonly concurrency: number,
  ) {}

  enqueue(leadId: string): void {
    if (this.waiting.includes(leadId)) return;
    this.waiting.push(leadId);
    this.pump();
  }

  get size() {
    return { waiting: this.waiting.length, running: this.running.size };
  }

  /** Resolves when nothing is waiting or running (used by tests and graceful shutdown) */
  onIdle(): Promise<void> {
    if (!this.waiting.length && !this.running.size) return Promise.resolve();
    return new Promise((resolve) => this.idleResolvers.push(resolve));
  }

  private pump(): void {
    while (this.running.size < this.concurrency) {
      const index = this.waiting.findIndex((id) => !this.running.has(id));
      if (index === -1) break;
      const [leadId] = this.waiting.splice(index, 1);
      this.run(leadId);
    }
    if (!this.waiting.length && !this.running.size) {
      this.idleResolvers.forEach((resolve) => resolve());
      this.idleResolvers = [];
    }
  }

  private run(leadId: string): void {
    this.running.add(leadId);
    this.worker(leadId)
      .catch((err) => logger.error({ err, leadId }, "Analysis job crashed"))
      .finally(() => {
        this.running.delete(leadId);
        this.pump();
      });
  }
}
