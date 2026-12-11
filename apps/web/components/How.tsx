"use client";

import { useEffect, useRef, useState } from "react";
import s from "./How.module.css";

const steps = [
  {
    title: "Scan your repo",
    body: "Connect a GitHub repo. Driftwatch reads the code and records which provider endpoints, SDK calls and response fields you use, and where.",
  },
  {
    title: "Watch the providers",
    body: "API specs, changelogs, SDK releases and deprecation notices are collected and turned into a list of precise changes.",
  },
  {
    title: "Match changes to your lines",
    body: "Each change is checked against your usage. If your code never reads that field, you never hear about it.",
  },
  {
    title: "Explain the impact",
    body: "Claude judges how much the change matters for your code, says why, and drafts a patch.",
  },
  {
    title: "Open a fix PR",
    body: "The patch runs against your test suite in a sandbox. Only if it passes does Driftwatch open a pull request for you to review.",
  },
];

export function How() {
  const list = useRef<HTMLOListElement>(null);
  const [progress, setProgress] = useState(0);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const el = list.current;
    if (!el) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const mark = window.innerHeight * 0.55;
      const p = Math.min(1, Math.max(0, (mark - r.top) / r.height));
      setProgress(p);
      let n = 0;
      el.querySelectorAll("li").forEach((li, i) => {
        if (li.getBoundingClientRect().top < mark) n = i + 1;
      });
      setActive(n);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <section id="how" className={s.section}>
      <div className={`wrap ${s.grid}`}>
        <h2 className={s.h2}>From a changelog to a pull request.</h2>
        <ol
          ref={list}
          className={s.steps}
          style={{ "--p": progress } as React.CSSProperties}
        >
          {steps.map((step, i) => (
            <li key={step.title} className={s.step} data-on={i < active}>
              <span className={s.num} aria-hidden="true">
                {i + 1}
              </span>
              <div>
                <h3 className={s.h3}>{step.title}</h3>
                <p className={s.body}>{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
