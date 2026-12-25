import type { NextFunction, Request, Response } from "express";
import { AppError } from "../errors/AppError";
import { isDev } from "../config/env";

// The last middleware in the chain. Every thrown/rejected error in the app
// ends up here — no route, service, or DB call is allowed to leak a raw
// stack trace, SQL error, or internal path to the client (spec section 28).
export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction
) {
  if (err instanceof AppError) {
    return res.status(err.status).json({
      success: false,
      code: err.code,
      message: err.message,
      details: err.details ?? undefined,
    });
  }

  // express.json() throws a SyntaxError (with a `.body` marker) for
  // malformed JSON — that's a client mistake, not a server failure, so it
  // gets the same clean 400 shape as a Zod validation error rather than
  // falling through to a 500.
  if (err instanceof SyntaxError && "body" in err) {
    return res.status(400).json({
      success: false,
      code: "VALIDATION_ERROR",
      message: "Request body is not valid JSON.",
    });
  }

  // body-parser rejects a body over the configured limit with
  // `type: "entity.too.large"`. That's also a client mistake — it deserves
  // a 413, not the 500 it would otherwise fall through to.
  const bodyParserError = err as { type?: string; status?: number };
  if (bodyParserError?.type === "entity.too.large") {
    return res.status(413).json({
      success: false,
      code: "VALIDATION_ERROR",
      message: "Request body is too large.",
    });
  }

  // Unknown/unexpected error: log internally for debugging, but never
  // expose its contents to the client.
  // eslint-disable-next-line no-console
  console.error("[unhandled error]", req.method, req.originalUrl, err);

  res.status(500).json({
    success: false,
    code: "INTERNAL_ERROR",
    message: "Something went wrong. Please try again.",
    ...(isDev && err instanceof Error ? { devDetail: err.message } : {}),
  });
}

// Catches requests to routes that don't exist — keeps 404s in the same
// consistent JSON shape as every other error.
export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({
    success: false,
    code: "NOT_FOUND",
    message: `No route: ${req.method} ${req.originalUrl}`,
  });
}
