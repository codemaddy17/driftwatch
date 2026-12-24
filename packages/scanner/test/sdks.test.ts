import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { scan } from "../src/index.ts";

const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
const brief = (name: string) => scan(fixture(name)).sites.map((s) => `${s.line} ${s.provider} ${s.kind} ${s.symbol}`);

describe("scan: openai", () => {
  it("finds calls, params and fields on the OpenAI SDK", () => {
    const sites = brief("openai-basic");
    expect(sites).toContain("6 openai call Completions.create");
    expect(sites).toContain("7 openai param ChatCompletionCreateParamsBase.model");
    expect(sites).toContain("8 openai param ChatCompletionUserMessageParam.content");
    expect(sites).toContain("10 openai field ChatCompletion.choices");
    expect(sites).toContain("10 openai field ChatCompletionMessage.content");
  });

  it("records the resource path a call goes through, so a moved resource is caught", () => {
    const sites = brief("openai-basic");
    expect(sites).toContain("6 openai field OpenAI.chat");
    expect(sites).toContain("6 openai field Chat.completions");
    expect(sites.filter((s) => / [A-Za-z]+\._/.test(s))).toEqual([]);
  });

  it("reports the installed OpenAI version", () => {
    expect(scan(fixture("openai-basic")).sdkVersions).toEqual({ openai: "6.49.0" });
  });
});

describe("scan: twilio", () => {
  const sites = brief("twilio-basic");

  it("qualifies Twilio types by product and version, which reuse names across products", () => {
    expect(sites).toContain("6 twilio call api.v2010.MessageListInstance.create");
    expect(sites).toContain("6 twilio param api.v2010.MessageListInstanceCreateOptions.body");
  });

  it("reads fields declared on Twilio's instance classes", () => {
    expect(sites).toContain("7 twilio field api.v2010.MessageInstance.sid");
  });

  it("leaves out Twilio's internal members", () => {
    expect(sites.filter((s) => /\._|\._version|_solution/.test(s))).toEqual([]);
  });
});
