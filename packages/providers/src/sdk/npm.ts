import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const REGISTRY = "https://registry.npmjs.org";
const NAME = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;
const VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

type Fetch = (url: string) => Promise<Response>;

function checkName(name: string) {
  if (!NAME.test(name)) throw new Error(`not an npm package name: ${name}`);
}

async function json(url: string, get: Fetch): Promise<unknown> {
  const res = await get(url);
  if (!res.ok) throw new Error(`GET ${url}: ${res.status}`);
  return res.json();
}

/** The version npm installs today for `name`. */
export async function latestSdkVersion(name: string, get: Fetch = fetch): Promise<string> {
  checkName(name);
  const tags = (await json(`${REGISTRY}/-/package/${name}/dist-tags`, get)) as { latest?: unknown };
  if (typeof tags.latest !== "string" || !VERSION.test(tags.latest)) throw new Error(`npm has no latest version of ${name}`);
  return tags.latest;
}

/**
 * Downloads and unpacks one published version of a package, returning its root
 * (`<cache>/<name>@<version>/node_modules/<name>`, the layout the scanner expects). Published
 * versions never change, so an unpacked copy is reused forever.
 */
export async function fetchSdkPackage(
  name: string,
  version: string,
  cacheDir = path.join(os.tmpdir(), "driftwatch-sdks"),
  get: Fetch = fetch,
): Promise<string> {
  checkName(name);
  if (!VERSION.test(version)) throw new Error(`not an npm version: ${version}`);
  const home = path.join(cacheDir, `${name.replace("/", "+")}@${version}`);
  const root = path.join(home, "node_modules", name);
  if (fs.existsSync(path.join(root, "package.json"))) return root;

  const meta = (await json(`${REGISTRY}/${name}/${version}`, get)) as { dist?: { tarball?: unknown } };
  const tarball = meta.dist?.tarball;
  if (typeof tarball !== "string" || !tarball.startsWith(`${REGISTRY}/`)) {
    throw new Error(`npm gave no tarball for ${name}@${version}`);
  }
  const res = await get(tarball);
  if (!res.ok) throw new Error(`GET ${tarball}: ${res.status}`);

  // Unpack beside the final place, then move it in, so a half-done download is never reused.
  fs.mkdirSync(cacheDir, { recursive: true });
  const work = fs.mkdtempSync(path.join(cacheDir, ".unpack-"));
  try {
    const file = path.join(work, "pkg.tgz");
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    const out = path.join(work, "node_modules", name);
    fs.mkdirSync(out, { recursive: true });
    execFileSync("tar", ["-xzf", file, "-C", out, "--strip-components=1"]);
    fs.rmSync(file);
    fs.mkdirSync(path.dirname(home), { recursive: true });
    fs.rmSync(home, { recursive: true, force: true });
    fs.renameSync(work, home);
  } catch (err) {
    fs.rmSync(work, { recursive: true, force: true });
    throw err;
  }
  return root;
}
