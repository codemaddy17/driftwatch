// Same field names as Stripe objects, but not Stripe types: must not be reported.
interface LocalCustomer {
  email: string;
  default_source: string | null;
}

export function localEmail(c: LocalCustomer) {
  const { default_source } = c;
  return c.email + (default_source ?? "");
}
