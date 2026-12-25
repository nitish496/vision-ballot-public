import { eq } from "drizzle-orm";
import { db } from "../db/client";
import { users } from "../db/schema";

export type UserRow = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

export const userRepository = {
  findByUsername(username: string): UserRow | undefined {
    return db.select().from(users).where(eq(users.username, username)).get();
  },
  findById(id: string): UserRow | undefined {
    return db.select().from(users).where(eq(users.id, id)).get();
  },
  // Every officer account, for the enrollment status view. Deliberately
  // returns whole rows — the service layer decides what is safe to expose.
  listAll(): UserRow[] {
    return db.select().from(users).all();
  },
  create(data: NewUser): UserRow {
    return db.insert(users).values(data).returning().get();
  },
  // `descriptor` is stored JSON-encoded; pass null to clear a previous
  // enrollment (see faceVerification.service.ts's RESET_FACE handling).
  updateFaceDescriptor(id: string, descriptor: number[] | null): UserRow {
    return db
      .update(users)
      .set({ faceDescriptor: descriptor ? JSON.stringify(descriptor) : null })
      .where(eq(users.id, id))
      .returning()
      .get();
  },
};
