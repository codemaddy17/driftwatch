#!/usr/bin/env node
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { check, type CheckResult } from "@driftwatch/core";
import { claudeFixer } from "./claude.ts";
import { fixRepo, type Fixer, type TestRun } from "./fix.ts";

const USAGE = `usage: driftwatch-fix <path> --result <check.json> --out <dir> [--test "<command>"] [--model <id>]

Fixes the lines a \`driftwatch check --json\` result found, verifies the fix, and writes
title.txt, body.md and outcome.json to <dir> for a pull request.

Exit status: 0 fixed and verified, 1 nothing could be fixed, 3 verification failed
(files restored), 2 usage or setup error.
`;

const TEST_TIMEOUT_MS = 15 * 60_000;

export interface Deps {
  fixer?: Fixer;
  check?: (root: string, options: { from?: string; to?: string }) => Promise<CheckResult>;
}

/** Runs a shell command in `cwd`, keeping the end of its output. */
function shell(command: string, cwd: string): Promise<TestRun> {
  return new Promise((resolve) => {
    const child = spawn("bash", ["-c", command], { cwd, stdio: ["ignore", "pipe", "pipe"], timeout: TEST_TIMEOUT_MS });
    let output = "";
    const keep = (chunk: Buffer) => {
      output = (output + chunk.toString()).slice(-20_000);
    };
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    child.on("error", (err) => resolve({ ok: false, output: err.message }));
    child.on("close", (code) => resolve({ ok: code === 0, output }));
  });
}

export async function main(argv: string[], deps: Deps = {}): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        result: { type: "string" },
        out: { type: "string" },
        test: { type: "string" },
        model: { type: "string" },
      },
    });
  } catch (err) {
    process.stderr.write(`${(err as Error).message}\n\n${USAGE}`);
    return 2;
  }
  const { values, positionals } = parsed;
  if (positionals.length !== 1 || !values.result || !values.out) {
    process.stderr.write(USAGE);
    return 2;
  }
  const root = path.resolve(positionals[0]!);

  let result: CheckResult;
  try {
    result = JSON.parse(fs.readFileSync(values.result, "utf8")) as CheckResult;
  } catch (err) {
    process.stderr.write(`driftwatch-fix: couldn't read ${values.result}: ${(err as Error).message}\n`);
    return 2;
  }

  const recheck = deps.check ?? check;
  const testCommand = values.test?.trim() || undefined;
  const outcome = await fixRepo({
    root,
    result,
    fixer: deps.fixer ?? claudeFixer({ model: values.model }),
    recheck: () => recheck(root, { from: result.from.tag, to: result.to.tag }),
    runTests: testCommand ? () => shell(testCommand, root) : undefined,
    testCommand,
  });

  fs.mkdirSync(values.out, { recursive: true });
  fs.writeFileSync(path.join(values.out, "title.txt"), outcome.title);
  fs.writeFileSync(path.join(values.out, "body.md"), outcome.body);
  fs.writeFileSync(path.join(values.out, "outcome.json"), JSON.stringify(outcome, null, 2));

  for (const f of outcome.fixed) process.stdout.write(`fixed   ${f.file}: ${f.explanation}\n`);
  for (const s of outcome.skipped) process.stdout.write(`skipped ${s.file}: ${s.reason}\n`);
  if (outcome.status === "failed") {
    process.stderr.write(`driftwatch-fix: verification failed, files restored. ${outcome.failure}\n`);
    return 3;
  }
  if (outcome.status === "nothing") {
    process.stdout.write("Nothing could be fixed automatically.\n");
    return 1;
  }
  process.stdout.write(`Verified: ${outcome.fixed.length} file(s) fixed, ${outcome.resolved} finding(s) gone.\n`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`driftwatch-fix: ${(err as Error).message}\n`);
    process.exitCode = 2;
  }
}
