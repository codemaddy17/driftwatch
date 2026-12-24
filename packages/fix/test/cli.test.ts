import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { CheckResult } from "@driftwatch/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { main } from "../src/cli.ts";
import type { Fixer } from "../src/fix.ts";

const result = (findings: unknown[]): CheckResult => ({
  root: "/x",
  provider: "stripe",
  sdkVersion: "18.0.0",
  from: { tag: "v1642", version: "2025-03-31.basil" },
  to: { tag: "v2608", version: "2026-12-16.endive" },
  sitesScanned: 1,
  unresolvedImports: [],
  upstreamChanges: 1,
  findings: findings as CheckResult["findings"],
});

const broken = {
  change: { provider: "stripe", kind: "param_removed", affects: "param", symbols: ["P.x"], location: "POST /v1/p: x", detail: "x is gone" },
  sites: [{ provider: "stripe", kind: "param", symbol: "P.x", file: "a.ts", line: 1, column: 1 }],
};

describe("driftwatch-fix", () => {
  let dir: string;
  let app: string;
  let out: string;
  let resultFile: string;
  let rechecked: { from?: string; to?: string } | undefined;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "dw-cli-"));
    app = path.join(dir, "app");
    out = path.join(dir, "out");
    fs.mkdirSync(app);
    fs.writeFileSync(path.join(app, "a.ts"), "call({ x: 1 });\n");
    resultFile = path.join(dir, "check.json");
    fs.writeFileSync(resultFile, JSON.stringify(result([broken])));
    rechecked = undefined;
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const fixer: Fixer = async () => ({ fixable: true, edits: [{ find: "{ x: 1 }", replace: "{}" }], explanation: "Dropped x." });
  const deps = (extra = {}) => ({
    fixer,
    check: async (_root: string, opts: { from?: string; to?: string }) => {
      rechecked = opts;
      return result([]);
    },
    ...extra,
  });

  it("fixes, rechecks against the same versions, and writes the pull request text", async () => {
    expect(await main([app, "--result", resultFile, "--out", out], deps())).toBe(0);
    expect(fs.readFileSync(path.join(app, "a.ts"), "utf8")).toBe("call({});\n");
    expect(rechecked).toEqual({ from: "v1642", to: "v2608" });
    expect(fs.readFileSync(path.join(out, "title.txt"), "utf8")).toBe("Prepare for Stripe 2026-12-16.endive (Driftwatch)");
    expect(fs.readFileSync(path.join(out, "body.md"), "utf8")).toContain("a.ts:1");
    expect(JSON.parse(fs.readFileSync(path.join(out, "outcome.json"), "utf8"))).toMatchObject({ status: "fixed" });
  });

  it("runs the test command in the app folder", async () => {
    const code = await main([app, "--result", resultFile, "--out", out, "--test", "test -f a.ts && echo ran > ran.txt"], deps());
    expect(code).toBe(0);
    expect(fs.existsSync(path.join(app, "ran.txt"))).toBe(true);
  });

  it("exits 3 and restores the file when the tests fail", async () => {
    expect(await main([app, "--result", resultFile, "--out", out, "--test", "exit 1"], deps())).toBe(3);
    expect(fs.readFileSync(path.join(app, "a.ts"), "utf8")).toBe("call({ x: 1 });\n");
  });

  it("exits 1 when nothing could be fixed", async () => {
    const nope: Fixer = async () => ({ fixable: false, reason: "no" });
    expect(await main([app, "--result", resultFile, "--out", out], deps({ fixer: nope }))).toBe(1);
  });

  it("exits 2 on bad arguments or an unreadable result", async () => {
    expect(await main([app, "--out", out], deps())).toBe(2);
    expect(await main([app, "--result", path.join(dir, "missing.json"), "--out", out], deps())).toBe(2);
  });
});
