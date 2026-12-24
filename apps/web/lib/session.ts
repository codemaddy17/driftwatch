import os from "node:os";
import path from "node:path";
import { createAuth, createMailer, type Auth, type User } from "@driftwatch/auth";
import { openStore } from "@driftwatch/db";
import { createWatches, type Watches } from "@driftwatch/watch";
import { cookies, headers } from "next/headers";

const COOKIE = "dw_session";

/* Server-only. One database connection per process, kept across dev-server reloads. */
interface Services {
  auth: Auth;
  watches: Watches;
}

const shared = globalThis as typeof globalThis & { driftwatch?: Promise<Services> };

async function start(): Promise<Services> {
  const { DATABASE_URL, DRIFTWATCH_HOME, NODE_ENV, VERCEL } = process.env;
  const appUrl = process.env.APP_URL || (NODE_ENV === "production" ? "" : "http://localhost:3000");
  if (!appUrl) throw new Error("Set APP_URL to the public address of this site; emailed links use it.");
  if (VERCEL && !DATABASE_URL) {
    throw new Error("Set DATABASE_URL: this host has no disk that keeps the built-in database.");
  }
  const send = createMailer({ ...process.env, APP_URL: appUrl });
  const store = await openStore(
    DATABASE_URL || path.join(DRIFTWATCH_HOME || path.join(os.homedir(), ".driftwatch"), "web"),
  );
  return { auth: createAuth(store, { appUrl, send }), watches: createWatches(store, { appUrl, send }) };
}

function services(): Promise<Services> {
  shared.driftwatch ??= start().catch((err: unknown) => {
    shared.driftwatch = undefined; // try again on the next request
    throw err;
  });
  return shared.driftwatch;
}

export const auth = async (): Promise<Auth> => (await services()).auth;
export const watches = async (): Promise<Watches> => (await services()).watches;

/**
 * The visitor's address, for rate limits only. The last entry of x-forwarded-for is the one the
 * nearest proxy added. Without a proxy a client can set it, so per-account limits back it up.
 */
export async function visitorIp(): Promise<string> {
  return (await headers()).get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
}

export async function sessionToken(): Promise<string | undefined> {
  return (await cookies()).get(COOKIE)?.value;
}

export async function currentUser(): Promise<User | undefined> {
  const token = await sessionToken();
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

export async function clearSession(): Promise<void> {
  (await cookies()).delete(COOKIE);
}
