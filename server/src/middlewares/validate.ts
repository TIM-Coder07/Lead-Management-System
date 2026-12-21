import type { NextFunction, Request, Response } from "express";
import type { ZodType } from "zod";
import { AppError, type ErrorDetail } from "../shared/AppError";

type Schemas = { body?: ZodType; query?: ZodType; params?: ZodType };

/**
 * Validates body, query and params with Zod. The parsed value (trimmed, coerced,
 * unknown keys stripped) replaces the raw input, so controllers only see clean data.
 * Express 5 makes req.query read only, so the parsed query goes to req.validatedQuery.
 */
export const validate =
  ({ body, query, params }: Schemas) =>
  (req: Request, _res: Response, next: NextFunction) => {
    const errors: ErrorDetail[] = [];

    const run = (schema: ZodType | undefined, value: unknown, location: string, assign: (v: any) => void) => {
      if (!schema) return;
      const result = schema.safeParse(value ?? {});
      if (result.success) {
        assign(result.data);
        return;
      }
      for (const issue of result.error.issues) {
        errors.push({ field: issue.path.join(".") || location, message: issue.message });
      }
    };

    run(params, req.params, "params", (v) => (req.params = v));
    run(query, req.query, "query", (v) => (req.validatedQuery = v));
    run(body, req.body, "body", (v) => (req.body = v));

    if (errors.length) return next(AppError.badRequest("Validation failed", errors));
    return next();
  };
