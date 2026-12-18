/** Which kind of scanner usage site a change can break. Mirrors the scanner's UsageKind. */
export type AffectedUsage = "call" | "field" | "param";

export type ChangeKind =
  /** A response field no longer exists. */
  | "field_removed"
  /** A response field's type changed shape (e.g. string to object). */
  | "field_type_changed"
  /** A response field that was always present and non-null may now be null or missing. */
  | "field_now_optional"
  /** A request param no longer exists. */
  | "param_removed"
  /** A request param's type changed shape. */
  | "param_type_changed"
  /** A request param is now required: every call that omits it breaks. */
  | "param_now_required"
  /** An SDK method's operation no longer exists. */
  | "operation_removed";

export interface Change {
  provider: string;
  kind: ChangeKind;
  /** The scanner usage kind this change can break. */
  affects: AffectedUsage;
  /**
   * SDK symbols, in the scanner's vocabulary, whose usage sites this change hits:
   * `Customer.default_source`, `CustomerCreateParams.email`, `CustomerResource.create`.
   */
  symbols: string[];
  /** Where it is in the spec, for people: `customer.default_source`, `POST /v1/customers: email`. */
  location: string;
  /** What changed, for people. */
  detail: string;
}
