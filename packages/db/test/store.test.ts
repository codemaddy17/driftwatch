import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openStore, type OkRun, type Store } from "../src/index.ts";

const run = (over: Partial<OkRun> = {}): OkRun => ({
  status: "ok",
  fromTag: "v1",
  toTag: "v2",
  upstreamChanges: 3,
  sites: 4,
  unresolved: 0,
  findings: [{ kind: "field_removed", symbol: "Customer.email", detail: "gone", file: "a.ts", line: 7, column: 3 }],
  ...over,
});

describe("store", () => {
  let store: Store;
  beforeEach(async () => {
    store = await openStore();
  });
  afterEach(() => store.close());

  it("watches a repo once, however many times it is added", async () => {
    const a = await store.addRepo("/code/shop");
    const b = await store.addRepo("/code/shop");
    expect(b.id).toBe(a.id);
    expect((await store.listRepos()).map((r) => r.path)).toEqual(["/code/shop"]);
  });

  it("forgets a removed repo and its history", async () => {
    const repo = await store.addRepo("/code/shop");
    await store.saveRun(repo.id, run());
    expect(await store.removeRepo("/code/shop")).toBe(true);
    expect(await store.removeRepo("/code/shop")).toBe(false);
    expect(await store.listRepos()).toEqual([]);
    expect(await store.lastOkRun(repo.id)).toBeUndefined();
  });

  it("returns the latest successful run with its findings, skipping failures", async () => {
    const repo = await store.addRepo("/code/shop");
    await store.saveRun(repo.id, run({ toTag: "v2" }));
    await store.saveRun(repo.id, run({ toTag: "v3", findings: [] }));
    await store.saveRun(repo.id, { status: "error", error: "boom" });
    const last = await store.lastOkRun(repo.id);
    expect(last).toMatchObject({ toTag: "v3", findings: [] });
  });

  it("keeps findings exactly as saved", async () => {
    const repo = await store.addRepo("/code/shop");
    await store.saveRun(repo.id, run());
    expect((await store.lastOkRun(repo.id))?.findings).toEqual([
      { kind: "field_removed", symbol: "Customer.email", detail: "gone", file: "a.ts", line: 7, column: 3 },
    ]);
  });
});

describe("store on disk", () => {
  const dirs: string[] = [];
  const tmp = () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "dw-db-"));
    dirs.push(d);
    return d;
  };
  afterEach(() => dirs.splice(0).forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

  it("remembers repos between openings", async () => {
    const dir = tmp();
    const first = await openStore(dir);
    await first.addRepo("/code/shop");
    await first.close();
    const second = await openStore(dir);
    expect((await second.listRepos()).map((r) => r.path)).toEqual(["/code/shop"]);
    await second.close();
  });

  it("refuses a second opening of the same folder while the first is open", async () => {
    const dir = tmp();
    const first = await openStore(dir);
    await expect(openStore(dir)).rejects.toThrow(/in use/);
    await first.close();
    await (await openStore(dir)).close();
  });

  it("takes over a lock left by a process that died", async () => {
    const dir = tmp();
    fs.writeFileSync(path.join(dir, "lock"), "999999999");
    await (await openStore(dir)).close();
  });
});
