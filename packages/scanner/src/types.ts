/** A provider whose SDK the scanner recognises, keyed by the npm package that ships its types. */
export interface Provider {
  id: string;
  packages: readonly string[];
  /**
   * Namespaces implied by where a declaration file sits inside the package, for SDKs that
   * reuse a type name across sub-packages. Given a path relative to the package root.
   */
  namespaceOf?: (pathInPackage: string) => readonly string[];
}

/**
 * How the code touches the SDK.
 * - `call`: a method on the SDK is called or referenced (`stripe.customers.retrieve`).
 * - `field`: a property of an SDK type is read (`customer.email`, `const { email } = customer`).
 * - `param`: a property is set in an object literal typed by the SDK (`create({ email })`).
 */
export type UsageKind = "call" | "field" | "param";

export interface UsageSite {
  provider: string;
  kind: UsageKind;
  /**
   * The SDK member, qualified by its declaring type and namespaces, e.g.
   * `CustomerResource.retrieve`, `Customer.email`, `CustomerCreateParams.InvoiceSettings.footer`.
   */
  symbol: string;
  /** Path relative to the scanned root, with forward slashes. */
  file: string;
  /** 1-based. */
  line: number;
  /** 1-based, at the start of the member name. */
  column: number;
}

export interface ScanResult {
  root: string;
  filesScanned: number;
  /** Installed SDK version per provider id, for providers with at least one site. */
  sdkVersions: Record<string, string>;
  /** Sorted by file, line, column, kind, symbol. */
  sites: UsageSite[];
}

export interface ScanOptions {
  providers?: readonly Provider[];
}
