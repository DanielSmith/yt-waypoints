// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0

export const MAX_PATTERN_LENGTH = 256;
const MAX_RESULTS = 100;
const SCAN_BUDGET_MS = 20;
const MAX_FIELD_LENGTH = 1024;
const MAX_DESCRIPTION_LENGTH = 10_000;

export function expressionUsesDescriptionRegex(expression) {
  if (typeof expression !== "string") return false;
  for (const [, fields] of expression.matchAll(/\/[a-z0-9_]+\/([lutdnka]*)/g)) {
    if (!fields || fields.includes("a") || fields.includes("d")) return true;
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
  // Allow one variable repetition on a single atom and at most four branches.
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
    if (char === "|" && ++alternatives > 3)
      throw new Error("A regex can contain at most four alternatives.");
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
  return (name, fields) => {
    const pattern = macros[name]?.pattern;
    if (typeof pattern !== "string") throw new Error(`Unknown regex pattern /${name}/.`);
    if (!compiled.has(name)) compiled.set(name, compileAlapRegex(pattern));
    const regex = compiled.get(name);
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
