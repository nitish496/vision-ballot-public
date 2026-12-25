import { queryRepository, queryEventRepository, type QueryRow } from "../repositories/query.repository";
import { boothRepository } from "../repositories/booth.repository";
import { constituencyRepository } from "../repositories/constituency.repository";
import { districtRepository } from "../repositories/district.repository";
import { voterRepository } from "../repositories/voter.repository";
import { AppError } from "../errors/AppError";
import { auditService } from "./audit.service";
import { ROLE_LEVEL, LEVEL_ROLE_LABEL } from "../constants/roleLevel";
import type { JwtPayload, Role } from "../types/jwt.types";

// `voterId` on a raise request is the HUMAN-READABLE voter ID (e.g.
// "VG-0001") — same convention as POST /api/voters/verify and
// POST /api/votes. Resolved to the internal voters.id here so an unknown
// voter gets a clean 400 instead of a raw FOREIGN KEY 500, and so a raiser
// can never pull up a voter outside their own scope just by guessing an ID.
function resolveVoterRowId(humanVoterId: string | undefined, raiser: JwtPayload): string | null {
  if (!humanVoterId) return null;

  const voter = voterRepository.findByVoterId(humanVoterId);
  if (!voter) {
    throw AppError.validation("Please provide a valid voter ID.");
  }

  switch (raiser.role) {
    case "BOOTH_OFFICER":
      if (voter.constituencyId !== raiser.constituencyId || voter.pollingBoothId !== raiser.boothId) {
        throw AppError.validation("This voter is not assigned to your polling booth.");
      }
      break;
    case "ADMIN":
      if (voter.constituencyId !== raiser.constituencyId) {
        throw AppError.validation("Please provide a valid voter ID for your constituency.");
      }
      break;
    case "DISTRICT_ELECTION_OFFICER": {
      const voterConstituency = constituencyRepository.findById(voter.constituencyId);
      if (!voterConstituency || voterConstituency.districtId !== raiser.districtId) {
        throw AppError.validation("Please provide a valid voter ID within your district.");
      }
      break;
    }
    case "STATE_ADMIN_ELECTION_OFFICER":
      // Global scope — no further restriction.
      break;
  }
  return voter.id;
}

// A Level-3/2/1 officer may only act (forward/resolve) on a query
// currently addressed to their own level AND within their own scope.
// Booth Officers (Level 4) never reach here — they have no forward/resolve
// endpoint at all (see query.routes.ts).
function assertActionable(user: JwtPayload, query: QueryRow) {
  const level = ROLE_LEVEL[user.role];
  if (query.addressedToLevel !== level) {
    throw AppError.forbidden("This query is not currently addressed to your level.");
  }

  switch (user.role) {
    case "ADMIN":
      if (query.constituencyId !== user.constituencyId) {
        throw AppError.forbidden("This query is outside your constituency.");
      }
      break;
    case "DISTRICT_ELECTION_OFFICER":
      if (!user.districtId || query.districtId !== user.districtId) {
        throw AppError.forbidden("This query is outside your district.");
      }
      break;
    case "STATE_ADMIN_ELECTION_OFFICER":
      // Global scope — nothing further to check.
      break;
    default:
      throw AppError.forbidden("Your role cannot act on queries.");
  }

  if (query.status !== "OPEN") {
    throw AppError.conflict("This query has already been resolved or escalated — it can no longer be acted on.");
  }
}

// Was this user ever a legitimate part of this query's chain? Used to gate
// GET /api/queries/:id so an officer can't read an arbitrary query by
// guessing its id.
function isInChain(user: JwtPayload, query: QueryRow): boolean {
  if (query.raisedByUserId === user.userId) return true;

  switch (user.role) {
    case "ADMIN":
      return query.constituencyId === user.constituencyId;
    case "DISTRICT_ELECTION_OFFICER":
      return Boolean(user.districtId) && query.districtId === user.districtId;
    case "STATE_ADMIN_ELECTION_OFFICER":
      // The state officer's scope is state-wide, but only over queries
      // that have actually reached (or originated at) Level 1 — not every
      // query in the system.
      return query.addressedToLevel === 1 || query.status === "ESCALATED_TO_TECH" || query.originLevel === 1;
    case "BOOTH_OFFICER":
      return false; // handled by the raisedByUserId check above
    default:
      return false;
  }
}

