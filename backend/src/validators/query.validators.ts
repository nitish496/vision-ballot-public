import { z } from "zod";

// One schema for POST /api/queries regardless of role — the server always
// derives WHO is raising and WHERE it's addressed from the JWT
// (query.service.raiseQuery), never from the request body. The client only
// ever supplies the free-text content and, optionally, a voter ID.
export const raiseQuerySchema = z.object({
  issue: z.string().trim().min(1, "Issue is required.").max(150),
  description: z.string().trim().min(1, "Description is required.").max(2000),
  voterId: z.string().trim().min(1).max(100).optional(),
});

export const forwardQuerySchema = z.object({
  note: z.string().trim().max(2000).optional(),
});

export const resolveQuerySchema = z.object({
  resolutionNote: z.string().trim().min(1, "Resolution note is required.").max(2000),
});

export const queryIdParamSchema = z.object({
  id: z.string().trim().min(1).max(100),
});
