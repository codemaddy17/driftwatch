#!/usr/bin/env node
import path from "node:path";
import { parseArgs } from "node:util";
import { check, providerName, providersUsed, type CheckResult } from "./check.ts";

const USAGE = `usage: driftwatch check [path] [--provider <id>] [--from <version>] [--to <version>] [--json]
       driftwatch providers [path]

check shows which lines of the repo at [path] (default: .) break when one of its
SDKs moves to a newer version. providers lists the SDKs the repo uses.

  --provider <id>    stripe, openai or twilio (default: the only one the repo uses)
  --from <version>   version to upgrade from (default: what's installed). For Stripe,
                     a stripe/openapi release tag such as v2442.
  --to <version>     version to upgrade to (default: the latest)
  --json             print the full result as JSON

Exit status: 0 nothing affected, 1 something affected, 2 usage or setup error.
`;

async function main(argv: string[]): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        provider: { type: "string" },
        from: { type: "string" },
        to: { type: "string" },
        json: { type: "boolean", default: false },
        help: { type: "boolean", short: "h", default: false },
      },
    });
  } catch (err) {
    process.stderr.write(`${(err as Error).message}\n\n${USAGE}`);
    return 2;
  }
  const { values, positionals } = parsed;
  const [command, target = ".", ...extra] = positionals;
  if (values.help) {
    process.stdout.write(USAGE);
    return 0;
  }
  if (command === "providers" && extra.length === 0) {
    try {
      for (const id of providersUsed(target)) process.stdout.write(`${id}\n`);
      return 0;
    } catch (err) {
      process.stderr.write(`driftwatch: ${(err as Error).message}\n`);
      return 2;
    }
  }
  if (command !== "check" || extra.length > 0) {
    process.stderr.write(USAGE);
    return 2;
  }

  let result: CheckResult;
  try {
    result = await check(target, { provider: values.provider, from: values.from, to: values.to });
  } catch (err) {
    process.stderr.write(`driftwatch: ${(err as Error).message}\n`);
    return 2;
  }

  process.stdout.write(values.json ? JSON.stringify(result, null, 2) + "\n" : render(result));
  // Packages first: a missing package is the actionable part, generated relative files follow from it.
  const isRelative = (s: string) => s.startsWith(".") || s.startsWith("/");
  const missing = [...result.unresolvedImports].sort((a, b) => Number(isRelative(a)) - Number(isRelative(b)));
  if (missing.length > 0) {
    const some = missing.slice(0, 5).join(", ") + (missing.length > 5 ? ", ..." : "");
    process.stderr.write(
      `\nwarning: ${missing.length} import${missing.length === 1 ? "" : "s"} didn't resolve (${some}).\n` +
        `Stripe usage reached through them can't be seen; install the repo's dependencies for a complete check.\n`,
    );
  }
  return result.findings.length > 0 ? 1 : 0;
}

function render(r: CheckResult): string {
  const out: string[] = [];
  const sdk = r.sdkVersion ? `${r.provider}@${r.sdkVersion}, ` : "";
  const v = (x: CheckResult["from"]) => (x.tag === x.version ? x.tag : `${x.tag} (${x.version})`);
  out.push(`${providerName(r.provider)} ${v(r.from)} -> ${v(r.to)}`);
  const rel = path.relative(process.cwd(), r.root);
  const where = rel === "" ? "." : rel.startsWith("..") ? r.root : rel;
  out.push(`${sdk}${r.sitesScanned} usage sites in ${where}`);
  out.push("");
  if (r.findings.length === 0) {
    out.push(`${r.upstreamChanges} breaking changes upstream; none reach this code.`);
    return out.join("\n") + "\n";
  }
  const lines = r.findings.reduce((n, f) => n + f.sites.length, 0);
  out.push(
    `${r.upstreamChanges} breaking changes upstream; ${r.findings.length} reach this code (${lines} line${lines === 1 ? "" : "s"}):`,
  );
  for (const f of r.findings) {
    out.push("");
    out.push(`  ${f.change.kind.replaceAll("_", " ")}: ${f.change.detail}`);
    for (const s of f.sites) out.push(`    ${s.file}:${s.line}:${s.column}  ${s.symbol}`);
  }
  return out.join("\n") + "\n";
}

process.exitCode = await main(process.argv.slice(2));
