// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0
import {
  SHORTCUT_HELP,
  ESCAPE_CLOSES_POPUP,
  PLAYER_LEGACY_FALLBACK,
} from "@platform";
import { TRANSFER } from "../storage/transfer.js";
import { TIME_FORMAT } from "../youtube/display-time.js";
import { TRANSCRIPT } from "../youtube/transcript.js";
import { MARKERS } from "../storage/marker-data.js";
import { PLAYER_ACTIONS } from "../youtube/player.js";
import { PLAYER_RESULTS } from "../youtube/player-results.js";
import { createPlayerClient } from "../youtube/player-client.js";
import { createPopupRefresh } from "./popup-refresh.mjs";
import { createAlapTransfer, importAlapBackup } from "../alap/alap-transfer.mjs";
import { ALAP_MACROS_STORAGE_KEY } from "../alap/alap-data.mjs";
import { classifyPopupSearch, createAlapSearchView } from "../alap/alap-search-view.mjs";
import { createMacroStore } from "../alap/alap-macro-store.mjs";
import { connectBookmarkStorage, descriptionsChanged } from "../storage/bookmark-client.mjs";
import { bindSearchFields, createDescriptionSearch } from "../alap/search-fields.mjs";
import { openWorkspace } from "../workspace/workspace-navigation.mjs";
import { createVideoDetails } from "./popup-video-details.mjs";
import { readYouTubeDescription } from "../youtube/video-description.mjs";
import { SHORTCUTS } from "./popup-shortcuts.js";
import { createPopupSettings } from "./popup-settings.js";
import { createFileSave } from "./popup-file-save.js";
import { createPopupExports } from "./popup-exports.js";
import { createPopupDialogs } from "./popup-dialogs.js";
import { createPopupBookmarks } from "./popup-bookmarks.js";
import { createAnnotationEditor } from "./popup-annotation-editor.js";
import { createPopupMarkers } from "./popup-markers.js";
import { createPopupList } from "./popup-list.js";
import { createPopupInput } from "./popup-input.js";

const api = globalThis.browser ?? globalThis.chrome;
const theme = globalThis.WAYPOINTS_THEME;
globalThis.WAYPOINTS_STORAGE = connectBookmarkStorage();
const backupTransfer = createAlapTransfer(TRANSFER);
const macroStore = createMacroStore(api);

function chooseMacroConflicts(names) {
  const dialog = document.getElementById("macro-import-dialog");
  const form = document.getElementById("macro-import-form");
  const preview = names
    .slice(0, 8)
    .map((name) => "@" + name)
    .join(", ");
  document.getElementById("macro-import-names").textContent =
    preview + (names.length > 8 ? ` and ${names.length - 8} more` : "");
  return new Promise((resolve) => {
    function closed() {
      const choice = dialog.returnValue;
      resolve(["keep", "replace", "rename"].includes(choice) ? choice : null);
    }
    form.reset();
    dialog.returnValue = "";
    dialog.showModal();
    dialog.addEventListener("close", closed, { once: true });
  });
}

const fmt = TIME_FORMAT.displayTimestamp;
const shortcuts = SHORTCUTS;
const WATCH_RE = /^https:\/\/(www\.|m\.)?youtube\.com\/watch\?/;
const CHAPTER_REFRESH_INTERVAL_MS = 5000;
const TRASH_CLEANUP_INTERVAL_MS = 60000;
let queue = Promise.resolve();
const descriptionSearch = createDescriptionSearch(
  (query) => WAYPOINTS_STORAGE.searchDescriptions?.(query) ?? [],
  () => renderList(),
  (ids) => WAYPOINTS_STORAGE.readDescriptions?.(ids) ?? {},
);
const searchView = createAlapSearchView({ classify: classifyPopupSearch, descriptionSearch });
const refreshCoordinator = createPopupRefresh({
  async read() {
    const [snapshot, macroState] = await Promise.all([
      WAYPOINTS_STORAGE.read(),
      macroStore.read().then(
        ({ library }) => ({ macros: library.macros }),
        () => ({ macroError: "Saved macros could not be read." }),
      ),
    ]);
    return { ...snapshot, ...macroState };
  },
  commit: renderSnapshot,
});

