import type { Role } from "../types/jwt.types";

// The 4-level query escalation hierarchy. Level 4 is the "bottom" (raises
// most queries, resolves none); Level 1 is the "top" of the real login
// chain — above it is the unimplemented Technical Team, a terminal state,
// not a role. Every query service function derives level from the JWT's
// role, never from anything client-supplied.
export const ROLE_LEVEL: Record<Role, number> = {
  BOOTH_OFFICER: 4,
  ADMIN: 3,
  DISTRICT_ELECTION_OFFICER: 2,
  STATE_ADMIN_ELECTION_OFFICER: 1,
};

export const LEVEL_ROLE_LABEL: Record<number, string> = {
  4: "Booth Officer",
  3: "Station Administrator",
  2: "District Election Officer",
  1: "State Administrative Election Officer",
};

export const MIN_LEVEL = 1;
export const MAX_LEVEL = 4;
