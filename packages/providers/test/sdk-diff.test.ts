import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Provider } from "@driftwatch/scanner";
import { afterAll, describe, expect, it } from "vitest";
import { diffSdkVersions } from "../src/sdk/diff.ts";
import { sdkSurface } from "../src/sdk/surface.ts";

const provider: Provider = { id: "fake", packages: ["fakesdk"] };
const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
});

/** Writes a one-file SDK package and returns its root (…/node_modules/fakesdk). */
function sdk(dts: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dw-sdk-"));
  dirs.push(dir);
  const root = path.join(dir, "node_modules", "fakesdk");
  fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(path.join(root, "index.d.ts"), dts);
  return root;
}

const diff = (a: string, b: string) =>
  diffSdkVersions(provider, sdkSurface(sdk(a), provider), sdkSurface(sdk(b), provider)).map(
    (c) => `${c.kind} ${c.affects} ${c.symbols.join(",")}`,
  );

describe("sdk diff", () => {
  it("reports a removed method as a removed operation", () => {
    expect(diff("export declare class Chats { create(): void; list(): void; }", "export declare class Chats { create(): void; }")).toEqual([
      "operation_removed call Chats.list",
    ]);
  });

  it("reports a removed property for both readers and writers", () => {
    expect(diff("export interface Msg { id: string; text: string }", "export interface Msg { id: string }")).toEqual([
      "field_removed field Msg.text",
      "param_removed param Msg.text",
    ]);
  });

  it("ignores additions", () => {
    expect(diff("export interface Msg { id: string }", "export interface Msg { id: string; extra?: number }\nexport declare class X { y(): void }")).toEqual([]);
  });

  it("flags a field that may now be missing or null", () => {
    expect(diff("export interface Msg { id: string; at: number }", "export interface Msg { id?: string; at: number | null }")).toEqual([
      "field_now_optional field Msg.id",
      "field_now_optional field Msg.at",
    ]);
  });

  it("flags a param that's now required on the calls that take it, through extends", () => {
    const before = `export interface Base { model: string; temperature?: number }
export interface CreateParams extends Base { stream?: false }
export declare class Chats { create(body: CreateParams): void; other(x: string): void }`;
    const after = before.replace("temperature?: number", "temperature: number");
    expect(diff(before, after)).toEqual(["param_now_required call Chats.create"]);
  });

  it("flags a nested param that's now required on the property that holds it", () => {
    const before = `export interface Part { type?: string }
export interface CreateParams { parts: Array<Part> }
export declare class Chats { create(body: CreateParams): void }`;
    const after = before.replace("type?: string", "type: string");
    expect(diff(before, after)).toEqual(["param_now_required param CreateParams.parts"]);
  });

  it("separates what breaks readers from what breaks writers when a type changes", () => {
    const a = "export interface Msg { role: 'user' | 'assistant'; content: string; size: number }";
    // role: a value removed breaks both; content: widened breaks readers only; size: a new literal isn't flagged.
    const b = "export interface Msg { role: 'user'; content: string | Array<Part>; size: number | 1 }\ninterface Part {}";
    expect(diff(a, b)).toEqual([
      "field_type_changed field Msg.role",
      "param_type_changed param Msg.role",
      "field_type_changed field Msg.content",
    ]);
  });

  it("treats spellings of the same type as equal", () => {
    expect(
      diff(
        "export interface Msg { a: Array<string>; b: Shared.Meta; c: readonly string[]; d: (string) }\ndeclare namespace Shared { interface Meta {} }",
        "export interface Msg { a: string[]; b: Meta; c: string[]; d: string }\ninterface Meta {}",
      ),
    ).toEqual([]);
  });

  it("keeps string literals intact when comparing", () => {
    expect(diff("export interface E { type: 'response.text.delta' }", "export interface E { type: 'response.audio.delta' }")).toEqual([
      "field_type_changed field E.type",
      "param_type_changed param E.type",
    ]);
  });

  it("reports only removal for a name whose declarations disagree", () => {
    const a = "export interface Msg { id: string }\nexport interface Msg { id: number }";
    const b = "export interface Msg { id: boolean }";
    expect(diff(a, b)).toEqual([]);
  });

  it("describes each change for people", () => {
    const [c] = diffSdkVersions(provider, sdkSurface(sdk("export interface Msg { a: string }"), provider), sdkSurface(sdk("export interface Msg {}"), provider));
    expect(c).toMatchObject({ provider: "fake", location: "Msg.a", detail: "Msg.a is no longer in the SDK" });
  });
});
