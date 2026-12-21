import type { NextFunction, Request, Response } from "express";
import mongoose from "mongoose";
import { logger } from "../config/logger";
import { AppError } from "../shared/AppError";

export function notFoundHandler(req: Request, _res: Response, next: NextFunction) {
  next(AppError.notFound(`Route ${req.method} ${req.path} not found`));
}

// Express recognises error handlers by their 4 arguments, so `_next` must stay.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: any, req: Request, res: Response, _next: NextFunction) {
  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({ error: { code: "BAD_REQUEST", message: "Malformed JSON body" } });
  }
  if (err?.type === "entity.too.large") {
    return res.status(413).json({ error: { code: "PAYLOAD_TOO_LARGE", message: "Request body too large" } });
  }

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) },
    });
  }

  // Mongoose level errors that slipped past Zod
  if (err instanceof mongoose.Error.CastError) {
    return res.status(400).json({ error: { code: "BAD_REQUEST", message: `Invalid value for ${err.path}` } });
  }
  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
    return res.status(400).json({ error: { code: "BAD_REQUEST", message: "Validation failed", details } });
  }

  // Unknown: log it fully on the server, reveal nothing to the client
  logger.error({ err, method: req.method, path: req.path }, "Unhandled error");
  return res.status(500).json({ error: { code: "INTERNAL", message: "Something went wrong" } });
}
