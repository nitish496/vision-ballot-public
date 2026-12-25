import { and, eq, sql } from "drizzle-orm";
import { db } from "../db/client";
import { voters } from "../db/schema";
import type { Transaction } from "./tx";

export type VoterRow = typeof voters.$inferSelect;
export type NewVoter = typeof voters.$inferInsert;

export const voterRepository = {
  findByVoterId(voterId: string): VoterRow | undefined {
    return db.select().from(voters).where(eq(voters.voterId, voterId)).get();
  },
  findById(id: string): VoterRow | undefined {
    return db.select().from(voters).where(eq(voters.id, id)).get();
  },
  listByConstituency(constituencyId: string): VoterRow[] {
    return db.select().from(voters).where(eq(voters.constituencyId, constituencyId)).all();
  },
  listByBooth(pollingBoothId: string): VoterRow[] {
    return db.select().from(voters).where(eq(voters.pollingBoothId, pollingBoothId)).all();
  },
  // Turnout is votes / *eligible* voters. An unregistered voter can never
  // cast a vote, so counting them in the denominator understates turnout
  // and makes "total registered voters" a lie. These two are what the
  // dashboards, results, and exports must use.
  countRegisteredByConstituency(constituencyId: string): number {
    const row = db
      .select({ count: sql<number>`count(*)` })
      .from(voters)
      .where(and(eq(voters.constituencyId, constituencyId), eq(voters.registered, true)))
      .get();
    return row?.count ?? 0;
  },
  countRegisteredByBooth(pollingBoothId: string): number {
    const row = db
      .select({ count: sql<number>`count(*)` })
      .from(voters)
      .where(and(eq(voters.pollingBoothId, pollingBoothId), eq(voters.registered, true)))
      .get();
    return row?.count ?? 0;
  },
  // Face enrollment (see services/faceEnrollment.service.ts). Stored
  // JSON-encoded; pass null to clear an enrollment so it can be redone.
  updateFaceDescriptor(id: string, descriptor: number[] | null): VoterRow {
    return db
      .update(voters)
      .set({
        faceDescriptor: descriptor ? JSON.stringify(descriptor) : null,
        updatedAt: new Date(),
      })
      .where(eq(voters.id, id))
      .returning()
      .get();
  },
  create(data: NewVoter): VoterRow {
    return db.insert(voters).values(data).returning().get();
  },
  // DEV/DEMO ONLY — clears the hasVoted flag for a whole constituency so the
  // demo flow can be replayed. Only the development reset endpoint calls this.
  resetHasVotedByConstituency(constituencyId: string, tx: Transaction = db): void {
    tx.update(voters)
      .set({ hasVoted: false, updatedAt: new Date() })
      .where(eq(voters.constituencyId, constituencyId))
      .run();
  },
  // Accepts an optional transaction handle so vote recording can mark the
  // voter inside the same atomic transaction as the Vote insert + audit log.
  markVoted(id: string, tx: Transaction = db): VoterRow {
    return tx
      .update(voters)
      .set({ hasVoted: true, updatedAt: new Date() })
      .where(eq(voters.id, id))
      .returning()
      .get();
  },
};
