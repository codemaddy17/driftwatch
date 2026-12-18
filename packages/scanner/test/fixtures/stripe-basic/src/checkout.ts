import Stripe from "stripe";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY ?? "");

// Checkout, BillingPortal and FinancialConnections all declare `interface Session`.
export async function checkoutUrl(priceId: string) {
  const session = await stripe.checkout.sessions.create({ mode: "payment", line_items: [{ price: priceId }] });
  return session.url;
}

export function portalUrl(s: Stripe.BillingPortal.Session) {
  return s.url;
}
