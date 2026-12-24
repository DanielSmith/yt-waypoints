// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0
import { defineBackground } from "wxt/utils/define-background";
import "../shared/youtube/player-results.js";
import { startBookmarkOwner } from "../shared/storage/bookmark-owner.mjs";

export default defineBackground(() => startBookmarkOwner(globalThis.browser ?? globalThis.chrome));
