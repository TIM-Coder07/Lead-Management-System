import "express-serve-static-core";

declare module "express-serve-static-core" {
  interface Request {
    /** Set by requireAuth */
    user?: { email: string; role: "admin" };
    /** Parsed and coerced query string, set by validate({ query }) */
    validatedQuery?: unknown;
  }
}
