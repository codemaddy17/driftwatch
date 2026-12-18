import generated from "./sdk-methods.generated.json" with { type: "json" };

export interface SdkMethod {
  /** e.g. `CustomerResource.deleteSource` */
  symbol: string;
  verb: string;
  /** Path with each path parameter replaced by `{}`, e.g. `/v1/customers/{}/sources/{}`. */
  path: string;
  /** Params type, e.g. `CustomerDeleteSourceParams`, or null when the method takes none. */
  params: string | null;
}

export const stripeSdkMethods: { sdkVersion: string; specTag: string; methods: SdkMethod[] } = generated;

/** `GET /v1/customers/{customer}` -> `GET /v1/customers/{}`, the key SDK methods are stored under. */
export function operationKey(verb: string, specPath: string): string {
  return `${verb.toUpperCase()} ${specPath.replace(/\{[^}]+\}/g, "{}")}`;
}
