(function (global) {
  "use strict";

  const FORMAT = "saan-napunta-ledger";
  const VERSION = 1;

  function parseBackup(text, normaliseEntry) {
    const parsed = JSON.parse(text);
    if (!parsed || parsed.format !== FORMAT || parsed.version !== VERSION || !Array.isArray(parsed.entries)) {
      throw new Error("This is not a supported Saan Napunta backup.");
    }
    if (parsed.entries.length > 100000) throw new Error("The backup contains too many entries.");
    const ids = new Set();
    const entries = parsed.entries.map((rawEntry) => {
      const entry = normaliseEntry(rawEntry);
      if (!entry || ids.has(entry.id)) throw new Error("The backup contains invalid or duplicate entries.");
      ids.add(entry.id);
      return entry;
    });
    return entries;
  }

  function mergeEntries(currentEntries, importedEntries) {
    const byId = new Map();
    currentEntries.forEach((entry) => byId.set(entry.id, entry));
    importedEntries.forEach((entry) => {
      const current = byId.get(entry.id);
      if (!current || entry.updatedAt > current.updatedAt) byId.set(entry.id, entry);
    });
    return [...byId.values()];
  }

  function createBackup(entries) {
    return JSON.stringify({ format: FORMAT, version: VERSION, entries }, null, 2);
  }

  global.SaanLedgerBackup = { createBackup, parseBackup, mergeEntries };
})(window);