const playerClient = createPlayerClient({
  api,
  actions: { ...PLAYER_ACTIONS, description: readYouTubeDescription },
  resultSchema: PLAYER_RESULTS,
  legacyFallback: PLAYER_LEGACY_FALLBACK,
  watchPattern: WATCH_RE,
});
const { activeTab, videoIdOf, navigateVideo, linkFor } = playerClient;

const listEl = document.getElementById("list");
const statusEl = document.getElementById("status");
const restoreBookmarkEl = document.getElementById("restore-bookmark");
let deletedBookmark = null;
let showRestoreBookmark = false;
let searchRequested = false;

const searchEl = document.getElementById("search");
const searchDetails = document.getElementById("search-details");
const searchFeedback = document.getElementById("search-feedback");
const refreshSearch = document.getElementById("refresh-search");
const searchControl = document.getElementById("search-control");
const searchFields = document.getElementById("search-fields");
const readSearchFields = bindSearchFields(searchFields, (fields) => {
  renderList();
  void changeSetting("searchFields", fields);
});
const actionsEl = document.querySelector(".actions");
const clearSearchEl = document.getElementById("clear-search");
let savedVideos = {};
let trashVideos = {};
let searchMacros = {};
let macroError;
let retiredBookmarks = Object.create(null);
let currentDeleted = false;
const hintEl = document.getElementById("hint");
hintEl.textContent = `${shortcuts.hint("focusSearch")} search · ${shortcuts.hint("playPause")} play · ${shortcuts.hint("openVideo")} open · ${shortcuts.hint("help")} help`;
const settingsToggle = document.getElementById("settings-toggle");
settingsToggle.setAttribute("title", `Settings (${shortcuts.label("settings")})`);
settingsToggle.setAttribute("aria-keyshortcuts", shortcuts.definitions.settings.keys.join(" "));
const settingsPanel = document.getElementById("settings-panel");
const emptyTrashEl = document.getElementById("empty-trash");
let settings;
const settingsController = createPopupSettings({
  document,
  api,
  storage: WAYPOINTS_STORAGE,
  theme,
  formats: TRANSCRIPT,
  enqueue,
  getSettings: () => settings,
  onPersisted(next, autoBookmarkChanged) {
    settings = next;
    readSearchFields.apply(settings.searchFields);
    if (autoBookmarkChanged) searchRequested = false;
  },
  refresh: () => render(),
  setStatus,
  closeFormatMenu: (restoreFocus) => exportsController.closeFormatMenu(restoreFocus),
  updateFormatUI: (formatId) => exportsController.updateFormatUI(formatId),
});
const { normalizeSettings, updateSettingsUI, changeSetting, setThumbnails } = settingsController;
settings = normalizeSettings();
let onVideo = false;
let currentId = null;
let settingsOpen = false;

const fileSaveController = createFileSave({
  document,
  listEl,
  headerControl,
  setStatus,
  beforeOpen() {
    closeHelp();
    closeAbout();
    exportsController.closeFormatMenu(false);
  },
});

const exportsController = createPopupExports({
  document,
  formats: TRANSCRIPT,
  transfer: backupTransfer,
  readMacroLibrary: async () => (await macroStore.read()).library,
  readDescriptions: (ids) => WAYPOINTS_STORAGE.readDescriptions?.(ids),
  player: playerClient,
  getSettings: () => settings,
  getVideos: () => savedVideos,
  getCurrentId: () => currentId,
  changeSetting,
  setStatus,
  fileSave: fileSaveController,
});
const { closeFormatMenu } = exportsController;
function setSettingsOpen(open) {
  if (open && markers.editorOpen) return setStatus("Save or cancel the open note first.");
  if (open && videoDetails.isOpen) return setStatus("Save or close video info first.");
  const opening = open && !settingsOpen;
  if (open) {
    exportsController.captureTarget();
    if (!settingsOpen) settingsController.resetGroups();
  } else {
    closeFormatMenu(false);
  }
  settingsOpen = open;
  settingsPanel.hidden = !open;
  document.body.classList.toggle("settings-open", open);
  document.documentElement.classList.toggle("settings-open", open);
  updateHeaderMode();
  actionsEl.classList.toggle("settings-open", open);
  listEl.hidden = open;
  hintEl.hidden = open;
  document.getElementById("settings-toggle-label").hidden = !open;
  const toggleLabel = open ? "Hide settings" : "Settings";
  settingsToggle.setAttribute("aria-label", toggleLabel);
  settingsToggle.setAttribute("title", `${toggleLabel} (${shortcuts.label("settings")})`);
  settingsToggle.setAttribute("aria-expanded", String(open));
  // Capture the selected video first, then move into the now-visible headings.
  if (opening) settingsController.focusFirstGroup();
}
// Factories expose methods first; init() binds controls after all wiring exists.
const dialogs = createPopupDialogs({
  document,
  getSettings: () => settings,
  escapeClosesPopup: ESCAPE_CLOSES_POPUP,
  isFileSaveOpen: () => exportsController.fileSaveOpen,
  closeFormatMenu,
  listEl,
  headerControl,
});
const { updateHint, closeHelp, closeAbout } = dialogs;

