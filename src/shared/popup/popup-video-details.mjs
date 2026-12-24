// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0
import { createTagFields } from "../alap/alap-tag-fields.mjs";
import { normalizeVideoTags } from "../alap/alap-data.mjs";
import { descriptionTags, fetchYouTubeDescription, normalizeDescription } from "../youtube/video-description.mjs";
import { animateHeight } from "./popup-disclosures.js";
import { restoreFocus } from "./popup-dom.js";

export function createVideoDetails({ document, storage, player, listEl, headerControl, getVideos, isExpanded, canOpen, refreshList, setStatus, fetchDescription = fetchYouTubeDescription }) {
  const $ = (id) => document.getElementById("video-details-" + id);
  let current, fields, home, motion, observer, closing;
  const status = (text) => { $("tag-status").textContent = text; };
  const canEdit = () => Boolean(current?.base && !current.inTrash && !current.conflict && !closing);

  function updateTags(redraw = false) {
    const readOnly = current.inTrash || current.conflict;
    $("tag-entry").hidden = readOnly;
    $("tag-fields").disabled = !canEdit();
    const existing = new Set(current.tags.map((tag) => tag.toLowerCase()));
    $("import-tags").hidden = !canEdit() ||
      !current.descriptionTags?.some((tag) => !existing.has(tag.toLowerCase()));
    if (redraw) fields.render();
  }

  function saveTags(next) {
    const draft = current;
    const before = draft.tags;
    const after = normalizeVideoTags(next);
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    draft.tags = after;
    status("");
    updateTags(true);
    queueTagSave(draft, () => storage.saveTagDraft({ ...draft.base, tags: before }, after));
  }

  function queueTagSave(draft, action) {
    const write = Promise.resolve(draft.pending).then(async () => {
      const tags = await action();
      draft.base = { ...draft.base, tags };
    }).catch((error) => {
      if (current === draft && !closing) status(error.message);
      else setStatus(error.message);
    });
    draft.pending = write;
    void write.then(() => {
      if (draft.pending !== write) return;
      draft.pending = undefined;
      if (current !== draft || closing) return;
      draft.tags = draft.base.tags;
      updateTags(true);
    });
  }

  function keepVisible() {
    const panel = $("panel");
    if (!current || closing || typeof panel.getBoundingClientRect !== "function") return;
    const viewport = listEl.getBoundingClientRect();
    const bounds = panel.parentNode.getBoundingClientRect();
    if (bounds.height > viewport.height || bounds.top < viewport.top)
      listEl.scrollTop += bounds.top - viewport.top;
    else if (bounds.bottom > viewport.bottom - 4)
      listEl.scrollTop += bounds.bottom - viewport.bottom + 4;
  }

  function close() {
    if (closing) return closing;
    if (!current) return;
    fields.flush();
    const { id, toggle } = current;
    const panel = $("panel");
    const height = panel.getBoundingClientRect?.().height ?? 0;
    motion?.cancel();
    const animation = animateHeight(panel, height, 0);
    closing = Promise.resolve(animation?.finished).catch(() => {}).then(() => {
      observer?.disconnect();
      observer = undefined;
      panel.hidden = true;
      animation?.cancel();
      motion = undefined;
      toggle.setAttribute("aria-expanded", "false");
      home.append(panel);
      current = undefined;
      for (const node of [document.body, document.documentElement]) node.classList.remove("video-details-open");
      refreshList();
      restoreFocus({ rowId: id, listEl, fallback: headerControl });
    }).finally(() => { closing = undefined; });
    return closing;
  }

  function bind() {
    home = $("panel").parentNode;
    fields = createTagFields({
      form: $("tags"), input: $("tag-input"), list: $("tag-list"),
      suggestions: $("suggestions"),
      getDraft: () => current,
      getSuggestions: () => Object.values(getVideos()).flatMap((video) => video.tags ?? []),
      canEdit,
      onError: status,
      autoSave: saveTags,
    });
    $("fetch").addEventListener("click", () => {
      void fetchAndSaveDescription(current);
    });
    $("import-tags").addEventListener("click", () => {
      fields.add(current.descriptionTags);
      if ($("import-tags").hidden) $("description").querySelector("summary").focus();
    });
  }

  function showFetchButton(message = "") {
    const fetchButton = $("fetch");
    fetchButton.hidden = !canEdit() || !storage.saveDescription;
    fetchButton.disabled = false;
    $("description-text").textContent = message;
  }

  function showDescription(text) {
    const fetchButton = $("fetch");
    const hadFetchFocus = document.activeElement === fetchButton;
    fetchButton.hidden = true;
    fetchButton.disabled = false;
    $("description-text").textContent = text || "This video has no description.";
    current.descriptionTags = descriptionTags(text);
    const draft = current;
    if (canEdit() && draft.descriptionTags.length && storage.readDescriptions) {
      queueTagSave(draft, () => storage.importDescriptionTags(draft.id, draft.base.lifetime));
    }
    updateTags();
    if (hadFetchFocus) {
      const target = $("import-tags").hidden ? $("description").querySelector("summary") : $("import-tags");
      target?.focus();
    }
  }

  async function readFromOpenTab(id) {
    const tab = await player.findVideoTab(id);
    if (!tab) return null;
    return player.inPlayer(tab.id, "description", [id]);
  }

  async function fetchAndSaveDescription(draft) {
    if (!draft || current !== draft || closing || !canEdit() || !storage.saveDescription) return;
    const { id } = draft;
    const fetchButton = $("fetch");
    fetchButton.disabled = true;
    $("description-text").textContent = "Getting info…";
    try {
      let result = await readFromOpenTab(id);
      if (current !== draft || closing) return;
      if (!result || result.error) {
        result = await fetchDescription(id);
        if (current !== draft || closing) return;
      }
      if (result.error) {
        showFetchButton(result.error);
        return;
      }
      const saved = await storage.saveDescription(id, draft.base.lifetime, normalizeDescription(result.description));
      if (current === draft && !closing) showDescription(saved);
    } catch (error) {
      if (current === draft && !closing) showFetchButton(error.message);
    }
  }

  async function loadDescription(draft) {
    const { id } = draft;
    const target = $("description-text");
    try {
      const descriptions = await storage.readDescriptions?.([id]);
      if (current !== draft || closing) return;
      const savedText = descriptions?.[id];
      if (savedText?.trim()) {
        showDescription(savedText);
        return;
      }
      if (draft.inTrash || !storage.saveDescription) {
        $("fetch").hidden = true;
        target.textContent = "No saved description.";
        return;
      }
      if (!draft.base) {
        showFetchButton("");
        return;
      }
      const result = await readFromOpenTab(id);
      if (current !== draft || closing) return;
      if (!result || result.error) {
        showFetchButton("");
        return;
      }
      const saved = await storage.saveDescription(id, draft.base.lifetime, normalizeDescription(result.description));
      if (current === draft && !closing) showDescription(saved);
    } catch (error) {
      if (current === draft && !closing) showFetchButton(error.message);
    }
  }

  async function toggle(video, inTrash) {
    if (!isExpanded() || !canOpen() || closing) return;
    if (current?.id === video.id) return close();
    if (current) {
      await close();
      if (current || !isExpanded() || !canOpen()) return;
    }
    const button = listEl.querySelector(`.video-details-toggle[data-id="${CSS.escape(video.id)}"]`);
    if (!button) return;
    if (!fields) bind();
    const panel = $("panel");
    const draft = { id: video.id, inTrash, toggle: button, tags: [...(video.tags ?? [])] };
    current = draft;
    $("description").open = false;
    $("fetch").hidden = true;
    $("fetch").disabled = false;
    $("description-text").textContent = "Loading description…";
    fields.reset();
    status(inTrash ? "Restore this bookmark to edit its tags." : "");
    updateTags(true);
    button.parentNode.append(panel);
    button.setAttribute("aria-expanded", "true");
    panel.hidden = false;
    for (const node of [document.body, document.documentElement]) node.classList.add("video-details-open");
    motion = animateHeight(panel, 0, panel.scrollHeight);
    const animation = motion;
    if (animation) void animation.finished.then(() => {
      if (motion !== animation) return;
      motion = undefined;
      animation.cancel();
      keepVisible();
    }, () => {});
    if (typeof ResizeObserver === "function") {
      observer = new ResizeObserver(keepVisible);
      observer.observe(panel);
    }
    button.focus({ preventScroll: true });
    keepVisible();
    if (!inTrash) {
      try {
        const base = await storage.readTagDraft(video.id);
        if (current !== draft || closing) return;
        draft.base = base;
        draft.tags = [...base.tags];
        updateTags(true);
      } catch (error) {
        if (current === draft && !closing) status(error.message);
      }
    }
    if (current === draft && !closing) await loadDescription(draft);
  }

  function sync(snapshot, expanded) {
    if (!current) return;
    if (!expanded) return close();
    if (!current.base || current.conflict) return;
    const { id, lifetime } = current.base;
    if (!snapshot.videos[id] ||
        JSON.stringify(snapshot.records[id]?.life.v) !== JSON.stringify(lifetime)) {
      current.conflict = true;
      $("fetch").hidden = true;
      status("This bookmark changed. Reopen its video details to edit the current tags.");
      updateTags(true);
    } else if (!current.pending) {
      const tags = snapshot.videos[id].tags ?? [];
      if (JSON.stringify(current.tags) !== JSON.stringify(tags)) {
        current.base = { ...current.base, tags };
        current.tags = tags;
        updateTags(true);
      }
    }
  }

  return {
    toggle, close, sync,
    ownsFocus(node) { return Boolean(current?.toggle.parentNode.contains(node)); },
    get isOpen() { return Boolean(current); },
  };
}
