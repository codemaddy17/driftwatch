"use client";

import { useState } from "react";
import s from "./PipelineDemo.module.css";

/* Illustrative content only: not a real Stripe change. */
const code = [
  { n: 40, t: "const c = evt.data.object;" },
  { n: 41, t: "const id = await who(evt);" },
  { n: 42, t: "const off = c.amount_off ?? 0;", hit: true },
  { n: 43, t: "await ledger.credit(id, off);" },
  { n: 44, t: "await receipt.send(id, off);" },
];

export function PipelineDemo() {
  const [run, setRun] = useState(0);

  return (
    <figure className={s.figure}>
      <div key={run} className={s.stage}>
        {/* 1. what the provider changed */}
        <section className={`${s.pane} ${s.paper} ${s.p1}`} aria-label="Provider change">
          <h3 className={s.title}>
            <span className={s.src}>Stripe changelog</span>
          </h3>
          <p className={s.sub}>Coupon object</p>
          <ul className={s.diff}>
            <li className={s.gone}>
              <span>−</span>
              <code>amount_off</code>
            </li>
            <li>
              <span />
              <code>percent_off</code>
            </li>
            <li>
              <span />
              <code>duration</code>
            </li>
          </ul>
          <p className={s.badge}>Breaking</p>
        </section>

        <div className={`${s.link} ${s.l1}`} aria-hidden="true">
          <i />
        </div>

        {/* 2. where your code reads it */}
        <section className={`${s.pane} ${s.dark} ${s.p2}`} aria-label="Your code">
          <h3 className={s.title}>
            <span className={s.file}>billing/webhooks.ts</span>
          </h3>
          <ol className={s.lines}>
            {code.map((l) => (
              <li key={l.n} className={l.hit ? s.hitLine : undefined}>
                <span className={s.ln}>{l.n}</span>
                <code>
                  {l.hit ? (
                    <>
                      {"const off = "}
                      <mark>c.amount_off</mark>
                      {" ?? 0;"}
                    </>
                  ) : (
                    l.t
                  )}
                </code>
              </li>
            ))}
          </ol>
          <p className={s.found}>1 place uses it</p>
        </section>

        <div className={`${s.link} ${s.l2}`} aria-hidden="true">
          <i />
        </div>

        {/* 3. the fix, verified */}
        <section className={`${s.pane} ${s.paper} ${s.p3}`} aria-label="Fix pull request">
          <h3 className={s.title}>
            <span className={s.src}>Pull request</span>
          </h3>
          <p className={s.prTitle}>Use percent_off in coupon credit</p>
          <div className={s.patch}>
            <p className={s.rm}>
              <span>−</span> const off = c.amount_off ?? 0;
            </p>
            <p className={s.add}>
              <span>+</span> const off = pct(c.percent_off, total);
            </p>
          </div>
          <ul className={s.checks}>
            <li style={{ "--d": "3.9s" } as React.CSSProperties}>Typecheck</li>
            <li style={{ "--d": "4.3s" } as React.CSSProperties}>14 tests</li>
            <li style={{ "--d": "4.7s" } as React.CSSProperties}>Sandbox run</li>
          </ul>
          <p className={s.wait}>Not merged. Waiting for you.</p>
        </section>
      </div>

      <figcaption className={s.caption}>
        <span>Illustrative example. Not a real Stripe change.</span>
        <button type="button" onClick={() => setRun((r) => r + 1)} className={s.replay}>
          Replay
        </button>
      </figcaption>
    </figure>
  );
}
