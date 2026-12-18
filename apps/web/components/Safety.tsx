"use client";

import { useEffect, useRef, useState } from "react";
import s from "./Safety.module.css";

export function Safety() {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setSeen(true);
          io.disconnect();
        }
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <section id="safety" className={s.section}>
      <div className={`wrap ${s.top}`}>
        <h2 className={s.h2}>It never pushes to your default branch.</h2>
        <p className={s.lede}>
          Driftwatch proposes. You decide. Every fix arrives as a pull request on its own branch,
          and nothing merges unless you merge it.
        </p>
      </div>

      <div className={`wrap ${s.diagram}`} ref={ref} data-seen={seen}>
        <div className={s.canvas}>
          <svg viewBox="0 0 1000 340" className={s.svg} aria-hidden="true" preserveAspectRatio="none">
            {/* main */}
            <line x1="0" y1="262" x2="1000" y2="262" className={s.main} />
            {[60, 160, 260, 760, 900].map((x) => (
              <circle key={x} cx={x} cy="262" r="7" className={s.commit} />
            ))}
            {/* fix branch */}
            <path
              d="M260 262 C 330 262, 320 100, 400 100 L 700 100"
              pathLength="1"
              className={s.branch}
            />
            {/* the gap only a person can cross */}
            <path d="M700 100 C 760 100, 760 262, 830 262" className={s.gap} />
            {[430, 530, 630].map((x, i) => (
              <circle key={x} cx={x} cy="100" r="11" className={s.check} style={{ "--k": i } as React.CSSProperties} />
            ))}
            <circle cx="700" cy="100" r="17" className={s.pr} />
            <circle cx="830" cy="262" r="13" className={s.gate} />
          </svg>

          <span className={s.lbl} style={{ left: "1%", top: "84%" }}>main</span>
          <span className={s.lbl} style={{ left: "26%", top: "14%" }}>fix branch</span>
          <span className={`${s.lbl} ${s.tick}`} style={{ left: "40.5%", top: "34%" }}>typecheck</span>
          <span className={`${s.lbl} ${s.tick}`} style={{ left: "51%", top: "34%" }}>tests</span>
          <span className={`${s.lbl} ${s.tick}`} style={{ left: "61.5%", top: "34%" }}>sandbox</span>
          <span className={`${s.lbl} ${s.pill}`} style={{ left: "62%", top: "4%" }}>pull request</span>
          <span className={`${s.lbl} ${s.you}`} style={{ left: "72%", top: "61%" }}>you merge</span>
          <span className={`${s.lbl} ${s.lock}`} style={{ left: "76%", top: "91%" }}>
            Driftwatch never writes here
          </span>
        </div>
      </div>

      <div className={`wrap ${s.facts}`}>
        <div>
          <h3>A fix has to pass first</h3>
          <p>
            The patch runs against your own test suite in a sandbox. If it fails, no PR is opened.
            You get the explanation instead.
          </p>
        </div>
        <div>
          <h3>Quiet by default</h3>
          <p>Changes that don&rsquo;t touch your code are filtered out before anyone is alerted.</p>
        </div>
        <div>
          <h3>Reasons you can check</h3>
          <p>
            Every alert points to the provider change and the exact line in your repo, so you can
            verify the match yourself.
          </p>
        </div>
      </div>
    </section>
  );
}
