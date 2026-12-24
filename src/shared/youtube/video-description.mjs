// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0
import { suggestTagSlug } from "../alap/alap-data.mjs";

export function descriptionTags(text) {
  const tags = [];
  for (const [, hashtag] of text.matchAll(/(?:^|[\s([{])#([\p{L}\p{N}\p{M}_-]+)(?![\p{L}\p{N}\p{M}_-])/gu)) {
    try {
      tags.push(suggestTagSlug(hashtag, { preserveCase: true }));
    } catch {
      // Some hashtags cannot produce a supported ASCII slug.
    }
  }
  return tags;
}

export function normalizeDescription(text) {
  if (typeof text !== "string" || text.length > 10_000)
    throw new Error("Invalid video description.");
  return text.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim();
}

const YOUTUBE_ORIGINS = new Set([
  "https://www.youtube.com",
  "https://m.youtube.com",
  "https://youtube.com",
]);

function readJsonObjectAt(text, start) {
  if (text[start] !== "{") return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === "\"") inString = false;
      continue;
    }
    if (ch === "\"") inString = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

function extractYouTubeVideoDetails(html, id) {
  if (typeof html !== "string" || !/^[A-Za-z0-9_-]{11}$/.test(id)) return null;
  const pattern = /(?:ytInitialPlayerResponse|window\[["']ytInitialPlayerResponse["']\])\s*=\s*\{/g;
  for (const match of html.matchAll(pattern)) {
    const jsonText = readJsonObjectAt(html, match.index + match[0].length - 1);
    if (!jsonText) continue;
    try {
      const parsed = JSON.parse(jsonText);
      const details = parsed?.videoDetails;
      if (details?.videoId === id) return details;
    } catch {
      // Keep scanning in case an earlier match was inside another script string.
    }
  }
  return null;
}

export function extractYouTubeDescription(html, id) {
  if (typeof html !== "string" || !/^[A-Za-z0-9_-]{11}$/.test(id))
    return { error: "Could not read video info from YouTube." };
  const details = extractYouTubeVideoDetails(html, id);
  if (typeof details?.shortDescription === "string")
    return { id, description: details.shortDescription.slice(0, 10_000) };
  return { error: "Could not find this video’s description on YouTube." };
}

export function extractYouTubeKeywords(html, id) {
  if (typeof html !== "string" || !/^[A-Za-z0-9_-]{11}$/.test(id))
    return { error: "Could not read creator tags from YouTube." };
  const details = extractYouTubeVideoDetails(html, id);
  if (!details) return { error: "Could not find this video’s tags on YouTube." };
  const items = Array.isArray(details.keywords) ? details.keywords : [];
  const keywords = [];
  for (let i = 0; i < Math.min(items.length, 100); i++) {
    const item = items[i];
    if (typeof item === "string" && item.length > 0 && item.length <= 256) keywords.push(item);
  }
  return { id, keywords: [...new Set(keywords)] };
}

async function fetchYouTubeWatchHtml(id, fetchImpl = globalThis.fetch) {
  if (!/^[A-Za-z0-9_-]{11}$/.test(id))
    return { error: "Invalid video ID." };
  if (typeof fetchImpl !== "function")
    return { error: "Fetching video info is unavailable in this environment." };
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 15_000) : null;
  try {
    const response = await fetchImpl(`https://www.youtube.com/watch?v=${encodeURIComponent(id)}`, {
      credentials: "include",
      redirect: "follow",
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!response?.ok)
      return { error: "Could not load video info from YouTube." };
    if (response.url) {
      let origin;
      try {
        origin = new URL(response.url).origin;
      } catch {
        origin = "";
      }
      if (!YOUTUBE_ORIGINS.has(origin))
        return { error: "Could not load video info from YouTube." };
    }
    return { html: await response.text() };
  } catch (error) {
    if (error?.name === "AbortError")
      return { error: "Timed out while getting video info from YouTube." };
    return { error: "Could not load video info from YouTube." };
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

export async function fetchYouTubeDescription(id, fetchImpl = globalThis.fetch) {
  const result = await fetchYouTubeWatchHtml(id, fetchImpl);
  if (result.error) return result;
  return extractYouTubeDescription(result.html, id);
}

export async function fetchYouTubeKeywords(id, fetchImpl = globalThis.fetch) {
  const result = await fetchYouTubeWatchHtml(id, fetchImpl);
  if (result.error) return result;
  return extractYouTubeKeywords(result.html, id);
}

// Runs as a serialized function in the matching watch tab.
export function readYouTubeDescription(id) {
  const videoId = () => new URLSearchParams(location.search).get("v");
  const watchPage = () => document.querySelector("ytd-watch-flexy:not([hidden])");
  if (location.pathname !== "/watch" || videoId() !== id)
    return { error: "The YouTube tab changed videos." };
  const watch = watchPage();
  if (watch?.getAttribute("video-id") !== id)
    return { error: "The video description is still loading." };

  // The full text is available before YouTube renders its expanded content.
  // Older Firefox injects in the isolated world and exposes page objects via
  // wrappedJSObject. Read their data without returning any page-owned objects.
  let description;
  const page = globalThis.wrappedJSObject || globalThis;
  const element = document.querySelector("#movie_player");
  const player = element?.wrappedJSObject || element;
  try {
    const details = player?.getPlayerResponse?.()?.videoDetails;
    if (details?.videoId === id && typeof details.shortDescription === "string")
      description = details.shortDescription;
  } catch { /* The initial player model remains available on some watch pages. */ }
  if (!description) {
    const initial = page.ytInitialPlayerResponse?.videoDetails;
    if (initial?.videoId === id && typeof initial.shortDescription === "string")
      description = initial.shortDescription;
  }
  if (!description) {
    const expander = watch.querySelector("#description-inline-expander");
    for (const node of expander?.querySelectorAll("#description-text, #expanded yt-attributed-string") || []) {
      const text = (node.innerText || node.textContent || "").trim();
      if (text) {
        description = text;
        break;
      }
    }
  }
  if (description === undefined) return { error: "YouTube has not supplied the full description yet." };
  if (location.pathname !== "/watch" || videoId() !== id || watchPage() !== watch ||
      watch.getAttribute("video-id") !== id)
    return { error: "The YouTube tab changed videos." };
  return { id, description: description.slice(0, 10_000) };
}
