export type ErrorDetail = { field: string; message: string };

/**
 * An expected, operational error whose message is safe to send to the client.
 * Anything else that is thrown becomes a generic 500 with details hidden.
 */
export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: ErrorDetail[] | Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
  }

  static badRequest(message: string, details?: AppError["details"]) {
    return new AppError(400, "BAD_REQUEST", message, details);
  }
  static unauthorized(message = "Authentication required") {
    return new AppError(401, "UNAUTHORIZED", message);
  }
  static notFound(message = "Resource not found") {
    return new AppError(404, "NOT_FOUND", message);
  }
  static conflict(message: string, details?: AppError["details"]) {
    return new AppError(409, "CONFLICT", message, details);
  }
  static unprocessable(message: string, details?: AppError["details"]) {
    return new AppError(422, "UNPROCESSABLE", message, details);
  }
}

/** Error from a third party service. `retryable` says whether trying again later can help. */
export class IntegrationError extends Error {
  readonly service: string;
  readonly status?: number;
  readonly code?: string;
  readonly retryable: boolean;
  readonly retryAfterMs?: number;

  constructor(
    service: string,
    message: string,
    opts: { status?: number; code?: string; retryable?: boolean; retryAfterMs?: number; cause?: unknown } = {},
  ) {
    super(message, { cause: opts.cause });
    this.name = "IntegrationError";
    this.service = service;
    this.status = opts.status;
    this.code = opts.code;
    this.retryable = opts.retryable ?? false;
    this.retryAfterMs = opts.retryAfterMs;
  }
}
