import { SoundingDemo } from "./SoundingDemo";
import s from "./Hero.module.css";

export function Hero() {
  return (
    <section id="top" className={s.hero}>
      <div className={`wrap ${s.grid}`}>
        <div className={s.copy}>
          <h1 className={s.title}>
            Your code reads a field the API just removed.
          </h1>
          <div className={s.side}>
            <p className={s.lede}>
              Driftwatch follows Stripe, OpenAI and Twilio, finds the exact
              lines in your repo that a change touches, and opens a fix PR that
              passes your tests. Changes that don&rsquo;t touch your code never
              reach you.
            </p>
            <div className={s.actions}>
              <a
                className={s.primary}
                href="https://github.com/codemaddy17/driftwatch"
              >
                Follow on GitHub
              </a>
              <a className={s.secondary} href="#how">
                See how it works
              </a>
            </div>
            <p className={s.status}>
              Early development. Open source under MIT.
            </p>
          </div>
        </div>
        <div className={s.demo}>
          <SoundingDemo />
        </div>
      </div>
    </section>
  );
}
