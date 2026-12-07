// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0
import { ALAP_LIMITS, normalizeVideoTags, suggestTagSlug, validateVideoTag } from "./alap-data.mjs";

export function createTagFields({
  form, input, list, suggestions, slug, getDraft, getSuggestions, canEdit, onChange, onError, autoSave,
}) {
  const document = form.ownerDocument;

  function render() {
    const focused = document.activeElement?.dataset?.tag;
    const tags = getDraft()?.tags ?? [];
    const buttons = new Map();
    list.replaceChildren(...tags.map((tag) => {
      const row = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "secondary-button";
      button.textContent = tag + " ×";
      button.dataset.tag = tag;
      button.disabled = !canEdit();
      button.setAttribute("aria-label", "Remove tag " + tag);
      button.addEventListener("click", () => {
        if (!canEdit()) return;
        const draft = getDraft();
        const remaining = draft.tags.filter((item) => item !== tag);
        if (autoSave) {
          input.focus();
          autoSave(remaining);
          return;
        }
        draft.tags = remaining;
        draft.removedTags?.add(tag.toLowerCase());
        input.focus();
        onChange(true);
      });
      buttons.set(tag, button);
      row.append(button);
      return row;
    }));
    if (focused && canEdit()) (buttons.get(focused) || input).focus({ preventScroll: true });
    const distinct = new Map();
    for (const tag of getSuggestions()) {
      const key = tag.toLowerCase();
      if (!distinct.has(key)) distinct.set(key, tag);
    }
    suggestions.replaceChildren(...[...distinct.values()].sort().map((tag) => {
      const option = document.createElement("option");
      option.value = tag;
      return option;
    }));
  }

  function reset() {
    input.value = "";
    if (slug) slug.textContent = "";
  }

  function add(tokens) {
    if (!canEdit()) return;
    const next = [...getDraft().tags];
    const existing = new Set(next.map((tag) => tag.toLowerCase()));
    let invalid = false;
    let full = false;
    for (const token of tokens) {
      if (!token) continue;
      try {
        validateVideoTag(token);
      } catch {
        invalid = true;
        continue;
      }
      const key = token.toLowerCase();
      if (existing.has(key)) continue;
      if (next.length >= ALAP_LIMITS.tagsPerVideo) {
        full = true;
        break;
      }
      existing.add(key);
      next.push(token);
    }
    autoSave(next);
    if (invalid) onError("Use up to 64 letters, digits, or underscores per tag.");
    else if (full) onError("This bookmark already has 100 tags.");
  }

  function commit(all = false, value = input.value) {
    if (!canEdit() || !value) return;
    const parts = value.split(/[\s,]+/);
    const tail = all ? "" : parts.pop();
    if (!parts.length) return;
    input.value = tail;
    add(parts);
  }

  if (autoSave) {
    input.addEventListener("input", (event) => {
      if (!event.isComposing) commit();
    });
    input.addEventListener("compositionend", () => commit());
    input.addEventListener("blur", () => commit(true));
    input.addEventListener("paste", (event) => {
      if (!canEdit() || !event.clipboardData) return;
      event.preventDefault();
      const pasted = event.clipboardData.getData("text/plain");
      const before = input.value.slice(0, input.selectionStart);
      const after = input.value.slice(input.selectionEnd);
      commit(true, before + pasted + after);
    });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      commit(true);
    });
    return { render, reset, add, flush: () => commit(true) };
  }

  const draftSlug = () => {
    const text = input.value.trim();
    return /^[A-Za-z0-9_]+$/.test(text) ? validateVideoTag(text) : suggestTagSlug(text);
  };
  input.addEventListener("input", () => {
    try {
      slug.textContent = input.value.trim() ? `Will add: ${draftSlug()}` : "";
    } catch (error) {
      slug.textContent = error.message;
    }
    onChange(false);
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!canEdit()) return;
    try {
      const draft = getDraft();
      const tag = draftSlug();
      draft.tags = normalizeVideoTags([...new Set([...draft.tags, tag])]);
      draft.removedTags?.delete(tag.toLowerCase());
      reset();
      onChange(true);
      input.focus();
    } catch (error) {
      onError(error.message);
    }
  });
  return { render, reset };
}
