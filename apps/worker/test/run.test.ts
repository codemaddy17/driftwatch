import type { CheckResult } from "@driftwatch/core";
import { openStore, type Store } from "@driftwatch/db";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runChecks } from "../src/run.ts";

/** A check result with one finding per [symbol, line]. */
const result = (to: string, hits: [string, number][]): CheckResult => ({
  root: "/code/shop",
  provider: "stripe",
  sdkVersion: "23.3.0",
  from: { tag: "v1", version: "a" },
  to: { tag: to, version: "b" },
  sitesScanned: 5,
  unresolvedImports: [],
  upstreamChanges: 9,
  findings: hits.map(([symbol, line]) => ({
    change: { provider: "stripe", kind: "field_removed", affects: "field", symbols: [symbol], location: symbol, detail: `${symbol} was removed` },
    sites: [{ provider: "stripe", kind: "field", symbol, file: "a.ts", line, column: 1 }],
  })),
});

describe("runChecks", () => {
  let store: Store;
  const calls: string[] = [];
  beforeEach(async () => {
    store = await openStore();
    calls.length = 0;
    await store.addRepo("/code/shop");
  });
  afterEach(() => store.close());

  const go = (latest: string, hits: [string, number][], force = false) =>
    runChecks({
      store,
      latestTag: async () => latest,
      check: async (path, { to }) => {
        calls.push(`${path}@${to}`);
        return result(to, hits);
      },
      force,
    });

  it("checks a newly watched repo and reports everything it finds as new", async () => {
    const [report] = await go("v2", [["Customer.email", 7]]);
    expect(report).toMatchObject({ path: "/code/shop", status: "checked", toTag: "v2" });
    expect(report?.status === "checked" && report.newFindings.map((f) => f.symbol)).toEqual(["Customer.email"]);
  });

  it("does nothing until Stripe publishes a new version", async () => {
    await go("v2", []);
    const [report] = await go("v2", []);
    expect(report?.status).toBe("skipped");
    expect(calls).toEqual(["/code/shop@v2"]);
  });

  it("checks again when forced", async () => {
    await go("v2", []);
    await go("v2", [], true);
    expect(calls).toHaveLength(2);
  });

  it("only calls breakage new if the last run didn't have it, even when its line moved", async () => {
    await go("v2", [["Customer.email", 7]]);
    const [report] = await go("v3", [["Customer.email", 12], ["Customer.phone", 20]]);
    expect(report?.status === "checked" && report.newFindings.map((f) => f.symbol)).toEqual(["Customer.phone"]);
    expect(report?.status === "checked" && report.total).toBe(2);
  });

  it("records a failed check, carries on with other repos, and retries it next time", async () => {
    await store.addRepo("/code/broken");
    const attempt = () =>
      runChecks({
        store,
        latestTag: async () => "v2",
        check: async (path, { to }) => {
          if (path.endsWith("broken")) throw new Error("no stripe here");
          return result(to, []);
        },
      });
    const first = await attempt();
    expect(first.map((r) => `${r.path} ${r.status}`).sort()).toEqual(["/code/broken failed", "/code/shop checked"]);
    const second = await attempt();
    expect(second.map((r) => `${r.path} ${r.status}`).sort()).toEqual(["/code/broken failed", "/code/shop skipped"]);
  });
});
