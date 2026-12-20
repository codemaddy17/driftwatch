import { createHash, randomBytes } from "node:crypto";
import type { Store, User } from "@driftwatch/db";
import { hashPassword, verifyPassword } from "./password.ts";

export type { User };

export type AuthResult = { ok: true; token: string; expires: Date } | { ok: false; error: string };

export interface Auth {
  signUp(email: string, password: string): Promise<AuthResult>;
  logIn(email: string, password: string): Promise<AuthResult>;
  currentUser(token: string | undefined): Promise<User | undefined>;
  logOut(token: string | undefined): Promise<void>;
}

const SESSION_MS = 30 * 24 * 3600_000;
const LOCK_MS = 15 * 60_000;
const MAX_FAILURES = 5;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 200; // Hashing cost grows with length; nobody types more than this.

const WRONG = { ok: false, error: "Wrong email or password." } as const;

/** Only the hash of a session token is stored, so a leaked database can't be used to log in. */
const digest = (token: string) => createHash("sha256").update(token).digest("hex");

const normalizeEmail = (email: string) => email.trim().toLowerCase();

export function createAuth(store: Store, now: () => Date = () => new Date()): Auth {
  /* Failed logins per email, in memory: restarting the server clears them. */
  const failures = new Map<string, { count: number; since: number }>();
  /* Verified against when there's no such account, so both cases take as long. */
  let decoy: Promise<string> | undefined;

  async function startSession(userId: number): Promise<AuthResult> {
    const token = randomBytes(32).toString("base64url");
    const expires = new Date(now().getTime() + SESSION_MS);
    await store.createSession(userId, digest(token), expires);
    return { ok: true, token, expires };
  }

  return {
    async signUp(rawEmail, password) {
      const email = normalizeEmail(rawEmail);
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return { ok: false, error: "Enter a valid email address." };
      }
      if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD) {
        return { ok: false, error: "Use a password of 8 to 200 characters." };
      }
      const user = await store.createUser(email, await hashPassword(password));
      if (!user) return { ok: false, error: "That email already has an account. Log in instead." };
      return startSession(user.id);
    },

    async logIn(rawEmail, password) {
      const email = normalizeEmail(rawEmail);
      const time = now().getTime();
      let record = failures.get(email);
      if (record && time - record.since > LOCK_MS) record = undefined;
      if (record && record.count >= MAX_FAILURES) {
        return { ok: false, error: "Too many wrong passwords. Try again in 15 minutes." };
      }
      // Count the attempt before the slow check, so parallel guesses can't all slip through.
      failures.set(email, { count: (record?.count ?? 0) + 1, since: record?.since ?? time });

      if (password.length > MAX_PASSWORD) return WRONG;
      const user = await store.findUser(email);
      const stored = user?.passwordHash ?? (await (decoy ??= hashPassword("no such account")));
      if (!(await verifyPassword(password, stored)) || !user) return WRONG;
      failures.delete(email);
      return startSession(user.id);
    },

    async currentUser(token) {
      return token ? store.sessionUser(digest(token), now()) : undefined;
    },

    async logOut(token) {
      if (token) await store.deleteSession(digest(token));
    },
  };
}
