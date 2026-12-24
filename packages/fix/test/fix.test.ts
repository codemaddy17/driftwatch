import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { CheckResult } from "@driftwatch/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fixRepo, type FileFixRequest, type Fixer } from "../src/fix.ts";

const PAY = `export async function charge(amount: number) {
  return stripe.paymentIntents.create({
    amount,
    payment_method_types: ["card"],
  });
}
`;
const SUB = `export const reset = (id: string) => stripe.subscriptions.update(id, { billing_cycle_anchor: "now" });\n`;

function finding(file: string, symbol: string, kind: string, line: number) {
  return {
    change: { provider: "stripe", kind, affects: "param", symbols: [symbol], location: `POST /v1/x: ${symbol}`, detail: `${symbol} changed` },
    sites: [{ provider: "stripe", kind: "param", symbol, file, line, column: 5 }],
  };
}

function result(findings: ReturnType<typeof finding>[]): CheckResult {
  return {
    root: "/x",
    provider: "stripe",
    sdkVersion: "18.0.0",
    from: { tag: "v1642", version: "2025-03-31.basil" },
    to: { tag: "v2608", version: "2026-12-16.endive" },
    sitesScanned: 5,
    unresolvedImports: [],
    upstreamChanges: 31,
    findings: findings as unknown as CheckResult["findings"],
  };
}

const removed = finding("src/pay.ts", "PaymentIntentCreateParams.payment_method_types", "param_removed", 4);
const retyped = finding("src/sub.ts", "SubscriptionUpdateParams.billing_cycle_anchor", "param_type_changed", 1);

describe("fixRepo", () => {
  let root: string;
  let asked: FileFixRequest[];
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "dw-fix-"));
    fs.mkdirSync(path.join(root, "src"));
    fs.writeFileSync(path.join(root, "src/pay.ts"), PAY);
    fs.writeFileSync(path.join(root, "src/sub.ts"), SUB);
    asked = [];
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  const read = (f: string) => fs.readFileSync(path.join(root, f), "utf8");

  /** Removes payment_method_types; says the billing anchor needs a person. */
  const fixer: Fixer = async (req) => {
    asked.push(req);
    if (req.file === "src/pay.ts") {
      return {
        fixable: true,
        edits: [{ find: '    payment_method_types: ["card"],\n', replace: "" }],
        explanation: "Stripe no longer accepts payment_method_types; the dashboard settings apply instead.",
      };
    }
    return { fixable: false, reason: "The new object form isn't accepted by the installed SDK." };
  };

  it("fixes what it can, verifies it, and lists the rest for a person", async () => {
    const outcome = await fixRepo({
      root,
      result: result([removed, retyped]),
      fixer,
      recheck: async () => result([retyped]),
      runTests: async () => ({ ok: true, output: "12 passed" }),
      testCommand: "npm test",
    });

    expect(outcome.status).toBe("fixed");
    expect(read("src/pay.ts")).not.toContain("payment_method_types");
    expect(read("src/sub.ts")).toBe(SUB);
    expect(outcome.fixed.map((f) => f.file)).toEqual(["src/pay.ts"]);
    expect(outcome.skipped).toEqual([{ file: "src/sub.ts", reason: "The new object form isn't accepted by the installed SDK." }]);
    expect(outcome.resolved).toBe(1);
    expect(outcome.title).toBe("Prepare for Stripe 2026-12-16.endive (Driftwatch)");
    expect(outcome.body).toContain("src/pay.ts:4");
    expect(outcome.body).toContain("`npm test` passed");
    expect(outcome.body).toContain("src/sub.ts");

    expect(asked[0]).toMatchObject({ file: "src/pay.ts", content: PAY, fromVersion: "2025-03-31.basil", toVersion: "2026-12-16.endive" });
    expect(asked[0]!.findings[0]).toMatchObject({ kind: "param_removed", line: 4, detail: "PaymentIntentCreateParams.payment_method_types changed" });
  });

  it("restores every file when the fix brings new breakage", async () => {
    const other = finding("src/pay.ts", "PaymentIntentCreateParams.automatic_payment_methods", "param_removed", 3);
    const outcome = await fixRepo({ root, result: result([removed]), fixer, recheck: async () => result([other]) });
    expect(outcome.status).toBe("failed");
    expect(outcome.failure).toMatch(/new breakage/);
    expect(read("src/pay.ts")).toBe(PAY);
  });

  it("restores every file when the tests fail", async () => {
    const outcome = await fixRepo({
      root,
      result: result([removed]),
      fixer,
      recheck: async () => result([]),
      runTests: async () => ({ ok: false, output: "1 failed" }),
      testCommand: "npm test",
    });
    expect(outcome.status).toBe("failed");
    expect(outcome.failure).toContain("npm test");
    expect(read("src/pay.ts")).toBe(PAY);
  });

  it("skips a file whose edits don't apply", async () => {
    const bad: Fixer = async () => ({ fixable: true, edits: [{ find: "nowhere", replace: "x" }], explanation: "?" });
    const outcome = await fixRepo({ root, result: result([removed]), fixer: bad, recheck: async () => result([removed]) });
    expect(outcome.status).toBe("nothing");
    expect(outcome.skipped[0]!.reason).toMatch(/didn't apply/);
    expect(read("src/pay.ts")).toBe(PAY);
  });

  it("never touches a file outside the repo", async () => {
    const outside = finding("../evil.ts", "X.y", "param_removed", 1);
    const outcome = await fixRepo({ root, result: result([outside]), fixer, recheck: async () => result([]) });
    expect(outcome.status).toBe("nothing");
    expect(asked).toEqual([]);
    expect(outcome.skipped[0]).toMatchObject({ file: "../evil.ts" });
  });

  it("does nothing when no file can be fixed", async () => {
    const outcome = await fixRepo({ root, result: result([retyped]), fixer, recheck: async () => result([retyped]) });
    expect(outcome.status).toBe("nothing");
    expect(read("src/sub.ts")).toBe(SUB);
  });

  it("says line by line which findings are gone and which still need review", async () => {
    const second = finding("src/pay.ts", "PaymentIntentCreateParams.capture_method", "param_type_changed", 2);
    const outcome = await fixRepo({
      root,
      result: result([removed, second]),
      fixer,
      recheck: async () => result([second]),
    });
    expect(outcome.status).toBe("fixed");
    expect(outcome.body).toContain("- Gone: `src/pay.ts:4` PaymentIntentCreateParams.payment_method_types changed");
    expect(outcome.body).toContain("- Still reported, review: `src/pay.ts:2` PaymentIntentCreateParams.capture_method changed");
    expect(outcome.body).not.toContain("POST /v1/x");
  });

  it("names the provider for SDKs other than Stripe", async () => {
    const r = { ...result([removed]), provider: "openai", from: { tag: "6.49.0", version: "6.49.0" }, to: { tag: "7.82.1", version: "7.82.1" } };
    const outcome = await fixRepo({ root, result: r, fixer, recheck: async () => ({ ...r, findings: [] }) });
    expect(outcome.title).toBe("Prepare for OpenAI 7.82.1 (Driftwatch)");
    expect(outcome.body).toContain("from OpenAI **6.49.0** to **7.82.1**");
    expect(asked[0]).toMatchObject({ provider: "OpenAI", fromVersion: "6.49.0", toVersion: "7.82.1" });
  });

  it("says when no tests ran", async () => {
    const outcome = await fixRepo({ root, result: result([removed]), fixer, recheck: async () => result([]) });
    expect(outcome.status).toBe("fixed");
    expect(outcome.body).toContain("No test command was set");
  });
});
