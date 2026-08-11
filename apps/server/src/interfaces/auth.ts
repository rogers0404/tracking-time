import type { Request } from "express";
import type { AuthenticatedUser } from "@tracking/contracts";
import type { UserRepository } from "@tracking/domain";

export async function authenticate(request: Request, users: UserRepository): Promise<AuthenticatedUser> {
  const userId = request.header("x-user-id") ?? "local-user";
  const user = await users.findAuthenticatedUser(userId);
  if (!user) throw Object.assign(new Error("Unauthorized."), { statusCode: 401 });
  return user;
}

export function requireAdmin(request: Request, adminToken: string): void {
  if (request.header("authorization") !== `Bearer ${adminToken}`) {
    throw Object.assign(new Error("Admin access required."), { statusCode: 403 });
  }
}
