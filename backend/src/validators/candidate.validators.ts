import { z } from "zod";

export const candidateIdParamSchema = z.object({
  id: z.string().trim().min(1).max(100),
});
