import { describe, expect, it } from "vitest";
import { pascal, singular } from "../src/stripe/flatten.ts";
import { operationKey, stripeSdkMethods } from "../src/stripe/sdk-methods.ts";

describe("stripe-node naming", () => {
  // Each case is a name stripe-node actually declares; `check-symbols` covers the rest of the spec.
  it.each([
    ["line_items", "LineItem"],
    ["custom_fields", "CustomField"],
    ["discounts", "Discount"],
    ["tax_id_data", "TaxIdDatum"],
  ])("names the item type of %s as %s", (prop, expected) => {
    expect(pascal(singular(prop))).toBe(expected);
  });

  it("keys operations by verb and path, ignoring path parameter names", () => {
    expect(operationKey("delete", "/v1/customers/{customer}/sources/{id}")).toBe("DELETE /v1/customers/{}/sources/{}");
  });

  it("ships a method table generated from the pinned SDK", () => {
    const byName = new Map(stripeSdkMethods.methods.map((m) => [m.symbol, m]));
    expect(byName.get("CustomerResource.deleteSource")).toEqual({
      symbol: "CustomerResource.deleteSource",
      verb: "DELETE",
      path: "/v1/customers/{}/sources/{}",
      params: "CustomerDeleteSourceParams",
    });
    expect(byName.get("Checkout.SessionResource.create")?.params).toBe("Checkout.SessionCreateParams");
  });
});
