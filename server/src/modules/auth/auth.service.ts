import bcrypt from "bcryptjs";
import jwt, { type SignOptions } from "jsonwebtoken";
import { env } from "../../config/env";
import { AppError } from "../../shared/AppError";
import type { LoginInput } from "./auth.schema";

/**
 * Single admin account defined in .env. The password is never stored in plain text,
 * only its bcrypt hash (ADMIN_PASSWORD_HASH). bcrypt.compare runs even when the email
 * is wrong so response timing does not reveal which part failed.
 */
export async function login({ email, password }: LoginInput) {
  const emailMatches = email === env.ADMIN_EMAIL.toLowerCase();
  const passwordMatches = await bcrypt.compare(password, env.ADMIN_PASSWORD_HASH);

  if (!emailMatches || !passwordMatches) {
    throw AppError.unauthorized("Invalid email or password");
  }

  const user = { email: env.ADMIN_EMAIL.toLowerCase(), role: "admin" as const };
  const token = jwt.sign({ role: user.role }, env.JWT_SECRET, {
    subject: user.email,
    expiresIn: env.JWT_EXPIRES_IN as SignOptions["expiresIn"],
    algorithm: "HS256",
  });

  return { token, user };
}
