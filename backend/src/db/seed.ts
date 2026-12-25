// Seed script — fictional/demo data only, per spec section 5.
// Run with: npm run db:seed  (or npm run db:reset to wipe + reseed)
import { db, rawSqlite } from "./client";
import { districts, constituencies, pollingBooths, users, voters, candidates, queries } from "./schema";
import { hashPassword } from "../utils/password";

const demoPasswordKeys = ["DEMO_ADMIN_PASSWORD", "DEMO_BOOTH_PASSWORD", "DEMO_DISTRICT_PASSWORD", "DEMO_STATE_PASSWORD"] as const;

function demoPasswords(): string[] {
  const configured = demoPasswordKeys.map((key) => process.env[key] ?? "");
  if (process.env.NODE_ENV === "production") {
    if (configured.some((password) => password.length < 20) || new Set(configured).size !== configured.length) {
      throw new Error("Production demo seeds require four distinct passwords of at least 20 characters.");
    }
    return configured;
  }
  return ["Admin@123", "Officer@123", "District@123", "State@123"];
}

async function main() {
  const [adminHash, officerHash, deoHash, saeoHash] = await Promise.all(demoPasswords().map(hashPassword));
  console.log("Seeding Vision Ballot demo data...");

  const district = db
    .insert(districts)
    .values({ name: "Vijayawada District", code: "VJA-D01" })
    .returning()
    .get();
  const districtId = district.id;

  const constituency = db
    .insert(constituencies)
    .values({ name: "Rama Nagar", districtId })
    .returning()
    .get();
  const constituencyId = constituency.id;

  // Real polling-place addresses for the Rama Nagar constituency, as given
  // for the demo — not fictional like the rest of this file's data.
  const boothSeed = [
    {
      boothCode: "RN-201",
      name: "Rama Nagar Booth 1",
      location: "S College Brahma Sri N V Bala East Side 1st Room, Ramanagaram",
    },
    {
      boothCode: "RN-202",
      name: "Rama Nagar Booth 2",
      location: "Sarada School Of Excellence, Ramanagaram",
    },
  ];

  const booths = boothSeed.map((b) =>
    db.insert(pollingBooths).values({ ...b, constituencyId }).returning().get()
  );


  // Four distinct demo people, one per role/level — not the same name
  // repeated with a different title, so the query-hierarchy demo reads
  // like four different officers rather than one person wearing four hats.
  db.insert(users)
    .values({
      username: "admin01",
      passwordHash: adminHash,
      role: "ADMIN",
      name: "Kavya Reddy",
      faceReferenceImage: "/demo-assets/faces/admin01.png",
      constituencyId,
    })
    .run();

  db.insert(users)
    .values({
      username: "officer01",
      passwordHash: officerHash,
      role: "BOOTH_OFFICER",
      name: "Arjun Menon",
      faceReferenceImage: "/demo-assets/faces/officer01.png",
      constituencyId,
      boothId: booths[0].id,
    })
    .run();

  // Level 2 — oversees the whole district (all Level-3 admins within it).
  // The users.constituencyId column stays NOT NULL for every role per the
  // existing schema convention; the demo constituency is reused here as a
  // harmless placeholder — the query subsystem never reads a DEO's
  // constituencyId, only their districtId claim.
  db.insert(users)
    .values({
      username: "deo01",
      passwordHash: deoHash,
      role: "DISTRICT_ELECTION_OFFICER",
      name: "Divya Prasad",
      faceReferenceImage: "/demo-assets/faces/deo01.png",
      constituencyId,
      districtId,
    })
    .run();

  // Level 1 — one global state officer, no per-state assignment needed.
  db.insert(users)
    .values({
      username: "saeo01",
      passwordHash: saeoHash,
      role: "STATE_ADMIN_ELECTION_OFFICER",
      name: "Ramesh Iyer",
      faceReferenceImage: "/demo-assets/faces/saeo01.png",
      constituencyId,
    })
    .run();

  const candidateSeed = [
    { name: "Ananya Rao", symbol: "Lotus (demo)", description: "Fictional demo candidate." },
    { name: "Vikram Sen", symbol: "Lantern (demo)", description: "Fictional demo candidate." },
    { name: "Priya Nair", symbol: "Kite (demo)", description: "Fictional demo candidate." },
    { name: "Farhan Ali", symbol: "Compass (demo)", description: "Fictional demo candidate." },
  ];
  candidateSeed.forEach((c) => db.insert(candidates).values({ ...c, constituencyId }).run());

  // 10 demo voters split across the constituency's 2 real booths.
  const voterSeed = [
    { voterId: "VG-0001", name: "Demo Voter One", age: 29, boothIndex: 0 },
    { voterId: "VG-0002", name: "Demo Voter Two", age: 34, boothIndex: 0 },
    { voterId: "VG-0003", name: "Demo Voter Three", age: 41, boothIndex: 0 },
    { voterId: "VG-0004", name: "Demo Voter Four", age: 23, boothIndex: 0 },
    { voterId: "VG-0005", name: "Demo Voter Five", age: 55, boothIndex: 0 },
    { voterId: "VG-0006", name: "Demo Voter Six", age: 30, boothIndex: 1 },
    { voterId: "VG-0007", name: "Demo Voter Seven", age: 62, boothIndex: 1 },
    { voterId: "VG-0008", name: "Demo Voter Eight", age: 27, boothIndex: 1 },
    { voterId: "VG-0009", name: "Demo Voter Nine", age: 38, boothIndex: 1 },
    { voterId: "VG-0010", name: "Demo Voter Ten", age: 45, boothIndex: 1 },
  ];
  voterSeed.forEach((v) =>
    db
      .insert(voters)
      .values({
        voterId: v.voterId,
        name: v.name,
        age: v.age,
        constituencyId,
        pollingBoothId: booths[v.boothIndex].id,
        faceReferenceImage: `/demo-assets/faces/${v.voterId}.png`,
        registered: true,
        hasVoted: false,
      })
      .run()
  );

  const officer = db.select().from(users).all().find((u) => u.username === "officer01")!;

  // One sample query, raised by the booth officer (Level 4) and addressed
  // to the constituency admin (Level 3) — exercises the same insert path
  // query.service.raiseQuery uses, so the demo starts with something to
  // see in the query console.
  db.insert(queries)
    .values({
      raisedByUserId: officer.id,
      raisedByRole: "BOOTH_OFFICER",
      originLevel: 4,
      addressedToLevel: 3,
      boothId: booths[0].id,
      constituencyId,
      districtId,
      issue: "Printer out of ink",
      description: "The booth's receipt printer is out of ink; requesting a spare cartridge.",
      status: "OPEN",
    })
    .run();

  console.log("Seed complete:");
  console.log("  District:", districtId);
  console.log("  Constituency:", constituencyId);
  console.log("  Admin login: admin01 / Admin@123 (Level 3 — Rama Nagar — Kavya Reddy)");
  console.log("  Officer login: officer01 / Officer@123 (Level 4 — booth RN-201 — Arjun Menon)");
  console.log("  District Election Officer login: deo01 / District@123 (Level 2 — Vijayawada District — Divya Prasad)");
  console.log("  State Administrative Election Officer login: saeo01 / State@123 (Level 1 — state-wide — Ramesh Iyer)");
  console.log(`  ${candidateSeed.length} candidates, ${voterSeed.length} voters, 2 booths, 1 sample query.`);
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exitCode = 1;
  })
  .finally(() => rawSqlite.close());
