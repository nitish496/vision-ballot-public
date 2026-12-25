import { db } from "../db/client";
import { auditLogs } from "../db/schema";
import type { Transaction } from "./tx";

export type NewAuditLog = typeof auditLogs.$inferInsert;

export const auditLogRepository = {
  // Accepts a transaction handle so an audit entry for a vote is written
  // atomically with the vote itself (spec section 14/25) — never a vote
  // that exists without its audit trail, or vice versa.
  create(data: NewAuditLog, tx: Transaction = db) {
    return tx.insert(auditLogs).values(data).returning().get();
  },
  listAll() {
    return db.select().from(auditLogs).all();
  },
};
