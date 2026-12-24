import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export interface Email {
  to: string;
  subject: string;
  text: string;
}

export type Send = (email: Email) => Promise<void>;

/** The email service answered but wouldn't send, with its reason. */
export class MailRefused extends Error {
  readonly status: number;

  constructor(status: number, reason: string) {
    super(`Sending email failed (${status}): ${reason}`);
    this.name = "MailRefused";
    this.status = status;
  }
}

/**
 * Sends through Resend when RESEND_API_KEY and MAIL_FROM are set. Otherwise, in development
 * only, writes each email to the console and to `outbox.txt`: those links sign people in, so
 * a public site must never log them.
 */
export function createMailer(env: Record<string, string | undefined>): Send {
  const { RESEND_API_KEY: key, MAIL_FROM: from } = env;
  if (key && from) return (email) => resend(key, from, email);

  const local = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(env.APP_URL ?? "");
  if (env.NODE_ENV === "production" && !local) {
    throw new Error("Set RESEND_API_KEY and MAIL_FROM: a public site has to send real email.");
  }
  const dir = env.DRIFTWATCH_HOME || path.join(os.homedir(), ".driftwatch");
  return async ({ to, subject, text }) => {
    const message = `To: ${to}\nSubject: ${subject}\n\n${text}\n\n`;
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, "outbox.txt"), message, { mode: 0o600 });
    console.log(`[no mail service configured, email not sent]\n${message}`);
  };
}

async function resend(key: string, from: string, email: Email): Promise<void> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ from, ...email }),
  });
  if (!res.ok) {
    let reason = "no reason given";
    try {
      const body = (await res.json()) as { message?: unknown };
      if (typeof body.message === "string") reason = body.message;
    } catch {
      // not JSON
    }
    throw new MailRefused(res.status, reason);
  }
}
