import Stripe from "stripe";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY ?? "");

export async function customerEmail(id: string) {
  const customer = await stripe.customers.retrieve(id);
  if (customer.deleted) return null;
  return customer.email;
}

export async function createCustomer(email: string) {
  return stripe.customers.create({ email, name: "Ada" });
}
