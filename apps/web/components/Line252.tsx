"use client";

import { useRef } from "react";
import s from "./Line252.module.css";
import { useScrub } from "./useScrub";

const code = [
  [248, "current_period_start: toDateTime("],
  [249, "  subscription.current_period_start"],
  [250, ").toISOString(),"],
  [251, "current_period_end: toDateTime("],
  [252, "  subscription.current_period_end"],
  [253, ").toISOString(),"],
] as const;
const TOKEN = "subscription.current_period_end";

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (t: number) => t * t * (3 - 2 * t);

/** Pushes in on line 252 until its value fills the screen, then breaks it. */
export function Line252() {
  const root = useRef<HTMLElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  const block = useRef<HTMLOListElement>(null);
  const token = useRef<HTMLSpanElement>(null);
  const to = useRef({ x: 0, y: 0, k: 1 });

  function measure() {
    const b = block.current!;
    const was = b.style.transform;
    b.style.transform = "none";
    const base = b.getBoundingClientRect();
    const t = token.current!.getBoundingClientRect();
    const frame = pin.current!.getBoundingClientRect();
    b.style.transform = was;
    const cx = t.left + t.width / 2 - base.left;
    const cy = t.top + t.height / 2 - base.top;
    b.style.transformOrigin = `${cx}px ${cy}px`;
    to.current = {
      x: frame.left + frame.width / 2 - (base.left + cx),
      y: frame.top + frame.height / 2 - (base.top + cy),
      k: (frame.width * 0.92) / t.width,
    };
  }

  useScrub(
    root,
    (p) => {
      const z = ease(clamp((p - 0.08) / 0.44));
      const { x, y, k } = to.current;
      block.current!.style.transform = `translate(${x * z}px, ${y * z}px) scale(${k ** z})`;
      const el = root.current!;
      el.style.setProperty("--title", String(1 - clamp((p - 0.04) / 0.08)));
      el.style.setProperty("--rest", String(1 - clamp((z - 0.25) / 0.45)));
      el.style.setProperty("--split", String(ease(clamp((p - 0.56) / 0.22))));
      el.toggleAttribute("data-broken", p > 0.61);
    },
    measure,
  );

  return (
    <section ref={root} className={s.section}>
      <div ref={pin} className={s.pin}>
        <h2 className={s.h2}>Here&rsquo;s one</h2>
        <ol ref={block} className={s.code}>
          {code.map(([n, text]) => (
            <li key={n}>
              <span className={s.n}>{n}</span>
              <code>
                {n === 252 ? (
                  <>
                    {"  "}
                    <span ref={token} className={s.token}>
                      <span className={s.ghost}>{TOKEN}</span>
                      <span className={s.top} aria-hidden="true">
                        {TOKEN}
                      </span>
                      <span className={s.bottom} aria-hidden="true">
                        {TOKEN}
                      </span>
                    </span>
                  </>
                ) : (
                  text
                )}
              </code>
            </li>
          ))}
        </ol>
        <p className={s.undef}>undefined</p>
        <p className={s.why}>
          Stripe moved billing periods onto subscription items. After the upgrade, line 252 still asks the
          subscription and gets nothing back.
        </p>
      </div>
    </section>
  );
}
