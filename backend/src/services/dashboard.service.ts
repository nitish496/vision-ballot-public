import { voterRepository } from "../repositories/voter.repository";
import { voteRepository } from "../repositories/vote.repository";
import { candidateRepository } from "../repositories/candidate.repository";
import { boothRepository } from "../repositories/booth.repository";
import { electionRepository } from "../repositories/election.repository";
import { queryRepository } from "../repositories/query.repository";
import { constituencyRepository } from "../repositories/constituency.repository";
import { AppError } from "../errors/AppError";

function turnout(totalVotes: number, totalRegistered: number): number {
  if (totalRegistered === 0) return 0;
  return Math.round((totalVotes / totalRegistered) * 10000) / 100; // 2 decimal places
}

export const dashboardService = {
  // Admin only ever sees their own constituency — constituencyId comes from
  // the JWT, never a query param the client could swap out.
  adminDashboard(constituencyId: string) {
    // The admin's JWT only carries constituencyId (a UUID) — without the
    // name here, the admin console had nothing to show but the raw UUID
    // under "Constituency Oversight", which reads as broken to anyone
    // looking at the page.
    const constituency = constituencyRepository.findById(constituencyId);
    const election = electionRepository.findLatestByConstituency(constituencyId);
    const registeredVoterCount = voterRepository.countRegisteredByConstituency(constituencyId);
    const booths = boothRepository.listByConstituency(constituencyId);
    const candidates = candidateRepository.listByConstituency(constituencyId);

    const resultsAvailable = election?.status === "CLOSED";
    const totalVotes = election && resultsAvailable ? voteRepository.countByElection(election.id) : null;
    const candidateTotalsRaw = election && resultsAvailable ? voteRepository.candidateTotals(election.id) : [];
    const boothTotalsRaw = election && resultsAvailable ? voteRepository.boothTotals(election.id) : [];

    const openQueries = queryRepository.countByStatus(constituencyId, "OPEN");
    const resolvedQueries = queryRepository.countByStatus(constituencyId, "RESOLVED");

    return {
      constituency: constituency ? { id: constituency.id, name: constituency.name } : null,
      election: election
        ? {
            id: election.id,
            name: election.name,
            status: election.status,
            startTime: election.startTime,
            closeTime: election.closeTime,
          }
        : null,
      resultsAvailable,
      totalRegisteredVoters: registeredVoterCount,
      totalVotes,
      turnoutPercentage: resultsAvailable ? turnout(totalVotes || 0, registeredVoterCount) : null,
      boothSummaries: booths.map((b) => ({
        boothId: b.id,
        boothCode: b.boothCode,
        name: b.name,
        votes: resultsAvailable ? (boothTotalsRaw.find((v) => v.pollingBoothId === b.id)?.count ?? 0) : null,
      })),
      candidateSummaries: candidates.map((c) => ({
        candidateId: c.id,
        name: c.name,
        symbol: c.symbol,
        votes: resultsAvailable ? (candidateTotalsRaw.find((v) => v.candidateId === c.id)?.count ?? 0) : null,
      })),
      openQueryCount: openQueries,
      resolvedQueryCount: resolvedQueries,
    };
  },

  // Booth Officer only ever sees their own assigned booth.
  boothDashboard(boothId: string, constituencyId: string) {
    const booth = boothRepository.findById(boothId);
    if (!booth || booth.constituencyId !== constituencyId) {
      throw AppError.notFound("Polling booth not found.");
    }

    const election = electionRepository.findLatestByConstituency(constituencyId);
    const boothRegisteredVoters = voterRepository.countRegisteredByBooth(boothId);
    const resultsAvailable = election?.status === "CLOSED";
    const votesCast = election && resultsAvailable ? voteRepository.countByElectionAndBooth(election.id, boothId) : null;

    return {
      booth: { id: booth.id, boothCode: booth.boothCode, name: booth.name, location: booth.location },
      election: election ? { id: election.id, status: election.status } : null,
      resultsAvailable,
      totalRegisteredVoters: boothRegisteredVoters,
      votesCast,
      turnoutPercentage: resultsAvailable ? turnout(votesCast || 0, boothRegisteredVoters) : null,
    };
  },
};
