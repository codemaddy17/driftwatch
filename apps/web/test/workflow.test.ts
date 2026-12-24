import { describe, expect, it } from "vitest";
import { workflowYaml } from "@/lib/workflow";

describe("the workflow users commit", () => {
  const yaml = workflowYaml();

  it("runs the Driftwatch action with the repo's token secret", () => {
    expect(yaml).toContain("uses: codemaddy17/driftwatch@main");
    expect(yaml).toContain("token: ${{ secrets.DRIFTWATCH_TOKEN }}");
  });

  it("runs daily, on pushes and by hand", () => {
    expect(yaml).toMatch(/schedule:\n\s+- cron: "17 6 \* \* \*"/);
    expect(yaml).toContain("push:");
    expect(yaml).toContain("workflow_dispatch:");
  });

  it("keeps fix pull requests switched off until the user uncomments them", () => {
    expect(yaml).toContain("# fix: true");
    expect(yaml).toContain("# anthropic-api-key: ${{ secrets.ANTHROPIC_API_KEY }}");
    expect(yaml).not.toMatch(/^\s+permissions:/m);
  });
});
