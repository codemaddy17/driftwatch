"use client";

import { useState } from "react";
import s from "./Noise.module.css";

/* Illustrative month of provider changes against an imaginary repo. */
const changes = [
  { provider: "Stripe", text: "Removed Coupon.amount_off", hit: "billing/webhooks.ts:42" },
  { provider: "Stripe", text: "New optional field on PaymentIntent: payment_details" },
  { provider: "OpenAI", text: "Model gpt-4-0314 retires on the 14th", hit: "lib/summarize.ts:17" },
  { provider: "OpenAI", text: "Batch API now accepts a completion window of 24h" },
  { provider: "Twilio", text: "Voice Insights summary endpoint adds a pagination token" },
  { provider: "Twilio", text: "Lookup v1 phone number fields marked deprecated" },
  { provider: "Stripe", text: "Docs wording clarified for refund reasons" },
];

export function Noise() {
  const [mine, setMine] = useState(false);
  const shown = changes.filter((c) => c.hit).length;

  return (
    <section id="noise" className={s.section}>
      <div className={`wrap ${s.grid}`}>
        <div className={s.intro}>
          <h2 className={s.h2}>Most changes aren&rsquo;t yours to worry about.</h2>
          <p className={s.p}>
            A provider ships dozens of changes a month. Driftwatch checks each one against what
            your repo actually calls, and keeps quiet about the rest.
          </p>
          <div className={s.toggle} role="group" aria-label="Filter changes">
            <button
              type="button"
              aria-pressed={!mine}
              onClick={() => setMine(false)}
              className={s.opt}
            >
              Everything the providers shipped
            </button>
            <button
              type="button"
              aria-pressed={mine}
              onClick={() => setMine(true)}
              className={s.opt}
            >
              Only what your code uses
            </button>
          </div>
          <p className={s.count} aria-live="polite">
            {mine
              ? `${shown} of ${changes.length} changes need your attention.`
              : `${changes.length} changes this month.`}
          </p>
        </div>

        <ul className={s.list}>
          {changes.map((c) => {
            const hidden = mine && !c.hit;
            return (
              <li key={c.text} className={s.row} data-hidden={hidden} data-hit={!!c.hit}>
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
      </div>
      <p className={`wrap ${s.foot}`}>Illustrative list. Not real changes.</p>
    </section>
  );
}
