/**
 * Prints the breaking changes between two stripe/openapi release tags.
 *
 *   pnpm --filter @driftwatch/providers stripe-diff v2602 v2608 [--json]
 */
import { diffStripeSpecs, fetchStripeSpec } from "../src/index.ts";

const [from, to] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
if (!from || !to) {
  process.stderr.write("usage: stripe-diff <from-tag> <to-tag> [--json]\n");
  process.exit(2);
}

const diff = diffStripeSpecs(await fetchStripeSpec(from), await fetchStripeSpec(to));
if (process.argv.includes("--json")) {
  process.stdout.write(JSON.stringify(diff, null, 2) + "\n");
} else {
  console.log(`${from} (${diff.from}) -> ${to} (${diff.to}): ${diff.changes.length} breaking changes\n`);
  for (const c of diff.changes) console.log(`${c.kind.padEnd(20)} ${c.symbols[0]}\n${"".padEnd(21)}${c.detail}`);
}
