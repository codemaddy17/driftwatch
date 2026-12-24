# @driftwatch/providers

Turns two versions of a provider's API spec (Stripe) or SDK (OpenAI, Twilio) into a list of changes that can break existing
code, keyed by the same SDK symbols `@driftwatch/scanner` reports. A change matches a usage
site when one of `change.symbols` equals `site.symbol` and `change.affects` equals `site.kind`.

```bash
pnpm --filter @driftwatch/providers stripe-diff v2516 v2517
```

```
param_removed        PaymentIntentCreateParams.payment_method_types
                     POST /v1/payment_intents: payment_method_types is no longer accepted
param_type_changed   SubscriptionUpdateParams.billing_cycle_anchor
                     POST /v1/subscriptions/{subscription_exposed_id}: billing_cycle_anchor changed type: string -> object
```

## Stripe

Specs come from release tags of [stripe/openapi](https://github.com/stripe/openapi)
(`openapi/spec3.sdk.json`), cached on disk under the OS temp dir.

| kind | affects | meaning |
| --- | --- | --- |
| `field_removed` | field | a response field is gone (members of a removed object aren't listed again) |
| `field_type_changed` | field | a response field changed shape; becoming expandable doesn't count |
| `field_now_optional` | field | an always-present, non-null field may now be null or missing |
| `param_removed` | param | a request param is no longer accepted |
| `param_type_changed` | param | a request param changed shape |
| `param_now_required` | call / param | top level: every call breaks; nested: calls that send the parent object |
| `operation_removed` | call | the SDK method's endpoint is gone |

Additions are never changes.

### Naming

Spec names have to become the names stripe-node gives the same things:

- Top-level objects use `x-stripeResource` (`Checkout.Session`). Nested objects are named after
  the property holding them, singular for array items (`line_items` → `LineItem`,
  `tax_id_data` → `TaxIdDatum`).
- Addresses, date ranges, pagination and event fields are declared once in the SDK
  (`AddressParam`, `RangeQueryParam`, `PaginationParams`, `EventBase`), so those changes also
  carry that shared symbol.
- Method names and params types don't follow the spec's `x-stripeOperations` (the spec files
  the customer-source delete under `BankAccount.delete`; the SDK method is
  `CustomerResource.deleteSource`). They come from
  [`sdk-methods.generated.json`](src/stripe/sdk-methods.generated.json), which is generated from
  the pinned `stripe` package and joined to the spec by HTTP verb and path.

`pnpm --filter @driftwatch/providers check-symbols` checks this against the pinned SDK's type
declarations, for the spec tag the SDK was generated from. On stripe@23.3.0 / v2602 it finds
all 557 operations, all 11,788 params and 9,917 of 9,918 fields. The one miss,
`Invoice.subscription`, is a legacy field the SDK no longer declares.

After bumping the `stripe` devDependency, run `gen-stripe-methods`, then `check-symbols`.

## OpenAI and Twilio: SDK diffs

OpenAI and Twilio users meet breaking changes through SDK releases, so for them Driftwatch compares the
SDK's own type declarations: the installed version against another published one, downloaded from npm and
cached under the OS temp dir. Both sides are named with the scanner's `describeDeclaration`, so changes
match usage sites without a name map.

| kind | affects | meaning |
| --- | --- | --- |
| `operation_removed` | call | a method is gone |
| `field_removed` | field | a property of a response type is gone |
| `param_removed` | param | a property of a request type (`…Params`, `…Param`, `…Options`) is gone |
| `field_type_changed` | field | a response property can now hold a shape it couldn't, or lost one it had |
| `param_type_changed` | param | a request property no longer accepts a value it did |
| `field_now_optional` | field | a required, non-null property may now be missing or null |
| `param_now_required` | call / param | an optional property became required |

Spellings of the same type are equal (`Array<X>` and `X[]`, `Shared.Meta` and `Meta`). When several
declarations share a name and disagree, only removal is reported for it.
