import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMailer } from "../src/mail.ts";

const message = { to: "ada@example.com", subject: "Hi", text: "https://x.test/set-password?token=abc" };

describe("createMailer", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "dw-mail-"));
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("in development with no mail service, writes the email where the developer can read it", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    await createMailer({ DRIFTWATCH_HOME: home, NODE_ENV: "development" })(message);
    const outbox = path.join(home, "outbox.txt");
    expect(fs.readFileSync(outbox, "utf8")).toContain("token=abc");
    expect(fs.statSync(outbox).mode & 0o077).toBe(0);
  });

  it("never writes links to a log in production", () => {
    expect(() => createMailer({ NODE_ENV: "production", APP_URL: "https://driftwatch.example" })).toThrow(
      /RESEND_API_KEY/,
    );
  });

  it("allows the outbox for a production build served on this machine", () => {
    expect(() => createMailer({ NODE_ENV: "production", APP_URL: "http://localhost:3000" })).not.toThrow();
  });

  it("sends through Resend when it is configured", async () => {
    const fetch = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    await createMailer({ NODE_ENV: "production", RESEND_API_KEY: "test-key", MAIL_FROM: "hi@x.test" })(message);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect(JSON.parse(String(init.body))).toEqual({ from: "hi@x.test", ...message });
  });

  it("fails loudly when Resend refuses", async () => {
    vi.stubGlobal("fetch", async () => new Response("no", { status: 403 }));
    await expect(createMailer({ RESEND_API_KEY: "k", MAIL_FROM: "hi@x.test" })(message)).rejects.toThrow("403");
  });
});
