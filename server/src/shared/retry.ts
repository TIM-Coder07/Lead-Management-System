import { IntegrationError } from "./AppError";

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export type RetryOptions = {
  retries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  /** Decide whether an error is worth retrying. Defaults to IntegrationError.retryable */
  shouldRetry?: (err: unknown) => boolean;
  onRetry?: (err: unknown, attempt: number, delayMs: number) => void;
};

const defaultShouldRetry = (err: unknown) => err instanceof IntegrationError && err.retryable;

/**
 * Retries `fn` with exponential backoff and jitter.
 * Honors a server supplied retry delay (e.g. HTTP 429 retry_after) when the error carries one.
 */
export async function retry<T>(fn: (attempt: number) => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const { retries = 2, baseDelayMs = 500, maxDelayMs = 10000, shouldRetry = defaultShouldRetry, onRetry } = opts;

  for (let attempt = 0; ; attempt++) {
    try {
      return await fn(attempt);
    } catch (err) {
      if (attempt >= retries || !shouldRetry(err)) throw err;

      const serverDelay = err instanceof IntegrationError ? err.retryAfterMs : undefined;
      const backoff = baseDelayMs * 2 ** attempt + Math.random() * baseDelayMs;
      const delay = Math.min(serverDelay ?? backoff, maxDelayMs);

      onRetry?.(err, attempt + 1, delay);
      await sleep(delay);
    }
  }
}
