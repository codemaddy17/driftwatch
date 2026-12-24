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
    expect(before[0]!.last).toBeUndefined();

    await store.saveReport(mine.id, report());
    const [after] = await store.listWatches(ada);
    expect(after!.last).toMatchObject(report());
    expect(after!.last!.createdAt).toBeInstanceOf(Date);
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
    expect(await store.lastReport(w.id)).toBeUndefined();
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

  it("lastReport returns the newest of several", async () => {
    const w = await store.addWatch(ada, "acme/shop", "hash-a");
    await store.saveReport(w.id, report({ toTag: "v2" }));
    await store.saveReport(w.id, report({ toTag: "v3", findings: [] }));
    expect(await store.lastReport(w.id)).toMatchObject({ toTag: "v3", findings: [] });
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
