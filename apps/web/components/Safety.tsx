import s from "./Safety.module.css";

export function Safety() {
  return (
    <section id="safety" className={s.section}>
      <div className={`wrap ${s.grid}`}>
        <div>
          <h2 className={s.h2}>It never pushes to your default branch.</h2>
          <p className={s.lede}>
            Driftwatch proposes. You decide. Every fix arrives as a pull request on its own
            branch, and nothing merges unless you merge it.
          </p>
        </div>
        <dl className={s.facts}>
          <div>
            <dt>A fix has to pass first</dt>
            <dd>
              The patch runs against your own test suite in a sandbox. If it fails, no PR is
              opened. You get the explanation instead.
            </dd>
          </div>
          <div>
            <dt>Quiet by default</dt>
            <dd>Changes that don&rsquo;t touch your code are filtered out before anyone is alerted.</dd>
          </div>
          <div>
            <dt>Reasons you can check</dt>
            <dd>
              Every alert points to the provider change and the exact line in your repo, so you
              can verify the match yourself.
            </dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
