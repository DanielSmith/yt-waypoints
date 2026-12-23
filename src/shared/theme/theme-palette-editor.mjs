// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0
import { adjustSourcePalette } from "./theme-convert.mjs";
import { bindThemeColorWheel } from "./theme-color-wheel.mjs";
import { bindThemePopupPreview } from "./theme-popup-preview.mjs";

const roles = [
  ["surface", "Background", "background"],
  ["text", "Text", "foreground"],
  ["accent", "Accent", "linkColor"],
  ["marker-chapter", "Chapter marker", "4"],
  ["marker-user", "Personal marker", "2"],
  ["danger", "Trash and warnings", "1"],
];

export function createThemePaletteEditor({ document, template, host, tuningHost, paintPalette, onChange }) {
  tuningHost.insertAdjacentHTML("beforeend", `
      <fieldset id="theme-palette-tuning" disabled>
        <legend>Adjust colors</legend>
        <div class="theme-adjustment"><label for="theme-spread">Lightness spread</label><output id="theme-spread-value" for="theme-spread">1.00×</output><input id="theme-spread" type="range" min="0.5" max="1.8" step="0.05" value="1"></div>
        <div class="theme-adjustment"><label for="theme-saturation">Saturation</label><output id="theme-saturation-value" for="theme-saturation">1.00×</output><input id="theme-saturation" type="range" min="0.2" max="2" step="0.05" value="1"></div>
        <button id="theme-palette-reset" class="secondary-button" type="button">Reset color edits</button>
      </fieldset>
  `);
  host.insertAdjacentHTML("afterbegin", `
    <div id="theme-palette-editor">
      <h2 id="theme-popup-preview-title">Waypoints popup preview</h2>
      <iframe id="theme-popup-preview" sandbox="allow-same-origin" title="Waypoints popup preview" tabindex="-1"></iframe>
      <fieldset id="theme-palette-controls" disabled>
        <legend>Theme colors</legend>
        <div id="theme-swatches"></div>
        <fieldset id="theme-wheel-editor" hidden>
          <legend id="theme-wheel-title">Edit color</legend>
          <div class="theme-wheel-controls">
            <button id="theme-color-wheel" type="button" aria-label="Hue and saturation" aria-describedby="theme-wheel-help"><canvas width="144" height="144" aria-hidden="true"></canvas><span></span></button>
            <div>
              <label>Hex <input id="theme-color-hex" type="text" maxlength="7" autocomplete="off" spellcheck="false"></label>
              <label>Lightness <input id="theme-color-lightness" type="range" min="0" max="100" step="0.1"></label>
              <p id="theme-wheel-help">Arrow keys change hue and saturation.</p>
              <p id="theme-color-result"></p>
            </div>
          </div>
        </fieldset>
      </fieldset>
    </div>
  `);
  const get = (id) => document.getElementById(id);
  const tuning = get("theme-palette-tuning");
  const controls = get("theme-palette-controls");
  const inputSpread = get("theme-spread");
  const inputSaturation = get("theme-saturation");
  const wheelEditor = get("theme-wheel-editor");
  const showPopup = bindThemePopupPreview(get("theme-popup-preview"), template, document, paintPalette);
  const sourceImage = get("theme-source-image");
  const overrides = new Map();
  let active = null, theme, scheduled, editable = false, sourceUrl;

  function requestPreview() {
    if (scheduled !== undefined) return;
    scheduled = requestAnimationFrame(() => {
      scheduled = undefined;
      onChange();
    });
  }
  const setColor = bindThemeColorWheel({
    wheel: get("theme-color-wheel"), hex: get("theme-color-hex"), lightness: get("theme-color-lightness"),
    onColor(color) {
      if (active === null || controls.disabled) return;
      overrides.set(active, color);
      requestPreview();
    },
  });
  const swatches = roles.map(([role, label, key], index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.themeRole = role;
    button.setAttribute("aria-controls", wheelEditor.id);
    button.setAttribute("aria-expanded", "false");
    const chip = document.createElement("canvas");
    chip.width = chip.height = 1;
    chip.setAttribute("aria-hidden", "true");
    button.append(chip, label);
    get("theme-swatches").append(button);
    button.addEventListener("click", () => select(active === index ? null : index));
    return { role, label, key, button, chip, ansi: /^\d+$/.test(key) };
  });
  function showSelection() {
    if (active === null || !theme) return;
    const { role } = swatches[active];
    const requested = overrides.get(active);
    const resolved = theme.colors[role];
    setColor(requested ?? resolved);
    get("theme-color-result").textContent = requested && requested !== resolved
      ? `Preview uses ${resolved} after color and contrast checks.` : "";
  }
  function select(index) {
    if (active !== null) swatches[active].button.setAttribute("aria-expanded", "false");
    active = index;
    wheelEditor.hidden = index === null;
    if (index === null) return;
    const { label, button } = swatches[index];
    button.setAttribute("aria-expanded", "true");
    get("theme-wheel-title").textContent = `Edit ${label}`;
    showSelection();
  }
  function reset() {
    overrides.clear();
    inputSpread.value = inputSaturation.value = "1";
    updateReadout(inputSpread);
    updateReadout(inputSaturation);
  }
  function updateReadout(input) {
    get(input.id + "-value").value = input.valueAsNumber.toFixed(2) + "×";
  }
  function setBusy(busy) {
    tuning.disabled = controls.disabled = busy || !editable;
  }
  function setImage(file) {
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    sourceUrl = file ? URL.createObjectURL(file) : undefined;
    if (sourceUrl) sourceImage.src = sourceUrl;
    else sourceImage.removeAttribute("src");
    sourceImage.hidden = !sourceUrl;
  }
  function show(next) {
    theme = next;
    const current = next.colors || Object.fromEntries(roles.map(([role]) => [role,
      document.defaultView.getComputedStyle(document.documentElement).getPropertyValue(`--color-${role}`).trim(),
    ]));
    for (const { role, button, chip } of swatches) {
      button.disabled = !editable;
      const context = chip.getContext("2d");
      context.fillStyle = current[role];
      context.fillRect(0, 0, 1, 1);
      button.title = current[role];
    }
    showSelection();
    showPopup(next);
  }
  const adjustments = () => ({ spread: inputSpread.valueAsNumber, saturation: inputSaturation.valueAsNumber });
  for (const input of [inputSpread, inputSaturation]) input.addEventListener("input", () => {
    updateReadout(input);
    requestPreview();
  });
  get("theme-palette-reset").addEventListener("click", () => {
    reset();
    requestPreview();
  });
  wheelEditor.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || active === null) return;
    event.preventDefault();
    const { button } = swatches[active];
    select(null);
    button.focus();
  });

  return {
    start(isEditable, image) {
      reset();
      select(null);
      editable = isEditable;
      controls.hidden = tuning.hidden = !editable;
      setBusy(false);
      setImage(image);
      for (const { button } of swatches) button.disabled = true;
    },
    clear() {
      if (scheduled !== undefined) cancelAnimationFrame(scheduled);
      scheduled = undefined;
      editable = false;
      select(null);
      setImage();
      controls.hidden = tuning.hidden = false;
      setBusy(false);
    },
    idle(next) { show(next); },
    adjustments,
    isAdjusted: () => overrides.size > 0 || inputSpread.valueAsNumber !== 1 || inputSaturation.valueAsNumber !== 1,
    setBusy,
    source(source, { image = false } = {}) {
      const base = image ? source.palette : adjustSourcePalette(source.palette, adjustments());
      if (!overrides.size) return { ...source, palette: base };
      const palette = { ...base, palette: { ...base.palette } };
      for (const [index, color] of overrides) {
        const { ansi, key } = swatches[index];
        (ansi ? palette.palette : palette)[key] = color;
      }
      return { ...source, palette };
    },
    show,
  };
}
