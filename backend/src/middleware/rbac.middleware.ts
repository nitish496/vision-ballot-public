import type { NextFunction, Request, Response } from "express";
import { AppError } from "../errors/AppError";
import type { Role } from "../types/jwt.types";

// Usage: router.post("/election/start", authenticate, requireRole("ADMIN"), ...)
// Must run after `authenticate` — relies on req.user being set.
export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(AppError.unauthenticated());
    if (!roles.includes(req.user.role)) {
      return next(AppError.forbidden("You do not have permission to access this resource."));
    }
    next();
  };
}
