<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset=".github/assets/driftwatch.png">
    <img src=".github/assets/driftwatch.webp" width="1000" alt="The words YOUR CODE IS ABOUT TO BREAK shatter into 125 Stripe API changes, and two of them stop: the two that hit this app.">
  </picture>
</p>

<h1 align="center">Driftwatch</h1>

<p align="center">
  Finds the lines in your code that a Stripe, OpenAI or Twilio update will break, before you upgrade.
</p>

<p align="center">
  <a href="https://github.com/codemaddy17/driftwatch/actions/workflows/ci.yml"><img src="https://github.com/codemaddy17/driftwatch/actions/workflows/ci.yml/badge.svg" alt="CI status"></a>
</p>

## The problem

Stripe removes a field. Somewhere in your app, one line still reads it. Nothing complains until you
upgrade, and then a renewal date is `undefined` in production.

You could read the changelog. We ran Driftwatch on a popular open-source starter that was 125 breaking
changes behind. Two of them touched its code, and the other 123 were somebody else's problem.

Driftwatch finds those two.

## See it work

Here is a small shop on an older Stripe SDK:

```ts
 5  export async function charge(amount: number) {
 6    const pi = await stripe.paymentIntents.create({
 7      amount,
 8      currency: "usd",
 9      payment_method_types: ["card"],
10    });
11    // Reading the response field is fine: only the request param goes away.
12    return pi.payment_method_types;
13  }
14
15  export async function resetAnchor(subscriptionId: string) {
16    return stripe.subscriptions.update(subscriptionId, { billing_cycle_anchor: "now" });
17  }
```

And here is what Driftwatch says about it:

```
Stripe v2442 (2026-08-26.dahlia) -> v2608 (2026-12-16.endive)
stripe@22.6.2, 11 usage sites in shop

65 breaking changes upstream; 2 reach this code (2 lines):

  param removed: POST /v1/payment_intents: payment_method_types is no longer accepted
    src/payments.ts:9:5  PaymentIntentCreateParams.payment_method_types

  param type changed: POST /v1/subscriptions/{subscription_exposed_id}: billing_cycle_anchor changed type: string -> object
    src/payments.ts:16:56  SubscriptionUpdateParams.billing_cycle_anchor
```

Look at lines 9 and 12. Both say `payment_method_types`, but Stripe only stopped accepting it in the
request. It still sends it back in the response. A text search flags both lines. Driftwatch flags line 9.

## Run it on your app

