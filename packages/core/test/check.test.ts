import { fileURLToPath } from "node:url";
import type { StripeSpec } from "@driftwatch/providers";
import { describe, expect, it } from "vitest";
import { check } from "../src/index.ts";

const app = fileURLToPath(new URL("./fixtures/app", import.meta.url));
const str = { type: "string" };

/** A tiny Stripe spec; `next` applies the upstream changes. */
function spec(version: string, next = false): StripeSpec {
  const customerProps: Record<string, object> = { id: str, email: str, phone: str };
  if (next) {
    delete customerProps.email; // the app reads this: affects it
    delete customerProps.phone; // the app never reads this: filtered out
  }
  return {
    info: { version },
    components: {
      schemas: {
        customer: {
          "x-resourceId": "customer",
          "x-stripeResource": { class_name: "Customer", in_package: "" },
          required: ["id"],
          properties: customerProps,
        },
        coupon: {
          "x-resourceId": "coupon",
          "x-stripeResource": { class_name: "Coupon", in_package: "" },
          properties: { percent_off: { type: "number", nullable: true } },
        },
      },
    },
    paths: {
      "/v1/customers": {
        post: {
          requestBody: {
            content: {
              "application/x-www-form-urlencoded": {
                // `name` becoming required breaks the app's create() call, which doesn't send it.
                schema: { type: "object", properties: { email: str, name: str }, required: next ? ["name"] : [] },
              },
            },
          },
        },
      },
    },
  } as StripeSpec;
}

const specs: Record<string, StripeSpec> = { v1: spec("2026-01-01.old"), v2: spec("2026-02-01.new", true) };

describe("check", () => {
  it("reports only the upstream changes that reach the repo's code, with the lines they reach", async () => {
    const result = await check(app, { from: "v1", to: "v2", loadSpec: async (tag) => specs[tag]! });

    expect(result.from).toEqual({ tag: "v1", version: "2026-01-01.old" });
    expect(result.to).toEqual({ tag: "v2", version: "2026-02-01.new" });
    expect(result.sdkVersion).toBe("23.3.0");
    expect(result.upstreamChanges).toBe(3);
    expect(result.unresolvedImports).toEqual([]);
    expect(
      result.findings.map((f) => `${f.change.kind}: ${f.sites.map((s) => `${s.file}:${s.line}`).join(" ")}`),
    ).toEqual(["field_removed: src/billing.ts:7", "param_now_required: src/billing.ts:6"]);
  });

  it("defaults `from` to the spec tag the repo's installed SDK was generated from", async () => {
    const seen: string[] = [];
    await check(app, {
      to: "v2",
      loadSpec: async (tag) => {
        seen.push(tag);
        return specs[tag] ?? specs.v1!;
      },
    });
    expect(seen[0]).toBe("v2602"); // stripe@23.3.0's OPENAPI_VERSION
  });

  it("refuses to guess when the repo doesn't use the SDK", async () => {
    const empty = fileURLToPath(new URL("./fixtures", import.meta.url).href + "/none");
    await expect(check(empty, { to: "v2", loadSpec: async () => specs.v1! })).rejects.toThrow(/stripe/i);
  });
});
