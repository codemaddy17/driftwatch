import data from "./runs.json";

/**
 * Recorded output of `driftwatch check --to v2608` on three apps. Not illustrative: every
 * symbol is a breaking change between the two Stripe specs, and every hit is a real line.
 */
export interface Run {
  id: string;
  sdk: string;
  from: { tag: string; version: string };
  to: { tag: string; version: string };
  sites: number;
  kinds: Partial<Record<string, number>>;
  hits: { s: string; k: string; at: string }[];
  misses: string[];
}

export const runs: readonly Run[] = data;
