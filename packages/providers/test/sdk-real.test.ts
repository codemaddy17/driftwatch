import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { openai } from "@driftwatch/scanner";
import { describe, expect, it } from "vitest";
import { sdkSurface } from "../src/sdk/surface.ts";

// The real path (pnpm symlinks node_modules), which keeps node_modules/openai in it.
const root = fs.realpathSync(fileURLToPath(new URL("../node_modules/openai", import.meta.url)));

describe("sdk surface: the real openai package", () => {
  const surface = sdkSurface(root, openai);

  it("has the calls and fields apps use", () => {
    expect(surface.members.get("Completions.create")?.[0]?.member).toBe("method");
    expect(surface.members.get("ChatCompletion.choices")?.[0]?.member).toBe("property");
  });

  it("leaves out code the SDK bundles for its own use", () => {
    expect([...surface.members.keys()].filter((k) => k.startsWith("JsonSchema7"))).toEqual([]);
  });
});
