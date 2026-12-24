import fs from "node:fs";
import path from "node:path";
import { describeDeclaration, type Provider } from "@driftwatch/scanner";
import ts from "typescript";

/** What one declaration of an SDK member says about it. */
export interface MemberInfo {
  member: "method" | "property";
  /** Declared with `?`. */
  optional: boolean;
  /** Its type includes `null` or `undefined`. */
  nullable: boolean;
  /** The type's union members, normalized, without null and undefined. Empty for methods. */
  union: string[];
  /** Members of `union` that are literal types ('a', 1, true). */
  literals: string[];
  /** Simple name of the declaring interface or class. */
  owner: string;
  /** Simple names of the types its type (property) or parameters (method) refer to. */
  refs: string[];
}

export interface SdkSurface {
  /** Every reportable member, by the symbol the scanner reports, with each declaration's info. */
  members: Map<string, MemberInfo[]>;
  /** Interface `extends` and type alias references, by simple type name: the types a params type is made of. */
  composedOf: Map<string, Set<string>>;
}

const DECLARATION_FILE = /\.d\.[cm]?ts$/;

function declarationFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules") declarationFiles(p, out);
    } else if (entry.isFile() && DECLARATION_FILE.test(entry.name)) {
      out.push(p);
    }
  }
  return out;
}

const rightmost = (name: ts.EntityName | ts.Expression): string =>
  ts.isIdentifier(name) ? name.text : ts.isQualifiedName(name) ? name.right.text : ts.isPropertyAccessExpression(name) ? name.name.text : name.getText();

/** The simple names of every type a type node refers to. */
function referencedTypes(node: ts.Node | undefined, out = new Set<string>()): Set<string> {
  if (!node) return out;
  if (ts.isTypeReferenceNode(node)) out.add(rightmost(node.typeName));
  else if (ts.isExpressionWithTypeArguments(node)) out.add(rightmost(node.expression));
  else if (ts.isImportTypeNode(node) && node.qualifier) out.add(rightmost(node.qualifier));
  ts.forEachChild(node, (child) => void referencedTypes(child, out));
  return out;
}

/**
 * Writes a type the same way however it's spelled: `Array<X>` and `readonly X[]` as `X[]`,
 * `Shared.Meta` and `import("x").Meta` as `Meta`, parentheses and whitespace dropped. String
 * literals stay exactly as written.
 */
export function normalizeType(node: ts.TypeNode): string {
  if (ts.isParenthesizedTypeNode(node)) return normalizeType(node.type);
  if (ts.isTypeOperatorNode(node) && node.operator === ts.SyntaxKind.ReadonlyKeyword) return normalizeType(node.type);
  if (ts.isArrayTypeNode(node)) return `${wrap(node.elementType)}[]`;
  if (ts.isTypeReferenceNode(node)) {
    const name = rightmost(node.typeName);
    const args = node.typeArguments ?? [];
    if ((name === "Array" || name === "ReadonlyArray") && args.length === 1) return `${wrap(args[0]!)}[]`;
    return args.length ? `${name}<${args.map(normalizeType).join(", ")}>` : name;
  }
  if (ts.isImportTypeNode(node) && node.qualifier) return rightmost(node.qualifier);
  if (ts.isUnionTypeNode(node)) return node.types.map(normalizeType).sort().join(" | ");
  if (ts.isIntersectionTypeNode(node)) return node.types.map(normalizeType).sort().join(" & ");
  if (ts.isLiteralTypeNode(node)) return node.literal.getText();
  if (ts.isTypeLiteralNode(node)) {
    const members = node.members.map((m) => m.getText().replace(/\s+/g, " ").replace(/;$/, "")).sort();
    return `{ ${members.join("; ")} }`;
  }
  return node.getText().replace(/\s+/g, " ").trim();
}

function wrap(node: ts.TypeNode): string {
  const text = normalizeType(node);
  return ts.isUnionTypeNode(node) || ts.isIntersectionTypeNode(node) || ts.isFunctionTypeNode(node) ? `(${text})` : text;
}

const isNullish = (t: ts.TypeNode) =>
  t.kind === ts.SyntaxKind.UndefinedKeyword ||
  (ts.isLiteralTypeNode(t) && t.literal.kind === ts.SyntaxKind.NullKeyword);

function unwrapParens(t: ts.TypeNode): ts.TypeNode {
  return ts.isParenthesizedTypeNode(t) ? unwrapParens(t.type) : t;
}

function propertyInfo(type: ts.TypeNode | undefined): Pick<MemberInfo, "nullable" | "union" | "literals"> {
  if (!type) return { nullable: false, union: ["any"], literals: [] };
  const top = unwrapParens(type);
  const parts = ts.isUnionTypeNode(top) ? top.types.map(unwrapParens) : [top];
  const kept = parts.filter((t) => !isNullish(t));
  return {
    nullable: kept.length < parts.length,
    union: [...new Set(kept.map(normalizeType))].sort(),
    literals: [...new Set(kept.filter(ts.isLiteralTypeNode).map(normalizeType))].sort(),
  };
}

function ownerName(decl: ts.Node): string {
  const parent = decl.parent;
  return (ts.isInterfaceDeclaration(parent) || ts.isClassDeclaration(parent)) && parent.name ? parent.name.text : "";
}

/**
 * Reads every declaration file of an installed SDK package (`…/node_modules/<package>`) and
 * lists the members the scanner can report, named exactly as the scanner names them.
 */
export function sdkSurface(packageRoot: string, provider: Provider): SdkSurface {
  const members = new Map<string, MemberInfo[]>();
  const composedOf = new Map<string, Set<string>>();
  const compose = (name: string, refs: Set<string>) => {
    const set = composedOf.get(name) ?? new Set<string>();
    for (const r of refs) if (r !== name) set.add(r);
    composedOf.set(name, set);
  };

  for (const file of declarationFiles(packageRoot)) {
    const sf = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
    const visit = (node: ts.Node): void => {
      if (ts.isInterfaceDeclaration(node)) {
        const refs = new Set<string>();
        for (const clause of node.heritageClauses ?? []) for (const t of clause.types) referencedTypes(t, refs);
        compose(node.name.text, refs);
      } else if (ts.isTypeAliasDeclaration(node)) {
        compose(node.name.text, referencedTypes(node.type));
      } else if (
        ts.isPropertySignature(node) ||
        ts.isPropertyDeclaration(node) ||
        ts.isMethodSignature(node) ||
        ts.isMethodDeclaration(node)
      ) {
        const described = describeDeclaration(node, [provider]);
        if (described) {
          const isMethod = described.member === "method";
          const info: MemberInfo = isMethod
            ? {
                member: "method",
                optional: false,
                nullable: false,
                union: [],
                literals: [],
                owner: ownerName(node),
                refs: [...new Set((node as ts.MethodDeclaration).parameters.flatMap((p) => [...referencedTypes(p.type)]))],
              }
            : {
                member: "property",
                optional: !!(node as ts.PropertySignature).questionToken,
                ...propertyInfo((node as ts.PropertySignature).type),
                owner: ownerName(node),
                refs: [...referencedTypes((node as ts.PropertySignature).type)],
              };
          const list = members.get(described.symbol) ?? [];
          list.push(info);
          members.set(described.symbol, list);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return { members, composedOf };
}
