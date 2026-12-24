// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0
import { ALAP_LIMITS } from "../alap/alap-data.mjs";
import { createMacroStore } from "../alap/alap-macro-store.mjs";
import { connectBookmarkStorage, descriptionsChanged } from "../storage/bookmark-client.mjs";
import { bindSearchFields, createDescriptionSearch } from "../alap/search-fields.mjs";
import { classifyPopupSearch, createAlapSearchView } from "../alap/alap-search-view.mjs";
import { createPopupRefresh } from "../popup/popup-refresh.mjs";
import { createWorkspaceTagEditor } from "./workspace-tag-editor.mjs";
import { createWorkspaceMacroEditor } from "./workspace-macro-editor.mjs";

export async function initializeSearchWorkspace() {
  const api = globalThis.browser ?? globalThis.chrome;
  const storage = connectBookmarkStorage();
  const macroStore = createMacroStore(api);
  const $ = (id) => document.getElementById("workspace-" + id);
  const order = (a, b) => (b.updated || 0) - (a.updated || 0) || a.id.localeCompare(b.id);
  const tagStatus = (text) => {
    $("tag-status").textContent = text;
  };
  const macroStatus = (text) => {
    $("macro-status").textContent = text;
  };
  const textNode = (tag, text) => {
    const el = document.createElement(tag);
    el.textContent = text;
    return el;
  };
  const titleOf = (video) => video.title || video.id;
  const caption = (video) => [titleOf(video), video.channelName].filter(Boolean).join(" · ");

  let videos = Object.create(null);
  let records = {};
  let includeChannelNames = true;
  let catalog = [];
  let registry;
  let rowLimit = 50;

  const descriptionSearch = createDescriptionSearch(
    (query) => storage.searchDescriptions?.(query) ?? [],
    () => {
      renderVideos();
      if (macroEditor.hasDraft()) macroEditor.renderPreview();
    },
    (ids) => storage.readDescriptions?.(ids) ?? {},
  );
  const videoSearch = createAlapSearchView({
    classify: classifyPopupSearch,
    descriptionSearch,
  });

  let searchFieldSave = Promise.resolve();
  function persistSearchFields(fields) {
    searchFieldSave = searchFieldSave
      .then(async () => {
        const { settings = {} } = await api.storage.local.get("settings");
        const next = { ...settings, searchFields: fields };
        if (globalThis.WAYPOINTS_THEME?.persistSettings) {
          await globalThis.WAYPOINTS_THEME.persistSettings(next, ["searchFields"]);
        } else {
          await api.storage.local.set({ settings: next });
        }
      })
      .catch((error) => tagStatus(error.message));
  }
  const readSearchFields = bindSearchFields($("search-fields"), (fields) => {
    resetVideoFilter();
    persistSearchFields(fields);
  });

  const refresh = createPopupRefresh({
    async read() {
      const [snapshot, macroState] = await Promise.all([
        storage.read(),
        macroStore.read().then(
          (value) => ({ value }),
          (error) => ({ error: error.message }),
        ),
      ]);
      return { snapshot, macroState };
    },
    commit({ snapshot, macroState }) {
      videos = snapshot.videos;
      records = snapshot.records;
      catalog = Object.values(videos).sort(order);
      includeChannelNames = snapshot.settings.includeChannelNames !== false;
      readSearchFields.apply(snapshot.settings.searchFields);
      registry = macroState.value;
      if (macroState.error) macroStatus(macroState.error);
      renderVideos();
      tagEditor.render();
      macroEditor.renderChoices();
      macroEditor.renderConflicts();
    },
  });
  const refreshWorkspace = () => refresh.refresh().catch((error) => tagStatus(error.message));

  function renderVideos() {
    const focusId = document.activeElement?.closest("#workspace-videos button")?.dataset.id;
    const query = $("filter").value;
    const result = videoSearch.read(
      {
        videos: catalog,
        macros: registry?.library.macros ?? {},
        scope: "workspace",
        includeChannelNames,
        fields: readSearchFields(),
      },
      query,
      { refresh: true },
    );
    const ids = result.ids;
    const count =
      result.error ||
      result.status ||
      (ids.length ? `${ids.length} matching videos` : "No matching videos.");
    if ($("count").textContent !== count) $("count").textContent = count;
    const selectedId = tagEditor.getSelectedVideoId();
    $("videos").replaceChildren(
      ...ids.slice(0, rowLimit).map((id) => {
        const row = textNode("li", "");
        const button = textNode("button", caption(videos[id]));
        button.className = "secondary-button";
        button.type = "button";
        button.dataset.id = id;
        button.setAttribute("aria-pressed", String(id === selectedId));
        button.addEventListener("click", () => tagEditor.open(id));
        row.append(button);
        return row;
      }),
    );
    $("more").hidden = ids.length <= rowLimit;
    if (focusId) {
      const button = [...$("videos").querySelectorAll("button")].find(
        (item) => item.dataset.id === focusId,
      );
      (button || $("filter")).focus({ preventScroll: true });
    }
  }

  function resetVideoFilter() {
    rowLimit = 50;
    renderVideos();
  }

  const tagEditor = createWorkspaceTagEditor({
    api,
    storage,
    $,
    textNode,
    titleOf,
    getVideos: () => videos,
    getRecords: () => records,
    getCatalog: () => catalog,
    renderVideos,
    refreshWorkspace,
    tagStatus,
  });

  const macroEditor = createWorkspaceMacroEditor({
    macroStore,
    $,
    textNode,
    caption,
    getVideos: () => videos,
    getCatalog: () => catalog,
    getRegistry: () => registry,
    setRegistry(next) {
      registry = next;
    },
    descriptionSearch,
    refreshWorkspace,
    macroStatus,
  });

  $("filter").maxLength = ALAP_LIMITS.expressionCharacters;
  $("filter").addEventListener("input", resetVideoFilter);
  $("more").addEventListener("click", () => {
    rowLimit += 50;
    renderVideos();
  });

  addEventListener("beforeunload", (event) => {
    if (tagEditor.isDirty() || macroEditor.isDirty()) {
      event.preventDefault();
      event.returnValue = "";
    }
  });
  api.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (descriptionsChanged(changes)) descriptionSearch.invalidate();
    if (storage.changed(changes) || changes.settings) refreshWorkspace();
  });
  macroStore.subscribe(refreshWorkspace);
  await refresh.refresh();
}
