// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0
// A detached, minimal query view. No independently editable bookmark library.
import "../youtube/youtube-values.js";
import "../storage/marker-data.js";
import { readVideoTags } from "./alap-data.mjs";
import { readPostedTime } from "./alap-posted-time.mjs";
const { isVideoId, channelUrlSegment } = globalThis.WAYPOINTS_YOUTUBE_VALUES;
function scalar(record, field) {
  const descriptor = Object.getOwnPropertyDescriptor(record, field);
  if (!descriptor) return undefined;
  if (!descriptor.enumerable || !Object.hasOwn(descriptor, "value"))
    throw new Error("Search requires own data fields.");
  return descriptor.value;
}
const text = (value) => (typeof value === "string" ? value : "");
const positive = (value) =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
export function createVideoCatalog(videos, { includeAnnotations = false, includeRegexAnnotations = false } = {}) {
  if (!Array.isArray(videos)) throw new Error("Search requires a video array.");
  const seen = new Set(),
    records = [],
    allLinks = Object.create(null),
    videoIds = new Map();
  for (const video of videos) {
    if (
      !video ||
      typeof video !== "object" ||
      Array.isArray(video) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(video))
    )
      throw new Error("Search requires plain bookmark records.");
    const id = scalar(video, "id");
    if (!isVideoId(id) || seen.has(id)) throw new Error("Search requires unique, valid video IDs.");
    seen.add(id);
    const key = `video_${records.length}`;
    const record = {
      id,
      key,
      title: text(scalar(video, "title")),
      channelName: text(scalar(video, "channelName")),
      channelHandle: channelUrlSegment(scalar(video, "channelUrl")),
      tags: readVideoTags(video),
    };
    if (includeAnnotations || includeRegexAnnotations) {
      record.annotations = [
        text(scalar(video, "startNote")),
        ...(scalar(video, "markers") ?? []).map(globalThis.WAYPOINTS_MARKERS.annotation),
      ];
    }
    allLinks[key] = {
      tags: record.tags.map((tag) => tag.toLowerCase()),
      label: record.title,
      title: record.title,
      channel: record.channelName,
      duration: positive(scalar(video, "duration")),
      updated: positive(scalar(video, "updated")),
      posted: readPostedTime(scalar(video, "posted")),
    };
    videoIds.set(key, record.id);
    records.push(record);
  }
  return { records, allLinks, videoIds };
}
export function matchVideoText(records, text, {
  includeChannelNames = true,
  includeTags = false,
  includeAnnotations = false,
  descriptionIds,
} = {}) {
  const needle = text.toLocaleLowerCase();
  return records
    .filter(
      (record) =>
        !needle ||
        record.title.toLocaleLowerCase().includes(needle) ||
        (includeTags && record.tags.some((tag) => tag.toLowerCase().includes(needle))) ||
        (includeAnnotations &&
          record.annotations?.some((note) => note.toLocaleLowerCase().includes(needle))) ||
        descriptionIds?.has(record.id) ||
        (includeChannelNames &&
          [record.channelName, record.channelHandle].some((value) =>
            value.toLocaleLowerCase().includes(needle),
          )),
    )
    .map((record) => record.id);
}
