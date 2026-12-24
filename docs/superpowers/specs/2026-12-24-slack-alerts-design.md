# Slack alerts

Status: short design, 2026-12-24. Made autonomously at the owner's request ("work further, don't ask").

**Intent.** Alerts about new breakage also reach a Slack channel, the roadmap item after email.

**Design (all calls).**
- One Slack incoming-webhook URL per account, stored on `users.slack_webhook` (`ALTER TABLE … ADD COLUMN IF
  NOT EXISTS`). Alerts for every watched repo go to email *and* Slack; one failing doesn't stop the other.
- Only `https://hooks.slack.com/services/…` URLs (≤ 300 chars) are accepted, so the server can't be pointed at
  other hosts (no SSRF).
- Saving posts a test message; the URL is saved only if Slack answers 200. Disconnect clears it.
- The page never shows the saved URL again: only "Connected to Slack" and the last 4 characters.
- Alert text matches the email: repo, versions, up to 20 `file:line detail` lines, link to the account page.
- Privacy page: when you connect Slack, alerts and the webhook URL are stored and sent to Slack.

**Approaches.** Per-account webhook (picked: one paste, covers every repo) vs per-repo webhook (more setup;
can come later by adding a column on `watches`) vs a Slack app with OAuth (needs a registered Slack app and a
public install flow, far more than a webhook).

**Also.** `removeWatch` ignores a non-numeric id instead of throwing (deferred minor from PR #12).
