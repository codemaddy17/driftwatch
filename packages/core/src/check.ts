import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { diffStripeSpecs, fetchStripeSpec, type StripeSpec } from "@driftwatch/providers";
import { scan } from "@driftwatch/scanner";
import { match, type Finding } from "./match.ts";

export interface CheckOptions {
  /** stripe/openapi tag to upgrade from. Default: the tag the repo's installed stripe SDK was generated from. */
  from?: string;
  /** stripe/openapi tag to upgrade to. Default: the latest release tag. */
  to?: string;
  /** Loads a spec by tag. Default: download from GitHub, cached on disk. */
  loadSpec?: (tag: string) => Promise<StripeSpec>;
}

export interface CheckResult {
  root: string;
  provider: "stripe";
  /** The stripe package version the repo's code resolved to. */
  sdkVersion: string | undefined;
  from: { tag: string; version: string };
  to: { tag: string; version: string };
  sitesScanned: number;
  /** Breaking changes between the two specs, whether or not they reach the repo. */
  upstreamChanges: number;
  /** The ones that reach the repo, with the lines they reach. */
  findings: Finding[];
}

/** What breaks in the repo at `root` if its Stripe integration moves from one spec version to another. */
export async function check(root: string, options: CheckOptions = {}): Promise<CheckResult> {
  const loadSpec = options.loadSpec ?? ((tag: string) => fetchStripeSpec(tag));
  const scanned = scan(root);
  const sites = scanned.sites.filter((s) => s.provider === "stripe");
  if (sites.length === 0) {
    throw new Error(
      `No Stripe SDK usage found under ${scanned.root}. Is the stripe package installed (node_modules) and imported?`,
    );
  }

  const fromTag = options.from ?? installedSpecTag(scanned.root);
  const toTag = options.to ?? (await latestStripeTag());
  const [a, b] = await Promise.all([loadSpec(fromTag), loadSpec(toTag)]);
  const diff = diffStripeSpecs(a, b);

  return {
    root: scanned.root,
    provider: "stripe",
    sdkVersion: scanned.sdkVersions.stripe,
    from: { tag: fromTag, version: diff.from },
    to: { tag: toTag, version: diff.to },
    sitesScanned: sites.length,
    upstreamChanges: diff.changes.length,
    findings: match(diff.changes, sites),
  };
}

/** The stripe/openapi tag (`v2602`) recorded in the OPENAPI_VERSION file of the stripe package `root` resolves. */
export function installedSpecTag(root: string): string {
  let dir: string;
  try {
    dir = path.dirname(createRequire(path.join(root, "noop.js")).resolve("stripe"));
  } catch {
    throw new Error(`Can't resolve the stripe package from ${root}; install dependencies or pass --from.`);
  }
  for (; ; dir = path.dirname(dir)) {
    const file = path.join(dir, "OPENAPI_VERSION");
    if (fs.existsSync(file)) return fs.readFileSync(file, "utf8").trim();
    if (path.basename(dir) === "stripe" || path.dirname(dir) === dir) break;
  }
  throw new Error(`The installed stripe package has no OPENAPI_VERSION file; pass --from.`);
}

/** The newest stripe/openapi release tag. GitHub lists them newest first. */
export async function latestStripeTag(): Promise<string> {
  const res = await fetch("https://api.github.com/repos/stripe/openapi/tags?per_page=100", {
    headers: { accept: "application/vnd.github+json", "user-agent": "driftwatch" },
  });
  if (!res.ok) throw new Error(`Listing stripe/openapi tags failed (${res.status}); pass --to.`);
  const tags = ((await res.json()) as { name: string }[]).map((t) => t.name).filter((n) => /^v\d+$/.test(n));
  if (tags.length === 0) throw new Error("No stripe/openapi release tags found; pass --to.");
  return tags.reduce((best, t) => (Number(t.slice(1)) > Number(best.slice(1)) ? t : best));
}
