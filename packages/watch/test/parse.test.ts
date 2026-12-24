import { describe, expect, it } from "vitest";
import { parseReport } from "../src/parse.ts";
import { checkJson, finding } from "./fixtures.ts";

describe("parseReport", () => {
  it("flattens each site of each finding into a stored finding", () => {
    expect(parseReport(checkJson([finding([{ file: "a.ts", line: 1, column: 2 }, { file: "b.ts", line: 3, column: 4 }])]))).toEqual({
      provider: "stripe",
      fromTag: "v1442",
      toTag: "v2608",
      upstreamChanges: 65,
      sites: 11,
      unresolved: 1,
      findings: [
        { kind: "param_removed", symbol: "PaymentIntentCreateParams.payment_method_types", detail: "payment_method_types is no longer accepted", file: "a.ts", line: 1, column: 2 },
        { kind: "param_removed", symbol: "PaymentIntentCreateParams.payment_method_types", detail: "payment_method_types is no longer accepted", file: "b.ts", line: 3, column: 4 },
      ],
    });
  });

  it("reads OpenAI and Twilio reports, whose versions are SDK versions", () => {
    const r = parseReport({ ...checkJson(), provider: "openai", from: { tag: "6.49.0", version: "6.49.0" }, to: { tag: "7.82.1", version: "7.82.1" } });
    expect(r).toMatchObject({ provider: "openai", fromTag: "6.49.0", toTag: "7.82.1" });
    expect(parseReport({ ...checkJson(), provider: "twilio", from: { tag: "v1442", version: "x" } })).toBeUndefined();
  });

  it("rejects a provider it doesn't know", () => {
    expect(parseReport({ ...checkJson(), provider: "acme" })).toBeUndefined();
  });

  it("rejects a missing to.tag", () => {
    const body = checkJson() as Record<string, unknown>;
    delete (body.to as Record<string, unknown>).tag;
    expect(parseReport(body)).toBeUndefined();
  });

  it("rejects a line that is a string", () => {
    expect(parseReport(checkJson([finding([{ file: "a.ts", line: "7" as unknown as number, column: 1 }])]))).toBeUndefined();
  });

  it("rejects a tag that isn't a release tag", () => {
    expect(parseReport({ ...checkJson(), from: { tag: "latest", version: "x" } })).toBeUndefined();
  });

  it("rejects things that aren't objects", () => {
    for (const body of [null, "x", 3, [], undefined]) expect(parseReport(body)).toBeUndefined();
  });

  it("rejects a change with no symbols", () => {
    const f = finding();
    f.change.symbols = [];
    expect(parseReport(checkJson([f]))).toBeUndefined();
  });

  it("keeps at most 2,000 findings and cuts long text to 500 characters", () => {
    const many = Array.from({ length: 2100 }, (_, i) => ({ file: `f${i}.ts`, line: 1, column: 1 }));
    const f = finding(many);
    f.change.detail = "x".repeat(600);
    const r = parseReport(checkJson([f]))!;
    expect(r.findings).toHaveLength(2000);
    expect(r.findings[0]!.detail).toHaveLength(500);
  });
});
