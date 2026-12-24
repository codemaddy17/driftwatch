import { digest, newToken, type Send } from "@driftwatch/auth";
import { unseen, type NewReport, type Report, type StoredFinding, type Store, type Watch } from "@driftwatch/db";
import { parseReport, PROVIDERS } from "./parse.ts";

export { parseReport, PROVIDERS } from "./parse.ts";

export type Result = { ok: true } | { ok: false; error: string };
export type SlackStatus = { connected: true; ending: string } | { connected: false };
/** Posts a message to a Slack incoming webhook; throws unless Slack accepts it. */
export type PostSlack = (url: string, text: string) => Promise<void>;

export type AddResult = { ok: true; watch: Watch; token: string } | { ok: false; error: string };
export type IngestResult =
  | { ok: true; newFindings: number; total: number }
  | { ok: false; status: 400 | 401 | 429; error: string };

export interface Watches {
  /** Starts watching a repo. The token is only ever returned here. */
  add(userId: number, name: string): Promise<AddResult>;
  list(userId: number): Promise<(Watch & { reports: Report[] })[]>;
  remove(userId: number, id: number): Promise<boolean>;
  /** Saves a report sent with a watch's token, and emails its owner about breakage they haven't seen. */
  ingest(token: string, body: unknown): Promise<IngestResult>;
  /** Saves a Slack incoming-webhook URL once a test message gets through. */
  connectSlack(userId: number, url: string): Promise<Result>;
  disconnectSlack(userId: number): Promise<void>;
  /** Whether Slack is connected; the URL itself is never handed back. */
  slack(userId: number): Promise<SlackStatus>;
}

export interface WatchOptions {
  appUrl: string;
  send: Send;
  postSlack?: PostSlack;
  now?: () => Date;
}

export const MAX_WATCHES = 20;
const REPORTS_PER_HOUR = 30;
const HOUR = 3_600_000;
/** Lines listed in one email; the account page has the rest. */
const EMAIL_LINES = 20;

const SLACK_HOOK = /^https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9_/-]+$/;
const MAX_HOOK = 300;

export const postToSlack: PostSlack = async (url, text) => {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text }),
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Slack answered ${res.status}.`);
};

const validName = (name: string) => name.length >= 1 && name.length <= 100 && /^[A-Za-z0-9._/-]+$/.test(name);

export function createWatches(
  store: Store,
  { appUrl, send, postSlack = postToSlack, now = () => new Date() }: WatchOptions,
): Watches {
  async function alert(
    watch: Watch & { email: string; slackWebhook?: string },
    found: StoredFinding[],
    report: NewReport,
  ) {
    const n = found.length;
    const lines = found.slice(0, EMAIL_LINES).map((f) => `  ${f.file}:${f.line}  ${f.detail}`);
    if (n > EMAIL_LINES) lines.push(`  ...and ${n - EMAIL_LINES} more`);
    const summary = `${n} new line${n === 1 ? "" : "s"} break${n === 1 ? "s" : ""} in ${watch.name}`;
    const name = PROVIDERS[report.provider]?.name ?? report.provider;
    const body = `${name} ${report.fromTag} -> ${report.toTag}\n\n${lines.join("\n")}\n\nSee everything: ${appUrl}/account\n`;

    // Each channel on its own: one failing must not stop the other.
    const deliveries: Promise<void>[] = [send({ to: watch.email, subject: `Driftwatch: ${summary}`, text: body })];
    if (watch.slackWebhook) deliveries.push(postSlack(watch.slackWebhook, `*Driftwatch:* ${summary}\n\`\`\`${body}\`\`\``));
    for (const r of await Promise.allSettled(deliveries)) {
      if (r.status === "rejected") console.error(`driftwatch: alert for watch ${watch.id} failed:`, r.reason);
    }
  }

  return {
    async add(userId, rawName) {
      const name = rawName.trim();
      if (!validName(name)) {
        return { ok: false, error: "Use the repo's name, like acme/shop: letters, digits, . _ - and /." };
      }
      if ((await store.countWatches(userId)) >= MAX_WATCHES) {
        return { ok: false, error: `You can watch up to ${MAX_WATCHES} repos.` };
      }
      const token = `dw_${newToken()}`;
      const watch = await store.addWatch(userId, name, digest(token));
      return { ok: true, watch, token };
    },

    list: (userId) => store.listWatches(userId),

    async remove(userId, id) {
      // The id comes from a form field, so it can be anything.
      return Number.isSafeInteger(id) ? store.removeWatch(userId, id) : false;
    },

    async ingest(token, body) {
      const watch = await store.watchForToken(digest(token));
      if (!watch) return { ok: false, status: 401, error: "Unknown token. Copy it again from your account page." };

      const at = now();
      const count = await store.countAttempt(`report:${watch.id}`, at, new Date(at.getTime() - HOUR));
      if (count > REPORTS_PER_HOUR) return { ok: false, status: 429, error: "Too many reports. Try again in an hour." };

      const report = parseReport(body);
      if (!report) return { ok: false, status: 400, error: "That isn't output from driftwatch check --json." };

      const before = await store.lastReport(watch.id, report.provider);
      await store.saveReport(watch.id, report);
      const found = unseen(report.findings, before?.findings ?? []);
      if (found.length > 0) await alert(watch, found, report);
      return { ok: true, newFindings: found.length, total: report.findings.length };
    },

    async connectSlack(userId, rawUrl) {
      const url = rawUrl.trim();
      if (url.length > MAX_HOOK || !SLACK_HOOK.test(url)) {
        return { ok: false, error: "Paste a Slack incoming webhook URL: https://hooks.slack.com/services/…" };
      }
      try {
        await postSlack(url, "Driftwatch is connected. New breakage in your watched repos (Stripe, OpenAI or Twilio) will show up here.");
      } catch {
        return { ok: false, error: "Slack didn't accept a test message at that URL. Check it and try again." };
      }
      await store.setSlackWebhook(userId, url);
      return { ok: true };
    },

    disconnectSlack: (userId) => store.setSlackWebhook(userId, undefined),

    async slack(userId) {
      const url = await store.slackWebhook(userId);
      return url ? { connected: true, ending: url.slice(-4) } : { connected: false };
    },
  };
}
