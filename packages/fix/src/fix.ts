import fs from "node:fs";
import path from "node:path";
import { providerName, type CheckResult } from "@driftwatch/core";
import { applyEdits, type Edit } from "./edits.ts";

/** One affected line, as the fixer sees it. */
export interface LineFinding {
  kind: string;
  symbol: string;
  location: string;
  detail: string;
  line: number;
  column: number;
}

export interface FileFixRequest {
  /** The provider, for people: Stripe, OpenAI, Twilio. */
  provider: string;
  /** Relative to the repo root, forward slashes. */
  file: string;
  content: string;
  findings: LineFinding[];
  fromVersion: string;
  toVersion: string;
}

export type FileFix = { fixable: true; edits: Edit[]; explanation: string } | { fixable: false; reason: string };
export type Fixer = (request: FileFixRequest) => Promise<FileFix>;
export type TestRun = { ok: boolean; output: string };

export interface FixOptions {
  root: string;
  /** The check that found the breakage. */
  result: CheckResult;
  fixer: Fixer;
  /** Runs the same check again on the edited files. */
  recheck: () => Promise<CheckResult>;
  runTests?: () => Promise<TestRun>;
  /** Shown in the pull request; set together with runTests. */
  testCommand?: string;
}

export interface FixOutcome {
  /** fixed: edited and verified. nothing: no file could be fixed. failed: verification failed, files restored. */
  status: "fixed" | "nothing" | "failed";
  fixed: { file: string; explanation: string; findings: LineFinding[] }[];
  skipped: { file: string; reason: string }[];
  /** Findings in fixed files that the new check no longer reports. */
  resolved: number;
  failure?: string;
  title: string;
  body: string;
}

/** Files this big aren't sent to the model. */
export const MAX_FILE_BYTES = 200_000;

const key = (kind: string, symbol: string, file: string) => `${kind}\0${symbol}\0${file}`;

function keys(r: CheckResult): Set<string> {
  return new Set(r.findings.flatMap((f) => f.sites.map((s) => key(f.change.kind, f.change.symbols[0]!, s.file))));
}

/** The findings grouped by file, in the order the scan found them. */
function byFile(r: CheckResult): Map<string, LineFinding[]> {
  const files = new Map<string, LineFinding[]>();
  for (const { change, sites } of r.findings) {
    for (const s of sites) {
      const list = files.get(s.file) ?? [];
      list.push({ kind: change.kind, symbol: change.symbols[0]!, location: change.location, detail: change.detail, line: s.line, column: s.column });
      files.set(s.file, list);
    }
  }
  return files;
}

/** The absolute path of a scan-relative file, or undefined if it isn't inside the repo. */
function inside(root: string, file: string): string | undefined {
  const abs = path.resolve(root, file);
  const rel = path.relative(root, abs);
  return rel && !rel.startsWith("..") && !path.isAbsolute(rel) ? abs : undefined;
}

/**
 * Edits each affected file as the fixer proposes, then verifies: no breakage the first check didn't
 * have, and passing tests. On a failed verification every file is restored.
 */
