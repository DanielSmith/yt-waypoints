// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0
import { createPopupList } from "../popup/popup-list.js";

const noop = () => {};
const current = {
  id: "samplevid01", title: "A bookmark with chapter and personal markers",
  t: 194, duration: 520, channelName: "Example channel", updated: 1795003200000,
};
const trashed = {
  id: "samplevid02", title: "A bookmark in the trash",
  t: 30, duration: 0, channelName: "Example channel", updated: 1795003200000,
};
const fmt = (seconds) => Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");

export function bindThemePopupPreview(frame, template, hostDocument, paintPalette) {
  const doc = hostDocument.implementation.createHTMLDocument("Waypoints popup preview");
  for (const link of hostDocument.querySelectorAll('link[rel="stylesheet"]')) {
    if (!/\/(?:tokens|popup|themes\/(?:light|dark))\.css$/.test(link.href)) continue;
    const copy = doc.importNode(link, false);
    copy.href = link.href;
    doc.head.append(copy);
  }
  const header = doc.importNode(template.querySelector("header"), true);
  const icon = header.querySelector("#about-toggle img");
  icon.src = new URL("icons/icon-48.png", hostDocument.baseURI).href;
  header.querySelector("#search").disabled = false;
  header.querySelector("#settings-toggle").disabled = false;
  doc.body.append(header, doc.importNode(template.getElementById("list"), false));
  doc.body.style.width = "100%";
  // The sample contains the real layout and rows without active extension commands.
  doc.body.inert = true;
  let theme;
  function paint() {
    const root = frame.contentDocument?.documentElement;
    if (!root || !theme) return;
    paintPalette(root, theme);
  }
  frame.addEventListener("load", () => {
    const preview = frame.contentDocument;
    const list = preview?.getElementById("list");
    if (!list) return;
    createPopupList({
      document: preview,
      listEl: list,
      searchEl: preview.getElementById("search"),
      clearSearchEl: preview.getElementById("clear-search"),
      getSearchResults: (eligible) => ({ ids: eligible.map(({ id }) => id) }),
      showSearchResults: noop,
      getVideos: () => ({ [current.id]: current }),
      getTrash: () => ({ [trashed.id]: trashed }),
      getSettings: () => ({ showThumbnails: false, showTrash: true, deletionMode: "timed" }),
      updateHeaderMode: noop,
      headerControl: () => preview.getElementById("search"),
      fmt,
      linkFor: () => "#",
      openVideo: noop,
      actions: { seekTo: noop, deleteVideo: noop, restoreTrashVideo: noop },
      enqueue: noop,
      setStatus: noop,
      refresh: noop,
      markers: {
        editorOpen: false,
        annotationPreview: () => "A moment to revisit",
        decorate(_, timeline) {
          const overlay = preview.createElement("div");
          overlay.className = "marker-overlay";
          for (const [origin, position] of [["chapter", 27], ["user", 61]]) {
            const marker = preview.createElement("span");
            marker.className = `marker-line marker-${origin}`;
            marker.style.setProperty("--marker-position", `${position}%`);
            overlay.append(marker);
          }
          timeline.append(overlay);
        },
      },
    }).renderList();
    paint();
  });
  frame.srcdoc = "<!doctype html>" + doc.documentElement.outerHTML;
  return (next) => {
    theme = next;
    paint();
  };
}
