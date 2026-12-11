import { PipelineDemo } from "./PipelineDemo";
import { Ticker } from "./Ticker";
import s from "./Hero.module.css";

export function Hero() {
  return (
    <section id="top" className={s.hero}>
      <div className={`wrap ${s.top}`}>
        <h1 className={s.title}>
          <span className={s.l}>Your code reads</span>
          <span className={s.l}>a field the API</span>
          <span className={s.l}>just removed.</span>
        </h1>
        <div className={s.side}>
          <p className={s.lede}>
            Driftwatch follows Stripe, OpenAI and Twilio, finds the exact lines in your repo that a
            change touches, and opens a fix PR that passes your tests. Changes that don&rsquo;t touch
            your code never reach you.
          </p>
          <div className={s.actions}>
            <a className={s.primary} href="https://github.com/codemaddy17/driftwatch">
              Follow on GitHub
            </a>
            <a className={s.secondary} href="#how">
              See how it works
            </a>
          </div>
        </div>
      </div>

      <Ticker />

      <div className={`wrap ${s.demo}`}>
        <PipelineDemo />
      </div>
    </section>
  );
}
