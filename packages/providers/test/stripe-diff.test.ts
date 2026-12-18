import { describe, expect, it } from "vitest";
import { diffStripeSpecs } from "../src/index.ts";
import type { SdkMethod } from "../src/stripe/sdk-methods.ts";
import type { Schema, StripeSpec } from "../src/stripe/spec.ts";

const methods: SdkMethod[] = [
  { symbol: "CustomerResource.create", verb: "POST", path: "/v1/customers", params: "CustomerCreateParams" },
  { symbol: "CustomerResource.retrieve", verb: "GET", path: "/v1/customers/{}", params: "CustomerRetrieveParams" },
  { symbol: "CustomerResource.deleteDiscount", verb: "DELETE", path: "/v1/customers/{}/discount", params: null },
];

const str: Schema = { type: "string" };
const address: Schema = {
  type: "object",
  properties: { city: str, country: str, line1: str, line2: str, postal_code: str, state: str },
};

function spec(version: string, edit: (s: StripeSpec) => void = () => {}): StripeSpec {
  const s: StripeSpec = {
    info: { version },
    components: {
      schemas: {
        customer: {
          "x-resourceId": "customer",
          "x-stripeResource": { class_name: "Customer", in_package: "" },
          required: ["id", "email", "default_source"],
          properties: {
            id: str,
            email: str,
            default_source: { anyOf: [str, { $ref: "#/components/schemas/card" }], nullable: true },
            invoice_settings: { $ref: "#/components/schemas/invoice_setting" },
            address: { $ref: "#/components/schemas/address" },
          },
        },
        invoice_setting: {
          properties: {
            footer: { type: "string", nullable: true },
            custom_fields: { type: "array", items: { $ref: "#/components/schemas/custom_field" } },
          },
        },
        custom_field: { properties: { name: str, value: str } },
        address: structuredClone(address),
        card: {
          "x-resourceId": "card",
          "x-stripeResource": { class_name: "Card", in_package: "" },
          properties: { id: str, last4: str },
        },
        coupon: {
          "x-resourceId": "coupon",
          "x-stripeResource": { class_name: "Coupon", in_package: "" },
          properties: { amount_off: { type: "integer", nullable: true }, percent_off: { type: "number", nullable: true } },
        },
      },
    },
    paths: {
      "/v1/customers": {
        post: {
          requestBody: {
            content: {
              "application/x-www-form-urlencoded": {
                schema: {
                  type: "object",
                  properties: {
                    email: str,
                    name: str,
                    tax_exempt: str,
                    invoice_settings: { type: "object", properties: { footer: str } },
                  },
                },
              },
            },
          },
        },
      },
      "/v1/customers/{customer}": {
        get: { parameters: [{ name: "expand", in: "query", schema: { type: "array", items: str } }] },
      },
      "/v1/customers/{customer}/discount": { delete: {} },
    },
  };
  edit(s);
  return s;
}

const schemas = (s: StripeSpec) => s.components.schemas;
const createBody = (s: StripeSpec) =>
  s.paths["/v1/customers"]!.post!.requestBody!.content!["application/x-www-form-urlencoded"]!.schema!;

describe("diffStripeSpecs", () => {
  it("reports nothing between identical specs", () => {
    expect(diffStripeSpecs(spec("a"), spec("b"), methods).changes).toEqual([]);
  });

  it("ignores additions, which can't break existing code", () => {
    const next = spec("b", (s) => {
      schemas(s).customer!.properties!.phone = str;
      createBody(s).properties!.phone = str; // optional
      s.paths["/v1/customers/search"] = { get: {} };
    });
    expect(diffStripeSpecs(spec("a"), next, methods).changes).toEqual([]);
  });

  it("reports each breaking change once, keyed by the symbols the scanner reports", () => {
    const next = spec("b", (s) => {
      const customer = schemas(s).customer!;
      delete customer.properties!.default_source;
      delete customer.properties!.invoice_settings; // whole object: children are not listed again
      customer.properties!.email = { type: "string", nullable: true };
      delete schemas(s).address!.properties!.line2;
      schemas(s).coupon!.properties!.percent_off = { type: "string", nullable: true };

      const body = createBody(s);
      delete body.properties!.tax_exempt;
      body.required = ["name"];
      body.properties!.invoice_settings!.properties!.footer = { type: "integer" };
      delete s.paths["/v1/customers/{customer}/discount"];
    });

    const { from, to, changes } = diffStripeSpecs(spec("a"), next, methods);
    expect({ from, to }).toEqual({ from: "a", to: "b" });
    expect(changes.map((c) => `${c.kind} ${c.affects} ${c.symbols.join(",")}`)).toEqual([
      "field_now_optional field Customer.email",
      "field_removed field Customer.Address.line2,Address.line2",
      "field_removed field Customer.default_source",
      "field_removed field Customer.invoice_settings",
      "field_type_changed field Coupon.percent_off",
      "operation_removed call CustomerResource.deleteDiscount",
      "param_now_required call CustomerResource.create",
      "param_removed param CustomerCreateParams.tax_exempt",
      "param_type_changed param CustomerCreateParams.InvoiceSettings.footer",
    ]);

    const required = changes.find((c) => c.kind === "param_now_required")!;
    expect(required.location).toBe("POST /v1/customers: name");
    expect(required.detail).toMatch(/name/);
    const retyped = changes.find((c) => c.kind === "field_type_changed")!;
    expect(retyped.detail).toBe("coupon.percent_off changed type: number -> string");
  });

  it("doesn't report a field becoming expandable: the API still returns the ID unless asked", () => {
    const next = spec("b", (s) => {
      schemas(s).customer!.properties!.id = { anyOf: [str, { $ref: "#/components/schemas/card" }] };
    });
    expect(diffStripeSpecs(spec("a"), next, methods).changes).toEqual([]);
  });

  it("reports a param that turned into an object once, not again for its new required members", () => {
    const next = spec("b", (s) => {
      createBody(s).properties!.tax_exempt = { type: "object", properties: { type: str }, required: ["type"] };
    });
    const changes = diffStripeSpecs(spec("a"), next, methods).changes;
    expect(changes.map((c) => `${c.kind} ${c.symbols[0]} ${c.detail}`)).toEqual([
      "param_type_changed CustomerCreateParams.tax_exempt POST /v1/customers: tax_exempt changed type: string -> object",
    ]);
  });

  it("treats a required param inside an optional object as breaking only callers that send the object", () => {
    const next = spec("b", (s) => {
      createBody(s).properties!.invoice_settings!.required = ["footer"];
    });
    const changes = diffStripeSpecs(spec("a"), next, methods).changes;
    expect(changes.map((c) => `${c.kind} ${c.affects} ${c.symbols.join(",")}`)).toEqual([
      "param_now_required param CustomerCreateParams.invoice_settings",
    ]);
  });
});
