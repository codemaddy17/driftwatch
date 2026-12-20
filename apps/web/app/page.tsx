import { CopyButton } from "@/components/CopyButton";
import { Listing } from "@/components/Listing";
import { Wall } from "@/components/Wall";
import { runs } from "@/lib/runs";
import s from "./page.module.css";

const REPO = "https://github.com/codemaddy17/driftwatch";
const STARTER = "https://github.com/vercel/nextjs-subscription-payments/blob/main/utils/supabase/admin.ts";

const COMMANDS = `git clone ${REPO}
cd driftwatch && pnpm install
pnpm --filter @driftwatch/core driftwatch check /path/to/your/app`;

const starter = runs[0]!;

const kinds = [
  ["field_removed", "Removed a response field", "Lines that read it, or build an object with it"],
  ["param_removed", "Removed a request param", "Lines that send it"],
  ["field_now_optional", "Made a response field optional", "Lines that read it"],
  ["param_now_required", "Made a request param required", "Calls to that method, or calls that send its parent object"],
  ["param_type_changed", "Changed a request param’s type", "Lines that send it"],
  ["field_type_changed", "Changed a response field’s type", "Lines that read it, or build an object with it"],
  ["operation_removed", "Removed an endpoint", "Every call to it"],
] as const;

export default function Home() {
  return (
    <>
      <header className={`wrap ${s.nav}`}>
        <a href="#top" className={s.brand}>
          Driftwatch
        </a>
        <nav aria-label="Primary">
          <a href="#how">How it works</a>
          <a href="#limits" className={s.wide}>
            Limits
          </a>
          <a href={REPO}>GitHub</a>
        </nav>
      </header>

      <main id="top">
        <section className={s.hero}>
          <div className={`wrap ${s.open}`}>
            <h1>See which lines a Stripe update will break</h1>
            <div className={s.offer}>
              <p>
                Driftwatch compares Stripe&rsquo;s API changes with your TypeScript or JavaScript code
                and lists the lines that use something Stripe removed or changed.
              </p>
              <a className={s.primary} href="#run">
                Run it on your app
              </a>
            </div>
          </div>
          <Wall />
          <p className={`wrap ${s.note}`}>
            Recorded from real runs against Stripe&rsquo;s December 2026 API. The first two are public
            repos, checked at the Stripe version each one pins. Neither project is affiliated with
            Driftwatch.
          </p>
        </section>

        <section className={`wrap ${s.split}`}>
          <div className={s.words}>
            <h2>You get the line, and the reason</h2>
            <p>
              Stripe moved billing periods off the subscription and onto its items. This app still
              reads them from the subscription, so after an upgrade both values are{" "}
              <code>undefined</code>.
            </p>
            <p>The other 123 changes don&rsquo;t touch it, so they aren&rsquo;t reported.</p>
          </div>
          <Listing
            file="utils/supabase/admin.ts"
            href={STARTER}
            lines={[
              { n: 248, code: "current_period_start: toDateTime(" },
              { n: 249, code: "  subscription.current_period_start", mark: "subscription.current_period_start" },
              { n: 250, code: ").toISOString()," },
              { n: 251, code: "current_period_end: toDateTime(" },
              { n: 252, code: "  subscription.current_period_end", mark: "subscription.current_period_end" },
              { n: 253, code: ").toISOString()," },
            ]}
          />
        </section>

        <section className={s.band}>
          <div className={`wrap ${s.split} ${s.flip}`}>
            <div className={s.words}>
              <h2>A matching name isn&rsquo;t enough</h2>
              <p>
                Stripe stopped accepting <code>payment_method_types</code> when you create a payment, so
                line 9 breaks. It still returns a field with the same name, so line 12 is fine.
              </p>
              <p>A text search finds both. Driftwatch reads the types and marks one.</p>
            </div>
            <Listing
              file="src/payments.ts, from the sample shop"
              lines={[
                { n: 6, code: "const pi = await stripe.paymentIntents.create({" },
                { n: 7, code: "  amount," },
                { n: 8, code: '  currency: "usd",' },
                { n: 9, code: '  payment_method_types: ["card"],', mark: "payment_method_types" },
                { n: 10, code: "});" },
                { n: 12, code: "return pi.payment_method_types;" },
              ]}
            />
          </div>
        </section>

        <section className={`wrap ${s.kinds}`}>
          <h2>What counts as a break</h2>
          <p className={s.lede}>
            New fields, new endpoints and new optional params are ignored, because they can&rsquo;t break
            code you already have.
          </p>
          <table>
            <thead>
              <tr>
                <th scope="col">What Stripe did</th>
                <th scope="col">What gets marked</th>
                <th scope="col" className={s.num}>
                  Since stripe@{starter.sdk}
                </th>
              </tr>
            </thead>
            <tbody>
              {kinds.map(([kind, did, marked]) => (
                <tr key={kind}>
                  <th scope="row">{did}</th>
                  <td>{marked}</td>
                  <td className={s.num}>{starter.kinds[kind] ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section id="how" className={s.how}>
          <div className="wrap">
            <h2>Scan, compare, match</h2>
            <ol>
              <li>
                <h3>Scan your code</h3>
                <p>
                  The TypeScript compiler resolves every Stripe call, field and param to the SDK
                  type it belongs to. Your code is read, never run.
                </p>
              </li>
              <li>
                <h3>Compare two versions of Stripe</h3>
                <p>
                  Stripe publishes a spec for each release. Driftwatch compares the one your SDK was
                  built from with the latest.
                </p>
              </li>
              <li>
                <h3>Match the two lists</h3>
                <p>
                  A change is reported only if your code uses that exact field, param or method in a
                  way the change breaks.
                </p>
              </li>
            </ol>
          </div>
        </section>

        <section id="run" className={`wrap ${s.run}`}>
          <div className={s.words}>
            <h2>Run it on your app</h2>
            <p>
              You need Node 22.18 or newer, pnpm, and your app&rsquo;s dependencies installed. The check
              runs on your machine, and your code stays there.
            </p>
            <p>It exits with status 1 when something will break, so it can fail a CI build.</p>
          </div>
          <div className={s.terminal}>
            <pre tabIndex={0} aria-label="Commands to run Driftwatch">
              <code>{COMMANDS}</code>
            </pre>
            <CopyButton text={COMMANDS} className={s.copy} />
          </div>
        </section>

        <section id="limits" className={s.band}>
          <div className={`wrap ${s.limits}`}>
            <h2>What it can&rsquo;t see yet</h2>
            <dl>
              <div>
                <dt>Anything but Stripe</dt>
                <dd>OpenAI and Twilio are planned. For now it only knows Stripe&rsquo;s official Node SDK.</dd>
              </div>
              <div>
                <dt>Untyped values</dt>
                <dd>
                  If a webhook body comes from a bare <code>JSON.parse</code>, its type is{" "}
                  <code>any</code> and reads from it aren&rsquo;t tracked.
                </dd>
              </div>
              <div>
                <dt>Missing packages</dt>
                <dd>Code behind an import that isn&rsquo;t installed is invisible. The check warns you when that happens.</dd>
              </div>
              <div>
                <dt>Changes in behavior</dt>
                <dd>It compares API shapes. If a field keeps its type but means something new, read the changelog.</dd>
              </div>
            </dl>
          </div>
        </section>

        <section className={`wrap ${s.next}`}>
          <h2>Next: a pull request with the fix</h2>
          <div>
            <p>
              The plan is a GitHub app that watches Stripe for you, drafts the fix, and runs your tests
              against it. It will open a pull request only if they pass, and it will never push to your
              default branch. None of that is built yet.
            </p>
            <a href={`${REPO}#roadmap`}>Read the roadmap</a>
          </div>
        </section>
      </main>

      <footer className={s.footer}>
        <div className="wrap">
          <p>Driftwatch is open source under the MIT license.</p>
          <a href={REPO}>View the code on GitHub</a>
        </div>
      </footer>
    </>
  );
}
