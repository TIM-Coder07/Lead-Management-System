import type { CookieOptions, Request, Response } from "express";
import { env } from "../../config/env";
import { AUTH_COOKIE } from "../../middlewares/auth";
import * as authService from "./auth.service";

const cookieOptions: CookieOptions = {
  httpOnly: true, // not readable from JavaScript, so XSS cannot steal the token
  secure: env.NODE_ENV === "production" || env.COOKIE_SAMESITE === "none",
  sameSite: env.COOKIE_SAMESITE,
  path: "/",
  maxAge: 8 * 60 * 60 * 1000,
};

export async function login(req: Request, res: Response) {
  const { token, user } = await authService.login(req.body);
  res.cookie(AUTH_COOKIE, token, cookieOptions);
  // Token is also returned for API clients (Postman). The browser app relies on the cookie.
  res.json({ user, token });
}

export function logout(_req: Request, res: Response) {
  res.clearCookie(AUTH_COOKIE, { ...cookieOptions, maxAge: undefined });
  res.status(204).end();
}

export function me(req: Request, res: Response) {
  res.json({ user: req.user });
}
