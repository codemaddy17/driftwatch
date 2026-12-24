import type { Provider } from "@driftwatch/scanner";
import type { Change } from "../types.ts";
import type { MemberInfo, SdkSurface } from "./surface.ts";

const shape = (i: MemberInfo) => JSON.stringify([i.member, i.optional, i.nullable, i.union]);

/** The one thing every declaration of a name says, or undefined when they disagree. */
function agreed(infos: MemberInfo[]): MemberInfo | undefined {
  const first = infos[0];
  return first && infos.every((i) => shape(i) === shape(first)) ? first : undefined;
}

const short = (types: string[]) => {
  const text = types.join(" | ");
  return text.length > 160 ? `${text.slice(0, 160)}…` : text;
};

/** Every type a params type is built from through `extends` and aliases, itself included. */
function closure(start: string[], composedOf: Map<string, Set<string>>): Set<string> {
  const seen = new Set<string>();
  const queue = [...start];
  while (queue.length) {
    const name = queue.pop()!;
    if (seen.has(name)) continue;
    seen.add(name);
    for (const next of composedOf.get(name) ?? []) queue.push(next);
  }
  return seen;
}

/**
 * What can break for code written against SDK version `a` when it runs on version `b`. Names are
 * the scanner's, so a change matches a usage site by symbol and kind.
 */
export function diffSdkVersions(provider: Provider, a: SdkSurface, b: SdkSurface): Change[] {
  const changes: Change[] = [];
  const add = (kind: Change["kind"], affects: Change["affects"], symbols: string[], location: string, detail: string) =>
    changes.push({ provider: provider.id, kind, affects, symbols, location, detail });

  // Who takes each params type in `b`: methods through extends/aliases, properties directly.
  const callers = new Map<string, string[]>();
  const holders = new Map<string, string[]>();
  for (const [symbol, infos] of b.members) {
    for (const info of infos) {
      const targets = info.member === "method" ? closure(info.refs, b.composedOf) : new Set(info.refs);
      const map = info.member === "method" ? callers : holders;
      for (const t of targets) {
        const list = map.get(t) ?? [];
        if (!list.includes(symbol)) list.push(symbol);
        map.set(t, list);
      }
    }
  }

  for (const [symbol, before] of a.members) {
    const afterInfos = b.members.get(symbol);
    if (!afterInfos) {
      if (before.some((i) => i.member === "method")) {
        add("operation_removed", "call", [symbol], symbol, `${symbol}() is no longer in the SDK`);
      } else {
        add("field_removed", "field", [symbol], symbol, `${symbol} is no longer in the SDK`);
        add("param_removed", "param", [symbol], symbol, `${symbol} is no longer in the SDK`);
      }
      continue;
    }
    const was = agreed(before);
    const now = agreed(afterInfos);
    if (!was || !now || was.member !== "property" || now.member !== "property") continue;

    if (!was.optional && !was.nullable && (now.optional || now.nullable)) {
      add("field_now_optional", "field", [symbol], symbol, `${symbol} may now be missing or null`);
    }
    if (was.optional && !now.optional) {
      const calls = callers.get(now.owner) ?? [];
      const props = holders.get(now.owner) ?? [];
      if (calls.length) add("param_now_required", "call", calls, symbol, `${symbol} is now required`);
      if (props.length) add("param_now_required", "param", props, symbol, `${symbol} is now required`);
    }

    const removed = was.union.filter((t) => !now.union.includes(t));
    const addedShapes = now.union.filter((t) => !was.union.includes(t) && !now.literals.includes(t));
    if (removed.length || addedShapes.length) {
      const detail = `${symbol} changed type: ${short(was.union)} -> ${short(now.union)}`;
      add("field_type_changed", "field", [symbol], symbol, detail);
      if (removed.length) add("param_type_changed", "param", [symbol], symbol, detail);
    }
  }
  return changes;
}
