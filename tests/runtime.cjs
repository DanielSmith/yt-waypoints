// Unit fixtures load authored modules. Popup integration/keyboard fixtures load
// actual WXT packages; metadata also exercises the packaged content script.
const fs = require("node:fs");
const path = require("node:path");
const SHARED_DIR = path.join(__dirname, "../src/shared");
const SHARED_SUBDIRS = ["", "alap", "storage", "youtube", "theme", "popup", "workspace"];
function resolveShared(name) {
  for (const dir of SHARED_SUBDIRS) {
    const candidate = path.join(SHARED_DIR, dir, name);
    if (fs.existsSync(candidate)) return candidate;
  }
  return path.join(SHARED_DIR, name);
}
function readModule(name) {
  let source = fs.readFileSync(resolveShared(name), "utf8");
  if (name === "player-results.js") {
    source = source.replace(
      'import { isVideoId as isId, normalizeChannelUrl } from "./youtube-values.js";',
      "const { isVideoId: isId, normalizeChannelUrl } = WAYPOINTS_YOUTUBE_VALUES;",
    );
  }
  if (name === "content.js") {
    source = source
      .replace('import { createBookmarkStorage } from "../storage/storage.js";', "")
      .replace(
        "export function startAutosave(context, storage = createBookmarkStorage())",
        "function startAutosave(context, storage = WAYPOINTS_STORAGE)",
      );
    source += "\nstartAutosave();";
  }
  return source;
}
function readBundle(extension, name) {
  return fs.readFileSync(path.join(extension, name), "utf8");
}
module.exports = { readModule, readBundle };
