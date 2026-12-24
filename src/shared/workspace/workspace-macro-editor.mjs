// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0
// Saved-search (@macro) editor, live preview, and help popover for the Search workspace.
import {
  validateAlapName,
  renameMacro,
  normalizeMacroLibrary,
  inspectMacroExpression,
  inspectExpandedAlapExpression,
  ALAP_LIMITS,
} from "../alap/alap-data.mjs";
import { createMacroExpander } from "../alap/alap-macro-expansion.mjs";
import { searchVideos } from "../alap/alap-query.mjs";
import {
  compileAlapRegex,
  escapeInlineRegex,
  expressionUsesDescriptionRegex,
  MAX_PATTERN_LENGTH,
} from "../alap/alap-regex.mjs";

export function createWorkspaceMacroEditor({
  macroStore,
  $,
  textNode,
  caption,
  getVideos,
  getCatalog,
  getRegistry,
  setRegistry,
  descriptionSearch,
  refreshWorkspace,
  macroStatus,
}) {
  let macroDraft;
  let macroBusy = false;
  let previewTimer;

  const isDirty = () =>
    Boolean(
      macroDraft &&
        ($("macro-name").value !== macroDraft.name ||
          $("macro-expression").value !== macroDraft.expression),
    );

  function renderChoices() {
    const registry = getRegistry();
    const choices = Object.keys(registry?.library.macros ?? {});
    $("macros").replaceChildren(textNode("option", "Choose a macro"));
    $("macros").firstChild.value = "";
    for (const name of choices) {
      const option = textNode("option", `@${name}`);
      option.value = name;
      $("macros").append(option);
    }
    $("macros").value = macroDraft?.name ?? "";
    $("macros").disabled = !registry;
    $("macro-new").disabled = !registry;
  }

  function renderConflicts() {
    if (!macroDraft) return;
    const stale = getRegistry()?.revision !== macroDraft.revision;
    $("macro-save").disabled = stale || macroBusy;
    $("macro-delete").disabled = stale || macroBusy || !macroDraft.name || isDirty();
    if (stale)
      macroStatus(
        "Saved macros changed elsewhere. Your draft is kept. Copy any changes you want to keep, then cancel and reopen to edit the latest version.",
      );
  }

  function loadDraft(name, saved) {
    const entry = saved.library.macros[name];
    const expression =
      entry?.pattern !== undefined ? `/${escapeInlineRegex(entry.pattern)}/` : entry?.linkItems ?? "";
    macroDraft = { name, expression, revision: saved.revision, library: saved.library };
    $("macro-name").value = name;
    $("macro-expression").value = expression;
  }

  function open(name) {
    const registry = getRegistry();
    if (macroBusy || !registry) return;
    if (macroDraft && macroDraft.name === name) return;
    if (isDirty()) {
      $("macros").value = macroDraft.name;
      return macroStatus("Save or cancel the current macro draft before opening another.");
    }
    loadDraft(name, registry);
    $("macro-form").hidden = false;
    $("preview-selection").value = "";
    macroStatus("");
    renderChoices();
    renderConflicts();
    renderPreview();
    $(name ? "macro-expression" : "macro-name").focus();
  }

  function normalizeSavedExpression(raw) {
    const trimmed = raw.trim();
    if (!trimmed) return "";
    try {
      inspectMacroExpression(trimmed);
      return trimmed;
    } catch (alapError) {
      if (/^(?:\.[A-Za-z0-9_]|[@*/])/.test(trimmed)) throw alapError;
      compileAlapRegex(trimmed);
      const escaped = escapeInlineRegex(trimmed);
      if (escaped.length > MAX_PATTERN_LENGTH)
        throw new Error("A regex needs 1 to 256 characters.");
      return `/${escaped}/`;
    }
  }

  function draftLibrary() {
    const name = validateAlapName($("macro-name").value.trim());
    const expression = normalizeSavedExpression($("macro-expression").value);
    const definition = { linkItems: expression };
    const { library, name: original } = macroDraft;
    if (!original && Object.hasOwn(library.macros, name))
      throw new Error(`A macro named @${name} already exists.`);
    const base = original && name !== original ? renameMacro(library, original, name) : library;
    return {
      name,
      library: normalizeMacroLibrary({
        version: base.version,
        macros: { ...base.macros, [name]: definition },
      }),
    };
  }

  function renderPreview() {
    $("preview-rows").replaceChildren();
    if (!macroDraft || (!$("macro-name").value && !$("macro-expression").value)) {
      $("preview-source").hidden = true;
      $("preview-count").textContent = macroDraft ? "Enter a name and expression to preview." : "";
      return;
    }
    let needsSelection = false;
    try {
      const { name, library } = draftLibrary();
      const expander = createMacroExpander(library.macros, ALAP_LIMITS);
      const { kind } = inspectExpandedAlapExpression(expander.expandMacro(name), {
        modifier: true,
      });
      needsSelection = kind === "modifier";
      $("preview-source").hidden = !needsSelection;
      const selection = needsSelection ? $("preview-selection").value.trim() : "";
      if (needsSelection && !selection) {
        $("preview-count").textContent = "Enter a tag or saved search above to see a preview.";
        return;
      }
      const catalog = getCatalog();
      const videos = getVideos();
      const expression = selection ? `(${selection}) @${name}` : `@${name}`;
      const expandedPreview = expander.expandQuery(expression);
      const regexDescriptions = expressionUsesDescriptionRegex(expandedPreview)
        ? descriptionSearch.readAll(catalog.map((video) => video.id))
        : undefined;
      const result = searchVideos(catalog, expression, {
        macros: library.macros,
        descriptions: regexDescriptions?.map,
      });
      const outcome =
        regexDescriptions?.status ||
        (result.rootInputCount === null
          ? `${result.resultCount} matches`
          : `${result.resultCount} of ${result.rootInputCount} matches`);
      $("preview-count").textContent =
        outcome + (result.resultCount > 20 ? " (first 20 shown)" : "");
      $("preview-rows").replaceChildren(
        ...result.ids.slice(0, 20).map((id) => textNode("li", caption(videos[id]))),
      );
    } catch (error) {
      $("preview-source").hidden = !needsSelection;
      $("preview-count").textContent =
        `Preview: ${error.message.replace(/^Invalid Alap data: /, "")}`;
    }
  }

  function close() {
    clearTimeout(previewTimer);
    macroDraft = undefined;
    $("macro-form").hidden = true;
    renderChoices();
    $("macros").focus();
  }

  function openSavedMacroAfterWrite(name, saved) {
    loadDraft(name, saved);
    renderChoices();
    renderPreview();
  }

  async function commit(remove = false) {
    if (!macroDraft || macroBusy || (remove && isDirty())) return;
    macroBusy = true;
    $("macro-form").inert = true;
    try {
      const revision = macroDraft.revision;
      if (remove) {
        await macroStore.remove(revision, macroDraft.name);
        close();
        macroStatus("Macro deleted.");
      } else {
        const { name, library } = draftLibrary();
        const saved = await macroStore.replace(revision, library);
        setRegistry(saved);
        macroDraft = undefined;
        openSavedMacroAfterWrite(name, saved);
        macroStatus(`Saved @${name}.`);
      }
      await refreshWorkspace();
    } catch (error) {
      macroStatus(error.message);
    } finally {
      macroBusy = false;
      $("macro-form").inert = false;
      renderConflicts();
      if (macroDraft) $("macro-expression").focus();
    }
  }

  $("macro-new").addEventListener("click", () => open(""));
  $("macros").addEventListener("change", () => {
    if ($("macros").value) open($("macros").value);
    else $("macros").value = macroDraft?.name ?? "";
  });
  $("macro-cancel").addEventListener("click", () => {
    close();
    macroStatus("Macro edits cancelled.");
  });
  $("macro-delete").addEventListener("click", () => commit(true));
  $("preview-refresh").addEventListener("click", () => {
    clearTimeout(previewTimer);
    renderPreview();
  });
  $("macro-form").addEventListener("submit", (event) => {
    event.preventDefault();
    commit();
  });
  for (const id of ["macro-name", "macro-expression", "preview-selection"]) {
    $(id).addEventListener("input", () => {
      renderConflicts();
      clearTimeout(previewTimer);
      previewTimer = setTimeout(renderPreview, 150);
    });
  }

  const macroHelpToggle = $("macro-help-toggle");
  const macroHelpPopover = $("macro-help-popover");
  const macroHelpClose = $("macro-help-close");
  if (macroHelpToggle && macroHelpPopover) {
    const setMacroHelpOpen = (openHelp, restoreFocus = false) => {
      macroHelpPopover.hidden = !openHelp;
      macroHelpToggle.setAttribute("aria-expanded", String(openHelp));
      if (!openHelp && restoreFocus) macroHelpToggle.focus();
    };
    macroHelpToggle.addEventListener("click", () => {
      setMacroHelpOpen(macroHelpPopover.hidden);
    });
    macroHelpClose?.addEventListener("click", () => setMacroHelpOpen(false, true));
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !macroHelpPopover.hidden) {
        event.preventDefault();
        event.stopPropagation();
        setMacroHelpOpen(false, true);
      }
    });
    document.addEventListener("pointerdown", (event) => {
      if (
        !macroHelpPopover.hidden &&
        !macroHelpPopover.contains(event.target) &&
        !macroHelpToggle.contains(event.target)
      ) {
        setMacroHelpOpen(false);
      }
    });
  }

  return Object.freeze({
    renderChoices,
    renderConflicts,
    renderPreview,
    isDirty,
    hasDraft: () => Boolean(macroDraft),
  });
}
