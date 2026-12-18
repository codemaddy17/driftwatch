import type { Change } from "@driftwatch/providers";
import type { UsageSite } from "@driftwatch/scanner";

export interface Finding {
  change: Change;
  /** The repo's usage sites the change reaches, in scan order. */
  sites: UsageSite[];
}

/**
 * Pairs each change with the usage sites it reaches: same provider, a symbol the change names,
 * and the kind of usage the change affects (removing a param doesn't affect reading a field of
 * the same name; a field change also reaches code that builds that object). Changes that reach nothing are left out; that's the filter.
 */
export function match(changes: readonly Change[], sites: readonly UsageSite[]): Finding[] {
  const index = new Map<string, UsageSite[]>();
  for (const s of sites) {
    const key = `${s.provider}\0${s.kind}\0${s.symbol}`;
    const list = index.get(key);
    if (list) list.push(s);
    else index.set(key, [s]);
  }

  const findings: Finding[] = [];
  for (const change of changes) {
    const hit = new Set<UsageSite>();
    // A response field is also "used" by code that builds that object (`const p: Stripe.Price =
    // { product }`); the scanner reports those as params of the response type. Params types are
    // named `...Params`, so this can't pick up real request params.
    const kinds: UsageSite["kind"][] = change.affects === "field" ? ["field", "param"] : [change.affects];
    for (const symbol of change.symbols) {
      for (const kind of kinds) {
        for (const s of index.get(`${change.provider}\0${kind}\0${symbol}`) ?? []) hit.add(s);
      }
    }
    if (hit.size > 0) findings.push({ change, sites: sites.filter((s) => hit.has(s)) });
  }
  return findings;
}
