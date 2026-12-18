import type Stripe from "stripe";

export function couponCredit(c: Stripe.Coupon, total: number) {
  const off = c.amount_off ?? 0;
  return Math.max(0, total - off);
}

export function defaultSource({ default_source }: Stripe.Customer) {
  return default_source;
}
