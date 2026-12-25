// A single error type every layer of the app throws instead of raw Error.
// The centralized error handler (middleware/errorHandler.ts) knows how to
// turn this into a clean, consistent JSON response — internal details never
// leak to the client (see errorHandler.ts for the "unknown error" case).

export type ErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "DUPLICATE_VOTE"
  | "INVALID_ELECTION_STATE"
  | "CONFLICT"
  | "FACE_VERIFICATION_FAILED"
  | "RESULTS_NOT_AVAILABLE"
  | "INTERNAL_ERROR";

const STATUS_BY_CODE: Record<ErrorCode, number> = {
  VALIDATION_ERROR: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  DUPLICATE_VOTE: 409,
  INVALID_ELECTION_STATE: 409,
  CONFLICT: 409,
  FACE_VERIFICATION_FAILED: 401,
  RESULTS_NOT_AVAILABLE: 200, // handled as a normal payload, not an HTTP error — see results.service
  INTERNAL_ERROR: 500,
};

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly status: number;
  public readonly details?: unknown;

  constructor(code: ErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = STATUS_BY_CODE[code];
    this.details = details;
  }

  static validation(message: string, details?: unknown) {
    return new AppError("VALIDATION_ERROR", message, details);
  }
  static unauthenticated(message = "Authentication required.") {
    return new AppError("UNAUTHENTICATED", message);
  }
  static forbidden(message = "You do not have permission to do this.") {
    return new AppError("FORBIDDEN", message);
  }
  static notFound(message = "Resource not found.") {
    return new AppError("NOT_FOUND", message);
  }
  static conflict(message: string) {
    return new AppError("CONFLICT", message);
  }
}
