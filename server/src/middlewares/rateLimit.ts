import { rateLimit } from "express-rate-limit";
import { env } from "../config/env";

const relaxed = env.NODE_ENV === "test";
const body = (message: string) => ({ error: { code: "RATE_LIMITED", message } });

/** Brute force protection for the login endpoint */
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: relaxed ? 1000 : 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: body("Too many login attempts, try again in 15 minutes"),
});

/** The public lead form has no auth, so it is the main spam target */
export const publicFormLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: relaxed ? 1000 : 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: body("Too many submissions, try again later"),
});

/** Re-analysis costs AI quota, so it gets its own tighter limit */
export const analyzeLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: relaxed ? 1000 : 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: body("Too many analysis requests, slow down"),
});

/** General ceiling for the authenticated API */
export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: relaxed ? 10000 : 300,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: body("Too many requests"),
});
