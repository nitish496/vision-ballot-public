import { db } from "../db/client";

// Repositories that need to participate in a caller-supplied transaction
// (e.g. vote recording, which must be atomic across Vote insert + voter
// update + audit log) accept this type and default to the plain `db` handle
// when called outside a transaction.
export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0] | typeof db;
