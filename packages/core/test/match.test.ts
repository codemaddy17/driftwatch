import type { Change } from "@driftwatch/providers";
import type { UsageSite } from "@driftwatch/scanner";
import { describe, expect, it } from "vitest";
import { match } from "../src/index.ts";

const site = (kind: UsageSite["kind"], symbol: string, line = 1): UsageSite => ({
  provider: "stripe",
  kind,
  symbol,
  file: "src/a.ts",
  line,
  column: 1,
});

const change = (kind: Change["kind"], affects: Change["affects"], ...symbols: string[]): Change => ({
  provider: "stripe",
  kind,
  affects,
  symbols,
  location: symbols[0]!,
  detail: "",
});

describe("match", () => {
  it("pairs a change with the sites that use one of its symbols in the way it affects", () => {
    const removed = change("field_removed", "field", "Customer.Address.line2", "Address.line2");
    const findings = match([removed], [site("field", "Address.line2", 3), site("field", "Customer.email", 4)]);
    expect(findings).toEqual([{ change: removed, sites: [site("field", "Address.line2", 3)] }]);
  });

  it("requires the usage kind to match: removing a param doesn't affect reading a same-named field", () => {
    const removed = change("param_removed", "param", "CustomerCreateParams.email");
    expect(match([removed], [site("field", "CustomerCreateParams.email")])).toEqual([]);
  });

  it("matches a response-field change against code that builds that object, not just code that reads it", () => {
    // e.g. `const price: Stripe.Price = { product: "prod_1", ... }` in a mock or a mapper
    const removed = change("field_removed", "field", "Price.product");
    const built = { ...site("param", "Price.product"), line: 2 };
    expect(match([removed], [built])).toEqual([{ change: removed, sites: [built] }]);
  });

  it("matches a newly required param against every call of its method", () => {
    const required = change("param_now_required", "call", "CustomerResource.create");
    const calls = [site("call", "CustomerResource.create", 1), site("call", "CustomerResource.create", 9)];
    expect(match([required], calls)).toEqual([{ change: required, sites: calls }]);
  });

  it("leaves out changes no site touches", () => {
    expect(match([change("operation_removed", "call", "CustomerResource.deleteDiscount")], [site("call", "CustomerResource.create")])).toEqual([]);
  });

  it("only matches sites of the change's provider", () => {
    const removed = change("field_removed", "field", "Customer.email");
    expect(match([removed], [{ ...site("field", "Customer.email"), provider: "other" }])).toEqual([]);
  });
});
