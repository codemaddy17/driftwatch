import { openStore, type Store } from "@driftwatch/db";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createAuth, type Auth } from "../src/index.ts";

const PASSWORD = "correct-horse-battery";

describe("accounts", () => {
  let store: Store;
  let auth: Auth;
  let time: number;
  beforeEach(async () => {
    store = await openStore();
    time = Date.parse("2026-12-20T00:00:00Z");
    auth = createAuth(store, () => new Date(time));
  });
  afterEach(() => store.close());

  const token = (r: Awaited<ReturnType<Auth["signUp"]>>) => {
    if (!r.ok) throw new Error(r.error);
    return r.token;
  };

  it("signs up and is logged in straight away", async () => {
    const t = token(await auth.signUp("Ada@Example.com ", PASSWORD));
    expect(await auth.currentUser(t)).toMatchObject({ email: "ada@example.com" });
  });

  it("stores neither the password nor the session token as given", async () => {
    const t = token(await auth.signUp("ada@example.com", PASSWORD));
    const stored = await store.findUser("ada@example.com");
    expect(stored?.passwordHash).not.toContain(PASSWORD);
    expect(await store.sessionUser(t, new Date(time))).toBeUndefined();
  });

  it.each(["", "ada", "ada@", "ada@host", "a b@example.com"])("rejects the email %j", async (email) => {
    expect(await auth.signUp(email, PASSWORD)).toMatchObject({ ok: false, error: "Enter a valid email address." });
  });

  it("rejects passwords that are too short or absurdly long", async () => {
    expect(await auth.signUp("ada@example.com", "short12")).toMatchObject({ ok: false });
    expect(await auth.signUp("ada@example.com", "x".repeat(201))).toMatchObject({ ok: false });
  });

  it("allows one account per email, whatever its capitals", async () => {
    await auth.signUp("ada@example.com", PASSWORD);
    expect(await auth.signUp("ADA@example.com", PASSWORD)).toMatchObject({
      ok: false,
      error: "That email already has an account. Log in instead.",
    });
  });

  it("logs in with the right password only, without saying which part was wrong", async () => {
    await auth.signUp("ada@example.com", PASSWORD);
    expect(await auth.logIn("ada@example.com", PASSWORD)).toMatchObject({ ok: true });
    const wrong = await auth.logIn("ada@example.com", "not-the-password");
    const unknown = await auth.logIn("bob@example.com", PASSWORD);
    expect(wrong).toEqual({ ok: false, error: "Wrong email or password." });
    expect(unknown).toEqual(wrong);
  });

  it("pauses an email after five wrong passwords, then lets it try again", async () => {
    await auth.signUp("ada@example.com", PASSWORD);
    for (let i = 0; i < 5; i++) await auth.logIn("ada@example.com", "not-the-password");
    expect(await auth.logIn("ada@example.com", PASSWORD)).toMatchObject({ ok: false, error: expect.stringContaining("15 minutes") });
    time += 15 * 60_000 + 1;
    expect(await auth.logIn("ada@example.com", PASSWORD)).toMatchObject({ ok: true });
  });

  it("forgets the session on log out", async () => {
    const t = token(await auth.signUp("ada@example.com", PASSWORD));
    await auth.logOut(t);
    expect(await auth.currentUser(t)).toBeUndefined();
  });

  it("expires a session after 30 days", async () => {
    const t = token(await auth.signUp("ada@example.com", PASSWORD));
    time += 30 * 24 * 3600_000 + 1;
    expect(await auth.currentUser(t)).toBeUndefined();
  });

  it("treats a missing or made-up token as nobody", async () => {
    expect(await auth.currentUser(undefined)).toBeUndefined();
    expect(await auth.currentUser("made-up")).toBeUndefined();
  });
});
