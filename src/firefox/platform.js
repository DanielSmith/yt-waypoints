// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0
export const SHORTCUT_HELP =
  "Change the launch shortcut in Firefox: Add-ons → gear menu → Manage Extension Shortcuts.";
// Firefox reserves Escape for dismissing browser-action popups (Mozilla bug 1443758).
export const ESCAPE_CLOSES_POPUP = true;
// Firefox 128+ supports MAIN. Older Firefox retries without world when rejected.
export const PLAYER_LEGACY_FALLBACK = true;
