import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openStore } from "../src/index.ts";

/* A real Postgres wire connection, served from memory, so the server path is exercised. */
describe("store on a Postgres server", () => {
  const port = 20000 + (process.pid % 20000);
  const url = `postgres://postgres:postgres@127.0.0.1:${port}/postgres`;
  let db: PGlite;
  let server: PGLiteSocketServer;

  beforeAll(async () => {
    db = await PGlite.create();
    server = new PGLiteSocketServer({ db, host: "127.0.0.1", port, maxConnections: 20 });
    await server.start();
  });
  afterAll(async () => {
    await server.stop();
    await db.close();
  });

  it("creates its tables and keeps data for the next connection", async () => {
    const first = await openStore(url);
    const repo = await first.addRepo("/code/shop");
    await first.saveRun(repo.id, {
      status: "ok",
      fromTag: "v1",
      toTag: "v2",
      upstreamChanges: 1,
      sites: 1,
      unresolved: 0,
      findings: [{ kind: "field_removed", symbol: "A.b", detail: "gone", file: "a.ts", line: 1, column: 1 }],
    });
    const { id } = await first.setPassword("ada@example.com", "hash");
    await first.close();

    const second = await openStore(url);
    expect((await second.lastOkRun(repo.id))?.findings).toHaveLength(1);
    expect((await second.setPassword("ada@example.com", "other")).id).toBe(id);
    await second.close();
  });

  it("round-trips a watch's report, with its findings and dates", async () => {
    const store = await openStore(url);
    const { id: userId } = await store.setPassword("eve@example.com", "hash");
    const w = await store.addWatch(userId, "acme/shop", "pg-hash");
    const findings = [{ kind: "field_removed", symbol: "A.b", detail: "gone", file: "a.ts", line: 1, column: 1 }];
    await store.saveReport(w.id, { provider: "openai", fromTag: "v1", toTag: "v2", upstreamChanges: 1, sites: 1, unresolved: 0, findings });

    const [listed] = await store.listWatches(userId);
    expect(listed!.createdAt).toBeInstanceOf(Date);
    expect(listed!.reports[0]!.findings).toEqual(findings);
    expect(listed!.reports[0]!.provider).toBe("openai");
    expect(listed!.reports[0]!.createdAt).toBeInstanceOf(Date);
    expect(Number.isNaN(listed!.reports[0]!.createdAt.getTime())).toBe(false);
    expect((await store.lastReport(w.id, "openai"))!.findings).toEqual(findings);
    expect(await store.watchForToken("pg-hash")).toMatchObject({ email: "eve@example.com" });
    await store.close();
  });

  it("rolls a half-saved run back", async () => {
    const store = await openStore(url);
    const repo = await store.addRepo("/code/rollback");
    const bad = { kind: "k", symbol: "s", detail: "d", file: "f", line: null as unknown as number, column: 1 };
    await expect(
      store.saveRun(repo.id, { status: "ok", fromTag: "v1", toTag: "v2", upstreamChanges: 1, sites: 1, unresolved: 0, findings: [bad] }),
    ).rejects.toThrow();
    expect(await store.lastOkRun(repo.id)).toBeUndefined();
    await store.close();
  });
});
