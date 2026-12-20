"use client";

import { useRef } from "react";
import run from "@/lib/run.json";
import s from "./Match.module.css";
import { useScrub } from "./useScrub";

const HIT = "Subscription.current_period_end";

/** Puts the shared name deep enough in each list that both have rows to spare on either side. */
function around(names: string[], before: number, after: number) {
  return { names: [...names.slice(0, before), HIT, ...names.slice(before, before + after)], at: before };
}
const uses = around(run.uses, 52, 14);
const changes = around(run.changes, 24, 60);
/* Rows each list travels: yours moves up, Stripe's moves down. */
const TRAVEL = { uses: 46, changes: 52 };

export function Match() {
  const root = useRef<HTMLElement>(null);
  const left = useRef<HTMLUListElement>(null);
  const right = useRef<HTMLUListElement>(null);

  useScrub(root, (p) => {
    const t = Math.min(1, p / 0.8);
    const e = 1 - (1 - t) ** 2.2;
    const a = uses.at - TRAVEL.uses * (1 - e);
    const b = changes.at + TRAVEL.changes * (1 - e);
    left.current!.style.transform = `translateY(calc(var(--row) * ${-a}))`;
    right.current!.style.transform = `translateY(calc(var(--row) * ${-b}))`;
    root.current!.toggleAttribute("data-locked", t > 0.985);
  });

  return (
    <section ref={root} id="how" className={s.section}>
      <div className={s.pin}>
        <h2 className={s.h2}>How it knows they&rsquo;re yours</h2>
        <div className={s.lists}>
          <div className={`${s.col} ${s.yours}`}>
            <h3>Every Stripe name your code uses</h3>
            <div className={s.window}>
              <ul ref={left}>
                {uses.names.map((n) => (
                  <li key={n} data-hit={n === HIT || undefined}>
                    {n}
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <div className={`${s.col} ${s.theirs}`}>
            <h3>Every name Stripe broke</h3>
            <div className={s.window}>
              <ul ref={right}>
                {changes.names.map((n, i) => (
                  <li key={i} data-hit={n === HIT || undefined}>
                    {n}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
        <p className={s.foot}>
          Driftwatch reads your types, so it knows a Stripe field from a lookalike. If a name isn&rsquo;t on
          both lists, you never hear about it.
        </p>
      </div>
    </section>
  );
}
