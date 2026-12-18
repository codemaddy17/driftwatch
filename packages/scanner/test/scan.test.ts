import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { scan } from "../src/index.ts";

const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

describe("scan: stripe-basic", () => {
  const result = scan(fixture("stripe-basic"));
  const brief = result.sites.map((s) => `${s.file}:${s.line} ${s.kind} ${s.symbol}`);

  it("finds every Stripe call, field read and request param, in order", () => {
    expect(brief).toEqual([
      "src/advanced.ts:6 call CustomerResource.update",
      // Nested object literals are attributed to the nested params type.
      "src/advanced.ts:7 param CustomerUpdateParams.invoice_settings",
      "src/advanced.ts:7 param CustomerUpdateParams.InvoiceSettings.footer",
      "src/advanced.ts:12 field Coupon.currency",
      "src/billing.ts:6 call CustomerResource.retrieve",
      // `customer` is Customer | DeletedCustomer here; both declare `deleted`.
      "src/billing.ts:7 field Customer.deleted",
      "src/billing.ts:7 field DeletedCustomer.deleted",
      "src/billing.ts:8 field Customer.email",
      "src/billing.ts:12 call CustomerResource.create",
      "src/billing.ts:12 param CustomerCreateParams.email",
      "src/billing.ts:12 param CustomerCreateParams.name",
      // Resources under a sub-package are qualified by it, so the three `Session` types stay distinct.
      "src/checkout.ts:7 call Checkout.SessionResource.create",
      "src/checkout.ts:7 param Checkout.SessionCreateParams.mode",
      "src/checkout.ts:7 param Checkout.SessionCreateParams.line_items",
      "src/checkout.ts:7 param Checkout.SessionCreateParams.LineItem.price",
      "src/checkout.ts:8 field Checkout.Session.url",
      "src/checkout.ts:12 field BillingPortal.Session.url",
      "src/webhooks.ts:4 field Coupon.amount_off",
      "src/webhooks.ts:8 field Customer.default_source",
    ]);
  });

  it("ignores look-alike fields on the app's own types", () => {
    expect(result.sites.some((s) => s.file === "src/unrelated.ts")).toBe(false);
  });

  it("tags every site with the provider and reports the installed SDK version", () => {
    expect(result.sites.every((s) => s.provider === "stripe")).toBe(true);
    expect(result.sdkVersions).toEqual({ stripe: "23.3.0" });
  });

  it("lists imports it couldn't resolve, since usage behind them is invisible", () => {
    // Stylesheets and other assets are not code and aren't listed.
    expect(result.unresolvedImports).toEqual(["@acme/not-installed"]);
  });

  it("reports 1-based columns pointing at the member name", () => {
    const email = result.sites.find((s) => s.symbol === "Customer.email");
    // `  return customer.email;` -> `email` starts at column 19
    expect(email?.column).toBe(19);
  });
});

describe("scan: stripe-js (plain CommonJS, no tsconfig)", () => {
  it("infers SDK types through require() without annotations", () => {
    const result = scan(fixture("stripe-js"));
    expect(result.filesScanned).toBe(1);
    expect(result.sites.map((s) => `${s.file}:${s.line} ${s.kind} ${s.symbol}`)).toEqual([
      "lib/charge.js:6 call ChargeResource.retrieve",
      "lib/charge.js:7 field Charge.amount_refunded",
    ]);
  });
});
