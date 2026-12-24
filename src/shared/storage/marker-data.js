// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0
// Marker transfer/storage contract. No page access, UI, or playback side effects.
// Structural safety ceiling; the existing 5-million-character transfer and
// browser storage quotas constrain real payloads well before this count.
export const MAX_MARKERS = 100000;
const MAX_TIME_SECONDS = 315576000;
export const MAX_NOTE_CHARACTERS = 10000;
  const MAX_TITLE_CHARACTERS = 1000;
  const MAX_LABEL_CHARACTERS = 200;
  const MILLISECOND_PRECISION_EPSILON = 0.000001;
  const own = (object, key) => {
    const descriptor = Object.getOwnPropertyDescriptor(object, key);
    if (!descriptor) return undefined;
    if (!Object.hasOwn(descriptor, "value")) throw new Error(`Invalid marker ${key}.`);
    return descriptor.value;
  };
  function text(value, name, limit) {
    if (
      typeof value !== "string" ||
      value.length > limit ||
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)
    ) {
      throw new Error(`Invalid ${name}.`);
    }
    return value;
  }
  function note(value) {
    return text(value, "annotation", MAX_NOTE_CHARACTERS);
  }
  function chapterId(t) {
    return `c:${Math.round(t * 1000)}`;
  }
  function normalize(markers) {
    if (!Array.isArray(markers) || markers.length > MAX_MARKERS) {
      throw new Error(`Invalid markers (maximum ${MAX_MARKERS}).`);
    }
    const seen = new Set();
    return Array.from(markers, (marker) => {
      if (!marker || typeof marker !== "object" || Array.isArray(marker))
        throw new Error("Invalid marker.");
      const id = own(marker, "id"),
        t = own(marker, "t"),
        origin = own(marker, "origin");
      if (
        typeof id !== "string" ||
        !/^(?:u:[A-Za-z0-9_-]{1,80}|c:\d{1,12})$/.test(id) ||
        seen.has(id)
      ) {
        throw new Error("Invalid or duplicate marker ID.");
      }
      if (
        typeof t !== "number" ||
        !Number.isFinite(t) ||
        t < 0 ||
        t > MAX_TIME_SECONDS ||
        Math.abs(t * 1000 - Math.round(t * 1000)) > MILLISECOND_PRECISION_EPSILON
      ) {
        throw new Error("Invalid marker timestamp.");
      }
      // A changed/unknown video duration must not silently move stored markers.
      if (origin !== "chapter" && origin !== "user") throw new Error("Invalid marker origin.");
      if (
        (origin === "chapter" && id !== chapterId(t)) ||
        (origin === "user" && !id.startsWith("u:"))
      ) {
        throw new Error("Marker identity does not match its origin/time.");
      }
      seen.add(id);
      const clean = { id, t, origin };
      for (const [key, limit] of [
        ["title", MAX_TITLE_CHARACTERS],
        ["label", MAX_LABEL_CHARACTERS],
        ["note", MAX_NOTE_CHARACTERS],
      ]) {
        const value = own(marker, key);
        if (value !== undefined) clean[key] = text(value, `marker ${key}`, limit);
      }
      const removed = own(marker, "removed");
      if (removed !== undefined) {
        if (typeof removed !== "boolean") throw new Error("Invalid marker removal state.");
        clean.removed = removed;
      }
      // Removal deletes annotations, including historical removed records and
      // late note edits racing a deletion. Keep identity only for suppression.
      if (clean.removed) {
        delete clean.note;
        delete clean.label;
      }
      return clean;
    }).sort((a, b) => a.t - b.t || a.id.localeCompare(b.id));
  }
  function merge(local = [], incoming = []) {
    const markers = new Map(normalize(local).map((marker) => [marker.id, marker]));
    // Import is an explicit choice: matching incoming IDs replace their marker;
    // omitted IDs preserve local points and chapter-removal records.
    for (const marker of normalize(incoming)) markers.set(marker.id, marker);
    return normalize([...markers.values()]);
  }
  function anchor(markers, currentId) {
    const marker = normalize(markers).find((item) => item.id === currentId && !item.removed);
    return marker ? { markerId: marker.id, t: marker.t } : { markerId: null, t: 0 };
  }
  function annotation(marker) {
    if (!marker || marker.removed) return "";
    // The source title supplies the default annotation in a separate field.
    // A user's note, including an explicit empty string, always overrides it.
    return Object.hasOwn(marker, "note")
      ? marker.note
      : marker.origin === "chapter"
        ? marker.title || ""
        : "";
  }
  function refreshChapters(local, chapters) {
    const markers = new Map(normalize(local).map((marker) => [marker.id, marker]));
    for (const chapter of normalize(chapters)) {
      if (chapter.origin !== "chapter") throw new Error("Invalid chapter refresh.");
      // Page-derived titles may change; page data cannot overwrite personal
      // labels, notes, or a local removal. Missing old points are retained.
      const source = { id: chapter.id, t: chapter.t, origin: "chapter" };
      if (Object.hasOwn(chapter, "title")) source.title = chapter.title;
      markers.set(chapter.id, { ...markers.get(chapter.id), ...source });
    }
    return normalize([...markers.values()]);
  }
export { normalize, merge, note, chapterId, anchor, annotation, refreshChapters };

export const MARKERS = Object.freeze({
  normalize,
  merge,
  note,
  chapterId,
  anchor,
  annotation,
  refreshChapters,
  MAX_MARKERS,
  MAX_NOTE_CHARACTERS,
});
