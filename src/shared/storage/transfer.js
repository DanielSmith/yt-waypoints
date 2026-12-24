// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0
// JSON-only bookmark transfer. Imported fields are validated/whitelisted before
// any storage write; browser settings and arbitrary URLs are never imported.
import { isVideoId, normalizeChannelUrl, CHANNEL_URL_ISSUE } from "../youtube/youtube-values.js";
import { MARKERS } from "./marker-data.js";

const FORMAT_ID = "yt-waypoints";
const BOOKMARKS_FORMAT_VERSION = 1;
const MARKERS_FORMAT_VERSION = 2;
export const MAX_IMPORT_CHARACTERS = 5_000_000;
  const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
  const fields = [
    "id",
    "title",
    "t",
    "duration",
    "updated",
    "channelName",
    "channelUrl",
    "markers",
    "startNote",
  ];
  function pick(record) {
    if (!isObject(record)) throw new Error("Each video must be a JSON object.");
    const clean = Object.create(null);
    for (const field of fields) {
      const descriptor = Object.getOwnPropertyDescriptor(record, field);
      if (descriptor) {
        if (!Object.hasOwn(descriptor, "value")) throw new Error(`Invalid video ${field}.`);
        clean[field] = descriptor.value;
      }
    }
    return clean;
  }
  function number(value, name, fallback) {
    if (value === undefined && fallback !== undefined) return fallback;
    if (!Number.isSafeInteger(value) || value < 0) {
      throw new Error(`Invalid ${name} in video data.`);
    }
    return value;
  }
  function text(value, name, maxLength, fallback) {
    if (value === undefined) return fallback;
    if (typeof value !== "string" || value.length > maxLength) throw new Error(`Invalid ${name}.`);
    return (
      value
        .replace(/[\u0000-\u001f\u007f]/g, " ")
        .replace(/\s+/g, " ")
        .trim() || fallback
    );
  }
  function normalize(record, key) {
    record = pick(record);
    const id = Object.hasOwn(record, "id") ? record.id : key;
    if (!isVideoId(id) || (key !== undefined && id !== key)) {
      throw new Error("Invalid or mismatched YouTube video ID.");
    }
    const duration = number(record.duration, "duration", 0);
    const t = number(record.t, "playback position");
    const video = {
      id,
      title: text(record.title, "video title", 1000, id),
      t: duration ? Math.min(t, duration) : t,
      duration,
      updated: number(record.updated, "update timestamp", 0),
    };
    if (record.channelName !== undefined) {
      const name = text(record.channelName, "channel name", 200);
      if (name) video.channelName = name;
    }
    if (record.channelUrl !== undefined) {
      const channel = normalizeChannelUrl(record.channelUrl);
      if (channel.issue) {
        throw new Error(
          channel.issue === CHANNEL_URL_ISSUE.NOT_CHANNEL
            ? "Only YouTube channel URLs can be imported."
            : "Invalid channel URL.",
        );
      }
      video.channelUrl = channel.url;
    }
    if (record.markers !== undefined) video.markers = MARKERS.normalize(record.markers);
    if (record.startNote !== undefined) video.startNote = MARKERS.note(record.startNote);
    return video;
  }
  function parseJSON(text) {
    if (typeof text !== "string") throw new Error("Import must be JSON text.");
    if (text.length > MAX_IMPORT_CHARACTERS)
      throw new Error(
        `Import is too large (maximum ${MAX_IMPORT_CHARACTERS / 1_000_000} million characters).`,
      );
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error("Invalid JSON. Paste the complete videos export.");
    }
    return parsed;
  }
  function parseLegacy(parsed) {
    if (!isObject(parsed) && !Array.isArray(parsed))
      throw new Error("Paste a videos export, not a single JSON value.");
    if (
      isObject(parsed) &&
      Object.hasOwn(parsed, "format") &&
      (parsed.format !== FORMAT_ID ||
        ![BOOKMARKS_FORMAT_VERSION, MARKERS_FORMAT_VERSION].includes(parsed.version))
    ) {
      throw new Error("Unsupported videos export format or version.");
    }
    const records = isObject(parsed) && Object.hasOwn(parsed, "videos") ? parsed.videos : parsed;
    if (!isObject(records) && !Array.isArray(records))
      throw new Error("The export must contain a videos object or array.");
    const videos = Object.create(null);
    for (const [key, record] of Object.entries(records)) {
      const video = normalize(record, Array.isArray(records) ? undefined : key);
      if (!Object.hasOwn(videos, video.id) || video.updated > videos[video.id].updated)
        videos[video.id] = video;
    }
    return videos;
  }
  function merge(existing, incoming) {
    const videos = Object.assign(Object.create(null), existing);
    const counts = { added: 0, updated: 0, kept: 0 };
    for (const [id, record] of Object.entries(incoming)) {
      // Enforce the boundary here too, rather than trusting every caller to
      // have gone through parse(). Never spread an incoming/raw record.
      const imported = normalize(record, id);
      if (!Object.hasOwn(videos, id)) {
        videos[id] = imported;
        counts.added++;
        continue;
      }
      const local = videos[id];
      // A deliberate manual import chooses the pasted resume point. Local
      // autosave timestamps must not silently veto the user's selected source.
      const result = pick(imported);
      if (Object.hasOwn(imported, "markers") || Object.hasOwn(local, "markers")) {
        result.markers = MARKERS.merge(local.markers, imported.markers);
      }
      if (!Object.hasOwn(imported, "startNote") && Object.hasOwn(local, "startNote"))
        result.startNote = local.startNote;
      for (const field of ["channelName", "channelUrl"]) {
        if (!result[field] && local[field]) result[field] = local[field];
      }
      if ((!result.title || result.title === id) && local.title) result.title = local.title;
      if (!result.duration && local.duration) result.duration = local.duration;
      if (result.duration) result.t = Math.min(result.t, result.duration);
      if (
        fields.some((field) => JSON.stringify(result[field]) !== JSON.stringify(local[field])) ||
        Object.keys(local).some((field) => !fields.includes(field))
      ) {
        videos[id] = result;
        counts.updated++;
      } else counts.kept++;
    }
    return { videos, counts };
  }
  function stringify(videos) {
    return JSON.stringify(
      {
        format: FORMAT_ID,
        version: Object.values(videos).some(
          (video) => Object.hasOwn(video, "markers") || Object.hasOwn(video, "startNote"),
        )
          ? MARKERS_FORMAT_VERSION
          : BOOKMARKS_FORMAT_VERSION,
        videos: Object.fromEntries(
          Object.entries(videos)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([id, record]) => {
              const video = pick(record);
              if (Object.hasOwn(video, "markers"))
                video.markers = MARKERS.normalize(video.markers);
              if (Object.hasOwn(video, "startNote"))
                video.startNote = MARKERS.note(video.startNote);
              return [id, video];
            }),
        ),
      },
      null,
      2,
    );
  }
  const parse = (text) => parseLegacy(parseJSON(text));
  export { parse, parseJSON, parseLegacy, normalize, merge, stringify };
  export const TRANSFER = Object.freeze({
    parse,
    parseJSON,
    parseLegacy,
    normalize,
    merge,
    stringify,
    MAX_IMPORT_CHARACTERS,
  });
