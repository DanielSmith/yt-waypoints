module.exports = async function alapSearch({ cases, check }) {
  const a = "aaaaaaaaaaa",
    b = "bbbbbbbbbbb",
    c = "ccccccccccc";
  const key = "waypoints.macros.v1";
  await browser.storage.local.set({
    settings: { ...settings, includeChannelNames: true, showTrash: false },
  });
  const video = (id, title, duration, updated, tags, extra = {}) => ({
    id,
    title,
    t: 1,
    duration,
    updated,
    tags,
    ...extra,
  });
  await bookmarks.importVideos(
    backupTransfer.parse(
      JSON.stringify({
        format: "yt-waypoints",
        version: 3,
        videos: {
          [a]: video(a, "Mr. Smith", 300, 30, ["work"], {
            channelUrl: "https://www.youtube.com/@Business",
            startNote: "Check the archive",
          }),
          [b]: video(b, "Shortest", 100, 20, ["work", "other"]),
          [c]: video(c, "Details", 200, 10, ["work"]),
        },
        macroLibrary: {
          version: 1,
          macros: {
            business: { linkItems: ".work *sort:duration* *limit:1*" },
            sample: { linkItems: ".work *shuffle* *limit:2*" },
            short_title: { pattern: "^short" },
            short_work: { linkItems: ".work + /short_title/l" },
          },
        },
      }),
    ),
  );
  const input = document.getElementById("search");
  const feedback = document.getElementById("search-feedback");
  const refresh = document.getElementById("refresh-search");
  const fields = document.getElementById("search-fields");
  const tags = fields.querySelector('[value="tags"]');
  const annotations = fields.querySelector('[value="annotations"]');
  const ids = () =>
    [...document.querySelectorAll("#list .main")].map((row) => row.dataset.id).join();
  function search(text) {
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }
  search("Mr. Smith");
  check(ids() === a, "Ordinary punctuation remains searchable");
  search("other");
  check(ids() === "" && fields.hidden, "Everyday text search starts with titles and channels");
  search("(.work + .other)");
  check(ids() === b, "Grouped tag expression");
  for (const toolsMode of ["everyday", "expanded"]) {
    await browser.storage.local.set({ settings: { ...settings, toolsMode } });
    await render();
    search("/short_title/l");
    check(ids() === b, "Named regex must work in " + toolsMode);
    search("@short_work");
    check(ids() === b, "Regex in a saved macro must work in " + toolsMode);
  }
  check(!fields.hidden && !tags.checked && !annotations.checked, "Expanded fields start unchecked");
  fields.open = true;
  fields.querySelector("summary").focus();
  fields.querySelector("summary").dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
  );
  check(document.activeElement === tags, "ArrowDown from filter button focuses first field");
  tags.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
  );
  check(
    document.activeElement === fields.querySelector('[value="descriptions"]'),
    "ArrowDown moves to next search field",
  );
  document.activeElement.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true, cancelable: true }),
  );
  check(document.activeElement === tags, "ArrowUp moves back to previous search field");
  tags.dispatchEvent(
    new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true, cancelable: true }),
  );
  check(document.activeElement === annotations, "ArrowUp wraps to last search field");
  annotations.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
  );
  check(
    !fields.open && document.activeElement === fields.querySelector("summary"),
    "Escape closes search fields popover and restores focus",
  );
  fields.open = true;
  search("other");
  check(ids() === "", "Expanded text search also excludes tags by default");
  tags.click();
  check(ids() === b && fields.querySelector("summary").textContent.includes("(1)"), "Tags opt in");
  search("archive");
  check(ids() === "", "Annotations require their own opt-in");
  annotations.click();
  check(ids() === a, "Title note found with annotations enabled");
  fields.open = false;
  check(ids() === a, "Collapsing fields keeps the selections");
  await new Promise((resolve) => setTimeout(resolve, 25));
  const savedAfter = (await browser.storage.local.get("settings")).settings?.searchFields;
  check(
    savedAfter?.tags === true &&
      savedAfter?.descriptions === false &&
      savedAfter?.annotations === true,
    "Search field selections persist in settings",
  );
  const settingsTags = document.getElementById("search-field-tags");
  const settingsDescriptions = document.getElementById("search-field-descriptions");
  check(
    settingsTags.checked && !settingsDescriptions.checked,
    "Settings checkboxes mirror search field selections",
  );
  settingsDescriptions.click();
  await new Promise((resolve) => setTimeout(resolve, 25));
  check(
    fields.querySelector('[value="descriptions"]').checked &&
      document.getElementById("bookmarks-summary").textContent.includes("+3"),
    "Changing a search field in Settings updates the popup filter and summary",
  );
  await browser.storage.local.set({ settings: { ...settings, toolsMode: "everyday" } });
  await render();
  search("archive");
  check(ids() === "" && fields.hidden, "Everyday ignores Expanded text fields");
  search("@Business");
  check(ids() === a, "Original handle search works");
  search("@business");
  check(ids() === b && feedback.textContent === "1 of 3 matches", "Exact macro beats handle");
  search('"@business"');
  check(ids() === a, "Quoted handle bypasses macro");
  await browser.storage.local.set({ settings: { ...settings, includeChannelNames: false } });
  await render();
  check(ids() === "", "Literal handle obeys channel setting");
  search("(@missing)");
  check(input.getAttribute("aria-invalid") === "true", "Explicit unknown macro error");
  search(".missing");
  check(
    input.getAttribute("aria-invalid") === "false" && /No matching videos/.test(listEl.textContent),
    "Empty matches differ from errors",
  );
  cases.push("legacy text, tags, macros, regex in both tools modes, and quoted handle dispatch");

  const random = Math.random;
  let draws = 0;
  Math.random = () => {
    draws++;
    return 0;
  };
  search("@sample");
  const chosen = ids();
  check(chosen === [b, c].join() && draws === 2, "Controlled shuffle selected two rows");
  const snapshot = await WAYPOINTS_STORAGE.read();
  snapshot.videos[c].t = 10;
  snapshot.videos[c].updated = 50;
  await WAYPOINTS_STORAGE.save(snapshot);
  await render();
  check(
    ids() === chosen && draws === 2 && /Refresh to update/.test(feedback.textContent),
    "Playback repaint does not reshuffle",
  );
  await WAYPOINTS_STORAGE.trash(b);
  await render();
  check(ids() === c && draws === 2, "Hidden trash prunes the row without refilling");
  refresh.click();
  check(
    ids() === [a, c].join() && draws === 3 && document.activeElement === input,
    "Refresh evaluates the current eligible set and restores search focus",
  );
  Math.random = random;
  await browser.storage.local.set({ settings: { ...settings, showTrash: true } });
  await render();
  search(".work *sort:duration* *limit:2*");
  check(
    ids() === [b, c].join() && document.querySelector("#list .trash-row .main").dataset.id === b,
    "Visible trash keeps styling without regrouping refined results",
  );
  cases.push("stable shuffle, explicit refresh, and trash eligibility");

  search("@business");
  const raw = (await browser.storage.local.get(key))[key];
  raw.library.macros.business.linkItems = ".work *sort:duration* *reverse* *limit:1*";
  await browser.storage.local.set({ [key]: { ...raw, revision: "search-test-revision" } });
  await render();
  check(
    ids() === "" && /Saved search changed/.test(feedback.textContent),
    "Changed macro invalidates the open view",
  );
  refresh.click();
  check(
    ids() === a && input.getAttribute("aria-invalid") === "false",
    "Refresh adopts the changed macro",
  );
  search("");
  cases.push("saved macro revisions require refresh");
};
