// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0
// Shared bookmark rules for the legacy journal and the IndexedDB owner.
// Deletion/import/re-add starts a new lifetime, so stale patches cannot revive it.
import { ALAP_TAGS } from "../alap/alap-tags.js";
import { MARKERS } from "./marker-data.js";
import { TRANSFER } from "./transfer.js";
import { SETTINGS_POLICY } from "./settings-policy.js";

export function createBookmarkStorage(
  api = globalThis.browser ?? globalThis.chrome,
  backend,
  options = {},
) {
  const locks = Object.hasOwn(options, "locks") ? options.locks : globalThis.navigator?.locks;
  const randomUUID = options.randomUUID ?? (() => crypto.randomUUID());
  const STORAGE_SCHEMA_VERSION = 2;
  const PREFIX = `waypoints.bookmarks.v${STORAGE_SCHEMA_VERSION}:`;
  const COMPACTION_RETRIES = 2;
  const MILLISECONDS_PER_DAY = 86400000;
  const LEGACY = [0, "legacy"];
  const COMPACT_AT = 64;
  const TAG_PREFIX = "$tag:";
  const DESCRIPTION_TAGS_IMPORTED = "$descriptionTagsImported";
  const { normalizeVideoTags } = ALAP_TAGS;
  const bookmarkLock = "yt-waypoints-bookmark-tags-v1";
  function withBookmarkLock(action, required = false) {
    if (backend) return action(); // The background owner serializes requests.
    if (locks?.request) return locks.request(bookmarkLock, action);
    if (required) throw new Error("Tag saving requires browser support for Web Locks.");
    return action();
  }
  const cloneJson = (value) => JSON.parse(JSON.stringify(value));
  const compareVersions = (leftVersion, rightVersion) =>
    leftVersion[0] - rightVersion[0] ||
    (leftVersion[1] < rightVersion[1] ? -1 : leftVersion[1] > rightVersion[1] ? 1 : 0);
  const sameVersion = (leftVersion, rightVersion) =>
    compareVersions(leftVersion, rightVersion) === 0;
  const sameValue = (leftValue, rightValue) =>
    JSON.stringify(leftValue) === JSON.stringify(rightValue);

  // Version each marker property independently. Playback writes never touch
  // these fields; simultaneous edits to different markers/notes can both win.
  function flattenVideo(video) {
    const fields = Object.fromEntries(
      Object.entries(video).filter(
        ([name]) => name !== "markers" && name !== "tags" && !name.startsWith(TAG_PREFIX),
      ),
    );
    if (Object.hasOwn(video, "startNote"))
      fields.startNote = MARKERS.note(video.startNote);
    if (Object.hasOwn(video, "markers")) {
      fields.$markers = true;
      for (const marker of MARKERS.normalize(video.markers)) {
        for (const [name, value] of Object.entries(marker)) {
          if (name !== "id") fields[`$marker:${encodeURIComponent(marker.id)}:${name}`] = value;
        }
      }
    }
    return fields;
  }

  function materializeVideo(fields) {
    const video = Object.create(null);
    const markers = new Map();
    const tags = [];
    let hasMarkers = false;
    for (const [name, field] of Object.entries(fields)) {
      if (field.removed) continue;
      if (name.startsWith(TAG_PREFIX)) {
        tags.push(field.value === true ? name.slice(TAG_PREFIX.length) : field.value);
        continue;
      }
      if (name === "tags" || name === DESCRIPTION_TAGS_IMPORTED) continue;
      if (name === "$markers") {
        hasMarkers = true;
        continue;
      }
      if (name.startsWith("$marker:")) {
        const [, encodedId, property] = name.split(":");
        const id = decodeURIComponent(encodedId);
        if (!markers.has(id)) markers.set(id, { id });
        markers.get(id)[property] = cloneJson(field.value);
        hasMarkers = true;
      } else video[name] = cloneJson(field.value);
    }
    if (hasMarkers) video.markers = MARKERS.normalize([...markers.values()]);
    if (tags.length) video.tags = normalizeVideoTags(tags);
    return video;
  }

  // Keep the persisted field key `v`; callers supply the field-version tuple.
  function versionedFields(video, fieldVersion, tags = [], descriptionTagsImported = false) {
    const fields = flattenVideo(video);
    if (descriptionTagsImported) fields[DESCRIPTION_TAGS_IMPORTED] = true;
    for (const tag of tags) fields[TAG_PREFIX + tag.toLowerCase()] = tag;
    return Object.fromEntries(
      Object.entries(fields).map(([name, value]) => [name, { v: fieldVersion, value }]),
    );
  }

  function nextLifetime(snapshot, id, automatic = false) {
    // Per-video generations keep transitions ordered independently of edits in
    // other videos. At the same generation, explicit restore beats timed expiry.
    return [
      (snapshot.records[id]?.life.v[0] || 0) + 1,
      (automatic ? "0:" : "1:") + randomUUID(),
    ];
  }

  function mergeRecord(left, right) {
    if (!left) return cloneJson(right);
    const order = compareVersions(left.life.v, right.life.v);
    const result = cloneJson(order < 0 ? right : left);
    if (order === 0) {
      for (const [name, field] of Object.entries(right.fields)) {
        if (!result.fields[name] || compareVersions(field.v, result.fields[name].v) > 0) {
          result.fields[name] = cloneJson(field);
        }
      }
    }
    // Keep the purge boundary even after a deliberate re-add. Older payloads
    // must be removed from storage, not merely hidden from the materialized list.
    const boundaries = [
      left.purged,
      right.purged,
      left.life.deleted ? left.life.v : null,
      right.life.deleted ? right.life.v : null,
    ].filter(Boolean);
    if (boundaries.length)
      result.purged = boundaries.reduce((a, b) => (compareVersions(a, b) > 0 ? a : b));
    return result;
  }

  function decode(raw) {
    const records = Object.create(null);
    for (const [id, video] of Object.entries(raw.videos || {})) {
      records[id] = {
        life: {
          v: LEGACY,
          deleted: false,
          ...(raw.importedPositions?.videos?.[id]
            ? {
                imported: raw.importedPositions.videos[id],
                importRevision: raw.importedPositions.revision,
              }
            : {}),
        },
        fields: versionedFields(video, LEGACY),
      };
    }
    let clock = 0;
    const keys = [];
    for (const [key, entry] of Object.entries(raw)) {
      if (!key.startsWith(PREFIX) || entry?.version !== STORAGE_SCHEMA_VERSION) continue;
      keys.push(key);
      clock = Math.max(clock, entry.clock);
      for (const [id, record] of Object.entries(entry.records)) {
        records[id] = mergeRecord(records[id], record);
      }
    }
    const videos = Object.create(null);
    const trash = Object.create(null);
    const trashTimes = Object.create(null);
    const targets = Object.create(null);
    const revisions = [];
    for (const [id, record] of Object.entries(records)) {
      if (record.life.deleted) continue;
      const video = materializeVideo(record.fields);
      if (record.life.status === "trash") {
        trash[id] = video;
        trashTimes[id] = record.life.trashedAt;
        continue;
      }
      videos[id] = video;
      const imported =
        record.life.imported ||
        (sameVersion(record.life.v, LEGACY) ? raw.importedPositions?.videos?.[id] : null);
      if (imported) {
        targets[id] = {
          ...imported,
          revision: sameVersion(record.life.v, LEGACY)
            ? record.life.importRevision || raw.importedPositions?.revision
            : JSON.stringify(record.life.v),
        };
        revisions.push([
          id,
          sameVersion(record.life.v, LEGACY)
            ? record.life.importRevision || raw.importedPositions?.revision
            : record.life.v,
        ]);
      }
    }
    const importedPositions = revisions.length
      ? {
          revision: JSON.stringify(revisions.sort(([a], [b]) => a.localeCompare(b))),
          videos: targets,
        }
      : null;
    const legacyKeys = ["videos", "importedPositions"].filter((key) => Object.hasOwn(raw, key));
    const retiredPayload =
      Object.entries(raw.videos || {}).some(([id]) => records[id]?.purged) ||
      keys.some((key) =>
        Object.entries(raw[key].records).some(([id, record]) => {
          const purged = records[id]?.purged;
          return (
            purged &&
            compareVersions(record.life.v, purged) <= 0 &&
            (Object.keys(record.fields).length > 0 || record.life.imported)
          );
        }),
      );
    return {
      videos,
      trash,
      trashTimes,
      importedPositions,
      records,
      clock,
      keys,
      legacyKeys,
      retiredPayload,
      settings: raw.settings || {},
    };
  }

  async function read(id, trashOnly = false) {
    const snapshot = decode(backend ? await backend.load(id, trashOnly) : await api.storage.local.get(null));
    // Original values are private to this snapshot, for field-specific diffs.
    snapshot.original = cloneJson(snapshot.videos);
    return snapshot;
  }

  async function compact(force = false, retries = COMPACTION_RETRIES) {
    if (backend) return; // IndexedDB stores one merged version per record.
    const snapshot = await read();
    if (!force && snapshot.keys.length < COMPACT_AT && !snapshot.retiredPayload) return;
    // Durably checkpoint all live/trash data before removing its source keys,
    // including the old recovery baseline. Tombstones contain identity only.
    const key = PREFIX + randomUUID();
    await api.storage.local.set({
      [key]: {
        version: STORAGE_SCHEMA_VERSION,
        kind: "checkpoint",
        clock: snapshot.clock,
        records: snapshot.records,
      },
    });
    await api.storage.local.remove([...snapshot.keys, ...snapshot.legacyKeys]);
    // An older in-flight writer/compactor may have published retired content
    // during cleanup. Its own completion also runs this check.
    if (retries > 0 && (await read()).retiredPayload) await compact(true, retries - 1);
  }

  async function write(records, clock, kind, purge = false, descriptions) {
    if (!Object.keys(records).length) return;
    if (backend) return backend.commit({ version: STORAGE_SCHEMA_VERSION, records, clock, kind, descriptions });
    await api.storage.local.set({
      [PREFIX + randomUUID()]: { version: STORAGE_SCHEMA_VERSION, kind, clock, records },
    });
    try {
      await compact(purge);
    } catch (error) {
      if (purge)
        throw new Error(
          "Deletion recorded, but stored-content cleanup failed. Retry Empty trash. " +
            error.message,
        );
      // A failed routine checkpoint does not undo a successful edit.
    }
  }

  const version = (snapshot, prefix = backend ? "idb:" : "") =>
    [snapshot.clock + 1, prefix + randomUUID()];

  function createEdit(snapshot, prefix) {
    const v = version(snapshot, prefix);
    const records = Object.create(null);
    for (const id of new Set([
      ...Object.keys(snapshot.original),
      ...Object.keys(snapshot.videos),
    ])) {
      const before = snapshot.original[id];
      const after = snapshot.videos[id];
      if (sameValue(before, after)) continue;
      if (!before || !after) {
        const lifeVersion = nextLifetime(snapshot, id);
        records[id] = {
          life: { v: lifeVersion, deleted: !after },
          ...(!after ? { purged: lifeVersion } : {}),
          fields: after ? versionedFields(after, v) : {},
        };
        continue;
      }
      const fields = Object.create(null);
      const beforeFields = flattenVideo(before);
      const afterVideo = { ...after };
      if (before.markers) {
        const next = new Map(
          (Object.hasOwn(after, "markers") ? MARKERS.normalize(after.markers) : []).map(
            (marker) => [marker.id, marker],
          ),
        );
        for (const marker of before.markers) {
          if (!next.has(marker.id)) next.set(marker.id, { ...marker, removed: true });
        }
        afterVideo.markers = [...next.values()];
      }
      const afterFields = flattenVideo(afterVideo);
      for (const name of new Set([...Object.keys(beforeFields), ...Object.keys(afterFields)])) {
        if (sameValue(beforeFields[name], afterFields[name])) continue;
        fields[name] = Object.hasOwn(afterFields, name)
          ? { v, value: afterFields[name] }
          : { v, removed: true };
      }
      if (Object.keys(fields).length) records[id] = { life: snapshot.records[id].life, fields };
    }
    return { version: STORAGE_SCHEMA_VERSION, records, clock: v[0], kind: "edit" };
  }

  async function save(snapshot) {
    const { records, clock, kind } = createEdit(snapshot);
    await write(records, clock, kind, Object.values(records).some((record) => record.life.deleted));
  }

  async function readTagDraft(id) {
    const snapshot = await read(id);
    const video = snapshot.videos[id];
    if (!video) throw new Error("This bookmark is no longer active.");
    return Object.freeze({
      id,
      lifetime: Object.freeze([...snapshot.records[id].life.v]),
      tags: Object.freeze([...(video.tags || [])]),
    });
  }

  async function saveTagDraft(draft, tags) {
    const { id, lifetime } = draft;
    const byKey = (list) => new Map(list.map((tag) => [tag.toLowerCase(), tag]));
    const before = byKey(normalizeVideoTags(draft.tags));
    const after = byKey(normalizeVideoTags(tags));
    return withBookmarkLock(async () => {
      const snapshot = await read(id);
      const video = snapshot.videos[id];
      if (!video || !sameVersion(snapshot.records[id].life.v, lifetime))
        throw new Error("This bookmark changed lifetime. Reopen the tag editor.");
      const current = byKey(video.tags || []);
      const fields = Object.create(null);
      const v = version(snapshot);
      for (const [key, tag] of before) {
        if (!after.has(key) && current.get(key) === tag) {
          current.delete(key);
          fields[TAG_PREFIX + key] = { v, removed: true };
        }
      }
      for (const [key, tag] of after) {
        if (!before.has(key) && !current.has(key)) {
          current.set(key, tag);
          fields[TAG_PREFIX + key] = { v, value: tag };
        }
      }
      const savedTags = normalizeVideoTags([...current.values()]);
      if (Object.keys(fields).length) {
        await write({ [id]: { life: snapshot.records[id].life, fields } }, v[0], "tags");
      }
      return savedTags;
    }, true);
  }

  async function importDescriptionTags(id, lifetime, candidates) {
    const snapshot = await read(id);
    const video = snapshot.videos[id];
    const record = snapshot.records[id];
    if (!video || !sameVersion(record.life.v, lifetime))
      throw new Error("This bookmark changed lifetime. Reopen the tag editor.");
    const tags = [...(video.tags || [])];
    if (!candidates.length || record.fields[DESCRIPTION_TAGS_IMPORTED]?.value) return tags;
    const existing = new Set(tags.map((tag) => tag.toLowerCase()));
    const v = version(snapshot);
    const fields = { [DESCRIPTION_TAGS_IMPORTED]: { v, value: true } };
    for (const tag of candidates) {
      if (tags.length >= ALAP_TAGS.MAX_TAGS) break;
      const key = tag.toLowerCase();
      const field = TAG_PREFIX + key;
      if (existing.has(key) || record.fields[field]?.removed) continue;
      tags.push(tag);
      existing.add(key);
      fields[field] = { v, value: tag };
    }
    const savedTags = normalizeVideoTags(tags);
    await write({ [id]: { life: record.life, fields } }, v[0], "tags");
    return savedTags;
  }

  async function importVideos(incoming, { includeTags = false, descriptions } = {}) {
    const snapshot = await read();
    const originals = { ...snapshot.videos };
    for (const id of Object.keys(incoming)) {
      if (!Object.hasOwn(originals, id) || !Object.hasOwn(originals[id], "tags")) continue;
      const { tags: _tags, ...withoutTags } = originals[id];
      originals[id] = withoutTags;
    }
    const { videos, counts } = TRANSFER.merge(originals, incoming);
    const v = version(snapshot);
    const records = Object.create(null);
    const positions = Object.create(null);
    const priorDescriptions = descriptions && backend
      ? await backend.readDescriptions(Object.keys(descriptions))
      : {};
    for (const id of Object.keys(incoming)) {
      const video = videos[id];
      const localTags = (snapshot.videos[id] || snapshot.trash[id])?.tags || [];
      const suppliedTags = includeTags && Object.getOwnPropertyDescriptor(incoming[id], "tags");
      if (suppliedTags && !Object.hasOwn(suppliedTags, "value"))
        throw new Error("Invalid imported tags.");
      const tags = suppliedTags ? normalizeVideoTags(suppliedTags.value) : localTags;
      if (
        counts.kept &&
        Object.hasOwn(snapshot.videos, id) &&
        video === originals[id] &&
        (!sameValue(localTags, tags) ||
          (descriptions && Object.hasOwn(descriptions, id) && descriptions[id] !== priorDescriptions[id]))
      ) {
        counts.kept--;
        counts.updated++;
      }
      positions[id] = { t: video.t, duration: video.duration };
      // Even identical reimports start a new lifetime and renew player adoption.
      records[id] = {
        life: { v: nextLifetime(snapshot, id), deleted: false, imported: positions[id] },
        fields: versionedFields(video, v, tags,
          snapshot.records[id]?.fields[DESCRIPTION_TAGS_IMPORTED]?.value &&
          (!descriptions || !Object.hasOwn(descriptions, id) || descriptions[id] === priorDescriptions[id])),
      };
    }
    await write(records, v[0], "import", false, descriptions);
    return { counts, positions };
  }

  function retentionDays(value) {
    return SETTINGS_POLICY.retentionDays(value);
  }

  async function move(id, toTrash) {
    const snapshot = await read(id);
    const video = (toTrash ? snapshot.videos : snapshot.trash)[id];
    if (!video) return false;
    const v = version(snapshot);
    const life = {
      v: nextLifetime(snapshot, id),
      deleted: false,
      status: toTrash ? "trash" : "current",
      ...(toTrash ? { trashedAt: Date.now() } : {}),
    };
    await write(
      {
        [id]: {
          life,
          fields: versionedFields(video, v, video.tags,
            snapshot.records[id].fields[DESCRIPTION_TAGS_IMPORTED]?.value),
        },
      },
      v[0],
      toTrash ? "trash" : "restore",
    );
    return true;
  }

  async function purge(ids, snapshot, automatic = false) {
    snapshot ||= await read();
    const v = version(snapshot);
    const records = Object.create(null);
    for (const id of ids) {
      if (!snapshot.videos[id] && !snapshot.trash[id]) continue;
      const lifeVersion = nextLifetime(snapshot, id, automatic);
      records[id] = { life: { v: lifeVersion, deleted: true }, purged: lifeVersion, fields: {} };
    }
    if (Object.keys(records).length) await write(records, v[0], "purge", true);
    else if (snapshot.retiredPayload) await compact(true); // Retry an earlier failed cleanup.
    if (backend) return Object.keys(records).length;
    const current = await read();
    return Object.keys(records).filter((id) => current.records[id]?.life.deleted).length;
  }

  async function emptyTrash() {
    const snapshot = await read(undefined, true);
    return purge(Object.keys(snapshot.trash), snapshot, true);
  }

  async function expire(now = Date.now()) {
    const snapshot = await read(undefined, true);
    const duration = retentionDays(snapshot.settings.trashDays) * MILLISECONDS_PER_DAY;
    const ids = Object.keys(snapshot.trash).filter(
      (id) => snapshot.trashTimes[id] + duration <= now,
    );
    return ids.length ? purge(ids, snapshot, true) : 0;
  }

  function changed(changes) {
    return Boolean(changes.videos || Object.keys(changes).some((key) => key.startsWith(PREFIX)));
  }

  function imported(changes) {
    return Boolean(
      changes.importedPositions ||
      Object.entries(changes).some(
        ([key, change]) => key.startsWith(PREFIX) && change.newValue?.kind === "import",
      ),
    );
  }

  return Object.freeze({
    read,
    save,
    createEdit,
    readTagDraft,
    saveTagDraft,
    importDescriptionTags,
    importVideos: (incoming, options) => withBookmarkLock(() => importVideos(incoming, options)),
    compact,
    changed,
    imported,
    decode,
    mergeRecord,
    retentionDays,
    trash: (id) => withBookmarkLock(() => move(id, true)),
    restore: (id) => withBookmarkLock(() => move(id, false)),
    purge: (ids) => withBookmarkLock(() => purge(ids)),
    emptyTrash,
    expire,
  });
}
