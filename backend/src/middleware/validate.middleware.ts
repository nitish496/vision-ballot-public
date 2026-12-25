import type { NextFunction, Request, Response } from "express";
import type { ZodTypeAny, ZodError } from "zod";
import { AppError } from "../errors/AppError";

interface ValidationSchemas {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
}

// On Express 4, `req.query` is a plain writable property. On Express 5 it
// became a getter-only accessor, so a direct assignment throws under strict
// mode. Writing through defineProperty when plain assignment fails keeps
// query validation working across both — otherwise the first route to use
// validate({ query }) after an Express upgrade would 500 with no obvious
// cause.
function assignParsed(req: Request, key: "query" | "params", value: unknown) {
  try {
    (req as any)[key] = value;
  } catch {
    Object.defineProperty(req, key, { value, writable: true, configurable: true, enumerable: true });
  }
}

// The single choke point every piece of client input passes through before
// it touches a controller. Nothing — body, query string, route param — is
// trusted until it has been parsed by a Zod schema. Parsed (and coerced,
// defaulted) data replaces the raw req.body/query/params so downstream code
// works with clean, typed values, never raw strings straight off the wire.
export function validate(schemas: ValidationSchemas) {
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      if (schemas.body) {
        req.body = schemas.body.parse(req.body);
      }
      if (schemas.query) {
        assignParsed(req, "query", schemas.query.parse(req.query));
      }
      if (schemas.params) {
        assignParsed(req, "params", schemas.params.parse(req.params));
      }
      next();
    } catch (err) {
      const zodErr = err as ZodError;
      if (zodErr?.issues) {
        return next(
          AppError.validation(
            "Please check your input and try again.",
            zodErr.issues.map((i) => ({ path: i.path.join("."), message: i.message }))
          )
        );
      }
      next(err);
    }
  };
}
