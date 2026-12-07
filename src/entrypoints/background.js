// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0
import { defineBackground } from "wxt/utils/define-background";
import "../shared/settings-policy.js";
import "../shared/youtube-values.js";
import "../shared/marker-data.js";
import "../shared/transfer.js";
import "../shared/player-results.js";
import "../shared/alap-tags.js";
import "../shared/storage.js";
import { startBookmarkOwner } from "../shared/bookmark-owner.mjs";

export default defineBackground(() => startBookmarkOwner(globalThis.browser ?? globalThis.chrome));
