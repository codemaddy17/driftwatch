import os from "node:os";
import path from "node:path";
import { createAuth, type Auth, type User } from "@driftwatch/auth";
import { openStore } from "@driftwatch/db";
import { cookies } from "next/headers";

const COOKIE = "dw_session";

/* Server-only. One database connection per process, kept across dev-server reloads. */
const shared = globalThis as typeof globalThis & { driftwatchAuth?: Promise<Auth> };

export function auth(): Promise<Auth> {
  shared.driftwatchAuth ??= openStore(
    process.env.DATABASE_URL ||
      path.join(process.env.DRIFTWATCH_HOME || path.join(os.homedir(), ".driftwatch"), "web"),
  )
    .then((store) => createAuth(store))
    .catch((err: unknown) => {
      shared.driftwatchAuth = undefined; // try again on the next request
      throw err;
    });
  return shared.driftwatchAuth;
}

export async function currentUser(): Promise<User | undefined> {
  const token = (await cookies()).get(COOKIE)?.value;
  return token ? (await auth()).currentUser(token) : undefined;
}

export async function setSession(token: string, expires: Date): Promise<void> {
  (await cookies()).set(COOKIE, token, {
    expires,
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
}

export async function endSession(): Promise<void> {
  const jar = await cookies();
  await (await auth()).logOut(jar.get(COOKIE)?.value);
  jar.delete(COOKIE);
}
