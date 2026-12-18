import { operationKey, stripeSdkMethods, type SdkMethod } from "./sdk-methods.ts";
import type { Operation, Schema, StripeSpec } from "./spec.ts";

export interface FieldInfo {
  /** e.g. `customer.invoice_settings.footer` */
  location: string;
  /** Other SDK symbols for the same field, when the SDK hoists its object into a shared type. */
  aliases: string[];
  sig: string;
  /** Nullable, or not listed as required. */
  optional: boolean;
}

export interface ParamInfo {
  /** e.g. `POST /v1/customers: invoice_settings.footer` */
  location: string;
  aliases: string[];
  sig: string;
  required: boolean;
  /** The SDK method the param belongs to, e.g. `CustomerResource.create`. */
  call: string;
}

export interface OperationInfo {
  /** e.g. `POST /v1/customers` */
  location: string;
}

/** One spec version, keyed by the SDK symbols the scanner reports. */
export interface FlatSpec {
  version: string;
  fields: Map<string, FieldInfo>;
  params: Map<string, ParamInfo>;
  operations: Map<string, OperationInfo>;
}

/** An SDK type name for an object, plus any shared type stripe-node uses for that shape instead. */
interface Node {
  name: string;
  /** Maps a property of this object to shared-type symbols, e.g. `city` -> `AddressParam.city`. */
  shared?: (prop: string) => string[];
}

/**
 * Names every response field, request param and SDK method in a Stripe spec, using the
 * names stripe-node generates from the same spec:
 * - top-level objects come from `x-stripeResource` (`Checkout.Session`),
 * - nested objects are named after the property that holds them (`Customer.InvoiceSettings`),
 *   singular when held in an array (`Checkout.SessionCreateParams.LineItem`),
 * - shapes the SDK hoists into shared types (addresses, date ranges, pagination) get aliases,
 * - methods and their params types come from the SDK's own method table (see sdk-methods.ts),
 *   joined to the spec by HTTP verb and path.
 */
export function flattenStripeSpec(spec: StripeSpec, methods: readonly SdkMethod[] = stripeSdkMethods.methods): FlatSpec {
  const flat: FlatSpec = {
    version: spec.info.version,
    fields: new Map(),
    params: new Map(),
    operations: new Map(),
  };
  const schemas = spec.components.schemas;
  const resolve = (s: Schema): Schema => (s.$ref ? (schemas[refName(s.$ref)] ?? {}) : s);

  /** Object schemas a property leads to that get their own SDK type (not resources, not lists). */
  const objectTargets = (s: Schema, viaArray = false, seen = new Set<Schema>()): { schema: Schema; viaArray: boolean }[] => {
    if (seen.has(s)) return [];
    seen.add(s);
    const r = resolve(s);
    if (isTopLevel(r)) return [];
    if (isListObject(r)) return [];
    const out: { schema: Schema; viaArray: boolean }[] = [];
    if (r.properties) out.push({ schema: r, viaArray });
    for (const m of [...(r.anyOf ?? []), ...(r.oneOf ?? []), ...(r.allOf ?? [])]) out.push(...objectTargets(m, viaArray, seen));
    if (r.items) out.push(...objectTargets(r.items, true, seen));
    return out;
  };

  const sig = (s: Schema): string => {
    if (s.$ref) {
      const target = schemas[refName(s.$ref)];
      return target && isTopLevel(target) ? `ref:${refName(s.$ref)}` : "object";
    }
    const members = [...(s.anyOf ?? []), ...(s.oneOf ?? [])];
    if (members.length > 0) {
      const parts = [...new Set(members.map(sig))].sort();
      return parts.length === 1 ? parts[0]! : `union(${parts.join("|")})`;
    }
    if (s.allOf?.length === 1) return sig(s.allOf[0]!);
    if (s.type === "array") return `array<${s.items ? sig(s.items) : "unknown"}>`;
    if (s.type === "object" && !s.properties && typeof s.additionalProperties === "object") {
      return `map<${sig(s.additionalProperties)}>`;
    }
    if (s.type === "object" || s.properties) return "object";
    return s.type ?? "unknown";
  };

  const childNode = (parent: Node, prop: string, t: { schema: Schema; viaArray: boolean }, kind: "field" | "param"): Node => ({
    name: `${parent.name}.${pascal(t.viaArray ? singular(prop) : prop)}`,
    shared: sharedShape(Object.keys(t.schema.properties ?? {}), kind),
  });

  const walkFields = (node: Node, schema: Schema, loc: string, path: Set<Schema>) => {
    const required = new Set(schema.required ?? []);
    for (const [prop, ps] of Object.entries(schema.properties ?? {})) {
      flat.fields.set(`${node.name}.${prop}`, {
        location: `${loc}.${prop}`,
        aliases: node.shared?.(prop) ?? [],
        sig: sig(ps),
        optional: isNullable(ps) || !required.has(prop),
      });
      for (const t of objectTargets(ps)) {
        if (path.has(t.schema)) continue;
        walkFields(childNode(node, prop, t, "field"), t.schema, `${loc}.${prop}`, new Set(path).add(t.schema));
      }
    }
  };

  const walkParam = (node: Node, prop: string, ps: Schema, required: boolean, loc: string, call: string, path: Set<Schema>) => {
    flat.params.set(`${node.name}.${prop}`, {
      location: `${loc}${prop}`,
      aliases: node.shared?.(prop) ?? [],
      sig: sig(ps),
      required,
      call,
    });
    for (const t of objectTargets(ps)) {
      if (path.has(t.schema)) continue;
      const child = childNode(node, prop, t, "param");
      const req = new Set(t.schema.required ?? []);
      for (const [p, s] of Object.entries(t.schema.properties ?? {})) {
        walkParam(child, p, s, req.has(p), `${loc}${prop}.`, call, new Set(path).add(t.schema));
      }
    }
  };

  // Response shapes: every top-level API object is a root type.
  for (const [key, schema] of Object.entries(schemas)) {
    const res = schema["x-stripeResource"];
    if (!res || !isTopLevel(schema)) continue;
    const prefix = res.in_package ? `${res.in_package}.` : "";
    const name = `${prefix}${res.class_name}`;
    const base = ROOT_BASES[name];
    walkFields({ name, shared: base ? (p) => [`${base}.${p}`] : undefined }, schema, key, new Set([schema]));
  }

  // Operations and their params, through the SDK's own method table.
  const ops = new Map<string, { where: string; operation: Operation }>();
  for (const [p, verbs] of Object.entries(spec.paths)) {
    for (const [verb, operation] of Object.entries(verbs)) {
      ops.set(operationKey(verb, p), { where: `${verb.toUpperCase()} ${p}`, operation });
    }
  }
  for (const m of methods) {
    const found = ops.get(`${m.verb} ${m.path}`);
    if (!found) continue;
    const { where, operation } = found;
    flat.operations.set(m.symbol, { location: where });
    if (!m.params) continue;
    const root: Node = { name: m.params, shared: (p) => (PAGINATION.has(p) ? [`PaginationParams.${p}`] : []) };
    const content = operation.requestBody?.content;
    const body = content?.["application/x-www-form-urlencoded"]?.schema ?? content?.["application/json"]?.schema;
    if (body) {
      const b = resolve(body);
      const req = new Set(b.required ?? []);
      for (const [p, s] of Object.entries(b.properties ?? {})) {
        walkParam(root, p, s, req.has(p), `${where}: `, m.symbol, new Set([b]));
      }
    }
    for (const param of operation.parameters ?? []) {
      if (param.in !== "query" || !param.schema) continue;
      walkParam(root, param.name, param.schema, param.required ?? false, `${where}: `, m.symbol, new Set());
    }
  }
  return flat;
}

