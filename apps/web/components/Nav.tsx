import { Mark } from "./Mark";
import s from "./Nav.module.css";

export function Nav() {
  return (
    <header className={s.nav}>
      <div className={`wrap ${s.inner}`}>
        <a href="#top" className={s.brand}>
          <Mark />
          <span>Driftwatch</span>
        </a>
        <nav aria-label="Primary" className={s.links}>
          <a href="#noise">What it filters</a>
          <a href="#how">How it works</a>
          <a href="#safety">Safety</a>
          <a className={s.gh} href="https://github.com/codemaddy17/driftwatch">
            GitHub
          </a>
        </nav>
      </div>
    </header>
  );
}
