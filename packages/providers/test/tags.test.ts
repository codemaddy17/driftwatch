import { describe, expect, it } from "vitest";
import { stripeTagForApiVersion } from "../src/index.ts";
import type { StripeSpec } from "../src/stripe/spec.ts";

// v1..v20: API versions advance at v5, v9 and v15.
const versionAt = (n: number) =>
  n < 5 ? "2023-08-16" : n < 9 ? "2023-10-16" : n < 15 ? "2024-04-10" : "2025-09-30.clover";

function harness() {
  const loaded: string[] = [];
  const loadSpec = async (tag: string) => {
    loaded.push(tag);
    return { info: { version: versionAt(Number(tag.slice(1))) } } as StripeSpec;
  };
  return { loaded, loadSpec };
}

describe("stripeTagForApiVersion", () => {
  it("finds the last tag published for an API version", async () => {
    const { loadSpec } = harness();
    expect(await stripeTagForApiVersion("2023-10-16", { latest: "v20", loadSpec })).toBe("v8");
    expect(await stripeTagForApiVersion("2025-09-30.clover", { latest: "v20", loadSpec })).toBe("v20");
    expect(await stripeTagForApiVersion("2023-08-16", { latest: "v20", loadSpec })).toBe("v4");
  });

  it("matches on the date, so a release name is optional", async () => {
    const { loadSpec } = harness();
    expect(await stripeTagForApiVersion("2025-09-30", { latest: "v20", loadSpec })).toBe("v20");
  });

  it("loads only a logarithmic number of specs", async () => {
    const { loaded, loadSpec } = harness();
    await stripeTagForApiVersion("2024-04-10", { latest: "v20", loadSpec });
    expect(new Set(loaded).size).toBeLessThanOrEqual(7);
  });

  it("refuses API versions no tag targets", async () => {
    const { loadSpec } = harness();
    await expect(stripeTagForApiVersion("2024-01-01", { latest: "v20", loadSpec })).rejects.toThrow(/closest earlier: v8/);
    await expect(stripeTagForApiVersion("2020-01-01", { latest: "v20", loadSpec })).rejects.toThrow(/predates/);
  });
});
