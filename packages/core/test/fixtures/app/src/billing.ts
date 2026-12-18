import Stripe from "stripe";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY ?? "");

export async function signUp(email: string) {
  const customer = await stripe.customers.create({ email });
  return customer.email;
}

export function discount(c: Stripe.Coupon) {
  return c.percent_off ?? 0;
}
