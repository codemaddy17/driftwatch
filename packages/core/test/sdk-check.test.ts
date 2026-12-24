import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { check, providersUsed } from "../src/index.ts";

/** A fake published SDK: package.json plus one declaration file, under …/node_modules/<name>. */
function writePackage(dir: string, name: string, version: string, dts: string): string {
  const root = path.join(dir, "node_modules", name);
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ name, version, types: "index.d.ts" }));
  fs.writeFileSync(path.join(root, "index.d.ts"), dts);
  return root;
}

const V1 = "export interface Reply { id: string; legacy: string }\nexport declare function send(): Reply;\n";
const V2 = "export interface Reply { id: string }\nexport declare function send(): Reply;\n";

describe("check: SDKs compared by their types", () => {
  let dir: string;
  let app: string;
  let both: string;
  const published: Record<string, string> = {};
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "dw-sdkcheck-"));
    app = path.join(dir, "app");
    writePackage(app, "openai", "1.0.0", V1);
    fs.mkdirSync(path.join(app, "src"));
    fs.writeFileSync(path.join(app, "src/ai.ts"), 'import { send } from "openai";\nexport const old = () => send().legacy;\n');
    published["openai@2.0.0"] = writePackage(path.join(dir, "v2"), "openai", "2.0.0", V2);

    both = path.join(dir, "both");
    writePackage(both, "openai", "1.0.0", V1);
    writePackage(both, "twilio", "1.0.0", V1);
    fs.mkdirSync(path.join(both, "src"));
    fs.writeFileSync(
      path.join(both, "src/x.ts"),
      'import { send } from "openai";\nimport { send as sms } from "twilio";\nexport const a = () => [send().id, sms().id];\n',
    );
  });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  const loadSdk = async (name: string, version: string) => {
    const root = published[`${name}@${version}`];
    if (!root) throw new Error(`not published in this test: ${name}@${version}`);
    return root;
  };
  const latestSdk = async () => "2.0.0";

  it("compares the installed SDK with the latest and reports the lines that break", async () => {
    const result = await check(app, { loadSdk, latestSdk });
    expect(result.provider).toBe("openai");
    expect(result.from).toEqual({ tag: "1.0.0", version: "1.0.0" });
    expect(result.to).toEqual({ tag: "2.0.0", version: "2.0.0" });
    expect(result.sdkVersion).toBe("1.0.0");
    expect(result.upstreamChanges).toBe(1); // Reply.legacy
    expect(result.findings.map((f) => `${f.change.kind} ${f.sites.map((s) => `${s.file}:${s.line}`).join(" ")}`)).toEqual([
      "field_removed src/ai.ts:2",
    ]);
  });

  it("compares against the version it's given", async () => {
    await expect(check(app, { to: "3.0.0", loadSdk, latestSdk })).rejects.toThrow(/openai@3.0.0/);
  });

  it("finds nothing to compare when the latest is what's installed", async () => {
    const result = await check(app, { loadSdk, latestSdk: async () => "1.0.0" });
    expect(result.upstreamChanges).toBe(0);
    expect(result.findings).toEqual([]);
  });

  it("asks which provider to check when the repo uses several", async () => {
    expect(providersUsed(both)).toEqual(["openai", "twilio"]);
    await expect(check(both, { loadSdk, latestSdk })).rejects.toThrow(/openai, twilio/);
  });

  it("checks the provider it's told to", async () => {
    published["twilio@2.0.0"] = writePackage(path.join(dir, "t2"), "twilio", "2.0.0", V2);
    const result = await check(both, { provider: "twilio", loadSdk, latestSdk });
    expect(result.provider).toBe("twilio");
    expect(result.findings).toEqual([]);
  });

  it("says so when the repo doesn't use the provider asked for", async () => {
    await expect(check(app, { provider: "twilio", loadSdk, latestSdk })).rejects.toThrow(/No Twilio SDK usage/);
  });
});
