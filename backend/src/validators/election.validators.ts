import { z } from "zod";

export const startElectionSchema = z.object({
  name: z.string().trim().min(1).max(150).default("General Election"),
});

export const stopScopedElectionSchema = z.object({
  electionId: z.string().uuid(),
});

export const startScopedElectionSchema = z.object({
  constituencyId: z.string().uuid(),
  name: z.string().trim().min(1).max(150).default("General Election"),
});
