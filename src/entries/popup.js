// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0
// Dependencies initialize their existing factory APIs before the coordinator.
// Theme initialization stays in <head>, ahead of styles and popup startup.
import "@platform";
import "../shared/storage/settings-policy.js";
import "../shared/youtube/youtube-values.js";
import "../shared/youtube/display-time.js";
import "../shared/popup/popup-dom.js";
import "../shared/popup/popup-shortcuts.js";
import "../shared/storage/marker-data.js";
import "../shared/storage/transfer.js";
import "../shared/alap/alap-tags.js";
import "../shared/storage/storage.js";
import "../shared/youtube/metadata.js";
import "../shared/youtube/transcript-reader.js";
import "../shared/youtube/chapter-reader.js";
import "../shared/youtube/player.js";
import "../shared/youtube/player-results.js";
import "../shared/youtube/transcript.js";
import "../shared/youtube/player-client.js";
import "../shared/popup/popup-disclosures.js";
import "../shared/popup/popup-settings.js";
import "../shared/popup/popup-file-save.js";
import "../shared/popup/popup-exports.js";
import "../shared/popup/popup-bookmarks.js";
import "../shared/popup/popup-dialogs.js";
import "../shared/popup/popup-list.js";
import "../shared/popup/popup-annotation-editor.js";
import "../shared/popup/popup-markers.js";
import "../shared/popup/popup-input.js";
import "../shared/popup/popup.js";
