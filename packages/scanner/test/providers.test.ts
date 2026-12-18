import { describe, expect, it } from "vitest";
import { normalizeStripeSymbol, stripe } from "../src/providers.ts";

describe("normalizeStripeSymbol", () => {
  it.each([
    // stripe-node <= v17: everything inside declare module 'stripe' { namespace Stripe { ... } }
    ["'stripe'.Stripe.Customer.email", "Customer.email"],
    ["'stripe'.Stripe.Checkout.Session.url", "Checkout.Session.url"],
    ["'stripe'.Stripe.Checkout.SessionCreateParams.LineItem.price", "Checkout.SessionCreateParams.LineItem.price"],
    // ...with plural resource classes
    ["'stripe'.Stripe.CustomersResource.retrieve", "CustomerResource.retrieve"],
    ["'stripe'.Stripe.Checkout.SessionsResource.create", "Checkout.SessionResource.create"],
    ["'stripe'.Stripe.AddressesResource.list", "AddressResource.list"],
    ["'stripe'.Stripe.BalanceResource.retrieve", "BalanceResource.retrieve"],
    // typed events all describe the one Event object
    ["'stripe'.Stripe.CustomerCreatedEvent.type", "Event.type"],
    ["CheckoutSessionCompletedEvent.Data.object", "Event.Data.object"],
    // v18+ names are already canonical
    ["CustomerResource.retrieve", "CustomerResource.retrieve"],
    ["Checkout.Session.url", "Checkout.Session.url"],
    ["EventBase.type", "EventBase.type"],
  ])("%s -> %s", (from, to) => {
    expect(normalizeStripeSymbol(from)).toBe(to);
  });

  it("treats properties typed as resource classes as plumbing", () => {
    expect(stripe.isPlumbing?.("Stripe.Checkout.SessionsResource")).toBe(true);
    expect(stripe.isPlumbing?.("string | null")).toBe(false);
  });
});
