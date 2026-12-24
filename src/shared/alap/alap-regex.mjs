// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0

import { scanRegexLiteral } from "../../vendor/alap-tags-core/syntax.mjs";

export const MAX_PATTERN_LENGTH = 256;
const MAX_RESULTS = 100;
const SCAN_BUDGET_MS = 20;
const MAX_FIELD_LENGTH = 1024;
const MAX_DESCRIPTION_LENGTH = 10_000;

export function escapeInlineRegex(pattern) {
  let out = "";
  let inClass = false;
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === "\\" && i + 1 < pattern.length) {
      out += ch + pattern[++i];
      continue;
    }
    if (inClass) {
      if (ch === "]") inClass = false;
      out += ch;
      continue;
    }
    if (ch === "[") {
      inClass = true;
      out += ch;
      continue;
    }
    out += ch === "/" ? "\\/" : ch;
  }
  return out;
}

export function extractSavedPattern(entry) {
  if (!entry) return null;
  if (typeof entry.pattern === "string") return entry.pattern;
  if (typeof entry.linkItems !== "string") return null;
  const text = entry.linkItems.trim();
  const literal = scanRegexLiteral(text, 0);
  if (!literal || literal.error || literal.end !== text.length || literal.fields) return null;
  return literal.value;
}

export function expressionUsesDescriptionRegex(expression) {
  if (typeof expression !== "string") return false;
  for (let i = 0; i < expression.length; i++) {
    if (expression[i] !== "/") continue;
    const literal = scanRegexLiteral(expression, i);
    if (!literal || literal.error) continue;
    if (!literal.fields || literal.fields.includes("a") || literal.fields.includes("d")) return true;
    i = literal.end - 1;
  }
  return false;
}

export function compileAlapRegex(value) {
  if (typeof value !== "string" || !value || value.length > MAX_PATTERN_LENGTH)
    throw new Error("A regex needs 1 to 256 characters.");
  let regex;
  try {
    regex = new RegExp(value, "iu");
  } catch {
    throw new Error("Invalid regex syntax.");
  }

  // Synchronous browser matching must be bounded even within a single test.
  // Allow one variable repetition on a single atom and at most six branches.
  let inClass = false;
  let repetitions = 0;
  let alternatives = 0;
  let groupEnd = -2;
  for (let index = 0; index < value.length; index++) {
    const char = value[index];
    if (char === "\\") {
      if (!inClass && /[1-9k]/.test(value[index + 1]))
        throw new Error("Regex backreferences are unsupported.");
      index++;
      continue;
    }
    if (inClass) {
      if (char === "]") inClass = false;
      continue;
    }
    if (char === "[") {
      inClass = true;
      continue;
    }
    if (char === "(" && value[index + 1] === "?") {
      if (value[index + 2] !== ":") throw new Error("Regex lookaround and special groups are unsupported.");
      index += 2;
      continue;
    }
    if (char === "|" && ++alternatives > 5)
      throw new Error("A regex can contain at most six alternatives.");
    if (char === ")") groupEnd = index;
    const range = char === "{" && /^\{(\d+)(,\d*)?\}/.exec(value.slice(index));
    if (!"*+?".includes(char) && !range) continue;
    if (groupEnd === index - 1)
      throw new Error("Regex groups cannot be repeated.");
    const lazy = value[index + (range ? range[0].length : 1)] === "?";
    if (range && (Number(range[1]) > 128 || Number(range[2]?.slice(1)) > 128))
      throw new Error("A regex repeat count cannot exceed 128.");
    if ((!range || range[2]) && ++repetitions > 1)
      throw new Error("A regex can contain only one variable repeat.");
    index += (range ? range[0].length - 1 : 0) + Number(lazy);
  }
  return regex;
}

export function createRegexResolver(records, macros, { includeChannelNames = true, descriptions } = {}) {
  const compiled = new Map();
  const now = () => globalThis.performance.now();
  let remaining = SCAN_BUDGET_MS;
  return (value, fields) => {
    const saved = macros && Object.hasOwn(macros, value) ? extractSavedPattern(macros[value]) : null;
    const pattern = saved ?? value;
    if (typeof pattern !== "string") throw new Error(`Unknown regex pattern /${value}/.`);
    if (!compiled.has(pattern)) compiled.set(pattern, compileAlapRegex(pattern));
    const regex = compiled.get(pattern);
    const all = !fields || fields.includes("a");
    const deadline = now() + remaining;
    const results = [];
    for (const record of records) {
      if (now() >= deadline) break;
      const candidates = [];
      if (all || fields.includes("l")) candidates.push(record.title);
      if (all || fields.includes("t")) candidates.push(...record.tags);
      if (all || fields.includes("u")) candidates.push("https://www.youtube.com/watch?v=" + record.id);
      if (all || fields.includes("k")) candidates.push(record.id);
      if (all || fields.includes("n")) candidates.push(...(record.annotations ?? []));
      if (all && includeChannelNames) candidates.push(record.channelName, record.channelHandle);
      const description = all || fields.includes("d") ? descriptions?.[record.id] : "";
      const matched =
        candidates.some((text) => now() < deadline && text && regex.test(text.slice(0, MAX_FIELD_LENGTH))) ||
        (now() < deadline &&
          typeof description === "string" &&
          description.length > 0 &&
          regex.test(description.slice(0, MAX_DESCRIPTION_LENGTH)));
      if (matched) {
        results.push(record.key);
        if (results.length === MAX_RESULTS) break;
      }
    }
    remaining = Math.max(0, deadline - now());
    return results;
  };
}
