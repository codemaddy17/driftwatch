export interface Edit {
  /** Exact text to replace. It must occur exactly once in the file as edited so far. */
  find: string;
  replace: string;
}

export type EditResult = { ok: true; content: string } | { ok: false; error: string };

const quote = (s: string) => JSON.stringify(s.length > 80 ? `${s.slice(0, 80)}…` : s);

/** Applies edits in order. Nothing is applied unless every edit matches exactly once. */
export function applyEdits(content: string, edits: readonly Edit[]): EditResult {
  let text = content;
  for (const [i, { find, replace }] of edits.entries()) {
    const n = i + 1;
    if (find === "") return { ok: false, error: `edit ${n}: the text to find is empty` };
    const at = text.indexOf(find);
    if (at === -1) return { ok: false, error: `edit ${n}: ${quote(find)} is not in the file` };
    if (text.indexOf(find, at + 1) !== -1) return { ok: false, error: `edit ${n}: ${quote(find)} appears more than once` };
    text = text.slice(0, at) + replace + text.slice(at + find.length);
  }
  return { ok: true, content: text };
}
