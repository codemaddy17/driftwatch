import { beforeEach, describe, expect, it, vi } from "vitest";

const service = {
  rotateToken: vi.fn(),
  connectRepoSlack: vi.fn(),
  disconnectRepoSlack: vi.fn(),
  setEmailAlerts: vi.fn(),
};
let user: { id: number; email: string } | undefined;
const revalidated: string[] = [];

vi.mock("@/lib/session", () => ({
  currentUser: async () => user,
  watches: async () => service,
  auth: async () => ({}),
  clearSession: async () => {},
  sessionToken: async () => undefined,
  setSession: async () => {},
  visitorIp: async () => "203.0.113.1",
}));
vi.mock("next/cache", () => ({ revalidatePath: (p: string) => void revalidated.push(p) }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
}));

const actions = await import("@/app/actions");

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

describe("account actions", () => {
  beforeEach(() => {
    user = { id: 7, email: "ada@example.com" };
    revalidated.length = 0;
    for (const fn of Object.values(service)) fn.mockReset();
  });

  it("gives a repo a new token and shows it once", async () => {
    service.rotateToken.mockResolvedValue({ ok: true, token: "dw_new" });
    expect(await actions.rotateToken({}, form({ id: "3", name: "acme/shop" }))).toEqual({ token: "dw_new", name: "acme/shop" });
    expect(service.rotateToken).toHaveBeenCalledWith(7, 3);
  });

  it("says why a new token couldn't be made", async () => {
    service.rotateToken.mockResolvedValue({ ok: false, error: "No such repo." });
    expect(await actions.rotateToken({}, form({ id: "3", name: "acme/shop" }))).toEqual({ error: "No such repo." });
  });

  it("connects Slack for one repo, and reports what went wrong", async () => {
    service.connectRepoSlack.mockResolvedValue({ ok: true });
    expect(await actions.connectRepoSlack({}, form({ id: "3", url: "https://hooks.slack.com/services/x" }))).toEqual({});
    expect(service.connectRepoSlack).toHaveBeenCalledWith(7, 3, "https://hooks.slack.com/services/x");
    expect(revalidated).toEqual(["/account"]);

    service.connectRepoSlack.mockResolvedValue({ ok: false, error: "Paste a Slack incoming webhook URL" });
    expect(await actions.connectRepoSlack({}, form({ id: "3", url: "nope" }))).toEqual({ error: "Paste a Slack incoming webhook URL" });
  });

  it("disconnects a repo's Slack", async () => {
    await actions.disconnectRepoSlack(form({ id: "3" }));
    expect(service.disconnectRepoSlack).toHaveBeenCalledWith(7, 3);
  });

  it("turns email alerts on and off", async () => {
    await actions.setEmailAlerts(form({ on: "false" }));
    await actions.setEmailAlerts(form({ on: "true" }));
    expect(service.setEmailAlerts.mock.calls).toEqual([
      [7, false],
      [7, true],
    ]);
    expect(revalidated).toEqual(["/account", "/account"]);
  });

  it("sends someone who isn't signed in to log in", async () => {
    user = undefined;
    await expect(actions.rotateToken({}, form({ id: "3" }))).rejects.toThrow("redirect /login");
    await expect(actions.setEmailAlerts(form({ on: "false" }))).rejects.toThrow("redirect /login");
    expect(service.rotateToken).not.toHaveBeenCalled();
    expect(service.setEmailAlerts).not.toHaveBeenCalled();
  });
});
