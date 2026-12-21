import { describe, expect, it, vi } from "vitest";
import { TelegramClient } from "../../src/integrations/telegram/telegram.client";
import { escapeHtml, formatHotLeadMessage } from "../../src/integrations/telegram/telegram.notifier";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const ok = () => json(200, { ok: true, result: { message_id: 42 } });

const makeClient = (fetchImpl: typeof fetch) =>
  new TelegramClient({ botToken: "123:SECRET", timeoutMs: 200, retries: 2, fetchImpl });

describe("TelegramClient", () => {
  it("sends a message", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(ok());
    await expect(makeClient(fetchImpl).sendMessage("-100", "hi")).resolves.toEqual({ messageId: 42 });

    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://api.telegram.org/bot123:SECRET/sendMessage");
    expect(JSON.parse(init.body)).toMatchObject({ chat_id: "-100", text: "hi", parse_mode: "HTML" });
  });

  it("waits for retry_after on 429 and then succeeds", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(json(429, { ok: false, error_code: 429, description: "Too Many Requests", parameters: { retry_after: 0.01 } }))
      .mockResolvedValueOnce(ok());
    await expect(makeClient(fetchImpl).sendMessage("-100", "hi")).resolves.toEqual({ messageId: 42 });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("retries 5xx errors", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(json(502, { ok: false, error_code: 502, description: "Bad Gateway" }))
      .mockResolvedValueOnce(ok());
    await makeClient(fetchImpl).sendMessage("-100", "hi");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("does not retry an invalid token and never leaks it", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(401, { ok: false, error_code: 401, description: "Unauthorized" }));
    const err = await makeClient(fetchImpl).sendMessage("-100", "hi").catch((e) => e);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(err).toMatchObject({ code: "AUTH", retryable: false });
    expect(String(err.message)).not.toContain("SECRET");
  });

  it("reports a wrong chat id as a non retryable bad request", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(400, { ok: false, error_code: 400, description: "Bad Request: chat not found" }));
    const err = await makeClient(fetchImpl).sendMessage("-100", "hi").catch((e) => e);
    expect(err).toMatchObject({ code: "BAD_REQUEST", retryable: false });
    expect(err.message).toMatch(/chat not found/);
  });

  it("gives up after retries on network errors", async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    const err = await makeClient(fetchImpl).sendMessage("-100", "hi").catch((e) => e);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(err).toMatchObject({ code: "NETWORK" });
  });

  it("handles a non JSON error body", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response("<html>oops</html>", { status: 400 }));
    const err = await makeClient(fetchImpl).sendMessage("-100", "hi").catch((e) => e);
    expect(err).toMatchObject({ code: "BAD_REQUEST" });
  });

  it("truncates messages over Telegram's 4096 character limit", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(ok());
    await makeClient(fetchImpl).sendMessage("-100", "x".repeat(5000));
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body).text).toHaveLength(4096);
  });
});

describe("hot lead message", () => {
  it("escapes customer supplied HTML", () => {
    expect(escapeHtml("<b>Tom & Co</b>")).toBe("&lt;b&gt;Tom &amp; Co&lt;/b&gt;");
  });

  it("includes the summary and link but no contact details", () => {
    const text = formatHotLeadMessage(
      { id: "abc", name: "Jane <script>", company: "Acme", score: 90, summary: "Wants 500 units", nextAction: "Call now" },
      "https://app.example.com/",
    );
    expect(text).toContain("Jane &lt;script&gt;");
    expect(text).toContain("https://app.example.com/leads/abc");
    expect(text).not.toMatch(/@|phone/i);
  });
});
