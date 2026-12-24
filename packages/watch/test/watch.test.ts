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
  let ada: number;
  beforeEach(async () => {
    store = await openStore();
    time = Date.parse("2026-12-24T00:00:00Z");
    sent = [];
    failSend = false;
    watches = createWatches(store, {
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
    expect(await store.lastReport(watch.id)).toBeUndefined();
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
    expect((await store.lastReport(watch.id))!.findings).toEqual([]);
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
    expect(await store.lastReport(watch.id)).toBeDefined();
  });

  it("stops accepting a removed watch's token", async () => {
    const { token, watch } = await add();
    expect(await watches.remove(ada, watch.id)).toBe(true);
    expect(await watches.ingest(token, checkJson())).toMatchObject({ ok: false, status: 401 });
  });

  it("lists the user's watches with their last report", async () => {
    const { token } = await add();
    await watches.ingest(token, checkJson());
    const [w] = await watches.list(ada);
    expect(w).toMatchObject({ name: "acme/shop", last: { toTag: "v2608" } });
  });
});
