import { CopyButton } from "@/components/CopyButton";
import { Line252 } from "@/components/Line252";
import { Match } from "@/components/Match";
import { StageCanvas } from "@/components/StageCanvas";
import s from "./page.module.css";

const REPO = "https://github.com/codemaddy17/driftwatch";
const COMMANDS = `git clone ${REPO}
cd driftwatch && pnpm install
node packages/core/src/cli.ts check /path/to/your/app`;

export default function Home() {
  return (
    <>
      <StageCanvas />

      <header className={s.nav}>
        <a href="#top" className={s.brand}>
          Driftwatch
        </a>
        <nav aria-label="Primary">
          <a href="#how">How it works</a>
          <a href={REPO} className={s.wide}>
            GitHub
          </a>
          <a href="/login">Log in</a>
          <a href="/signup" className={s.signup}>
            Sign up
          </a>
        </nav>
      </header>

      <main id="top">
        <section data-scene="open" className={s.open}>
          <div className={s.pin}>
            <h1 className={s.statement}>Your code is about to break.</h1>
            <div className={s.intro} data-from="0" data-to="0.07">
              <p>
                Stripe, OpenAI and Twilio change their APIs. Driftwatch checks your TypeScript or JavaScript
                and shows you the exact lines that will stop working.
              </p>
              <a href="#run" className={s.button}>
                Check your code
              </a>
            </div>
            <p className={s.caption} data-from="0.34" data-to="0.7">
              One popular open-source starter is 125 breaking Stripe changes behind.
            </p>
            <p className={s.caption} data-from="0.84" data-to="1">
              Only two of them touch its code.
            </p>
          </div>
        </section>

        <Match />
        <Line252 />

        <section className={s.limits} aria-labelledby="sdks">
          <h2 id="sdks">Three SDKs</h2>
          <dl>
            <div>
              <dt>Stripe</dt>
              <dd>
                Compares the API descriptions Stripe publishes with every release. On a shop on an older SDK:{" "}
                <code>payment_method_types is no longer accepted</code>, at <code>src/payments.ts:9</code>.
              </dd>
            </div>
            <div>
              <dt>OpenAI</dt>
              <dd>
                Compares the <code>openai</code> package you have with the newest. On an app built on 4.104:{" "}
                <code>Beta.chat is no longer in the SDK</code>, at <code>src/ai.ts:5</code>.
              </dd>
            </div>
            <div>
              <dt>Twilio</dt>
              <dd>
                Compares the <code>twilio</code> package you have with the newest, product by product, so a change to
                Messaging is never confused with one to Conversations.
              </dd>
            </div>
          </dl>
        </section>

        <section className={s.limits}>
          <h2>What it can&rsquo;t see yet</h2>
          <dl>
            <div>
              <dt>Other APIs</dt>
              <dd>
                The Node SDKs of Stripe, OpenAI and Twilio only. For OpenAI and Twilio it compares SDK types, so an
                API change that keeps the same types isn&rsquo;t seen.
              </dd>
            </div>
            <div>
              <dt>Untyped values</dt>
              <dd>
                A webhook body from a bare <code>JSON.parse</code> has no type, so reads from it aren&rsquo;t
                tracked.
              </dd>
            </div>
            <div>
              <dt>New behavior</dt>
              <dd>If a field keeps its shape but changes its meaning, you still need the changelog.</dd>
            </div>
            <div>
              <dt>Every fix</dt>
              <dd>
                Turn on fix pull requests and Claude proposes edits, checked by your tests before anything opens.
                Lines it can&rsquo;t fix safely are left to you, and it never touches your default branch.
              </dd>
            </div>
          </dl>
        </section>

        <section id="run" data-scene="end" className={s.end}>
          <div className={s.endPin}>
            <h2 className={s.statement}>Fix it first.</h2>
            <div className={s.run}>
              <pre tabIndex={0} aria-label="Commands to run Driftwatch">
                <code>{COMMANDS}</code>
              </pre>
              <div className={s.runSide}>
                <CopyButton text={COMMANDS} className={s.button} />
                <p>
                  Needs Node 22.18 or newer, pnpm, and your app&rsquo;s dependencies installed. Your code
                  never leaves your machine.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className={s.footer}>
        <p>Open source under the MIT license. Not affiliated with Stripe, OpenAI or Twilio.</p>
        <a href={`${REPO}#roadmap`}>Roadmap</a>
        <a href="/privacy">Privacy</a>
      </footer>
    </>
  );
}
