import type { Request, Response } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { ok, created } from "../utils/apiResponse";
import { AppError } from "../errors/AppError";
import { electionRepository } from "../repositories/election.repository";
import { candidateService } from "../services/candidate.service";
import { voterService } from "../services/voter.service";
import { evmSessionService } from "../services/evmSession.service";
import { voteEventHandler } from "../evm/VoteEventHandler";
import { boothRepository } from "../repositories/booth.repository";
import { evmDeviceService } from "../services/evmDevice.service";

export const evmController = {
  heartbeat: asyncHandler(async (req: Request, res: Response) => {
    const { boothId } = req.body as { boothId: string };
    if (!boothRepository.findById(boothId)) {
      throw AppError.notFound("Unknown booth ID. Use the boothId from the officer signed into this backend; database resets can change IDs.");
    }
    evmDeviceService.seen(boothId);
    return ok(res, { connected: true, boothId });
  }),
  displayBallot: asyncHandler(async (req: Request, res: Response) => {
    const boothId = String(req.query.boothId || "");
    const booth = boothRepository.findById(boothId);
    if (!booth) throw AppError.notFound("Unknown booth ID.");
    const ballot = evmSessionService.displayCandidateOrder(boothId);
    if (!ballot) return res.type("text/plain").send("WAIT\n");
    const { order, token } = ballot;
    const candidates = candidateService.listForConstituency(booth.constituencyId);
    const byId = new Map(candidates.map((candidate) => [candidate.id, candidate]));
    const buttons = order.flatMap((candidateId, index) => {
      const candidate = byId.get(candidateId);
      return candidate ? [{ index: index + 1, name: candidate.name, symbol: candidate.symbol }] : [];
    });
    if (buttons.length !== order.length) throw AppError.conflict("Ballot candidate list changed. Cancel and enable the vote again.");
    const clean = (value: string) => value.replace(/[\t\r\n|]/g, " ");
    const lines = buttons.map((button) => `${button.index}|${clean(button.symbol)}|${clean(button.name)}`);
    return res.type("text/plain").send(`ARMED|${token}\n${lines.join("\n")}\n`);
  }),
  // Officer clicks "Enable Vote": run every eligibility check the on-screen
  // ballot would have run, then arm the booth's EVM so the next physical
  // button press (within 2 minutes) is treated as this voter's ballot.
  arm: asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw AppError.unauthenticated();
    const officer = req.user;
    const { voterId } = req.body as { voterId: string };

    if (!officer.constituencyId) {
      throw AppError.forbidden("Your account is not assigned to a constituency.");
    }
    const election = electionRepository.findLatestByConstituency(officer.constituencyId);
    if (!election || election.status !== "IN_PROGRESS") {
      throw new AppError(
        "INVALID_ELECTION_STATE",
        "No election is currently in progress at your booth. Ask your Station Administrator to start one first."
      );
    }

    const eligibility = voterService.verify(voterId, officer, undefined, true);
    if (!eligibility.eligible) {
      throw AppError.validation(eligibility.message || "This voter cannot vote right now.");
    }

    const candidates = candidateService.listForConstituency(officer.constituencyId);
    if (!candidates.length) {
      throw AppError.conflict("Could not load the candidate list for this constituency.");
    }

    const session = evmSessionService.arm(
      officer,
      election.id,
      voterId,
      candidates.map((c) => c.id)
    );

    return ok(res, {
      armed: true,
      expiresAt: session.expiresAt,
      buttons: session.candidateOrder.map((candidateId, i) => {
        const c = candidates.find((cand) => cand.id === candidateId)!;
        return { index: i + 1, candidateId: c.id, name: c.name, symbol: c.symbol };
      }),
    });
  }),

  // Officer terminal polls this while waiting for the physical button press.
  status: asyncHandler(async (req: Request, res: Response) => {
    if (!req.user?.boothId) throw AppError.forbidden("Your account is not assigned to a polling booth.");
    const status = evmSessionService.status(req.user.boothId);
    const result = evmSessionService.popResult(req.user.boothId);
    return ok(res, { ...status, result, device: evmDeviceService.status(req.user.boothId) });
  }),

  // Officer cancels an armed-but-unpressed session (e.g. voter walks away).
  cancel: asyncHandler(async (req: Request, res: Response) => {
    if (!req.user?.boothId) throw AppError.forbidden("Your account is not assigned to a polling booth.");
    evmSessionService.disarm(req.user.boothId);
    return ok(res, { armed: false });
  }),

  // The device-facing endpoint. Authenticated by a shared device key
  // (authenticateDevice), not a JWT — see that middleware for why that's
  // safe here specifically. Called directly by the ESP32 over WiFi the
  // instant a physical button is pressed.
  vote: asyncHandler(async (req: Request, res: Response) => {
    const { boothId, buttonIndex, displayToken } = req.body as { boothId: string; buttonIndex: number; displayToken?: string };
    if (!boothRepository.findById(boothId)) {
      throw AppError.notFound("Unknown booth ID. Check the ESP32 configuration against this backend's officer account.");
    }
    evmDeviceService.seen(boothId);
    const session = evmSessionService.consume(boothId, buttonIndex, displayToken);
    const candidateId = session.candidateOrder[buttonIndex - 1];

    const result = voteEventHandler.handleHardwareVote(
      { electionId: session.electionId, voterId: session.voterId, candidateId },
      session.officer
    );

    evmSessionService.setResult(boothId, {
      voteId: result.voteId,
      voterId: session.voterId,
      timestamp: result.timestamp,
    });

    return created(res, { success: true });
  }),
};
