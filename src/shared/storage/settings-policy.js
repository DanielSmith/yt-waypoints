// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0
// Shared Settings contract for popup controls and storage retention.
// No DOM, page access, persistence or mutable settings state.
export const numeric = Object.freeze({
  scrubSeconds: Object.freeze({ min: 1, max: 60, defaultValue: 10 }),
  shiftMultiplier: Object.freeze({ min: 1, max: 10, defaultValue: 3 }),
  trashDays: Object.freeze({ min: 1, max: 365, defaultValue: 7 }),
});
export const searchFields = Object.freeze({
  tags: false,
  descriptions: false,
  annotations: false,
});
export const defaults = Object.freeze({
  autoBookmark: true,
  includeChannelNames: true,
  showThumbnails: true,
  showMarkers: true,
  offerSaveFile: false,
  showTrash: false,
  deletionMode: "timed",
  toolsMode: "everyday",
  searchFields,
});
export const isIntegerInRange = (value, rule) =>
  Number.isInteger(value) && value >= rule.min && value <= rule.max;
export const normalizeInteger = (value, rule) =>
  isIntegerInRange(value, rule) ? value : rule.defaultValue;
export const normalizeSearchFields = (value) => ({
  tags: typeof value?.tags === "boolean" ? value.tags : searchFields.tags,
  descriptions:
    typeof value?.descriptions === "boolean" ? value.descriptions : searchFields.descriptions,
  annotations:
    typeof value?.annotations === "boolean" ? value.annotations : searchFields.annotations,
});
export const retentionDays = (value) => normalizeInteger(value, numeric.trashDays);

export const SETTINGS_POLICY = Object.freeze({
  numeric,
  defaults,
  isIntegerInRange,
  normalizeInteger,
  normalizeSearchFields,
  retentionDays,
});