export const queryService = {
  deleteQuery(user: JwtPayload, queryId: string) {
    const query = queryRepository.findById(queryId);
    if (!query) throw AppError.notFound("Query not found.");
    if (query.raisedByUserId !== user.userId && !(user.role === "ADMIN" && user.constituencyId && query.constituencyId === user.constituencyId)) {
      throw AppError.forbidden("You cannot delete this query.");
    }
    queryRepository.deleteWithEvents(queryId);
    return { deleted: true };
  },
  // originLevel/addressedToLevel/booth/constituency/district scope are all
  // derived from the raiser's own JWT — never trusted from the request
  // body (CLAUDE.md: never trust client-sent IDs/roles).
  raiseQuery(user: JwtPayload, input: { issue: string; description: string; voterId?: string }) {
    const originLevel = ROLE_LEVEL[user.role];
    if (!originLevel) throw AppError.forbidden("Your role cannot raise queries.");

    let boothId: string | null = null;
    let constituencyId: string | null = null;
    let districtId: string | null = null;

    if (user.role === "BOOTH_OFFICER") {
      if (!user.boothId) throw AppError.forbidden("Your account is not assigned to a polling booth.");
      // A token outlives the row it points at (e.g. after a dev DB reset) —
      // check here so that case is a clean 401, not a foreign-key 500.
      const booth = boothRepository.findById(user.boothId);
      if (!booth) {
        throw AppError.unauthenticated("Your session refers to a polling booth that no longer exists. Please log in again.");
      }
      boothId = booth.id;
      constituencyId = booth.constituencyId;
      const constituency = constituencyRepository.findById(constituencyId);
      if (!constituency) {
        throw AppError.unauthenticated("Your session refers to a constituency that no longer exists. Please log in again.");
      }
      districtId = constituency.districtId;
    } else if (user.role === "ADMIN") {
      const constituency = constituencyRepository.findById(user.constituencyId);
      if (!constituency) {
        throw AppError.unauthenticated("Your session refers to a constituency that no longer exists. Please log in again.");
      }
      constituencyId = constituency.id;
      districtId = constituency.districtId;
    } else if (user.role === "DISTRICT_ELECTION_OFFICER") {
      if (!user.districtId) throw AppError.forbidden("Your account is not assigned to a district.");
      const district = districtRepository.findById(user.districtId);
      if (!district) {
        throw AppError.unauthenticated("Your session refers to a district that no longer exists. Please log in again.");
      }
      districtId = district.id;
    }
    // STATE_ADMIN_ELECTION_OFFICER: no scope to derive — global.

    const voterRowId = resolveVoterRowId(input.voterId, user);

    // Level 1 raising a brand-new query has nobody above it but the
    // (unimplemented) Technical Team — it goes straight to
    // ESCALATED_TO_TECH with no addressee. Simplification, called out in
    // the handoff report: this is treated as one atomic action (a single
    // RAISED audit event with no addressee), not RAISED-then-forwarded.
    const isDirectToTech = originLevel === 1;
    const addressedToLevel = isDirectToTech ? null : originLevel - 1;
    const status: QueryRow["status"] = isDirectToTech ? "ESCALATED_TO_TECH" : "OPEN";

    const query = queryRepository.create({
      raisedByUserId: user.userId,
      raisedByRole: user.role,
      originLevel,
      addressedToLevel,
      boothId,
      constituencyId,
      districtId,
      voterId: voterRowId,
      issue: input.issue,
      description: input.description,
      status,
    });

    queryEventRepository.create({
      queryId: query.id,
      type: "RAISED",
      byUserId: user.userId,
      byRole: user.role,
      fromLevel: null,
      toLevel: addressedToLevel,
      note: isDirectToTech
        ? "Raised directly by the State Administrative Election Officer — escalated to the Technical Team immediately."
        : null,
    });

    auditService.log({ userId: user.userId, action: "QUERY_CREATED", entityType: "Query", entityId: query.id });
    return query;
  },

  // The officer a query is currently addressed to forwards it up one
  // level. Forwarding from Level 1 means escalating to the Technical Team
  // (terminal — addressedToLevel becomes null).
  forwardQuery(user: JwtPayload, queryId: string, note?: string) {
    const query = queryRepository.findById(queryId);
    if (!query) throw AppError.notFound("Query not found.");

    assertActionable(user, query);

    const level = ROLE_LEVEL[user.role];
    const isEscalation = level === 1;
    const toLevel = isEscalation ? null : level - 1;
    const newStatus: QueryRow["status"] = isEscalation ? "ESCALATED_TO_TECH" : "OPEN";

    const updated = queryRepository.updateAddressee(queryId, { addressedToLevel: toLevel, status: newStatus });

    queryEventRepository.create({
      queryId,
      type: isEscalation ? "ESCALATED_TO_TECH" : "FORWARDED",
      byUserId: user.userId,
      byRole: user.role,
      fromLevel: level,
      toLevel,
      note: note?.trim() ? note.trim() : null,
    });

    auditService.log({
      userId: user.userId,
      action: isEscalation ? "QUERY_ESCALATED_TO_TECH" : "QUERY_FORWARDED",
      entityType: "Query",
      entityId: queryId,
    });

    return updated;
  },

  resolveQuery(user: JwtPayload, queryId: string, resolutionNote: string) {
    const query = queryRepository.findById(queryId);
    if (!query) throw AppError.notFound("Query not found.");

    assertActionable(user, query);

    const level = ROLE_LEVEL[user.role];
    const updated = queryRepository.resolve(queryId, { resolutionNote, resolvedByUserId: user.userId });

    queryEventRepository.create({
      queryId,
      type: "RESOLVED",
      byUserId: user.userId,
      byRole: user.role,
      fromLevel: level,
      toLevel: null,
      note: resolutionNote,
    });

    auditService.log({ userId: user.userId, action: "QUERY_RESOLVED", entityType: "Query", entityId: queryId });
    return updated;
  },

  // Role-and-scope-filtered list: every officer sees their own raised
  // queries, plus (for Level 3/2/1) whatever is currently addressed to
  // their level within their scope. Booth Officers only ever see the
  // queries they raised — they have no addressee inbox.
  listQueriesForUser(user: JwtPayload): QueryRow[] {
    let addressed: QueryRow[] = [];
    if (user.role === "ADMIN") {
      addressed = queryRepository.listByAddressedLevelAndConstituency(3, user.constituencyId);
    } else if (user.role === "DISTRICT_ELECTION_OFFICER") {
      addressed = user.districtId ? queryRepository.listByAddressedLevelAndDistrict(2, user.districtId) : [];
    } else if (user.role === "STATE_ADMIN_ELECTION_OFFICER") {
      addressed = queryRepository.listByAddressedLevel(1);
    }

    const raised = queryRepository.listRaisedBy(user.userId);

    const merged = new Map<string, QueryRow>();
    for (const q of [...addressed, ...raised]) merged.set(q.id, q);
    return Array.from(merged.values()).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  },

  getQueryWithTimeline(user: JwtPayload, queryId: string) {
    const query = queryRepository.findById(queryId);
    if (!query) throw AppError.notFound("Query not found.");

    if (!isInChain(user, query)) {
      throw AppError.forbidden("You do not have access to this query.");
    }

    const events = queryEventRepository.listByQuery(queryId);
    return { query, events };
  },

  // Exposed for the frontend so it can show "Forward to District Election
  // Officer" instead of a raw level number, without the client ever
  // deciding the level itself.
  nextLevelLabel(role: Role): string | null {
    const level = ROLE_LEVEL[role];
    if (level === 1) return "Technical Team";
    return LEVEL_ROLE_LABEL[level - 1] ?? null;
  },
};
