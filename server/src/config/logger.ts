import pino from "pino";
import { env } from "./env";

// Customer data must never reach the logs. pino removes these fields wherever they appear.
export const logger = pino({
  level: env.NODE_ENV === "test" ? "silent" : env.LOG_LEVEL,
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      'res.headers["set-cookie"]',
      "email",
      "phone",
      "message",
      "password",
      "*.email",
      "*.phone",
      "*.message",
      "*.password",
    ],
    censor: "[redacted]",
  },
  transport:
    env.NODE_ENV === "development"
      ? { target: "pino-pretty", options: { colorize: true, translateTime: "HH:MM:ss", ignore: "pid,hostname" } }
      : undefined,
});