You need Node 22.18 or newer and [pnpm](https://pnpm.io). Your app needs its dependencies installed.

```bash
git clone https://github.com/codemaddy17/driftwatch
cd driftwatch && pnpm install
node packages/core/src/cli.ts check /path/to/your/app
```

There is no account and no API key. Your code is read on your machine and never run or uploaded. The
only things Driftwatch downloads are Stripe's public API description and, for OpenAI and Twilio, the
newer SDK version from npm.

| Option | What it does |
| --- | --- |
| `--provider openai` | Which SDK to check: `stripe`, `openai` or `twilio`. Default: the only one your app uses |
| `--from v2442` | Version to compare from. Default: what's installed. For Stripe, an API release tag |
| `--to v2608` | Version to compare to. Default: the latest |
| `--json` | Full result as JSON |

Versions are release tags of [stripe/openapi](https://github.com/stripe/openapi/tags). The exit code is
`0` when nothing is affected, `1` when something is, and `2` when the check couldn't run, so you can use
it to fail a CI build.

## Watch your apps

Instead of remembering to check, let Driftwatch keep a list:

```bash
node apps/worker/src/cli.ts add /path/to/your/app
node apps/worker/src/cli.ts run --every 60
```

Each hour it asks whether Stripe has released a new version (this local watcher covers Stripe only). If so, it re-checks your apps and prints
only the breakage it hasn't told you about before. It keeps running until you stop it. Without
`--every`, `run` checks once and exits with `1` for new breakage, so a scheduled job can use it.
`list` shows what you're watching and `remove` drops one. History is stored in `~/.driftwatch`.

## Accounts and the database

The website has sign-up, log-in and password-reset pages. Start it with
`pnpm --filter @driftwatch/web dev` and open `localhost:3000/signup`. You sign up with your email and
choose a password from the link sent to it. With no mail service set up, that link is printed in the
terminal and saved to `~/.driftwatch/outbox.txt`.

Driftwatch needs no database setup: it runs Postgres inside its own process and saves to
`~/.driftwatch`.

### Putting it online

| Setting | Needed | What it is |
| --- | --- | --- |
| `APP_URL` | always | The site's public address, used in emailed links |
| `RESEND_API_KEY`, `MAIL_FROM` | always | From [Resend](https://resend.com), with a verified sender address |
| `DATABASE_URL` | on serverless hosts | A Postgres server, for hosts without a lasting disk |
| `CONTACT_EMAIL` | optional | Shown on the privacy page. Read when the site is built |

Run it behind a proxy that sets `x-forwarded-for`, as hosting services do. The limits on guessing and
on sending email rely on it.

## Watch from the website

Sign in, open your account page, and add a repo under "Watch a repo". You get a token, shown once, and a
workflow file. Add the token to the repo as the `DRIFTWATCH_TOKEN` secret and commit the workflow as
`.github/workflows/driftwatch.yml`.

The workflow runs the check in your own GitHub Actions job every day and on each push, then sends the
result to the site. Your account page shows the lines that break, and you get an email when a report has
breakage you haven't been told about. Your code stays in your CI: the site receives the versions compared,
counts, and for each affected line its path, line number and the change. The action checks every SDK the
app uses, Stripe, OpenAI and Twilio, and sends one report for each.

To get alerts in Slack too, add an
[incoming webhook](https://api.slack.com/messaging/webhooks) for a channel and paste its URL under
"Slack alerts" on the account page. Driftwatch sends a test message before saving it.

### Pull requests with a fix

Turn on `fix` and the action also proposes the fix. For each affected file, Claude writes small edits
meant to work on both your current and the new version, so the pull request can merge before you
upgrade. Before anything is pushed, the edits are verified: a fresh check must find no new breakage, and
your `test-command` must pass. If either fails, the files are put back and no pull request opens. Lines
Claude can't fix safely are listed for you instead.

The pull request goes to a new branch, `driftwatch/stripe-<version>`, never to your default branch, and
there is one per SDK and version (`driftwatch/openai-7.82.1`). You need an `ANTHROPIC_API_KEY` secret, the workflow permissions
`contents: write` and `pull-requests: write`, and "Allow GitHub Actions to create pull requests" turned on
under Settings → Actions → General. The affected files are sent to Anthropic under your key; they never
reach Driftwatch.

The action takes these inputs:

| Input | Default | What it does |
| --- | --- | --- |
| `token` | required | The repo's report token |
| `path` | `.` | Folder of the app, with its dependencies installed |
| `url` | the Driftwatch site | Where to send the report |
| `providers` | every one used | Which SDKs to check, such as `stripe openai` |
| `fail-on-breakage` | `false` | Fail the job when a change reaches your code |
| `fix` | `false` | Open a pull request that fixes the affected lines |
| `anthropic-api-key` | empty | Your Anthropic API key, needed for `fix` |
| `test-command` | empty | Must pass after the fix before a pull request opens, such as `npm test` |
| `model` | `claude-opus-5-5` | Claude model that writes the fix |

## How it works

```mermaid
flowchart LR
    A[Your code] -->|scan| B[Every SDK field, param<br>and method you use]
    C[Two versions of<br>the API or SDK] -->|compare| D[Everything that broke]
    B --> E{On both lists?}
    D --> E
    E -->|yes| F[File, line and reason]
    E -->|no| G[You never hear about it]
```

1. **Scan.** The TypeScript compiler works out what each value in your code is. That is how Driftwatch
   knows `customer.email` is Stripe's field and not one of yours. Plain JavaScript works too.
2. **Compare.** For Stripe, which publishes a machine-readable description of its API with every
   release, Driftwatch compares two of those. For OpenAI and Twilio, which you upgrade through their
   SDKs, it compares the type declarations of the SDK you have with a newer one.
   Driftwatch compares two of them and keeps what can break existing code: things removed, retyped, newly
   required, or no longer guaranteed.
3. **Match.** Both lists use the same names, so a change is reported only when your code uses that exact
   thing in a way the change breaks.

<details>
<summary><b>Can't TypeScript already tell me this?</b></summary>
<br>

Partly, and only after you upgrade the SDK. Driftwatch tells you before you touch anything, says what
Stripe changed, and also covers JavaScript projects that have no type checking.

</details>

<details>
<summary><b>How do you know the names line up?</b></summary>
<br>

Stripe's API description and its Node SDK name things differently. We check the mapping against the SDK's
own type declarations. For `stripe@23.3.0`, all 557 methods, all 11,788 params and 9,917 of 9,918 fields
match. Details are in the [providers README](packages/providers/README.md).

</details>

## What it can't see yet

- **Other APIs.** Only the Node SDKs of Stripe, OpenAI and Twilio, in TypeScript or JavaScript.
- **OpenAI and Twilio behavior.** Their changes are found by comparing SDK types, so an API change that
  keeps the same types isn't seen.
- **Untyped values.** If a webhook body comes from a bare `JSON.parse`, its type is `any` and reads from it
  aren't tracked.
- **Packages that aren't installed.** Code behind a missing import is invisible. Driftwatch warns you when
  this happens.
- **Changes in meaning.** If a field keeps its shape but behaves differently, you still need the changelog.

## Roadmap

- [x] Find every Stripe field, param and method a codebase uses
- [x] Detect breaking changes between two Stripe versions
- [x] `driftwatch check`: match the two and show the lines
- [x] Landing page
- [x] Watch repos and re-check them when Stripe ships a new version
- [x] Watch repos from the website, with a GitHub Action and email alerts
- [x] Slack alerts
- [x] Pull requests with a tested fix, never pushed to your default branch
- [x] OpenAI and Twilio

## Working on Driftwatch

| Folder | What's inside |
| --- | --- |
| [`packages/scanner`](packages/scanner) | Finds Stripe, OpenAI and Twilio usage in a codebase |
| [`packages/providers`](packages/providers) | Finds breaking changes between two versions of an API or SDK |
| [`packages/core`](packages/core) | Matches the two, and the `driftwatch` command |
| [`packages/db`](packages/db) | The database: accounts, watched repos, check history |
| [`packages/auth`](packages/auth) | Sign up, log in and sessions |
| [`packages/fix`](packages/fix) | Writes and verifies fixes for fix pull requests |
| [`packages/watch`](packages/watch) | Repos watched from the website: tokens, reports, email and Slack alerts |
| [`apps/worker`](apps/worker) | Re-checks watched repos after a Stripe release |
| [`apps/web`](apps/web) | The website: landing page, accounts, watched repos |

```bash
pnpm test
pnpm typecheck
pnpm lint
pnpm --filter @driftwatch/web dev   # landing page on localhost:3000
```

Found a line Driftwatch missed, or one it flagged by mistake?
[Open an issue](https://github.com/codemaddy17/driftwatch/issues/new) with the code and both
versions. Those reports are the most useful thing you can send.

## License

[MIT](LICENSE). Driftwatch is not affiliated with Stripe, OpenAI or Twilio.
