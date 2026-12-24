# Pull requests with a tested fix

Status: design, 2026-12-24. Decisions made autonomously at the owner's request ("go ahead, don't ask"); each
*call* can be overruled.

## Intent

When Driftwatch finds lines a Stripe update will break, it should also offer the fix: a pull request that
changes those lines, verified by the repo's own tests, on a separate branch that a person reviews and merges.
This is the roadmap's "Pull requests with a tested fix, never pushed to your default branch."

## Goals

- Opt-in, in the existing GitHub Action: `fix: true` plus the user's own `anthropic-api-key` secret.
- For each affected file, Claude proposes small find/replace edits that make the code work with **both** the
  current and the target Stripe version, so the PR can merge before the SDK upgrade. Where that isn't
  possible it says so, and the line is listed for a person instead of guessed at.
- Verification before any PR: (1) the edits apply cleanly; (2) a fresh `driftwatch check` finds no breakage
  that wasn't there before, and the PR reports which findings are now gone; (3) the user's `test-command`, if
  set, passes. If any step fails, every file is restored and no PR is opened.
- The PR goes to a new branch `driftwatch/stripe-<toTag>`. Driftwatch never pushes to the default branch and
  never force-pushes. If that branch already exists, it does nothing (one PR per Stripe version).

## Non-goals

- Bumping the `stripe` package itself (needs a tag → SDK version map; a later step).
- Fixing code the scan can't see, or changes in meaning.
- Running on Driftwatch's servers. The website is not involved.

## Anti-goals

- Driftwatch's site receiving code. Code goes only from the user's CI to Anthropic, with the user's own key,
  and only when they turn `fix` on. The privacy page says so.
- A PR whose tests weren't run without saying so: the PR body states exactly which checks ran.
- Edits outside the files that have findings.

## Approaches

1. **Fix inside the Action with the user's key (picked, *call*).** Code never leaves their CI except to
   Anthropic under their own account; tests run where dependencies are installed; the default
   `GITHUB_TOKEN` opens the PR. Cost: users add a secret and grant `contents`/`pull-requests: write`.
2. **Fix on Driftwatch's servers via a GitHub App.** Breaks the "never receives your code" promise and needs
   our own API spend and an app install.
3. **Rule-based fixes without a model.** Safe for "param removed" (delete it) but most changes (type changed,
   newly required, field moved) need judgment; would cover too little.

## Design

- New package `@driftwatch/fix`:
  - `applyEdits(content, edits)`: each `find` must occur exactly once in the file as edited so far.
  - `claudeFixer({ apiKey, model })`: one request per file to `client.beta.messages.parse` with
    `betaZodOutputFormat` (schema: `fixable`, `reason`, `edits[{find, replace}]`, `explanation`), model
    `claude-opus-5-5` by default (*call*), adaptive thinking, effort `high`, server-side refusal fallbacks
    (`fallbacks: "default"`). A refusal or unparsed output is treated as "can't fix this file".
  - `fixRepo({ root, result, fixer, recheck, runTests })`: groups findings by file, skips files over 200 KB
    or outside `root` (*call*), applies edits, runs verification, restores on failure, and returns the PR body.
  - `cli.ts`: `driftwatch-fix <path> --result <check.json> [--test "<cmd>"] --out <dir>`; exit 0 fixed, 1
    nothing fixed, 3 verification failed (files restored), 2 error.
- `action.yml`: new inputs `fix` (default `false`), `anthropic-api-key`, `test-command`, `model`. When `fix` is
  on and the check found breakage: run the CLI, and if it fixed something, commit as `github-actions[bot]`,
  push `HEAD:refs/heads/driftwatch/stripe-<toTag>` and `gh pr create`. Needs workflow permissions
  `contents: write` and `pull-requests: write`, and the repo setting that lets Actions create PRs.
- The workflow shown on the account page gains the commented-out lines to turn fixing on.
- Privacy page and README explain what is sent where.

## Testing

- Unit: `applyEdits` (unique match, missing, ambiguous, sequential); `fixRepo` with a fake fixer and fake
  recheck/tests: success, a file the fixer can't fix (listed for a person), new breakage → restore, failing
  tests → restore, path outside root refused, nothing fixable → status `nothing`; PR body lists checks run.
- `claudeFixer`: request shape (model, fallbacks, structured output) against a stubbed client; a refusal or
  unparsed output becomes `fixable: false`.
- End to end with a real model only if credentials are available locally; otherwise documented as untested.
