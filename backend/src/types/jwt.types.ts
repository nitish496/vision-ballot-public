export type Role =
  | "ADMIN"
  | "BOOTH_OFFICER"
  | "DISTRICT_ELECTION_OFFICER"
  | "STATE_ADMIN_ELECTION_OFFICER";

// Deliberately minimal — the spec says "do not place sensitive information
// in the JWT." No name, no face-reference path, nothing beyond what
// authorization checks need.
export interface JwtPayload {
  userId: string;
  role: Role;
  constituencyId: string;
  boothId?: string | null;
  // Only meaningful for DISTRICT_ELECTION_OFFICER — the district they
  // oversee. Undefined/null for every other role (STATE_ADMIN_ELECTION_OFFICER
  // needs none — its scope is global).
  districtId?: string | null;
  // Set only after a successful POST /api/auth/face-verify for this
  // session — never true on the token issued by login itself. Routes that
  // must be gated behind face verification (voter verification, vote
  // casting) check this instead of assuming the flow was followed, because
  // the frontend cannot be trusted to call face-verify before those routes
  // on its own (see middleware/requireFaceVerified.middleware.ts).
  faceVerified?: boolean;
}
