import { electionRepository, type ElectionRow } from "../repositories/election.repository";
import { AppError } from "../errors/AppError";
import { auditService } from "./audit.service";
import { evmEventService } from "../evm/EVMEventService";
import { db } from "../db/client";
import { voterRepository } from "../repositories/voter.repository";
import { constituencyRepository } from "../repositories/constituency.repository";
import type { JwtPayload } from "../types/jwt.types";

function closeElectionRecord(election: ElectionRow, actorId: string): ElectionRow {
  if (election.status !== "IN_PROGRESS") {
    throw new AppError("INVALID_ELECTION_STATE", `Election cannot be stopped from status ${election.status}.`);
  }
  const updated = electionRepository.updateStatus(election.id, "CLOSED", { closeTime: new Date() });
  auditService.log({ userId: actorId, action: "ELECTION_CLOSED", entityType: "Election", entityId: updated.id });
  evmEventService.publish({ type: "ELECTION_CLOSED", electionId: updated.id, timestamp: new Date() });
  return updated;
}

// Each election round follows NOT_STARTED -> IN_PROGRESS -> CLOSED. Starting
// after closure creates a new round and resets voter eligibility atomically.
export const electionService = {
  getOrCreateForConstituency(constituencyId: string, name: string) {
    const existing = electionRepository.findLatestByConstituency(constituencyId);
    if (existing) return existing;
    return electionRepository.create({ constituencyId, name, status: "NOT_STARTED" });
  },

  status(constituencyId: string) {
    const election = electionRepository.findLatestByConstituency(constituencyId);
    if (!election) {
      return { exists: false as const };
    }
    return {
      exists: true as const,
      id: election.id,
      name: election.name,
      status: election.status,
      startTime: election.startTime,
      closeTime: election.closeTime,
    };
  },

  start(constituencyId: string, adminUserId: string, electionName: string) {
    let election = electionRepository.findLatestByConstituency(constituencyId);
    if (!election) {
      election = electionRepository.create({ constituencyId, name: electionName, status: "NOT_STARTED" });
    }
    if (election.status !== "NOT_STARTED") {
      throw new AppError("INVALID_ELECTION_STATE", `Election cannot be started from status ${election.status}.`);
    }
    const updated = electionRepository.updateStatus(election.id, "IN_PROGRESS", { startTime: new Date() });

    auditService.log({ userId: adminUserId, action: "ELECTION_STARTED", entityType: "Election", entityId: updated.id });

    return updated;
  },

  controlList(user: JwtPayload) {
    let constituencies;
    if (user.role === "DISTRICT_ELECTION_OFFICER") {
      if (!user.districtId) throw AppError.forbidden("Your account is not assigned to a district.");
      constituencies = constituencyRepository.listByDistrict(user.districtId);
    } else if (user.role === "STATE_ADMIN_ELECTION_OFFICER") {
      constituencies = constituencyRepository.listAll();
    } else {
      throw AppError.forbidden("Your role cannot manage district or state elections.");
    }
    const latestByConstituency = new Map<string, ElectionRow>();
    electionRepository.listAllLatestFirst().forEach((election) => {
      if (!latestByConstituency.has(election.constituencyId)) latestByConstituency.set(election.constituencyId, election);
    });
    return {
      constituencies: constituencies.map((constituency) => ({
        id: constituency.id,
        name: constituency.name,
        election: latestByConstituency.get(constituency.id) || null,
      })),
    };
  },

  stopForOfficer(user: JwtPayload, electionId: string) {
    if (user.role !== "DISTRICT_ELECTION_OFFICER" && user.role !== "STATE_ADMIN_ELECTION_OFFICER") {
      throw AppError.forbidden("Only district and state election officers can use this stop action.");
    }
    const election = electionRepository.findById(electionId);
    if (!election) throw AppError.notFound("Election not found.");
    const constituency = constituencyRepository.findById(election.constituencyId);
    if (!constituency) throw AppError.notFound("Constituency not found.");
    if (user.role === "DISTRICT_ELECTION_OFFICER" && constituency.districtId !== user.districtId) {
      throw AppError.forbidden("This election is outside your district.");
    }
    return closeElectionRecord(election, user.userId);
  },

  startForStateOfficer(user: JwtPayload, constituencyId: string, electionName: string) {
    if (user.role !== "STATE_ADMIN_ELECTION_OFFICER") {
      throw AppError.forbidden("Only the state administrative election officer can start a new round.");
    }
    const constituency = constituencyRepository.findById(constituencyId);
    if (!constituency) throw AppError.notFound("Constituency not found.");
    const election = electionRepository.findLatestByConstituency(constituencyId);
    if (election?.status === "IN_PROGRESS") {
      throw new AppError("INVALID_ELECTION_STATE", "This constituency already has an election in progress.");
    }
    let updated: ElectionRow;
    if (election?.status === "CLOSED") {
      updated = db.transaction((tx) => {
        voterRepository.resetHasVotedByConstituency(constituencyId, tx);
        return electionRepository.create({
          constituencyId,
          name: electionName || election.name,
          status: "IN_PROGRESS",
          startTime: new Date(),
        }, tx);
      });
    } else if (election?.status === "NOT_STARTED") {
      updated = electionRepository.updateStatus(election.id, "IN_PROGRESS", { startTime: new Date() });
    } else {
      updated = electionRepository.create({
        constituencyId,
        name: electionName,
        status: "IN_PROGRESS",
        startTime: new Date(),
      });
    }
    auditService.log({ userId: user.userId, action: "ELECTION_STARTED", entityType: "Election", entityId: updated.id });
    return updated;
  },

  close(constituencyId: string, adminUserId: string) {
    const election = electionRepository.findLatestByConstituency(constituencyId);
    if (!election) throw AppError.notFound("No election found for this constituency.");
    return closeElectionRecord(election, adminUserId);
  },

  requireInProgress(electionId: string) {
    const election = electionRepository.findById(electionId);
    if (!election) throw AppError.notFound("Election not found.");
    if (election.status !== "IN_PROGRESS") {
      throw new AppError("INVALID_ELECTION_STATE", "Voting is only allowed while the election is in progress.");
    }
    return election;
  },
};
