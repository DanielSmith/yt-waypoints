// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0
import { defineBackground } from "wxt/utils/define-background";
import "../shared/storage/settings-policy.js";
import "../shared/youtube/youtube-values.js";
import "../shared/storage/marker-data.js";
import "../shared/storage/transfer.js";
import "../shared/youtube/player-results.js";
import "../shared/alap/alap-tags.js";
import "../shared/storage/storage.js";
import { startBookmarkOwner } from "../shared/storage/bookmark-owner.mjs";

export default defineBackground(() => startBookmarkOwner(globalThis.browser ?? globalThis.chrome));
