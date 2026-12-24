import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openStore, unseen, type NewReport, type StoredFinding, type Store } from "../src/index.ts";

const finding = (over: Partial<StoredFinding> = {}): StoredFinding => ({
  kind: "field_removed",
  symbol: "Customer.email",
  detail: "gone",
  file: "a.ts",
  line: 7,
  column: 3,
  ...over,
});

const report = (over: Partial<NewReport> = {}): NewReport => ({
  provider: "stripe",
  fromTag: "v1",
  toTag: "v2",
  upstreamChanges: 3,
  sites: 4,
  unresolved: 0,
  findings: [finding()],
  ...over,
});

describe("watches", () => {
  let store: Store;
  let ada: number;
  let bob: number;
  beforeEach(async () => {
    store = await openStore();
    ada = (await store.setPassword("ada@example.com", "h")).id;
    bob = (await store.setPassword("bob@example.com", "h")).id;
  });
  afterEach(() => store.close());

  it("lists only the user's own watches, newest report attached", async () => {
    const mine = await store.addWatch(ada, "acme/shop", "hash-a");
    await store.addWatch(bob, "acme/shop", "hash-b");

    const before = await store.listWatches(ada);
    expect(before).toHaveLength(1);
    expect(before[0]).toMatchObject({ id: mine.id, userId: ada, name: "acme/shop" });
    expect(before[0]!.reports).toEqual([]);

    await store.saveReport(mine.id, report());
    const [after] = await store.listWatches(ada);
    expect(after!.reports).toHaveLength(1);
    expect(after!.reports[0]).toMatchObject(report());
    expect(after!.reports[0]!.createdAt).toBeInstanceOf(Date);
    expect(await store.countWatches(ada)).toBe(1);
  });

  it("finds a watch by token hash with its owner's email", async () => {
    const w = await store.addWatch(ada, "acme/shop", "hash-a");
    expect(await store.watchForToken("hash-a")).toMatchObject({ id: w.id, userId: ada, email: "ada@example.com" });
    expect(await store.watchForToken("nope")).toBeUndefined();
  });

  it("removes only the owner's watch", async () => {
    const w = await store.addWatch(ada, "acme/shop", "hash-a");
    await store.saveReport(w.id, report());
    expect(await store.removeWatch(bob, w.id)).toBe(false);
    expect(await store.removeWatch(ada, w.id)).toBe(true);
    expect(await store.watchForToken("hash-a")).toBeUndefined();
    expect(await store.lastReport(w.id, "stripe")).toBeUndefined();
  });

  it("deleting the user deletes their watches", async () => {
    await store.addWatch(ada, "acme/shop", "hash-a");
    await store.deleteUser({ id: ada, email: "ada@example.com" });
    expect(await store.watchForToken("hash-a")).toBeUndefined();
  });

  it("keeps a Slack webhook per user and hands it out with the watch", async () => {
    const w = await store.addWatch(ada, "acme/shop", "hash-a");
    expect(await store.slackWebhook(ada)).toBeUndefined();
    expect(await store.watchForToken("hash-a")).toMatchObject({ slackWebhook: undefined });

    await store.setSlackWebhook(ada, "https://hooks.slack.com/services/T/B/x");
    expect(await store.slackWebhook(ada)).toBe("https://hooks.slack.com/services/T/B/x");
    expect(await store.slackWebhook(bob)).toBeUndefined();
    expect(await store.watchForToken("hash-a")).toMatchObject({
      id: w.id,
      slackWebhook: "https://hooks.slack.com/services/T/B/x",
    });

    await store.setSlackWebhook(ada, undefined);
    expect(await store.slackWebhook(ada)).toBeUndefined();
  });

  it("replaces a watch's token, for its owner only", async () => {
    const w = await store.addWatch(ada, "acme/shop", "old-hash");
    expect(await store.setWatchToken(bob, w.id, "bob-hash")).toBe(false);
    expect(await store.setWatchToken(ada, w.id, "new-hash")).toBe(true);
    expect(await store.watchForToken("old-hash")).toBeUndefined();
    expect(await store.watchForToken("new-hash")).toMatchObject({ id: w.id });
  });

  it("keeps email alerts on unless the user turns them off", async () => {
    const w = await store.addWatch(ada, "acme/shop", "hash-a");
    expect(await store.emailAlerts(ada)).toBe(true);
    expect(await store.watchForToken("hash-a")).toMatchObject({ emailAlerts: true });
    await store.setEmailAlerts(ada, false);
    expect(await store.emailAlerts(ada)).toBe(false);
    expect(await store.emailAlerts(bob)).toBe(true);
    expect(await store.watchForToken("hash-a")).toMatchObject({ emailAlerts: false });
  });

  it("keeps a Slack webhook per watch, which the watch's token hands out", async () => {
    const w = await store.addWatch(ada, "acme/shop", "hash-a");
    expect(await store.setWatchSlackWebhook(bob, w.id, "https://hooks.slack.com/services/B")).toBe(false);
    expect(await store.setWatchSlackWebhook(ada, w.id, "https://hooks.slack.com/services/R")).toBe(true);
    expect(await store.watchForToken("hash-a")).toMatchObject({ watchSlackWebhook: "https://hooks.slack.com/services/R" });
    expect((await store.listWatches(ada))[0]).toMatchObject({ slackWebhook: "https://hooks.slack.com/services/R" });
    await store.setWatchSlackWebhook(ada, w.id, undefined);
    expect(await store.watchForToken("hash-a")).toMatchObject({ watchSlackWebhook: undefined });
    expect((await store.listWatches(ada))[0]!.slackWebhook).toBeUndefined();
  });

  it("keeps the newest report per provider", async () => {
    const w = await store.addWatch(ada, "acme/shop", "hash-a");
    await store.saveReport(w.id, report({ provider: "stripe", toTag: "v2" }));
    await store.saveReport(w.id, report({ provider: "openai", fromTag: "6.0.0", toTag: "7.0.0" }));
    await store.saveReport(w.id, report({ provider: "stripe", toTag: "v3" }));
    expect(await store.lastReport(w.id, "stripe")).toMatchObject({ toTag: "v3" });
    expect(await store.lastReport(w.id, "openai")).toMatchObject({ toTag: "7.0.0" });
    expect(await store.lastReport(w.id, "twilio")).toBeUndefined();
    const [listed] = await store.listWatches(ada);
    expect(listed!.reports.map((r) => `${r.provider} ${r.toTag}`)).toEqual(["openai 7.0.0", "stripe v3"]);
  });

  it("lastReport returns the newest of several", async () => {
    const w = await store.addWatch(ada, "acme/shop", "hash-a");
    await store.saveReport(w.id, report({ toTag: "v2" }));
    await store.saveReport(w.id, report({ toTag: "v3", findings: [] }));
    expect(await store.lastReport(w.id, "stripe")).toMatchObject({ toTag: "v3", findings: [] });
  });
});

describe("unseen", () => {
  it("ignores line moves", () => {
    expect(unseen([finding({ line: 9 })], [finding({ line: 7 })])).toEqual([]);
  });

  it("keeps a finding in a new file", () => {
    expect(unseen([finding({ file: "b.ts" })], [finding()])).toEqual([finding({ file: "b.ts" })]);
  });
});
