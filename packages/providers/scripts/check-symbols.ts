/**
 * Checks that the symbols flattenStripeSpec derives from a spec are the ones stripe-node
 * declares, by comparing against the installed SDK's own type declarations.
 *
 * The SDK is generated from one spec tag (its OPENAPI_VERSION file), so for that tag every
 * derived symbol should exist. Misses mean change records that can never match code.
 *
 *   pnpm --filter @driftwatch/providers check-symbols [--show 20]
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import ts from "typescript";
import { describeDeclaration } from "@driftwatch/scanner";
import { fetchStripeSpec } from "../src/stripe/fetch.ts";
import { flattenStripeSpec } from "../src/stripe/flatten.ts";

const show = Number(process.argv[process.argv.indexOf("--show") + 1]) || 10;

const require = createRequire(import.meta.url);
const pkgDir = path.dirname(require.resolve("stripe"));
const stripeRoot = pkgDir.slice(0, pkgDir.lastIndexOf(`${path.sep}stripe${path.sep}`) + "/stripe".length);
const tag = fs.readFileSync(path.join(stripeRoot, "OPENAPI_VERSION"), "utf8").trim();
const sdkVersion = JSON.parse(fs.readFileSync(path.join(stripeRoot, "package.json"), "utf8")).version;

// Every property and method the SDK declares, named the way the scanner names them.
const entry = path.join(stripeRoot, "cjs", "stripe.cjs.node.d.ts");
const program = ts.createProgram([entry], { noEmit: true, skipLibCheck: true, types: [] });
program.getTypeChecker(); // binds every file, which sets the parent pointers naming relies on
const properties = new Set<string>();
const methods = new Set<string>();
for (const sf of program.getSourceFiles()) {
  if (!sf.fileName.includes(`${path.sep}stripe${path.sep}cjs${path.sep}`)) continue;
  const visit = (node: ts.Node) => {
    if (ts.isPropertySignature(node) || ts.isMethodDeclaration(node) || ts.isMethodSignature(node)) {
      const d = describeDeclaration(node);
      if (d) (d.member === "method" ? methods : properties).add(d.symbol);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
}

const flat = flattenStripeSpec(await fetchStripeSpec(tag));

/** A derived entry counts as found when its primary symbol or any alias is declared. */
const report = (label: string, derived: Map<string, { aliases?: string[] } | object>, declared: Set<string>) => {
  const all = [...derived];
  const aliasesOf = (info: object) => ("aliases" in info && Array.isArray(info.aliases) ? (info.aliases as string[]) : []);
  const missing = all.filter(([s, info]) => !declared.has(s) && !aliasesOf(info).some((a) => declared.has(a))).map(([s]) => s);
  const pct = ((100 * (all.length - missing.length)) / all.length).toFixed(1);
  console.log(`${label.padEnd(11)} ${all.length - missing.length}/${all.length} found in SDK (${pct}%)`);
  for (const s of missing.slice(0, show)) console.log(`  missing: ${s}`);
  return missing.length / all.length;
};

console.log(`spec ${tag} vs stripe@${sdkVersion}: ${properties.size} SDK properties, ${methods.size} SDK methods\n`);
report("fields", flat.fields, properties);
report("params", flat.params, properties);
report("operations", flat.operations, methods);
