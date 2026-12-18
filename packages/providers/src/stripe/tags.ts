import { fetchStripeSpec } from "./fetch.ts";
import type { StripeSpec } from "./spec.ts";

/** The newest stripe/openapi release tag. GitHub lists tags newest first. */
export async function latestStripeTag(): Promise<string> {
  const res = await fetch("https://api.github.com/repos/stripe/openapi/tags?per_page=100", {
    headers: { accept: "application/vnd.github+json", "user-agent": "driftwatch" },
  });
  if (!res.ok) throw new Error(`Listing stripe/openapi tags failed (${res.status}); pass --to.`);
  const tags = ((await res.json()) as { name: string }[]).map((t) => t.name).filter((n) => /^v\d+$/.test(n));
  if (tags.length === 0) throw new Error("No stripe/openapi release tags found; pass --to.");
  return tags.reduce((best, t) => (tagNumber(t) > tagNumber(best) ? t : best));
}

/**
 * The last stripe/openapi tag published for an API version (`2023-10-16`, `2025-09-30.clover`).
 * stripe-node before v18 records only the API version it targets, not the spec tag; its last
 * release for an API version was generated from about the last spec for that version.
 *
 * Tags are numbered v1..vN without gaps and their API versions never go backwards, so this is a
 * binary search: about a dozen spec downloads the first time, cached after.
 */
export async function stripeTagForApiVersion(
  apiVersion: string,
  options: { latest?: string; loadSpec?: (tag: string) => Promise<StripeSpec> } = {},
): Promise<string> {
  const load = options.loadSpec ?? ((t: string) => fetchStripeSpec(t));
  const latest = tagNumber(options.latest ?? (await latestStripeTag()));
  const target = dateOf(apiVersion);
  const dateAt = async (n: number) => dateOf((await load(`v${n}`)).info.version);

  // Last tag whose API version date is <= target.
  let lo = 1;
  let hi = latest;
  if ((await dateAt(lo)) > target) throw new Error(`API version ${apiVersion} predates every stripe/openapi tag.`);
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if ((await dateAt(mid)) <= target) lo = mid;
    else hi = mid - 1;
  }
  const found = (await load(`v${lo}`)).info.version;
  if (dateOf(found) !== target) {
    throw new Error(`No stripe/openapi tag targets API version ${apiVersion} (closest earlier: v${lo}, ${found}).`);
  }
  return `v${lo}`;
}

function tagNumber(tag: string): number {
  return Number(tag.replace(/^v/, ""));
}

/** `2025-09-30.clover` -> `2025-09-30` (dates sort as strings). */
function dateOf(apiVersion: string): string {
  return apiVersion.slice(0, 10);
}
