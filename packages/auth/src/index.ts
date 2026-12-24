import { createHash, randomBytes } from "node:crypto";
import type { Store, User } from "@driftwatch/db";
import { MailRefused, type Send } from "./mail.ts";
import { hashPassword, verifyPassword } from "./password.ts";

export { createMailer, MailRefused, type Email, type Send } from "./mail.ts";
export type { User };

export type Result = { ok: true } | { ok: false; error: string };
export type AuthResult = { ok: true; token: string; expires: Date } | { ok: false; error: string };

export interface Auth {
  /**
   * Emails a link for choosing a password: to finish signing up, or to reset a forgotten one.
   * The answer is the same either way, so it doesn't reveal who has an account.
   */
  requestLink(email: string, ip: string): Promise<Result>;
  /** Whether an emailed link still works. Doesn't use it up, so a page can check before asking for a password. */
  linkWorks(linkToken: string): Promise<boolean>;
  /** Uses an emailed link. This is what proves the address is the person's own. */
  setPassword(linkToken: string, password: string): Promise<AuthResult>;
  logIn(email: string, password: string, ip: string): Promise<AuthResult>;
  currentUser(token: string | undefined): Promise<User | undefined>;
  logOut(token: string | undefined): Promise<void>;
  deleteAccount(token: string | undefined, password: string, ip: string): Promise<Result>;
}

