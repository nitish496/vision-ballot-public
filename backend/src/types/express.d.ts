import type { JwtPayload } from "./jwt.types";

// Augments Express's Request with the authenticated user, set by
// middleware/auth.middleware.ts after verifying the JWT. Every controller
// reads req.user instead of trusting anything the client sent about who
// they are.
declare global {
  namespace Express {
    interface Request {
      user?: JwtPayload;
    }
  }
}

export {};
