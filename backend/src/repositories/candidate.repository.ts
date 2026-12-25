import { eq } from "drizzle-orm";
import { db } from "../db/client";
import { candidates } from "../db/schema";

export type CandidateRow = typeof candidates.$inferSelect;
export type NewCandidate = typeof candidates.$inferInsert;

export const candidateRepository = {
  findById(id: string): CandidateRow | undefined {
    return db.select().from(candidates).where(eq(candidates.id, id)).get();
  },
  listByConstituency(constituencyId: string): CandidateRow[] {
    return db.select().from(candidates).where(eq(candidates.constituencyId, constituencyId)).all();
  },
  create(data: NewCandidate): CandidateRow {
    return db.insert(candidates).values(data).returning().get();
  },
};
