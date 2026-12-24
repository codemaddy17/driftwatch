import { watches } from "@/lib/session";

/* Where the GitHub Action sends `driftwatch check --json` output. */

export const runtime = "nodejs";

const MAX_BYTES = 1_000_000;

const reply = (status: number, body: object) => Response.json(body, { status });

export async function POST(req: Request): Promise<Response> {
  const token = /^Bearer (\S+)$/.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!token) return reply(401, { ok: false, error: "Send the token as: Authorization: Bearer <token>." });

  const declared = Number(req.headers.get("content-length"));
  if (declared > MAX_BYTES) return reply(413, { ok: false, error: "Report too large." });
  const raw = await req.text();
  if (Buffer.byteLength(raw) > MAX_BYTES) return reply(413, { ok: false, error: "Report too large." });

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return reply(400, { ok: false, error: "The body isn't JSON." });
  }

  const result = await (await watches()).ingest(token, body);
  return result.ok ? reply(200, result) : reply(result.status, { ok: false, error: result.error });
}
