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
| `packages/providers` | Per-provider change adapters |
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

## Roadmap

- [x] Landing page
- [x] Scanner v0: Stripe usage in TS/JS (calls, field reads, request params)
- [ ] Stripe change ingestion: diff OpenAPI spec versions into change records
- [ ] Matcher and `driftwatch check` CLI: end-to-end on a local repo
- [ ] Schema, worker, GitHub App
- [ ] Dashboard, Slack/email alerts
- [ ] Claude impact analysis and patch drafting
- [ ] Verified auto-PRs, OpenAI and Twilio, launch

## License

MIT
