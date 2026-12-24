#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { check } from "@driftwatch/core";
import { openStore, type Store } from "@driftwatch/db";
import { latestStripeTag } from "@driftwatch/providers";
import { runChecks, type RepoReport } from "./run.ts";

const USAGE = `usage: watch add <path>        start watching a repo
       watch remove <path>     stop watching it
       watch list              show watched repos
       watch run [options]     check repos Stripe has changed under

  --force           check even if Stripe hasn't released anything new
  --every <minutes> keep running, checking again after this long

History is kept in ~/.driftwatch (or $DRIFTWATCH_HOME), or in the Postgres server
at $DATABASE_URL if that is set.
Exit status of run: 0 nothing new, 1 new breakage, 2 a check or command failed.
`;

const home = process.env.DRIFTWATCH_HOME || path.join(os.homedir(), ".driftwatch");

/** The database is held only while in use, so `add` works while `run --every` sleeps. */
async function withStore<T>(use: (store: Store) => Promise<T>): Promise<T> {
  const store = await openStore(process.env.DATABASE_URL || home);
  try {
    return await use(store);
  } finally {
    await store.close();
  }
}

async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      force: { type: "boolean", default: false },
      every: { type: "string" },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  const [command, target, ...extra] = positionals;
  if (values.help) {
    process.stdout.write(USAGE);
    return 0;
  }
  const every = values.every === undefined ? undefined : Number(values.every);
  if (every !== undefined && !(every >= 1)) throw new Error("--every takes a number of minutes, 1 or more.");

  if ((command === "add" || command === "remove") && target && extra.length === 0) {
    const full = path.resolve(target);
    if (command === "add" && !fs.statSync(full, { throwIfNoEntry: false })?.isDirectory()) {
      throw new Error(`${target} is not a folder.`);
    }
    // A removed folder can't be resolved any more, so fall back to the plain full path.
    const repo = fs.existsSync(full) ? fs.realpathSync(full) : full;
    return withStore(async (store) => {
      if (command === "add") {
        await store.addRepo(repo);
        console.log(`Watching ${repo}`);
        return 0;
      }
      if (!(await store.removeRepo(repo))) throw new Error(`Not watching ${repo}.`);
      console.log(`Stopped watching ${repo}`);
      return 0;
    });
  }

  if (command === "list" && !target) {
    return withStore(async (store) => {
      const repos = await store.listRepos();
      if (repos.length === 0) console.log("Not watching any repos. Add one with: watch add <path>");
      for (const r of repos) {
        const last = await store.lastOkRun(r.id);
        const state = last ? `${last.findings.length} lines affected at ${last.toTag}` : "not checked yet";
        console.log(`${r.path}  (${state})`);
      }
      return 0;
    });
  }

  if (command === "run" && !target) {
    for (;;) {
      let code: number;
      try {
        code = await pass(values.force);
      } catch (err) {
        if (every === undefined) throw err;
        console.error(`driftwatch: ${(err as Error).message}`); // e.g. offline: try again next time
        code = 2;
      }
      if (every === undefined) return code;
      await sleep(every * 60_000);
    }
  }

  process.stderr.write(USAGE);
  return 2;
}

async function pass(force: boolean): Promise<number> {
  const reports = await withStore((store) =>
    runChecks({ store, force, latestTag: latestStripeTag, check: (repo, { to }) => check(repo, { provider: "stripe", to }) }),
  );
  if (reports.length === 0) console.log("Not watching any repos. Add one with: watch add <path>");
  for (const r of reports) console.log(render(r));
  if (reports.some((r) => r.status === "failed")) return 2;
  return reports.some((r) => r.status === "checked" && r.newFindings.length > 0) ? 1 : 0;
}

function render(r: RepoReport): string {
  if (r.status === "skipped") return `${r.path}: no new Stripe release since ${r.toTag}.`;
  if (r.status === "failed") return `${r.path}: check failed. ${r.error}`;
  const out = [
    `${r.path}: ${r.fromTag} -> ${r.toTag}, ${r.total} affected line${r.total === 1 ? "" : "s"}, ${r.newFindings.length} new.`,
  ];
  for (const f of r.newFindings) out.push(`  ${f.file}:${f.line}:${f.column}  ${f.detail}`);
  return out.join("\n");
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (err) {
  process.stderr.write(`driftwatch: ${(err as Error).message}\n`);
  process.exitCode = 2;
}
