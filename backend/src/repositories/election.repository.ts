import { desc, eq } from "drizzle-orm";
import { db } from "../db/client";
import { elections } from "../db/schema";
import type { Transaction } from "./tx";

export type ElectionRow = typeof elections.$inferSelect;
export type NewElection = typeof elections.$inferInsert;
export type ElectionStatus = ElectionRow["status"];

export const electionRepository = {
  findById(id: string): ElectionRow | undefined {
    return db.select().from(elections).where(eq(elections.id, id)).get();
  },
  listAllLatestFirst(): ElectionRow[] {
    return db.select().from(elections).orderBy(desc(elections.createdAt)).all();
  },
  // "The" election for a constituency — this prototype models one active
  // election per constituency at a time, matching the spec's single-flow
  // NOT_STARTED -> IN_PROGRESS -> CLOSED model.
  findLatestByConstituency(constituencyId: string): ElectionRow | undefined {
    return db
      .select()
      .from(elections)
      .where(eq(elections.constituencyId, constituencyId))
      .orderBy(elections.createdAt)
      .all()
      .at(-1);
  },
  create(data: NewElection, tx: Transaction = db): ElectionRow {
    return tx.insert(elections).values(data).returning().get();
  },
  // DEV/DEMO ONLY — puts an election back to NOT_STARTED and clears its
  // timestamps, so the whole flow can be demonstrated again. Reached only by
  // the development reset endpoint; the normal state machine never goes
  // backwards from CLOSED.
  resetToNotStarted(id: string, tx: Transaction = db): ElectionRow {
    return tx
      .update(elections)
      .set({ status: "NOT_STARTED", startTime: null, closeTime: null, updatedAt: new Date() })
      .where(eq(elections.id, id))
      .returning()
      .get();
  },
  updateStatus(
    id: string,
    status: ElectionStatus,
    times: { startTime?: Date; closeTime?: Date },
    tx: Transaction = db
  ): ElectionRow {
    return tx
      .update(elections)
      .set({ status, ...times, updatedAt: new Date() })
      .where(eq(elections.id, id))
      .returning()
      .get();
  },
};
