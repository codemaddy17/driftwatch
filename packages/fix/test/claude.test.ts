import { describe, expect, it } from "vitest";
import { claudeFixer, type ParseClient } from "../src/claude.ts";
import type { FileFixRequest } from "../src/fix.ts";

const request: FileFixRequest = {
  provider: "Stripe",
  file: "src/pay.ts",
  content: 'stripe.paymentIntents.create({ amount, payment_method_types: ["card"] });\n',
  findings: [
    {
      kind: "param_removed",
      symbol: "PaymentIntentCreateParams.payment_method_types",
      location: "POST /v1/payment_intents: payment_method_types",
      detail: "payment_method_types is no longer accepted",
      line: 1,
      column: 40,
    },
  ],
  fromVersion: "2025-03-31.basil",
  toVersion: "2026-12-16.endive",
};

function stub(reply: Record<string, unknown>) {
  const calls: Record<string, unknown>[] = [];
  const client: ParseClient = {
    beta: {
      messages: {
        parse: (async (params: Record<string, unknown>) => {
          calls.push(params);
          return reply;
        }) as unknown as ParseClient["beta"]["messages"]["parse"],
      },
    },
  };
  return { client, calls };
}

const good = {
  stop_reason: "end_turn",
  parsed_output: {
    fixable: true,
    reason: "",
    explanation: "Removed payment_method_types.",
    edits: [{ find: ', payment_method_types: ["card"]', replace: "" }],
  },
};

describe("claudeFixer", () => {
  it("asks Opus 5.5 for structured edits, with refusal fallbacks", async () => {
    const { client, calls } = stub(good);
    const fix = await claudeFixer({ client })(request);
    expect(fix).toEqual({ fixable: true, edits: good.parsed_output.edits, explanation: "Removed payment_method_types." });

    const params = calls[0]!;
    expect(params).toMatchObject({
      model: "claude-opus-5-5",
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      thinking: { type: "adaptive" },
      output_config: { effort: "high" },
    });
    expect((params.output_config as { format: unknown }).format).toBeDefined();
    const prompt = JSON.stringify(params.messages);
    expect(prompt).toContain("src/pay.ts");
    expect(prompt).toContain("payment_method_types is no longer accepted");
    expect(prompt).toContain("2026-12-16.endive");
    expect(prompt).toContain("Stripe");
    expect(prompt).toContain("line 1");
  });

  it("uses the model it's given", async () => {
    const { client, calls } = stub(good);
    await claudeFixer({ client, model: "claude-sonnet-5-5" })(request);
    expect(calls[0]).toMatchObject({ model: "claude-sonnet-5-5" });
  });

  it("passes on the model's own judgment that a file can't be fixed safely", async () => {
    const { client } = stub({ stop_reason: "end_turn", parsed_output: { fixable: false, reason: "Needs the new SDK.", explanation: "", edits: [] } });
    expect(await claudeFixer({ client })(request)).toEqual({ fixable: false, reason: "Needs the new SDK." });
  });

  it("treats a refusal as not fixable", async () => {
    const { client } = stub({ stop_reason: "refusal", parsed_output: null });
    expect(await claudeFixer({ client })(request)).toMatchObject({ fixable: false });
  });

  it("treats a reply that didn't parse as not fixable", async () => {
    const { client } = stub({ stop_reason: "max_tokens", parsed_output: null });
    expect(await claudeFixer({ client })(request)).toMatchObject({ fixable: false });
  });

  it("treats 'fixable' with no edits as not fixable", async () => {
    const { client } = stub({ stop_reason: "end_turn", parsed_output: { ...good.parsed_output, edits: [] } });
    expect(await claudeFixer({ client })(request)).toMatchObject({ fixable: false });
  });
});
