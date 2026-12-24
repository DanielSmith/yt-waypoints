const fs = require("node:fs"),
  path = require("node:path"),
  vm = require("node:vm"),
  assert = require("node:assert/strict");
const flavor = process.argv[2] || "firefox";
const { readBundle, readContentScript } = require("./runtime.cjs");
const { createBookmarkStorage } = require("../src/shared/storage/storage.js");
const { readYouTubeMetadata: readMetadata } = require("../src/shared/youtube/metadata.js");
const { PLAYER_ACTIONS } = require("../src/shared/youtube/player.js");
const { PLAYER_RESULTS } = require("../src/shared/youtube/player-results.js");
const storageDecoder = createBookmarkStorage();
function fixture(
  overrides = {},
  initial = { videos: { aaaaaaaaaaa: { id: "aaaaaaaaaaa", t: 20, duration: 1000, updated: 1 } } },
) {
  const state = {
    owner: true,
    ownerId: "aaaaaaaaaaa",
    channelName: "Bloomberg",
    href: "/@Bloomberg?tracking=drop#section",
    ...overrides,
  };
  const video = { currentTime: 80, duration: 1000, paused: false };
  const anchor = {
    get textContent() {
      return state.channelName;
    },
    getAttribute() {
      return state.href;
    },
  };
  const getOwner = (selector) => {
    if (selector.includes("#attributed-channel-name a[href]")) {
      return state.collabLink
        ? {
            textContent: state.collabLink.name,
            getAttribute() {
              return state.collabLink.href;
            },
          }
        : null;
    }
    if (selector.includes("#attributed-channel-name")) {
      return state.collabName ? { textContent: state.collabName } : null;
    }
    return selector.includes("#owner") || selector.includes("ytm-slim-owner-renderer")
      ? state.owner
        ? anchor
        : null
      : {
          textContent: "Unrelated recommendation",
          getAttribute() {
            return "/@Unrelated";
          },
        };
  };
  const watch = { getAttribute: () => state.ownerId, querySelector: getOwner };
  const document = {
    title: "(3) Example - YouTube",
    visibilityState: "visible",
    listeners: {},
    querySelector(selector) {
      if (selector === "video") return video;
      if (selector === "#movie_player")
        return state.playerDetails
          ? { getPlayerResponse: () => ({ videoDetails: state.playerDetails }) }
          : null;
      if (selector.includes("ad-showing")) return state.ad ? {} : null;
      if (selector === "ytd-watch-flexy:not([hidden])") return state.mobile ? null : watch;
      return getOwner(selector);
    },
    addEventListener(n, fn) {
      this.listeners[n] = fn;
    },
    dispatchEvent() {},
  };
  const data = structuredClone(initial);
  let writes = 0;
  const subscribers = [];
  let holdNext = false,
    releaseRead;
  function emit(value) {
    const changes = {};
    for (const [key, item] of Object.entries(value)) {
      changes[key] = { newValue: structuredClone(item) };
      data[key] = structuredClone(item);
    }
    for (const fn of subscribers) fn(changes, "local");
  }
  const api = {
    runtime: { id: "waypoints-test" },
    storage: {
      onChanged: { addListener: (fn) => subscribers.push(fn) },
      local: {
        get: async (key) => {
          const snapshot = structuredClone(
            key == null
              ? data
              : Array.isArray(key)
                ? Object.fromEntries(key.map((k) => [k, data[k]]))
                : { [key]: data[key] },
          );
          if (holdNext) {
            holdNext = false;
            await new Promise((resolve) => (releaseRead = resolve));
          }
          return snapshot;
        },
        set: async (value) => {
          writes++;
          emit(value);
        },
        remove: async (keys) => {
          for (const key of keys) delete data[key];
        },
      },
    },
  };
  const globals = {
    document,
    location: {
      pathname: "/watch",
      search: "?v=aaaaaaaaaaa",
      href: "https://www.youtube.com/watch?v=aaaaaaaaaaa",
    },
    URL,
    URLSearchParams,
    ...(state.initialDetails
      ? { ytInitialPlayerResponse: { videoDetails: state.initialDetails } }
      : {}),
  };
  const context = vm.createContext({
    ...globals,
    crypto: { randomUUID: require("node:crypto").randomUUID },
    [flavor === "chrome" ? "chrome" : "browser"]: api,
    window: {
      addEventListener(type, callback) {
        if (type === "pagehide") context.autosave = callback;
      },
    },
    AbortController,
    Event,
    CustomEvent,
    setInterval(fn, ms) {
      assert.equal(ms, 5000);
    },
  });
  vm.runInContext(
    readBundle(
      path.join(__dirname, "../yt-waypoints-" + flavor),
      "content-scripts/content.js",
    ),
    context,
  );
  return {
    context,
    globals,
    state,
    video,
    api,
    get data() {
      return {
        ...data,
        videos: JSON.parse(JSON.stringify(storageDecoder.decode(data).videos)),
      };
    },
    holdRead() {
      holdNext = true;
    },
    releaseRead() {
      releaseRead();
    },
    importAt(t, revision) {
      emit({
        videos: { ...data.videos, aaaaaaaaaaa: { ...data.videos.aaaaaaaaaaa, t } },
        importedPositions: { revision, videos: { aaaaaaaaaaa: { t, duration: 1000 } } },
      });
    },
    writes: () => writes,
    info: () =>
      JSON.parse(
        JSON.stringify(
          vm.runInNewContext("(" + readMetadata.toString() + ")()", globals),
        ),
      ),
    async save() {
      await vm.runInContext("autosave()", context);
    },
    serialized() {
      return JSON.parse(
        JSON.stringify(
          vm.runInNewContext("(" + readMetadata.toString() + ")()", globals),
        ),
      );
    },
  };
}
(async () => {
  const normal = fixture();
  const info = normal.info();
  assert.equal(info.channelName, "Bloomberg");
  assert.equal(info.channelUrl, "https://www.youtube.com/@Bloomberg");
  assert.equal(info.title, "Example");
  assert.equal(info.t, 80);
  assert.equal(info.duration, 1000);
  assert.deepEqual(normal.serialized(), info, "injected bookmark function is self-contained");
  assert.equal(PLAYER_ACTIONS.bookmark === readMetadata, true);
  const seek = fixture();
  const absolute = (...args) =>
    vm.runInNewContext("(" + PLAYER_ACTIONS.seekTo.toString() + ")(...args)", {
      ...seek.globals,
      args,
    });
  assert.equal(absolute(600, "aaaaaaaaaaa").t, 600);
  assert.equal(seek.video.currentTime, 600);
  assert.equal(absolute(-100, "aaaaaaaaaaa").t, 0);
  assert.equal(absolute(5000, "aaaaaaaaaaa").t, 1000);
  seek.video.paused = true;
  assert.equal(absolute(300, "aaaaaaaaaaa").paused, true);
  seek.state.ad = true;
  assert.equal(absolute(400, "aaaaaaaaaaa"), null);
  assert.equal(seek.video.currentTime, 300);
  seek.state.ad = false;
  seek.video.duration = Infinity;
  assert.equal(absolute(10, "aaaaaaaaaaa"), null);
  seek.video.duration = 0;
  assert.equal(absolute(10, "aaaaaaaaaaa"), null);
  assert.equal(fixture({ ownerId: "previous" }).info().channelName, undefined);
  assert.equal(
    fixture({ owner: false }).info().channelName,
    undefined,
    "never fall back to an unrelated recommended channel",
  );
  assert.equal(fixture({ href: "https://evil.example/@Fake" }).info().channelName, undefined);
  assert.equal(fixture({ href: "javascript:alert(1)" }).info().channelName, undefined);
  assert.equal(
    fixture({ mobile: true, href: "/channel/UCexample" }).info().channelUrl,
    "https://www.youtube.com/channel/UCexample",
  );
  // Collaborator / multi-channel owner DOM and videoDetails fallbacks.
  const collabWithLink = fixture({
    owner: false,
    collabLink: { name: "  Beatport and Indira Paganotto  ", href: "/@beatport?si=drop" },
  }).info();
  assert.equal(collabWithLink.channelName, "Beatport and Indira Paganotto");
  assert.equal(collabWithLink.channelUrl, "https://www.youtube.com/@beatport");

  const collabTextOnly = fixture({
    owner: false,
    collabName: "Beatport and Indira Paganotto",
  }).info();
  assert.equal(collabTextOnly.channelName, "Beatport and Indira Paganotto");
  assert.equal(collabTextOnly.channelUrl, undefined);

  const collabWithPlayerId = fixture({
    owner: false,
    collabName: "Beatport and Indira Paganotto",
    playerDetails: {
      videoId: "aaaaaaaaaaa",
      author: "Beatport",
      channelId: "UC12345_abc-9",
    },
  }).info();
  assert.equal(collabWithPlayerId.channelName, "Beatport and Indira Paganotto");
  assert.equal(collabWithPlayerId.channelUrl, "https://www.youtube.com/channel/UC12345_abc-9");

  const initialFallback = fixture({
    owner: false,
    initialDetails: {
      videoId: "aaaaaaaaaaa",
      author: "  Primary Uploader  ",
      channelId: "UCinitial01",
    },
  }).info();
  assert.equal(initialFallback.channelName, "Primary Uploader");
  assert.equal(initialFallback.channelUrl, "https://www.youtube.com/channel/UCinitial01");

  const liveOverridesInitial = fixture({
    owner: false,
    playerDetails: {
      videoId: "aaaaaaaaaaa",
      author: "Live Player Author",
      channelId: "UClive01",
    },
    initialDetails: {
      videoId: "aaaaaaaaaaa",
      author: "Stale Initial Author",
      channelId: "UCstale01",
    },
  }).info();
  assert.equal(liveOverridesInitial.channelName, "Live Player Author");
  assert.equal(liveOverridesInitial.channelUrl, "https://www.youtube.com/channel/UClive01");

  const staleDetails = fixture({
    owner: false,
    initialDetails: {
      videoId: "bbbbbbbbbbb",
      author: "Wrong Video Channel",
      channelId: "UCwrong01",
    },
  }).info();
  assert.equal(staleDetails.channelName, undefined);
  assert.equal(staleDetails.channelUrl, undefined);

  const badChannelId = fixture({
    owner: false,
    initialDetails: {
      videoId: "aaaaaaaaaaa",
      author: "Uploader",
      channelId: "../evil/path",
    },
  }).info();
  assert.equal(badChannelId.channelName, "Uploader");
  assert.equal(badChannelId.channelUrl, undefined);

  const collabAutosave = fixture(
    { owner: false, collabName: "Beatport and Indira Paganotto" },
    {
      videos: {
        aaaaaaaaaaa: {
          id: "aaaaaaaaaaa",
          t: 20,
          duration: 1000,
          updated: 1,
          channelName: "Old Name",
          channelUrl: "https://www.youtube.com/channel/UCexisting",
        },
      },
    },
  );
  await collabAutosave.save();
  assert.equal(collabAutosave.data.videos.aaaaaaaaaaa.channelName, "Beatport and Indira Paganotto");
  assert.equal(
    collabAutosave.data.videos.aaaaaaaaaaa.channelUrl,
    "https://www.youtube.com/channel/UCexisting",
    "collaborator name update without URL must not erase existing channelUrl",
  );
  await normal.save();
  assert.equal(normal.data.videos.aaaaaaaaaaa.channelName, "Bloomberg");
  assert.equal(normal.data.videos.aaaaaaaaaaa.t, 80);
  await normal.save();
  assert.equal(normal.writes(), 1, "unchanged time/channel avoids duplicate writes");
  normal.state.channelName = "Updated name";
  await normal.save();
  assert.equal(
    normal.data.videos.aaaaaaaaaaa.channelName,
    "Updated name",
    "late metadata fills in even at unchanged time",
  );
  normal.state.owner = false;
  normal.video.currentTime = 90;
  await normal.save();
  assert.equal(
    normal.data.videos.aaaaaaaaaaa.channelName,
    "Updated name",
    "missing metadata never erases known channel",
  );
  const unbookmarked = fixture({}, {});
  await unbookmarked.save();
  assert.equal(unbookmarked.writes(), 0);
  const ad = fixture({ ad: true });
  await ad.save();
  assert.equal(ad.writes(), 0);
  const drain = async () => {
    for (let i = 0; i < 40; i++) await Promise.resolve();
  };
  const imported = fixture();
  imported.video.paused = true;
  imported.importAt(796, "first");
  await drain();
  assert.equal(imported.video.currentTime, 796, "paused open player follows import immediately");
  await imported.save();
  assert.equal(imported.data.videos.aaaaaaaaaaa.t, 796, "autosave cannot restore the old position");
  imported.video.currentTime = 30;
  imported.importAt(796, "repeat");
  await drain();
  assert.equal(imported.video.currentTime, 796, "identical reimport still restores the player");
  const pending = fixture({ ad: true });
  pending.importAt(796, "ad");
  await drain();
  await pending.save();
  assert.equal(pending.data.videos.aaaaaaaaaaa.t, 796);
  assert.equal(pending.writes(), 0);
  pending.state.ad = false;
  await pending.save();
  assert.equal(pending.video.currentTime, 796);
  const stale = fixture();
  await drain();
  stale.holdRead();
  const oldSave = stale.save();
  stale.importAt(796, "race");
  await drain();
  stale.releaseRead();
  await oldSave;
  assert.equal(stale.data.videos.aaaaaaaaaaa.t, 796, "in-flight pre-import read is discarded");
  await stale.save();
  assert.equal(stale.data.videos.aaaaaaaaaaa.t, 796);
  console.log(
    "PASS:",
    flavor,
    "imported player position adoption, paused player, repeat import, ad deferral, stale autosave guard",
  );
  console.log(
    "PASS:",
    flavor,
    "shared/injected channel metadata, owner guards, canonical channel URL, autosave enrichment, late/missing metadata, unbookmarked/ad exclusions",
  );

  for (const currentTime of [NaN, Infinity, -1, "80"]) {
    const bad = fixture();
    bad.video.currentTime = currentTime;
    await bad.save();
    assert.equal(bad.writes(), 0);
    assert.equal(bad.data.videos.aaaaaaaaaaa.t, 20);
  }
  for (const metadata of [
    { id: "bbbbbbbbbbb", title: "Wrong video", t: 80, duration: 1000 },
    { id: "aaaaaaaaaaa", title: "Bad time", t: "80", duration: 1000 },
    { id: "aaaaaaaaaaa", title: "x".repeat(1001), t: 80, duration: 1000 },
    {
      id: "aaaaaaaaaaa",
      title: "Bad owner",
      t: 80,
      duration: 1000,
      channelUrl: "https://evil.example/@Fake",
    },
  ]) {
    const bad = fixture();
    const badContext = vm.createContext({
      ...bad.globals,
      browser: bad.api,
      WAYPOINTS_STORAGE: createBookmarkStorage(bad.api),
      WAYPOINTS_PLAYER_RESULTS: PLAYER_RESULTS,
      WAYPOINTS_READ_METADATA: () => metadata,
      window: {
        addEventListener(type, callback) {
          if (type === "pagehide") badContext.autosave = callback;
        },
      },
      setInterval() {},
    });
    vm.runInContext(readContentScript(), badContext);
    await vm.runInContext("autosave()", badContext);
    assert.equal(bad.writes(), 0);
    assert.equal(bad.data.videos.aaaaaaaaaaa.t, 20);
  }
  console.log(
    "PASS:",
    flavor,
    "invalid direct playhead and metadata values cannot corrupt autosave",
  );

  const unknownDuration = fixture();
  unknownDuration.video.duration = Infinity;
  unknownDuration.video.currentTime = 1500;
  await unknownDuration.save();
  assert.equal(
    unknownDuration.writes(),
    0,
    "unknown live duration cannot put saved position beyond a known duration",
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
