// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0
import { createBookmarkStorage } from "./storage.js";
import { BOOKMARK_SIGNAL } from "./indexed-bookmarks.mjs";

export const BOOKMARK_MESSAGE = "waypoints.bookmark-storage";

export function descriptionsChanged(changes) {
  return ["description", "import", "purge"].includes(changes[BOOKMARK_SIGNAL]?.newValue?.kind);
}

export function connectBookmarkStorage({ watch = false } = {}) {
  const api = globalThis.browser ?? globalThis.chrome;
  const journal = createBookmarkStorage(api);
  // The journal also supports worker-free builds and the legacy recovery codec.
  if (!api.runtime?.getManifest?.()?.background) return journal;

  async function call(method, ...args) {
    const reply = await api.runtime.sendMessage({ type: BOOKMARK_MESSAGE, method, args });
    if (!reply) throw new Error("The bookmark store is unavailable. Try reopening YT Waypoints.");
    if (reply.error) throw new Error(reply.error);
    return reply.value;
  }

  const client = {
    ...journal,
    changed: (changes) => Object.hasOwn(changes, BOOKMARK_SIGNAL) || journal.changed(changes),
    imported: (changes) =>
      changes[BOOKMARK_SIGNAL]?.newValue?.kind === "import" || journal.imported(changes),
    read: (id) => call("read", id ?? null),
    expire: () => call("expire"),
  };
  if (watch) {
    client.save = (snapshot) => {
      const [id] = Object.keys(snapshot.videos);
      const { t, duration, channelName, channelUrl } = snapshot.videos[id];
      return call("savePlayback", id, snapshot.records[id].life.v, {
        t, duration: duration ?? 0,
        ...(channelName ? { channelName } : {}),
        ...(channelUrl ? { channelUrl } : {}),
      });
    };
  } else {
    client.save = async (snapshot) => {
      const edit = journal.createEdit(snapshot, "idb:");
      if (Object.keys(edit.records).length) await call("edit", edit);
    };
    for (const name of ["readTagDraft", "saveTagDraft", "importVideos", "trash", "restore", "purge", "emptyTrash", "readDescriptions", "searchDescriptions", "saveDescription", "importDescriptionTags", "captureDescription"])
      client[name] = (...args) => call(name, ...args);
  }
  return Object.freeze(client);
}
