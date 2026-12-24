import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fetchSdkPackage, latestSdkVersion } from "../src/sdk/npm.ts";

describe("npm packages", () => {
  let cache: string;
  beforeEach(() => {
    cache = fs.mkdtempSync(path.join(os.tmpdir(), "dw-npm-"));
  });
  afterEach(() => fs.rmSync(cache, { recursive: true, force: true }));

  it("refuses names and versions that aren't plain npm ones", async () => {
    await expect(fetchSdkPackage("../evil", "1.0.0", cache)).rejects.toThrow(/package name/);
    await expect(fetchSdkPackage("openai", "latest; rm -rf", cache)).rejects.toThrow(/version/);
    await expect(latestSdkVersion("a b")).rejects.toThrow(/package name/);
  });

  it("reuses a package it already unpacked, without the network", async () => {
    const root = path.join(cache, "openai@7.0.0", "node_modules", "openai");
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(path.join(root, "package.json"), '{"name":"openai","version":"7.0.0"}');
    expect(await fetchSdkPackage("openai", "7.0.0", cache, async () => {
      throw new Error("no network in this test");
    })).toBe(root);
  });

  it("unpacks a downloaded tarball under node_modules/<name>", async () => {
    // A real npm tarball holds everything under package/.
    const src = fs.mkdtempSync(path.join(os.tmpdir(), "dw-tgz-"));
    fs.mkdirSync(path.join(src, "package"));
    fs.writeFileSync(path.join(src, "package", "package.json"), '{"name":"twilio","version":"6.0.0"}');
    fs.writeFileSync(path.join(src, "package", "index.d.ts"), "export declare const x: 1;");
    const tgz = path.join(src, "pkg.tgz");
    const { execFileSync } = await import("node:child_process");
    execFileSync("tar", ["-czf", tgz, "-C", src, "package"]);
    const bytes = fs.readFileSync(tgz);

    const urls: string[] = [];
    const fakeFetch = async (url: string) => {
      urls.push(url);
      if (url.endsWith("/twilio/6.0.0")) return Response.json({ dist: { tarball: "https://registry.npmjs.org/twilio/-/twilio-6.0.0.tgz" } });
      return new Response(bytes);
    };
    const root = await fetchSdkPackage("twilio", "6.0.0", cache, fakeFetch);
    expect(root).toBe(path.join(cache, "twilio@6.0.0", "node_modules", "twilio"));
    expect(fs.readFileSync(path.join(root, "index.d.ts"), "utf8")).toContain("export declare");
    expect(urls[0]).toBe("https://registry.npmjs.org/twilio/6.0.0");
    fs.rmSync(src, { recursive: true, force: true });
  });
});
