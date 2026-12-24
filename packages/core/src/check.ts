import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import {
  diffSdkVersions,
  diffStripeSpecs,
  fetchSdkPackage,
  fetchStripeSpec,
  latestSdkVersion,
  latestStripeTag,
  sdkSurface,
  stripeTagForApiVersion,
  type StripeSpec,
} from "@driftwatch/providers";
import { defaultProviders, scan } from "@driftwatch/scanner";
import { match, type Finding } from "./match.ts";

export interface CheckOptions {
  /** Which provider's SDK to check: stripe, openai or twilio. Default: the only one the repo uses. */
  provider?: string;
  /** Version to upgrade from: a stripe/openapi tag for Stripe, an SDK version otherwise. Default: what's installed. */
  from?: string;
  /** Version to upgrade to. Default: the latest. */
  to?: string;
  /** Loads a Stripe spec by tag. Default: download from GitHub, cached on disk. */
  loadSpec?: (tag: string) => Promise<StripeSpec>;
  /** Returns the root of a published SDK version (…/node_modules/<name>). Default: download from npm, cached. */
  loadSdk?: (name: string, version: string) => Promise<string>;
  /** The latest published version of an SDK. Default: ask npm. */
  latestSdk?: (name: string) => Promise<string>;
}

export interface CheckResult {
  root: string;
  provider: string;
  /** The SDK package version the repo's code resolved to. */
  sdkVersion: string | undefined;
  /** For Stripe, tag is a stripe/openapi release and version its API version; for other SDKs both are the package version. */
  from: { tag: string; version: string };
  to: { tag: string; version: string };
  sitesScanned: number;
  /** Imports that didn't resolve; usage behind them is invisible (see ScanResult). */
  unresolvedImports: string[];
  /** Breaking changes between the two versions, whether or not they reach the repo. */
  upstreamChanges: number;
  /** The ones that reach the repo, with the lines they reach. */
  findings: Finding[];
}

const NAMES: Record<string, string> = { stripe: "Stripe", openai: "OpenAI", twilio: "Twilio" };
export const providerName = (id: string) => NAMES[id] ?? id;

/** The providers whose SDKs the code under `root` uses, sorted. */
export function providersUsed(root: string): string[] {
  return [...new Set(scan(root).sites.map((s) => s.provider))].sort();
}

/** What breaks in the repo at `root` if it moves one provider's SDK or API from one version to another. */
export async function check(root: string, options: CheckOptions = {}): Promise<CheckResult> {
  const scanned = scan(root);
  const used = [...new Set(scanned.sites.map((s) => s.provider))].sort();
  const hint = scanned.unresolvedImports.length
    ? ` ${scanned.unresolvedImports.length} imports didn't resolve; install the repo's dependencies.`
    : " Is the SDK installed (node_modules) and imported?";
  if (used.length === 0) {
    throw new Error(`No Stripe, OpenAI or Twilio SDK usage found under ${scanned.root}.${hint}`);
  }
  const provider = options.provider ?? (used.length === 1 ? used[0]! : undefined);
  if (!provider) throw new Error(`This repo uses ${used.join(", ")}; pass --provider to pick one.`);
  const sites = scanned.sites.filter((s) => s.provider === provider);
  if (sites.length === 0) throw new Error(`No ${providerName(provider)} SDK usage found under ${scanned.root}.${hint}`);

  const base = {
    root: scanned.root,
    provider,
    sdkVersion: scanned.sdkVersions[provider],
    sitesScanned: sites.length,
    unresolvedImports: scanned.unresolvedImports,
  };

  if (provider === "stripe") {
    const loadSpec = options.loadSpec ?? ((tag: string) => fetchStripeSpec(tag));
    const toTag = options.to ?? (await latestStripeTag());
    const fromTag = options.from ?? (await installedSpecTag(scanned.root, { latest: toTag, loadSpec }));
    const [a, b] = await Promise.all([loadSpec(fromTag), loadSpec(toTag)]);
    const diff = diffStripeSpecs(a, b);
    return {
      ...base,
      from: { tag: fromTag, version: diff.from },
      to: { tag: toTag, version: diff.to },
      upstreamChanges: diff.changes.length,
      findings: match(diff.changes, sites),
    };
  }

  const definition = defaultProviders.find((p) => p.id === provider);
  if (!definition) throw new Error(`Unknown provider: ${provider}`);
  const pkg = definition.packages[0]!;
  const loadSdk = options.loadSdk ?? ((name: string, version: string) => fetchSdkPackage(name, version));
  const installed = scanned.sdkVersions[provider];
  const from = options.from ?? installed;
  if (!from) throw new Error(`Can't tell which ${pkg} version is installed; pass --from.`);
  const to = options.to ?? (await (options.latestSdk ?? latestSdkVersion)(pkg));
  const fromRoot = from === installed ? packageRoot(scanned.root, pkg) : await loadSdk(pkg, from);
  const toRoot = to === from ? fromRoot : await loadSdk(pkg, to);
  const changes = to === from ? [] : diffSdkVersions(definition, sdkSurface(fromRoot, definition), sdkSurface(toRoot, definition));
  return {
    ...base,
    from: { tag: from, version: from },
    to: { tag: to, version: to },
    upstreamChanges: changes.length,
    findings: match(changes, sites),
  };
}

/**
 * The folder of package `name` that code under `root` imports: the nearest node_modules/<name> going
 * up from `root`, as Node looks it up. NODE_PATH is ignored on purpose: package managers set it when
 * running scripts, and it can point at a different copy than the repo's own.
 */
function packageRoot(root: string, name: string): string {
  for (let dir = root; ; dir = path.dirname(dir)) {
    const candidate = path.join(dir, "node_modules", name);
    if (fs.existsSync(path.join(candidate, "package.json"))) return fs.realpathSync(candidate);
    if (path.dirname(dir) === dir) break;
  }
  throw new Error(`Can't find the ${name} package from ${root}; install dependencies or pass --from.`);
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
