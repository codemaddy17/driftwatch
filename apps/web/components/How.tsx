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
  return (
    <section id="how" className={s.section}>
      <div className={`wrap ${s.grid}`}>
        <h2 className={s.h2}>From a provider&rsquo;s changelog to a pull request.</h2>
        <ol className={s.steps}>
          {steps.map((step, i) => (
            <li key={step.title} className={s.step}>
              <span className={s.mark} aria-hidden="true">
                {i + 1}
              </span>
              <h3 className={s.h3}>{step.title}</h3>
              <p className={s.body}>{step.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
