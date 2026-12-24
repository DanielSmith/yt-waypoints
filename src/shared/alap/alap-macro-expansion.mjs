// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0
// Bounded local text substitution only. Callers first validate definition shapes
// and grammar. No matching, registry extensions, I/O or executable definitions.
import { scanRegexLiteral } from "../../vendor/alap-tags-core/syntax.mjs";

export function createMacroExpander(macros, limits) {
  const cache = new Map();
  const fail = (message) => {
    throw new Error(`Invalid Alap data: ${message}.`);
  };
  function substitute(source, chain) {
    let text = "",
      previous = 0,
      childHeight = 0;
    const append = (part) => {
      if (text.length + part.length > limits.expandedCharacters)
        fail("expanded expression is too large");
      text += part;
    };
    for (let i = 0; i < source.length; i++) {
      if (source[i] === "/") {
        const literal = scanRegexLiteral(source, i);
        if (literal && !literal.error) {
          i = literal.end - 1;
          continue;
        }
      }
      if (source[i] !== "@") continue;
      const match = /^[a-z0-9_]+/.exec(source.slice(i + 1));
      if (!match) continue;
      const child = resolve(match[0], chain);
      append(source.slice(previous, i));
      append(child.text);
      childHeight = Math.max(childHeight, child.height);
      previous = i + 1 + match[0].length;
      i = previous - 1;
    }
    append(source.slice(previous));
    return { text, childHeight };
  }
  function resolve(name, chain) {
    if (!Object.hasOwn(macros, name)) fail(`unknown macro @${name}`);
    if (chain.includes(name)) fail(`circular macro reference @${name}`);
    if (chain.length >= limits.macroDepth)
      fail(`macro nesting exceeds ${limits.macroDepth} levels`);
    if (cache.has(name)) {
      const cached = cache.get(name);
      // Cached subtree heights keep the limit independent of definition order.
      if (chain.length + cached.height > limits.macroDepth)
        fail(`macro nesting exceeds ${limits.macroDepth} levels`);
      return cached;
    }
    const entry = macros[name];
    const result = Object.hasOwn(entry, "pattern")
      ? { text: `/${name}/`, childHeight: 0 }
      : substitute(entry.linkItems, [...chain, name]);
    const expanded = { text: result.text, height: 1 + result.childHeight };
    cache.set(name, expanded);
    return expanded;
  }
  return {
    expandMacro: (name) => resolve(name, []).text,
    expandQuery: (expression) => substitute(expression, []).text,
  };
}
