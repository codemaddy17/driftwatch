# @driftwatch/scanner

Finds where a TypeScript or JavaScript codebase uses a provider SDK, down to the line.

```bash
pnpm --filter @driftwatch/scanner scan path/to/repo
```

```json
{ "provider": "stripe", "kind": "field", "symbol": "Customer.email", "file": "src/billing.ts", "line": 8, "column": 19 }
```

| kind | means | example |
| --- | --- | --- |
| `call` | an SDK method is called or referenced | `stripe.customers.retrieve(id)` → `CustomerResource.retrieve` |
| `field` | a property of an SDK type is read | `customer.email`, `const { email } = customer` → `Customer.email` |
| `param` | a property is set in an object literal typed by the SDK | `create({ email })` → `CustomerCreateParams.email` |

## How it works

The TypeScript type checker resolves each property access, destructuring and object literal
to the declaration it refers to. If that declaration lives in a provider's package (`stripe`,
`openai` or `twilio`), it is a usage site. Look-alike fields on the app's own types are never reported.

Symbols are named after the SDK's own declarations, which Stripe generates from its OpenAPI
spec. `Customer.email` corresponds to the `email` property of the `customer` schema.

stripe-node has had two type layouts. Up to v17 everything sits inside
`declare module 'stripe' { namespace Stripe { ... } }`, with plural resource classes
(`CustomersResource`). v18+ generates one file per resource (`CustomerResource`). Symbols are
normalised to the v18+ names, and the ~200 typed events (`CustomerCreatedEvent.type`) collapse to
`Event.type`, so changes match code on any SDK version.

The scanner pins `typescript@~5.9`. TypeScript 7 replaced the in-process compiler API that this
relies on.

## Limits

- The repo's dependencies must be installed, since SDK types come from `node_modules`. Imports that
  don't resolve are listed in `unresolvedImports`. Usage behind them is invisible, for example a
  shared Stripe client imported from an uninstalled workspace package.
- Values typed `any` aren't tracked, for example an untyped `JSON.parse(req.body)` webhook payload.
  Code that casts to an SDK type (`event.data.object as Stripe.Invoice`) is tracked.
- Only the root `tsconfig.json` is used. Solution-style configs, and repos without one, fall back
  to scanning every source file under the root. Monorepos with several tsconfigs are not handled yet.
- TS/JS only. Other languages will need a separate extractor.

## OpenAI and Twilio

- OpenAI: methods on resource classes are calls, interface properties are fields and params, and resource
  accessors (`openai.chat`, `beta.chat`) count as fields, so a resource that moves is caught. The SDK's
  bundled `_vendor` code and `internal` folder are left out.
- Twilio: response fields live on `…Instance` classes, so public class properties count; `_`-prefixed
  members are internals. Type names repeat across products, so symbols are qualified by
  `lib/rest/<product>/<version>/`: `api.v2010.MessageInstance.sid`.
