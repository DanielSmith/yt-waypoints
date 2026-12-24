// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0
import { createBookmarkStorage } from "./storage.js";
import { isVideoId } from "../youtube/youtube-values.js";
import { PLAYER_RESULTS } from "../youtube/player-results.js";
import { BOOKMARK_MESSAGE } from "./bookmark-client.mjs";
import { BOOKMARK_SIGNAL, createIndexedBookmarks, isJournalKey } from "./indexed-bookmarks.mjs";
import { descriptionTags, normalizeDescription, readYouTubeDescription } from "../youtube/video-description.mjs";
import { ALAP_LIMITS } from "../alap/alap-data.mjs";

const pageMethods = new Set([
  "readTagDraft", "saveTagDraft",
  "trash", "restore", "purge", "emptyTrash", "expire",
]);

export function startBookmarkOwner(
  api,
  indexedDB = globalThis.indexedDB,
  { playerResults = PLAYER_RESULTS } = {},
) {
  const local = api.storage.local;
  const rules = createBookmarkStorage(api);
  const backend = createIndexedBookmarks({ indexedDB, local, rules, announce });
  const storage = createBookmarkStorage(api, backend);
  let pending = Promise.resolve();
  let initialized = false;
  let pendingJournal = {};

  async function announce(kind) {
    try {
      await local.set({ [BOOKMARK_SIGNAL]: { kind, nonce: crypto.randomUUID() } });
    } catch (error) {
      // The transaction is already durable. A failed refresh signal must not
      // cause an acknowledged operation to be applied a second time.
      console.warn("Could not announce bookmark changes.", error);
    }
  }

  function enqueue(action) {
    const next = pending.then(action);
    pending = next.catch(() => {});
    return next;
  }

  async function migrate(captured) {
    initialized = false;
    pendingJournal = { ...pendingJournal, ...captured };
    await backend.migrate(pendingJournal);
    pendingJournal = {};
    initialized = true;
  }

  function youtubeDocument(sender) {
    if (sender.frameId !== 0 || !sender.tab) return null;
    try {
      const url = new URL(sender.url);
      if ((url.protocol === "https:" || url.protocol === "http:") &&
          (url.hostname === "youtube.com" || url.hostname.endsWith(".youtube.com"))) return url;
    } catch { /* No matching YouTube document. */ }
    return null;
  }

  async function readPlayback(id) {
    const { videos, records, importedPositions } = await storage.read(id);
    const video = videos[id];
    if (!video) return { videos: {}, records: {}, importedPositions: null };
    const { t, duration, channelName, channelUrl } = video;
    return {
      videos: { [id]: { t, duration, channelName, channelUrl } },
      records: { [id]: { life: { v: records[id].life.v } } },
      importedPositions,
    };
  }

  async function savePlayback(id, lifetime, fields) {
    const info = playerResults.metadata({ ...fields, id, title: id }, id);
    const snapshot = await storage.read(id);
    const video = snapshot.videos[id];
    if (!video || JSON.stringify(snapshot.records[id].life.v) !== JSON.stringify(lifetime))
      return false;
    if (video.duration && info.duration && Math.abs(video.duration - info.duration) > 2) return false;
    const duration = info.duration || video.duration;
    if (duration && info.t > duration) return false;
    snapshot.videos[id] = {
      ...video,
      t: info.t,
      duration,
      ...(info.channelName ? { channelName: info.channelName } : {}),
      ...(info.channelUrl ? { channelUrl: info.channelUrl } : {}),
      updated: Date.now(),
    };
    await storage.save(snapshot);
    return true;
  }

  async function readDescriptionFromTab(tabId, id) {
    if (!api.scripting?.executeScript) return null;
    const request = { target: { tabId, frameIds: [0] }, func: readYouTubeDescription, args: [id] };
    let results;
    try {
      results = await api.scripting.executeScript({ ...request, world: "MAIN" });
    } catch (error) {
      const message = typeof error?.message === "string" ? error.message : "";
      if (!/world.*(?:MAIN|unsupported|invalid)|(?:unexpected|unsupported).*world/i.test(message))
        return null;
      try {
        results = await api.scripting.executeScript(request);
      } catch {
        return null;
      }
    }
    if (!Array.isArray(results) || results.length !== 1) return null;
    const response = results[0];
    if (!response || response.frameId !== 0 || response.error || response.result == null)
      return null;
    const validated = playerResults.validate("description", response.result, id, [id]);
    return validated.error ? null : validated;
  }

  async function captureDescription(tabId, id) {
    const lifetime = await enqueue(async () => {
      if (!initialized) await migrate();
      const snapshot = await storage.read(id);
      if (!snapshot.videos[id]) return null;
      const saved = await backend.readDescriptions([id]);
      if (saved[id]?.trim()) return null;
      return snapshot.records[id]?.life?.v ?? null;
    });
    if (!lifetime) return false;
    const result = await readDescriptionFromTab(tabId, id);
    if (!result) return false;
    const text = normalizeDescription(result.description);
    return enqueue(async () => {
      if (!initialized) await migrate();
      const snapshot = await storage.read(id);
      if (!snapshot.videos[id] ||
          JSON.stringify(snapshot.records[id]?.life?.v) !== JSON.stringify(lifetime))
        return false;
      const saved = await backend.saveDescription(id, lifetime, text);
      const tags = descriptionTags(saved);
      if (tags.length) await storage.importDescriptionTags(id, lifetime, tags);
      return true;
    });
  }

  function requestFor(method, args, sender) {
    if (sender.id !== api.runtime.id || !Array.isArray(args))
      throw new Error("Invalid bookmark request.");
    const extensionPage = sender.url?.split(/[?#]/, 1)[0];
    if (extensionPage === api.runtime.getURL("popup.html") ||
        extensionPage === api.runtime.getURL("workspace.html")) {
      if (method === "read") return () => storage.read(args[0] ?? undefined);
      if (method === "edit") return () => backend.commit(args[0]);
      if (method === "readDescriptions" && Array.isArray(args[0]) &&
          args[0].every(isVideoId))
        return () => backend.readDescriptions(args[0]);
      if (method === "searchDescriptions" && typeof args[0] === "string" &&
          args[0].length <= ALAP_LIMITS.expressionCharacters && args[0].trim())
        return () => backend.searchDescriptions(args[0].trim().toLocaleLowerCase());
      if (method === "saveDescription" && isVideoId(args[0]))
        return () => backend.saveDescription(args[0], args[1], normalizeDescription(args[2]));
      if (method === "importDescriptionTags" && isVideoId(args[0]))
        return async () => {
          const [id, lifetime] = args;
          const saved = await backend.readDescriptions([id]);
          return storage.importDescriptionTags(id, lifetime, descriptionTags(saved[id] ?? ""));
        };
      if (method === "importVideos") return () => {
        const [videos, options] = args;
        const descriptions = options?.descriptions;
        if (!descriptions) return storage.importVideos(videos, options);
        const clean = Object.fromEntries(Object.entries(descriptions).map(([id, text]) => {
          if (!Object.hasOwn(videos, id)) throw new Error("Description is missing its video.");
          return [id, normalizeDescription(text)];
        }));
        return storage.importVideos(videos, { ...options, descriptions: clean });
      };
      if (pageMethods.has(method)) return () => storage[method](...args);
    }
    const url = youtubeDocument(sender);
    if (url && method === "expire") return () => storage.expire();
    const id = url?.searchParams.get("v");
    if (url?.pathname === "/watch" && id === args[0] && isVideoId(id)) {
      if (method === "read") return () => readPlayback(id);
      if (method === "savePlayback") return () => savePlayback(id, args[1], args[2]);
    }
    throw new Error("Bookmark operation is unavailable for this page.");
  }

  api.runtime.onMessage.addListener((message, sender, reply) => {
    if (message?.type !== BOOKMARK_MESSAGE) return;
    const extensionPage = sender.id === api.runtime.id && sender.url?.split(/[?#]/, 1)[0];
    if (message.method === "captureDescription" &&
        (extensionPage === api.runtime.getURL("popup.html") ||
          extensionPage === api.runtime.getURL("workspace.html")) &&
        Array.isArray(message.args) &&
        Number.isInteger(message.args[0]) &&
        isVideoId(message.args[1])) {
      captureDescription(message.args[0], message.args[1])
        .then((value) => reply({ value }), (error) => reply({ error: error.message }));
      return true;
    }
    let action;
    try {
      action = requestFor(message.method, message.args, sender);
    } catch (error) {
      reply({ error: error.message });
      return;
    }
    enqueue(async () => {
      if (!initialized) await migrate();
      return action();
    }).then((value) => reply({ value }), (error) => reply({ error: error.message }));
    return true;
  });

  api.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    const captured = Object.fromEntries(Object.entries(changes)
      .filter(([key, change]) => isJournalKey(key) && change.newValue !== undefined)
      .map(([key, change]) => [key, change.newValue]));
    if (Object.keys(captured).length)
      void enqueue(() => migrate(captured)).catch((error) => console.error("Late bookmark journal migration failed.", error));
  });

  async function resumeWatchTabs() {
    const tabs = await api.tabs.query({ url: "*://*.youtube.com/watch*" });
    await Promise.allSettled(tabs.filter((tab) => tab.id !== undefined).map((tab) =>
      api.scripting.executeScript({
        target: { tabId: tab.id },
        files: ["content-scripts/content.js"],
      }),
    ));
  }

  api.runtime.onInstalled.addListener(({ reason }) => {
    if (reason !== "install" && reason !== "update") return;
    void enqueue(() => migrate()).then(resumeWatchTabs)
      .catch((error) => console.error("Bookmark store initialization failed.", error));
  });
}
