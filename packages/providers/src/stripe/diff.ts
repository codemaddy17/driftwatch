import type { Change } from "../types.ts";
import { flattenStripeSpec, type FlatSpec } from "./flatten.ts";
import { stripeSdkMethods, type SdkMethod } from "./sdk-methods.ts";
import type { StripeSpec } from "./spec.ts";

export interface SpecDiff {
  from: string;
  to: string;
  /** Sorted by kind, then location. */
  changes: Change[];
}

/**
 * Lists the changes between two Stripe spec versions that can break existing code. Additions
 * (new fields, new optional params, new operations) are not changes. When a whole object goes,
 * only the field holding it is reported, not each of its members.
 */
export function diffStripeSpecs(
  oldSpec: StripeSpec,
  newSpec: StripeSpec,
  methods: readonly SdkMethod[] = stripeSdkMethods.methods,
): SpecDiff {
  const a = flattenStripeSpec(oldSpec, methods);
  const b = flattenStripeSpec(newSpec, methods);
  return { from: a.version, to: b.version, changes: diffFlat(a, b) };
}

export function diffFlat(a: FlatSpec, b: FlatSpec): Change[] {
  const changes: Change[] = [];
  const add = (c: Omit<Change, "provider">) => changes.push({ provider: "stripe", ...c });

  // Operations first: params of a removed operation are not listed again.
  const removedOps = new Set<string>();
  for (const [symbol, op] of a.operations) {
    if (b.operations.has(symbol)) continue;
    removedOps.add(symbol);
    add({ kind: "operation_removed", affects: "call", symbols: [symbol], location: op.location, detail: `${op.location} no longer exists` });
  }

  // Response fields.
  const removedFields = new Set<string>();
  for (const [symbol, f] of a.fields) if (!b.fields.has(symbol)) removedFields.add(f.location);
  for (const [symbol, f] of a.fields) {
    const symbols = [symbol, ...f.aliases];
    const next = b.fields.get(symbol);
    if (!next) {
      if (hasAncestor(f.location, removedFields)) continue;
      add({ kind: "field_removed", affects: "field", symbols, location: f.location, detail: `${f.location} was removed` });
    } else if (next.sig !== f.sig && !onlyBecameExpandable(f.sig, next.sig)) {
      add({ kind: "field_type_changed", affects: "field", symbols, location: f.location, detail: `${f.location} changed type: ${f.sig} -> ${next.sig}` });
    } else if (!f.optional && next.optional) {
      add({
        kind: "field_now_optional",
        affects: "field",
        symbols,
        location: f.location,
        detail: `${f.location} may now be null or missing`,
      });
    }
  }

  // Request params.
  const removedParams = new Set<string>();
  for (const [symbol, p] of a.params) if (!b.params.has(symbol)) removedParams.add(p.location);
  for (const [symbol, p] of a.params) {
    if (removedOps.has(p.call)) continue;
    const symbols = [symbol, ...p.aliases];
    const next = b.params.get(symbol);
    if (!next) {
      if (hasAncestor(p.location, removedParams)) continue;
      add({ kind: "param_removed", affects: "param", symbols, location: p.location, detail: `${p.location} is no longer accepted` });
    } else if (next.sig !== p.sig) {
      add({ kind: "param_type_changed", affects: "param", symbols, location: p.location, detail: `${p.location} changed type: ${p.sig} -> ${next.sig}` });
    }
  }

  // Newly required params break every call that omits them: for a top-level param that is every
  // call of the method; for a nested one, only calls that send its parent object.
  const byLocation = new Map([...b.params].map(([symbol, p]) => [p.location, { symbol, p }]));
  const aByLocation = new Map([...a.params].map(([, p]) => [p.location, p]));
  for (const [, p] of b.params) {
    if (!p.required || aByLocation.get(p.location)?.required) continue;
    const parentLoc = parentParamLocation(p.location);
    if (parentLoc === undefined) {
      if (!a.operations.has(p.call)) continue; // the whole operation is new
      add({ kind: "param_now_required", affects: "call", symbols: [p.call], location: p.location, detail: `${p.location} is now required` });
      continue;
    }
    // Nobody sends a parent object that didn't exist before, and a parent whose type changed
    // (say a string that became an object) is already reported as such.
    const before = aByLocation.get(parentLoc);
    const parent = byLocation.get(parentLoc);
    if (!before || !parent || before.sig !== parent.p.sig) continue;
    add({
      kind: "param_now_required",
      affects: "param",
      symbols: [parent.symbol, ...parent.p.aliases],
      location: p.location,
      detail: `${p.location} is now required when ${parentLoc.slice(parentLoc.indexOf(": ") + 2)} is sent`,
    });
  }

  return changes.sort((x, y) => cmp(x.kind, y.kind) || cmp(x.location, y.location) || cmp(x.symbols[0]!, y.symbols[0]!));
}

/**
 * `string` -> `union(ref:mandate|string)`: the field can now be expanded into an object, but the
 * API keeps returning the ID unless the caller passes `expand`, so existing code is unaffected.
 */
function onlyBecameExpandable(before: string, after: string): boolean {
  const members = (sig: string) => new Set(sig.startsWith("union(") ? sig.slice(6, -1).split("|") : [sig]);
  const was = members(before);
  const now = members(after);
  const added = [...now].filter((m) => !was.has(m));
  return [...was].every((m) => now.has(m)) && added.length > 0 && added.every((m) => m.startsWith("ref:"));
}

/** `customer.invoice_settings.footer` has ancestor `customer.invoice_settings` in `set`? */
function hasAncestor(location: string, set: Set<string>): boolean {
  for (let loc = location, i = loc.lastIndexOf("."); i > 0; i = loc.lastIndexOf(".")) {
    loc = loc.slice(0, i);
    if (set.has(loc)) return true;
  }
  return false;
}

/** `POST /v1/x: a.b` -> `POST /v1/x: a`; a top-level param (`POST /v1/x: a`) has none. */
function parentParamLocation(location: string): string | undefined {
  const sep = location.indexOf(": ");
  const i = location.lastIndexOf(".");
  return i > sep ? location.slice(0, i) : undefined;
}

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
