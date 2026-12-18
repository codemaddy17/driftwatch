import type { Provider } from "./types.ts";

export const stripe: Provider = {
  id: "stripe",
  packages: ["stripe"],
  // `cjs/resources/Checkout/Sessions.d.ts` declares `interface Session` at top level, as do
  // BillingPortal and FinancialConnections: the folder is the only thing telling them apart.
  namespaceOf: (p) => /(?:^|\/)resources\/(.+)\/[^/]+$/.exec(p)?.[1]?.split("/") ?? [],
};

export const defaultProviders: readonly Provider[] = [stripe];
