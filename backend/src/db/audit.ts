// Database integrity audit — "official database cleaner" pass.
//
// Run with: npm run db:audit
//
// This does more than SQLite's own PRAGMA checks: it also looks for
// logically inconsistent data that no foreign key or unique constraint can
// catch on its own (a voter marked hasVoted with no matching Vote row, an
// election with a startTime but still NOT_STARTED, etc.). Exits non-zero if
// anything is found, so it can gate CI or a pre-demo checklist.
import { rawSqlite } from "./client";

interface Finding {
  severity: "ERROR" | "WARN";
  check: string;
  detail: string;
}

const findings: Finding[] = [];
function report(severity: Finding["severity"], check: string, detail: string) {
  findings.push({ severity, check, detail });
}

function run() {
  console.log("Vision Ballot database audit");
  console.log("=========================\n");

  // 1. SQLite's own structural integrity check.
  const integrity = rawSqlite.pragma("integrity_check") as { integrity_check: string }[];
  if (integrity.length !== 1 || integrity[0].integrity_check !== "ok") {
    report("ERROR", "sqlite.integrity_check", JSON.stringify(integrity));
  }

  // 2. Foreign key violations — this should always be empty since
  // `PRAGMA foreign_keys = ON` is set on every connection (src/db/client.ts),
  // but a database written by an older version of this app, or edited by
  // hand, could still violate it. Checking explicitly rather than assuming.
  const fkViolations = rawSqlite.pragma("foreign_key_check") as unknown[];
  if (fkViolations.length > 0) {
    report("ERROR", "sqlite.foreign_key_check", `${fkViolations.length} violation(s): ${JSON.stringify(fkViolations)}`);
  }

  // 3. Orphaned rows — a second, independent check of the same thing
  // foreign_key_check covers, phrased as explicit queries so the *meaning*
  // of each relationship is visible here rather than trusted blindly.
  const orphanChecks: { name: string; sql: string }[] = [
    {
      name: "polling_booths.constituency_id -> constituencies",
      sql: `SELECT pb.id FROM polling_booths pb LEFT JOIN constituencies c ON c.id = pb.constituency_id WHERE c.id IS NULL`,
    },
    {
      name: "users.constituency_id -> constituencies",
      sql: `SELECT u.id FROM users u LEFT JOIN constituencies c ON c.id = u.constituency_id WHERE c.id IS NULL`,
    },
    {
      name: "users.booth_id -> polling_booths (nullable)",
      sql: `SELECT u.id FROM users u LEFT JOIN polling_booths pb ON pb.id = u.booth_id WHERE u.booth_id IS NOT NULL AND pb.id IS NULL`,
    },
    {
      name: "voters.constituency_id -> constituencies",
      sql: `SELECT v.id FROM voters v LEFT JOIN constituencies c ON c.id = v.constituency_id WHERE c.id IS NULL`,
    },
    {
      name: "voters.polling_booth_id -> polling_booths",
      sql: `SELECT v.id FROM voters v LEFT JOIN polling_booths pb ON pb.id = v.polling_booth_id WHERE pb.id IS NULL`,
    },
    {
      name: "candidates.constituency_id -> constituencies",
      sql: `SELECT ca.id FROM candidates ca LEFT JOIN constituencies c ON c.id = ca.constituency_id WHERE c.id IS NULL`,
    },
    {
      name: "elections.constituency_id -> constituencies",
      sql: `SELECT e.id FROM elections e LEFT JOIN constituencies c ON c.id = e.constituency_id WHERE c.id IS NULL`,
    },
    {
      name: "votes.election_id -> elections",
      sql: `SELECT vo.id FROM votes vo LEFT JOIN elections e ON e.id = vo.election_id WHERE e.id IS NULL`,
    },
    {
      name: "votes.voter_id -> voters",
      sql: `SELECT vo.id FROM votes vo LEFT JOIN voters v ON v.id = vo.voter_id WHERE v.id IS NULL`,
    },
    {
      name: "votes.candidate_id -> candidates",
      sql: `SELECT vo.id FROM votes vo LEFT JOIN candidates ca ON ca.id = vo.candidate_id WHERE ca.id IS NULL`,
    },
    {
      name: "queries.booth_id -> polling_booths (nullable)",
      sql: `SELECT q.id FROM queries q LEFT JOIN polling_booths pb ON pb.id = q.booth_id WHERE q.booth_id IS NOT NULL AND pb.id IS NULL`,
    },
    {
      name: "queries.constituency_id -> constituencies (nullable)",
      sql: `SELECT q.id FROM queries q LEFT JOIN constituencies c ON c.id = q.constituency_id WHERE q.constituency_id IS NOT NULL AND c.id IS NULL`,
    },
    {
      name: "queries.district_id -> districts (nullable)",
      sql: `SELECT q.id FROM queries q LEFT JOIN districts d ON d.id = q.district_id WHERE q.district_id IS NOT NULL AND d.id IS NULL`,
    },
    {
      name: "queries.raised_by_user_id -> users",
      sql: `SELECT q.id FROM queries q LEFT JOIN users u ON u.id = q.raised_by_user_id WHERE u.id IS NULL`,
    },
    {
      name: "queries.resolved_by_user_id -> users (nullable)",
      sql: `SELECT q.id FROM queries q LEFT JOIN users u ON u.id = q.resolved_by_user_id WHERE q.resolved_by_user_id IS NOT NULL AND u.id IS NULL`,
    },
    {
      name: "query_events.query_id -> queries",
      sql: `SELECT qe.id FROM query_events qe LEFT JOIN queries q ON q.id = qe.query_id WHERE q.id IS NULL`,
    },
    {
      name: "query_events.by_user_id -> users",
      sql: `SELECT qe.id FROM query_events qe LEFT JOIN users u ON u.id = qe.by_user_id WHERE u.id IS NULL`,
    },
    {
      name: "constituencies.district_id -> districts",
      sql: `SELECT c.id FROM constituencies c LEFT JOIN districts d ON d.id = c.district_id WHERE d.id IS NULL`,
    },
    {
      name: "users.district_id -> districts (nullable)",
      sql: `SELECT u.id FROM users u LEFT JOIN districts d ON d.id = u.district_id WHERE u.district_id IS NOT NULL AND d.id IS NULL`,
    },
  ];
  for (const { name, sql } of orphanChecks) {
    const rows = rawSqlite.prepare(sql).all();
    if (rows.length > 0) {
      report("ERROR", `orphan:${name}`, `${rows.length} orphaned row(s)`);
    }
  }

  // 4. Uniqueness that MUST hold — re-checked explicitly even though DB
  // constraints enforce it, as a belt-and-braces confirmation the schema
  // is doing its job.
  const uniquenessChecks = [
    { name: "voters.voter_id", sql: `SELECT voter_id, COUNT(*) c FROM voters GROUP BY voter_id HAVING c > 1` },
    { name: "users.username", sql: `SELECT username, COUNT(*) c FROM users GROUP BY username HAVING c > 1` },
    { name: "polling_booths.booth_code", sql: `SELECT booth_code, COUNT(*) c FROM polling_booths GROUP BY booth_code HAVING c > 1` },
    { name: "districts.code", sql: `SELECT code, COUNT(*) c FROM districts GROUP BY code HAVING c > 1` },
    {
      name: "votes.(election_id,voter_id) — the duplicate-vote guarantee",
      sql: `SELECT election_id, voter_id, COUNT(*) c FROM votes GROUP BY election_id, voter_id HAVING c > 1`,
    },
  ];
  for (const { name, sql } of uniquenessChecks) {
    const rows = rawSqlite.prepare(sql).all();
    if (rows.length > 0) {
      report("ERROR", `duplicate:${name}`, `${rows.length} duplicate group(s): ${JSON.stringify(rows)}`);
    }
  }

  // 5. Logical consistency — data that no constraint can express but that
  // must still hold for the app's own invariants to be true.
  const votedWithoutVoteRow = rawSqlite
    .prepare(
      `SELECT v.id FROM voters v
       WHERE v.has_voted = 1
       AND NOT EXISTS (SELECT 1 FROM votes vo WHERE vo.voter_id = v.id)`
    )
    .all();
  if (votedWithoutVoteRow.length > 0) {
    report(
      "ERROR",
      "consistency:hasVoted-without-vote",
      `${votedWithoutVoteRow.length} voter(s) marked hasVoted=true with no matching Vote row — the transactional guarantee in vote.service was bypassed somewhere`
    );
  }

  const votedFlagMissing = rawSqlite
    .prepare(
      `SELECT vo.voter_id FROM votes vo
       JOIN voters v ON v.id = vo.voter_id
       WHERE v.has_voted = 0`
    )
    .all();
  if (votedFlagMissing.length > 0) {
    report(
      "ERROR",
      "consistency:vote-without-hasVoted",
      `${votedFlagMissing.length} Vote row(s) exist for a voter still marked hasVoted=false`
    );
  }

  const electionTimestampMismatch = rawSqlite
    .prepare(
      `SELECT id, status, start_time, close_time FROM elections
       WHERE (status = 'NOT_STARTED' AND (start_time IS NOT NULL OR close_time IS NOT NULL))
          OR (status = 'IN_PROGRESS' AND (start_time IS NULL OR close_time IS NOT NULL))
          OR (status = 'CLOSED' AND (start_time IS NULL OR close_time IS NULL))`
    )
    .all();
  if (electionTimestampMismatch.length > 0) {
    report(
      "ERROR",
      "consistency:election-timestamps",
      `${electionTimestampMismatch.length} election(s) with a status/timestamp combination that shouldn't be reachable: ${JSON.stringify(electionTimestampMismatch)}`
    );
  }

  const voteConstituencyMismatch = rawSqlite
    .prepare(
      `SELECT vo.id FROM votes vo
       JOIN voters v ON v.id = vo.voter_id
       JOIN candidates ca ON ca.id = vo.candidate_id
       WHERE vo.constituency_id != v.constituency_id OR vo.constituency_id != ca.constituency_id`
    )
    .all();
  if (voteConstituencyMismatch.length > 0) {
    report(
      "ERROR",
      "consistency:vote-constituency-mismatch",
      `${voteConstituencyMismatch.length} vote(s) where the recorded constituency doesn't match the voter's or candidate's constituency`
    );
  }

  const boothConstituencyMismatch = rawSqlite
    .prepare(
      `SELECT v.id FROM voters v
       JOIN polling_booths pb ON pb.id = v.polling_booth_id
       WHERE v.constituency_id != pb.constituency_id`
    )
    .all();
  if (boothConstituencyMismatch.length > 0) {
    report(
      "ERROR",
      "consistency:voter-booth-constituency-mismatch",
      `${boothConstituencyMismatch.length} voter(s) assigned to a booth outside their own constituency`
    );
  }

  const officerBoothConstituencyMismatch = rawSqlite
    .prepare(
      `SELECT u.id FROM users u
       JOIN polling_booths pb ON pb.id = u.booth_id
       WHERE u.role = 'BOOTH_OFFICER' AND u.constituency_id != pb.constituency_id`
    )
    .all();
  if (officerBoothConstituencyMismatch.length > 0) {
    report(
      "ERROR",
      "consistency:officer-booth-constituency-mismatch",
      `${officerBoothConstituencyMismatch.length} booth officer(s) assigned to a booth outside their own constituency`
    );
  }

  const officerWithoutBooth = rawSqlite
    .prepare(`SELECT id, username FROM users WHERE role = 'BOOTH_OFFICER' AND booth_id IS NULL`)
    .all();
  if (officerWithoutBooth.length > 0) {
    report(
      "WARN",
      "consistency:officer-without-booth",
      `${officerWithoutBooth.length} booth officer(s) with no booth assigned — they cannot verify voters or vote: ${JSON.stringify(officerWithoutBooth)}`
    );
  }

  // 5b. Query-hierarchy consistency — a reachable state that would
  // otherwise silently corrupt the escalation chain.
  const queryLevelShapeMismatch = rawSqlite
    .prepare(
      `SELECT id, status, addressed_to_level FROM queries
       WHERE (status = 'ESCALATED_TO_TECH' AND addressed_to_level IS NOT NULL)
          OR (status != 'ESCALATED_TO_TECH' AND addressed_to_level IS NULL)
          OR (addressed_to_level IS NOT NULL AND (addressed_to_level < 1 OR addressed_to_level > 4))
          OR (origin_level < 1 OR origin_level > 4)`
    )
    .all();
  if (queryLevelShapeMismatch.length > 0) {
    report(
      "ERROR",
      "consistency:query-level-shape",
      `${queryLevelShapeMismatch.length} query(ies) with an addressed_to_level/status combination the escalation chain should never produce: ${JSON.stringify(queryLevelShapeMismatch)}`
    );
  }

  const queryResolvedShapeMismatch = rawSqlite
    .prepare(
      `SELECT id FROM queries
       WHERE (status = 'RESOLVED' AND (resolved_at IS NULL OR resolved_by_user_id IS NULL OR resolution_note IS NULL))
          OR (status != 'RESOLVED' AND resolved_at IS NOT NULL)`
    )
    .all();
  if (queryResolvedShapeMismatch.length > 0) {
    report(
      "ERROR",
      "consistency:query-resolved-shape",
      `${queryResolvedShapeMismatch.length} query(ies) with a resolved-state that doesn't match its status`
    );
  }

  // 6. Hygiene — things that are not wrong, just worth flagging on a real
  // "cleaner" pass.
  const passwordHashLengths = rawSqlite.prepare(`SELECT id, username, LENGTH(password_hash) len FROM users`).all() as {
    id: string;
    username: string;
    len: number;
  }[];
  for (const row of passwordHashLengths) {
    // bcrypt hashes are always 60 chars — anything else means a hash that
    // wasn't produced by bcryptjs.hash() (e.g. a plaintext password, or
    // hand-inserted test data).
    if (row.len !== 60) {
      report("ERROR", "hygiene:password-hash-shape", `user ${row.username} has a password_hash of length ${row.len}, expected 60 (bcrypt)`);
    }
  }

  const unregisteredWithVote = rawSqlite
    .prepare(
      `SELECT vo.id FROM votes vo
       JOIN voters v ON v.id = vo.voter_id
       WHERE v.registered = 0`
    )
    .all();
  if (unregisteredWithVote.length > 0) {
    report("ERROR", "consistency:unregistered-voter-has-vote", `${unregisteredWithVote.length} vote(s) belong to a voter marked unregistered`);
  }

  // --- Report ---
  const errors = findings.filter((f) => f.severity === "ERROR");
  const warnings = findings.filter((f) => f.severity === "WARN");

  if (findings.length === 0) {
    console.log("✓ No integrity problems found.");
  } else {
    for (const f of findings) {
      console.log(`[${f.severity}] ${f.check}: ${f.detail}`);
    }
  }

  console.log(`\n${errors.length} error(s), ${warnings.length} warning(s).`);

  rawSqlite.close();
  process.exitCode = errors.length > 0 ? 1 : 0;
}

run();
