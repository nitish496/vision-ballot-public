import { z } from "zod";

export const castVoteSchema = z.object({
  electionId: z.string().trim().min(1).max(100),
  voterId: z.string().trim().min(1, "Voter ID is required.").max(50),
  candidateId: z.string().trim().min(1, "Candidate ID is required.").max(100),
});
