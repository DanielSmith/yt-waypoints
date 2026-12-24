// Helpers for loading the content script into isolated vm.Context tabs
// (tests/storage.cjs) and reading built WXT bundles for integration suites.
const fs = require("node:fs");
const path = require("node:path");
const CONTENT_SCRIPT = path.join(__dirname, "../src/shared/youtube/content.js");
function readContentScript() {
  return (
    fs
      .readFileSync(CONTENT_SCRIPT, "utf8")
      .replace('import { createBookmarkStorage } from "../storage/storage.js";', "")
      .replace('import { PLAYER_RESULTS } from "./player-results.js";', "")
      .replace('import { readYouTubeMetadata } from "./metadata.js";', "")
      .replace("export function startAutosave(", "function startAutosave(")
      .replace("storage = createBookmarkStorage(),", "storage = WAYPOINTS_STORAGE,")
      .replace("playerResults = PLAYER_RESULTS,", "playerResults = WAYPOINTS_PLAYER_RESULTS,")
      .replace("readMetadata = readYouTubeMetadata,", "readMetadata = WAYPOINTS_READ_METADATA,") +
    "\nstartAutosave();"
  );
}
function readBundle(extension, name) {
  return fs.readFileSync(path.join(extension, name), "utf8");
}
module.exports = { readContentScript, readBundle };
