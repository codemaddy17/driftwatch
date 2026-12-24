import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { defaultProviders } from "./providers.ts";
import type { Provider, ScanOptions, ScanResult, UsageKind, UsageSite } from "./types.ts";

const SOURCE_EXT = /\.(?:[cm]?[jt]s|[jt]sx)$/;
const SKIP_DIRS = new Set(["node_modules", ".git", ".next", "dist", "build", "out", "coverage"]);

/**
 * Finds every place the code under `root` uses a known provider SDK.
 *
 * Uses the TypeScript type checker, so a field read is attributed to the SDK only when the
 * value's type really comes from the SDK's declarations. The SDK must be installed under
 * `root` (or an ancestor) for its types to resolve; unresolved code yields no sites.
 */
export function scan(root: string, options: ScanOptions = {}): ScanResult {
  const providers = options.providers ?? defaultProviders;
  const absRoot = fs.realpathSync(path.resolve(root));
  const program = createProgram(absRoot);
  const checker = program.getTypeChecker();
  const owner = providerLookup(providers);
  const versions = new VersionLookup();

  const seen = new Set<string>();
  const sites: UsageSite[] = [];
  const sdkVersions: Record<string, string> = {};
  const unresolved = new Set<string>();
  let filesScanned = 0;

  for (const sf of program.getSourceFiles()) {
    if (sf.isDeclarationFile || !isInside(absRoot, sf.fileName) || /[\\/]node_modules[\\/]/.test(sf.fileName)) {
      continue;
    }
    filesScanned++;
    const file = path.relative(absRoot, sf.fileName).split(path.sep).join("/");

    const report = (at: ts.Node, symbol: ts.Symbol | undefined, written: boolean) => {
      for (const decl of symbol?.declarations ?? []) {
        const declFile = decl.getSourceFile().fileName;
        const described = describe(decl, owner);
        if (!described) continue;
        const { provider, member } = described;
        const kind: UsageKind = member === "method" ? "call" : written ? "param" : "field";
        const { line, character } = sf.getLineAndCharacterOfPosition(at.getStart(sf));
        const site: UsageSite = {
          provider: provider.id,
          kind,
          symbol: described.symbol,
          file,
          line: line + 1,
          column: character + 1,
        };
        const key = `${site.line}:${site.column}:${site.kind}:${site.symbol}`;
        if (seen.has(file + key)) continue;
        seen.add(file + key);
        sites.push(site);
        const version = versions.of(declFile);
        if (version && !sdkVersions[provider.id]) sdkVersions[provider.id] = version;
      }
    };

    const visit = (node: ts.Node): void => {
      const specifier = moduleSpecifierOf(node);
      if (specifier && !ASSET.test(specifier.text) && !checker.getSymbolAtLocation(specifier)) {
        unresolved.add(specifier.text);
      }
      if (ts.isPropertyAccessExpression(node)) {
        report(node.name, checker.getSymbolAtLocation(node.name), false);
      } else if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression)) {
        report(node.argumentExpression, checker.getSymbolAtLocation(node.argumentExpression), false);
      } else if (ts.isObjectBindingPattern(node)) {
        const type = checker.getTypeAtLocation(node);
        for (const el of node.elements) {
          const nameNode = el.propertyName ?? el.name;
          const name = staticName(nameNode);
          if (name === undefined) continue;
          for (const prop of propertiesNamed(checker, type, name)) report(nameNode, prop, false);
        }
      } else if (ts.isObjectLiteralExpression(node)) {
        const contextual = checker.getContextualType(node);
        if (contextual) {
          for (const member of node.properties) {
            if (!member.name) continue;
            const name = staticName(member.name);
            if (name === undefined) continue;
            for (const prop of propertiesNamed(checker, contextual, name)) report(member.name, prop, true);
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }

  sites.sort(
    (a, b) =>
      cmp(a.file, b.file) || a.line - b.line || a.column - b.column || cmp(a.kind, b.kind) || cmp(a.symbol, b.symbol),
  );
  return { root: absRoot, filesScanned, sdkVersions, sites, unresolvedImports: [...unresolved].sort() };
}

const ASSET = /\.(?:css|scss|sass|less|svg|png|jpe?g|gif|webp|avif|ico|woff2?|ttf|otf|md|mdx|html|txt|wasm)(?:\?.*)?$/;

/** The string naming a module in `import`/`export ... from`, `require()` or `import()`. */
function moduleSpecifierOf(node: ts.Node): ts.StringLiteralLike | undefined {
  if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) {
    return ts.isStringLiteralLike(node.moduleSpecifier) ? node.moduleSpecifier : undefined;
  }
  if (
    ts.isCallExpression(node) &&
    (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
      (ts.isIdentifier(node.expression) && node.expression.text === "require")) &&
    node.arguments.length === 1 &&
    ts.isStringLiteralLike(node.arguments[0]!)
  ) {
    return node.arguments[0];
  }
  return undefined;
}

function createProgram(root: string): ts.Program {
  const configPath = path.join(root, "tsconfig.json");
  if (fs.existsSync(configPath)) {
    const parsed = ts.getParsedCommandLineOfConfigFile(
      configPath,
      { noEmit: true },
      { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} },
    );
    // A solution-style tsconfig ("files": [] plus references) lists no files: fall back to a walk.
    if (parsed && parsed.fileNames.length > 0) {
      return ts.createProgram({ rootNames: parsed.fileNames, options: parsed.options });
    }
  }
  return ts.createProgram({
    rootNames: walk(root),
    options: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      allowJs: true,
      jsx: ts.JsxEmit.Preserve,
      noEmit: true,
      skipLibCheck: true,
    },
  });
}

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walk(path.join(dir, entry.name), out);
    } else if (entry.isFile() && SOURCE_EXT.test(entry.name) && !entry.name.endsWith(".d.ts")) {
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

/** Maps a declaration file to the provider whose package it belongs to, by its innermost node_modules segment. */
function providerLookup(providers: readonly Provider[]) {
  const byPackage = new Map<string, Provider>();
  for (const p of providers) for (const pkg of p.packages) byPackage.set(pkg, p);
  return (fileName: string): { provider: Provider; pathInPackage: string } | undefined => {
    const parts = fileName.split(/[\\/]/);
    const i = parts.lastIndexOf("node_modules");
    if (i < 0) return undefined;
    const first = parts[i + 1];
    const scoped = first?.startsWith("@") ?? false;
    const name = scoped ? `${first}/${parts[i + 2]}` : first;
    const provider = name ? byPackage.get(name) : undefined;
    if (!provider) return undefined;
    return { provider, pathInPackage: parts.slice(i + (scoped ? 3 : 2)).join("/") };
  };
}

/** Prefixes `name` with `namespaces` unless the declaration already sits inside them. */
function withNamespaces(namespaces: readonly string[], name: string): string {
  if (namespaces.length === 0) return name;
  const prefix = namespaces.join(".");
  return name.startsWith(`${prefix}.`) ? name : `${prefix}.${name}`;
}

export interface DescribedDeclaration {
  provider: Provider;
  /** The name the scanner reports for this member, e.g. `Checkout.Session.url`. */
  symbol: string;
  member: "method" | "property";
}

/**
 * Names an SDK declaration the way `scan` reports it, or returns undefined when it is not a
 * provider's API surface. Exposed so other packages can enumerate an SDK's symbols.
 */
export function describeDeclaration(
  decl: ts.Declaration,
  providers: readonly Provider[] = defaultProviders,
): DescribedDeclaration | undefined {
  return describe(decl, providerLookup(providers));
}

function describe(decl: ts.Declaration, owner: ReturnType<typeof providerLookup>): DescribedDeclaration | undefined {
  const owned = owner(decl.getSourceFile().fileName);
  if (!owned) return undefined;
  // Methods are calls. Properties count only on data shapes (interfaces), not on SDK classes:
  // class properties such as `Stripe#customers` are plumbing, not API surface.
  const { provider, pathInPackage } = owned;
  if (provider.isInternalPath?.(pathInPackage)) return undefined;
  const classProperty = provider.classProperties === true && ts.isPropertyDeclaration(decl) && isPublic(decl);
  const member =
    ts.isMethodDeclaration(decl) || ts.isMethodSignature(decl)
      ? "method"
      : ts.isPropertySignature(decl) || classProperty
        ? "property"
        : undefined;
  if (!member) return undefined;
  const name = ts.getNameOfDeclaration(decl)?.getText();
  if (name && provider.isInternal?.(name)) return undefined;
  if ((ts.isPropertySignature(decl) || ts.isPropertyDeclaration(decl)) && decl.type && provider.isPlumbing?.(decl.type.getText())) {
    return undefined;
  }
  const qualified = withNamespaces(provider.namespaceOf?.(pathInPackage) ?? [], qualifiedName(decl));
  return { provider, member, symbol: provider.normalize?.(qualified) ?? qualified };
}

function isPublic(decl: ts.PropertyDeclaration): boolean {
  if (ts.isPrivateIdentifier(decl.name)) return false;
  const flags = ts.getCombinedModifierFlags(decl);
  return (flags & (ts.ModifierFlags.Private | ts.ModifierFlags.Protected | ts.ModifierFlags.Static)) === 0;
}

function qualifiedName(decl: ts.Declaration): string {
  const parts: string[] = [];
  const own = ts.getNameOfDeclaration(decl);
  if (own) parts.push(own.getText());
  for (let n: ts.Node = decl.parent; !ts.isSourceFile(n); n = n.parent) {
    if (
      (ts.isInterfaceDeclaration(n) ||
        ts.isClassDeclaration(n) ||
        ts.isModuleDeclaration(n) ||
        ts.isTypeAliasDeclaration(n)) &&
      n.name
    ) {
      // `declare module 'stripe'` is named by a string literal: keep its text, quotes included,
      // so providers can recognise and strip it.
      parts.push(n.name.getText());
    }
  }
  return parts.reverse().join(".");
}

function propertiesNamed(checker: ts.TypeChecker, type: ts.Type, name: string): ts.Symbol[] {
  const t = checker.getNonNullableType(type);
  const members = t.isUnion() ? t.types : [t];
  const out: ts.Symbol[] = [];
  for (const m of members) {
    const prop = checker.getPropertyOfType(m, name);
    if (prop && !out.includes(prop)) out.push(prop);
  }
  return out;
}

function staticName(node: ts.Node): string | undefined {
  if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node)) return node.text;
  if (ts.isStringLiteralLike(node) || ts.isNumericLiteral(node)) return node.text;
  return undefined;
}

/** Finds the version of the package that owns a declaration file, from its nearest package.json. */
class VersionLookup {
  private cache = new Map<string, string | undefined>();

  of(fileName: string): string | undefined {
    // Climb to the package root: node_modules/<pkg> or node_modules/@scope/<pkg>.
    const isPackageRoot = (d: string) => {
      const parent = path.dirname(d);
      if (path.basename(parent) === "node_modules") return true;
      return path.basename(parent).startsWith("@") && path.basename(path.dirname(parent)) === "node_modules";
    };
    let dir = path.dirname(fileName);
    while (!isPackageRoot(dir)) {
      const parent = path.dirname(dir);
      if (parent === dir) return undefined;
      dir = parent;
    }
    if (this.cache.has(dir)) return this.cache.get(dir);
    let version: string | undefined;
    try {
      version = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")).version;
    } catch {
      version = undefined;
    }
    this.cache.set(dir, version);
    return version;
  }
}

function isInside(root: string, file: string): boolean {
  const rel = path.relative(root, file);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
