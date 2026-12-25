import { AppError } from "../errors/AppError";
import { randomUUID } from "crypto";
import type { JwtPayload } from "../types/jwt.types";

// The hardware-vote "arming" state: the seam between an officer clicking
// "Enable Vote" on the booth terminal and a physical ESP32 EVM (wired to 4
// buttons, one per candidate slot) sending back which button was pressed.
//
// Deliberately in-memory, not a DB table — this is a short-lived (2 minute),
// single-booth-at-a-time handshake, not a durable record. The durable
// record is the Vote row that voteEventHandler/voteService writes once the
// press arrives; nothing here is itself "the vote".
//
// One armed session per booth at a time (a booth has exactly one EVM).
export interface ArmedSession {
  displayToken: string;
  boothId: string;
  electionId: string;
  voterId: string; // human-readable voter ID, e.g. "VG-0001"
  officer: JwtPayload;
  // candidateOrder[i] is the candidateId wired to physical button (i + 1).
  // Max length 4 — this hardware has exactly 4 buttons.
  candidateOrder: string[];
  armedAt: number;
  expiresAt: number;
}

export interface EvmVoteResult {
  voteId: string;
  voterId: string;
  timestamp: Date;
}

const ARM_TTL_MS = 120_000; // 2 minutes (was 30s)
const RESULT_TTL_MS = 120_000; // tolerate temporary network loss/background tabs
const MAX_BUTTONS = 4;

const sessions = new Map<string, ArmedSession>();
const results = new Map<string, { result: EvmVoteResult; expiresAt: number }>();

function isExpired(session: ArmedSession, now = Date.now()) {
  return now >= session.expiresAt;
}

export const evmSessionService = {
  maxButtons: MAX_BUTTONS,

  // Arms the booth's EVM to accept exactly one button press for this voter.
  // candidateIds must already be validated/ordered by the caller (evm.controller).
  arm(officer: JwtPayload, electionId: string, voterId: string, candidateIds: string[]): ArmedSession {
    if (!officer.boothId) {
      throw AppError.forbidden("Your account is not assigned to a polling booth.");
    }
    if (candidateIds.length === 0) {
      throw AppError.conflict("There are no candidates to arm the EVM with.");
    }
    if (candidateIds.length > MAX_BUTTONS) {
      throw AppError.conflict(
        `This hardware EVM has ${MAX_BUTTONS} buttons, but this election has ${candidateIds.length} candidates. Reduce the candidate list or use the on-screen ballot instead.`
      );
    }
    const now = Date.now();
    const existing = sessions.get(officer.boothId);
    if (existing && !isExpired(existing, now)) {
      throw AppError.conflict("This booth already has an armed voter. Cancel the current session before enabling another vote.");
    }
    const session: ArmedSession = {
      displayToken: randomUUID(),
      boothId: officer.boothId,
      electionId,
      voterId,
      officer,
      candidateOrder: candidateIds,
      armedAt: now,
      expiresAt: now + ARM_TTL_MS,
    };
    sessions.set(officer.boothId, session);
    results.delete(officer.boothId);
    return session;
  },

  // Officer-side polling: what does this booth's EVM currently look like?
  status(boothId: string): { armed: boolean; voterId?: string; expiresAt?: number; buttons?: string[] } {
    const session = sessions.get(boothId);
    if (!session || isExpired(session)) {
      if (session) sessions.delete(boothId);
      return { armed: false };
    }
    return { armed: true, voterId: session.voterId, expiresAt: session.expiresAt, buttons: session.candidateOrder };
  },

  // Device display may read candidate labels only while an officer has
  // armed this booth. Never expose the voter ID through this device route.
  displayCandidateOrder(boothId: string): { order: string[]; token: string } | null {
    const session = sessions.get(boothId);
    if (!session || isExpired(session)) {
      if (session) sessions.delete(boothId);
      return null;
    }
    return { order: [...session.candidateOrder], token: session.displayToken };
  },

  // Retain until TTL or the next arm: a lost HTTP response or another
  // status reader must not steal the only notification of a recorded vote.
  popResult(boothId: string): EvmVoteResult | null {
    const entry = results.get(boothId);
    if (!entry) return null;
    if (Date.now() >= entry.expiresAt) {
      results.delete(boothId);
      return null;
    }
    return entry.result;
  },

  setResult(boothId: string, result: EvmVoteResult) {
    results.set(boothId, { result, expiresAt: Date.now() + RESULT_TTL_MS });
  },

  // The device-facing half: a button press arrived for `boothId`. Consumes
  // (removes) the session so a second press — replay or double-fire — can
  // never record a second vote off the same "Enable Vote" click.
  consume(boothId: string, buttonIndex: number, displayToken?: string): ArmedSession {
    const session = sessions.get(boothId);
    if (!session || isExpired(session)) {
      if (session) sessions.delete(boothId);
      throw AppError.conflict(
        "This booth's EVM is not currently armed for a vote. Ask the officer to press \"Enable Vote\" again."
      );
    }
    if (displayToken && displayToken !== session.displayToken) {
      throw AppError.conflict("The displayed ballot is no longer current. Wait for the updated ballot.");
    }
    if (buttonIndex < 1 || buttonIndex > session.candidateOrder.length) {
      throw AppError.validation(
        `Button ${buttonIndex} is not wired to a candidate in this election (only buttons 1-${session.candidateOrder.length} are).`
      );
    }
    sessions.delete(boothId);
    return session;
  },

  // Officer-initiated cancel (e.g. "Reject / Flag Query" or navigating away).
  disarm(boothId: string) {
    sessions.delete(boothId);
  },
};
