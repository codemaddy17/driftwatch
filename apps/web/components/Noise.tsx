"use client";

import { useState } from "react";
import s from "./Noise.module.css";

/* Illustrative month of provider changes against an imaginary repo. */
const changes = [
  { provider: "Stripe", text: "Removed Coupon.amount_off", hit: "billing/webhooks.ts:42" },
  { provider: "Stripe", text: "New optional field on PaymentIntent: payment_details" },
  { provider: "OpenAI", text: "Model gpt-4-0314 retires on the 14th", hit: "lib/summarize.ts:17" },
  { provider: "OpenAI", text: "Batch API accepts a 24h completion window" },
  { provider: "Twilio", text: "Voice Insights summary adds a pagination token" },
  { provider: "Twilio", text: "Lookup v1 phone number fields marked deprecated" },
  { provider: "Stripe", text: "Refund reason docs reworded" },
];

export function Noise() {
  const [mine, setMine] = useState(false);
  const total = changes.length;
  const hits = changes.filter((c) => c.hit).length;
  let seen = 0;

  return (
    <section id="noise" className={s.section}>
      <div className={`wrap ${s.head}`}>
        <h2 className={s.h2}>
          Most changes aren&rsquo;t yours to worry about.
        </h2>
        <div className={s.counter} aria-live="polite">
          <span className={s.digit} aria-hidden="true">
            <span className={s.strip} data-mine={mine}>
              <i>{total}</i>
              <i>{hits}</i>
            </span>
          </span>
          <p className={s.cap}>
            {mine ? (
              <>
                of {total} changes need
                <br />
                your attention
              </>
            ) : (
              <>
                changes shipped
                <br />
                this month
              </>
            )}
          </p>
        </div>
      </div>

      <div className={`wrap ${s.body}`}>
        <div className={s.toggle} role="group" aria-label="Filter changes">
          <button type="button" aria-pressed={!mine} onClick={() => setMine(false)}>
            Everything the providers shipped
          </button>
          <button type="button" aria-pressed={mine} onClick={() => setMine(true)}>
            Only what your code uses
          </button>
        </div>

        <ul className={s.list}>
          {changes.map((c) => {
            const hidden = mine && !c.hit;
            const order = hidden ? seen++ : 0;
            return (
              <li
                key={c.text}
                className={s.row}
                data-hidden={hidden}
                data-hit={!!c.hit}
                style={{ "--i": order } as React.CSSProperties}
              >
                <div className={s.rowInner}>
                  <div className={s.line}>
                    <span className={s.provider}>{c.provider}</span>
                    <span className={s.text}>{c.text}</span>
                    <span className={c.hit ? s.where : s.none}>
                      {c.hit ?? "Not used in your repo"}
                    </span>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        <p className={s.foot}>Illustrative list. Not real changes.</p>
      </div>
    </section>
  );
}
