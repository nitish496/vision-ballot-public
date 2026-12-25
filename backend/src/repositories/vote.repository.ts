import { and, eq, sql } from "drizzle-orm";
import { db } from "../db/client";
import { votes } from "../db/schema";
import type { Transaction } from "./tx";

export type VoteRow = typeof votes.$inferSelect;
export type NewVote = typeof votes.$inferInsert;

export const voteRepository = {
  findByElectionAndVoter(electionId: string, voterId: string): VoteRow | undefined {
    return db
      .select()
      .from(votes)
      .where(and(eq(votes.electionId, electionId), eq(votes.voterId, voterId)))
      .get();
  },
  // Insert happens inside the caller's transaction (vote.service.ts). The
  // (electionId, voterId) unique index is the real backstop against
  // duplicate votes — this call will throw if that constraint is violated,
  // which the service layer catches and turns into a clean 409.
  create(data: NewVote, tx: Transaction = db): VoteRow {
    return tx.insert(votes).values(data).returning().get();
  },
  // DEV/DEMO ONLY — used exclusively by the development reset endpoint so a
  // demo can be run more than once. No production route reaches this; recorded
  // votes are otherwise immutable (see docs/CONVENTIONS.md).
  deleteByElection(electionId: string, tx: Transaction = db): void {
    tx.delete(votes).where(eq(votes.electionId, electionId)).run();
  },
  countByElection(electionId: string): number {
    const row = db
      .select({ count: sql<number>`count(*)` })
      .from(votes)
      .where(eq(votes.electionId, electionId))
      .get();
    return row?.count ?? 0;
  },
  countByElectionAndBooth(electionId: string, pollingBoothId: string): number {
    const row = db
      .select({ count: sql<number>`count(*)` })
      .from(votes)
      .where(and(eq(votes.electionId, electionId), eq(votes.pollingBoothId, pollingBoothId)))
      .get();
    return row?.count ?? 0;
  },
  candidateTotals(electionId: string): { candidateId: string; count: number }[] {
    return db
      .select({ candidateId: votes.candidateId, count: sql<number>`count(*)` })
      .from(votes)
      .where(eq(votes.electionId, electionId))
      .groupBy(votes.candidateId)
      .all();
  },
  boothTotals(electionId: string): { pollingBoothId: string; count: number }[] {
    return db
      .select({ pollingBoothId: votes.pollingBoothId, count: sql<number>`count(*)` })
      .from(votes)
      .where(eq(votes.electionId, electionId))
      .groupBy(votes.pollingBoothId)
      .all();
  },
};
