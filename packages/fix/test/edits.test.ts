import { describe, expect, it } from "vitest";
import { applyEdits } from "../src/edits.ts";

describe("applyEdits", () => {
  it("applies edits in order, each to the text as edited so far", () => {
    expect(
      applyEdits("a = 1;\nb = 2;\n", [
        { find: "a = 1;", replace: "a = 10;" },
        { find: "a = 10;\nb", replace: "a = 10;\nc" },
      ]),
    ).toEqual({ ok: true, content: "a = 10;\nc = 2;\n" });
  });

  it("refuses an edit whose text isn't there", () => {
    expect(applyEdits("a = 1;", [{ find: "z", replace: "y" }])).toEqual({
      ok: false,
      error: 'edit 1: "z" is not in the file',
    });
  });

  it("refuses an edit whose text appears more than once", () => {
    expect(applyEdits("x; x;", [{ find: "x;", replace: "y;" }])).toMatchObject({ ok: false });
  });

  it("refuses an empty find", () => {
    expect(applyEdits("x", [{ find: "", replace: "y" }])).toMatchObject({ ok: false });
  });

  it("treats $ in the replacement literally", () => {
    expect(applyEdits("price", [{ find: "price", replace: "$& $1 $$" }])).toEqual({ ok: true, content: "$& $1 $$" });
  });
});
