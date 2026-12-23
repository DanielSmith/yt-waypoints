// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0
import { classifySearchInput } from "./alap-search-input.mjs";
import { createVideoSearchSnapshot } from "./alap-query.mjs";
import { prepareAlapQuery } from "./alap-query-expression.mjs";
import { expressionUsesDescriptionRegex, extractSavedPattern } from "./alap-regex.mjs";

const fingerprint = (videos) =>
  JSON.stringify(
    videos.map((video) => [
      video.id,
      video.title,
      video.channelName,
      video.channelUrl,
      video.tags,
      video.duration,
      video.updated,
      video.posted,
    ]),
  );

// Standalone handle matching preserves the pre-Alap search path. Grouping a
// macro name forces Alap, while quoting a whole query forces ordinary text.
export function classifyPopupSearch(value, macros, videos = []) {
  const input = classifySearchInput(value);
  const { text } = input;
  // A bare sigil is normal while typing. Keep the list visible until a name
  // supplies a search term. The private editor retains its strict parser.
  if (text === "." || text === "@") return { kind: "text", text: "" };
  if (text.length >= 2 && text.startsWith('"') && text.endsWith('"'))
    return { kind: "text", text: text.slice(1, -1) };
  if (
    /^@[\p{L}\p{N}\p{M}_.-]+$/u.test(text) &&
    !text.includes("-.") &&
    !Object.hasOwn(macros, text.slice(1))
  )
    return { kind: "text", text };
  if (/^\.(?:\.+|[A-Z][\p{L}\p{N}_.-]*)$/u.test(text)) {
    const key = text.slice(1).toLowerCase();
    if (!videos.some((video) => video.tags?.some((tag) => tag.toLowerCase() === key)))
      return { kind: "text", text };
  }
  return input;
}

export function createAlapSearchView({
  classify = classifySearchInput,
  random = () => Math.random(),
  descriptionSearch,
} = {}) {
  let state;
  const invalid = (error, invalidated = false) => ({
    ids: [],
    error,
    invalidated,
    stale: invalidated,
    rootInputCount: null,
    resultCount: 0,
  });

  function read(
    { videos, macros = {}, scope, includeChannelNames = true, retired = {}, macroError, fields = {} },
    value,
    { refresh = false } = {},
  ) {
    const text = value.trim();
    const sameQuery = state?.text === text;
    const continuing = sameQuery && !refresh && state.scope === scope;
    try {
      // A saved view must not silently become a literal handle search after
      // its definition disappears, or adopt a changed definition on repaint.
      const input =
        sameQuery && state.expanded !== null ? { kind: "alap", text } : classify(text, macros, videos);
      if (macroError && input.kind === "alap" && input.text.includes("@"))
        throw new Error(macroError);
      const prepared = input.kind === "alap" ? prepareAlapQuery(input.text, macros) : null;
      const needsRegexDescriptions = Boolean(
        prepared?.patterns.length && expressionUsesDescriptionRegex(prepared.expandedExpression),
      );
      const descriptions =
        input.kind === "text" && fields.descriptions
          ? descriptionSearch?.read(input.text)
          : needsRegexDescriptions
            ? descriptionSearch?.readAll?.(videos.map((video) => video.id))
            : undefined;
      const expanded = prepared ? JSON.stringify([
        prepared.expandedExpression,
        prepared.patterns.map((name) => extractSavedPattern(prepared.macros[name]) ?? name),
      ]) : null;
      if (
        continuing &&
        (state.invalidated || (state.expanded !== null && expanded !== state.expanded))
      ) {
        state.invalidated = true;
        return invalid("Saved search changed. Refresh to apply its current definition.", true);
      }
      const descriptionPending = Boolean(descriptions?.status && !descriptions.error);
      if (!continuing || !state.result.hasRefiners || state.descriptionPending) {
        const result = createVideoSearchSnapshot(videos, {
          includeAnnotations: input.kind === "text" && fields.annotations,
        }).search(input.text, {
          macros,
          includeChannelNames,
          includeTags: fields.tags,
          descriptionIds: descriptions?.ids,
          descriptions: descriptions?.map,
          evaluation: { random },
          literal: input.kind === "text",
        });
        state = {
          text,
          scope,
          expanded,
          result,
          retired,
          invalidated: false,
          fingerprint: result.hasRefiners ? fingerprint(videos) : null,
          dirty: false,
          descriptionPending,
        };
      } else {
        state.dirty ||= fingerprint(videos) !== state.fingerprint;
        const eligible = new Set(videos.map(({ id }) => id));
        const ids = state.result.ids.filter(
          (id) => eligible.has(id) && state.retired[id] === retired[id],
        );
        state.dirty ||= ids.length !== state.result.ids.length;
        state.result.ids = ids;
      }
      const result = state.result;
      return {
        ...result,
        ids: [...result.ids],
        resultCount: result.ids.length,
        rootInputCount: state.dirty ? null : result.rootInputCount,
        stale: state.dirty,
        invalidated: false,
        error: null,
        descriptionStatus: descriptions?.status,
        descriptionPending: Boolean(descriptions?.status && !descriptions.error),
        descriptionError: descriptions?.error,
      };
    } catch (error) {
      descriptionSearch?.invalidate();
      if (sameQuery && state.expanded !== null) {
        state.invalidated = true;
        return invalid(`Saved search unavailable. ${error.message}`, true);
      }
      state = null;
      return invalid(error.message);
    }
  }

  return { read };
}
