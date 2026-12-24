import type { Provider } from "./types.ts";

/**
 * stripe-node has had two type layouts:
 * - v18+: generated `.d.ts` per resource with top-level declarations (`Customer`,
 *   `CustomerResource`), one folder per sub-package (`resources/Checkout/Sessions.d.ts`).
 * - up to v17: `declare module 'stripe' { namespace Stripe { ... } }` with plural resource
 *   classes (`CustomersResource`).
 * Symbols are normalised to the v18+ names so changes match code on either.
 */
export function normalizeStripeSymbol(symbol: string): string {
  let s = symbol.replace(/^(['"])stripe\1\./, "").replace(/^Stripe\./, "");
  // Typed events (`CustomerCreatedEvent`) each redeclare the fields of the one `Event` object.
  s = s.replace(/^[A-Z][A-Za-z0-9]*Event\./, "Event.");
  // Old plural resource classes: `Checkout.SessionsResource` -> `Checkout.SessionResource`.
  s = s.replace(/(^|\.)([A-Z][A-Za-z0-9]*?)(ies|sses|xes|s)Resource\./, (_m, dot: string, stem: string, end: string) => {
    const singular = end === "ies" ? "y" : end === "sses" ? "ss" : end === "xes" ? "x" : "";
    return `${dot}${stem}${singular}Resource.`;
  });
  return s;
}

export const stripe: Provider = {
  id: "stripe",
  packages: ["stripe"],
  // `cjs/resources/Checkout/Sessions.d.ts` declares `interface Session` at top level, as do
  // BillingPortal and FinancialConnections: the folder is the only thing telling them apart.
  namespaceOf: (p) => /(?:^|\/)resources\/(.+)\/[^/]+$/.exec(p)?.[1]?.split("/") ?? [],
  normalize: normalizeStripeSymbol,
  // Old layouts type sub-clients as `checkout: { sessions: Stripe.Checkout.SessionsResource }`.
  isPlumbing: (typeText) => /Resource\b/.test(typeText),
};

/**
 * openai-node: methods on resource classes, data on interfaces. Names don't depend on file layout,
 * which moves between versions. Resource classes hold sub-resources as properties
 * (`OpenAI#chat`, `Beta#chat`): counting them catches a resource that moved or went away.
 */
export const openai: Provider = {
  id: "openai",
  packages: ["openai"],
  // _vendor bundles a JSON-schema library; internal is the SDK's own plumbing.
  isInternalPath: (p) => /^(?:_vendor|internal)\//.test(p),
  isInternal: (name) => name.startsWith("_") || name.startsWith("#"),
  classProperties: true,
};

/**
 * twilio-node: response fields are properties of `…Instance` classes, and type names repeat across
 * products (`MessageInstance` in api/v2010 and conversations/v1), so `lib/rest/<product>/<version>/`
 * qualifies them. Members starting with `_` are internals.
 */
export const twilio: Provider = {
  id: "twilio",
  packages: ["twilio"],
  namespaceOf: (p) => {
    const m = /^lib\/rest\/([a-z0-9]+)\/(v[0-9a-z]+)\//.exec(p);
    return m ? [m[1]!, m[2]!] : [];
  },
  isInternal: (name) => name.startsWith("_"),
  classProperties: true,
};

export const defaultProviders: readonly Provider[] = [stripe, openai, twilio];
