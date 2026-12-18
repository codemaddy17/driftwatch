# Driftwatch

**Know when a third-party API change actually breaks *your* code.**

Dependabot tells you a version changed. Driftwatch tells you that Stripe removed a field, and that `billing/webhooks.ts:42` reads it. Then it opens a fix PR that passes your tests.

> Status: early development. Stripe, OpenAI and Twilio come first.

## How it works

1. **Scan.** Connect a GitHub repo. Driftwatch type-checks it and records which SDK methods you call, which response fields you read and which request params you send, down to the line.
2. **Watch.** Provider OpenAPI specs, changelogs, SDK releases and deprecation notices are ingested and normalised into change records.
3. **Match.** Each change is matched against your usage sites. Changes that don't touch your code are filtered out.
4. **Explain.** Claude judges the impact, rates the magnitude, and drafts a patch.
5. **Fix.** If the patch passes your test suite in a sandbox, Driftwatch opens a PR. It never pushes to your default branch.

## Repository layout

| Path | Purpose |
| --- | --- |
| `apps/web` | Next.js marketing site and dashboard |
| `apps/worker` | Background jobs: scan, ingest, analyse, open PRs |
| `packages/scanner` | SDK usage extractor (TypeScript type checker for TS/JS) |
| `packages/providers` | Per-provider change detection (Stripe OpenAPI diffs) |
| `packages/core` | Matching, `check()` and the `driftwatch` CLI |
| `packages/analyzer` | Claude-powered impact analysis and patching |
| `packages/db` | Postgres schema and migrations |
| `packages/ui` | Design tokens and shared components |

## Local development

```bash
cp .env.example .env
docker compose up -d      # Postgres + Redis
pnpm install
pnpm dev
```

## Try it on a repo

```bash
pnpm --filter @driftwatch/core driftwatch check /path/to/your/app
```

```
Stripe v2442 (2026-08-26.dahlia) -> v2608 (2026-12-16.endive)
stripe@22.6.2, 11 usage sites in /path/to/your/app

65 breaking changes upstream; 2 reach this code (2 lines):

  param removed: POST /v1/payment_intents: payment_method_types is no longer accepted
    src/payments.ts:9:5  PaymentIntentCreateParams.payment_method_types

  param type changed: POST /v1/subscriptions/{subscription_exposed_id}: billing_cycle_anchor changed type: string -> object
    src/payments.ts:16:56  SubscriptionUpdateParams.billing_cycle_anchor
```

`--from` defaults to the spec version your installed `stripe` package was built from (for
stripe-node before v18, the last spec for the API version it pins), `--to` to the latest. Exit status is 1 when anything is affected, so it can gate CI. The repo's
dependencies must be installed.

## Roadmap

- [x] Landing page
- [x] Scanner v0: Stripe usage in TS/JS (calls, field reads, request params)
- [x] Stripe change detection: diff OpenAPI spec versions into change records
- [x] Matcher and `driftwatch check` CLI: end-to-end on a local repo
- [ ] Schema, worker, GitHub App
- [ ] Dashboard, Slack/email alerts
- [ ] Claude impact analysis and patch drafting
- [ ] Verified auto-PRs, OpenAI and Twilio, launch

## License

MIT
