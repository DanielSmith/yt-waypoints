// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0
import { defineUnlistedScript } from "wxt/utils/define-unlisted-script";
import "../shared/storage/settings-policy.js";
import "../shared/youtube/youtube-values.js";
import "../shared/storage/marker-data.js";
import "../shared/storage/transfer.js";
import "../shared/alap/alap-tags.js";
import "../shared/storage/storage.js";
import { initializeThemeManager } from "../shared/theme/theme-manager.mjs";
import { initializeSearchWorkspace } from "../shared/workspace/workspace-search.mjs";
import { initializeBackupWorkspace } from "../shared/workspace/workspace-backup.mjs";
import { WORKSPACE_SECTION_REQUEST } from "../shared/workspace/workspace-navigation.mjs";

export default defineUnlistedScript(() => {
  const api = globalThis.browser ?? globalThis.chrome;
  const byId = (id) => document.getElementById(id);
  const manifest = api.runtime?.getManifest?.();
  const version = manifest?.version_name || manifest?.version;
  if (version) byId("workspace-version").textContent = `v${version}`;
  const sections = ["search", "themes", "backup"];
  const themes = byId("workspace-themes");
  let loadingThemes;
  let loadingBackup;
  let sectionChosen = false;
  function route(section) {
    const active = sections.includes(section) ? section : "search";
    for (const name of sections) {
      const showing = name === active;
      byId(`workspace-${name}`).hidden = !showing;
      byId(`${name}-tab`).setAttribute("aria-current", showing ? "page" : "false");
    }
    if (active === "themes") {
      loadingThemes ??= initializeThemeManager({ dropTarget: themes }).catch((error) => {
        byId("theme-manager-status").textContent = error.message;
      });
    } else if (active === "backup") {
      loadingBackup ??= initializeBackupWorkspace().catch((error) => {
        byId("backup-import-status").textContent = error.message;
      });
    }
  }
  function routeFromFragment() {
    const section = location.hash.slice(1);
    if (sections.includes(section)) {
      sectionChosen = true;
      // Older deep links still work. Keep the URL used by openOptionsPage()
      // so Firefox can find this tab the next time Settings is opened.
      history.replaceState(history.state, "", location.pathname + location.search);
      route(section);
    }
  }
  async function closeWorkspace() {
    let prompted = false;
    const track = (event) => {
      if (event.defaultPrevented || event.returnValue !== "") prompted = true;
    };
    addEventListener("beforeunload", track);
    window.close();
    removeEventListener("beforeunload", track);
    if (prompted) return;
    try {
      const tab = await api.tabs?.getCurrent?.();
      if (Number.isInteger(tab?.id)) await api.tabs.remove(tab.id);
    } catch {
      // Tab is already closing or unavailable.
    }
  }
  byId("workspace-close")?.addEventListener("click", () => {
    void closeWorkspace();
  });
  for (const section of sections) {
    byId(`${section}-tab`).addEventListener("click", (event) => {
      event.preventDefault();
      sectionChosen = true;
      route(section);
    });
  }
  addEventListener("hashchange", routeFromFragment);
  route("search");
  routeFromFragment();
  api.storage.onChanged.addListener((changes, area) => {
    const request = changes[WORKSPACE_SECTION_REQUEST]?.newValue;
    if (area !== "session" || !request) return;
    sectionChosen = true;
    route(request.section);
  });
  // A new tab can start after Settings has already sent the request. An
  // explicit section choice while this read is in flight takes precedence.
  api.storage.session?.get(WORKSPACE_SECTION_REQUEST).then((stored) => {
    if (!sectionChosen && stored[WORKSPACE_SECTION_REQUEST])
      route(stored[WORKSPACE_SECTION_REQUEST].section);
  }).catch((error) => console.warn("Could not read the workspace section.", error));
  initializeSearchWorkspace().catch((error) => {
    byId("workspace-tag-status").textContent = `Could not load Search: ${error.message}`;
  });
});
