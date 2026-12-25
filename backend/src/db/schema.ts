// Vision Ballot — Drizzle ORM schema (SQLite via better-sqlite3)
// Academic prototype. All data is fictional/demo data.
//
// Note on ORM choice: the spec called for Prisma, but this sandbox's network
// allowlist blocks Prisma's engine-binary download host (binaries.prisma.sh),
// so `prisma generate` cannot fetch its query engine here. Drizzle ORM runs
// directly on better-sqlite3 with no binary download step, and gives the same
// guarantees this project needs: a typed schema as the single source of
// truth, real migrations (drizzle-kit), and DB-level constraints (unique,
// foreign keys, not-null) instead of relying on application code alone.

import { sql } from "drizzle-orm";
import {
  sqliteTable,
  text,
  integer,
  uniqueIndex,
  index,
} from "drizzle-orm/sqlite-core";
import { randomUUID } from "crypto";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => randomUUID());

const timestamps = {
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
};

const updatedTimestamps = {
  ...timestamps,
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
};

export const districts = sqliteTable("districts", {
  id: id(),
  name: text("name").notNull().unique(),
  code: text("code").notNull().unique(),
  ...timestamps,
});

export const constituencies = sqliteTable(
  "constituencies",
  {
    id: id(),
    name: text("name").notNull().unique(),
    districtId: text("district_id")
      .notNull()
      .references(() => districts.id),
    ...timestamps,
  },
  (t) => ({
    districtIdx: index("constituencies_district_idx").on(t.districtId),
  })
);

export const pollingBooths = sqliteTable(
  "polling_booths",
  {
    id: id(),
    boothCode: text("booth_code").notNull().unique(),
    name: text("name").notNull(),
    constituencyId: text("constituency_id")
      .notNull()
      .references(() => constituencies.id),
    location: text("location").notNull(),
    ...timestamps,
  },
  (t) => ({
    constituencyIdx: index("polling_booths_constituency_idx").on(t.constituencyId),
  })
);

export const users = sqliteTable(
  "users",
  {
    id: id(),
    username: text("username").notNull().unique(),
    passwordHash: text("password_hash").notNull(),
    role: text("role", {
      enum: [
        "ADMIN",
        "BOOTH_OFFICER",
        "DISTRICT_ELECTION_OFFICER",
        "STATE_ADMIN_ELECTION_OFFICER",
      ],
    }).notNull(),
    name: text("name").notNull(),
    faceReferenceImage: text("face_reference_image"),
    // Real, camera-based face recognition (see faceVerification.service.ts).
    // JSON-encoded array of 128 floats — the face descriptor from the
    // FIRST successful live capture through the camera, stored as this
    // officer's reference. Null until they've verified with a camera at
    // least once; the simulated demo check (faceReferenceImage above)
    // keeps working independently of this for anyone without a camera.
    faceDescriptor: text("face_descriptor"),
    constituencyId: text("constituency_id")
      .notNull()
      .references(() => constituencies.id),
    boothId: text("booth_id").references(() => pollingBooths.id),
    // Only meaningful for DISTRICT_ELECTION_OFFICER — scopes which
    // district's Level-2 queries they can see/act on. Null for every other
    // role, including ADMIN/BOOTH_OFFICER/STATE_ADMIN_ELECTION_OFFICER
    // (the state officer's scope is global, so it needs no district).
    districtId: text("district_id").references(() => districts.id),
    ...updatedTimestamps,
  },
  (t) => ({
    constituencyIdx: index("users_constituency_idx").on(t.constituencyId),
    boothIdx: index("users_booth_idx").on(t.boothId),
    districtIdx: index("users_district_idx").on(t.districtId),
  })
);

export const voters = sqliteTable(
  "voters",
  {
    id: id(),
    voterId: text("voter_id").notNull().unique(),
    name: text("name").notNull(),
    age: integer("age").notNull(),
    constituencyId: text("constituency_id")
      .notNull()
      .references(() => constituencies.id),
    pollingBoothId: text("polling_booth_id")
      .notNull()
      .references(() => pollingBooths.id),
    faceReferenceImage: text("face_reference_image"),
    // Real face recognition for voters (see services/faceEnrollment.service.ts).
    // JSON-encoded array of 128 floats — the averaged face-api.js descriptor
    // computed from the reference photo(s) an administrator enrolled for this
    // voter. Deliberately stores ONLY the descriptor, never the photo: a
    // descriptor can be compared but not turned back into a face, so an
    // export or a leak of this table doesn't leak anyone's photograph.
    // NULL = not enrolled yet; in FACE_MODE=strict such a voter cannot be
    // face-verified at the booth and must be enrolled first.
    faceDescriptor: text("face_descriptor"),
    registered: integer("registered", { mode: "boolean" }).notNull().default(true),
    hasVoted: integer("has_voted", { mode: "boolean" }).notNull().default(false),
    ...updatedTimestamps,
  },
  (t) => ({
    constituencyIdx: index("voters_constituency_idx").on(t.constituencyId),
    boothIdx: index("voters_booth_idx").on(t.pollingBoothId),
  })
);

export const candidates = sqliteTable(
  "candidates",
  {
    id: id(),
    name: text("name").notNull(),
    symbol: text("symbol").notNull(),
    description: text("description"),
    constituencyId: text("constituency_id")
      .notNull()
      .references(() => constituencies.id),
    ...updatedTimestamps,
  },
  (t) => ({
    constituencyIdx: index("candidates_constituency_idx").on(t.constituencyId),
  })
);