const bookmarks = createPopupBookmarks({
  storage: WAYPOINTS_STORAGE,
  storeBackup: (incoming) =>
    importAlapBackup(incoming, {
      storage: WAYPOINTS_STORAGE,
      macroStore,
      chooseConflicts: chooseMacroConflicts,
    }),
  player: playerClient,
  watchPattern: WATCH_RE,
  getSettings: () => settings,
  getCurrentId: () => currentId,
  setStatus,
  showPlayer,
  fmt,
  refresh: () => render(),
  openVideo,
  async onImport() {
    showRestoreBookmark = false;
    searchRequested = true;
    searchEl.value = "";
    setSettingsOpen(false);
    await render();
    searchEl.focus();
  },
  onTrash(bookmark) {
    deletedBookmark = bookmark;
    showRestoreBookmark = true;
  },
  clearRestoreState(showSearch = true) {
    deletedBookmark = null;
    showRestoreBookmark = false;
    if (showSearch) searchRequested = true;
  },
  getRestoreBookmark: () => (showRestoreBookmark ? deletedBookmark : null),
});
const { bookmarkCurrent, refreshCurrentChannel, restoreBookmark, emptyTrash } = bookmarks;

const annotationEditor = createAnnotationEditor({
  document,
  enqueue,
  maxNoteCharacters: MARKERS.MAX_NOTE_CHARACTERS,
  fmt,
  refresh: () => render(),
  focusRow(id) {
    (listEl.querySelector(`.main[data-id="${CSS.escape(id)}"]`) || headerControl()).focus();
  },
  onSaved: () => setStatus("Annotation saved."),
});
const markers = createPopupMarkers({
  document,
  storage: WAYPOINTS_STORAGE,
  data: MARKERS,
  player: playerClient,
  getSettings: () => settings,
  annotationEditor,
  refresh: () => render(),
  setStatus,
  fmt,
});

const videoDetails = createVideoDetails({
  document,
  storage: WAYPOINTS_STORAGE,
  player: playerClient,
  listEl,
  headerControl,
  getVideos: () => savedVideos,
  isExpanded: () => settings.toolsMode === "expanded",
  canOpen: () => !settingsOpen && !markers.editorOpen,
  refreshList: () => renderList(),
  setStatus,
});

const listController = createPopupList({
  document,
  listEl,
  searchEl,
  clearSearchEl,
  getSearchResults(videos, query, options, refresh) {
    return searchView.read(
      {
        videos,
        macros: searchMacros,
        macroError,
        retired: retiredBookmarks,
        scope: options.showTrash,
        includeChannelNames: options.includeChannelNames,
        fields: options.toolsMode === "expanded" ? readSearchFields() : {},
      },
      query,
      { refresh },
    );
  },
  showSearchResults(result) {
    let detail = "";
    if (result.error) detail = result.error;
    else if (result.descriptionStatus) detail = result.descriptionStatus;
    else if (result.stale) detail = `${result.resultCount} shown. Refresh to update.`;
    else if (result.rootInputCount !== null)
      detail = `${result.resultCount} of ${result.rootInputCount} matches`;
    else if (result.hasRefiners) detail = `${result.resultCount} shown`;
    if (searchFeedback.textContent !== detail) searchFeedback.textContent = detail;
    searchEl.setAttribute("aria-invalid", String(Boolean(result.error)));
    refreshSearch.hidden = !(result.hasRefiners || result.invalidated || result.descriptionError);
    searchDetails.hidden =
      settingsOpen || showingBookmarkButton() || (!detail && refreshSearch.hidden);
  },
  getVideos: () => savedVideos,
  getTrash: () => trashVideos,
  getSettings: () => settings,
  updateHeaderMode,
  headerControl,
  fmt,
  linkFor,
  openVideo,
  actions: bookmarks,
  enqueue,
  setStatus,
  refresh: () => render(),
  markers,
  isVideoDetailsOpen: () => videoDetails.isOpen,
  openVideoDetails: videoDetails.toggle,
});
const { renderList } = listController;

