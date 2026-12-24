/** Shaped like `driftwatch check --json` output. */
export const checkJson = (findings: unknown[] = [finding()]) => ({
  root: "/home/runner/work/shop/shop",
  provider: "stripe",
  sdkVersion: "18.0.0",
  from: { tag: "v1442", version: "2025-03-31.basil" },
  to: { tag: "v2608", version: "2026-12-16.endive" },
  sitesScanned: 11,
  unresolvedImports: ["./generated"],
  upstreamChanges: 65,
  findings,
});

export function finding(sites = [{ file: "src/pay.ts", line: 9, column: 5 }]) {
  return {
    change: {
      provider: "stripe",
      kind: "param_removed",
      affects: "param",
      symbols: ["PaymentIntentCreateParams.payment_method_types", "Other.symbol"],
      location: "POST /v1/payment_intents: payment_method_types",
      detail: "payment_method_types is no longer accepted",
    },
    sites: sites.map((s) => ({ provider: "stripe", kind: "param", symbol: "X", ...s })),
  };
}
