# OpenAI and Twilio

Status: design, 2026-12-24. Decisions made autonomously at the owner's request ("start working, finish
asap"); each *call* can be overruled.

## Intent

Driftwatch should find the lines an OpenAI or Twilio SDK upgrade will break, as it does for Stripe, and every
part built on the check (watching, email and Slack alerts, fix pull requests) should work for them too.

## Approach (*call*)

Stripe publishes a versioned API description, and Driftwatch maps its names onto stripe-node's. OpenAI and
Twilio users meet breaking changes through SDK releases, so for them Driftwatch compares the **SDK's own type
declarations**: the installed version against the newest on npm (or `--to`). Both sides are named by the
scanner's `describeDeclaration`, so changes match usage sites with no name mapping. This works for any typed
npm SDK; Stripe keeps its spec-based diff, which is more precise about API versions.

Alternatives: reading OpenAI's and Twilio's OpenAPI specs (needs a name map per SDK and a version map, the work
Stripe needed, twice); diffing SDK changelogs (prose, unreliable).

## What counts as a change (SDK diff)

For every property and method the scanner can report, in both versions:

| change | when | affects |
| --- | --- | --- |
| `operation_removed` | a method is gone | call |
| `field_removed`, `param_removed` | a property is gone | field, param |
| `field_type_changed` | a reader could now get a shape it didn't before: a union member removed, or a non-literal member added | field |
| `param_type_changed` | a union member the code may send is no longer accepted | param |
| `field_now_optional` | a property that was required and non-null can now be missing or null | field |
| `param_now_required` | an optional property became required: calls whose params type reaches it through `extends`/aliases, and properties whose type references it | call, param |

Type text is normalized (whitespace, `Array<X>` vs `X[]`, namespace qualifiers, `import("…")`). When a name has
several declarations that disagree (OpenAI reuses names across resources), only removal is reported for it.

## Providers in the scanner

- `openai` (package `openai`): no namespaces; methods on resource classes are calls.
- `twilio` (package `twilio`): namespaces from `lib/rest/<product>/<version>/`; public class properties count as
  fields (Twilio declares response fields on `…Instance` classes); `_`-prefixed and non-public members are
  plumbing.

## Check, CLI and everything after it

- `check(root, { provider })`: `stripe` as today; `openai`/`twilio` use the SDK diff with `from`/`to` versions as
  tags. `CheckResult.provider` becomes the provider id. Without `provider`, the only provider the repo uses; if it
  uses several, an error naming them.
- CLI: `driftwatch check --provider <id>`, and `driftwatch providers <path>` listing the providers a repo uses.
- Reports: `provider` sent and stored (`reports.provider`, default `stripe`); the "seen before" rule and the account
  page work per provider; tags may be `vN` (Stripe) or a semver version.
- Action: checks each provider the repo uses (input `providers`, default all found); fix PR branch
  `driftwatch/<provider>-<tag>`; the fixer's prompt names the provider.
- Copy: README, landing page and account page stop saying Stripe-only where it's no longer true.

## Testing

Synthetic SDK packages (tiny `.d.ts` files under a temp `node_modules`) pin every diff rule; scanner tests with
the real `openai` and `twilio` packages; a real-data run diffing OpenAI 6 → 7 and Twilio 5 → 6 on a sample app.
