import { digest, type Email } from "@driftwatch/auth";
import { openStore, type Store } from "@driftwatch/db";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createWatches, type Watches } from "../src/index.ts";
import { checkJson, finding } from "./fixtures.ts";

const HOUR = 3_600_000;

describe("watches", () => {
  let store: Store;
  let watches: Watches;
  let time: number;
  let sent: Email[];
  let failSend: boolean;
  let slack: { url: string; text: string }[];
  let slackStatus: number;
  let ada: number;
  beforeEach(async () => {
    store = await openStore();
    time = Date.parse("2026-12-24T00:00:00Z");
    sent = [];
    failSend = false;
    slack = [];
    slackStatus = 200;
    watches = createWatches(store, {
      postSlack: async (url, text) => {
        slack.push({ url, text });
        if (slackStatus !== 200) throw new Error(`Slack answered ${slackStatus}`);
      },
      appUrl: "https://driftwatch.test",
      send: async (email) => {
        if (failSend) throw new Error("mail down");
        sent.push(email);
      },
      now: () => new Date(time),
    });
    ada = (await store.setPassword("ada@example.com", "h")).id;
  });
  afterEach(() => store.close());

  const add = async (name = "acme/shop") => {
    const r = await watches.add(ada, name);
    if (!r.ok) throw new Error(r.error);
    return r;
  };

  it("rejects names that aren't repo names", async () => {
    for (const name of ["", "../x y", "a".repeat(101), "café/shop"]) {
      expect(await watches.add(ada, name)).toMatchObject({ ok: false });
    }
  });

  it("stops at 20 watches per user", async () => {
    for (let i = 0; i < 20; i++) await add(`acme/r${i}`);
    expect(await watches.add(ada, "acme/one-more")).toMatchObject({ ok: false });
  });

  it("returns a token once and stores only its hash", async () => {
    const { token, watch } = await add();
    expect(token).toMatch(/^dw_[\w-]{43}$/);
    expect(await store.watchForToken(digest(token))).toMatchObject({ id: watch.id });
    expect(await store.watchForToken(token)).toBeUndefined();
  });

  it("refuses an unknown token", async () => {
    expect(await watches.ingest("dw_nope", checkJson())).toMatchObject({ ok: false, status: 401 });
  });

  it("refuses a malformed report and saves nothing", async () => {
    const { token, watch } = await add();
    expect(await watches.ingest(token, { ...checkJson(), to: {} })).toMatchObject({ ok: false, status: 400 });
    expect(await store.lastReport(watch.id, "stripe")).toBeUndefined();
  });

  it("emails the owner about breakage the first time it's reported", async () => {
    const { token } = await add();
    expect(await watches.ingest(token, checkJson([finding([{ file: "a.ts", line: 7, column: 1 }])]))).toEqual({
      ok: true,
      newFindings: 1,
      total: 1,
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe("ada@example.com");
    expect(sent[0]!.subject).toBe("Driftwatch: 1 new line breaks in acme/shop");
    expect(sent[0]!.text).toContain("a.ts:7");
    expect(sent[0]!.text).toContain("https://driftwatch.test/account");
  });

  it("doesn't email again when the same breakage has only moved", async () => {
    const { token } = await add();
    await watches.ingest(token, checkJson([finding([{ file: "a.ts", line: 7, column: 1 }])]));
    expect(await watches.ingest(token, checkJson([finding([{ file: "a.ts", line: 9, column: 1 }])]))).toMatchObject({
      newFindings: 0,
      total: 1,
    });
    expect(sent).toHaveLength(1);
  });

  it("saves a clean report without emailing", async () => {
    const { token, watch } = await add();
    await watches.ingest(token, checkJson([finding()]));
    expect(await watches.ingest(token, checkJson([]))).toMatchObject({ ok: true, newFindings: 0, total: 0 });
    expect(sent).toHaveLength(1);
    expect((await store.lastReport(watch.id, "stripe"))!.findings).toEqual([]);
  });

  it("accepts 30 reports an hour per watch", async () => {
    const { token } = await add();
    for (let i = 0; i < 30; i++) expect(await watches.ingest(token, checkJson([]))).toMatchObject({ ok: true });
    expect(await watches.ingest(token, checkJson([]))).toMatchObject({ ok: false, status: 429 });
    time += HOUR + 1;
    expect(await watches.ingest(token, checkJson([]))).toMatchObject({ ok: true });
  });

  it("keeps the report when the email fails", async () => {
    const { token, watch } = await add();
    failSend = true;
    expect(await watches.ingest(token, checkJson())).toMatchObject({ ok: true, newFindings: 1 });
    expect(await store.lastReport(watch.id, "stripe")).toBeDefined();
  });

  it("stops accepting a removed watch's token", async () => {
    const { token, watch } = await add();
    expect(await watches.remove(ada, watch.id)).toBe(true);
    expect(await watches.ingest(token, checkJson())).toMatchObject({ ok: false, status: 401 });
  });

  it("ignores a remove with an id that isn't a whole number", async () => {
    await add();
    for (const id of [Number.NaN, 1.5, Infinity]) expect(await watches.remove(ada, id)).toBe(false);
    expect(await watches.list(ada)).toHaveLength(1);
  });

  it("lists the user's watches with their latest report per provider", async () => {
    const { token } = await add();
    await watches.ingest(token, checkJson());
    const [w] = await watches.list(ada);
    expect(w).toMatchObject({ name: "acme/shop", reports: [{ provider: "stripe", toTag: "v2608" }] });
  });

  it("tracks breakage per provider, and names the provider in the email", async () => {
    const { token } = await add();
    await watches.ingest(token, checkJson([finding([{ file: "a.ts", line: 7, column: 1 }])]));
    const openaiReport = {
      ...checkJson([finding([{ file: "a.ts", line: 7, column: 1 }])]),
      provider: "openai",
      from: { tag: "6.49.0", version: "6.49.0" },
      to: { tag: "7.82.1", version: "7.82.1" },
    };
    // The same file and change, but for another provider, is new to the owner.
    expect(await watches.ingest(token, openaiReport)).toMatchObject({ ok: true, newFindings: 1 });
    expect(sent).toHaveLength(2);
    expect(sent[1]!.subject).toBe("Driftwatch: 1 new line breaks in acme/shop");
    expect(sent[1]!.text).toContain("OpenAI 6.49.0 -> 7.82.1");
    expect(sent[0]!.text).toContain("Stripe v1442 -> v2608");
  });

  describe("Slack", () => {
    const HOOK = "https://hooks.slack.com/services/T000/B000/abcdEFGH1234";

    it("only accepts Slack incoming-webhook URLs", async () => {
      for (const url of [
        "http://hooks.slack.com/services/T/B/x",
        "https://hooks.slack.com.evil.test/services/T/B/x",
        "https://evil.test/?u=https://hooks.slack.com/services/T/B/x",
        "https://hooks.slack.com/other/T/B/x",
        `${HOOK}${"x".repeat(300)}`,
      ]) {
        expect(await watches.connectSlack(ada, url)).toMatchObject({ ok: false });
      }
      expect(slack).toEqual([]);
      expect(await store.slackWebhook(ada)).toBeUndefined();
    });

    it("saves the URL only after a test message gets through", async () => {
      slackStatus = 404;
      expect(await watches.connectSlack(ada, HOOK)).toMatchObject({ ok: false });
      expect(await store.slackWebhook(ada)).toBeUndefined();

      slackStatus = 200;
      expect(await watches.connectSlack(ada, ` ${HOOK} `)).toEqual({ ok: true });
      expect(slack.at(-1)).toMatchObject({ url: HOOK });
      expect(await watches.slack(ada)).toEqual({ connected: true, ending: "1234" });
    });

    it("disconnects", async () => {
      await watches.connectSlack(ada, HOOK);
      await watches.disconnectSlack(ada);
      expect(await watches.slack(ada)).toEqual({ connected: false });
    });

    it("sends new breakage to Slack as well as email", async () => {
      await watches.connectSlack(ada, HOOK);
      slack = [];
      const { token } = await add();
      await watches.ingest(token, checkJson([finding([{ file: "a.ts", line: 7, column: 1 }])]));
      expect(sent).toHaveLength(1);
      expect(slack).toHaveLength(1);
      expect(slack[0]!.url).toBe(HOOK);
      expect(slack[0]!.text).toContain("acme/shop");
      expect(slack[0]!.text).toContain("a.ts:7");
      expect(slack[0]!.text).toContain("https://driftwatch.test/account");
    });

    it("still emails when Slack fails, and still posts to Slack when email fails", async () => {
      await watches.connectSlack(ada, HOOK);
      const { token } = await add();
      slackStatus = 500;
      await watches.ingest(token, checkJson([finding([{ file: "a.ts", line: 1, column: 1 }])]));
      expect(sent).toHaveLength(1);

      slackStatus = 200;
      failSend = true;
      slack = [];
      expect(await watches.ingest(token, checkJson([finding([{ file: "b.ts", line: 1, column: 1 }])]))).toMatchObject({
        ok: true,
        newFindings: 1,
      });
      expect(slack).toHaveLength(1);
    });
  });

  describe("tokens and alert settings", () => {
    const HOOK = "https://hooks.slack.com/services/T000/B000/accountHook1";
    const REPO_HOOK = "https://hooks.slack.com/services/T000/B000/repoHook5678";
    const broken = () => checkJson([finding([{ file: "a.ts", line: 7, column: 1 }])]);

    it("gives a repo a new token and stops accepting the old one", async () => {
      const { token, watch } = await add();
      expect(await watches.rotateToken(ada + 1, watch.id)).toMatchObject({ ok: false });
      const r = await watches.rotateToken(ada, watch.id);
      if (!r.ok) throw new Error(r.error);
      expect(r.token).toMatch(/^dw_/);
      expect(r.token).not.toBe(token);
      expect(await watches.ingest(token, checkJson([]))).toMatchObject({ ok: false, status: 401 });
      expect(await watches.ingest(r.token, checkJson([]))).toMatchObject({ ok: true });
    });

    it("stops emailing when email alerts are off, and still posts to Slack", async () => {
      await watches.connectSlack(ada, HOOK);
      slack = [];
      await watches.setEmailAlerts(ada, false);
      expect(await watches.settings(ada)).toEqual({ email: false, slack: { connected: true, ending: "ook1" } });
      const { token } = await add();
      expect(await watches.ingest(token, broken())).toMatchObject({ ok: true, newFindings: 1 });
      expect(sent).toEqual([]);
      expect(slack).toHaveLength(1);
    });

    it("posts a repo's alerts to its own Slack channel instead of the account's", async () => {
      await watches.connectSlack(ada, HOOK);
      const { token, watch } = await add();
      expect(await watches.connectRepoSlack(ada, watch.id, "https://evil.test/x")).toMatchObject({ ok: false });
      expect(await watches.connectRepoSlack(ada + 1, watch.id, REPO_HOOK)).toMatchObject({ ok: false });
      expect(await watches.connectRepoSlack(ada, watch.id, REPO_HOOK)).toEqual({ ok: true });
      slack = [];
      await watches.ingest(token, broken());
      expect(slack.map((m) => m.url)).toEqual([REPO_HOOK]);

      const [listed] = await watches.list(ada);
      expect(listed!.slack).toEqual({ ending: "5678" });
      expect(JSON.stringify(listed)).not.toContain("repoHook");

      await watches.disconnectRepoSlack(ada, watch.id);
      expect((await watches.list(ada))[0]!.slack).toBeUndefined();
    });

    it("doesn't save a repo's Slack URL when the test message fails", async () => {
      const { watch } = await add();
      slackStatus = 404;
      expect(await watches.connectRepoSlack(ada, watch.id, REPO_HOOK)).toMatchObject({ ok: false });
      expect((await watches.list(ada))[0]!.slack).toBeUndefined();
    });
  });
});
