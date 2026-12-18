import Stripe from "stripe";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY ?? "");

export async function setFooter(id: string, footer: string) {
  await stripe.customers.update(id, {
    invoice_settings: { footer },
  });
}

export function currency(c: Stripe.Coupon) {
  return c["currency"];
}
