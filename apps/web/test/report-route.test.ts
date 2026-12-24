import { beforeEach, describe, expect, it, vi } from "vitest";

const ingest = vi.fn();
vi.mock("@/lib/session", () => ({ watches: async () => ({ ingest }) }));

const { POST } = await import("@/app/api/report/route");

const post = (body: string, headers: Record<string, string> = { authorization: "Bearer dw_abc" }) =>
  POST(new Request("https://driftwatch.test/api/report", { method: "POST", body, headers }));

describe("POST /api/report", () => {
  beforeEach(() => {
    ingest.mockReset();
    ingest.mockResolvedValue({ ok: true, newFindings: 1, total: 2 });
  });

  it("passes the token and the parsed body to the watch service", async () => {
    const res = await post('{"findings":[]}');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, newFindings: 1, total: 2 });
    expect(ingest).toHaveBeenCalledWith("dw_abc", { findings: [] });
  });

  it("needs a bearer token", async () => {
    expect((await post("{}", {})).status).toBe(401);
    expect((await post("{}", { authorization: "Basic x" })).status).toBe(401);
    expect(ingest).not.toHaveBeenCalled();
  });

  it("refuses a body that isn't JSON", async () => {
    const res = await post("not json");
    expect(res.status).toBe(400);
    expect(ingest).not.toHaveBeenCalled();
  });

  it("refuses a body over 1 MB", async () => {
    const res = await post(`"${"x".repeat(1_000_001)}"`);
    expect(res.status).toBe(413);
    expect(ingest).not.toHaveBeenCalled();
  });

  it("answers with the service's status when it refuses", async () => {
    ingest.mockResolvedValue({ ok: false, status: 429, error: "Too many reports." });
    const res = await post("{}");
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ ok: false, error: "Too many reports." });
  });
});
