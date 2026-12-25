import { userRepository } from "../repositories/user.repository";
import { verifyPassword } from "../utils/password";
import { signToken } from "../utils/jwt";
import { AppError } from "../errors/AppError";
import { auditService } from "./audit.service";
import type { LoginInput } from "../validators/auth.validators";
import type { Role } from "../types/jwt.types";

// A precomputed bcrypt hash of an arbitrary string, used only so that a
// login attempt against a nonexistent username still pays the same bcrypt
// cost as a real one (see the timing note in login() below). This is not a
// real credential and matches no real password.
const DUMMY_HASH = "$2b$12$CwTycUXWue0Thq9StjUM0uJ8O2AXvvfxjTd8HBGiK0hpDDgqmBQ0m";

export const authService = {
  async login(input: LoginInput) {
    const user = userRepository.findByUsername(input.username);

    // Same generic message whether the username doesn't exist or the
    // password is wrong — never confirm to a caller which one it was.
    const invalidCreds = () => {
      auditService.log({
        userId: user?.id ?? null,
        action: "LOGIN_FAILURE",
        entityType: "User",
        entityId: user?.id ?? null,
        metadata: { username: input.username },
      });
      return AppError.unauthenticated("Invalid username or password.");
    };

    // Always run a bcrypt compare, even for a username that doesn't exist —
    // comparing against a fixed dummy hash when there's no real user keeps
    // the response time indistinguishable from a real-but-wrong-password
    // attempt. Skipping this for an unknown username would let an attacker
    // enumerate valid usernames purely by timing the login endpoint.
    const passwordOk = await verifyPassword(input.password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !passwordOk) throw invalidCreds();

    const token = signToken({
      userId: user.id,
      role: user.role as Role,
      constituencyId: user.constituencyId,
      boothId: user.boothId,
      districtId: user.districtId,
    });

    auditService.log({
      userId: user.id,
      action: "LOGIN_SUCCESS",
      entityType: "User",
      entityId: user.id,
    });

    return {
      token,
      user: {
        id: user.id,
        username: user.username,
        name: user.name,
        role: user.role,
        constituencyId: user.constituencyId,
        boothId: user.boothId,
        districtId: user.districtId,
      },
    };
  },
};
