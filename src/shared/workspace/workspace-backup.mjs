// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0
import { TRANSFER } from "../storage/transfer.js";
import { createAlapTransfer, importAlapBackup } from "../alap/alap-transfer.mjs";
import { createMacroStore } from "../alap/alap-macro-store.mjs";
import { connectBookmarkStorage, descriptionsChanged } from "../storage/bookmark-client.mjs";

const MAX_BACKUP_FILE_BYTES = 10 * 1024 * 1024;

export async function initializeBackupWorkspace() {
  const api = globalThis.browser ?? globalThis.chrome;
  const storage = connectBookmarkStorage();
  const macroStore = createMacroStore(api);
  const transfer = createAlapTransfer(TRANSFER);
  const $ = (id) => document.getElementById("backup-" + id);
  const importStatus = (text) => {
    $("import-status").textContent = text;
  };
  const exportStatus = (text) => {
    $("export-status").textContent = text;
  };
  const dropZone = $("drop-zone");
  const fileInput = $("file");
  const jsonInput = $("json");
  const importButton = $("import-button");
  const downloadButton = $("download");
  const copyButton = $("copy");
  const summaryEl = $("export-summary");
  let busy = false;

  function chooseMacroConflicts(names) {
    const dialog = document.getElementById("workspace-macro-import-dialog");
    const form = document.getElementById("workspace-macro-import-form");
    const preview = names
      .slice(0, 8)
      .map((name) => "@" + name)
      .join(", ");
    document.getElementById("workspace-macro-import-names").textContent =
      names.length > 8
        ? `${preview}, and ${names.length - 8} more already exist.`
        : `${preview} already ${names.length === 1 ? "exists" : "exist"}.`;
    return new Promise((resolve) => {
      let settled = false;
      const finish = (choice) => {
        if (settled) return;
        settled = true;
        resolve(choice);
      };
      dialog.addEventListener("close", () => finish(dialog.returnValue || "cancel"), { once: true });
      dialog.addEventListener("cancel", () => finish("cancel"), { once: true });
      if (typeof dialog.showModal === "function") dialog.showModal();
      else form.requestSubmit?.();
    });
  }

  async function refreshSummary() {
    try {
      const [snapshot, macroState] = await Promise.all([
        storage.read(),
        macroStore.read().catch(() => ({ library: { macros: {} } })),
      ]);
      const ids = Object.keys(snapshot.videos);
      const descriptions = ids.length ? (await storage.readDescriptions?.(ids)) ?? {} : {};
      const descriptionCount = Object.values(descriptions).filter((text) => text?.trim()).length;
      const macroCount = Object.keys(macroState?.library?.macros || {}).length;
      const parts = [
        `${ids.length} ${ids.length === 1 ? "bookmark" : "bookmarks"}`,
        `${descriptionCount} saved ${descriptionCount === 1 ? "description" : "descriptions"}`,
        `${macroCount} saved ${macroCount === 1 ? "search" : "searches"}`,
      ];
      summaryEl.textContent = parts.join(" · ");
      downloadButton.disabled = ids.length === 0;
      copyButton.disabled = ids.length === 0;
    } catch (error) {
      exportStatus(`Could not load bookmark summary: ${error.message}`);
    }
  }

  async function runImport(text, sourceLabel) {
    if (busy) return;
    const trimmed = typeof text === "string" ? text.trim() : "";
    if (!trimmed) {
      importStatus("Choose a JSON file or paste backup JSON first.");
      return;
    }
    let parsed;
    try {
      parsed = transfer.parse(trimmed);
    } catch (error) {
      importStatus(`Import failed: ${error.message}`);
      return;
    }
    busy = true;
    importButton.disabled = true;
    importStatus(sourceLabel ? `Importing ${sourceLabel}…` : "Importing JSON…");
    try {
      const result = await importAlapBackup(parsed, {
        storage,
        macroStore,
        chooseConflicts: chooseMacroConflicts,
      });
      if (!result) {
        importStatus("Import cancelled.");
        return;
      }
      const { counts, macroSaved } = result;
      const prefix = sourceLabel ? `Imported ${sourceLabel}: ` : "Import: ";
      importStatus(
        `${prefix}${counts.added} added, ${counts.updated} updated, ${counts.kept} unchanged.${macroSaved ? " Macro library updated." : ""}`,
      );
      if (!sourceLabel) jsonInput.value = "";
      await refreshSummary();
    } catch (error) {
      importStatus(`Import failed: ${error.message}`);
    } finally {
      busy = false;
      importButton.disabled = false;
    }
  }

  async function importFile(file) {
    if (!file) return;
    if (file.size > MAX_BACKUP_FILE_BYTES) {
      importStatus("This file is too large to import (10 MB limit).");
      return;
    }
    try {
      const text = await file.text();
      await runImport(text, file.name || "backup file");
    } catch (error) {
      importStatus(`Could not read file: ${error.message}`);
    }
  }

  async function buildBackupJson() {
    const [snapshot, macroState] = await Promise.all([
      storage.read(),
      macroStore.read(),
    ]);
    const ids = Object.keys(snapshot.videos);
    if (!ids.length) throw new Error("No current bookmarks to export.");
    const descriptions = await storage.readDescriptions?.(ids);
    return {
      count: ids.length,
      text: transfer.stringify(snapshot.videos, macroState.library, descriptions),
    };
  }

  downloadButton.addEventListener("click", async () => {
    exportStatus("Preparing backup file…");
    let url;
    try {
      const { count, text } = await buildBackupJson();
      const filename = `yt-waypoints-bookmarks-${new Date().toISOString().slice(0, 10)}.json`;
      const blob = new Blob([text], { type: "application/json;charset=utf-8" });
      url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.style.display = "none";
      document.body.append(link);
      link.click();
      link.remove();
      exportStatus(`Downloaded ${filename} (${count} ${count === 1 ? "bookmark" : "bookmarks"}).`);
    } catch (error) {
      exportStatus(`Could not export backup: ${error.message}`);
    } finally {
      if (url) setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  });

  copyButton.addEventListener("click", async () => {
    exportStatus("Preparing JSON…");
    try {
      const { count, text } = await buildBackupJson();
      await navigator.clipboard.writeText(text);
      exportStatus(`Copied ${count} ${count === 1 ? "bookmark" : "bookmarks"} as JSON.`);
    } catch (error) {
      exportStatus(`Could not copy JSON: ${error.message}`);
    }
  });

  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    fileInput.value = "";
    void importFile(file);
  });

  importButton.addEventListener("click", () => {
    void runImport(jsonInput.value);
  });

  let dragDepth = 0;
  dropZone.addEventListener("dragenter", (event) => {
    if (!event.dataTransfer?.types?.includes("Files")) return;
    event.preventDefault();
    dragDepth++;
    dropZone.classList.add("is-dragover");
  });
  dropZone.addEventListener("dragover", (event) => {
    if (!event.dataTransfer?.types?.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  });
  dropZone.addEventListener("dragleave", () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) dropZone.classList.remove("is-dragover");
  });
  dropZone.addEventListener("drop", (event) => {
    event.preventDefault();
    dragDepth = 0;
    dropZone.classList.remove("is-dragover");
    const file = event.dataTransfer?.files?.[0];
    if (file) void importFile(file);
  });

  api.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (storage.changed(changes) || descriptionsChanged(changes)) void refreshSummary();
  });
  macroStore.subscribe(() => void refreshSummary());
  await refreshSummary();
}