export async function fixRepo({ root, result, fixer, recheck, runTests, testCommand }: FixOptions): Promise<FixOutcome> {
  const fixed: FixOutcome["fixed"] = [];
  const skipped: FixOutcome["skipped"] = [];
  const originals = new Map<string, string>();
  const restore = () => {
    for (const [abs, content] of originals) fs.writeFileSync(abs, content);
  };

  for (const [file, findings] of byFile(result)) {
    const abs = inside(root, file);
    if (!abs || !fs.existsSync(abs)) {
      skipped.push({ file, reason: "Not a file inside this repo." });
      continue;
    }
    if (fs.statSync(abs).size > MAX_FILE_BYTES) {
      skipped.push({ file, reason: `Larger than ${MAX_FILE_BYTES / 1000} KB, so it wasn't sent for fixing.` });
      continue;
    }
    const content = fs.readFileSync(abs, "utf8");
    let fix: FileFix;
    try {
      fix = await fixer({
        provider: providerName(result.provider),
        file,
        content,
        findings,
        fromVersion: result.from.version,
        toVersion: result.to.version,
      });
    } catch (err) {
      skipped.push({ file, reason: `Couldn't get a fix: ${err instanceof Error ? err.message : String(err)}` });
      continue;
    }
    if (!fix.fixable) {
      skipped.push({ file, reason: fix.reason });
      continue;
    }
    const edited = applyEdits(content, fix.edits);
    if (!edited.ok) {
      skipped.push({ file, reason: `The proposed edits didn't apply (${edited.error}).` });
      continue;
    }
    originals.set(abs, content);
    fs.writeFileSync(abs, edited.content);
    fixed.push({ file, explanation: fix.explanation, findings });
  }

  const title = `Prepare for ${providerName(result.provider)} ${result.to.version} (Driftwatch)`;
  const base = { fixed, skipped, title };
  if (fixed.length === 0) return { ...base, status: "nothing", resolved: 0, body: "" };

  const fail = (failure: string): FixOutcome => {
    restore();
    return { ...base, status: "failed", resolved: 0, failure, body: "" };
  };

  let after: CheckResult;
  try {
    after = await recheck();
  } catch (err) {
    return fail(`The check couldn't run on the edited code: ${err instanceof Error ? err.message : String(err)}`);
  }
  const before = keys(result);
  const now = keys(after);
  const introduced = [...now].filter((k) => !before.has(k));
  if (introduced.length > 0) return fail(`The edits brought new breakage (${introduced.length} finding(s)).`);

  let tests: TestRun | undefined;
  if (runTests) {
    tests = await runTests();
    if (!tests.ok) return fail(`\`${testCommand ?? "the tests"}\` failed after the edits.\n\n${tests.output.slice(-2000)}`);
  }

  const fixedKeys = fixed.flatMap((f) => f.findings.map((l) => key(l.kind, l.symbol, f.file)));
  const resolved = new Set(fixedKeys.filter((k) => !now.has(k))).size;
  const gone = (file: string, l: LineFinding) => !now.has(key(l.kind, l.symbol, file));
  return { ...base, status: "fixed", resolved, body: prBody(result, fixed, skipped, gone, resolved, testCommand, tests) };
}

function prBody(
  r: CheckResult,
  fixed: FixOutcome["fixed"],
  skipped: FixOutcome["skipped"],
  gone: (file: string, l: LineFinding) => boolean,
  resolved: number,
  testCommand: string | undefined,
  tests: TestRun | undefined,
): string {
  const out: string[] = [
    `Driftwatch found code that breaks when this repo moves from ${providerName(r.provider)} **${r.from.version}** to **${r.to.version}**. These edits are meant to work on both versions, so this can merge before the upgrade.`,
    "",
    "## What changed",
  ];
  for (const f of fixed) {
    out.push("", `**${f.file}**: ${f.explanation}`);
    for (const l of f.findings) {
      const state = gone(f.file, l) ? "Gone" : "Still reported, review";
      out.push(`- ${state}: \`${f.file}:${l.line}\` ${l.detail}`);
    }
  }
  out.push("", "## How it was checked", "");
  out.push("- Every edit applied to exactly the text it was written for.");
  out.push(
    `- A fresh \`driftwatch check\` found no new breakage, and ${resolved} finding${resolved === 1 ? " is" : "s are"} gone. A line that is still reported may be fixed but still use the same Stripe name, or may not be fixed: check each one.`,
  );
  out.push(
    tests
      ? `- \`${testCommand}\` passed.`
      : "- No test command was set, so the repo's tests did not run. Set `test-command` in the workflow to have them run before a pull request opens.",
  );
  if (skipped.length > 0) {
    out.push("", "## Needs a person", "");
    for (const s of skipped) out.push(`- \`${s.file}\`: ${s.reason}`);
  }
  out.push("", "---", "Opened by the Driftwatch GitHub Action. It never pushes to your default branch: review, then merge or close.");
  return out.join("\n") + "\n";
}
