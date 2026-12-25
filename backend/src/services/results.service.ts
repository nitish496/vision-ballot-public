import { electionRepository } from "../repositories/election.repository";
import { voteRepository } from "../repositories/vote.repository";
import { voterRepository } from "../repositories/voter.repository";
import { candidateRepository } from "../repositories/candidate.repository";
import { boothRepository } from "../repositories/booth.repository";
import { constituencyRepository } from "../repositories/constituency.repository";

export type ResultsPayload =
  | { available: false; message: string }
  | {
      available: true;
      election: { id: string; name: string; status: string; closeTime: Date | null };
      constituency: { id: string; name: string };
      totalRegisteredVoters: number;
      totalVotes: number;
      turnoutPercentage: number;
      candidateTotals: { candidateId: string; name: string; symbol: string; votes: number }[];
      boothTotals: { boothId: string; boothCode: string; name: string; votes: number }[];
      winner: { state: "WINNER"; candidateId: string; name: string; votes: number } | { state: "TIE"; candidates: { candidateId: string; name: string; votes: number }[] } | { state: "NO_VOTES" };
    };

// Results are only ever computed from stored Vote rows — never from a
// client-supplied total — and only ever returned once the election is
// CLOSED (spec section 22/23). A tie is reported explicitly, never
// arbitrarily broken.
export const resultsService = {
  get(constituencyId: string): ResultsPayload {
    const election = electionRepository.findLatestByConstituency(constituencyId);

    if (!election || election.status !== "CLOSED") {
      return { available: false, message: "Final results will be available after the election is closed." };
    }

    const constituency = constituencyRepository.findById(constituencyId)!;
    // Only registered voters count toward turnout — see
    // voter.repository.countRegisteredByConstituency.
    const registeredVoterCount = voterRepository.countRegisteredByConstituency(constituencyId);
    const candidates = candidateRepository.listByConstituency(constituencyId);
    const booths = boothRepository.listByConstituency(constituencyId);

    const totalVotes = voteRepository.countByElection(election.id);
    const candidateTotalsRaw = voteRepository.candidateTotals(election.id);
    const boothTotalsRaw = voteRepository.boothTotals(election.id);

    const candidateTotals = candidates.map((c) => ({
      candidateId: c.id,
      name: c.name,
      symbol: c.symbol,
      votes: candidateTotalsRaw.find((v) => v.candidateId === c.id)?.count ?? 0,
    }));

    const boothTotals = booths.map((b) => ({
      boothId: b.id,
      boothCode: b.boothCode,
      name: b.name,
      votes: boothTotalsRaw.find((v) => v.pollingBoothId === b.id)?.count ?? 0,
    }));

    const maxVotes = candidateTotals.reduce((max, c) => Math.max(max, c.votes), 0);
    const topCandidates = candidateTotals.filter((c) => c.votes === maxVotes);

    const winner =
      totalVotes === 0
        ? { state: "NO_VOTES" as const }
        : topCandidates.length === 1
        ? { state: "WINNER" as const, candidateId: topCandidates[0].candidateId, name: topCandidates[0].name, votes: topCandidates[0].votes }
        : { state: "TIE" as const, candidates: topCandidates };

    return {
      available: true,
      election: { id: election.id, name: election.name, status: election.status, closeTime: election.closeTime },
      constituency: { id: constituency.id, name: constituency.name },
      totalRegisteredVoters: registeredVoterCount,
      totalVotes,
      turnoutPercentage:
        registeredVoterCount === 0 ? 0 : Math.round((totalVotes / registeredVoterCount) * 10000) / 100,
      candidateTotals,
      boothTotals,
      winner,
    };
  },
};
