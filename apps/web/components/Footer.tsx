import { Mark } from "./Mark";
import s from "./Footer.module.css";

export function Footer() {
  return (
    <footer className={s.footer}>
      <div className={`wrap ${s.inner}`}>
        <p className={s.line}>
          <Mark size={22} />
          Built in the open. Stripe, OpenAI and Twilio first. Star the repo to follow along.
        </p>
        <div className={s.links}>
          <a href="https://github.com/codemaddy17/driftwatch">GitHub</a>
          <a href="https://github.com/codemaddy17/driftwatch#roadmap">Roadmap</a>
          <span>MIT licence</span>
        </div>
      </div>
      <p className={s.word} aria-hidden="true">
        Driftwatch
      </p>
    </footer>
  );
}
