# Watching repos from the website

Status: design, 2026-12-24. Decisions below were made autonomously at the owner's request
("everything is a yes"); each one marked *call* can be overruled.

## Intent

Signed-in users should be able to watch their repos from driftwatch's website and get an email when a
Stripe release breaks a line they haven't been told about. Today watching only works with the local
worker (`apps/worker`), and the account page says so. This is the roadmap's "GitHub App, with email and
Slack alerts" item, narrowed to what keeps Driftwatch's promises.

## Goals

- A signed-in user adds a repo on the account page and gets a token plus a ready-to-paste workflow.
- A GitHub Action runs `driftwatch check` in the user's own CI, on a daily schedule and on pushes, and
  sends the result to the site.
- The account page lists each watched repo with its latest result: Stripe versions, when it was last
  checked, and every affected line (file, line, what changed).
- An email goes to the owner when a report contains breakage the previous report didn't. Same rule as
  the worker: a finding is the same if its change kind, symbol and file match.
- The privacy page, landing page and README say exactly what the site receives.

## Non-goals (this round)

- Slack alerts. Email first; Slack is the next item.
- Pull requests with fixes.
- Re-checking the instant Stripe ships. The daily schedule catches a release within a day.
- GitHub sign-in or a registered GitHub App.

## Anti-goals

- The site receiving source code. It receives only what `driftwatch check --json` prints: versions,
  counts, and per affected line its path, position, Stripe symbol and change description.
- Running anyone's code on our servers.
- Report tokens in URLs or logs. Only their sha256 is stored, as with sessions.
- Emails that repeat breakage the user has already been told about.

## Approaches considered

1. **GitHub Action that reports to the site (picked, *call*).** The check runs where the user's dependencies
   are already installed. No untrusted code on our side and no clone of their code. Trade-off: users add a
   workflow file and a secret, and re-checks follow their schedule.
2. **Hosted GitHub App that clones repos and checks them on our side.** Works with no setup, but breaks
   "your code never leaves your machine" (landing and privacy pages). It also has to install each repo's
   dependencies to get types, which runs untrusted install scripts. Vercel functions are also a poor fit
   for multi-minute TypeScript scans.
3. **The same as 2, but inside Vercel Sandbox.** Fixes the untrusted-code risk but not the privacy promise,
   and costs money per check.

## Design

### Data (packages/db)

New tables, separate from the worker's local `repos`/`runs`/`findings`, which are keyed by local path and
have no owner:

- `watches(id, user_id → users ON DELETE CASCADE, name, token_hash UNIQUE, created_at)`
- `reports(id, watch_id → watches ON DELETE CASCADE, from_tag, to_tag, upstream_changes, sites,
  unresolved, findings jsonb, created_at)`, indexed by `(watch_id, id DESC)`.

Store methods: `addWatch`, `listWatches(userId)` (each with its latest report), `watchForToken`, `removeWatch(userId, id)`,
`saveReport`, `lastReport`. `deleteUser` already cascades. `unseen()` moves from the worker into
`@driftwatch/db` so the worker and the site share the rule.

### Service (new packages/watch)

`createWatches(store, { appUrl, send, now })`:

- `add(userId, name)`: name is `owner/repo`-like, 1–100 chars of `[A-Za-z0-9._/-]` (*call*). At most 20
  per user (*call*). Returns the watch and a token shown once: `dw_` + 32 random bytes, base64url.
- `list(userId)`, `remove(userId, id)`: a user only ever sees or deletes their own watches.
- `ingest(token, body)`: looks up the token, rate-limits to 30 reports per hour per watch (*call*), parses
  the body as untrusted JSON into the stored shape, saves it, and emails the owner if there are new
  findings. A failed email is logged and doesn't fail the report. Limits: 1 MB body, 2,000 findings,
  string fields capped (*call*).

The parser accepts exactly `driftwatch check --json` output (CheckResult: `from.tag`, `to.tag`,
`upstreamChanges`, `sitesScanned`, `unresolvedImports`, `findings[].change{kind,symbols,detail}`,
`findings[].sites[]{file,line,column}`) and flattens it like the worker's `toRun`. `root` and
`sdkVersion` aren't stored.

### HTTP (apps/web)

`POST /api/report` with `Authorization: Bearer <token>` and the JSON body. Replies `200 {ok, newFindings,
total}`, `401` for an unknown token, `400` for a body that doesn't parse, `413` when the body is too big, `429`
when rate-limited. `lib/session.ts` builds both services over the one store.

### Account page

A "Your repos" section above the account controls:

- "Watch a repo" form with a name field. After submitting, the page shows the token once, with two steps:
  add it as the `DRIFTWATCH_TOKEN` repo secret, and commit the workflow below.
- One row per watch: name, last report time, versions, number of affected lines and the lines themselves,
  "waiting for the first report" until one arrives, and a Remove button.

### The Action (action.yml at the repo root)

A composite action used as `codemaddy17/driftwatch@main` (*call*: there are no release tags yet).
Inputs are `token` (required), `path` (default `.`), `url` (default the production site) and `fail-on-breakage`
(default `false`). Steps:

1. Set up Node 24.
2. In the action's own folder, install only `@driftwatch/core` and what it depends on, with `--ignore-scripts`.
3. Run `driftwatch check <path> --json` into a temp file. Exit code 2 fails the step with the error.
4. Print a short summary to the log, then POST the file to `<url>/api/report`.
5. Fail if `fail-on-breakage` is set and something is affected.

The workflow shown on the account page runs daily, on pushes to the default branch, and by hand. It
checks out the repo, installs the repo's dependencies (`npm ci --ignore-scripts`, with a comment to use
their own package manager), then runs the action.

### Copy changes

- Privacy page "Your code": with the Action, the check runs in your GitHub Actions job. We receive the
  results only: Stripe versions, counts, and for each affected line its path, line and the Stripe change.
- Landing "never leaves your machine" stays true. README gets a "Watch from the website" section; the
  roadmap item becomes "GitHub Action and email alerts" (done), with Slack listed separately.

## Testing

- `packages/db`: the new store methods, including per-user isolation and cascade on delete.
- `packages/watch`: token auth, parsing (good, malformed, oversized), new-finding detection across
  reports, one email only for new findings, email failure tolerated, rate limit, 20-watch cap, removal.
- End to end, locally: the web dev server on the built-in database, add a watch, run the CLI on the core
  test fixture, POST the result with curl, and see it on the account page.

## Left to the builder

Exact UI copy and styling (follow `Account.module.css`), how the token reveal is styled, and log wording
in the Action.
