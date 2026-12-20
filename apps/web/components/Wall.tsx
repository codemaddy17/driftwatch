"use client";

import { useState } from "react";
import { runs, type Run } from "@/lib/runs";
import s from "./Wall.module.css";

const names: Record<string, string> = {
  starter: "Vercel’s subscription starter",
  documenso: "Documenso",
  sample: "A small sample shop",
};

/* Where hits sit in the listing, early enough to be in view. Upstream order carries no meaning. */
const SLOTS = [7, 17];
/* Phones show this many entries, then a count of the rest. */
const SHORT = 30;

function listing(run: Run) {
  const items: { s: string; at?: string; i?: number }[] = run.misses.map((m) => ({ s: m }));
  run.hits.forEach((h, i) => items.splice(SLOTS[i] ?? 0, 0, { s: h.s, at: h.at, i }));
  return items;
}

const listings = new Map(runs.map((r) => [r.id, listing(r)]));

export function Wall() {
  const [id, setId] = useState(runs[0]!.id);
  const run = runs.find((r) => r.id === id)!;
  const items = listings.get(id)!;
  const n = run.hits.length;

  return (
    <div className={s.root}>
      <div className={`wrap ${s.bar}`}>
        <div className={s.picker} role="group" aria-label="App to check">
          {runs.map((r) => (
            <button key={r.id} type="button" aria-pressed={r.id === id} onClick={() => setId(r.id)}>
              {names[r.id]}
            </button>
          ))}
        </div>
        <p className={s.result} aria-live="polite">
          From stripe@{run.sdk} to the latest API: {items.length} breaking changes,{" "}
          <strong>
            {n} {n === 1 ? "line" : "lines"} to fix
          </strong>
        </p>
      </div>

      <div className={s.paper}>
        <ul key={id} className={s.list}>
          {items.map((item, i) => (
            <li key={i} className={i >= SHORT ? s.extra : undefined}>
              {item.at ? (
                <mark style={{ "--i": item.i } as React.CSSProperties}>
                  {item.s} <b>{item.at}</b>
                </mark>
              ) : (
                item.s
              )}
            </li>
          ))}
          <li className={s.more}>and {items.length - SHORT} more</li>
        </ul>
      </div>
    </div>
  );
}
