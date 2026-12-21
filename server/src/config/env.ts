import "dotenv/config";
import { z } from "zod";

// Empty strings in .env are treated as "not set"
const optional = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : undefined));

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(5000),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "silent"]).default("info"),

  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
  CLIENT_ORIGIN: z.string().default("http://localhost:5173"),
  APP_BASE_URL: z.string().default("http://localhost:5173"),

  // Auth: single admin account, password stored only as a bcrypt hash
  JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters"),
  JWT_EXPIRES_IN: z.string().default("8h"),
  COOKIE_SAMESITE: z.enum(["lax", "strict", "none"]).default("lax"),
  ADMIN_EMAIL: z.email("ADMIN_EMAIL must be a valid email"),
  ADMIN_PASSWORD_HASH: z.string().startsWith("$2", "ADMIN_PASSWORD_HASH must be a bcrypt hash (run npm run hash-password)"),

  // AI: if no key is set, the app falls back to the rule based scorer
  GEMINI_API_KEY: optional,
  GEMINI_MODEL: z.string().trim().default("gemini-2.5-flash"),
  // Backup models tried in order when the main one is overloaded, rate limited, slow or missing.
  // Each model has its own free quota. Example: gemini-2.5-flash-lite,gemini-2.0-flash
  GEMINI_FALLBACK_MODELS: z
    .string()
    .optional()
    .transform((v) => (v ? v.split(",").map((m) => m.trim()).filter(Boolean) : [])),
  AI_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
  ANALYSIS_CONCURRENCY: z.coerce.number().int().min(1).max(10).default(2),

  // Third party integration: Telegram Bot API (optional)
  TELEGRAM_BOT_TOKEN: optional,
  TELEGRAM_CHAT_ID: optional,
  TELEGRAM_TIMEOUT_MS: z.coerce.number().int().positive().default(8000),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
  console.error(`Invalid environment configuration:\n${issues}`);
  process.exit(1);
}

export const env = Object.freeze(parsed.data);
export type Env = typeof env;

export const features = Object.freeze({
  geminiEnabled: Boolean(env.GEMINI_API_KEY),
  telegramEnabled: Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID),
});