import { and, desc, eq } from "drizzle-orm";
import { db } from "../db/client";
import { queries, queryEvents } from "../db/schema";

export type QueryRow = typeof queries.$inferSelect;
export type NewQuery = typeof queries.$inferInsert;
export type QueryEventRow = typeof queryEvents.$inferSelect;
export type NewQueryEvent = typeof queryEvents.$inferInsert;

export const queryRepository = {
  deleteWithEvents(id: string): void {
    db.transaction((tx) => {
      tx.delete(queryEvents).where(eq(queryEvents.queryId, id)).run();
      tx.delete(queries).where(eq(queries.id, id)).run();
    });
  },
  findById(id: string): QueryRow | undefined {
    return db.select().from(queries).where(eq(queries.id, id)).get();
  },
  listByAddressedLevelAndConstituency(level: number, constituencyId: string): QueryRow[] {
    return db
      .select()
      .from(queries)
      .where(and(eq(queries.addressedToLevel, level), eq(queries.constituencyId, constituencyId)))
      .orderBy(desc(queries.createdAt))
      .all();
  },
  listByAddressedLevelAndDistrict(level: number, districtId: string): QueryRow[] {
    return db
      .select()
      .from(queries)
      .where(and(eq(queries.addressedToLevel, level), eq(queries.districtId, districtId)))
      .orderBy(desc(queries.createdAt))
      .all();
  },
  listByAddressedLevel(level: number): QueryRow[] {
    return db
      .select()
      .from(queries)
      .where(eq(queries.addressedToLevel, level))
      .orderBy(desc(queries.createdAt))
      .all();
  },
  listRaisedBy(userId: string): QueryRow[] {
    return db
      .select()
      .from(queries)
      .where(eq(queries.raisedByUserId, userId))
      .orderBy(desc(queries.createdAt))
      .all();
  },
  // Used by dashboard.service for the admin console's open/resolved query
  // tiles — scoped to queries that originated in (or were raised by an
  // admin of) this constituency, regardless of which level they're
  // currently addressed to.
  countByStatus(constituencyId: string, status: QueryRow["status"]): number {
    return db
      .select()
      .from(queries)
      .where(and(eq(queries.constituencyId, constituencyId), eq(queries.status, status)))
      .all().length;
  },
  create(data: NewQuery): QueryRow {
    return db.insert(queries).values(data).returning().get();
  },
  updateAddressee(
    id: string,
    data: { addressedToLevel: number | null; status: QueryRow["status"] }
  ): QueryRow {
    return db
      .update(queries)
      .set({ addressedToLevel: data.addressedToLevel, status: data.status, updatedAt: new Date() })
      .where(eq(queries.id, id))
      .returning()
      .get();
  },
  resolve(id: string, data: { resolutionNote: string; resolvedByUserId: string }): QueryRow {
    return db
      .update(queries)
      .set({
        status: "RESOLVED",
        resolutionNote: data.resolutionNote,
        resolvedByUserId: data.resolvedByUserId,
        resolvedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(queries.id, id))
      .returning()
      .get();
  },
};

export const queryEventRepository = {
  create(data: NewQueryEvent): QueryEventRow {
    return db.insert(queryEvents).values(data).returning().get();
  },
  listByQuery(queryId: string): QueryEventRow[] {
    return db
      .select()
      .from(queryEvents)
      .where(eq(queryEvents.queryId, queryId))
      .orderBy(queryEvents.createdAt)
      .all();
  },
};
