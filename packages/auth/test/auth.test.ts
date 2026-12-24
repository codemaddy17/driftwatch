import { openStore, type Store } from "@driftwatch/db";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createAuth, MailRefused, type Auth, type Email } from "../src/index.ts";

const PASSWORD = "correct-horse-battery";
const IP = "203.0.113.1";
const ELSEWHERE = "198.51.100.9";
const MINUTE = 60_000;

describe("accounts", () => {
  let store: Store;
  let auth: Auth;
  let time: number;
  let sent: Email[];
  beforeEach(async () => {
    store = await openStore();
    time = Date.parse("2026-12-20T00:00:00Z");
    sent = [];
    auth = createAuth(store, {
      appUrl: "https://driftwatch.test",
      send: async (email) => void sent.push(email),
      now: () => new Date(time),
    });
  });
  afterEach(() => store.close());

  /** The token in the link of the last email sent. */
  const emailed = () => {
    const link = /https:\/\/driftwatch\.test\/set-password\?token=([\w-]+)/.exec(sent.at(-1)?.text ?? "");
    if (!link) throw new Error("no link was sent");
    return link[1]!;
  };
  const register = async (email = "ada@example.com") => {
    await auth.requestLink(email, IP);
    const r = await auth.setPassword(emailed(), PASSWORD);
    if (!r.ok) throw new Error(r.error);
    return r.token;
  };

  it("puts the link's expiry in the subject, so mail apps don't stack new emails under expired ones", async () => {
    await auth.requestLink("ada@example.com", IP);
    expect(sent.at(-1)!.subject).toBe("Finish signing up to Driftwatch (link expires 01:00 UTC)");
    time += 2 * 60 * MINUTE;
    await auth.requestLink("ada@example.com", IP);
    expect(sent.at(-1)!.subject).toBe("Finish signing up to Driftwatch (link expires 03:00 UTC)");
  });

  it("says plainly when the email service won't deliver to an address", async () => {
    const refusing = createAuth(store, {
      appUrl: "https://driftwatch.test",
      send: async () => {
        throw new MailRefused(403, "You can only send testing emails to your own email address.");
      },
      now: () => new Date(time),
    });
    const r = await refusing.requestLink("bob@example.com", IP);
    expect(r).toMatchObject({ ok: false });
    expect(r.ok ? "" : r.error).toMatch(/can't send email to that address yet/);
  });

  it("tells whether a link still works, without using it up", async () => {
    await auth.requestLink("ada@example.com", IP);
    const token = emailed();
    expect(await auth.linkWorks(token)).toBe(true);
    expect(await auth.linkWorks(token)).toBe(true);
    expect(await auth.linkWorks("not-a-token")).toBe(false);
    time += 61 * MINUTE;
    expect(await auth.linkWorks(token)).toBe(false);
  });

  it("creates the account only once the emailed link is used", async () => {
    expect(await auth.requestLink("Ada@Example.com ", IP)).toEqual({ ok: true });
    expect(sent.at(-1)).toMatchObject({ to: "ada@example.com" });
    expect(await store.findUser("ada@example.com")).toBeUndefined();

    const r = await auth.setPassword(emailed(), PASSWORD);
    expect(r.ok).toBe(true);
    expect(await auth.currentUser(r.ok ? r.token : "")).toMatchObject({ email: "ada@example.com" });
  });

  it("answers the same whether or not the email has an account, but words the email differently", async () => {
    const fresh = await auth.requestLink("ada@example.com", IP);
    expect(sent.at(-1)?.subject).toMatch(/^Finish signing up to Driftwatch \(/);
    await auth.setPassword(emailed(), PASSWORD);
    expect(await auth.requestLink("ada@example.com", IP)).toEqual(fresh);
    expect(sent.at(-1)?.subject).toMatch(/^Reset your Driftwatch password \(/);
  });

  it("resets a password and signs out every other session", async () => {
    const old = await register();
    await auth.requestLink("ada@example.com", IP);
    await auth.setPassword(emailed(), "a-brand-new-secret");
    expect(await auth.currentUser(old)).toBeUndefined();
    expect(await auth.logIn("ada@example.com", PASSWORD, IP)).toMatchObject({ ok: false });
    expect(await auth.logIn("ada@example.com", "a-brand-new-secret", IP)).toMatchObject({ ok: true });
  });

  it("lets a link work once, and voids earlier links when one is used", async () => {
    await auth.requestLink("ada@example.com", IP);
    const first = emailed();
    await auth.requestLink("ada@example.com", IP);
    const second = emailed();
    expect(await auth.setPassword(second, PASSWORD)).toMatchObject({ ok: true });
    for (const token of [first, second]) {
      expect(await auth.setPassword(token, PASSWORD)).toMatchObject({ ok: false });
    }
  });

  it("expires a link after an hour", async () => {
    await auth.requestLink("ada@example.com", IP);
    time += 60 * MINUTE + 1;
    expect(await auth.setPassword(emailed(), PASSWORD)).toEqual({
      ok: false,
      error: "That link has expired or was already used. Ask for a new one.",
    });
  });

  it("keeps the link usable when the password is rejected", async () => {
    await auth.requestLink("ada@example.com", IP);
    expect(await auth.setPassword(emailed(), "short12")).toMatchObject({ ok: false });
    expect(await auth.setPassword(emailed(), "x".repeat(201))).toMatchObject({ ok: false });
    expect(await auth.setPassword(emailed(), PASSWORD)).toMatchObject({ ok: true });
  });

  it.each(["", "ada", "ada@", "ada@host", "a b@example.com"])("sends nothing to %j", async (email) => {
    expect(await auth.requestLink(email, IP)).toEqual({ ok: false, error: "Enter a valid email address." });
    expect(sent).toHaveLength(0);
  });

  it("stops sending after three links to an email in an hour", async () => {
    for (let i = 0; i < 3; i++) await auth.requestLink("ada@example.com", IP);
    expect(await auth.requestLink("ada@example.com", ELSEWHERE)).toMatchObject({ ok: false });
    expect(sent).toHaveLength(3);
    time += 60 * MINUTE + 1;
    expect(await auth.requestLink("ada@example.com", IP)).toEqual({ ok: true });
  });

  it("stops one visitor mailing lots of different addresses", async () => {
    for (let i = 0; i < 10; i++) await auth.requestLink(`p${i}@example.com`, IP);
    expect(await auth.requestLink("p10@example.com", IP)).toMatchObject({ ok: false });
  });

  it("says nothing about which part of a login was wrong", async () => {
    await register();
    const wrong = await auth.logIn("ada@example.com", "not-the-password", IP);
    expect(wrong).toEqual({ ok: false, error: "Wrong email or password." });
    expect(await auth.logIn("bob@example.com", PASSWORD, IP)).toEqual(wrong);
  });

  it("pauses a guesser without locking the owner out", async () => {
    await register();
    for (let i = 0; i < 5; i++) await auth.logIn("ada@example.com", "not-the-password", ELSEWHERE);
    expect(await auth.logIn("ada@example.com", PASSWORD, ELSEWHERE)).toMatchObject({
      ok: false,
      error: expect.stringContaining("15 minutes"),
    });
    expect(await auth.logIn("ada@example.com", PASSWORD, IP)).toMatchObject({ ok: true });
    time += 15 * MINUTE + 1;
    expect(await auth.logIn("ada@example.com", PASSWORD, ELSEWHERE)).toMatchObject({ ok: true });
  });

  it("stops one visitor trying many accounts", async () => {
    for (let i = 0; i < 30; i++) await auth.logIn(`p${i}@example.com`, "guess-guess", ELSEWHERE);
    expect(await auth.logIn("p30@example.com", "guess-guess", ELSEWHERE)).toMatchObject({
      error: expect.stringContaining("15 minutes"),
    });
  });

  it("deletes an account only with its password", async () => {
    const token = await register();
    expect(await auth.deleteAccount(token, "not-the-password", IP)).toMatchObject({ ok: false });
    expect(await auth.deleteAccount(token, PASSWORD, IP)).toEqual({ ok: true });
    expect(await auth.currentUser(token)).toBeUndefined();
    expect(await store.findUser("ada@example.com")).toBeUndefined();
  });

  it("stores neither the password nor any token as given", async () => {
    const session = await register();
    await auth.requestLink("ada@example.com", IP);
    const stored = await store.findUser("ada@example.com");
    expect(stored?.passwordHash).not.toContain(PASSWORD);
    expect(await store.sessionUser(session, new Date(time))).toBeUndefined();
    expect(await store.emailForToken(emailed(), new Date(time))).toBeUndefined();
  });

  it("forgets the session on log out and after 30 days", async () => {
    const first = await register();
    await auth.logOut(first);
    expect(await auth.currentUser(first)).toBeUndefined();
    const second = await auth.logIn("ada@example.com", PASSWORD, IP);
    time += 30 * 24 * 60 * MINUTE + 1;
    expect(await auth.currentUser(second.ok ? second.token : "")).toBeUndefined();
    expect(await auth.currentUser(undefined)).toBeUndefined();
  });
});