export interface AuthOptions {
  /** Public address of the website, used in emailed links. Never taken from a request. */
  appUrl: string;
  send: Send;
  now?: () => Date;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const SESSION_MS = 30 * 24 * HOUR;
const LINK_MS = HOUR;
const LOGIN_WINDOW = 15 * MINUTE;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 200; // Hashing cost grows with length; nobody types more than this.

/* Wrong passwords per 15 minutes. The tight limit is per visitor *and* email, so a stranger
   guessing doesn't lock the owner out; the email-wide one only stops a large botnet. */
const PER_VISITOR_EMAIL = 5;
const PER_VISITOR = 30;
const PER_EMAIL = 100;
/* Links sent per hour. */
const LINKS_PER_EMAIL = 3;
const LINKS_PER_VISITOR = 10;

const WRONG = { ok: false, error: "Wrong email or password." } as const;
const SLOW_DOWN = { ok: false, error: "Too many attempts. Try again in 15 minutes." } as const;
const STALE = { ok: false, error: "That link has expired or was already used. Ask for a new one." } as const;

/** Only hashes of tokens are stored, so a leaked database can't be used to get in. */
export const digest = (token: string) => createHash("sha256").update(token).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");
const normalizeEmail = (email: string) => email.trim().toLowerCase();
const validEmail = (email: string) => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

export function createAuth(store: Store, { appUrl, send, now = () => new Date() }: AuthOptions): Auth {
  /* Verified against when there's no such account, so both cases take as long. */
  let decoy: Promise<string> | undefined;

  /** Counts this attempt and says whether it is over the limit. Counting first stops parallel guesses. */
  async function over(key: string, limit: number, window: number): Promise<boolean> {
    const at = now();
    return (await store.countAttempt(key, at, new Date(at.getTime() - window))) > limit;
  }

  async function startSession(userId: number): Promise<AuthResult> {
    const token = newToken();
    const expires = new Date(now().getTime() + SESSION_MS);
    await store.createSession(userId, digest(token), expires);
    return { ok: true, token, expires };
  }

  async function passwordMatches(email: string, password: string): Promise<User | undefined> {
    const user = await store.findUser(email);
    const stored = user?.passwordHash ?? (await (decoy ??= hashPassword("no such account")));
    return (await verifyPassword(password, stored)) && user ? { id: user.id, email: user.email } : undefined;
  }

  return {
    async requestLink(rawEmail, ip) {
      const email = normalizeEmail(rawEmail);
      if (!validEmail(email)) return { ok: false, error: "Enter a valid email address." };
      // The visitor limit goes first, so a blocked visitor can't use up an address's allowance.
      if ((await over(`link-ip:${ip}`, LINKS_PER_VISITOR, HOUR)) || (await over(`link:${email}`, LINKS_PER_EMAIL, HOUR))) {
        return { ok: false, error: "Too many emails requested. Try again in an hour." };
      }
      const time = now().getTime();
      await store.prune(new Date(time), new Date(time - 24 * HOUR));

      const exists = (await store.findUser(email)) !== undefined;
      const token = newToken();
      await store.createEmailToken(digest(token), email, new Date(time + LINK_MS));
      const link = `${appUrl.replace(/\/$/, "")}/set-password?token=${token}`;
      const what = exists ? "reset your password" : "choose a password and finish signing up";
      // The expiry in the subject also keeps mail apps from stacking a new link under an expired one.
      const expires = `${new Date(time + LINK_MS).toISOString().slice(11, 16)} UTC`;
      try {
        await send({
          to: email,
          subject: `${exists ? "Reset your Driftwatch password" : "Finish signing up to Driftwatch"} (link expires ${expires})`,
          text: `Open this link within an hour to ${what}:\n\n${link}\n\nIf you didn't ask for this, ignore this email.`,
        });
      } catch (err) {
        // 403/422: the service won't deliver to this address (for example a test sender that only reaches its owner).
        if (err instanceof MailRefused && (err.status === 403 || err.status === 422)) {
          console.error(`driftwatch: ${err.message}`);
          return { ok: false, error: "We can't send email to that address yet. Check it, or try again later." };
        }
        throw err;
      }
      return { ok: true };
    },

    async linkWorks(linkToken) {
      return linkToken.length > 0 && (await store.emailForToken(digest(linkToken), now())) !== undefined;
    },

    async setPassword(linkToken, password) {
      const hash = digest(linkToken);
      if (!(await store.emailForToken(hash, now()))) return STALE;
      // Checked before the link is used up, so a rejected password can be tried again.
      if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD) {
        return { ok: false, error: "Use a password of 8 to 200 characters." };
      }
      const passwordHash = await hashPassword(password);
      const email = await store.consumeEmailToken(hash, now());
      if (!email) return STALE;
      const user = await store.setPassword(email, passwordHash);
      await store.deleteSessions(user.id);
      return startSession(user.id);
    },

    async logIn(rawEmail, password, ip) {
      const email = normalizeEmail(rawEmail);
      if (!validEmail(email) || password.length > MAX_PASSWORD) return WRONG;
      const mine = `login:${ip} ${email}`;
      if (
        (await over(`login-ip:${ip}`, PER_VISITOR, LOGIN_WINDOW)) ||
        (await over(mine, PER_VISITOR_EMAIL, LOGIN_WINDOW)) ||
        (await over(`login-email:${email}`, PER_EMAIL, LOGIN_WINDOW))
      ) {
        return SLOW_DOWN;
      }
      const user = await passwordMatches(email, password);
      if (!user) return WRONG;
      await store.clearAttempts(mine);
      const time = now().getTime();
      await store.prune(new Date(time), new Date(time - 24 * HOUR));
      return startSession(user.id);
    },

    async currentUser(token) {
      return token ? store.sessionUser(digest(token), now()) : undefined;
    },

    async logOut(token) {
      if (token) await store.deleteSession(digest(token));
    },

    async deleteAccount(token, password, ip) {
      const user = await this.currentUser(token);
      if (!user) return { ok: false, error: "Log in again first." };
      if (await over(`delete:${ip} ${user.email}`, PER_VISITOR_EMAIL, LOGIN_WINDOW)) return SLOW_DOWN;
      if (password.length > MAX_PASSWORD || !(await passwordMatches(user.email, password))) {
        return { ok: false, error: "Wrong password." };
      }
      await store.deleteUser(user);
      return { ok: true };
    },
  };
}
