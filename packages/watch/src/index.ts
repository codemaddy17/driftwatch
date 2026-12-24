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

/** A watched repo as the account page sees it: never a token or a webhook URL. */
export type ListedWatch = Watch & { reports: Report[]; slack?: { ending: string } };
export type TokenResult = { ok: true; token: string } | { ok: false; error: string };
export interface AlertSettings {
  email: boolean;
  slack: SlackStatus;
}

export interface Watches {
  /** Starts watching a repo. The token is only ever returned here and by rotateToken. */
  add(userId: number, name: string): Promise<AddResult>;
  list(userId: number): Promise<ListedWatch[]>;
  /** Replaces a repo's token; the old one stops working at once. */
  rotateToken(userId: number, id: number): Promise<TokenResult>;
  remove(userId: number, id: number): Promise<boolean>;
  /** Saves a report sent with a watch's token, and emails its owner about breakage they haven't seen. */
  ingest(token: string, body: unknown): Promise<IngestResult>;
  /** Saves a Slack incoming-webhook URL once a test message gets through. */
  connectSlack(userId: number, url: string): Promise<Result>;
  disconnectSlack(userId: number): Promise<void>;
  /** Whether Slack is connected; the URL itself is never handed back. */
  slack(userId: number): Promise<SlackStatus>;
  /** A Slack channel for one repo, used instead of the account's. Saved once a test message gets through. */
  connectRepoSlack(userId: number, id: number, url: string): Promise<Result>;
  disconnectRepoSlack(userId: number, id: number): Promise<void>;
  setEmailAlerts(userId: number, on: boolean): Promise<void>;
  settings(userId: number): Promise<AlertSettings>;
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
  async function slackStatus(userId: number): Promise<SlackStatus> {
    const url = await store.slackWebhook(userId);
    return url ? { connected: true, ending: url.slice(-4) } : { connected: false };
  }

  /** Checks a Slack URL and sends it a test message; the cleaned URL, or why not. */
  async function verifySlack(rawUrl: string, what: string): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
    const url = rawUrl.trim();
    if (url.length > MAX_HOOK || !SLACK_HOOK.test(url)) {
      return { ok: false, error: "Paste a Slack incoming webhook URL: https://hooks.slack.com/services/…" };
    }
    try {
      await postSlack(url, `Driftwatch is connected. New breakage in ${what} (Stripe, OpenAI or Twilio) will show up here.`);
    } catch {
      return { ok: false, error: "Slack didn't accept a test message at that URL. Check it and try again." };
    }
    return { ok: true, url };
  }

  async function alert(
    watch: Watch & { email: string; emailAlerts: boolean; slackWebhook?: string; watchSlackWebhook?: string },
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
    const deliveries: Promise<void>[] = [];
    if (watch.emailAlerts) deliveries.push(send({ to: watch.email, subject: `Driftwatch: ${summary}`, text: body }));
    // A repo's own channel replaces the account's for that repo.
    const hook = watch.watchSlackWebhook ?? watch.slackWebhook;
    if (hook) deliveries.push(postSlack(hook, `*Driftwatch:* ${summary}\n\`\`\`${body}\`\`\``));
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

    async list(userId) {
      return (await store.listWatches(userId)).map(({ slackWebhook, ...w }) =>
        slackWebhook ? { ...w, slack: { ending: slackWebhook.slice(-4) } } : w,
      );
    },

    async rotateToken(userId, id) {
      if (!Number.isSafeInteger(id)) return { ok: false, error: "No such repo." };
      const token = `dw_${newToken()}`;
      return (await store.setWatchToken(userId, id, digest(token))) ? { ok: true, token } : { ok: false, error: "No such repo." };
    },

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
      const checked = await verifySlack(rawUrl, "your watched repos");
      if (!checked.ok) return checked;
      await store.setSlackWebhook(userId, checked.url);
      return { ok: true };
    },

    disconnectSlack: (userId) => store.setSlackWebhook(userId, undefined),

    slack: slackStatus,

    async connectRepoSlack(userId, id, rawUrl) {
      if (!Number.isSafeInteger(id) || !(await store.listWatches(userId)).some((w) => w.id === id)) {
        return { ok: false, error: "No such repo." };
      }
      const checked = await verifySlack(rawUrl, "this repo");
      if (!checked.ok) return checked;
      await store.setWatchSlackWebhook(userId, id, checked.url);
      return { ok: true };
    },

    async disconnectRepoSlack(userId, id) {
      if (Number.isSafeInteger(id)) await store.setWatchSlackWebhook(userId, id, undefined);
    },

    setEmailAlerts: (userId, on) => store.setEmailAlerts(userId, on),

    async settings(userId) {
      const [email, slack] = await Promise.all([store.emailAlerts(userId), slackStatus(userId)]);
      return { email, slack };
    },
  };
}
