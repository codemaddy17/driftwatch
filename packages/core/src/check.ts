import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import {
  diffStripeSpecs,
  fetchStripeSpec,
  latestStripeTag,
  stripeTagForApiVersion,
  type StripeSpec,
} from "@driftwatch/providers";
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
  /** Imports that didn't resolve; Stripe usage behind them is invisible (see ScanResult). */
  unresolvedImports: string[];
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
    const hint = scanned.unresolvedImports.length
      ? ` ${scanned.unresolvedImports.length} imports didn't resolve; install the repo's dependencies.`
      : " Is the stripe package installed (node_modules) and imported?";
    throw new Error(`No Stripe SDK usage found under ${scanned.root}.${hint}`);
  }

  const toTag = options.to ?? (await latestStripeTag());
  const fromTag = options.from ?? (await installedSpecTag(scanned.root, { latest: toTag, loadSpec }));
  const [a, b] = await Promise.all([loadSpec(fromTag), loadSpec(toTag)]);
  const diff = diffStripeSpecs(a, b);

  return {
    root: scanned.root,
    provider: "stripe",
    sdkVersion: scanned.sdkVersions.stripe,
    from: { tag: fromTag, version: diff.from },
    to: { tag: toTag, version: diff.to },
    sitesScanned: sites.length,
    unresolvedImports: scanned.unresolvedImports,
    upstreamChanges: diff.changes.length,
    findings: match(diff.changes, sites),
  };
}

/**
 * The stripe/openapi tag the stripe package resolved from `root` was generated from. stripe-node
 * v18+ records it in OPENAPI_VERSION; older releases record only the API version they pin
 * (`2023-10-16`), which is mapped to the last tag published for it.
 */
export async function installedSpecTag(
  root: string,
  options: { latest?: string; loadSpec?: (tag: string) => Promise<StripeSpec> } = {},
): Promise<string> {
  const pkg = stripePackageRoot(root);
  const openapi = path.join(pkg, "OPENAPI_VERSION");
  if (fs.existsSync(openapi)) return fs.readFileSync(openapi, "utf8").trim();
  const apiVersion = pinnedApiVersion(pkg);
  if (!apiVersion) throw new Error(`Can't tell which API version the installed stripe package targets; pass --from.`);
  return stripeTagForApiVersion(apiVersion, options);
}

function stripePackageRoot(root: string): string {
  let dir: string;
  try {
    dir = path.dirname(createRequire(path.join(root, "noop.js")).resolve("stripe"));
  } catch {
    throw new Error(`Can't resolve the stripe package from ${root}; install dependencies or pass --from.`);
  }
  for (; path.dirname(dir) !== dir; dir = path.dirname(dir)) {
    const manifest = path.join(dir, "package.json");
    if (fs.existsSync(manifest) && JSON.parse(fs.readFileSync(manifest, "utf8")).name === "stripe") return dir;
  }
  throw new Error(`Can't find the stripe package root above ${root}; pass --from.`);
}

/** `ApiVersion = '2023-10-16'` in the SDK's compiled apiVersion module, or its typings. */
function pinnedApiVersion(pkg: string): string | undefined {
  const candidates = ["cjs/apiVersion.js", "esm/apiVersion.js", "lib/apiVersion.js", "types/lib.d.ts"];
  for (const rel of candidates) {
    const file = path.join(pkg, rel);
    if (!fs.existsSync(file)) continue;
    const m = /(?:ApiVersion|LatestApiVersion)\s*=\s*['"]([0-9]{4}-[0-9]{2}-[0-9]{2}[^'"]*)['"]/.exec(fs.readFileSync(file, "utf8"));
    if (m) return m[1];
  }
  return undefined;
}
