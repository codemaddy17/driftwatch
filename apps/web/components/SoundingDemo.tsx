"use client";

import { useState } from "react";
import s from "./SoundingDemo.module.css";

/* Illustrative content: not a real Stripe change. Labelled as such in the UI. */
const FIRST_LINE = 38;
const HIT = 42;
const code: string[] = [
  "export async function onCouponApplied(event: Stripe.Event) {",
  "  const coupon = event.data.object as Stripe.Coupon;",
  "  const customerId = await customerFor(event);",
  "",
  "  const discount = coupon.amount_off ?? 0;",
  "  await ledger.credit(customerId, discount);",
  "  await receipts.send(customerId, { discount });",
  "}",
];

export function SoundingDemo() {
  const [run, setRun] = useState(0);

  return (
    <figure className={s.figure}>
      <div key={run} className={s.stage}>
        <aside className={s.slip} aria-label="Provider changelog entry">
          <p className={s.source}>Stripe API changelog</p>
          <p className={s.change}>
            Removed <code>Coupon.amount_off</code>
          </p>
          <p className={s.note}>Use <code>percent_off</code> or the new discount object.</p>
          <p className={s.tag}>Breaking</p>
        </aside>

        <div className={s.sounding} aria-hidden="true">
          <span className={s.ring} />
        </div>

        <div className={s.file}>
          <p className={s.filename}>billing/webhooks.ts</p>
          <ol className={s.lines} start={FIRST_LINE}>
            {code.map((text, i) => {
              const n = FIRST_LINE + i;
              const hit = n === HIT;
              return (
                <li key={n} className={hit ? s.hit : undefined} value={n}>
                  <span className={s.n}>{n}</span>
                  <span className={s.src}>
                    {hit ? (
                      <>
                        {"  const discount = "}
                        <mark>coupon.amount_off</mark>
                        {" ?? 0;"}
                      </>
                    ) : (
                      text || " "
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>

        <div className={s.result}>
          <p className={s.found}>
            Your code reads it at <strong>billing/webhooks.ts:42</strong>
          </p>
          <p className={s.pr}>
            <span className={s.dot} />
            Fix PR opened. Your tests pass in a sandbox.
          </p>
        </div>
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
