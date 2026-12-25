import { eq } from "drizzle-orm";
import { db } from "../db/client";
import { districts } from "../db/schema";

export type DistrictRow = typeof districts.$inferSelect;
export type NewDistrict = typeof districts.$inferInsert;

export const districtRepository = {
  findById(id: string): DistrictRow | undefined {
    return db.select().from(districts).where(eq(districts.id, id)).get();
  },
  findByCode(code: string): DistrictRow | undefined {
    return db.select().from(districts).where(eq(districts.code, code)).get();
  },
  listAll(): DistrictRow[] {
    return db.select().from(districts).all();
  },
  create(data: NewDistrict): DistrictRow {
    return db.insert(districts).values(data).returning().get();
  },
};
