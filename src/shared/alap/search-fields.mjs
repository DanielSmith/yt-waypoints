// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0

export function bindSearchFields(element, onChange) {
  const inputs = [...element.querySelectorAll("input")];
  const controls = Object.fromEntries(inputs.map((input) => [input.value, input]));
  const summary = element.querySelector("summary");
  const labelNode = summary.querySelector?.(".sr-only") || summary;
  const label = labelNode.textContent.trim();
  if (!controls.descriptions || !controls.tags || !controls.annotations)
    throw new Error("Search field controls are missing.");
  function updateSummary() {
    const active = Object.values(controls).filter((input) => input.checked).length;
    const text = active ? `${label} (${active})` : label;
    labelNode.textContent = text;
    summary.title = text;
    summary.setAttribute?.("aria-label", text);
    if (element.dataset) element.dataset.active = active ? "true" : "false";
  }
  function read() {
    return {
      tags: controls.tags.checked,
      descriptions: controls.descriptions.checked,
      annotations: controls.annotations.checked,
    };
  }
  read.apply = (value = {}) => {
    for (const [name, input] of Object.entries(controls)) {
      input.checked = Boolean(value[name]);
    }
    updateSummary();
  };
  element.addEventListener("change", () => {
    updateSummary();
    onChange(read());
  });
  element.addEventListener("keydown", (event) => {
    if (!element.open || event.ctrlKey || event.altKey || event.metaKey) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      element.open = false;
      summary.focus?.();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    event.stopPropagation();
    const index = inputs.indexOf(element.ownerDocument?.activeElement);
    const next =
      index === -1
        ? event.key === "ArrowDown"
          ? 0
          : inputs.length - 1
        : (index + (event.key === "ArrowDown" ? 1 : -1) + inputs.length) % inputs.length;
    inputs[next]?.focus?.();
  });
  const doc = element.ownerDocument;
  doc?.addEventListener?.("pointerdown", (event) => {
    if (element.open && !element.contains(event.target)) element.open = false;
  });
  return read;
}

export function createDescriptionSearch(search, redraw, loadDescriptions) {
  let current;
  let cache;

  function invalidate() {
    clearTimeout(current?.timer);
    current = undefined;
    cache = undefined;
  }

  function read(value) {
    const query = value.trim();
    const needle = query.toLocaleLowerCase();
    if (current?.needle === needle) return current;
    clearTimeout(current?.timer);
    current = undefined;
    if (!needle) return;
    const request = { needle, status: "Searching saved descriptions…" };
    current = request;
    // Wait for a short pause in typing before scanning the local description store.
    request.timer = setTimeout(async () => {
      try {
        request.ids = new Set(await search(query));
        request.status = "";
      } catch {
        request.status = "Couldn’t search saved descriptions.";
        request.error = true;
      }
      if (current === request) redraw();
    }, 150);
    return request;
  }

  function readAll(ids) {
    if (!loadDescriptions || !ids?.length) return;
    const key = ids.join(",");
    if (cache?.key === key) return cache;
    const request = { key, status: "Searching saved descriptions…" };
    cache = request;
    void Promise.resolve()
      .then(() => loadDescriptions(ids))
      .then((map) => {
        request.map = map || {};
        request.status = "";
      })
      .catch(() => {
        request.status = "Couldn’t search saved descriptions.";
        request.error = true;
      })
      .finally(() => {
        if (cache === request) redraw();
      });
    return request;
  }

  return { read, readAll, invalidate };
}