/** Objects whose common fields stripe-node declares on a base type: typed events extend EventBase. */
const ROOT_BASES: Record<string, string> = { Event: "EventBase" };
const PAGINATION = new Set(["limit", "starting_after", "ending_before"]);
const ADDRESS = new Set(["city", "country", "line1", "line2", "postal_code", "state"]);
const RANGE = new Set(["gt", "gte", "lt", "lte"]);

/**
 * stripe-node declares some recurring shapes once, in shared.d.ts, and the scanner reports
 * their members under that shared name. Recognised by their exact set of properties.
 */
function sharedShape(keys: string[], kind: "field" | "param"): Node["shared"] {
  const set = new Set(keys);
  const only = (allowed: Set<string>, extra: string[] = []) =>
    keys.length > 0 && keys.every((k) => allowed.has(k) || extra.includes(k));
  if (only(ADDRESS, ["town"]) && set.has("line1")) {
    const japan = set.has("town");
    if (kind === "field") return (p) => [`${japan ? "JapanAddress" : "Address"}.${p}`];
    // JapanAddressParam and ShippingAddressParam extend AddressParam: inherited members keep its name.
    return (p) => [p === "town" ? `JapanAddressParam.${p}` : `AddressParam.${p}`];
  }
  if (kind === "param" && only(RANGE)) return (p) => [`RangeQueryParam.${p}`];
  return undefined;
}

/**
 * API objects stripe-node declares as their own top-level type (`Customer`, `Application`).
 * x-stripeResource alone isn't enough: nested shapes such as `India` carry it too, but only
 * real objects have an id or an `object` discriminator.
 */
function isTopLevel(s: Schema): boolean {
  return s["x-stripeResource"] !== undefined && (s["x-resourceId"] !== undefined || s.properties?.object?.enum !== undefined);
}

function refName(ref: string): string {
  return ref.slice(ref.lastIndexOf("/") + 1);
}

function isNullable(s: Schema): boolean {
  return s.nullable === true || (s.anyOf ?? []).some((m) => m.nullable === true);
}

function isListObject(s: Schema): boolean {
  return s.properties?.object?.enum?.includes("list") === true && s.properties.data !== undefined;
}

export function pascal(snake: string): string {
  return snake
    .split(/[_.]/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join("");
}

/** Matches stripe-node's naming of array item types (`line_items` -> `LineItem`, `tax_id_data` -> `TaxIdDatum`). */
export function singular(word: string): string {
  if (/(^|_)data$/.test(word)) return word.replace(/data$/, "datum");
  if (/ies$/.test(word)) return word.replace(/ies$/, "y");
  if (/(ss|x|ch|sh)es$/.test(word)) return word.replace(/es$/, "");
  if (/[^s]s$/.test(word)) return word.slice(0, -1);
  return word;
}
