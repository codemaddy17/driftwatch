import type { NewReport, StoredFinding } from "@driftwatch/db";

export const MAX_FINDINGS = 2000;
export const MAX_TEXT = 500;

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isCount = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
/** Providers Driftwatch checks, and what their versions look like: Stripe spec tags, SDK versions otherwise. */
export const PROVIDERS: Record<string, { name: string; version: RegExp }> = {
  stripe: { name: "Stripe", version: /^v\d+$/ },
  openai: { name: "OpenAI", version: /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]{1,40})?$/ },
  twilio: { name: "Twilio", version: /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]{1,40})?$/ },
};
const text = (v: unknown): string | undefined => (typeof v === "string" ? v.slice(0, MAX_TEXT) : undefined);

/**
 * Reads the output of `driftwatch check --json`, sent by someone holding a report token: untrusted.
 * Returns undefined unless every field the site keeps has the right type. The scanned path and the
 * SDK version are dropped.
 */
export function parseReport(body: unknown): NewReport | undefined {
  if (!isObj(body) || !isObj(body.from) || !isObj(body.to)) return undefined;
  const { from, to, upstreamChanges, sitesScanned, unresolvedImports, findings } = body;
  // Reports from before OpenAI and Twilio support have no provider: they're Stripe's.
  const provider = body.provider === undefined ? "stripe" : body.provider;
  const known = typeof provider === "string" ? PROVIDERS[provider] : undefined;
  if (!known || typeof provider !== "string") return undefined;
  const isTag = (v: unknown): v is string => typeof v === "string" && known.version.test(v);
  if (!isTag(from.tag) || !isTag(to.tag)) return undefined;
  if (!isCount(upstreamChanges) || !isCount(sitesScanned)) return undefined;
  if (!Array.isArray(unresolvedImports) || !Array.isArray(findings)) return undefined;

  const stored: StoredFinding[] = [];
  for (const f of findings) {
    if (!isObj(f) || !isObj(f.change) || !Array.isArray(f.sites)) return undefined;
    const { kind, symbols, detail } = f.change;
    const symbol = Array.isArray(symbols) ? text(symbols[0]) : undefined;
    const k = text(kind);
    const d = text(detail);
    if (k === undefined || symbol === undefined || d === undefined) return undefined;
    for (const s of f.sites) {
      if (!isObj(s)) return undefined;
      const file = text(s.file);
      if (file === undefined || !isCount(s.line) || !isCount(s.column)) return undefined;
      if (stored.length < MAX_FINDINGS) stored.push({ kind: k, symbol, detail: d, file, line: s.line, column: s.column });
    }
  }

  return {
    provider,
    fromTag: from.tag,
    toTag: to.tag,
    upstreamChanges,
    sites: sitesScanned,
    unresolved: unresolvedImports.length,
    findings: stored,
  };
}
