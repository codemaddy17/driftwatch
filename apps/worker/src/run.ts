import type { CheckResult } from "@driftwatch/core";
import type { OkRun, Store, StoredFinding } from "@driftwatch/db";

export interface RunOptions {
  store: Store;
  latestTag: () => Promise<string>;
  check: (path: string, options: { to: string }) => Promise<CheckResult>;
  /** Check every repo, even those already checked against the latest tag. */
  force?: boolean;
}

export type RepoReport =
  | { path: string; status: "checked"; fromTag: string; toTag: string; newFindings: StoredFinding[]; total: number }
  | { path: string; status: "skipped"; toTag: string }
  | { path: string; status: "failed"; error: string };

/** Checks every watched repo that hasn't been checked against Stripe's latest version. */
export async function runChecks({ store, latestTag, check, force = false }: RunOptions): Promise<RepoReport[]> {
  const repos = await store.listRepos();
  if (repos.length === 0) return [];
  const to = await latestTag();
  const reports: RepoReport[] = [];

  // One at a time: a scan is CPU-bound and holds a whole TypeScript program in memory.
  for (const repo of repos) {
    const last = await store.lastOkRun(repo.id);
    if (!force && last?.toTag === to) {
      reports.push({ path: repo.path, status: "skipped", toTag: to });
      continue;
    }
    try {
      const run = toRun(await check(repo.path, { to }));
      await store.saveRun(repo.id, run);
      reports.push({
        path: repo.path,
        status: "checked",
        fromTag: run.fromTag,
        toTag: run.toTag,
        newFindings: unseen(run.findings, last?.findings ?? []),
        total: run.findings.length,
      });
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      await store.saveRun(repo.id, { status: "error", error });
      reports.push({ path: repo.path, status: "failed", error });
    }
  }
  return reports;
}

function toRun(r: CheckResult): OkRun {
  return {
    status: "ok",
    fromTag: r.from.tag,
    toTag: r.to.tag,
    upstreamChanges: r.upstreamChanges,
    sites: r.sitesScanned,
    unresolved: r.unresolvedImports.length,
    findings: r.findings.flatMap(({ change, sites }) =>
      sites.map((s) => ({
        kind: change.kind,
        symbol: change.symbols[0]!,
        detail: change.detail,
        file: s.file,
        line: s.line,
        column: s.column,
      })),
    ),
  };
}

/** Lines move as code is edited, so a finding is the same one if its change and file match. */
function unseen(now: StoredFinding[], before: StoredFinding[]): StoredFinding[] {
  const key = (f: StoredFinding) => `${f.kind}\0${f.symbol}\0${f.file}`;
  const had = new Set(before.map(key));
  return now.filter((f) => !had.has(key(f)));
}
