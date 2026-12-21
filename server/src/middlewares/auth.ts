import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { AppError } from "../shared/AppError";

export const AUTH_COOKIE = "lms_token";

type TokenPayload = { sub: string; role: "admin" };

/**
 * Accepts the JWT from the httpOnly cookie (browser) or an
 * `Authorization: Bearer` header (Postman, scripts, tests).
 */
export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const bearer = header?.startsWith("Bearer ") ? header.slice(7) : undefined;
  const token: string | undefined = req.cookies?.[AUTH_COOKIE] ?? bearer;

  if (!token) return next(AppError.unauthorized());

  try {
    const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ["HS256"] }) as TokenPayload;
    req.user = { email: payload.sub, role: payload.role };
    return next();
  } catch {
    return next(AppError.unauthorized("Session expired or invalid, please sign in again"));
  }
}
