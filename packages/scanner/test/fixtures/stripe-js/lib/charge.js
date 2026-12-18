const Stripe = require("stripe");

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

async function refundTotal(chargeId) {
  const charge = await stripe.charges.retrieve(chargeId);
  return charge.amount_refunded;
}

module.exports = { refundTotal };
