import type { StoredFinding } from "./index.ts";

/** Lines move as code is edited, so a finding is the same one if its change and file match. */
export function unseen(now: StoredFinding[], before: StoredFinding[]): StoredFinding[] {
  const key = (f: StoredFinding) => `${f.kind}\0${f.symbol}\0${f.file}`;
  const had = new Set(before.map(key));
  return now.filter((f) => !had.has(key(f)));
}
