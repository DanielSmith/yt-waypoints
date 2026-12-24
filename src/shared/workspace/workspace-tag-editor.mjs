// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0
// Tag draft editor and YouTube creator-tag suggestions for the Search workspace.
import { normalizeVideoTags } from "../alap/alap-data.mjs";
import { fetchCreatorTags, creatorTagOptions } from "../youtube/creator-tags.mjs";
import { createTagFields } from "../alap/alap-tag-fields.mjs";

export function createWorkspaceTagEditor({
  api,
  storage,
  $,
  textNode,
  titleOf,
  getVideos,
  getRecords,
  getCatalog,
  renderVideos,
  refreshWorkspace,
  tagStatus,
}) {
  const sameTags = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  let tagDraft;
  let tagBusy = false;

  const isDirty = () =>
    Boolean(
      tagDraft &&
        (!sameTags(tagDraft.base.tags, tagDraft.tags) || Boolean($("tag-input").value.trim())),
    );

  function tagConflict() {
    if (!tagDraft) return false;
    const { id, lifetime } = tagDraft.base;
    return !getVideos()[id] || JSON.stringify(getRecords()[id]?.life.v) !== JSON.stringify(lifetime);
  }

  function updateTagControls() {
    $("tags-save").disabled = tagBusy || tagConflict() || !isDirty();
    $("tags-cancel").disabled = tagBusy;
    $("creator-read").disabled = !tagDraft || tagBusy || tagConflict() || tagDraft.reading;
    $("creator-add").disabled = !tagDraft || tagBusy || tagConflict();
    if (tagConflict())
      tagStatus(
        "This bookmark changed or was removed. Your draft is kept. Cancel and reopen the bookmark to edit its current tags.",
      );
  }

  function renderCreatorOptions() {
    if (!tagDraft) return;
    const choices = creatorTagOptions(tagDraft.keywords, tagDraft.tags, tagDraft.removedTags);
    const list = $("creator-list");
    const selected = new Set(
      [...list.querySelectorAll("input:checked")].map((input) => input.value),
    );
    list.replaceChildren(
      ...choices.map(({ original, tag, reason }) => {
        const row = textNode("li", "");
        const label = textNode("label", "");
        const box = document.createElement("input");
        box.type = "checkbox";
        box.value = tag || "";
        box.disabled = Boolean(reason);
        box.checked = !reason && selected.has(tag);
        const text = textNode("span", original);
        if (tag || reason)
          text.append(textNode("small", [tag, reason].filter(Boolean).join(" · ")));
        label.append(box, text);
        row.append(label);
        return row;
      }),
    );
    const hasAvailable = choices.some((choice) => !choice.reason);
    $("creator-add").hidden = !hasAvailable;
    $("creator-add").disabled = tagConflict() || tagBusy;
    return hasAvailable;
  }

  async function readCreatorSuggestions() {
    const draft = tagDraft;
    if (!draft || draft.reading || tagBusy || tagConflict()) return;
    draft.reading = true;
    $("creator-read").disabled = true;
    $("creator-status").textContent = "Reading creator tags…";
    draft.keywords = [];
    renderCreatorOptions();
    try {
      const keywords = await fetchCreatorTags(api, draft.base.id);
      if (tagDraft !== draft || tagConflict()) return;
      draft.keywords = keywords;
      $("creator-list").replaceChildren();
      const hasAvailable = renderCreatorOptions();
      $("creator-status").textContent = !keywords.length
        ? "YouTube supplied no creator tags for this video."
        : hasAvailable
          ? "Select tags to add. Save tags to apply them to the bookmark."
          : "None of these creator tags can be added to the current draft.";
    } catch (error) {
      if (tagDraft === draft && !tagConflict()) $("creator-status").textContent = error.message;
    } finally {
      draft.reading = false;
      if (tagDraft === draft) {
        if (tagConflict())
          $("creator-status").textContent = "Reopen the bookmark to read creator tags.";
        updateTagControls();
      }
    }
  }

  function render() {
    $("tags").hidden = !tagDraft;
    $("creator-tags").hidden = !tagDraft;
    if (!tagDraft) return;
    const id = tagDraft.base.id;
    const videos = getVideos();
    $("video-title").textContent = videos[id] ? titleOf(videos[id]) : tagDraft.title;
    tagFields.render();
    updateTagControls();
  }

  async function open(id) {
    if (tagBusy || tagDraft?.base.id === id) return;
    if (isDirty())
      return tagStatus("Save or cancel the current tag draft before choosing another video.");
    tagBusy = true;
    try {
      const base = await storage.readTagDraft(id);
      tagDraft = {
        base,
        tags: [...base.tags],
        title: getVideos()[id]?.title || id,
        keywords: [],
        removedTags: new Set(),
        reading: false,
      };
      $("creator-status").textContent = "";
      $("creator-list").replaceChildren();
      renderCreatorOptions();
      tagFields.reset();
      tagStatus("");
      render();
      renderVideos();
      $("tag-input").focus();
    } catch (error) {
      tagStatus(error.message);
    } finally {
      tagBusy = false;
      updateTagControls();
    }
  }

  const tagFields = createTagFields({
    form: $("tags"),
    input: $("tag-input"),
    list: $("tag-list"),
    suggestions: $("tag-suggestions"),
    slug: $("slug"),
    getDraft: () => tagDraft,
    getSuggestions: () => getCatalog().flatMap((video) => video.tags ?? []),
    canEdit: () => tagDraft && !tagBusy && !tagConflict(),
    onChange(shouldRender) {
      if (shouldRender) {
        renderCreatorOptions();
        render();
      } else updateTagControls();
    },
    onError: tagStatus,
  });

  $("creator-read").addEventListener("click", readCreatorSuggestions);
  $("creator-add").addEventListener("click", () => {
    if (!tagDraft || tagBusy || tagConflict()) return;
    const allowed = new Set(
      creatorTagOptions(tagDraft.keywords, tagDraft.tags, tagDraft.removedTags)
        .filter((choice) => !choice.reason)
        .map((choice) => choice.tag),
    );
    const checked = [...$("creator-list").querySelectorAll("input:checked")];
    const selected = checked.map((box) => box.value).filter((tag) => allowed.has(tag));
    if (!selected.length) {
      $("creator-status").textContent = "Select at least one creator tag.";
      return;
    }
    try {
      tagDraft.tags = normalizeVideoTags([...tagDraft.tags, ...selected]);
      render();
      renderCreatorOptions();
      $("tag-input").focus();
      $("creator-status").textContent = "Tags added to the draft. Save tags to keep them.";
    } catch (error) {
      $("creator-status").textContent = error.message;
    }
  });
  $("tags-save").addEventListener("click", async () => {
    if (!tagDraft || tagBusy || tagConflict()) return;
    if ($("tag-input").value.trim())
      return tagStatus("Add the typed tag or clear the field before saving.");
    tagBusy = true;
    $("tags").inert = true;
    try {
      const saved = await storage.saveTagDraft(tagDraft.base, tagDraft.tags);
      tagDraft.base = { ...tagDraft.base, tags: saved };
      tagDraft.tags = [...saved];
      tagStatus("Tags saved.");
      await refreshWorkspace();
    } catch (error) {
      tagStatus(error.message);
    } finally {
      $("tags").inert = false;
      tagBusy = false;
      render();
      $("tag-input").focus();
    }
  });
  $("tags-cancel").addEventListener("click", () => {
    tagDraft = undefined;
    render();
    renderVideos();
    $("filter").focus();
    tagStatus("Tag edits cancelled.");
  });

  return Object.freeze({
    open,
    render,
    isDirty,
    getSelectedVideoId: () => tagDraft?.base.id,
  });
}
