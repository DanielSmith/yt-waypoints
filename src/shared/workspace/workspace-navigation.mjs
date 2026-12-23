// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0

export const WORKSPACE_SECTION_REQUEST = "waypoints.workspace.section";

export async function openWorkspace(api, section) {
  // The options page has one URL. Send the section separately so choosing
  // another section can reuse the same document and preserve its drafts.
  await api.storage.session.set({
    [WORKSPACE_SECTION_REQUEST]: { section, id: crypto.randomUUID() },
  });
  const url = api.runtime.getURL("workspace.html");
  if (url.startsWith("chrome-extension:")) {
    // Chromium's options opener looks in the current window. The extension
    // can also find its own workspace URL in another window.
    const [tabs, currentWindow] = await Promise.all([
      api.tabs.query({ url }),
      api.windows.getCurrent(),
    ]);
    if (tabs.length && !tabs.some((tab) => tab.windowId === currentWindow.id)) {
      try {
        const tab = await api.tabs.update(tabs[0].id, { active: true });
        await api.windows.update(tab.windowId, { focused: true });
        return;
      } catch {
        // The tab or window may have closed between lookup and activation.
      }
    }
  }
  await api.runtime.openOptionsPage();
}