export const elections = sqliteTable(
  "elections",
  {
    id: id(),
    name: text("name").notNull(),
    constituencyId: text("constituency_id")
      .notNull()
      .references(() => constituencies.id),
    status: text("status", { enum: ["NOT_STARTED", "IN_PROGRESS", "CLOSED"] })
      .notNull()
      .default("NOT_STARTED"),
    startTime: integer("start_time", { mode: "timestamp_ms" }),
    closeTime: integer("close_time", { mode: "timestamp_ms" }),
    ...updatedTimestamps,
  },
  (t) => ({
    constituencyIdx: index("elections_constituency_idx").on(t.constituencyId),
  })
);

export const votes = sqliteTable(
  "votes",
  {
    id: id(),
    electionId: text("election_id")
      .notNull()
      .references(() => elections.id),
    voterId: text("voter_id")
      .notNull()
      .references(() => voters.id),
    candidateId: text("candidate_id")
      .notNull()
      .references(() => candidates.id),
    pollingBoothId: text("polling_booth_id")
      .notNull()
      .references(() => pollingBooths.id),
    constituencyId: text("constituency_id")
      .notNull()
      .references(() => constituencies.id),
    timestamp: integer("timestamp", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => ({
    // Mandatory: a voter can cast at most one vote per election.
    // Enforced at the database level via a unique index, not just app code.
    oneVotePerElection: uniqueIndex("votes_election_voter_unique").on(
      t.electionId,
      t.voterId
    ),
    candidateIdx: index("votes_election_candidate_idx").on(t.electionId, t.candidateId),
    boothIdx: index("votes_election_booth_idx").on(t.electionId, t.pollingBoothId),
  })
);

// 4-level query escalation hierarchy:
//   Level 4 = BOOTH_OFFICER, Level 3 = ADMIN ("Station Administrator"),
//   Level 2 = DISTRICT_ELECTION_OFFICER, Level 1 = STATE_ADMIN_ELECTION_OFFICER.
// Above Level 1 is the (unimplemented) Technical Team — a terminal
// escalation, not a real login. See src/constants/roleLevel.ts for the
// role<->level mapping every service function keys off.
export const queries = sqliteTable(
  "queries",
  {
    id: id(),
    raisedByUserId: text("raised_by_user_id")
      .notNull()
      .references(() => users.id),
    // Denormalized on purpose (CONVENTIONS.md normally frowns on this): the
    // raiser's role at the moment they raised the query, so the audit trail
    // and scoping logic never depend on a users row that could later change
    // role or be deleted.
    raisedByRole: text("raised_by_role", {
      enum: ["ADMIN", "BOOTH_OFFICER", "DISTRICT_ELECTION_OFFICER", "STATE_ADMIN_ELECTION_OFFICER"],
    }).notNull(),
    originLevel: integer("origin_level").notNull(), // 4|3|2|1
    // Null once escalated to the Technical Team — there is no Level 0 row.
    addressedToLevel: integer("addressed_to_level"),
    // Set only when a Level 4 officer raises it.
    boothId: text("booth_id").references(() => pollingBooths.id),
    // Set for Level 4/3-raised queries so Level 3/2 scoping works, and kept
    // stable as the query is forwarded up the chain (it always reflects
    // where the query originated, not who currently holds it).
    constituencyId: text("constituency_id").references(() => constituencies.id),
    // Set once known (derived from constituencyId, or directly for a
    // Level 2-raised query) so Level 2 scoping works.
    districtId: text("district_id").references(() => districts.id),
    voterId: text("voter_id").references(() => voters.id),
    issue: text("issue").notNull(),
    description: text("description").notNull(),
    status: text("status", { enum: ["OPEN", "RESOLVED", "ESCALATED_TO_TECH"] })
      .notNull()
      .default("OPEN"),
    resolutionNote: text("resolution_note"),
    resolvedByUserId: text("resolved_by_user_id").references(() => users.id),
    resolvedAt: integer("resolved_at", { mode: "timestamp_ms" }),
    ...updatedTimestamps,
  },
  (t) => ({
    boothIdx: index("queries_booth_idx").on(t.boothId),
    constituencyIdx: index("queries_constituency_idx").on(t.constituencyId),
    districtIdx: index("queries_district_idx").on(t.districtId),
    statusIdx: index("queries_status_idx").on(t.status),
    addressedToLevelIdx: index("queries_addressed_to_level_idx").on(t.addressedToLevel),
    raisedByIdx: index("queries_raised_by_idx").on(t.raisedByUserId),
  })
);

// Full audit trail for a query: one row per state change (raised, each
// forward, resolution, or terminal escalation to the Technical Team) — this
// is what the "View Timeline" UI renders, not just the query's current state.
export const queryEvents = sqliteTable(
  "query_events",
  {
    id: id(),
    queryId: text("query_id")
      .notNull()
      .references(() => queries.id),
    type: text("type", { enum: ["RAISED", "FORWARDED", "RESOLVED", "ESCALATED_TO_TECH"] }).notNull(),
    byUserId: text("by_user_id")
      .notNull()
      .references(() => users.id),
    byRole: text("by_role", {
      enum: ["ADMIN", "BOOTH_OFFICER", "DISTRICT_ELECTION_OFFICER", "STATE_ADMIN_ELECTION_OFFICER"],
    }).notNull(),
    fromLevel: integer("from_level"),
    toLevel: integer("to_level"),
    note: text("note"),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => ({
    queryIdx: index("query_events_query_idx").on(t.queryId),
  })
);

export const auditLogs = sqliteTable(
  "audit_logs",
  {
    id: id(),
    userId: text("user_id").references(() => users.id),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id"),
    // JSON-encoded string; never store passwords or biometric data here.
    metadata: text("metadata"),
    timestamp: integer("timestamp", { mode: "timestamp_ms" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => ({
    actionIdx: index("audit_logs_action_idx").on(t.action),
    timestampIdx: index("audit_logs_timestamp_idx").on(t.timestamp),
  })
);
