import { env, features } from "../../config/env";
import { logger } from "../../config/logger";
import { IntegrationError } from "../../shared/AppError";
import { TelegramClient } from "./telegram.client";

export type HotLeadAlert = {
  id: string;
  name: string;
  company?: string | null;
  score: number;
  summary: string;
  nextAction: string;
};

export type NotifyResult = { status: "sent" | "failed" | "skipped"; error?: string };

/** Customer text goes into Telegram HTML, so it must be escaped to avoid broken or injected markup */
export function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Message sent to the sales chat. Data minimisation: no email, phone or raw message.
 * The rep opens the dashboard link (behind login) to see contact details.
 */
export function formatHotLeadMessage(lead: HotLeadAlert, appBaseUrl: string): string {
  const link = `${appBaseUrl.replace(/\/$/, "")}/leads/${lead.id}`;
  return [
    `🔥 <b>New Hot lead</b> (score ${lead.score}/100)`,
    "",
    `<b>Name:</b> ${escapeHtml(lead.name)}`,
    `<b>Company:</b> ${escapeHtml(lead.company || "Not provided")}`,
    "",
    `<b>Summary:</b> ${escapeHtml(lead.summary)}`,
    `<b>Next action:</b> ${escapeHtml(lead.nextAction)}`,
    "",
    `<a href="${escapeHtml(link)}">Open lead</a>`,
  ].join("\n");
}

let client: TelegramClient | undefined;
const getClient = () =>
  (client ??= new TelegramClient({ botToken: env.TELEGRAM_BOT_TOKEN!, timeoutMs: env.TELEGRAM_TIMEOUT_MS }));

/** Never throws: a failed notification must not break lead processing */
export async function notifyHotLead(lead: HotLeadAlert): Promise<NotifyResult> {
  if (!features.telegramEnabled) return { status: "skipped", error: "Telegram not configured" };

  try {
    await getClient().sendMessage(env.TELEGRAM_CHAT_ID!, formatHotLeadMessage(lead, env.APP_BASE_URL));
    logger.info({ leadId: lead.id }, "Hot lead alert sent to Telegram");
    return { status: "sent" };
  } catch (err) {
    const message = err instanceof IntegrationError ? err.message : "Unexpected Telegram error";
    logger.warn({ leadId: lead.id, code: (err as IntegrationError)?.code, status: (err as IntegrationError)?.status }, message);
    return { status: "failed", error: message };
  }
}