const inputController = createPopupInput({
  document,
  transfer: backupTransfer,
  isImportDialogOpen: () => document.getElementById("macro-import-dialog")?.open,
  isVideoDetailsOpen: () => videoDetails.isOpen,
  closeVideoDetails: videoDetails.close,
  videoDetailsOwnsFocus: videoDetails.ownsFocus,
  player: playerClient,
  actions: bookmarks,
  dialogs,
  exportsController,
  listController,
  markers,
  getSettings: () => settings,
  getVideos: () => savedVideos,
  getTrash: () => trashVideos,
  searchEl,
  clearSearchEl,
  settingsToggle,
  isSettingsOpen: () => settingsOpen,
  setSettingsOpen,
  updateHeaderMode,
  escapeClosesPopup: ESCAPE_CLOSES_POPUP,
  requestSearch() {
    showRestoreBookmark = false;
    searchRequested = true;
  },
  enqueue,
  setThumbnails,
  toggleMarkers: settingsController.toggleMarkers,
  toggleToolsMode: settingsController.toggleToolsMode,
  setStatus,
  closePopup: () => window.close(),
});

// Holding an arrow key fires keydowns faster than storage round-trips;
// run scrub/play actions one at a time so writes don't clobber each other.
function enqueue(fn) {
  queue = queue.then(fn).catch((e) => setStatus(e.message));
  return queue;
}

function setStatus(msg) {
  statusEl.textContent = msg;
}

function showPlayer(state) {
  setStatus(`${state.paused ? "⏸ Paused" : "▶ Playing"} at ${fmt(state.t)}`);
}

async function openVideo(v) {
  await navigateVideo(v);
  window.close();
}

function headerControl() {
  return showingBookmarkButton() ? restoreBookmarkEl : searchEl;
}

function showingBookmarkButton() {
  return (
    showRestoreBookmark ||
    (!searchRequested &&
      onVideo &&
      !savedVideos[currentId] &&
      (!settings.autoBookmark || Boolean(trashVideos[currentId]) || currentDeleted))
  );
}

function updateHeaderMode() {
  const showButton = showingBookmarkButton();
  searchControl.hidden = settingsOpen || showButton;
  searchFields.hidden = searchControl.hidden || settings.toolsMode !== "expanded";
  searchDetails.hidden =
    settingsOpen || showButton || (!searchFeedback.textContent && refreshSearch.hidden);
  restoreBookmarkEl.hidden = settingsOpen || !showButton;
  restoreBookmarkEl.textContent =
    showRestoreBookmark || trashVideos[currentId] ? "Restore bookmark" : "Add bookmark";
  restoreBookmarkEl.title =
    showRestoreBookmark && deletedBookmark
      ? `Restore ${deletedBookmark.title || deletedBookmark.id}`
      : "Bookmark the current video";
  if (
    !settingsOpen &&
    ((showButton && document.activeElement === searchEl) ||
      (!showButton && document.activeElement === restoreBookmarkEl))
  ) {
    headerControl().focus();
  }
}

function render() {
  return refreshCoordinator.refresh();
}

function renderSnapshot(snapshot) {
  markers.sync(snapshot);
  savedVideos = snapshot.videos;
  trashVideos = snapshot.trash;
  videoDetails.sync(snapshot, settings.toolsMode === "expanded");
  searchMacros = snapshot.macros ?? {};
  macroError = snapshot.macroError;
  retiredBookmarks = Object.create(null);
  for (const [id, record] of Object.entries(snapshot.records)) {
    if (record.purged) retiredBookmarks[id] = JSON.stringify(record.purged);
  }
  currentDeleted = snapshot.records[currentId]?.life.deleted === true;
  document.getElementById("trash-count").textContent =
    `${Object.keys(trashVideos).length} in trash. Empty trash permanently deletes these bookmarks.`;
  updateHint();
  renderList();
}

