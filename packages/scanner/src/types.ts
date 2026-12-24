/** A provider whose SDK the scanner recognises, keyed by the npm package that ships its types. */
export interface Provider {
  id: string;
  packages: readonly string[];
  /**
   * Namespaces implied by where a declaration file sits inside the package, for SDKs that
   * reuse a type name across sub-packages. Given a path relative to the package root.
   */
  namespaceOf?: (pathInPackage: string) => readonly string[];
  /** Rewrites a qualified symbol into the provider's canonical spelling. */
  normalize?: (symbol: string) => string;
  /** True for a property, given its declared type's text, that is SDK plumbing rather than API data. */
  isPlumbing?: (typeText: string) => boolean;
  /** True for a file, by its path inside the package, that holds SDK internals rather than API surface. */
  isInternalPath?: (pathInPackage: string) => boolean;
  /** True for a member name that is SDK internals rather than API surface. */
  isInternal?: (name: string) => boolean;
  /**
   * Count public properties declared on classes as API data. Off by default: most SDKs put plumbing
   * on classes (`Stripe#customers`), but some declare response fields there (Twilio's `MessageInstance`).
   */
  classProperties?: boolean;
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
  /**
   * Module specifiers imported by scanned code that didn't resolve to typed code, sorted.
   * Values from them are `any`, so SDK usage reached through them can't be seen: usually
   * dependencies (or workspace packages) that aren't installed.
   */
  unresolvedImports: string[];
}

export interface ScanOptions {
  providers?: readonly Provider[];
}
