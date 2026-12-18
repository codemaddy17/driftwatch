/**
 * Generates src/stripe/sdk-methods.generated.json: every stripe-node method, with the HTTP
 * operation it sends and the params type it takes, named the way the scanner names them.
 *
 * The spec's own x-stripeOperations names don't match the SDK (the spec files
 * `DELETE /v1/customers/{customer}/sources/{id}` under BankAccount.delete; the SDK method is
 * CustomerResource.deleteSource), so this reads the SDK itself: method signatures from the
 * .d.ts files, verb and path from the `this._makeRequest(VERB, path)` call in the .js files.
 *
 * Rerun after bumping the stripe devDependency:
 *   pnpm --filter @driftwatch/providers gen-stripe-methods
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describeDeclaration } from "@driftwatch/scanner";
import type { SdkMethod } from "../src/stripe/sdk-methods.ts";

const require = createRequire(import.meta.url);
const entry = require.resolve("stripe").replace(/\.js$/, ".d.ts");
const cjsDir = path.dirname(entry);
const stripeRoot = path.dirname(cjsDir);
const sdkVersion: string = JSON.parse(fs.readFileSync(path.join(stripeRoot, "package.json"), "utf8")).version;
const specTag = fs.readFileSync(path.join(stripeRoot, "OPENAPI_VERSION"), "utf8").trim();

const program = ts.createProgram([entry], { noEmit: true, skipLibCheck: true, types: [] });
const checker = program.getTypeChecker(); // also binds every file, setting the parent pointers naming relies on

const methods = new Map<string, SdkMethod>();
const skipped: string[] = [];

for (const sf of program.getSourceFiles()) {
  if (!sf.fileName.startsWith(path.join(cjsDir, "resources") + path.sep)) continue;
  const jsFile = sf.fileName.replace(/\.d\.ts$/, ".js");
  if (!fs.existsSync(jsFile)) continue;
  const requests = requestsByMethod(jsFile);

  for (const cls of sf.statements.filter(ts.isClassDeclaration)) {
    const className = cls.name?.text;
    if (!className) continue;
    for (const member of cls.members) {
      if (!ts.isMethodDeclaration(member) || !ts.isIdentifier(member.name)) continue;
      const described = describeDeclaration(member);
      if (!described || methods.has(described.symbol)) continue; // overloads: first wins
      const request = requests.get(`${className}.${member.name.text}`);
      if (!request) {
        skipped.push(described.symbol); // client-side helpers such as OAuthResource.authorizeUrl
        continue;
      }
      methods.set(described.symbol, { symbol: described.symbol, ...request, params: paramsRoot(member) });
    }
  }
}

/** The scanner-style name of the method's params type, e.g. `Checkout.SessionCreateParams`. */
function paramsRoot(method: ts.MethodDeclaration): string | null {
  for (const p of method.parameters) {
    if (!p.type || !/Params\b/.test(p.type.getText())) continue;
    const decl = checker.getTypeAtLocation(p.type).getSymbol()?.declarations?.[0];
    if (!decl || !ts.isInterfaceDeclaration(decl)) continue;
    // Name the interface through one of its members, so it is spelled exactly as the scanner would.
    const prop = decl.members.find(ts.isPropertySignature);
    const described = prop && describeDeclaration(prop);
    if (described) return described.symbol.slice(0, described.symbol.lastIndexOf("."));
    // Every params type extends or holds at least `expand`; an empty one has nothing to match.
    return null;
  }
  return null;
}

/** `Class.method` -> verb and path template, from `this._makeRequest('GET', `/v1/x/${id}`)`. */
function requestsByMethod(file: string): Map<string, { verb: string; path: string }> {
  const out = new Map<string, { verb: string; path: string }>();
  const sf = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  for (const cls of sf.statements.filter(ts.isClassDeclaration)) {
    for (const m of cls.members) {
      if (!ts.isMethodDeclaration(m) || !ts.isIdentifier(m.name) || !cls.name) continue;
      let found: { verb: string; path: string } | undefined;
      const visit = (n: ts.Node) => {
        if (
          !found &&
          ts.isCallExpression(n) &&
          ts.isPropertyAccessExpression(n.expression) &&
          n.expression.name.text === "_makeRequest"
        ) {
          const [verb, url] = n.arguments;
          if (verb && ts.isStringLiteral(verb) && url) {
            const p = ts.isStringLiteral(url) || ts.isNoSubstitutionTemplateLiteral(url)
              ? url.text
              : ts.isTemplateExpression(url)
                ? url.head.text + url.templateSpans.map((s) => `{}${s.literal.text}`).join("")
                : undefined;
            if (p !== undefined) found = { verb: verb.text, path: p };
          }
        }
        ts.forEachChild(n, visit);
      };
      visit(m);
      if (found) out.set(`${cls.name.text}.${m.name.text}`, found);
    }
  }
  return out;
}

const sorted = [...methods.values()].sort((a, b) => (a.symbol < b.symbol ? -1 : 1));
const outFile = fileURLToPath(new URL("../src/stripe/sdk-methods.generated.json", import.meta.url));
fs.writeFileSync(outFile, JSON.stringify({ sdkVersion, specTag, methods: sorted }, null, 1) + "\n");
console.log(`stripe@${sdkVersion} (spec ${specTag}): wrote ${sorted.length} methods to ${path.relative(process.cwd(), outFile)}`);
if (skipped.length) console.log(`skipped, no HTTP request: ${skipped.join(", ")}`);
