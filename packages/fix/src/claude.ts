import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { FileFix, FileFixRequest, Fixer } from "./fix.ts";

/** The part of the Anthropic client the fixer uses, so tests can stand in for it. */
export interface ParseClient {
  beta: { messages: { parse: Anthropic["beta"]["messages"]["parse"] } };
}

export interface ClaudeFixerOptions {
  /** Defaults to a client that reads ANTHROPIC_API_KEY. */
  client?: ParseClient;
  model?: string;
}

export const DEFAULT_MODEL = "claude-opus-5-5";

const Answer = z.object({
  fixable: z.boolean(),
  /** Why not, when fixable is false. */
  reason: z.string(),
  explanation: z.string(),
  edits: z.array(z.object({ find: z.string(), replace: z.string() })),
});

const SYSTEM = `You update TypeScript and JavaScript code for breaking changes in a provider's API or SDK (Stripe, OpenAI or Twilio).

You get one file and the lines in it that the change breaks. Propose the smallest edits that make those lines correct for the new version while still working with the version the code uses now, so the change can be merged before the upgrade.

Rules:
- Only change what the listed findings need. Don't reformat, rename, or tidy anything else.
- Each edit is an exact find/replace on the file's current text. "find" must be copied exactly from the file, including whitespace, and must occur exactly once; include enough surrounding text to make it unique.
- If a finding can't be fixed in a way that works on both versions, or you aren't sure what the code intends, set fixable to false and explain why in "reason" in one or two sentences for the developer. A wrong fix is worse than none.
- "explanation" is one or two plain sentences for the pull request, saying what changed and why.`;

function prompt(r: FileFixRequest): string {
  const lines = r.findings
    .map((f) => `- line ${f.line}, column ${f.column}: ${f.location}: ${f.detail} (${f.kind}, SDK name ${f.symbol})`)
    .join("\n");
  return `Provider: ${r.provider}
Version now: ${r.fromVersion}
Version to support: ${r.toVersion}

File: ${r.file}
Findings:
${lines}

<file path="${r.file}">
${r.content}
</file>`;
}

/** Asks Claude for find/replace edits to one file. Anything but a clean, structured answer counts as "not fixable". */
export function claudeFixer({ client = new Anthropic(), model = DEFAULT_MODEL }: ClaudeFixerOptions = {}): Fixer {
  return async (request): Promise<FileFix> => {
    const response = await client.beta.messages.parse({
      model,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      thinking: { type: "adaptive" },
      output_config: { effort: "high", format: betaZodOutputFormat(Answer) },
      system: SYSTEM,
      messages: [{ role: "user", content: prompt(request) }],
    });

    if (response.stop_reason === "refusal") return { fixable: false, reason: "The model declined to change this file." };
    const answer = response.parsed_output;
    if (!answer) return { fixable: false, reason: `The model's answer was incomplete (${response.stop_reason}).` };
    if (!answer.fixable) return { fixable: false, reason: answer.reason || "The model couldn't fix this safely." };
    if (answer.edits.length === 0) return { fixable: false, reason: "The model proposed no edits." };
    return { fixable: true, edits: answer.edits, explanation: answer.explanation };
  };
}
