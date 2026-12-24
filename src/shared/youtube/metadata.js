// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0
// Self-contained so the same function works in a content script and when
// scripting.executeScript serializes it into the YouTube page.
export const readYouTubeMetadata = function readMetadata(expectedId = null) {
  const id = new URLSearchParams(location.search).get("v");
  if (expectedId && id !== expectedId)
    return { error: "This tab changed videos. Select the current video and try again." };
  const watch = document.querySelector("ytd-watch-flexy:not([hidden])");
  if (watch?.getAttribute("video-id") && watch.getAttribute("video-id") !== id)
    return { error: "The video is still changing. Wait for it to load and try again." };
  const video = document.querySelector("video");
  if (video && !Number.isFinite(video.currentTime))
    return { error: "The playback position is not ready. Wait for it to load and try again." };
  const info = {
    id,
    t: video ? Math.floor(video.currentTime) : 0,
    duration: video && Number.isFinite(video.duration) ? Math.floor(video.duration) : 0,
    title: document.title.replace(/^\(\d+\)\s*/, "").replace(/\s*-\s*YouTube$/, ""),
  };
  const cleanText = (value) =>
    typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  const parseChannelUrl = (href) => {
    if (typeof href !== "string" || !href) return "";
    try {
      const url = new URL(href, location.href);
      if (
        !["youtube.com", "www.youtube.com", "m.youtube.com"].includes(url.hostname) ||
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        url.port ||
        !/^\/(?:@[^/]+|channel\/[^/]+|c\/[^/]+|user\/[^/]+)\/?$/.test(url.pathname)
      )
        return "";
      return "https://www.youtube.com" + url.pathname.replace(/\/$/, "");
    } catch {
      return "";
    }
  };
  const channelUrlFromId = (channelId) =>
    typeof channelId === "string" && /^[A-Za-z0-9_-]+$/.test(channelId)
      ? parseChannelUrl("https://www.youtube.com/channel/" + channelId)
      : "";
  const scope = watch || document;
  const owner = scope.querySelector(
    "#owner #channel-name a[href], ytd-video-owner-renderer #channel-name a[href], " +
      "ytm-slim-owner-renderer a[href], ytm-video-owner-renderer a[href]",
  );
  const ownerName = cleanText(owner?.textContent);
  if (ownerName) {
    const channelUrl = parseChannelUrl(owner.getAttribute("href"));
    if (channelUrl) {
      info.channelName = ownerName;
      info.channelUrl = channelUrl;
    }
    return info;
  }
  const collabLink = scope.querySelector(
    "#owner #attributed-channel-name a[href], ytd-video-owner-renderer #attributed-channel-name a[href]",
  );
  const collabLinkName = cleanText(collabLink?.textContent);
  if (collabLinkName) {
    const channelUrl = parseChannelUrl(collabLink.getAttribute("href"));
    if (channelUrl) {
      info.channelName = collabLinkName;
      info.channelUrl = channelUrl;
      return info;
    }
  }
  const collabEl = scope.querySelector(
    "#owner #attributed-channel-name, ytd-video-owner-renderer #attributed-channel-name",
  );
  const collabName = cleanText(collabEl?.textContent);
  let details = null;
  try {
    const page = globalThis.wrappedJSObject || globalThis;
    const playerEl = document.querySelector("#movie_player");
    const player = playerEl?.wrappedJSObject || playerEl;
    const liveDetails = player?.getPlayerResponse?.()?.videoDetails;
    if (liveDetails?.videoId === id) details = liveDetails;
    else if (page.ytInitialPlayerResponse?.videoDetails?.videoId === id)
      details = page.ytInitialPlayerResponse.videoDetails;
  } catch {
    // Missing or changing player metadata must never prevent bookmarking.
  }
  const fallbackName = collabName || cleanText(details?.author);
  if (fallbackName) {
    info.channelName = fallbackName;
    const channelUrl = channelUrlFromId(details?.channelId);
    if (channelUrl) info.channelUrl = channelUrl;
  }
  return info;
}
