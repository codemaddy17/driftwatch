#!/usr/bin/env node
import { scan } from "./scan.ts";

const args = process.argv.slice(2);
const root = args.find((a) => !a.startsWith("--"));

if (!root || args.includes("--help")) {
  process.stderr.write("usage: driftwatch-scan <path> [--compact]\n\nPrints the SDK usage sites found under <path> as JSON.\n");
  process.exit(root ? 0 : 2);
}

const result = scan(root);
process.stdout.write(JSON.stringify(result, null, args.includes("--compact") ? undefined : 2) + "\n");
