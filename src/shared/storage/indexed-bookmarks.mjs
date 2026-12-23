// Copyright 2026 Daniel Smith
// SPDX-License-Identifier: Apache-2.0
const JOURNAL_PREFIX = "waypoints.bookmarks.v2:";
const CHECKPOINT = JOURNAL_PREFIX + "indexeddb";
const CLOCK = "clock";

export const BOOKMARK_SIGNAL = "waypoints.bookmarks.changed";
export const isJournalKey = (key) =>
  key === "videos" || key === "importedPositions" || key.startsWith(JOURNAL_PREFIX);

const result = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

export function createIndexedBookmarks({ indexedDB, local, rules, announce }) {
  let opening;
  function database() {
    if (!opening) {
      const request = indexedDB.open("waypoints-bookmarks", 2);
      request.onupgradeneeded = ({ oldVersion }) => {
        if (oldVersion === 0) {
          const records = request.result.createObjectStore("records");
          records.createIndex("trashed", "life.trashedAt");
          request.result.createObjectStore("library");
        }
        if (oldVersion < 2) {
          request.result.createObjectStore("descriptions");
        }
      };
      opening = result(request).then((db) => {
        db.onversionchange = () => {
          db.close();
          opening = undefined;
        };
        db.onclose = () => { opening = undefined; };
        return db;
      }, (error) => {
        opening = undefined;
        throw error;
      });
    }
    return opening;
  }

  async function transaction(mode, work, names = ["records", "library"]) {
    const db = await database();
    const tx = db.transaction(names, mode);
    const completed = new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error || new Error("Bookmark transaction aborted."));
    });
    // A request can reject before the caller gets to await transaction completion.
    completed.catch(() => {});
    try {
      const value = await work(...names.map((name) => tx.objectStore(name)));
      await completed;
      return value;
    } catch (error) {
      try { tx.abort(); } catch { /* The transaction already finished. */ }
      await completed.catch(() => {});
      throw error;
    }
  }

  async function load(id, trashOnly) {
    const [{ settings }, checkpoint] = await Promise.all([
      local.get("settings"),
      transaction("readonly", async (records, library) => {
        const clock = (await result(library.get(CLOCK))) ?? 0;
        const collected = Object.create(null);
        if (id !== undefined) {
          const record = await result(records.get(id));
          if (record) collected[id] = record;
        } else {
          const source = trashOnly ? records.index("trashed") : records;
          const [keys, values] = await Promise.all([
            result(source.getAllKeys()),
            result(source.getAll()),
          ]);
          for (let index = 0; index < keys.length; index++) collected[keys[index]] = values[index];
        }
        return { version: 2, clock, records: collected };
      }),
    ]);
    return { settings, [CHECKPOINT]: checkpoint };
  }

  async function apply(entry, verify) {
    const names = ["records", "library"];
    if (entry.descriptions || Object.values(entry.records).some((record) => record.life.deleted))
      names.push("descriptions");
    return transaction("readwrite", async (records, library, descriptions) => {
      const clock = (await result(library.get(CLOCK))) ?? 0;
      let changed = false;
      for (const [id, incoming] of Object.entries(entry.records)) {
        const previous = await result(records.get(id));
        const merged = rules.mergeRecord(previous, incoming);
        if (merged.life.deleted && descriptions) descriptions.delete(id);
        else if (entry.descriptions && Object.hasOwn(entry.descriptions, id)) {
          descriptions.put(entry.descriptions[id], id);
          changed = true;
        }
        const expected = JSON.stringify(merged);
        if (previous && JSON.stringify(previous) === expected) continue;
        records.put(merged, id);
        if (verify && JSON.stringify(await result(records.get(id))) !== expected)
          throw new Error("Bookmark migration verification failed.");
        changed = true;
      }
      if (entry.clock > clock) library.put(entry.clock, CLOCK);
      return changed;
    }, names);
  }

  function readDescriptions(ids) {
    return transaction("readonly", async (store) => {
      const entries = await Promise.all(ids.map(async (id) => [id, await result(store.get(id))]));
      return Object.fromEntries(entries.filter(([, text]) => text !== undefined));
    }, ["descriptions"]);
  }

  function searchDescriptions(needle) {
    return transaction("readonly", (store) => new Promise((resolve, reject) => {
      const ids = [];
      const request = store.openCursor();
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return resolve(ids);
        if (cursor.value.toLocaleLowerCase().includes(needle)) ids.push(cursor.key);
        cursor.continue();
      };
    }), ["descriptions"]);
  }

  async function saveDescription(id, lifetime, text) {
    const { saved, added } = await transaction("readwrite", async (records, descriptions) => {
      const record = await result(records.get(id));
      if (!record || record.life.deleted || record.life.status === "trash" ||
          JSON.stringify(record.life.v) !== JSON.stringify(lifetime))
        throw new Error("This bookmark changed. Reopen its video details.");
      const saved = await result(descriptions.get(id));
      if (saved !== undefined && (saved.trim() || !text)) return { saved };
      descriptions.put(text, id);
      return { saved: text, added: true };
    }, ["records", "descriptions"]);
    if (added) await announce("description");
    return saved;
  }

  async function commit(entry) {
    if (await apply(entry, false)) await announce(entry.kind);
  }

  async function migrate(captured = {}) {
    const raw = await local.get(null);
    const journal = Object.fromEntries(Object.entries(raw).filter(([key]) => isJournalKey(key)));
    const entries = { ...captured, ...journal };
    if (!Object.keys(entries).length) return;
    const snapshot = rules.decode(entries);
    const changed = await apply(snapshot, true);
    // Remove only entries already committed. A legacy writer can still deliver
    // a new entry through storage.onChanged during an unpacked upgrade.
    const keys = [...snapshot.keys, ...snapshot.legacyKeys].filter((key) => Object.hasOwn(journal, key));
    if (keys.length) {
      const current = await local.get(keys);
      const unchanged = keys.filter((key) => JSON.stringify(current[key]) === JSON.stringify(journal[key]));
      if (unchanged.length) await local.remove(unchanged);
    }
    if (changed) await announce("import");
  }

  return Object.freeze({ load, commit, migrate, readDescriptions, searchDescriptions, saveDescription });
}
