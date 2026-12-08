// Optional built-workspace smoke test. Exercises both adapters in headless Chrome.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const setupFixture = require("./keyboard/setup.cjs");
const { runBrowser } = require("./keyboard/browser.cjs");
const themeImportCases = require("./workspace-theme-cases.cjs");

async function exercise(testThemes, previewTheme) {
  const $ = (id) => document.getElementById(id);
  const check = (condition, message) => {
    if (!condition) throw new Error(message);
  };
  const waitFor = async (condition, message) => {
    for (let i = 0; i < 100; i++) {
      if (condition()) return;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error(message);
  };
  const fill = (id, value, type = "input") => {
    $(id).value = value;
    $(id).dispatchEvent(new Event(type, { bubbles: true }));
  };
  const submit = (id) => $(id).requestSubmit();
  const cases = [];
  const recordId = "aaaaaaaaaaa";
  await waitFor(() => $("workspace-videos").querySelector("button"), "Workspace did not load");
  check(
    location.hash === "" && $("search-tab").getAttribute("aria-current") === "page",
    "Search deep link did not select the tab",
  );
  $("workspace-videos").querySelector("button").click();
  await waitFor(() => !$("workspace-tags").hidden, "Tag draft did not open");
  fill("workspace-tag-input", "Research Notes");
  check(/research_notes/.test($("workspace-slug").textContent), "Missing canonical tag preview");
  submit("workspace-tags");
  fill("workspace-filter", "no matching title");
  check(
    !$("workspace-tags").hidden && /research_notes/.test($("workspace-tag-list").textContent),
    "Filtering out the selected video lost its draft",
  );
  $("themes-tab").click();
  await waitFor(
    () => !$("workspace-themes").hidden && $("theme-select")?.options.length,
    "Themes tab did not initialize",
  );
  fill("theme-select", "dark", "change");
  await waitFor(
    () => document.documentElement.dataset.theme === "dark",
    "Dark theme did not apply",
  );
  const previewFrame = $("theme-popup-preview");
  const previewDoc = () => previewFrame.contentDocument;
  const previewColor = (role) => previewDoc().documentElement.style.getPropertyValue("--color-" + role);
  await waitFor(() => previewDoc()?.documentElement?.dataset.theme === "dark" && previewDoc().querySelector(".main"), "Selected theme was not immediately visible");
  check(!$("theme-palette-editor").hidden && $("theme-palette-tuning").disabled, "The editor should be visible before choosing a source");
  const sourceColumn = document.querySelector(".theme-source-column");
  const previewColumn = $("theme-palette-host");
  const sourceBounds = sourceColumn.getBoundingClientRect();
  const previewBounds = previewColumn.getBoundingClientRect();
  check(innerWidth <= 440 || sourceBounds.right < previewBounds.left, "Desktop Themes should keep the source and preview side by side");
  check(Math.abs(previewFrame.getBoundingClientRect().width - previewBounds.width) <= 1, "The popup sample should fill the preview column");
  check(previewColumn.contains($("theme-import-save")), "Save and Cancel belong below the preview");
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 12;
  const context = canvas.getContext("2d");
  context.fillStyle = "#234995";
  context.fillRect(0, 0, 12, 12);
  const png = Uint8Array.from(atob(canvas.toDataURL().split(",")[1]), (byte) => byte.charCodeAt(0));
  const imageTransfer = new DataTransfer();
  imageTransfer.items.add(new File([png], "Blue Screen.png", { type: "image/png" }));
  const pasteImage = (target) => target.dispatchEvent(
    new ClipboardEvent("paste", { clipboardData: imageTransfer, bubbles: true, cancelable: true }),
  );
  const imagePreview = () => new Promise((resolve) => {
    const status = $("theme-message");
    const observer = new MutationObserver(() => {
      if (!status.textContent) return;
      observer.disconnect();
      resolve(status.textContent);
    });
    observer.observe(status, { childList: true });
  });
  let previewReady = imagePreview();
  $("workspace-themes").dispatchEvent(new DragEvent("drop", { dataTransfer: imageTransfer, bubbles: true, cancelable: true }));
  check((await previewReady).includes("Preview only"), "Dropped image did not preview");
  check($("theme-import-name").value === "blue-screen", "Image name did not come from its filename");
  await waitFor(() => !$("theme-source-image").hidden && $("theme-source-image").naturalWidth === 12, "Source image did not appear in the editor");
  check(pasteImage($("theme-import-name")), "Pasting into a text field should remain native");
  $("theme-import-cancel").click();
  await waitFor(() => $("theme-import-preview").hidden && !$("theme-message").textContent, "Cancel did not clear image draft");
  check($("theme-source-image").hidden && !$("theme-palette-editor").hidden, "Cancel should clear the image and leave the editor visible");
  previewReady = imagePreview();
  check(!pasteImage($("workspace-themes")), "Themes tab did not handle image paste");
  check((await previewReady).includes("Preview only"), "Clipboard image did not preview");
  check(!$("theme-draft-actions").hidden, "Draft actions should appear below the preview");
  check($("theme-import-name").value === "clipboard-image", "Clipboard draft did not get a default name");
  fill("theme-import-appearance", "light", "change");
  await waitFor(() => $("theme-import-format").textContent === "Image palette · light" && !$("theme-import-save").disabled, "Image preview did not switch to light");
  await waitFor(() => previewDoc()?.querySelector(".marker-user"), "The popup preview did not render bookmark markers");
  const originalBackground = previewColor("surface");
  const originalMarker = previewColor("marker-chapter");
  fill("theme-spread", "1.5");
  await waitFor(() => previewColor("surface") !== originalBackground, "Lightness did not update the preview");
  fill("theme-saturation", "0.35");
  await waitFor(() => previewColor("marker-chapter") !== originalMarker, "Saturation did not update the preview");
  $("theme-palette-reset").click();
  await waitFor(() => previewColor("surface") === originalBackground, "Reset did not restore the generated palette");
  document.querySelector('[data-theme-role="surface"]').click();
  fill("theme-color-hex", "#fff2e2");
  await waitFor(() => previewColor("surface") === "#fff2e2", "The Background swatch did not change the popup surface");
  check(previewDoc().defaultView.getComputedStyle(previewDoc().body).backgroundColor === "rgb(255, 242, 226)", "Popup CSS did not paint the edited background");
  const wheel = $("theme-color-wheel");
  check(wheel.querySelector("canvas").getContext("2d").getImageData(72, 72, 1, 1).data[3] === 255, "The wheel did not paint");
  wheel.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
  await waitFor(() => previewColor("surface") !== "#fff2e2", "Changing hue on the wheel did not update the popup");
  fill("theme-color-hex", "#fff2e2");
  await waitFor(() => previewColor("surface") === "#fff2e2", "Restoring the background edit failed");
  document.querySelector('[data-theme-role="marker-chapter"]').click();
  check($("theme-wheel-title").textContent === "Edit Chapter marker", "The shared color wheel did not switch swatches");
  fill("theme-color-hex", "#244bd0");
  await waitFor(() => previewColor("marker-chapter") === "#244bd0", "The chapter marker did not update");
  check(previewDoc().defaultView.getComputedStyle(previewDoc().querySelector(".marker-chapter")).backgroundColor === "rgb(36, 75, 208)", "Popup CSS did not paint the edited marker");
  check(previewColor("surface") === "#fff2e2", "The marker edit overwrote the background");
  $("theme-import-save").click();
  await waitFor(() => $("theme-message").textContent.includes("Saved and selected"), "Image save failed");
  const backup = JSON.parse(await WAYPOINTS_THEME.export($("theme-select").value));
  check(backup.theme.source.format === "image" && backup.theme.appearance === "light", "Export did not preserve image theme colors and provenance");
  check(backup.theme.colors.surface === "#fff2e2" && backup.theme.colors["marker-chapter"] === "#244bd0", "Export omitted the edited colors");
  check(!JSON.stringify(backup).includes("data:image"), "Backup contains image data");
  const themeFile = new DataTransfer();
  themeFile.items.add(new File([JSON.stringify(backup)], "edited.waypoints-theme.json", { type: "application/json" }));
  $("workspace-themes").dispatchEvent(new DragEvent("drop", { dataTransfer: themeFile, bubbles: true, cancelable: true }));
  await waitFor(() => $("theme-import-format").textContent === "Waypoints backup · light" && !$("theme-import-save").disabled, "Edited backup did not preview");
  check($("theme-palette-controls").hidden && previewColor("surface") === "#fff2e2", "Backup preview should preserve saved colors");
  $("theme-import-save").click();
  await waitFor(() => $("theme-message").textContent.startsWith("Restored:"), "Edited backup did not restore");
  const restored = JSON.parse(await WAYPOINTS_THEME.export($("theme-select").value));
  check(JSON.stringify(restored.theme.colors) === JSON.stringify(backup.theme.colors), "Restore changed edited colors");
  await waitFor(() => !$("theme-edit-selected").disabled && previewColor("surface") === "#fff2e2", "Saved theme did not reappear in the live preview");
  $("theme-edit-selected").click();
  await waitFor(() => $("theme-import-save").textContent === "Save copy and use" && !$("theme-import-save").disabled, "Saved theme did not open for editing");
  check(previewColor("surface") === "#fff2e2", "Opening a saved theme changed its colors");
  document.querySelector('[data-theme-role="surface"]').click();
  fill("theme-color-hex", "#f5ecdd");
  await waitFor(() => previewColor("surface") === "#f5ecdd", "Saved theme copy did not preview the new color");
  $("theme-import-save").click();
  await waitFor(() => $("theme-message").textContent.includes("Saved and selected"), "Edited copy did not save");
  const copy = JSON.parse(await WAYPOINTS_THEME.export($("theme-select").value)).theme;
  check(copy.id !== backup.theme.id && copy.colors.surface === "#f5ecdd", "Edited copy replaced its source or lost the color");
  check(JSON.stringify(JSON.parse(await WAYPOINTS_THEME.export(backup.theme.id))) === JSON.stringify(backup), "Edits changed the original saved theme");
  $("search-tab").click();
  await waitFor(() => !$("workspace-search").hidden, "Search tab did not reopen");
  check(pasteImage($("workspace-search")), "Search intercepted image paste");
  check(/research_notes/.test($("workspace-tag-list").textContent), "Tab switch lost draft");
  $("workspace-tags-save").click();
  await waitFor(() => $("workspace-tag-status").textContent === "Tags saved.", "Tag save failed");
  const bookmark = (await WAYPOINTS_STORAGE.read()).videos[recordId];
  check(
    bookmark.tags.includes("research_notes") && bookmark.t === 100,
    "Tag save changed playback",
  );
  cases.push("deep link, filtering, persistent theme preview, image drop/paste, live palette edits, backup restore, and saved-theme copies");

  const youtubeURL = "https://www.youtube.com/watch?v=" + recordId;
  const originalQuery = browser.tabs.query;
  const originalGet = browser.tabs.get;
  const originalExecute = browser.scripting.executeScript;
  const originalFetch = globalThis.fetch;
  browser.tabs.query = async () => [];
  globalThis.fetch = async () => ({
    ok: true,
    url: youtubeURL,
    text: async () =>
      `var ytInitialPlayerResponse = ${JSON.stringify({
        videoDetails: { videoId: recordId, keywords: ["Research Notes", "Direct Topic"] },
      })};`,
  });
  $("workspace-creator-read").click();
  await waitFor(
    () => Boolean($("workspace-creator-list").querySelector('input[value="direct_topic"]')),
    "Direct YouTube creator-tag fetch failed when video tab is closed",
  );
  globalThis.fetch = originalFetch;
  browser.tabs.query = async () => [{ id: 7, url: youtubeURL }];
  browser.tabs.get = async () => ({ url: youtubeURL });
  browser.scripting.executeScript = async () => [
    {
      frameId: 0,
      result: { state: "ready", id: recordId, keywords: ["Research Notes", "Creator Topic"] },
    },
  ];
  $("workspace-creator-read").click();
  await waitFor(() => !$("workspace-creator-add").hidden, "Creator suggestions missing");
  const unmatched = $("workspace-creator-list").querySelector('input[value="creator_topic"]');
  check(
    !unmatched.checked &&
      $("workspace-creator-list").querySelector('input[value="research_notes"]').disabled,
    "Suggestions must start unchecked and existing tags are disabled",
  );
  unmatched.click();
  $("workspace-creator-add").click();
  check(
    /creator_topic/.test($("workspace-tag-list").textContent) &&
      !(await WAYPOINTS_STORAGE.read()).videos[recordId].tags.includes("creator_topic"),
    "Adding a suggestion should affect the draft only",
  );
  $("workspace-tag-list").querySelector('[data-tag="creator_topic"]').click();
  check(
    $("workspace-creator-list").querySelector('input[value="creator_topic"]').disabled,
    "Removed suggestion must stay removed in this draft",
  );
  browser.tabs.query = originalQuery;
  browser.tabs.get = originalGet;
  browser.scripting.executeScript = originalExecute;
  cases.push("closed-video guidance, opt-in creator tags, and draft-only changes");

  $("workspace-macro-new").click();
  fill("workspace-macro-name", "watchlist");
  fill("workspace-macro-expression", ".research_notes +");
  await waitFor(
    () => /^Preview:/.test($("workspace-preview-count").textContent),
    "Invalid syntax not shown",
  );
  fill("workspace-macro-expression", "*limit:1*");
  await waitFor(() => !$("workspace-preview-source").hidden, "Modifier needs a starting set");
  check(
    /Enter a tag or saved search/.test($("workspace-preview-count").textContent),
    "An empty modifier preview should explain what to type",
  );
  fill("workspace-preview-selection", ".research_notes");
  await waitFor(
    () => /1 of 1/.test($("workspace-preview-count").textContent),
    "Modifier preview failed",
  );
  fill("workspace-macro-expression", ".missing");
  await waitFor(
    () => $("workspace-preview-count").textContent === "0 matches",
    "Empty preview not shown",
  );
  check($("workspace-preview-source").hidden, "Complete searches should hide the input");
  fill("workspace-macro-expression", ".research_notes *limit:1*");
  await waitFor(
    () => /1 of 1/.test($("workspace-preview-count").textContent),
    "No matching preview",
  );
  submit("workspace-macro-form");
  await waitFor(
    () => $("workspace-macro-status").textContent === "Saved @watchlist.",
    "Macro save failed",
  );
  const key = "waypoints.macros.v1";
  const registry = (await browser.storage.local.get(key))[key];
  check(
    registry.library.macros.watchlist.linkItems === ".research_notes *limit:1*",
    "Stored macro mismatch",
  );
  cases.push("macro validation, accurate preview, and save");

  await browser.storage.local.set({
    [key]: {
      revision: "dependent",
      library: {
        version: 1,
        macros: { ...registry.library.macros, later: { linkItems: "@watchlist" } },
      },
    },
  });
  await waitFor(
    () => /draft is kept/.test($("workspace-macro-status").textContent),
    "Missing revision conflict",
  );
  check(
    $("workspace-macro-expression").value === ".research_notes *limit:1*" &&
      $("workspace-macro-save").disabled,
    "Conflicting update did not preserve the macro draft",
  );
  $("workspace-macro-cancel").click();
  fill("workspace-macros", "watchlist", "change");
  fill("workspace-macro-name", "research");
  submit("workspace-macro-form");
  await waitFor(
    () => $("workspace-macro-status").textContent === "Saved @research.",
    "Macro rename failed",
  );
  const renamed = (await browser.storage.local.get(key))[key];
  check(
    renamed.library.macros.later.linkItems === "@research" && !renamed.library.macros.watchlist,
    "Rename did not rewrite references",
  );
  $("workspace-macro-delete").click();
  await waitFor(
    () => /depends on/.test($("workspace-macro-status").textContent),
    "Deleting a referenced macro must report the dependency",
  );
  fill("workspace-macros", "later", "change");
  $("workspace-macro-delete").click();
  await waitFor(
    () => $("workspace-macro-status").textContent === "Macro deleted.",
    "Delete failed",
  );
  const deleted = (await browser.storage.local.get(key))[key];
  check(
    !deleted.library.macros.later && deleted.library.macros.research,
    "Delete affected another macro",
  );
  cases.push("stale draft, atomic macro rename, and guarded deletion");

  $("workspace-macro-new").click();
  fill("workspace-macro-name", "study");
  const escapedTitle = bookmark.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  fill("workspace-macro-expression", `^${escapedTitle}$`);
  await waitFor(() => $("workspace-preview-count").textContent === "1 matches", "Bare regex preview failed");
  submit("workspace-macro-form");
  await waitFor(() => $("workspace-macro-status").textContent === "Saved @study.", "Bare regex save failed");
  check(
    $("workspace-macro-expression").value === `/^${escapedTitle.replace(/\//g, "\\/")}$/`,
    "Bare regex was not auto-wrapped in slashes on save",
  );
  $("workspace-macro-new").click();
  fill("workspace-macro-name", "study_view");
  fill("workspace-macro-expression", `/^${escapedTitle.replace(/\//g, "\\/")}$/l + .research_notes *limit:1*`);
  submit("workspace-macro-form");
  await waitFor(() => $("workspace-macro-status").textContent === "Saved @study_view.", "Macro containing inline regex failed to save");

  const popup = document.createElement("iframe");
  popup.title = "Popup backed by the same fixture storage";
  popup.src = new URL("popup.html", location.href);
  document.body.append(popup);
  await waitFor(() => {
    const input = popup.contentDocument?.getElementById("search");
    return input && !input.disabled;
  }, "Popup did not load");
  const popupSearch = popup.contentDocument.getElementById("search");
  for (const query of [`/^${escapedTitle.replace(/\//g, "\\/")}$/l`, "@study", "@study_view"]) {
    popupSearch.value = query;
    popupSearch.dispatchEvent(new popup.contentWindow.Event("input", { bubbles: true }));
    await waitFor(() => popup.contentDocument.querySelector("#list .main")?.dataset.id === recordId, "Popup regex search failed");
  }
  popupSearch.value = "@research";
  popupSearch.dispatchEvent(new popup.contentWindow.Event("input", { bubbles: true }));
  const rows = popup.contentDocument.querySelectorAll("#list .main");
  check(
    rows.length === 1 && rows[0].dataset.id === recordId,
    "Popup could not use the saved search",
  );
  popup.remove();
  cases.push("saved tags and macro run in the packaged popup");

  $("backup-tab").click();
  await waitFor(() => !$("workspace-backup").hidden, "Backup tab did not open");
  await waitFor(
    () => /\b3 saved searches\b/.test($("backup-export-summary").textContent),
    "Backup summary did not report saved search count",
  );
  $("backup-download").click();
  await waitFor(
    () => /^Downloaded yt-waypoints-bookmarks-/.test($("backup-export-status").textContent),
    "Backup download failed",
  );
  $("search-tab").click();
  await waitFor(() => !$("workspace-search").hidden, "Search tab did not reopen");
  cases.push("backup tab reports saved searches and downloads JSON backup");

  fill("workspace-tag-input", "draft still here");
  await WAYPOINTS_STORAGE.trash(recordId);
  await waitFor(
    () => /draft is kept/.test($("workspace-tag-status").textContent),
    "Missing lifetime conflict",
  );
  check(
    $("workspace-tag-input").value === "draft still here" && $("workspace-tags-save").disabled,
    "Trashing the video lost the draft or allowed a stale save",
  );
  $("workspace-tags-cancel").click();
  check($("workspace-tags").hidden, "Cancel did not close the tag draft");
  cases.push("trashed bookmark preserves and blocks stale tag edits");
  $("themes-tab").click();
  await waitFor(() => !$("workspace-themes").hidden, "Could not reopen Themes for import checks");
  await testThemes({ cases, check, waitFor, flush: () => new Promise((resolve) => setTimeout(resolve, 40)) });
  if (previewTheme) {
    const transfer = new DataTransfer();
    transfer.items.add(new File([png], "preview-image.png", { type: "image/png" }));
    $("theme-file").files = transfer.files;
    $("theme-file").dispatchEvent(new Event("change"));
    await waitFor(() => !$("theme-import-save").disabled && !$("theme-import-preview").hidden, "Import preview did not open");
    fill("theme-import-appearance", previewTheme, "change");
    await waitFor(() => $("theme-import-format").textContent === `Image palette · ${previewTheme}`, "Preview appearance did not apply");
    document.querySelector('[data-theme-role="surface"]').click();
    document.querySelector(".theme-layout").scrollIntoView({ block: "start" });
  }
  return cases;
}

async function main() {
  const flavor = process.argv[2] || "chrome";
  assert.ok(["chrome", "firefox"].includes(flavor));
  const previewTheme = process.argv.includes("--preview-theme-import")
    ? process.argv.includes("--dark") ? "dark" : "light" : null;
  const width = Number(process.argv.find((arg) => arg.startsWith("--width="))?.slice(8) ?? 1000);
  assert.ok(Number.isInteger(width) && width >= 360 && width <= 1800, "Choose a viewport width from 360 through 1800");
  const themeFixtures = Object.fromEntries(["light", "dark"].map((name) => [name,
    JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures/themes", name + ".waypoints-theme.json"))).theme,
  ]));
  const extension = path.resolve(__dirname, "../yt-waypoints-" + flavor);
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "waypoints-workspace-"));
  const fixturePath = path.join(temporary, "workspace.html");
  const stage = `
    <script>(${setupFixture.toString()})(${JSON.stringify(themeFixtures)});
      location.hash = "#search";
      const requests = [];
      globalThis.fetch = (...args) => { requests.push(args); throw Error("Unexpected network request"); };
      addEventListener("load", async () => {
        let report;
        try {
          const cases = await (${exercise.toString()})(${themeImportCases.toString()}, ${JSON.stringify(previewTheme)});
          if (requests.length) throw Error("Workspace tried to fetch over the network");
          report = { pass: true, features: [{ name: "workspace", cases: cases.length }], cases };
        } catch (error) {
          report = { pass: false, stage: "workspace", error: error.stack || error.message };
        }
        const node = document.createElement("pre");
        node.id = "keyboard-result";
        node.hidden = true;
        node.textContent = encodeURIComponent(JSON.stringify(report));
        document.body.append(node);
      });
    </script>`;
  const root = pathToFileURL(extension + path.sep).href;
  const html = fs
    .readFileSync(path.join(extension, "workspace.html"), "utf8")
    .replace(/\b(src|href)="\/(?!\/)/g, '$1="')
    .replace(
      /href="(#(?:search|themes))"/g,
      (_, hash) => `href="${pathToFileURL(fixturePath).href}${hash}"`,
    )
    .replace("<head>", () => `<head><base href="${root}">${stage}`);
  fs.writeFileSync(fixturePath, html);
  const bridge = `<script>
    const shared = parent.browser;
    window.browser = { ...shared, storage: {
      ...shared.storage,
      local: { ...shared.storage.local, async get(keys) {
        return structuredClone(await shared.storage.local.get(keys));
      } },
    } };
  </script>`;
  const popupHtml = fs
    .readFileSync(path.join(extension, "popup.html"), "utf8")
    .replace(/\b(src|href)="\/(?!\/)/g, '$1="')
    .replace("<head>", `<head><base href="${root}">${bridge}`);
  fs.writeFileSync(path.join(temporary, "popup.html"), popupHtml);
  try {
    const report = await runBrowser({
      fixturePath,
      temporary,
      options: { windowSize: { width, height: 760 }, preview: previewTheme },
      expectedFeatures: [{ name: "workspace", expectedCases: 16 }],
    });
    console.log(`PASS: ${flavor} workspace, ${report.cases.length} browser scenario groups`);
  } finally {
    console.log("Evidence:", temporary);
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
