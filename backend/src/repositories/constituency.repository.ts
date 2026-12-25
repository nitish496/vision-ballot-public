import { eq } from "drizzle-orm";
import { db } from "../db/client";
import { constituencies } from "../db/schema";

export type ConstituencyRow = typeof constituencies.$inferSelect;
export type NewConstituency = typeof constituencies.$inferInsert;

export const constituencyRepository = {
  findById(id: string): ConstituencyRow | undefined {
    return db.select().from(constituencies).where(eq(constituencies.id, id)).get();
  },
  listAll(): ConstituencyRow[] {
    return db.select().from(constituencies).all();
  },
  listByDistrict(districtId: string): ConstituencyRow[] {
    return db.select().from(constituencies).where(eq(constituencies.districtId, districtId)).all();
  },
  create(data: NewConstituency): ConstituencyRow {
    return db.insert(constituencies).values(data).returning().get();
  },
};