async function init() {
  let expiryError = null;
  try {
    await WAYPOINTS_STORAGE.expire();
  } catch (error) {
    expiryError = error.message;
  }
  document.getElementById("shortcut-help").textContent = SHORTCUT_HELP;
  const [{ settings: saved }, tab] = await Promise.all([
    api.storage.local.get("settings"),
    activeTab(),
    theme.ready,
  ]);
  settings = normalizeSettings(saved);
  onVideo = WATCH_RE.test(tab?.url || "") && Boolean(videoIdOf(tab.url));
  currentId = onVideo ? videoIdOf(tab.url) : null;
  settingsController.initControls();
  for (const section of ["themes", "search", "backup"]) {
    document.getElementById(`manage-${section}`).addEventListener("click", () =>
      enqueue(() => openWorkspace(api, section)),
    );
  }
  fileSaveController.init();
  exportsController.init();
  updateSettingsUI();
  readSearchFields.apply(settings.searchFields);
  dialogs.init();
  annotationEditor.init();
  restoreBookmarkEl.addEventListener("click", () => enqueue(restoreBookmark));
  inputController.initControls();
  refreshSearch.addEventListener("click", () => {
    if (markers.editorOpen) return;
    searchEl.focus();
    descriptionSearch.invalidate();
    renderList({ refreshSearch: true });
  });
  settingsToggle.addEventListener("click", () => {
    setSettingsOpen(!settingsOpen);
  });
  emptyTrashEl.addEventListener("click", () => enqueue(emptyTrash));
  // Only bookmark on popup activation, never as a side effect of rendering.
  if (onVideo) {
    const { videos, trash, records } = await WAYPOINTS_STORAGE.read();
    if (
      settings.autoBookmark &&
      !videos[currentId] &&
      !trash[currentId] &&
      !records[currentId]?.life.deleted
    )
      await bookmarkCurrent();
    else if (videos[currentId]) await refreshCurrentChannel();
  }
  await render();
  searchEl.disabled = false;
  settingsToggle.disabled = false;
  settingsController.enable();
  const currentRow = currentId
    ? listEl.querySelector(`.main[data-id="${CSS.escape(currentId)}"]`)
    : null;
  if (currentRow) {
    currentRow.focus();
    currentRow.scrollIntoView({ block: "nearest" });
  } else {
    headerControl().focus();
  }
  if (expiryError) setStatus(expiryError);
  refreshOpenChapters();
}

let chapterRefreshPending = false;
async function refreshOpenChapters() {
  if (chapterRefreshPending) return;
  chapterRefreshPending = true;
  try {
    const tabs = await playerClient.listVideoTabs();
    const ids = new Set(tabs.map((tab) => videoIdOf(tab.url)).filter(Boolean));
    for (const id of ids) await markers.refreshChapters(id);
  } catch {
    // Unavailable chapter models must not block manual markers or overwrite data.
  } finally {
    chapterRefreshPending = false;
  }
}

inputController.installKeyboard();

// Refresh live when bookmarks or preferences change.
theme.subscribe?.((nextTheme) => {
  settings = normalizeSettings({ ...settings, theme: nextTheme });
  updateSettingsUI();
});
api.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (descriptionsChanged(changes)) descriptionSearch.invalidate();
  if (changes.settings) {
    const next = normalizeSettings(changes.settings.newValue);
    if (next.autoBookmark !== settings.autoBookmark) searchRequested = false;
    settings = next;
    updateSettingsUI();
    readSearchFields.apply(settings.searchFields);
  }
  if (
    WAYPOINTS_STORAGE.changed(changes) ||
    changes.settings ||
    Object.hasOwn(changes, ALAP_MACROS_STORAGE_KEY)
  )
    refreshCoordinator.schedule(queue).catch((e) => setStatus(e.message));
});
if (typeof setInterval === "function") {
  setInterval(refreshOpenChapters, CHAPTER_REFRESH_INTERVAL_MS);
  setInterval(
    () => WAYPOINTS_STORAGE.expire().catch((error) => setStatus(error.message)),
    TRASH_CLEANUP_INTERVAL_MS,
  );
}
init().catch((e) => setStatus(`Couldn't open YT Waypoints: ${e.message}`));
