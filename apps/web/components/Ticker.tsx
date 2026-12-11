import s from "./Ticker.module.css";

/* Illustrative feed. Entries with `hit` are the ones that touch the repo. */
const feed = [
  { p: "Stripe", t: "Removed Coupon.amount_off", hit: "billing/webhooks.ts:42" },
  { p: "OpenAI", t: "Batch API adds a 24h completion window" },
  { p: "Twilio", t: "Voice Insights summary adds a pagination token" },
  { p: "OpenAI", t: "Model gpt-4-0314 retires on the 14th", hit: "lib/summarize.ts:17" },
  { p: "Stripe", t: "New optional field on PaymentIntent" },
  { p: "Twilio", t: "Lookup v1 phone number fields deprecated" },
  { p: "Stripe", t: "Refund reason docs reworded" },
];

function Row({ hidden }: { hidden?: boolean }) {
  return (
    <ul className={s.row} aria-hidden={hidden || undefined}>
      {feed.map((f) => (
        <li key={f.t} className={f.hit ? s.hit : s.miss}>
          <b>{f.p}</b>
          <span>{f.t}</span>
          {f.hit && <em>{f.hit}</em>}
        </li>
      ))}
    </ul>
  );
}

export function Ticker() {
  return (
    <div className={s.ticker} role="region" aria-label="Example feed of provider changes">
      <div className={s.track}>
        <Row />
        <Row hidden />
      </div>
    </div>
  );
}
