import { randomUUID } from "crypto";
import { db } from "../src/db/client";
import { districts, constituencies, pollingBooths, users, voters, candidates } from "../src/db/schema";
import { hashPassword } from "../src/utils/password";
import { signToken } from "../src/utils/jwt";

// A test file may call this more than once (once per describe block) to
// get fully isolated fixtures within the same SQLite connection — names
// that are unique per-row (constituency name, booth code, username,
// voter ID) get a run-specific suffix so repeated calls never collide on
// a unique constraint.
export async function seedBaseFixtures() {
  const run = randomUUID().slice(0, 8);

  const districtX = db
    .insert(districts)
    .values({ name: `Test District X ${run}`, code: `TDX-${run}` })
    .returning()
    .get();
  // A second district, so district-scoping tests have a real "not mine" to
  // check against — mirrors how constituencyB exists for the same purpose.
  const districtY = db
    .insert(districts)
    .values({ name: `Test District Y ${run}`, code: `TDY-${run}` })
    .returning()
    .get();

  const constituencyA = db
    .insert(constituencies)
    .values({ name: `Test Constituency A ${run}`, districtId: districtX.id })
    .returning()
    .get();
  // Constituency B lives in the SAME district as A — so a query raised at
  // constituency B, once forwarded to Level 2, is legitimately visible to
  // districtX's DEO (this is what makes the "DEO oversees every Level-3
  // admin in its district" scoping real, not just a single-constituency
  // pass-through).
  const constituencyB = db
    .insert(constituencies)
    .values({ name: `Test Constituency B ${run}`, districtId: districtX.id })
    .returning()
    .get();

  const boothA1 = db
    .insert(pollingBooths)
    .values({ boothCode: `TA-1-${run}`, name: "Booth A1", constituencyId: constituencyA.id, location: "Hall A1" })
    .returning()
    .get();
  const boothA2 = db
    .insert(pollingBooths)
    .values({ boothCode: `TA-2-${run}`, name: "Booth A2", constituencyId: constituencyA.id, location: "Hall A2" })
    .returning()
    .get();
  const boothB1 = db
    .insert(pollingBooths)
    .values({ boothCode: `TB-1-${run}`, name: "Booth B1", constituencyId: constituencyB.id, location: "Hall B1" })
    .returning()
    .get();

  const adminPasswordHash = await hashPassword("Admin@123");
  const officerPasswordHash = await hashPassword("Officer@123");
  const deoPasswordHash = await hashPassword("District@123");
  const saeoPasswordHash = await hashPassword("State@123");

  const admin = db
    .insert(users)
    .values({
      username: `test-admin-${run}`,
      passwordHash: adminPasswordHash,
      role: "ADMIN",
      name: "Test Admin",
      faceReferenceImage: "/demo/admin.png",
      constituencyId: constituencyA.id,
    })
    .returning()
    .get();

  // Admin of constituency B — same district (X) as constituency A, but a
  // different constituency, so ADMIN-level scoping tests have a real peer
  // to be rejected against.
  const adminB = db
    .insert(users)
    .values({
      username: `test-admin-b-${run}`,
      passwordHash: adminPasswordHash,
      role: "ADMIN",
      name: "Test Admin B",
      faceReferenceImage: "/demo/admin-b.png",
      constituencyId: constituencyB.id,
    })
    .returning()
    .get();

  const deoX = db
    .insert(users)
    .values({
      username: `test-deo-x-${run}`,
      passwordHash: deoPasswordHash,
      role: "DISTRICT_ELECTION_OFFICER",
      name: "Test DEO X",
      faceReferenceImage: "/demo/deo-x.png",
      constituencyId: constituencyA.id,
      districtId: districtX.id,
    })
    .returning()
    .get();

  // A DEO for the OTHER district — used to prove district scoping actually
  // rejects, not just "any DEO can act."
  const deoY = db
    .insert(users)
    .values({
      username: `test-deo-y-${run}`,
      passwordHash: deoPasswordHash,
      role: "DISTRICT_ELECTION_OFFICER",
      name: "Test DEO Y",
      faceReferenceImage: "/demo/deo-y.png",
      constituencyId: constituencyA.id,
      districtId: districtY.id,
    })
    .returning()
    .get();

  const stateOfficer = db
    .insert(users)
    .values({
      username: `test-saeo-${run}`,
      passwordHash: saeoPasswordHash,
      role: "STATE_ADMIN_ELECTION_OFFICER",
      name: "Test State Officer",
      faceReferenceImage: "/demo/saeo.png",
      constituencyId: constituencyA.id,
    })
    .returning()
    .get();

  const officerA1 = db
    .insert(users)
    .values({
      username: `test-officer-a1-${run}`,
      passwordHash: officerPasswordHash,
      role: "BOOTH_OFFICER",
      name: "Test Officer A1",
      faceReferenceImage: "/demo/officer-a1.png",
      constituencyId: constituencyA.id,
      boothId: boothA1.id,
    })
    .returning()
    .get();

  // An officer with no face reference on file — used to exercise the
  // face-verification failure branch deterministically.
  const officerNoFace = db
    .insert(users)
    .values({
      username: `test-officer-noface-${run}`,
      passwordHash: officerPasswordHash,
      role: "BOOTH_OFFICER",
      name: "Test Officer No Face",
      constituencyId: constituencyA.id,
      boothId: boothA2.id,
    })
    .returning()
    .get();

  const candidate1 = db
    .insert(candidates)
    .values({ name: "Candidate One", symbol: "Star (demo)", constituencyId: constituencyA.id })
    .returning()
    .get();
  const candidate2 = db
    .insert(candidates)
    .values({ name: "Candidate Two", symbol: "Moon (demo)", constituencyId: constituencyA.id })
    .returning()
    .get();

  const voterA1 = db
    .insert(voters)
    .values({
      voterId: `T-VOTER-001-${run}`,
      name: "Fixture Voter One",
      age: 30,
      constituencyId: constituencyA.id,
      pollingBoothId: boothA1.id,
      registered: true,
      hasVoted: false,
    })
    .returning()
    .get();

  const voterA1b = db
    .insert(voters)
    .values({
      voterId: `T-VOTER-001B-${run}`,
      name: "Fixture Voter One-B",
      age: 31,
      constituencyId: constituencyA.id,
      pollingBoothId: boothA1.id,
      registered: true,
      hasVoted: false,
    })
    .returning()
    .get();

  // Extra same-booth, not-yet-voted voters for tests that need a fresh
  // voter per scenario (e.g. the hardware-EVM single-use tests), so each
  // test doesn't depend on ordering against voterA1/voterA1b.
  const voterA1c = db
    .insert(voters)
    .values({
      voterId: `T-VOTER-001C-${run}`,
      name: "Fixture Voter One-C",
      age: 28,
      constituencyId: constituencyA.id,
      pollingBoothId: boothA1.id,
      registered: true,
      hasVoted: false,
    })
    .returning()
    .get();

  const voterA1d = db
    .insert(voters)
    .values({
      voterId: `T-VOTER-001D-${run}`,
      name: "Fixture Voter One-D",
      age: 45,
      constituencyId: constituencyA.id,
      pollingBoothId: boothA1.id,
      registered: true,
      hasVoted: false,
    })
    .returning()
    .get();

  const voterA2 = db
    .insert(voters)
    .values({
      voterId: `T-VOTER-002-${run}`,
      name: "Fixture Voter Two",
      age: 40,
      constituencyId: constituencyA.id,
      pollingBoothId: boothA2.id, // belongs to a different booth than officerA1
      registered: true,
      hasVoted: false,
    })
    .returning()
    .get();

  const voterB1 = db
    .insert(voters)
    .values({
      voterId: `T-VOTER-B01-${run}`,
      name: "Fixture Voter B1",
      age: 50,
      constituencyId: constituencyB.id, // belongs to a different constituency entirely
      pollingBoothId: boothB1.id,
      registered: true,
      hasVoted: false,
    })
    .returning()
    .get();

  const voterAlreadyVoted = db
    .insert(voters)
    .values({
      voterId: `T-VOTER-VOTED-${run}`,
      name: "Fixture Already-Voted Voter",
      age: 33,
      constituencyId: constituencyA.id,
      pollingBoothId: boothA1.id,
      registered: true,
      hasVoted: true,
    })
    .returning()
    .get();

  const voterUnregistered = db
    .insert(voters)
    .values({
      voterId: `T-VOTER-UNREG-${run}`,
      name: "Fixture Unregistered Voter",
      age: 22,
      constituencyId: constituencyA.id,
      pollingBoothId: boothA1.id,
      registered: false,
      hasVoted: false,
    })
    .returning()
    .get();

  const adminToken = signToken({
    userId: admin.id,
    role: "ADMIN",
    constituencyId: constituencyA.id,
  });
  // Most tests exercise voter-verify/vote-cast (which require face
  // verification to have happened) without wanting to re-test that gate
  // every time, so this fixture token is pre-marked as verified — as if the
  // officer had already called POST /api/auth/face-verify. The dedicated
  // enforcement test below uses officerUnverifiedToken instead.
  const officerToken = signToken({
    userId: officerA1.id,
    role: "BOOTH_OFFICER",
    constituencyId: constituencyA.id,
    boothId: boothA1.id,
    faceVerified: true,
  });
  const officerUnverifiedToken = signToken({
    userId: officerA1.id,
    role: "BOOTH_OFFICER",
    constituencyId: constituencyA.id,
    boothId: boothA1.id,
    // deliberately no faceVerified claim — this is what login actually issues.
  });
  const officerNoFaceToken = signToken({
    userId: officerNoFace.id,
    role: "BOOTH_OFFICER",
    constituencyId: constituencyA.id,
    boothId: boothA2.id,
    faceVerified: true,
  });

  const adminBToken = signToken({
    userId: adminB.id,
    role: "ADMIN",
    constituencyId: constituencyB.id,
  });
  const deoXToken = signToken({
    userId: deoX.id,
    role: "DISTRICT_ELECTION_OFFICER",
    constituencyId: constituencyA.id,
    districtId: districtX.id,
  });
  const deoYToken = signToken({
    userId: deoY.id,
    role: "DISTRICT_ELECTION_OFFICER",
    constituencyId: constituencyA.id,
    districtId: districtY.id,
  });
  const stateOfficerToken = signToken({
    userId: stateOfficer.id,
    role: "STATE_ADMIN_ELECTION_OFFICER",
    constituencyId: constituencyA.id,
  });

  return {
    districtX,
    districtY,
    constituencyA,
    constituencyB,
    boothA1,
    boothA2,
    boothB1,
    admin,
    adminB,
    deoX,
    deoY,
    stateOfficer,
    officerA1,
    officerNoFace,
    candidate1,
    candidate2,
    voterA1,
    voterA1b,
    voterA1c,
    voterA1d,
    voterA2,
    voterB1,
    voterUnregistered,
    voterAlreadyVoted,
    adminToken,
    adminBToken,
    deoXToken,
    deoYToken,
    stateOfficerToken,
    officerToken,
    officerUnverifiedToken,
    officerNoFaceToken,
  };
}

export type Fixtures = Awaited<ReturnType<typeof seedBaseFixtures>>;
