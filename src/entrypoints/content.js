// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0
import { defineContentScript } from "wxt/utils/define-content-script";
import "../shared/storage/settings-policy.js";
import "../shared/youtube/youtube-values.js";
import "../shared/storage/marker-data.js";
import "../shared/youtube/metadata.js";
import "../shared/youtube/player-results.js";
import "../shared/alap/alap-tags.js";
import "../shared/storage/storage.js";
import { startAutosave } from "../shared/youtube/content.js";
import { connectBookmarkStorage } from "../shared/storage/bookmark-client.mjs";

export default defineContentScript({
  matches: ["*://*.youtube.com/*"],
  runAt: "document_idle",
  // WXT can signal reinjection through document events without page messages.
  noScriptStartedPostMessage: true,
  main(context) {
    startAutosave(context, connectBookmarkStorage({ watch: true }));
  },
});
