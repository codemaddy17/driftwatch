import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { StripeSpec } from "./spec.ts";

const TAG = /^v\d+$/;

/**
 * Loads Stripe's SDK-flavoured OpenAPI spec for a release tag of github.com/stripe/openapi
 * (`v2602`; stripe-node records the tag it was generated from in its OPENAPI_VERSION file).
 * Tags are immutable, so downloads are cached on disk forever.
 */
export async function fetchStripeSpec(
  tag: string,
  cacheDir = path.join(os.tmpdir(), "driftwatch-specs", "stripe"),
): Promise<StripeSpec> {
  if (!TAG.test(tag)) throw new Error(`not a stripe/openapi release tag: ${tag}`);
  const file = path.join(cacheDir, `${tag}.json`);
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as StripeSpec;
  } catch {
    // not cached yet
  }
  const url = `https://raw.githubusercontent.com/stripe/openapi/${tag}/openapi/spec3.sdk.json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`GET ${url}: ${res.status}`);
  const text = await res.text();
  const spec = JSON.parse(text) as StripeSpec;
  await fs.mkdir(cacheDir, { recursive: true });
  await fs.writeFile(`${file}.tmp`, text);
  await fs.rename(`${file}.tmp`, file);
  return spec;
}
