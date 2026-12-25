import { eq } from "drizzle-orm";
import { db } from "../db/client";
import { pollingBooths } from "../db/schema";

export type BoothRow = typeof pollingBooths.$inferSelect;
export type NewBooth = typeof pollingBooths.$inferInsert;

export const boothRepository = {
  findById(id: string): BoothRow | undefined {
    return db.select().from(pollingBooths).where(eq(pollingBooths.id, id)).get();
  },
  findByCode(boothCode: string): BoothRow | undefined {
    return db.select().from(pollingBooths).where(eq(pollingBooths.boothCode, boothCode)).get();
  },
  listByConstituency(constituencyId: string): BoothRow[] {
    return db.select().from(pollingBooths).where(eq(pollingBooths.constituencyId, constituencyId)).all();
  },
  create(data: NewBooth): BoothRow {
    return db.insert(pollingBooths).values(data).returning().get();
  },
};
