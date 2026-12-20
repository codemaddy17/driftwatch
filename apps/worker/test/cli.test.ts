import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));

describe("driftwatch watch CLI", () => {
  let tmp: string;
  let repo: string;
  const run = (...args: string[]) =>
    spawnSync(process.execPath, [cli, ...args], {
      encoding: "utf8",
      cwd: tmp,
      env: { ...process.env, DATABASE_URL: "", DRIFTWATCH_HOME: path.join(tmp, "home") },
    });

  beforeEach(() => {
    tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "dw-cli-")));
    repo = path.join(tmp, "shop");
    fs.mkdirSync(repo);
  });
  afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

  it("adds, lists and removes a repo by its full path", { timeout: 60_000 }, () => {
    expect(run("add", "shop").stdout).toContain(`Watching ${repo}`);
    expect(run("list").stdout).toContain(repo);
    expect(run("remove", "shop").stdout).toContain(`Stopped watching ${repo}`);
    expect(run("list").stdout).toContain("Not watching any repos");
  });

  it("refuses a folder that doesn't exist", { timeout: 30_000 }, () => {
    const r = run("add", "nope");
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("nope");
  });

  it("says so when there is nothing to check, without going online", { timeout: 30_000 }, () => {
    const r = run("run");
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("Not watching any repos");
  });

  it("explains itself on a bad command or interval", { timeout: 30_000 }, () => {
    expect(run("frobnicate")).toMatchObject({ status: 2 });
    const r = run("run", "--every", "soon");
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("--every");
  });
});
