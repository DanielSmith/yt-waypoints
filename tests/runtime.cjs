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
  if (name === "transcript.js") {
    source =
      fs.readFileSync(resolveShared("display-time.js"), "utf8") +
      "\n" +
      source;
  }
  if (["player-results.js", "transfer.js", "transcript.js"].includes(name)) {
    source =
      fs.readFileSync(resolveShared("youtube-values.js"), "utf8") +
      "\n" +
      source;
  }
  if (name === "storage.js") {
    source =
      ["settings-policy.js", "alap-tags.js"]
        .map((file) => fs.readFileSync(resolveShared(file), "utf8"))
        .join("\n") +
      "\n" +
      source;
  }
  if (["storage.js", "transfer.js"].includes(name)) {
    source =
      fs.readFileSync(resolveShared("marker-data.js"), "utf8") + "\n" + source;
  }
  if (name === "content.js") {
    source = source.replace("export function startAutosave", "function startAutosave");
    source += "\nstartAutosave();";
  }
  return source;
}
function readBundle(extension, name) {
  return fs.readFileSync(path.join(extension, name), "utf8");
}
module.exports = { readModule, readBundle };
