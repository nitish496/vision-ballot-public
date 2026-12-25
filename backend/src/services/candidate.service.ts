import { candidateRepository } from "../repositories/candidate.repository";
import { AppError } from "../errors/AppError";

export const candidateService = {
  listForConstituency(constituencyId: string) {
    return candidateRepository.listByConstituency(constituencyId).map((c) => ({
      id: c.id,
      name: c.name,
      symbol: c.symbol,
      description: c.description,
    }));
  },

  getByIdForConstituency(id: string, constituencyId: string) {
    const candidate = candidateRepository.findById(id);
    if (!candidate || candidate.constituencyId !== constituencyId) {
      throw AppError.notFound("Candidate not found.");
    }
    return { id: candidate.id, name: candidate.name, symbol: candidate.symbol, description: candidate.description };
  },

  // Internal use (vote.service) — throws if the candidate isn't valid for
  // this constituency/election, never trusts a bare candidateId from the client.
  requireValidCandidate(id: string, constituencyId: string) {
    const candidate = candidateRepository.findById(id);
    if (!candidate || candidate.constituencyId !== constituencyId) {
      throw AppError.validation("Please provide a valid candidate ID.");
    }
    return candidate;
  },
};
