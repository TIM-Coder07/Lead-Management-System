import { IntegrationError } from "../../shared/AppError";
import { retry } from "../../shared/retry";
import { fetchWithTimeout } from "../../shared/timeout";

const TELEGRAM_API = "https://api.telegram.org";
const MAX_MESSAGE_LENGTH = 4096; // Telegram hard limit

type TelegramOk<T> = { ok: true; result: T };
type TelegramFail = { ok: false; error_code: number; description: string; parameters?: { retry_after?: number } };

export type TelegramClientOptions = {
  botToken: string;
  timeoutMs: number;
  retries?: number;
  fetchImpl?: typeof fetch;
};

/**
 * Minimal Telegram Bot API client.
 *
 * Auth: the bot token is part of the URL path (Telegram's design), so the URL is
 * never logged and never put in an error message.
 *
 * Error handling:
 * - 429: retried after the `retry_after` seconds Telegram sends back
 * - 5xx, timeouts, network errors: retried with exponential backoff
 * - 401 (bad token), 400 (bad chat id / bad HTML), 403 (bot blocked): not retried, they need a config fix
 */
export class TelegramClient {
  constructor(private readonly opts: TelegramClientOptions) {}

  async sendMessage(chatId: string, html: string): Promise<{ messageId: number }> {
    const text = html.length > MAX_MESSAGE_LENGTH ? `${html.slice(0, MAX_MESSAGE_LENGTH - 3)}...` : html;

    return retry(() => this.post<{ message_id: number }>("sendMessage", {
      chat_id: chatId,
      text,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
    }).then((r) => ({ messageId: r.message_id })), { retries: this.opts.retries ?? 2 });
  }

  private async post<T>(method: string, payload: unknown): Promise<T> {
    let res: Response;
    try {
      res = await fetchWithTimeout(
        `${TELEGRAM_API}/bot${this.opts.botToken}/${method}`,
        { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) },
        this.opts.timeoutMs,
        this.opts.fetchImpl,
      );
    } catch (err) {
      const timedOut = (err as Error)?.name === "TimeoutError";
      throw new IntegrationError("telegram", timedOut ? "Telegram request timed out" : "Could not reach Telegram", {
        code: timedOut ? "TIMEOUT" : "NETWORK",
        retryable: true,
      });
    }

    const body = (await res.json().catch(() => null)) as TelegramOk<T> | TelegramFail | null;

    if (res.ok && body?.ok) return body.result;

    const status = res.status;
    const description = body && !body.ok ? body.description : `HTTP ${status}`;

    if (status === 429) {
      const retryAfterSec = body && !body.ok ? body.parameters?.retry_after : undefined;
      throw new IntegrationError("telegram", "Telegram rate limit hit", {
        status,
        code: "RATE_LIMITED",
        retryable: true,
        retryAfterMs: retryAfterSec ? retryAfterSec * 1000 : undefined,
      });
    }
    if (status >= 500) {
      throw new IntegrationError("telegram", `Telegram server error: ${description}`, { status, code: "UPSTREAM", retryable: true });
    }
    if (status === 401 || status === 404) {
      // Telegram answers 404 when the token format is wrong and 401 when it is revoked
      throw new IntegrationError("telegram", "Telegram rejected the bot token", { status, code: "AUTH" });
    }
    if (status === 403) {
      throw new IntegrationError("telegram", `Bot cannot post to this chat: ${description}`, { status, code: "FORBIDDEN" });
    }
    throw new IntegrationError("telegram", `Telegram rejected the request: ${description}`, { status, code: "BAD_REQUEST" });
  }
}
