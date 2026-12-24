// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0
// Shared syntax detection. Popup handle and quoted-literal rules live in the view.
import { ALAP_LIMITS } from "./alap-data.mjs";
import { scanRegexLiteral } from "../../vendor/alap-tags-core/syntax.mjs";

function startsWithRegexAtom(text) {
  let i = 0;
  while (i < text.length && (text[i] === "(" || /\s/.test(text[i]))) i++;
  if (text[i] !== "/") return false;
  const literal = scanRegexLiteral(text, i);
  return Boolean(literal && !literal.error);
}

export function classifySearchInput(value) {
  if (typeof value !== "string" || value.length > ALAP_LIMITS.expressionCharacters)
    throw new Error("Search needs text of at most 4,096 characters.");
  const text = value.trim();
  // Mr. Smith, name@example.com, and titles containing " / " stay ordinary text.
  // A leading/boundary . or @, or a leading /pattern/ literal (optionally inside
  // leading parentheses), selects strict Alap.
  const alap = /(?:^|[\s(+|,\-])[.@]/.test(text) || startsWithRegexAtom(text);
  return { kind: alap ? "alap" : "text", text };
}
export const usesAlapSyntax = (value) => classifySearchInput(value).kind === "alap";
