/** The parts of Stripe's OpenAPI 3.0 document (openapi/spec3.sdk.json) that change detection reads. */

export interface Schema {
  $ref?: string;
  type?: string;
  format?: string;
  nullable?: boolean;
  enum?: unknown[];
  properties?: Record<string, Schema>;
  required?: string[];
  items?: Schema;
  anyOf?: Schema[];
  oneOf?: Schema[];
  allOf?: Schema[];
  additionalProperties?: boolean | Schema;
  /** Set on top-level API objects (`customer`), not on the shapes nested in them. */
  "x-resourceId"?: string;
  "x-stripeResource"?: { class_name: string; in_package?: string };
  "x-stripeOperations"?: StripeOperation[];
}

export interface StripeOperation {
  method_name: string;
  /** `service` methods live on the client (`stripe.customers.create`). */
  method_on: string;
  method_type?: string;
  operation: string;
  path: string;
}

export interface Parameter {
  name: string;
  in: string;
  required?: boolean;
  schema?: Schema;
}

export interface Operation {
  parameters?: Parameter[];
  requestBody?: { content?: Record<string, { schema?: Schema }> };
}

export interface StripeSpec {
  info: { version: string };
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Record<string, Schema> };
}
